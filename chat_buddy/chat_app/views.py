from asgiref.sync import async_to_sync
from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Max, Q
from django.shortcuts import get_object_or_404
from rest_framework import generics, status
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from .media import validate_uploaded_files
from .models import Conversation, Message, MessageAttachment
from .permissions import IsConversationMember
from .socket import (
    broadcast_message,
    serialize_message,
    sio,
    toggle_socket_reaction_sync,
)
from .serializers import (
    ConversationSerializer,
    LoginSerializer,
    MessageSerializer,
    RegisterSerializer,
    UserSerializer,
)

User = get_user_model()


def get_tokens(user):
    refresh = RefreshToken.for_user(user)
    return {"refresh": str(refresh), "access": str(refresh.access_token)}


class RegisterView(generics.CreateAPIView):
    serializer_class = RegisterSerializer
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response(
            {"user": UserSerializer(user).data, **get_tokens(user)},
            status=status.HTTP_201_CREATED,
        )


class LoginView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    def get_authenticate_header(self, request):
        return "Bearer"

    def post(self, request):
        serializer = LoginSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        user = serializer.validated_data["user"]
        return Response({"user": UserSerializer(user).data, **get_tokens(user)})


class LogoutView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        try:
            RefreshToken(request.data.get("refresh")).blacklist()
        except TokenError:
            return Response(
                {"detail": "Invalid or expired refresh token."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        return Response(status=status.HTTP_205_RESET_CONTENT)


class MeView(generics.RetrieveUpdateAPIView):
    serializer_class = UserSerializer

    def get_object(self):
        return self.request.user


class UserListView(generics.ListAPIView):
    serializer_class = UserSerializer

    def get_queryset(self):
        qs = User.objects.filter(is_active=True).exclude(pk=self.request.user.pk)
        q = self.request.query_params.get("search", "").strip()
        if q:
            qs = qs.filter(Q(username__icontains=q) | Q(display_name__icontains=q))
        return qs.order_by("username")[:30]


class ConversationListCreateView(APIView):
    def get(self, request):
        convs = (
            Conversation.objects.filter(members=request.user)
            .prefetch_related("members")
            .annotate(latest=Max("messages__created_at"))
            .order_by("-latest", "-created_at")
            .distinct()
        )
        return Response(
            ConversationSerializer(convs, many=True, context={"request": request}).data
        )

    def post(self, request):
        member_ids = [
            str(uid)
            for uid in request.data.get("member_ids", [])
            if str(uid) != str(request.user.id)
        ]
        if not member_ids:
            raise ValidationError({"member_ids": "Select at least one other user."})

        members = list(User.objects.filter(id__in=member_ids, is_active=True))
        if len(members) != len(set(member_ids)):
            raise ValidationError({"member_ids": "One or more users were not found."})

        is_group = bool(request.data.get("is_group", len(members) > 1))
        title = (request.data.get("title") or "").strip()

        if not is_group and len(members) == 1:
            existing = (
                Conversation.objects.filter(is_group=False, members=request.user)
                .filter(members=members[0])
                .distinct()
                .first()
            )
            if existing:
                return Response(
                    ConversationSerializer(existing, context={"request": request}).data,
                    status=status.HTTP_200_OK,
                )

        conv = Conversation.objects.create(
            title=title if is_group else "",
            is_group=is_group,
            created_by=request.user,
        )
        conv.members.add(request.user, *members)
        return Response(
            ConversationSerializer(conv, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class MessageListCreateView(generics.ListCreateAPIView):
    serializer_class = MessageSerializer
    permission_classes = [IsAuthenticated, IsConversationMember]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def _get_conversation(self):
        conv = get_object_or_404(Conversation, pk=self.kwargs["conversation_id"])
        self.check_object_permissions(self.request, conv)
        return conv

    def get_queryset(self):
        conv = self._get_conversation()
        return (
            conv.messages.select_related("sender")
            .prefetch_related("attachments", "reactions__user")
            .order_by("created_at")
        )

    def create(self, request, *args, **kwargs):
        conv = self._get_conversation()
        raw_body = request.data.get("body", "")
        body = raw_body.strip() if isinstance(raw_body, str) else ""

        uploaded_files = list(request.FILES.getlist("files"))
        if not uploaded_files and "file" in request.FILES:
            uploaded_files = [request.FILES["file"]]

        if not body and not uploaded_files:
            raise ValidationError({"detail": "Provide a message body or at least one file."})

        validated_files = validate_uploaded_files(uploaded_files)

        with transaction.atomic():
            msg = Message.objects.create(
                conversation=conv,
                sender=request.user,
                body=body,
            )
            for item in validated_files:
                MessageAttachment.objects.create(
                    message=msg,
                    file=item["file"],
                    file_name=item["file_name"],
                    file_size=item["file_size"],
                    content_type=item["content_type"],
                    media_type=item["media_type"],
                )

        msg = (
            Message.objects.select_related("sender")
            .prefetch_related("attachments", "reactions__user")
            .get(pk=msg.pk)
        )

        if sio.eio.sockets:
            member_ids = [str(uid) for uid in conv.members.values_list("id", flat=True)]
            async_to_sync(broadcast_message)(serialize_message(msg), member_ids)

        data = MessageSerializer(msg, context={"request": request}).data
        headers = self.get_success_headers(data)
        return Response(data, status=status.HTTP_201_CREATED, headers=headers)


class MessageReactionToggleView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, message_id):
        payload, error = toggle_socket_reaction_sync(
            request.user.id, message_id, request.data.get("emoji")
        )
        if error:
            code = (
                status.HTTP_403_FORBIDDEN
                if "denied" in error.lower() or "not found" in error.lower()
                else status.HTTP_400_BAD_REQUEST
            )
            return Response({"detail": error}, status=code)

        if sio.eio.sockets:
            async_to_sync(sio.emit)(
                "message_reaction_updated",
                payload,
                room=f"conv:{payload['conversation_id']}",
            )
        return Response(payload, status=status.HTTP_200_OK)
