from channels.db import database_sync_to_async
from channels.generic.websocket import (
    AsyncJsonWebsocketConsumer,
)
from exams.models import ExamSession

@database_sync_to_async
def can_watch_session(user, session_id):
    if not user or not user.is_authenticated:
        return False
    if user.is_staff:
        return True
    return ExamSession.objects.filter(
        pk=session_id, user=user
    ).exists()


class ProctorConsumer(AsyncJsonWebsocketConsumer):
    async def connect(self):
        user = self.scope.get("user")
        if (
            not user
            or not user.is_authenticated
            or not user.is_staff
        ):
            await self.close(code=4403)
            return
        await self.channel_layer.group_add(
            "proctors", self.channel_name
        )
        await self.accept()
        await self.send_json({
            "type": "connected", "role": "proctor"
        })

    async def disconnect(self, close_code):
        await self.channel_layer.group_discard(
            "proctors", self.channel_name
        )

    async def proctor_event(self, event):
        await self.send_json(event["payload"])


class ExamSessionConsumer(AsyncJsonWebsocketConsumer):
    async def connect(self):
        self.session_id = self.scope[
            "url_route"
        ]["kwargs"]["session_id"]
        if not await can_watch_session(
            self.scope.get("user"), self.session_id
        ):
            await self.close(code=4403)
            return
        self.group_name = (
            f"exam_session_{self.session_id}"
        )
        await self.channel_layer.group_add(
            self.group_name, self.channel_name
        )
        await self.accept()
        await self.send_json({
            "type": "connected",
            "session_id": str(self.session_id),
        })

    async def disconnect(self, close_code):
        if hasattr(self, "group_name"):
            await self.channel_layer.group_discard(
                self.group_name, self.channel_name
            )

    async def exam_event(self, event):
        await self.send_json(event["payload"])
    
    async def receive_json(self, content):
        payload = content.get("payload", {})
        event_type = payload.get("event_type")
        message = payload.get("message", "")
        if event_type in ["video_frame", "screen_frame"]:
            await self.channel_layer.group_send(
                "proctors",
                {
                    "type": "proctor_event",
                    "payload": {
                        "type": event_type,
                        "session_id": str(self.session_id),
                        "image": payload.get("image")
                    }
                }
            )
            return
            
        import time
        now = time.time()
        if not hasattr(self, 'last_violation_time'):
            self.last_violation_time = 0
            
        if event_type:
            if now - self.last_violation_time < 1.0:
                return
            self.last_violation_time = now
            
            # Send ack to student so they know violation was registered
            await self.send_json({
                "type": "violation_ack",
                "event_type": event_type,
                "message": message
            })
            
            from exams.services import record_violation, record_browser_activity
            from exams.models import ProctorEvent
            import asyncio
            
            @database_sync_to_async
            def save_event():
                session = ExamSession.objects.filter(pk=self.session_id).select_related('user').first()
                if session:
                    if event_type in [ProctorEvent.TAB_SWITCH, ProctorEvent.FULLSCREEN_EXIT, ProctorEvent.WINDOW_BLUR]:
                        record_browser_activity(session, event_type, payload)
                    else:
                        record_violation(session, event_type, message, payload)
            
            # Non-blocking save
            asyncio.create_task(save_event())
