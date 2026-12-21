import json
import os
import secrets
from pathlib import Path

from django.conf import settings
from django.contrib.auth import authenticate, get_user_model
from django.core.files.base import ContentFile
from django.db.models import Q
from django.http import HttpResponse, StreamingHttpResponse
from django.utils import timezone
from rest_framework import permissions, status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from .authentication import attach_session_cookie, clear_session_cookie, issue_token
from .models import (
    AuthToken,
    Chat,
    Feedback,
    LibraryFile,
    Message,
    PaymentOrder,
    Plan,
    Plugin,
    Project,
    UserPlugin,
)
from .serializers import (
    ChatSerializer,
    FeedbackSerializer,
    LibraryFileSerializer,
    MessageSerializer,
    PaymentOrderSerializer,
    PersonalizationSerializer,
    PlanSerializer,
    PluginSerializer,
    ProjectSerializer,
    UserProfileSerializer,
    UserSettingsSerializer,
)
from .services.ai_engine import generate_reply, get_provider_statuses
from .services.bootstrap import ensure_catalog, ensure_user_defaults
from .services.payments import get_payment_secret, sign_order_payment, verify_order_signature

User = get_user_model()

EDITABLE_EXTENSIONS = {".txt", ".md", ".csv", ".json", ".ts", ".tsx", ".js", ".jsx", ".py", ".sql"}
AUDIO_EXTENSIONS = {".mp3", ".wav", ".m4a", ".aac", ".flac"}
VIDEO_EXTENSIONS = {".mp4", ".webm", ".mov", ".m4v", ".ogg"}
IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".gif"}


def _classify_category(name: str, mime: str) -> str:
    ext = Path(name).suffix.lower()
    if mime.startswith("image/") or ext in IMAGE_EXTENSIONS:
        return "image"
    if mime.startswith("audio/") or ext in AUDIO_EXTENSIONS:
        return "audio"
    if mime.startswith("video/") or ext in VIDEO_EXTENSIONS:
        return "video"
    if ext in {".csv", ".json", ".sql"}:
        return "data"
    if ext in {".ts", ".tsx", ".js", ".jsx", ".py"}:
        return "code"
    return "document"


def _is_editable(name: str, mime: str = "") -> bool:
    ext = Path(name).suffix.lower()
    return ext in EDITABLE_EXTENSIONS or mime.startswith("text/") or mime == "application/json"


def _sse_event(event: str, payload: dict) -> bytes:
    return f"event: {event}\ndata: {json.dumps(payload)}\n\n".encode("utf-8")


def _bootstrap_payload(user):
    profile = ensure_user_defaults(user)
    installed_ids = set(UserPlugin.objects.filter(user=user).values_list("plugin_id", flat=True))
    providers = get_provider_statuses()
    active = next((p for p in providers if p["configured"]), None)
    return {
        "user": UserProfileSerializer(profile).data,
        "personalization": PersonalizationSerializer(user.personalization).data,
        "settings": UserSettingsSerializer(user.settings).data,
        "projects": ProjectSerializer(Project.objects.filter(user=user).order_by("-updated_at"), many=True).data,
        "chats": ChatSerializer(Chat.objects.filter(user=user).order_by("-pinned", "-updated_at"), many=True).data,
        "library": LibraryFileSerializer(LibraryFile.objects.filter(user=user).order_by("-created_at"), many=True).data,
        "plugins": PluginSerializer(Plugin.objects.all(), many=True, context={"installed_ids": installed_ids}).data,
        "plans": PlanSerializer(Plan.objects.all(), many=True).data,
        "payments": PaymentOrderSerializer(
            PaymentOrder.objects.filter(user=user, status="paid").order_by("-paid_at"), many=True
        ).data,
        "feedback": FeedbackSerializer(Feedback.objects.filter(user=user).order_by("-created_at"), many=True).data,
        "providers": providers,
        "active_provider": f"{active['label']} ({active['model']})" if active else "None configured",
    }


