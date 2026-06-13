import uuid
from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import models
from django.utils import timezone

class Exam(models.Model):
    title = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    starts_at = models.DateTimeField(null=True, blank=True)
    ends_at = models.DateTimeField(null=True, blank=True)
    duration_minutes = models.PositiveIntegerField(default=60)
    is_active = models.BooleanField(default=True)
    enable_video_streaming = models.BooleanField(
        default=False,
        help_text="Если включено, транслирует видео проктору. Выключено для Privacy-Preserving."
    )
    allowed_ip_cidrs = models.TextField(
        blank=True,
        help_text="Comma-separated IPs or CIDR ranges",
    )
    allowed_country_codes = models.CharField(
        max_length=255, blank=True,
        help_text="Comma-separated ISO country codes",
    )
    require_geolocation = models.BooleanField(default=False)
    created_by = models.ForeignKey(
        get_user_model(), null=True, blank=True,
        on_delete=models.SET_NULL,
        related_name="created_exams",
    )
    proctors = models.ManyToManyField(
        get_user_model(), related_name="managed_exams", blank=True
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return self.title

    @property
    def allowed_countries(self):
        return {
            code.strip().upper()
            for code in self.allowed_country_codes.split(",")
            if code.strip()
        }

    @property
    def allowed_networks(self):
        return [
            item.strip()
            for item in self.allowed_ip_cidrs.split(",")
            if item.strip()
        ]

class Question(models.Model):
    SINGLE_CHOICE = "single_choice"
    TEXT = "text"
    QUESTION_TYPES = (
        (SINGLE_CHOICE, "Single choice"),
        (TEXT, "Text"),
    )
    exam = models.ForeignKey(
        Exam, on_delete=models.CASCADE,
        related_name="questions",
    )
    text = models.TextField()
    media = models.FileField(
        upload_to="question_media/", blank=True
    )
    question_type = models.CharField(
        max_length=32, choices=QUESTION_TYPES,
        default=SINGLE_CHOICE,
    )
    order = models.PositiveIntegerField(default=0)
    points = models.PositiveIntegerField(default=1)

    class Meta:
        ordering = ["order", "id"]
        unique_together = ("exam", "order")

class Choice(models.Model):
    question = models.ForeignKey(
        Question, on_delete=models.CASCADE,
        related_name="choices",
    )
    text = models.CharField(max_length=1000)
    is_correct = models.BooleanField(default=False)
    order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["order", "id"]

class ExamSession(models.Model):
    ACTIVE = "active"
    BLOCKED = "blocked"
    SUBMITTED = "submitted"
    EXPIRED = "expired"
    STATUS_CHOICES = (
        (ACTIVE, "Active"),
        (BLOCKED, "Blocked"),
        (SUBMITTED, "Submitted"),
        (EXPIRED, "Expired"),
    )

    id = models.UUIDField(
        primary_key=True, default=uuid.uuid4,
        editable=False,
    )
    exam = models.ForeignKey(
        Exam, on_delete=models.CASCADE,
        related_name="sessions",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="exam_sessions",
    )
    status = models.CharField(
        max_length=32, choices=STATUS_CHOICES,
        default=ACTIVE,
    )
    started_at = models.DateTimeField(default=timezone.now)
    completed_at = models.DateTimeField(
        null=True, blank=True
    )
    locked_reason = models.CharField(
        max_length=255, blank=True
    )
    ip_address = models.GenericIPAddressField(
        null=True, blank=True
    )
    user_agent = models.TextField(blank=True)
    geo_country = models.CharField(max_length=2, blank=True)
    device_fingerprint = models.CharField(max_length=128)
    last_seen_at = models.DateTimeField(default=timezone.now)
    
    fullscreen_exit_count = models.PositiveIntegerField(
        default=0
    )
    blur_count = models.PositiveIntegerField(default=0)
    visibility_hidden_count = models.PositiveIntegerField(
        default=0
    )
    grade = models.PositiveIntegerField(null=True, blank=True)
    is_annulled = models.BooleanField(default=False)
    is_accepted = models.BooleanField(default=False)
    is_video_streaming_enabled = models.BooleanField(default=False)

    class Meta:
        indexes = [
            models.Index(fields=["user", "status"]),
            models.Index(fields=["exam", "status"]),
            models.Index(
                fields=["device_fingerprint", "status"]
            ),
        ]
        ordering = ["-started_at"]

    @property
    def is_finished(self):
        return self.status in {
            self.BLOCKED, self.SUBMITTED, self.EXPIRED
        }

class ProctorEvent(models.Model):
    TAB_SWITCH = "tab_switch"
    FULLSCREEN_EXIT = "fullscreen_exit"
    WINDOW_BLUR = "window_blur"
    NO_FACE = "no_face"
    STRANGER = "stranger"
    MULTIPLE_FACES = "multiple_faces"
    PHONE_DETECTED = "phone_detected"
    BIOMETRIC_MISMATCH = "biometric_mismatch"
    COPY_ATTEMPT = "copy_attempt"
    GEO_MISMATCH = "geo_mismatch"
    IP_MISMATCH = "ip_mismatch"
    DEVICE_MISMATCH = "device_mismatch"
    MANUAL_BLOCK = "manual_block"
    EVENT_TYPES = (
        (TAB_SWITCH, "Tab switching"),
        (FULLSCREEN_EXIT, "Fullscreen exit"),
        (WINDOW_BLUR, "Window blur"),
        (NO_FACE, "No face detected"),
        (STRANGER, "Presence of strangers"),
        (MULTIPLE_FACES, "Multiple faces"),
        (PHONE_DETECTED, "Phone detected"),
        (BIOMETRIC_MISMATCH, "Biometric mismatch"),
        (COPY_ATTEMPT, "Copy attempt"),
        (GEO_MISMATCH, "Geolocation mismatch"),
        (IP_MISMATCH, "IP restriction mismatch"),
        (DEVICE_MISMATCH, "Device mismatch"),
        (MANUAL_BLOCK, "Manual block"),
    )

    session = models.ForeignKey(
        ExamSession, on_delete=models.CASCADE,
        related_name="events",
    )
    event_type = models.CharField(
        max_length=32, choices=EVENT_TYPES
    )
    message = models.CharField(max_length=255, blank=True)
    payload = models.JSONField(default=dict, blank=True)
    auto_blocked = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(
                fields=["event_type", "created_at"]
            ),
            models.Index(
                fields=["session", "created_at"]
            ),
        ]

