from django.conf import settings
from django.utils import timezone
from exams.models import Snapshot

def _object_labels(objects):
    labels = []
    for item in objects or []:
        if isinstance(item, str):
            labels.append(item.lower())
        elif isinstance(item, dict):
            labels.append(
                str(item.get("label", "")).lower()
            )
    return labels

def analyze_snapshot(snapshot):
    metadata = snapshot.metadata or {}
    if getattr(settings, 'SNAPSHOT_ANALYSIS_BACKEND', 'metadata_stub') != "metadata_stub":
        snapshot.analysis_status = Snapshot.PENDING
        snapshot.save(
            update_fields=["analysis_status"]
        )
        return snapshot

    face_count = metadata.get(
        "face_count_hint", snapshot.face_count
    )
    objects = metadata.get("detected_objects_hint", [])
    biometric_score = metadata.get(
        "biometric_score_hint"
    )
    labels = _object_labels(objects)
    person_count = labels.count("person")

    snapshot.face_count = face_count
    snapshot.no_face = (
        face_count == 0
        if face_count is not None
        else False
    )
    snapshot.second_person_detected = bool(
        (face_count is not None and face_count > 1)
        or person_count > 1
    )
    snapshot.stranger_detected = (
        snapshot.second_person_detected
    )
    snapshot.phone_detected = any(
        label in {"phone", "cell phone", "mobile phone"}
        for label in labels
    )
    snapshot.detected_objects = objects

    if biometric_score is None:
        snapshot.biometric_status = Snapshot.UNKNOWN
        snapshot.biometric_score = None
    else:
        snapshot.biometric_score = float(biometric_score)
        snapshot.biometric_status = (
            Snapshot.VERIFIED
            if snapshot.biometric_score
            >= getattr(settings, 'BIOMETRIC_MATCH_THRESHOLD', 0.8)
            else Snapshot.MISMATCH
        )

    snapshot.analysis_status = Snapshot.COMPLETED
    snapshot.analyzed_at = timezone.now()
    snapshot.save(update_fields=[
        "face_count", "no_face",
        "stranger_detected", "phone_detected",
        "second_person_detected", "detected_objects",
        "biometric_status", "biometric_score",
        "analysis_status", "analyzed_at",
    ])
    return snapshot
