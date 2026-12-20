import uuid

import socketio
from asgiref.sync import sync_to_async
from decouple import Csv, config
from django.conf import settings
from django.contrib.auth import get_user_model
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import AccessToken

from .models import Conversation, Message, MessageReaction
from .serializers import MessageSerializer, build_message_preview, build_reactions_summary

User = get_user_model()


def _get_cors_allowed_origins():
    if getattr(settings, "CORS_ALLOW_ALL_ORIGINS", False):
        return "*"
    return config(
        "CORS_ALLOWED_ORIGINS",
        default="http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174",
        cast=Csv(),
    )


sio = socketio.AsyncServer(
    async_mode="asgi",
    cors_allowed_origins=_get_cors_allowed_origins(),
)


def _parse_uuid(value):
    try:
        return uuid.UUID(str(value))
    except (ValueError, TypeError, AttributeError):
        return None


def authenticate_socket_token_sync(raw_token):
    if not raw_token:
        return None
    try:
        token = AccessToken(raw_token)
        return User.objects.filter(pk=token.get("user_id"), is_active=True).first()
    except (TokenError, Exception):
        return None


def get_user_conversation_ids_sync(user_id):
    parsed_user = _parse_uuid(user_id)
    if parsed_user is None:
        return []
    return [
        str(cid)
        for cid in Conversation.objects.filter(members__id=parsed_user).values_list(
            "id", flat=True
        )
    ]


def is_conversation_member_sync(user_id, conversation_id):
    parsed_user = _parse_uuid(user_id)
    parsed_conv = _parse_uuid(conversation_id)
    if parsed_user is None or parsed_conv is None:
        return False
    return Conversation.objects.filter(
        pk=parsed_conv, members__id=parsed_user
    ).exists()


def serialize_message(message):
    data = MessageSerializer(message).data
    data["id"] = str(data["id"])
    data["conversation"] = str(data["conversation"])
    if data.get("sender") and data["sender"].get("id") is not None:
        data["sender"]["id"] = str(data["sender"]["id"])
    return data


def create_socket_message_sync(user_id, conversation_id, body):
    parsed_user = _parse_uuid(user_id)
    parsed_conv = _parse_uuid(conversation_id)
    if parsed_user is None or parsed_conv is None:
        return None, [], "Invalid user or conversation ID."

    text = body.strip() if isinstance(body, str) else ""
    if not text:
        return None, [], "Message body cannot be empty."

    conv = Conversation.objects.filter(
        pk=parsed_conv, members__id=parsed_user
    ).first()
    if conv is None:
        return None, [], "Conversation not found or access denied."

    user = User.objects.filter(pk=parsed_user, is_active=True).first()
    if user is None:
        return None, [], "Authenticated user not found."

    msg = Message.objects.create(conversation=conv, sender=user, body=text)
    msg_data = serialize_message(msg)
    member_ids = [str(uid) for uid in conv.members.values_list("id", flat=True)]
    return msg_data, member_ids, None


def toggle_socket_reaction_sync(user_id, message_id, emoji):
    parsed_user = _parse_uuid(user_id)
    parsed_msg = _parse_uuid(message_id)
    if parsed_user is None or parsed_msg is None:
        return None, "Invalid user or message ID."

    clean_emoji = emoji.strip() if isinstance(emoji, str) else ""
    if not clean_emoji or len(clean_emoji) > 16:
        return None, "Invalid emoji reaction."

    msg = (
        Message.objects.select_related("conversation")
        .filter(pk=parsed_msg, conversation__members__id=parsed_user)
        .first()
    )
    if msg is None:
        return None, "Message not found or access denied."

    user = User.objects.filter(pk=parsed_user, is_active=True).first()
    if user is None:
        return None, "Authenticated user not found."

    existing = MessageReaction.objects.filter(
        message=msg, user=user, emoji=clean_emoji
    ).first()
    if existing:
        existing.delete()
        active = False
    else:
        MessageReaction.objects.create(message=msg, user=user, emoji=clean_emoji)
        active = True

    msg = Message.objects.prefetch_related("attachments", "reactions__user").get(pk=msg.pk)
    payload = {
        "conversation_id": str(msg.conversation_id),
        "message_id": str(msg.id),
        "message_sender_id": str(msg.sender_id) if msg.sender_id else None,
        "message_preview": build_message_preview(msg),
        "emoji": clean_emoji,
        "active": active,
        "actor_id": str(user.id),
        "actor_name": user.display_name or user.username,
        "reactions": build_reactions_summary(msg),
    }
    return payload, None


