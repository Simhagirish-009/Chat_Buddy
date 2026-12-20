import tempfile
from unittest.mock import AsyncMock, patch

from asgiref.sync import async_to_sync
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import RefreshToken

from .models import Conversation, Message, MessageAttachment, MessageReaction
from .socket import (
    _get_cors_allowed_origins,
    authenticate_socket_token_sync,
    create_socket_message_sync,
    is_conversation_member_sync,
    join_conversation,
    send_message,
    sio,
    toggle_socket_reaction_sync,
)

User = get_user_model()

TEST_REST = {
    "DEFAULT_AUTHENTICATION_CLASSES": (
        "rest_framework_simplejwt.authentication.JWTAuthentication",
    ),
    "DEFAULT_PERMISSION_CLASSES": (
        "rest_framework.permissions.IsAuthenticated",
    ),
    "DEFAULT_THROTTLE_RATES": {"auth": "1000/min"},
}
FAST_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]


@override_settings(REST_FRAMEWORK=TEST_REST, PASSWORD_HASHERS=FAST_HASHERS)
class AuthTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="asha",
            email="asha@example.com",
            phone_number="+919811122334",
            display_name="Asha",
            password="StrongPassword123!",
        )

    def test_register_and_validation(self):
        url = reverse("register")
        bad = self.client.post(
            url,
            {"username": "maya", "password": "StrongPassword123!", "password2": "x"},
            format="json",
        )
        self.assertEqual(bad.status_code, status.HTTP_400_BAD_REQUEST)

        ok = self.client.post(
            url,
            {
                "username": "maya",
                "display_name": "Maya",
                "email": "maya@example.com",
                "password": "StrongPassword123!",
                "password2": "StrongPassword123!",
            },
            format="json",
        )
        self.assertEqual(ok.status_code, status.HTTP_201_CREATED)
        self.assertIn("access", ok.data)
        self.assertIn("refresh", ok.data)

    def test_login_and_logout_blacklist(self):
        login_url = reverse("login")
        for identifier in ("asha", "asha@example.com", "+91 98111 22334"):
            res = self.client.post(
                login_url,
                {"identifier": identifier, "password": "StrongPassword123!"},
                format="json",
            )
            self.assertEqual(res.status_code, status.HTTP_200_OK)

        wrong = self.client.post(
            login_url,
            {"identifier": "asha", "password": "wrong"},
            format="json",
        )
        self.assertEqual(wrong.status_code, status.HTTP_401_UNAUTHORIZED)

        tokens = self.client.post(
            login_url,
            {"identifier": "asha", "password": "StrongPassword123!"},
            format="json",
        ).data
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")

        out = self.client.post(
            reverse("logout"), {"refresh": tokens["refresh"]}, format="json"
        )
        self.assertEqual(out.status_code, status.HTTP_205_RESET_CONTENT)

        refreshed = self.client.post(
            reverse("token_refresh"), {"refresh": tokens["refresh"]}, format="json"
        )
        self.assertEqual(refreshed.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_me_requires_auth_and_updates_profile(self):
        me_url = reverse("me")
        self.assertEqual(self.client.get(me_url).status_code, status.HTTP_401_UNAUTHORIZED)

        self.client.force_authenticate(user=self.user)
        res = self.client.patch(me_url, {"display_name": "Asha V."}, format="json")
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data["display_name"], "Asha V.")


