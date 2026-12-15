from django.urls import path
from rest_framework_simplejwt.views import TokenRefreshView

from .views import (
    ConversationListCreateView,
    LoginView,
    LogoutView,
    MessageListCreateView,
    MessageReactionToggleView,
    MeView,
    RegisterView,
    UserListView,
)

urlpatterns = [
    path("auth/register/", RegisterView.as_view(), name="register"),
    path("auth/login/", LoginView.as_view(), name="login"),
    path("auth/logout/", LogoutView.as_view(), name="logout"),
    path("auth/me/", MeView.as_view(), name="me"),
    path("auth/token/refresh/", TokenRefreshView.as_view(), name="token_refresh"),
    path("users/", UserListView.as_view(), name="user_list"),
    path("conversations/", ConversationListCreateView.as_view(), name="conversations"),
    path(
        "conversations/<uuid:conversation_id>/messages/",
        MessageListCreateView.as_view(),
        name="conversation_messages",
    ),
    path(
        "messages/<uuid:message_id>/reactions/",
        MessageReactionToggleView.as_view(),
        name="message_reactions",
    ),
]