authenticate_socket_token = sync_to_async(authenticate_socket_token_sync)
get_user_conversation_ids = sync_to_async(get_user_conversation_ids_sync)
is_conversation_member = sync_to_async(is_conversation_member_sync)
create_socket_message = sync_to_async(create_socket_message_sync)
toggle_socket_reaction = sync_to_async(toggle_socket_reaction_sync)


async def broadcast_message(msg_data, member_ids):
    conv_id = msg_data["conversation"]
    await sio.emit("new_message", msg_data, room=f"conv:{conv_id}")
    for member_id in member_ids:
        await sio.emit(
            "conversation_updated",
            {"conversation_id": conv_id, "last_message": msg_data},
            room=f"user:{member_id}",
        )


@sio.event
async def connect(sid, environ, auth):
    raw_token = (auth or {}).get("token", "") if isinstance(auth, dict) else ""
    if raw_token.lower().startswith("bearer "):
        raw_token = raw_token.split(" ", 1)[1].strip()
    user = await authenticate_socket_token(raw_token)
    if user is None:
        raise socketio.exceptions.ConnectionRefusedError("Authentication required")

    user_id = str(user.id)
    await sio.save_session(sid, {"user_id": user_id})
    await sio.enter_room(sid, f"user:{user_id}")
    for conv_id in await get_user_conversation_ids(user_id):
        await sio.enter_room(sid, f"conv:{conv_id}")


@sio.event
async def join_conversation(sid, data):
    session = await sio.get_session(sid)
    user_id = (session or {}).get("user_id")
    conversation_id = (data or {}).get("conversation_id")
    if not await is_conversation_member(user_id, conversation_id):
        return {"ok": False, "error": "Conversation not found or access denied."}

    conv_id = str(conversation_id)
    await sio.enter_room(sid, f"conv:{conv_id}")
    return {"ok": True, "conversation_id": conv_id}


@sio.event
async def leave_conversation(sid, data):
    conversation_id = (data or {}).get("conversation_id")
    if conversation_id:
        await sio.leave_room(sid, f"conv:{conversation_id}")
    return {"ok": True}


@sio.event
async def send_message(sid, data):
    session = await sio.get_session(sid)
    user_id = (session or {}).get("user_id")
    if not user_id:
        return {"ok": False, "error": "Authentication required."}

    conversation_id = (data or {}).get("conversation_id")
    body = (data or {}).get("body")
    msg_data, member_ids, error = await create_socket_message(
        user_id, conversation_id, body
    )
    if error:
        return {"ok": False, "error": error}

    await sio.enter_room(sid, f"conv:{msg_data['conversation']}")
    await broadcast_message(msg_data, member_ids)
    return {"ok": True, "message": msg_data}


@sio.event
async def toggle_reaction(sid, data):
    session = await sio.get_session(sid)
    user_id = (session or {}).get("user_id")
    if not user_id:
        return {"ok": False, "error": "Authentication required."}

    message_id = (data or {}).get("message_id")
    emoji = (data or {}).get("emoji")
    payload, error = await toggle_socket_reaction(user_id, message_id, emoji)
    if error:
        return {"ok": False, "error": error}

    await sio.emit(
        "message_reaction_updated",
        payload,
        room=f"conv:{payload['conversation_id']}",
    )
    return {"ok": True, **payload}