@override_settings(REST_FRAMEWORK=TEST_REST, PASSWORD_HASHERS=FAST_HASHERS)
class ChatAuthorizationTests(APITestCase):
    def setUp(self):
        self.asha = User.objects.create_user(
            username="asha", email="asha@example.com", password="StrongPassword123!"
        )
        self.maya = User.objects.create_user(
            username="maya", email="maya@example.com", password="StrongPassword123!"
        )
        self.outsider = User.objects.create_user(
            username="outsider", email="out@example.com", password="StrongPassword123!"
        )

    def test_user_list_excludes_self(self):
        self.client.force_authenticate(user=self.asha)
        res = self.client.get(reverse("user_list"), {"search": "maya"})
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual([u["username"] for u in res.data], ["maya"])

    def test_conversation_and_message_authorization(self):
        self.client.force_authenticate(user=self.asha)
        conv_res = self.client.post(
            reverse("conversations"),
            {"member_ids": [str(self.maya.id)]},
            format="json",
        )
        self.assertEqual(conv_res.status_code, status.HTTP_201_CREATED)
        conv_id = conv_res.data["id"]

        # Sending a second direct request returns existing chat instead of duplicating
        dup_res = self.client.post(
            reverse("conversations"),
            {"member_ids": [str(self.maya.id)]},
            format="json",
        )
        self.assertEqual(dup_res.data["id"], conv_id)

        msg_url = reverse("conversation_messages", kwargs={"conversation_id": conv_id})

        # Unauthenticated -> 401
        self.client.force_authenticate(user=None)
        self.assertEqual(self.client.get(msg_url).status_code, status.HTTP_401_UNAUTHORIZED)

        # Non-member -> 403
        self.client.force_authenticate(user=self.outsider)
        self.assertEqual(self.client.get(msg_url).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(
            self.client.post(msg_url, {"body": "Hello"}, format="json").status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(len(self.client.get(reverse("conversations")).data), 0)

        # Member can send and read messages
        self.client.force_authenticate(user=self.asha)
        sent = self.client.post(msg_url, {"body": "Hi Maya!"}, format="json")
        self.assertEqual(sent.status_code, status.HTTP_201_CREATED)

        self.client.force_authenticate(user=self.maya)
        listed = self.client.get(msg_url)
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertEqual(len(listed.data), 1)
        self.assertEqual(listed.data[0]["body"], "Hi Maya!")

    def test_socket_jwt_authentication(self):
        access = str(RefreshToken.for_user(self.asha).access_token)
        self.assertEqual(authenticate_socket_token_sync(access).id, self.asha.id)
        self.assertIsNone(authenticate_socket_token_sync("bad.token"))
        self.assertEqual(Conversation.objects.count(), 0)

    def test_socket_cors_allows_all_origins_in_dev(self):
        with override_settings(CORS_ALLOW_ALL_ORIGINS=True):
            self.assertEqual(_get_cors_allowed_origins(), "*")
        with override_settings(CORS_ALLOW_ALL_ORIGINS=False):
            origins = _get_cors_allowed_origins()
            self.assertIn("http://localhost:5173", origins)
            self.assertIn("http://localhost:5174", origins)

    def test_socket_membership_and_send_message(self):
        conv = Conversation.objects.create(is_group=False, created_by=self.asha)
        conv.members.add(self.asha, self.maya)

        self.assertTrue(is_conversation_member_sync(self.asha.id, conv.id))
        self.assertFalse(is_conversation_member_sync(self.outsider.id, conv.id))
        self.assertFalse(is_conversation_member_sync(self.asha.id, "not-a-uuid"))

        # Outsider cannot send via socket
        msg_data, _, err = create_socket_message_sync(
            self.outsider.id, conv.id, "Sneaky"
        )
        self.assertIsNone(msg_data)
        self.assertIsNotNone(err)

        # Empty message rejected
        msg_data, _, err = create_socket_message_sync(self.asha.id, conv.id, "   ")
        self.assertIsNone(msg_data)
        self.assertIsNotNone(err)

        # Async ASGI join_conversation & send_message handlers
        with (
            patch.object(
                sio, "get_session", new=AsyncMock(return_value={"user_id": str(self.asha.id)})
            ),
            patch.object(sio, "enter_room", new=AsyncMock()) as mock_enter,
            patch.object(sio, "emit", new=AsyncMock()) as mock_emit,
        ):
            join_res = async_to_sync(join_conversation)(
                "sid-1", {"conversation_id": str(conv.id)}
            )
            self.assertTrue(join_res["ok"])
            mock_enter.assert_any_await("sid-1", f"conv:{conv.id}")

            send_res = async_to_sync(send_message)(
                "sid-1", {"conversation_id": str(conv.id), "body": "Hello via ASGI"}
            )
            self.assertTrue(send_res["ok"])
            self.assertEqual(send_res["message"]["body"], "Hello via ASGI")
            self.assertEqual(send_res["message"]["conversation"], str(conv.id))
            self.assertEqual(Message.objects.filter(conversation=conv).count(), 1)
            mock_emit.assert_any_await(
                "new_message", send_res["message"], room=f"conv:{conv.id}"
            )

    def test_message_reactions_rest_and_socket_sync(self):
        conv = Conversation.objects.create(is_group=False, created_by=self.asha)
        conv.members.add(self.asha, self.maya)
        msg = Message.objects.create(conversation=conv, sender=self.asha, body="Nice!")

        # Outsider cannot react
        payload, err = toggle_socket_reaction_sync(self.outsider.id, msg.id, "👍")
        self.assertIsNone(payload)
        self.assertIsNotNone(err)

        url = reverse("message_reactions", kwargs={"message_id": msg.id})
        self.client.force_authenticate(user=self.outsider)
        self.assertEqual(
            self.client.post(url, {"emoji": "👍"}, format="json").status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Members can add and toggle off reactions
        self.client.force_authenticate(user=self.asha)
        res1 = self.client.post(url, {"emoji": "👍"}, format="json")
        self.assertEqual(res1.status_code, status.HTTP_200_OK)
        self.assertTrue(res1.data["active"])
        self.assertEqual(res1.data["reactions"][0]["count"], 1)

        self.client.force_authenticate(user=self.maya)
        res2 = self.client.post(url, {"emoji": "👍"}, format="json")
        self.assertEqual(res2.status_code, status.HTTP_200_OK)
        self.assertEqual(res2.data["reactions"][0]["count"], 2)
        self.assertEqual(MessageReaction.objects.filter(message=msg).count(), 2)

        # Toggle off for Maya
        res3 = self.client.post(url, {"emoji": "👍"}, format="json")
        self.assertFalse(res3.data["active"])
        self.assertEqual(res3.data["reactions"][0]["count"], 1)

        # Message list includes grouped reactions
        list_res = self.client.get(
            reverse("conversation_messages", kwargs={"conversation_id": conv.id})
        )
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        self.assertEqual(list_res.data[0]["reactions"][0]["emoji"], "👍")
        self.assertEqual(list_res.data[0]["reactions"][0]["count"], 1)


@override_settings(REST_FRAMEWORK=TEST_REST, PASSWORD_HASHERS=FAST_HASHERS)
class MultimediaAttachmentTests(APITestCase):
    def setUp(self):
        self.temp_media = tempfile.TemporaryDirectory()
        self.override = override_settings(MEDIA_ROOT=self.temp_media.name)
        self.override.enable()

        self.asha = User.objects.create_user(
            username="asha", email="asha@example.com", password="StrongPassword123!"
        )
        self.maya = User.objects.create_user(
            username="maya", email="maya@example.com", password="StrongPassword123!"
        )
        self.outsider = User.objects.create_user(
            username="outsider", email="out@example.com", password="StrongPassword123!"
        )
        self.conv = Conversation.objects.create(is_group=False, created_by=self.asha)
        self.conv.members.add(self.asha, self.maya)
        self.msg_url = reverse(
            "conversation_messages", kwargs={"conversation_id": self.conv.id}
        )

    def tearDown(self):
        self.override.disable()
        self.temp_media.cleanup()
        super().tearDown()

    def test_upload_image_without_caption_and_range_serve(self):
        self.client.force_authenticate(user=self.asha)
        img = SimpleUploadedFile(
            "sunset.png",
            b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR",
            content_type="image/png",
        )
        res = self.client.post(self.msg_url, {"files": [img]}, format="multipart")
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data["body"], "")
        self.assertEqual(len(res.data["attachments"]), 1)

        att = res.data["attachments"][0]
        self.assertEqual(att["file_name"], "sunset.png")
        self.assertEqual(att["media_type"], "image")
        self.assertIn("/media/chat_attachments/", att["url"])

        # Media endpoint serves full content and HTTP 206 byte ranges
        media_path = att["url"].split("/media/", 1)[1]
        full_resp = self.client.get(f"/media/{media_path}")
        self.assertEqual(full_resp.status_code, 200)
        self.assertEqual(full_resp["Accept-Ranges"], "bytes")
        b"".join(full_resp.streaming_content)

        range_resp = self.client.get(f"/media/{media_path}", HTTP_RANGE="bytes=0-3")
        self.assertEqual(range_resp.status_code, 206)
        self.assertEqual(range_resp["Content-Range"], f"bytes 0-3/{att['file_size']}")
        self.assertEqual(b"".join(range_resp.streaming_content), b"\x89PNG")

        # Reacting to image-only message generates media preview
        payload, err = toggle_socket_reaction_sync(
            self.maya.id, res.data["id"], "❤️"
        )
        self.assertIsNone(err)
        self.assertEqual(payload["message_preview"], "📷 Photo")

    def test_upload_multiple_multimedia_types_with_caption(self):
        self.client.force_authenticate(user=self.asha)
        vid = SimpleUploadedFile("clip.mp4", b"ftypmp42", content_type="video/mp4")
        aud = SimpleUploadedFile("voice.mp3", b"ID3audio", content_type="audio/mpeg")
        doc = SimpleUploadedFile("notes.pdf", b"%PDF-1.4", content_type="application/pdf")

        res = self.client.post(
            self.msg_url,
            {"body": "Check these out", "files": [vid, aud, doc]},
            format="multipart",
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data["body"], "Check these out")
        types = [a["media_type"] for a in res.data["attachments"]]
        self.assertEqual(types, ["video", "audio", "file"])
        self.assertEqual(MessageAttachment.objects.count(), 3)

        # Conversation list exposes last_message with attachments
        conv_list = self.client.get(reverse("conversations"))
        self.assertEqual(conv_list.status_code, status.HTTP_200_OK)
        self.assertEqual(len(conv_list.data[0]["last_message"]["attachments"]), 3)

    def test_upload_validation_and_authorization(self):
        # Empty payload rejected
        self.client.force_authenticate(user=self.asha)
        empty_res = self.client.post(self.msg_url, {}, format="multipart")
        self.assertEqual(empty_res.status_code, status.HTTP_400_BAD_REQUEST)

        # Unsupported/dangerous file rejected
        bad_file = SimpleUploadedFile("payload.svg", b"<svg></svg>", content_type="image/svg+xml")
        bad_res = self.client.post(self.msg_url, {"files": [bad_file]}, format="multipart")
        self.assertEqual(bad_res.status_code, status.HTTP_400_BAD_REQUEST)

        # Oversized file rejected
        with patch("chat_app.media.MAX_ATTACHMENT_SIZE_BYTES", 5):
            big_file = SimpleUploadedFile("big.png", b"123456", content_type="image/png")
            big_res = self.client.post(self.msg_url, {"files": [big_file]}, format="multipart")
            self.assertEqual(big_res.status_code, status.HTTP_400_BAD_REQUEST)

        # Non-member cannot upload
        self.client.force_authenticate(user=self.outsider)
        img = SimpleUploadedFile("pic.jpg", b"jpgbytes", content_type="image/jpeg")
        forbidden = self.client.post(self.msg_url, {"files": [img]}, format="multipart")
        self.assertEqual(forbidden.status_code, status.HTTP_403_FORBIDDEN)