@api_view(["GET"])
@permission_classes([permissions.AllowAny])
def health_view(request):
    ensure_catalog()
    _, test_mode = get_payment_secret()
    providers = get_provider_statuses()
    active = next((p for p in providers if p["configured"]), None)
    return Response(
        {
            "status": "ok",
            "backend": "django-drf",
            "database": "sqlite3",
            "active_provider": f"{active['label']} ({active['model']})" if active else "None configured",
            "providers": providers,
            "payment_mode": "simulated_test" if test_mode else "razorpay_live",
            "counts": {
                "plans": Plan.objects.count(),
                "plugins": Plugin.objects.count(),
                "users": User.objects.count(),
            },
        }
    )


@api_view(["GET"])
def bootstrap_view(request):
    return Response(_bootstrap_payload(request.user))


@api_view(["POST"])
@permission_classes([permissions.AllowAny])
def signup_view(request):
    name = str(request.data.get("name", "")).strip()
    email = str(request.data.get("email", "")).strip().lower()
    password = str(request.data.get("password", ""))
    if not name or not email or len(password) < 8:
        return Response(
            {"error": "Provide name, valid email, and password (min 8 chars)."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if User.objects.filter(username=email).exists():
        return Response({"error": "Email already registered."}, status=status.HTTP_409_CONFLICT)

    user = User.objects.create_user(username=email, email=email, password=password, first_name=name)
    profile = ensure_user_defaults(user, display_name=name, auth_provider="email")
    token, record = issue_token(user)
    response = Response(
        {"token": token, "user": UserProfileSerializer(profile).data, "bootstrap": _bootstrap_payload(user)},
        status=status.HTTP_201_CREATED,
    )
    attach_session_cookie(request, response, token, record.expires_at)
    return response


@api_view(["POST"])
@permission_classes([permissions.AllowAny])
def login_view(request):
    email = str(request.data.get("email", "")).strip().lower()
    password = str(request.data.get("password", ""))
    user = authenticate(request, username=email, password=password)
    if not user:
        return Response({"error": "Invalid credentials."}, status=status.HTTP_401_UNAUTHORIZED)
    profile = ensure_user_defaults(user)
    token, record = issue_token(user)
    response = Response(
        {"token": token, "user": UserProfileSerializer(profile).data, "bootstrap": _bootstrap_payload(user)}
    )
    attach_session_cookie(request, response, token, record.expires_at)
    return response


@api_view(["POST"])
@permission_classes([permissions.AllowAny])
def oauth_view(request):
    provider = str(request.data.get("provider", "google")).lower()
    if provider not in {"google", "microsoft", "apple"}:
        return Response({"error": "Invalid provider."}, status=status.HTTP_400_BAD_REQUEST)
    email = str(request.data.get("email") or f"guest.{provider}@mygpt.local").lower()
    name = str(request.data.get("name") or "Workspace User")
    user, created = User.objects.get_or_create(username=email, defaults={"email": email, "first_name": name})
    if created:
        user.set_unusable_password()
        user.save()
    profile = ensure_user_defaults(user, display_name=name, auth_provider=provider)
    token, record = issue_token(user)
    response = Response(
        {"token": token, "user": UserProfileSerializer(profile).data, "bootstrap": _bootstrap_payload(user)}
    )
    attach_session_cookie(request, response, token, record.expires_at)
    return response


@api_view(["POST"])
def logout_view(request):
    if request.auth:
        request.auth.delete()
    response = Response({"ok": True})
    clear_session_cookie(request, response)
    return response


@api_view(["POST"])
def logout_all_view(request):
    AuthToken.objects.filter(user=request.user).delete()
    response = Response({"ok": True})
    clear_session_cookie(request, response)
    return response


@api_view(["GET"])
def me_view(request):
    return Response({"user": UserProfileSerializer(ensure_user_defaults(request.user)).data})


@api_view(["GET"])
def sessions_view(request):
    current_id = request.auth.id if request.auth else None
    sessions = AuthToken.objects.filter(user=request.user, expires_at__gt=timezone.now()).order_by("-created_at")
    data = [
        {
            "id": s.id,
            "device_label": "Web Browser",
            "created_at": s.created_at.isoformat(),
            "expires_at": s.expires_at.isoformat(),
            "is_current": s.id == current_id,
        }
        for s in sessions
    ]
    return Response(data)


@api_view(["DELETE"])
def session_detail_view(request, session_id):
    record = AuthToken.objects.filter(id=session_id, user=request.user).first()
    if not record:
        return Response({"error": "Session not found."}, status=status.HTTP_404_NOT_FOUND)
    is_current = bool(request.auth and record.id == request.auth.id)
    record.delete()
    response = Response({"ok": True, "revoked_current": is_current})
    if is_current:
        clear_session_cookie(request, response)
    return response


@api_view(["POST"])
def change_password_view(request):
    current_pw = str(request.data.get("current_password", ""))
    new_pw = str(request.data.get("new_password", ""))
    if len(new_pw) < 8:
        return Response({"error": "New password must be at least 8 characters."}, status=status.HTTP_400_BAD_REQUEST)
    if request.user.has_usable_password() and not request.user.check_password(current_pw):
        return Response({"error": "Current password is incorrect."}, status=status.HTTP_401_UNAUTHORIZED)
    request.user.set_password(new_pw)
    request.user.save()
    current_id = request.auth.id if request.auth else None
    qs = AuthToken.objects.filter(user=request.user)
    if current_id is not None:
        qs = qs.exclude(id=current_id)
    qs.delete()
    return Response({"ok": True})


@api_view(["GET", "PATCH"])
def profile_view(request):
    profile = ensure_user_defaults(request.user)
    if request.method == "PATCH":
        serializer = UserProfileSerializer(profile, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)
    return Response(UserProfileSerializer(profile).data)


@api_view(["GET", "PATCH"])
def personalization_view(request):
    ensure_user_defaults(request.user)
    obj = request.user.personalization
    if request.method == "PATCH":
        serializer = PersonalizationSerializer(obj, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)
    return Response(PersonalizationSerializer(obj).data)


@api_view(["GET", "PATCH"])
def settings_view(request):
    ensure_user_defaults(request.user)
    obj = request.user.settings
    if request.method == "PATCH":
        serializer = UserSettingsSerializer(obj, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)
    return Response(UserSettingsSerializer(obj).data)


@api_view(["GET", "POST"])
def projects_view(request):
    if request.method == "POST":
        serializer = ProjectSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        project = serializer.save(user=request.user)
        return Response(ProjectSerializer(project).data, status=status.HTTP_201_CREATED)
    qs = Project.objects.filter(user=request.user).order_by("-updated_at")
    return Response(ProjectSerializer(qs, many=True).data)


@api_view(["GET", "PATCH", "DELETE"])
def project_detail_view(request, project_id):
    project = Project.objects.filter(id=project_id, user=request.user).first()
    if not project:
        return Response({"error": "Project not found."}, status=status.HTTP_404_NOT_FOUND)
    if request.method == "DELETE":
        project.delete()
        return Response({"ok": True})
    if request.method == "PATCH":
        serializer = ProjectSerializer(project, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)
    return Response(ProjectSerializer(project).data)


@api_view(["POST"])
def quick_chat_view(request):
    prompt = str(request.data.get("message", "")).strip()
    mode = str(request.data.get("mode", "standard"))
    project_id = request.data.get("project_id")
    if not prompt:
        return Response({"error": "Message is required."}, status=status.HTTP_400_BAD_REQUEST)
    project = Project.objects.filter(id=project_id, user=request.user).first() if project_id else None
    try:
        reply = generate_reply(
            prompt=prompt,
            mode=mode,
            custom_instructions=request.user.personalization.custom_instructions if request.user.personalization.memory_enabled else "",
            project_instructions=project.instructions if project else "",
        )
    except Exception as exc:
        return Response({"error": str(exc)}, status=status.HTTP_502_BAD_GATEWAY)

    chat = Chat.objects.create(user=request.user, project=project, title=prompt[:56], mode=mode)
    Message.objects.create(chat=chat, role="user", content=prompt, mode=mode)
    Message.objects.create(
        chat=chat,
        role="assistant",
        content=reply["content"],
        mode=mode,
        provider=reply["provider"],
        model=reply["model"],
        sources=reply.get("sources", []),
    )
    return Response(ChatSerializer(chat).data, status=status.HTTP_201_CREATED)


@api_view(["POST"])
def quick_chat_stream_view(request):
    prompt = str(request.data.get("message", "")).strip()
    mode = str(request.data.get("mode", "standard"))
    project_id = request.data.get("project_id")
    if not prompt:
        return Response({"error": "Message is required."}, status=status.HTTP_400_BAD_REQUEST)
    project = Project.objects.filter(id=project_id, user=request.user).first() if project_id else None

    def event_stream():
        chat = Chat.objects.create(user=request.user, project=project, title=prompt[:56], mode=mode)
        user_msg = Message.objects.create(chat=chat, role="user", content=prompt, mode=mode)
        yield _sse_event("start", {"chat_id": chat.id, "user_message": MessageSerializer(user_msg).data})
        try:
            reply = generate_reply(
                prompt=prompt,
                mode=mode,
                custom_instructions=request.user.personalization.custom_instructions if request.user.personalization.memory_enabled else "",
                project_instructions=project.instructions if project else "",
            )
            yield _sse_event("delta", {"text": reply["content"]})
            ai_msg = Message.objects.create(
                chat=chat,
                role="assistant",
                content=reply["content"],
                mode=mode,
                provider=reply["provider"],
                model=reply["model"],
                sources=reply.get("sources", []),
            )
            yield _sse_event(
                "done",
                {
                    "chat": ChatSerializer(chat).data,
                    "user_message": MessageSerializer(user_msg).data,
                    "assistant_message": MessageSerializer(ai_msg).data,
                },
            )
        except Exception as exc:
            yield _sse_event("error", {"error": str(exc)})

    resp = StreamingHttpResponse(event_stream(), content_type="text/event-stream; charset=utf-8")
    resp["Cache-Control"] = "no-cache"
    resp["X-Accel-Buffering"] = "no"
    return resp


@api_view(["POST"])
@permission_classes([permissions.AllowAny])
def guest_chat_stream_view(request):
    prompt = str(request.data.get("message", "")).strip()
    mode = str(request.data.get("mode", "standard")).strip() or "standard"
    raw_history = request.data.get("history") or []
    history = [
        {"role": str(h.get("role", "user")), "content": str(h.get("content", ""))[:4000]}
        for h in raw_history[-10:]
        if isinstance(h, dict) and h.get("role") in {"user", "assistant"}
    ]
    if not prompt:
        return Response({"error": "Message is required."}, status=status.HTTP_400_BAD_REQUEST)

    now_iso = timezone.now().isoformat()
    chat_id = f"guest_{secrets.token_hex(4)}"
    user_msg = {"id": f"msg_{secrets.token_hex(4)}", "role": "user", "content": prompt, "mode": mode, "created_at": now_iso}

    def event_stream():
        yield _sse_event("start", {"chat_id": chat_id, "user_message": user_msg})
        try:
            reply = generate_reply(prompt=prompt, mode=mode, history=history)
            yield _sse_event("delta", {"text": reply["content"]})
            ai_msg = {
                "id": f"msg_{secrets.token_hex(4)}",
                "role": "assistant",
                "content": reply["content"],
                "mode": mode,
                "provider": reply["provider"],
                "model": reply["model"],
                "sources": reply.get("sources", []),
                "created_at": timezone.now().isoformat(),
            }
            guest_chat = {
                "id": chat_id,
                "project_id": None,
                "title": prompt[:56],
                "pinned": False,
                "mode": mode,
                "messages": [*history, user_msg, ai_msg],
                "created_at": now_iso,
                "updated_at": ai_msg["created_at"],
            }
            yield _sse_event("done", {"chat": guest_chat, "user_message": user_msg, "assistant_message": ai_msg})
        except Exception as exc:
            yield _sse_event("error", {"error": str(exc)})

    resp = StreamingHttpResponse(event_stream(), content_type="text/event-stream; charset=utf-8")
    resp["Cache-Control"] = "no-cache"
    resp["X-Accel-Buffering"] = "no"
    return resp


@api_view(["GET", "POST"])
def chats_view(request):
    if request.method == "POST":
        title = str(request.data.get("title", "New chat")).strip() or "New chat"
        mode = str(request.data.get("mode", "standard"))
        chat = Chat.objects.create(user=request.user, title=title, mode=mode)
        return Response(ChatSerializer(chat).data, status=status.HTTP_201_CREATED)

    qs = Chat.objects.filter(user=request.user)
    q = request.GET.get("q", "").strip()
    project_id = request.GET.get("project_id", "").strip()
    if project_id:
        qs = qs.filter(project_id=project_id)
    if q:
        qs = qs.filter(Q(title__icontains=q) | Q(messages__content__icontains=q)).distinct()
    qs = qs.order_by("-pinned", "-updated_at")
    return Response(ChatSerializer(qs, many=True).data)


@api_view(["DELETE"])
def chats_clear_view(request):
    Chat.objects.filter(user=request.user).delete()
    return Response({"ok": True})


@api_view(["GET"])
def chats_export_view(request):
    data = ChatSerializer(Chat.objects.filter(user=request.user), many=True).data
    response = HttpResponse(json.dumps({"chats": data}, indent=2), content_type="application/json")
    response["Content-Disposition"] = 'attachment; filename="mygpt-chats-export.json"'
    return response


@api_view(["GET", "PATCH", "DELETE"])
def chat_detail_view(request, chat_id):
    chat = Chat.objects.filter(id=chat_id, user=request.user).first()
    if not chat:
        return Response({"error": "Chat not found."}, status=status.HTTP_404_NOT_FOUND)
    if request.method == "DELETE":
        chat.delete()
        return Response({"ok": True})
    if request.method == "PATCH":
        serializer = ChatSerializer(chat, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)
    return Response(ChatSerializer(chat).data)


@api_view(["POST"])
def chat_toggle_pin_view(request, chat_id):
    chat = Chat.objects.filter(id=chat_id, user=request.user).first()
    if not chat:
        return Response({"error": "Chat not found."}, status=status.HTTP_404_NOT_FOUND)
    chat.pinned = not chat.pinned
    chat.save()
    return Response(ChatSerializer(chat).data)


@api_view(["POST"])
def chat_messages_view(request, chat_id):
    chat = Chat.objects.filter(id=chat_id, user=request.user).first()
    if not chat:
        return Response({"error": "Chat not found."}, status=status.HTTP_404_NOT_FOUND)
    content = str(request.data.get("content", "")).strip()
    mode = str(request.data.get("mode", chat.mode))
    if not content:
        return Response({"error": "Message content is required."}, status=status.HTTP_400_BAD_REQUEST)

    history = [{"role": m.role, "content": m.content} for m in chat.messages.all()]
    try:
        reply = generate_reply(
            prompt=content,
            mode=mode,
            history=history,
            custom_instructions=request.user.personalization.custom_instructions if request.user.personalization.memory_enabled else "",
            project_instructions=chat.project.instructions if chat.project else "",
        )
    except Exception as exc:
        return Response({"error": str(exc)}, status=status.HTTP_502_BAD_GATEWAY)

    user_msg = Message.objects.create(chat=chat, role="user", content=content, mode=mode)
    ai_msg = Message.objects.create(
        chat=chat,
        role="assistant",
        content=reply["content"],
        mode=mode,
        provider=reply["provider"],
        model=reply["model"],
        sources=reply.get("sources", []),
    )
    if chat.title == "New chat":
        chat.title = content[:56]
    chat.mode = mode
    chat.save()
    return Response(
        {
            "chat": ChatSerializer(chat).data,
            "user_message": MessageSerializer(user_msg).data,
            "assistant_message": MessageSerializer(ai_msg).data,
        },
        status=status.HTTP_201_CREATED,
    )


@api_view(["POST"])
def chat_messages_stream_view(request, chat_id):
    chat = Chat.objects.filter(id=chat_id, user=request.user).first()
    if not chat:
        return Response({"error": "Chat not found."}, status=status.HTTP_404_NOT_FOUND)
    content = str(request.data.get("content", "")).strip()
    mode = str(request.data.get("mode", chat.mode))
    if not content:
        return Response({"error": "Message content is required."}, status=status.HTTP_400_BAD_REQUEST)

    history = [{"role": m.role, "content": m.content} for m in chat.messages.all()]

    def event_stream():
        user_msg = Message.objects.create(chat=chat, role="user", content=content, mode=mode)
        yield _sse_event("start", {"chat_id": chat.id, "user_message": MessageSerializer(user_msg).data})
        try:
            reply = generate_reply(
                prompt=content,
                mode=mode,
                history=history,
                custom_instructions=request.user.personalization.custom_instructions if request.user.personalization.memory_enabled else "",
                project_instructions=chat.project.instructions if chat.project else "",
            )
            yield _sse_event("delta", {"text": reply["content"]})
            ai_msg = Message.objects.create(
                chat=chat,
                role="assistant",
                content=reply["content"],
                mode=mode,
                provider=reply["provider"],
                model=reply["model"],
                sources=reply.get("sources", []),
            )
            if chat.title == "New chat":
                chat.title = content[:56]
            chat.mode = mode
            chat.save()
            yield _sse_event(
                "done",
                {
                    "chat": ChatSerializer(chat).data,
                    "user_message": MessageSerializer(user_msg).data,
                    "assistant_message": MessageSerializer(ai_msg).data,
                },
            )
        except Exception as exc:
            yield _sse_event("error", {"error": str(exc)})

    resp = StreamingHttpResponse(event_stream(), content_type="text/event-stream; charset=utf-8")
    resp["Cache-Control"] = "no-cache"
    resp["X-Accel-Buffering"] = "no"
    return resp


@api_view(["GET"])
def images_view(request):
    files = LibraryFile.objects.filter(user=request.user, category__in=["image", "video"]).order_by("-created_at")
    return Response(LibraryFileSerializer(files, many=True).data)


@api_view(["GET"])
def plugins_view(request):
    ensure_catalog()
    installed_ids = set(UserPlugin.objects.filter(user=request.user).values_list("plugin_id", flat=True))
    return Response(PluginSerializer(Plugin.objects.all(), many=True, context={"installed_ids": installed_ids}).data)


@api_view(["POST"])
def plugin_toggle_view(request, plugin_id):
    plugin = Plugin.objects.filter(id=plugin_id).first()
    if not plugin:
        return Response({"error": "Plugin not found."}, status=status.HTTP_404_NOT_FOUND)
    existing = UserPlugin.objects.filter(user=request.user, plugin=plugin).first()
    if existing:
        existing.delete()
        installed = False
    else:
        UserPlugin.objects.create(user=request.user, plugin=plugin)
        installed = True
    return Response({**PluginSerializer(plugin).data, "installed": installed})


@api_view(["GET", "POST"])
def library_view(request):
    if request.method == "POST":
        upload = request.FILES.get("file")
        if upload:
            safe_name = os.path.basename(upload.name or "upload")[:120]
            mime = upload.content_type or "application/octet-stream"
            category = _classify_category(safe_name, mime)
            obj = LibraryFile.objects.create(
                user=request.user,
                name=safe_name,
                category=category,
                mime_type=mime,
                size_bytes=upload.size,
                file=upload,
                notes=str(request.data.get("notes", ""))[:400],
            )
            return Response(LibraryFileSerializer(obj).data, status=status.HTTP_201_CREATED)
        name = os.path.basename(str(request.data.get("name", "")).strip())[:120]
        if not name:
            return Response({"error": "File or name is required."}, status=status.HTTP_400_BAD_REQUEST)
        content = request.data.get("content")
        obj = LibraryFile(
            user=request.user,
            name=name,
            category=_classify_category(name, str(request.data.get("mime_type", "text/plain"))),
            mime_type=str(request.data.get("mime_type", "text/plain")),
            notes=str(request.data.get("notes", ""))[:400],
        )
        if isinstance(content, str):
            raw = content.encode("utf-8")
            obj.size_bytes = len(raw)
            obj.file.save(name, ContentFile(raw), save=False)
        obj.save()
        return Response(LibraryFileSerializer(obj).data, status=status.HTTP_201_CREATED)

    qs = LibraryFile.objects.filter(user=request.user).order_by("-created_at")
    q = request.GET.get("q", "").strip()
    if q:
        qs = qs.filter(Q(name__icontains=q) | Q(notes__icontains=q))
    return Response(LibraryFileSerializer(qs, many=True).data)


@api_view(["POST"])
def library_create_doc_view(request):
    name = os.path.basename(str(request.data.get("name", "")).strip())[:120]
    if not name:
        return Response({"error": "Provide a valid document name."}, status=status.HTTP_400_BAD_REQUEST)
    if Path(name).suffix.lower() not in EDITABLE_EXTENSIONS:
        name = f"{name}.md"
    content = str(request.data.get("content", ""))
    notes = str(request.data.get("notes", ""))[:400]
    raw = content.encode("utf-8")
    obj = LibraryFile(
        user=request.user,
        name=name,
        category=_classify_category(name, "text/markdown"),
        mime_type="text/markdown" if name.endswith(".md") else "text/plain",
        size_bytes=len(raw),
        notes=notes,
    )
    obj.file.save(name, ContentFile(raw), save=False)
    obj.save()
    return Response(LibraryFileSerializer(obj).data, status=status.HTTP_201_CREATED)


@api_view(["GET"])
def library_content_view(request, file_id):
    obj = LibraryFile.objects.filter(id=file_id, user=request.user).first()
    if not obj:
        return Response({"error": "Document not found."}, status=status.HTTP_404_NOT_FOUND)
    if not _is_editable(obj.name, obj.mime_type):
        return Response({"error": "This file type is not editable as text."}, status=status.HTTP_400_BAD_REQUEST)
    content = ""
    if obj.file and obj.file.name:
        try:
            with obj.file.open("rb") as fh:
                content = fh.read().decode("utf-8", errors="replace")
        except OSError:
            content = ""
    return Response({"file": LibraryFileSerializer(obj).data, "content": content})


@api_view(["PATCH", "DELETE"])
def library_detail_view(request, file_id):
    obj = LibraryFile.objects.filter(id=file_id, user=request.user).first()
    if not obj:
        return Response({"error": "File not found."}, status=status.HTTP_404_NOT_FOUND)
    if request.method == "DELETE":
        if obj.file:
            obj.file.delete(save=False)
        obj.delete()
        return Response({"ok": True})

    if "name" in request.data and str(request.data["name"]).strip():
        obj.name = os.path.basename(str(request.data["name"]).strip())[:120]
        obj.category = _classify_category(obj.name, obj.mime_type)
    if "notes" in request.data:
        obj.notes = str(request.data["notes"])[:400]
    if isinstance(request.data.get("content"), str):
        if not _is_editable(obj.name, obj.mime_type):
            return Response({"error": "This file type is not editable as text."}, status=status.HTTP_400_BAD_REQUEST)
        raw = request.data["content"].encode("utf-8")
        if obj.file:
            obj.file.delete(save=False)
        obj.file.save(obj.name, ContentFile(raw), save=False)
        obj.size_bytes = len(raw)
    obj.save()
    return Response(LibraryFileSerializer(obj).data)


@api_view(["GET"])
@permission_classes([permissions.AllowAny])
def plans_view(request):
    ensure_catalog()
    return Response(PlanSerializer(Plan.objects.all(), many=True).data)


@api_view(["GET"])
@permission_classes([permissions.AllowAny])
def payments_config_view(request):
    _, test_mode = get_payment_secret()
    key_id = getattr(settings, "RAZORPAY_KEY_ID", "").strip() or "rzp_test_simulated"
    return Response(
        {
            "gateway": "razorpay",
            "key_id": key_id,
            "test_mode": test_mode,
            "methods": ["upi", "card", "netbanking", "wallet", "paylater"],
            "currency": "INR",
        }
    )


@api_view(["POST"])
def payments_create_order_view(request):
    ensure_catalog()
    plan_id = str(request.data.get("plan_id", ""))
    billing_cycle = str(request.data.get("billing_cycle", "monthly"))
    plan = Plan.objects.filter(id=plan_id).exclude(id="normal").first()
    if not plan:
        return Response({"error": "Select Pro or Ultra."}, status=status.HTTP_400_BAD_REQUEST)
    amount_inr = round(plan.price_inr * 12 * 0.8) if billing_cycle == "annual" else plan.price_inr
    order_id = f"order_{secrets.token_hex(8)}"
    order = PaymentOrder.objects.create(
        user=request.user,
        plan=plan,
        amount_paise=amount_inr * 100,
        razorpay_order_id=order_id,
        receipt_no=f"RCPT-{secrets.token_hex(3).upper()}",
    )
    _, test_mode = get_payment_secret()
    key_id = getattr(settings, "RAZORPAY_KEY_ID", "").strip() or "rzp_test_simulated"
    sim_payment_id = f"pay_sim_{secrets.token_hex(6)}" if test_mode else None
    sim_signature = sign_order_payment(order_id, sim_payment_id) if sim_payment_id else None
    return Response(
        {
            "order": PaymentOrderSerializer(order).data,
            "key_id": key_id,
            "test_mode": test_mode,
            "simulated_payment_id": sim_payment_id,
            "simulated_signature": sim_signature,
        },
        status=status.HTTP_201_CREATED,
    )


@api_view(["POST"])
def payments_verify_view(request):
    order_id = str(request.data.get("razorpay_order_id", ""))
    payment_id = str(request.data.get("razorpay_payment_id", ""))
    signature = str(request.data.get("razorpay_signature", ""))
    order = PaymentOrder.objects.filter(razorpay_order_id=order_id, user=request.user).first()
    if not order:
        return Response({"error": "Order not found."}, status=status.HTTP_404_NOT_FOUND)
    if not verify_order_signature(order_id, payment_id, signature):
        return Response({"error": "Invalid signature."}, status=status.HTTP_400_BAD_REQUEST)
    order.status = "paid"
    order.razorpay_payment_id = payment_id
    order.paid_at = timezone.now()
    order.save()
    profile = ensure_user_defaults(request.user)
    profile.plan = order.plan
    profile.save()
    return Response({"ok": True, "receipt": PaymentOrderSerializer(order).data, "user": UserProfileSerializer(profile).data})


@api_view(["POST"])
def payments_select_plan_view(request):
    ensure_catalog()
    plan = Plan.objects.get(id="normal")
    profile = ensure_user_defaults(request.user)
    profile.plan = plan
    profile.save()
    return Response({"ok": True, "user": UserProfileSerializer(profile).data})


@api_view(["GET"])
def payments_history_view(request):
    qs = PaymentOrder.objects.filter(user=request.user, status="paid").order_by("-paid_at")
    return Response(PaymentOrderSerializer(qs, many=True).data)


@api_view(["GET", "POST"])
@permission_classes([permissions.AllowAny])
def feedback_view(request):
    if request.method == "POST":
        message = str(request.data.get("message", "")).strip()
        if len(message) < 5:
            return Response({"error": "Message too short."}, status=status.HTTP_400_BAD_REQUEST)
        user = request.user if request.user.is_authenticated else None
        entry = Feedback.objects.create(
            user=user,
            name=str(request.data.get("name", "")) or (user.first_name if user else "Anonymous"),
            email=str(request.data.get("email", "")) or (user.email if user else ""),
            category=str(request.data.get("category", "general")),
            rating=max(1, min(5, int(request.data.get("rating", 5)))),
            message=message,
        )
        return Response(FeedbackSerializer(entry).data, status=status.HTTP_201_CREATED)

    if not request.user.is_authenticated:
        return Response({"error": "Authentication required."}, status=status.HTTP_401_UNAUTHORIZED)
    qs = Feedback.objects.filter(user=request.user).order_by("-created_at")
    return Response(FeedbackSerializer(qs, many=True).data)


@api_view(["DELETE"])
def feedback_clear_view(request):
    Feedback.objects.filter(user=request.user).delete()
    return Response({"ok": True})


@api_view(["DELETE"])
def feedback_detail_view(request, feedback_id):
    entry = Feedback.objects.filter(id=feedback_id, user=request.user).first()
    if not entry:
        return Response({"error": "Feedback not found."}, status=status.HTTP_404_NOT_FOUND)
    entry.delete()
    return Response({"ok": True})
