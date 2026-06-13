import os
from django.core.asgi import get_asgi_application

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')
django_asgi_app = get_asgi_application()

from channels.routing import ProtocolTypeRouter, URLRouter
from django.urls import path
from security.middleware import JWTAuthMiddlewareStack
from exams.consumers import ProctorConsumer, ExamSessionConsumer

application = ProtocolTypeRouter({
    "http": django_asgi_app,
    "websocket": JWTAuthMiddlewareStack(
        URLRouter([
            path("ws/proctors/", ProctorConsumer.as_asgi()),
            path("ws/exam/<uuid:session_id>/", ExamSessionConsumer.as_asgi()),
        ])
    ),
})
