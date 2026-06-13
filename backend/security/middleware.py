import urllib.parse
from channels.auth import AuthMiddlewareStack
from channels.db import database_sync_to_async
from django.contrib.auth.models import AnonymousUser
from django.utils import timezone
from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.exceptions import InvalidToken, TokenError
from security.models import UserDeviceSession

@database_sync_to_async
def get_user_for_token(raw_token, fingerprint):
    authenticator = JWTAuthentication()
    try:
        validated_token = authenticator.get_validated_token(raw_token)
        user = authenticator.get_user(validated_token)
    except (InvalidToken, TokenError):
        return AnonymousUser()

    if fingerprint:
        UserDeviceSession.objects.filter(
            user=user,
            device_fingerprint=fingerprint,
            is_active=True,
        ).update(last_seen_at=timezone.now())
    return user


class JWTAuthMiddleware:
    def __init__(self, inner):
        self.inner = inner

    async def __call__(self, scope, receive, send):
        query_string = scope.get("query_string", b"").decode("utf-8")
        params = urllib.parse.parse_qs(query_string)
        token = params.get("token", [None])[0]
        fingerprint = params.get("device", [None])[0]
        
        if token:
            scope["user"] = await get_user_for_token(token, fingerprint)
            
        return await self.inner(scope, receive, send)


def JWTAuthMiddlewareStack(inner):
    return AuthMiddlewareStack(JWTAuthMiddleware(inner))


class ContentProtectionHeadersMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        response.setdefault("Cache-Control", "no-store, private")
        response.setdefault("Pragma", "no-cache")
        response.setdefault("X-Content-Type-Options", "nosniff")
        response.setdefault("Referrer-Policy", "same-origin")
        
        if request.path.startswith(("/api/docs/", "/api/redoc/")):
            csp = (
                "default-src 'self'; "
                "img-src 'self' data: blob:; "
                "media-src 'self' blob:; "
                "connect-src 'self' ws: wss:; "
                "script-src 'self' 'unsafe-inline'; "
                "style-src 'self' 'unsafe-inline'; "
                "font-src 'self' data:"
            )
        else:
            csp = (
                "default-src 'self'; "
                "img-src 'self' data: blob:; "
                "media-src 'self' blob:; "
                "connect-src 'self' ws: wss:; "
                "script-src 'self'; "
                "style-src 'self' 'unsafe-inline'"
            )
        response.setdefault("Content-Security-Policy", csp)
        return response