class Snapshot(models.Model):
    PENDING = "pending"
    COMPLETED = "completed"
    FAILED = "failed"
    UNKNOWN = "unknown"
    VERIFIED = "verified"
    MISMATCH = "mismatch"
    
    session = models.ForeignKey(
        ExamSession, on_delete=models.CASCADE,
        related_name="snapshots",
    )
    image = models.ImageField(upload_to="snapshots/")
    face_count = models.PositiveIntegerField(
        null=True, blank=True
    )
    no_face = models.BooleanField(default=False)
    stranger_detected = models.BooleanField(default=False)
    phone_detected = models.BooleanField(default=False)
    second_person_detected = models.BooleanField(
        default=False
    )
    detected_objects = models.JSONField(
        default=list, blank=True
    )
    biometric_status = models.CharField(
        max_length=32, default=UNKNOWN
    )
    biometric_score = models.FloatField(
        null=True, blank=True
    )
    analysis_status = models.CharField(
        max_length=32, default=PENDING
    )
    metadata = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    analyzed_at = models.DateTimeField(
        null=True, blank=True
    )

class StudentBiometricProfile(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="biometric_profile",
    )
    reference_photo = models.ImageField(
        upload_to="reference_photos/"
    )
    face_embedding = models.JSONField(
        default=list, blank=True
    )
    verified_at = models.DateTimeField(
        null=True, blank=True
    )
    updated_at = models.DateTimeField(auto_now=True)
