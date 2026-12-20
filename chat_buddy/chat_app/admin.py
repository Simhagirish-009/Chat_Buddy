from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from .models import Conversation, Message, MessageAttachment, MessageReaction, User

admin.site.register(User, UserAdmin)
admin.site.register(Conversation)
admin.site.register(Message)
admin.site.register(MessageAttachment)
admin.site.register(MessageReaction)
