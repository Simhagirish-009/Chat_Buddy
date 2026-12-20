import re
import uuid
from pathlib import Path

from django.conf import settings
from django.contrib.auth.models import AbstractUser
from django.db import models

UserRef = settings.AUTH_USER_MODEL


class User(AbstractUser):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    phone_number = models.CharField(max_length=20, unique=True, null=True, blank=True)
    email = models.EmailField(unique=True, null=True, blank=True)
    display_name = models.CharField(max_length=50, blank=True)

    def __str__(self):
        return self.display_name or self.username


class Conversation(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    title = models.CharField(max_length=100, blank=True)
    is_group = models.BooleanField(default=False)
    created_by = models.ForeignKey(
        UserRef, on_delete=models.SET_NULL, null=True, related_name="created_chats"
    )
    members = models.ManyToManyField(UserRef, related_name="conversations")
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.title or f"Chat {self.id}"


class Message(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    conversation = models.ForeignKey(
        Conversation, on_delete=models.CASCADE, related_name="messages"
    )
    sender = models.ForeignKey(
        UserRef, on_delete=models.SET_NULL, null=True, related_name="messages"
    )
    body = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]

    def __str__(self):
        preview = self.body[:30] if self.body else "[Attachment]"
        return f"{self.sender}: {preview}"


def attachment_upload_path(instance, filename):
    ext = Path(filename or "").suffix.lower()
    safe_stem = re.sub(r"[^a-zA-Z0-9._-]+", "_", Path(filename or "file").stem).strip("._") or "file"
    return f"chat_attachments/{instance.message.conversation_id}/{uuid.uuid4().hex}_{safe_stem[:60]}{ext}"


class MessageAttachment(models.Model):
    MEDIA_IMAGE = "image"
    MEDIA_VIDEO = "video"
    MEDIA_AUDIO = "audio"
    MEDIA_FILE = "file"
    MEDIA_TYPE_CHOICES = [
        (MEDIA_IMAGE, "Image"),
        (MEDIA_VIDEO, "Video"),
        (MEDIA_AUDIO, "Audio"),
        (MEDIA_FILE, "File"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    message = models.ForeignKey(
        Message, on_delete=models.CASCADE, related_name="attachments"
    )
    file = models.FileField(upload_to=attachment_upload_path, max_length=255)
    file_name = models.CharField(max_length=255)
    file_size = models.PositiveBigIntegerField(default=0)
    content_type = models.CharField(
        max_length=127, blank=True, default="application/octet-stream"
    )
    media_type = models.CharField(
        max_length=16, choices=MEDIA_TYPE_CHOICES, default=MEDIA_FILE
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]

    def __str__(self):
        return f"{self.media_type}: {self.file_name}"


class MessageReaction(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    message = models.ForeignKey(
        Message, on_delete=models.CASCADE, related_name="reactions"
    )
    user = models.ForeignKey(
        UserRef, on_delete=models.CASCADE, related_name="message_reactions"
    )
    emoji = models.CharField(max_length=16)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["message", "user", "emoji"],
                name="unique_message_user_emoji",
            )
        ]

    def __str__(self):
        return f"{self.user} reacted {self.emoji} on {self.message_id}"
