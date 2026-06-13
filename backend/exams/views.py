from rest_framework import viewsets, views, status
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from rest_framework.decorators import action
from django.contrib.auth import get_user_model
from django.shortcuts import get_object_or_404
from .models import Exam, ExamSession, Question, Choice, ProctorEvent
from security.models import UserProfile
import uuid
from django.utils import timezone

User = get_user_model()

class UserProfileView(views.APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        profile = getattr(request.user, 'profile', None)
        return Response({
            'id': request.user.id,
            'username': request.user.username,
            'role': profile.role if profile else UserProfile.ROLE_STUDENT,
            'major': profile.major if profile else '',
            'course_year': profile.course_year if profile else None,
        })

class ProctorViewSet(viewsets.ViewSet):
    permission_classes = [IsAuthenticated]

    def list_sessions(self, request):
        if not getattr(request.user, 'profile', None) or request.user.profile.role != UserProfile.ROLE_PROCTOR:
            return Response(status=status.HTTP_403_FORBIDDEN)
        
        # Get sessions for exams where user is a proctor
        
        data = []
        for s in ExamSession.objects.filter(exam__proctors=request.user).order_by('-started_at'):
            data.append({
                'id': s.id,
                'exam_title': s.exam.title,
                'student': s.user.username,
                'status': s.status,
                'started_at': s.started_at,
                'violation_count': s.events.count(),
                'grade': s.grade,
                'is_annulled': s.is_annulled,
                'is_accepted': s.is_accepted,
            })
        return Response(data)

    @action(detail=True, methods=['post'])
    def annul(self, request, pk=None):
        session = get_object_or_404(ExamSession, pk=pk, exam__proctors=request.user)
        session.is_annulled = True
        session.save()
        return Response({'status': 'annulled'})

    @action(detail=True, methods=['post'])
    def accept(self, request, pk=None):
        session = get_object_or_404(ExamSession, pk=pk, exam__proctors=request.user)
        session.is_accepted = True
        session.save()
        return Response({'status': 'accepted'})

    @action(detail=True, methods=['get'])
    def events(self, request, pk=None):
        session = get_object_or_404(ExamSession, pk=pk, exam__proctors=request.user)
        events = session.events.all().order_by('-created_at')
        data = [{
            'id': e.id,
            'event_type': e.event_type,
            'message': e.message,
            'created_at': e.created_at,
            'payload': e.payload
        } for e in events]
        return Response(data)

    @action(detail=True, methods=['post'])
    def block(self, request, pk=None):
        session = get_object_or_404(ExamSession, pk=pk, exam__proctors=request.user)
        from exams.services import block_session
        block_session(session, reason="Blocked manually by proctor")
        return Response({'status': 'blocked'})

    @action(detail=True, methods=['post'])
    def toggle_video(self, request, pk=None):
        session = get_object_or_404(ExamSession, pk=pk, exam__proctors=request.user)
        session.is_video_streaming_enabled = not session.is_video_streaming_enabled
        session.save()
        
        # Send WS message to student
        from asgiref.sync import async_to_sync
        from channels.layers import get_channel_layer
        channel_layer = get_channel_layer()
        async_to_sync(channel_layer.group_send)(
            f"exam_session_{session.id}",
            {
                "type": "exam_event",
                "payload": {
                    "type": "video_toggle",
                    "enabled": session.is_video_streaming_enabled
                }
            }
        )
        return Response({'status': 'toggled', 'enabled': session.is_video_streaming_enabled})

class StudentViewSet(viewsets.ViewSet):
    permission_classes = [IsAuthenticated]

    def list_exams(self, request):
        # All active exams
        exams = Exam.objects.filter(is_active=True)
        data = [{'id': e.id, 'title': e.title, 'duration_minutes': e.duration_minutes} for e in exams]
        return Response(data)

    def list_sessions(self, request):
        sessions = ExamSession.objects.filter(user=request.user).order_by('-started_at')
        data = [{
            'id': s.id,
            'exam_title': s.exam.title,
            'status': s.status,
            'started_at': s.started_at,
            'grade': s.grade,
            'is_annulled': s.is_annulled,
            'is_accepted': s.is_accepted,
        } for s in sessions]
        return Response(data)

    @action(detail=True, methods=['post'])
    def start_exam(self, request, pk=None):
        exam = get_object_or_404(Exam, pk=pk, is_active=True)
        # Check if active session already exists
        session = ExamSession.objects.filter(exam=exam, user=request.user).first()
        
        if session:
            if session.status in [ExamSession.ACTIVE]:
                return Response({'session_id': session.id})
            elif session.status in [ExamSession.SUBMITTED, ExamSession.BLOCKED, ExamSession.EXPIRED]:
                return Response({'error': 'Exam is already completed or blocked.'}, status=status.HTTP_400_BAD_REQUEST)

        session = ExamSession.objects.create(
            exam=exam, user=request.user, status=ExamSession.ACTIVE,
            device_fingerprint='student_device',
            is_video_streaming_enabled=exam.enable_video_streaming,
            started_at=timezone.now()
        )
        return Response({'session_id': session.id})
        
    @action(detail=True, methods=['get'])
    def exam_details(self, request, pk=None):
        session = get_object_or_404(ExamSession, pk=pk, user=request.user)
        exam = session.exam
        questions = []
        for q in exam.questions.all():
            choices = [{'id': c.id, 'text': c.text} for c in q.choices.all()]
            questions.append({'id': q.id, 'text': q.text, 'choices': choices})
            
        return Response({
            'session_id': session.id,
            'exam_title': exam.title,
            'duration_minutes': exam.duration_minutes,
            'enable_video_streaming': session.is_video_streaming_enabled,
            'started_at': session.started_at,
            'status': session.status,
            'questions': questions
        })

    @action(detail=True, methods=['post'])
    def submit_exam(self, request, pk=None):
        session = get_object_or_404(ExamSession, pk=pk, user=request.user)
        
        if session.status != ExamSession.ACTIVE:
            return Response({'error': 'Exam is not active'}, status=status.HTTP_400_BAD_REQUEST)
            
        answers = request.data.get('answers', {})
        
        score = 0
        for q_id, c_id in answers.items():
            choice = Choice.objects.filter(id=c_id, question_id=q_id, is_correct=True).first()
            if choice:
                score += choice.question.points
                
        session.status = ExamSession.SUBMITTED
        session.completed_at = timezone.now()
        session.grade = score
        session.save()
        
        from exams.services import notify_proctors
        notify_proctors({
            "type": "session_submitted",
            "session_id": str(session.pk),
        })
        
        return Response({'status': 'submitted', 'grade': score})
