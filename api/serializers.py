from rest_framework import serializers

from .models import (
    Chat,
    Feedback,
    LibraryFile,
    Message,
    PaymentOrder,
    Personalization,
    Plan,
    Plugin,
    Project,
    UserProfile,
    UserSettings,
)


class PlanSerializer(serializers.ModelSerializer):
    class Meta:
        model = Plan
        fields = [
            "id",
            "name",
            "audience",
            "price_inr",
            "billing_cycle",
            "message_limit",
            "model_access",
            "storage_limit",
            "features",
        ]


class UserProfileSerializer(serializers.ModelSerializer):
    email = serializers.EmailField(source="user.email", read_only=True)
    name = serializers.CharField(source="display_name")
    plan_id = serializers.CharField(source="plan.id", read_only=True)

    class Meta:
        model = UserProfile
        fields = ["id", "email", "name", "initials", "avatar_color", "plan_id", "auth_provider", "created_at"]


class PersonalizationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Personalization
        fields = ["custom_instructions", "memory_enabled", "tone", "updated_at"]


class UserSettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = UserSettings
        fields = ["theme", "language", "voice", "updated_at"]


class ProjectSerializer(serializers.ModelSerializer):
    class Meta:
        model = Project
        fields = ["id", "name", "description", "instructions", "created_at", "updated_at"]


class MessageSerializer(serializers.ModelSerializer):
    class Meta:
        model = Message
        fields = ["id", "role", "content", "mode", "provider", "model", "sources", "image_url", "created_at"]


class ChatSerializer(serializers.ModelSerializer):
    messages = MessageSerializer(many=True, read_only=True)
    project_id = serializers.IntegerField(allow_null=True, required=False)

    class Meta:
        model = Chat
        fields = ["id", "project_id", "title", "pinned", "mode", "messages", "created_at", "updated_at"]


class LibraryFileSerializer(serializers.ModelSerializer):
    url = serializers.SerializerMethodField()
    editable = serializers.SerializerMethodField()

    class Meta:
        model = LibraryFile
        fields = ["id", "name", "category", "mime_type", "size_bytes", "url", "notes", "editable", "created_at"]

    def get_url(self, obj):
        return obj.file.url if obj.file else ""

    def get_editable(self, obj):
        editable_exts = (".txt", ".md", ".csv", ".json", ".ts", ".tsx", ".js", ".jsx", ".py", ".sql")
        lower_name = (obj.name or "").lower()
        mime = (obj.mime_type or "").lower()
        return lower_name.endswith(editable_exts) or mime.startswith("text/") or mime == "application/json"


class PluginSerializer(serializers.ModelSerializer):
    installed = serializers.SerializerMethodField()

    class Meta:
        model = Plugin
        fields = ["id", "name", "description", "category", "provider", "version", "capabilities", "installed"]

    def get_installed(self, obj):
        installed_ids = self.context.get("installed_ids", set())
        return obj.id in installed_ids


class PaymentOrderSerializer(serializers.ModelSerializer):
    plan_id = serializers.CharField(source="plan.id", read_only=True)

    class Meta:
        model = PaymentOrder
        fields = [
            "id",
            "plan_id",
            "amount_paise",
            "currency",
            "status",
            "razorpay_order_id",
            "razorpay_payment_id",
            "receipt_no",
            "created_at",
            "paid_at",
        ]


class FeedbackSerializer(serializers.ModelSerializer):
    class Meta:
        model = Feedback
        fields = ["id", "name", "email", "category", "rating", "message", "created_at"]
