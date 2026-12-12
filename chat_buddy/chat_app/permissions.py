from rest_framework.permissions import BasePermission


class IsConversationMember(BasePermission):
    """Allow access only to users who belong to the conversation."""

    def has_object_permission(self, request, view, obj):
        return obj.members.filter(pk=request.user.pk).exists()
