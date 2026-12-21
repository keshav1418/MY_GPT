from django.conf import settings
from django.db import models


class Plan(models.Model):
    id = models.CharField(max_length=32, primary_key=True)
    name = models.CharField(max_length=64)
    audience = models.CharField(max_length=120, blank=True)
    price_inr = models.PositiveIntegerField(default=0)
    billing_cycle = models.CharField(max_length=64, default="per month")
    message_limit = models.CharField(max_length=64, blank=True)
    model_access = models.CharField(max_length=120, blank=True)
    storage_limit = models.CharField(max_length=64, blank=True)
    features = models.JSONField(default=list)

    def __str__(self):
        return f"{self.name} (₹{self.price_inr})"


class UserProfile(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="profile")
    display_name = models.CharField(max_length=80)
    initials = models.CharField(max_length=3, default="MG")
    avatar_color = models.CharField(max_length=16, default="#0f172a")
    auth_provider = models.CharField(max_length=24, default="email")
    plan = models.ForeignKey(Plan, on_delete=models.PROTECT, null=True, blank=True, related_name="users")
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.display_name} ({self.user.email})"


class AuthToken(models.Model):
    token_hash = models.CharField(max_length=64, unique=True, db_index=True)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="api_tokens")
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()

    def __str__(self):
        return f"Token({self.user.email}, expires={self.expires_at})"


class Personalization(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="personalization")
    custom_instructions = models.TextField(blank=True)
    memory_enabled = models.BooleanField(default=True)
    tone = models.CharField(max_length=24, default="balanced")
    updated_at = models.DateTimeField(auto_now=True)


class UserSettings(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="settings")
    theme = models.CharField(max_length=16, default="light")
    language = models.CharField(max_length=40, default="English (US)")
    voice = models.CharField(max_length=40, default="Neutral Studio")
    updated_at = models.DateTimeField(auto_now=True)


class Project(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="projects")
    name = models.CharField(max_length=80)
    description = models.CharField(max_length=240, blank=True)
    instructions = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return self.name


class Chat(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="chats")
    project = models.ForeignKey(Project, on_delete=models.SET_NULL, null=True, blank=True, related_name="chats")
    title = models.CharField(max_length=120, default="New chat")
    pinned = models.BooleanField(default=False)
    mode = models.CharField(max_length=24, default="standard")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return self.title


class Message(models.Model):
    chat = models.ForeignKey(Chat, on_delete=models.CASCADE, related_name="messages")
    role = models.CharField(max_length=16)
    content = models.TextField()
    mode = models.CharField(max_length=24, default="standard")
    provider = models.CharField(max_length=40, blank=True)
    model = models.CharField(max_length=80, blank=True)
    sources = models.JSONField(default=list, blank=True)
    image_url = models.CharField(max_length=300, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]


class LibraryFile(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="library_files")
    name = models.CharField(max_length=160)
    category = models.CharField(max_length=24, default="document")
    mime_type = models.CharField(max_length=80, default="application/octet-stream")
    size_bytes = models.PositiveIntegerField(default=0)
    file = models.FileField(upload_to="library/%Y/%m/", null=True, blank=True)
    notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.name


class Plugin(models.Model):
    id = models.CharField(max_length=48, primary_key=True)
    name = models.CharField(max_length=80)
    description = models.TextField()
    category = models.CharField(max_length=32)
    provider = models.CharField(max_length=64)
    version = models.CharField(max_length=16, default="1.0")
    capabilities = models.JSONField(default=list)

    def __str__(self):
        return self.name


class UserPlugin(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="installed_plugins")
    plugin = models.ForeignKey(Plugin, on_delete=models.CASCADE, related_name="installations")
    installed_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ("user", "plugin")


class PaymentOrder(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="payment_orders")
    plan = models.ForeignKey(Plan, on_delete=models.PROTECT)
    amount_paise = models.PositiveIntegerField()
    currency = models.CharField(max_length=8, default="INR")
    status = models.CharField(max_length=16, default="created")
    razorpay_order_id = models.CharField(max_length=80, unique=True)
    razorpay_payment_id = models.CharField(max_length=80, blank=True)
    receipt_no = models.CharField(max_length=32)
    created_at = models.DateTimeField(auto_now_add=True)
    paid_at = models.DateTimeField(null=True, blank=True)


class Feedback(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="feedback")
    name = models.CharField(max_length=80, blank=True)
    email = models.EmailField(blank=True)
    category = models.CharField(max_length=24, default="general")
    rating = models.PositiveSmallIntegerField(default=5)
    message = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)
