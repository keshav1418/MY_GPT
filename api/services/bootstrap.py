from ..constants import DEFAULT_PLANS, DEFAULT_PLUGINS
from ..models import Personalization, Plan, Plugin, UserProfile, UserSettings


def ensure_catalog() -> None:
    for item in DEFAULT_PLANS:
        Plan.objects.update_or_create(id=item["id"], defaults=item)
    for item in DEFAULT_PLUGINS:
        Plugin.objects.update_or_create(id=item["id"], defaults=item)


def ensure_user_defaults(user, display_name: str = "", auth_provider: str = "email") -> UserProfile:
    ensure_catalog()
    default_plan = Plan.objects.get(id="normal")
    name = display_name.strip() or user.first_name or user.email.split("@")[0]
    initials = "".join(part[0] for part in name.split()[:2]).upper() or "MG"

    profile, _ = UserProfile.objects.get_or_create(
        user=user,
        defaults={
            "display_name": name,
            "initials": initials,
            "auth_provider": auth_provider,
            "plan": default_plan,
        },
    )
    Personalization.objects.get_or_create(
        user=user,
        defaults={
            "custom_instructions": "Prefer clear, concise structure with actionable next steps.",
            "memory_enabled": True,
            "tone": "balanced",
        },
    )
    UserSettings.objects.get_or_create(
        user=user,
        defaults={
            "theme": "light",
            "language": "English (US)",
            "voice": "Neutral Studio",
        },
    )
    return profile
