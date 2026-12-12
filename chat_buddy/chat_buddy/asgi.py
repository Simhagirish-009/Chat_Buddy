"""
ASGI config for chat_buddy project.

It exposes the ASGI callable as a module-level variable named ``application``.

For more information on this file, see
https://docs.djangoproject.com/en/6.1/howto/deployment/asgi/
"""

import os
import socketio
from django.core.asgi import get_asgi_application

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'chat_buddy.settings')
django_asgi_app = get_asgi_application()

from chat_app.socket import sio

application = socketio.ASGIApp(sio, other_asgi_app=django_asgi_app)
