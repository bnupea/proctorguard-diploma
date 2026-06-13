from rest_framework.permissions import BasePermission
from security.models import UserDeviceSession
from security.utils import get_device_fingerprint

class DeviceBoundPermission(BasePermission):
    message = (
        "This JWT is not bound to the active device "
        "for this account."
    )

    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
            
        UserDeviceSession.deactivate_stale()
        fingerprint = get_device_fingerprint(request)
        
        return UserDeviceSession.objects.filter(
            user=request.user,
            device_fingerprint=fingerprint,
            is_active=True,
        ).exists()
