import ipaddress
import logging
from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from django.conf import settings
from django.core.exceptions import PermissionDenied
from django.db.models import Sum
from django.utils import timezone
from exams.models import (
    ExamSession, ProctorEvent, Question,
)

audit_logger = logging.getLogger("audit")

def notify_group(group_name, event_type, payload):
    channel_layer = get_channel_layer()
    if not channel_layer:
        return
    async_to_sync(channel_layer.group_send)(
        group_name,
        {"type": event_type, "payload": payload},
    )

def notify_proctors(payload):
    notify_group("proctors", "proctor.event", payload)

def block_session(session, reason, event=None):
    if session.status != ExamSession.ACTIVE:
        return session
    session.status = ExamSession.BLOCKED
    session.locked_reason = reason[:255]
    session.completed_at = timezone.now()
    session.save(update_fields=[
        "status", "locked_reason", "completed_at"
    ])
    if event and not event.auto_blocked:
        event.auto_blocked = True
        event.save(update_fields=["auto_blocked"])
    payload = {
        "type": "session_blocked",
        "session_id": str(session.pk),
        "exam_id": session.exam_id,
        "user_id": session.user_id,
        "reason": reason,
    }
    notify_proctors(payload)
    return session

def record_violation(session, event_type, message="", payload=None):
    event = ProctorEvent.objects.create(
        session=session,
        event_type=event_type,
        message=message or dict(
            ProctorEvent.EVENT_TYPES
        ).get(event_type, "Violation"),
        payload=payload or {},
    )
    notify_proctors({
        "type": "violation",
        "event_id": event.pk,
        "event_type": event.event_type,
        "message": event.message,
        "session_id": str(session.pk),
        "student_username": session.user.username,
    })
    if getattr(settings, 'PROCTORING_BLOCK_ON_ANY_VIOLATION', False):
        block_session(
            session, event.message, event=event
        )
    return event

def record_browser_activity(session, event_type, payload=None):
    payload = payload or {}
    counter_fields = []
    message = "Browser activity recorded."

    if event_type == ProctorEvent.FULLSCREEN_EXIT:
        session.fullscreen_exit_count += 1
        counter_fields.append("fullscreen_exit_count")
        message = (
            f"Student exited fullscreen "
            f"({session.fullscreen_exit_count} times)."
        )
    elif event_type == ProctorEvent.WINDOW_BLUR:
        session.blur_count += 1
        counter_fields.append("blur_count")
        message = (
            f"Exam window lost focus "
            f"({session.blur_count} times)."
        )
    elif event_type == ProctorEvent.TAB_SWITCH:
        session.visibility_hidden_count += 1
        counter_fields.append("visibility_hidden_count")
        message = (
            f"Exam tab was hidden "
            f"({session.visibility_hidden_count} times)."
        )

    if counter_fields:
        session.last_seen_at = timezone.now()
        session.save(
            update_fields=[*counter_fields, "last_seen_at"]
        )

    event = ProctorEvent.objects.create(
        session=session,
        event_type=event_type,
        message=message,
        payload={
            **payload,
            "fullscreen_exit_count": session.fullscreen_exit_count,
            "blur_count": session.blur_count,
            "visibility_hidden_count": session.visibility_hidden_count,
        },
    )
    
    notify_proctors({
        "type": "violation",
        "event_id": event.pk,
        "event_type": event.event_type,
        "message": event.message,
        "session_id": str(session.pk),
        "student_username": session.user.username,
    })

    if (
        event_type == ProctorEvent.FULLSCREEN_EXIT
        and session.fullscreen_exit_count
        >= getattr(settings, 'BROWSER_ACTIVITY_FULLSCREEN_EXIT_LIMIT', 3)
    ):
        block_session(
            session,
            "Fullscreen exit limit exceeded.",
            event=event,
        )
    return event

def calculate_score(session):
    # This is a stub for calculate_score
    total = Question.objects.filter(
        exam=session.exam
    ).aggregate(total=Sum("points"))["total"] or 0
    earned = 0 # sum over answers if implemented
    return {"earned": earned, "total": total}

def submit_session(session):
    if session.status != ExamSession.ACTIVE:
        return session
    session.status = ExamSession.SUBMITTED
    session.completed_at = timezone.now()
    session.save(
        update_fields=["status", "completed_at"]
    )
    notify_proctors({
        "type": "session_submitted",
        "session_id": str(session.pk),
    })
    return session
