import logging
from django.utils import timezone
from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from rest_framework_simplejwt.tokens import RefreshToken
from security.models import UserDeviceSession
from security.utils import (
    get_client_ip, get_device_fingerprint,
    get_geo_country, get_user_agent,
)

audit_logger = logging.getLogger("audit")

class SecureTokenObtainPairSerializer(TokenObtainPairSerializer):
    device_fingerprint = serializers.CharField(
        write_only=True, required=False, max_length=128
    )

    def validate(self, attrs):
        data = super().validate(attrs)
        request = self.context.get("request")
        if not request:
            return data
            
        fingerprint = get_device_fingerprint(request)
        ip_address = get_client_ip(request)
        user_agent = get_user_agent(request)
        geo_country = get_geo_country(request)

        UserDeviceSession.deactivate_stale()
        conflicting_session = (
            UserDeviceSession.objects.filter(
                user=self.user, is_active=True
            )
            .exclude(device_fingerprint=fingerprint)
            .first()
        )
        if conflicting_session:
            audit_logger.warning(
                "login_blocked user_id=%s reason=active_device "
                "ip=%s device=%s",
                self.user.pk, ip_address, fingerprint,
            )
            raise serializers.ValidationError({
                "detail": (
                    "This account is already active on another "
                    "device. Log out there or wait for the device "
                    "session to expire."
                )
            })

        refresh = RefreshToken(data["refresh"])
        UserDeviceSession.objects.update_or_create(
            user=self.user,
            device_fingerprint=fingerprint,
            defaults={
                "ip_address": ip_address,
                "user_agent": user_agent,
                "geo_country": geo_country,
                "jwt_jti": refresh.get("jti", ""),
                "is_active": True,
                "last_seen_at": timezone.now(),
                "ended_at": None,
            },
        )
        audit_logger.info(
            "login_success user_id=%s ip=%s "
            "geo_country=%s device=%s",
            self.user.pk, ip_address,
            geo_country, fingerprint,
        )
        data["device_fingerprint"] = fingerprint
        return data
