from django.contrib import admin

from .models import (
    AuthToken,
    Chat,
    Feedback,
    LibraryFile,
    Message,
    PaymentOrder,
    Personalization,
    Plan,
    Plugin,
    Project,
    UserPlugin,
    UserProfile,
    UserSettings,
)

admin.site.register(Plan)
admin.site.register(UserProfile)
admin.site.register(AuthToken)
admin.site.register(Personalization)
admin.site.register(UserSettings)
admin.site.register(Project)
admin.site.register(Chat)
admin.site.register(Message)
admin.site.register(LibraryFile)
admin.site.register(Plugin)
admin.site.register(UserPlugin)
admin.site.register(PaymentOrder)
admin.site.register(Feedback)
