from datetime import timedelta
from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import models
from django.utils import timezone

class UserProfile(models.Model):
    ROLE_STUDENT = 'student'
    ROLE_PROCTOR = 'proctor'
    ROLE_CHOICES = (
        (ROLE_STUDENT, 'Student'),
        (ROLE_PROCTOR, 'Proctor'),
    )

    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='profile')
    role = models.CharField(max_length=20, choices=ROLE_CHOICES, default=ROLE_STUDENT)
    
    # Student specific fields
    major = models.CharField(max_length=255, blank=True)
    course_year = models.PositiveIntegerField(null=True, blank=True)

    def __str__(self):
        return f"{self.user.username} ({self.role})"

class UserDeviceSession(models.Model):
    user = models.ForeignKey(
        get_user_model(),
        on_delete=models.CASCADE,
        related_name="device_sessions",
    )
    device_fingerprint = models.CharField(max_length=128)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.TextField(blank=True)
    geo_country = models.CharField(max_length=2, blank=True)
    jwt_jti = models.CharField(max_length=255, blank=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    last_seen_at = models.DateTimeField(default=timezone.now)
    ended_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        indexes = [
            models.Index(fields=["user", "is_active"]),
            models.Index(fields=["device_fingerprint", "is_active"]),
        ]
        ordering = ["-last_seen_at"]

    def __str__(self):
        return f"{self.user} on {self.device_fingerprint[:12]}"

    @classmethod
    def deactivate_stale(cls):
        cutoff = timezone.now() - timedelta(
            minutes=getattr(settings, 'DEVICE_SESSION_TTL_MINUTES', 90)
        )
        cls.objects.filter(
            is_active=True, last_seen_at__lt=cutoff
        ).update(is_active=False, ended_at=timezone.now())

    def touch(self):
        self.last_seen_at = timezone.now()
        self.save(update_fields=["last_seen_at"])

    def end(self):
        self.is_active = False
        self.ended_at = timezone.now()
        self.save(update_fields=["is_active", "ended_at"])
