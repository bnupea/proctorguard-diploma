from django.urls import path
from . import views

urlpatterns = [
    path('auth/me/', views.UserProfileView.as_view(), name='auth_me'),
    
    path('proctor/sessions/', views.ProctorViewSet.as_view({'get': 'list_sessions'}), name='proctor_sessions'),
    path('proctor/sessions/<uuid:pk>/annul/', views.ProctorViewSet.as_view({'post': 'annul'}), name='proctor_session_annul'),
    path('proctor/sessions/<uuid:pk>/accept/', views.ProctorViewSet.as_view({'post': 'accept'}), name='proctor_session_accept'),
    path('proctor/sessions/<uuid:pk>/events/', views.ProctorViewSet.as_view({'get': 'events'}), name='proctor_session_events'),
    path('proctor/sessions/<uuid:pk>/block/', views.ProctorViewSet.as_view({'post': 'block'}), name='proctor_session_block'),
    path('proctor/sessions/<uuid:pk>/toggle_video/', views.ProctorViewSet.as_view({'post': 'toggle_video'}), name='proctor_session_toggle_video'),
    
    path('student/exams/', views.StudentViewSet.as_view({'get': 'list_exams'}), name='student_exams'),
    path('student/exams/<int:pk>/start/', views.StudentViewSet.as_view({'post': 'start_exam'}), name='student_exam_start'),
    path('student/sessions/', views.StudentViewSet.as_view({'get': 'list_sessions'}), name='student_sessions'),
    path('student/sessions/<uuid:pk>/', views.StudentViewSet.as_view({'get': 'exam_details'}), name='student_exam_details'),
    path('student/sessions/<uuid:pk>/submit/', views.StudentViewSet.as_view({'post': 'submit_exam'}), name='student_exam_submit'),
]
