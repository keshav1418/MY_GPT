import os

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand

from api.models import Chat, Message, Project, UserPlugin
from api.services.bootstrap import ensure_catalog, ensure_user_defaults

User = get_user_model()


class Command(BaseCommand):
    help = "Idempotently seed MyGPT catalog plans, plugins, and starter workspace records."

    def handle(self, *args, **options):
        ensure_catalog()
        demo_email = os.environ.get("MYGPT_DEMO_EMAIL", "demo@mygpt.local").strip().lower()
        demo_password = os.environ.get("MYGPT_DEMO_PASSWORD", "").strip()

        user, created = User.objects.get_or_create(
            username=demo_email,
            defaults={"email": demo_email, "first_name": "Ananya Rao"},
        )
        if created:
            if demo_password:
                user.set_password(demo_password)
            else:
                user.set_unusable_password()
            user.save()

        ensure_user_defaults(user, display_name="Ananya Rao", auth_provider="google")

        project, _ = Project.objects.get_or_create(
            user=user,
            name="Backend API Architecture",
            defaults={"description": "Multi-provider free LLM routing and auth tokens."},
        )

        if not Chat.objects.filter(user=user).exists():
            chat = Chat.objects.create(
                user=user,
                project=project,
                title="Free LLM fallback chain",
                pinned=True,
                mode="thinking",
            )
            Message.objects.create(chat=chat, role="user", content="List our configured free LLM providers.")
            Message.objects.create(
                chat=chat,
                role="assistant",
                provider="seed",
                model="gemini-helium",
                content="Configured chain: Gemini Helium -> OpenAI -> Groq -> OpenRouter -> Stonechat Free LLM.",
            )

        UserPlugin.objects.get_or_create(user=user, plugin_id="web-search")
        self.stdout.write(self.style.SUCCESS("Seeded MyGPT catalog and starter workspace."))
