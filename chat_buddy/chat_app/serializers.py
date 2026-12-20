import re

from django.contrib.auth import authenticate, get_user_model
from django.contrib.auth.password_validation import validate_password
from django.db.models import Q
from rest_framework import serializers
from rest_framework.exceptions import AuthenticationFailed

from .models import Conversation, Message, MessageAttachment

User = get_user_model()


class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["id", "username", "display_name", "email", "phone_number"]
        read_only_fields = ["id", "username"]


class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, validators=[validate_password])
    password2 = serializers.CharField(write_only=True)

    class Meta:
        model = User
        fields = ["username", "display_name", "email", "phone_number", "password", "password2"]
        extra_kwargs = {
            "email": {"required": False, "allow_blank": True, "allow_null": True},
            "phone_number": {"required": False, "allow_blank": True, "allow_null": True},
            "display_name": {"required": False},
        }

    def validate_email(self, value):
        value = (value or "").strip().lower()
        if not value:
            return None
        if User.objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError("This email is already registered.")
        return value

    def validate_phone_number(self, value):
        value = re.sub(r"[\s-]", "", value or "")
        if not value:
            return None
        if not re.fullmatch(r"\+?\d{7,15}", value):
            raise serializers.ValidationError("Enter a valid phone number.")
        if User.objects.filter(phone_number=value).exists():
            raise serializers.ValidationError("This phone number is already registered.")
        return value

    def validate(self, attrs):
        if attrs["password"] != attrs["password2"]:
            raise serializers.ValidationError({"password2": "Passwords do not match."})
        if not attrs.get("email") and not attrs.get("phone_number"):
            raise serializers.ValidationError("Provide an email or a phone number.")
        return attrs

    def create(self, validated_data):
        validated_data.pop("password2")
        password = validated_data.pop("password")
        validated_data["display_name"] = (
            validated_data.get("display_name") or validated_data["username"]
        )
        user = User(**validated_data)
        user.set_password(password)
        user.save()
        return user


class LoginSerializer(serializers.Serializer):
    identifier = serializers.CharField()
    password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate(self, attrs):
        identifier = attrs["identifier"].strip()
        phone = re.sub(r"[\s-]", "", identifier)
        user = User.objects.filter(
            Q(username=identifier) | Q(email__iexact=identifier) | Q(phone_number=phone)
        ).first()

        authed = (
            authenticate(
                self.context.get("request"),
                username=user.username,
                password=attrs["password"],
            )
            if user
            else None
        )
        if authed is None:
            raise AuthenticationFailed("Invalid credentials.")
        attrs["user"] = authed
        return attrs


def build_reactions_summary(message):
    grouped = {}
    for reaction in message.reactions.all():
        entry = grouped.setdefault(
            reaction.emoji,
            {"emoji": reaction.emoji, "count": 0, "user_ids": [], "users": []},
        )
        entry["count"] += 1
        entry["user_ids"].append(str(reaction.user_id))
        entry["users"].append(reaction.user.display_name or reaction.user.username)
    return list(grouped.values())


def build_message_preview(message):
    text = (message.body or "").strip()
    if text:
        return text[:60]
    attachments = list(message.attachments.all())
    if not attachments:
        return ""
    if len(attachments) == 1:
        att = attachments[0]
        label_map = {
            MessageAttachment.MEDIA_IMAGE: "📷 Photo",
            MessageAttachment.MEDIA_VIDEO: "🎬 Video",
            MessageAttachment.MEDIA_AUDIO: "🎵 Audio",
            MessageAttachment.MEDIA_FILE: f"📎 {att.file_name}",
        }
        return label_map.get(att.media_type, f"📎 {att.file_name}")[:60]
    return f"📎 {len(attachments)} attachments"


class MessageAttachmentSerializer(serializers.ModelSerializer):
    url = serializers.SerializerMethodField()

    class Meta:
        model = MessageAttachment
        fields = ["id", "file_name", "file_size", "content_type", "media_type", "url"]
        read_only_fields = fields

    def get_url(self, obj):
        if not obj.file:
            return ""
        url = obj.file.url
        request = self.context.get("request")
        return request.build_absolute_uri(url) if request else url


class MessageSerializer(serializers.ModelSerializer):
    sender = UserSerializer(read_only=True)
    body = serializers.CharField(required=False, allow_blank=True, default="")
    attachments = MessageAttachmentSerializer(many=True, read_only=True)
    reactions = serializers.SerializerMethodField()

    class Meta:
        model = Message
        fields = [
            "id",
            "conversation",
            "sender",
            "body",
            "attachments",
            "reactions",
            "created_at",
        ]
        read_only_fields = [
            "id",
            "conversation",
            "sender",
            "attachments",
            "reactions",
            "created_at",
        ]

    def get_reactions(self, obj):
        return build_reactions_summary(obj)


class ConversationSerializer(serializers.ModelSerializer):
    members = UserSerializer(many=True, read_only=True)
    last_message = serializers.SerializerMethodField()

    class Meta:
        model = Conversation
        fields = ["id", "title", "is_group", "members", "last_message", "created_at"]
        read_only_fields = fields

    def get_last_message(self, obj):
        msg = (
            obj.messages.select_related("sender")
            .prefetch_related("attachments", "reactions__user")
            .order_by("-created_at")
            .first()
        )
        return MessageSerializer(msg, context=self.context).data if msg else None
