from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from .models import Conversation, Message, User

admin.site.register(User, UserAdmin)
admin.site.register(Conversation)
admin.site.register(Message)
