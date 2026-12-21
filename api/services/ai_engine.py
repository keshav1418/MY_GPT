import json
import urllib.error
import urllib.request
from typing import Dict, List, Optional

from django.conf import settings


def get_provider_statuses() -> List[Dict]:
    gemini_model = getattr(settings, "GEMINI_MODEL", "gemini-helium") or "gemini-helium"
    return [
        {
            "id": "gemini",
            "label": "Google Gemini",
            "model": gemini_model,
            "configured": bool(getattr(settings, "GEMINI_API_KEY", "").strip()),
            "tier": "primary",
        },
        {
            "id": "openai",
            "label": "OpenAI",
            "model": getattr(settings, "OPENAI_MODEL", "gpt-4o-mini"),
            "configured": bool(getattr(settings, "OPENAI_API_KEY", "").strip()),
            "tier": "optional",
        },
        {
            "id": "groq",
            "label": "Groq Free Tier",
            "model": getattr(settings, "GROQ_MODEL", "llama-3.3-70b-versatile"),
            "configured": bool(getattr(settings, "GROQ_API_KEY", "").strip()),
            "tier": "free-fallback",
        },
        {
            "id": "openrouter",
            "label": "OpenRouter Free Tier",
            "model": getattr(settings, "OPENROUTER_MODEL", "meta-llama/llama-3.3-70b-instruct:free"),
            "configured": bool(getattr(settings, "OPENROUTER_API_KEY", "").strip()),
            "tier": "free-fallback",
        },
        {
            "id": "free-llm",
            "label": "Stonechat Free LLM",
            "model": getattr(settings, "FREE_LLM_MODEL", "auto"),
            "configured": bool(getattr(settings, "FREE_LLM_BASE_URL", "").strip()),
            "tier": "free-fallback",
        },
    ]


def _post_json(url: str, payload: Dict, headers: Dict[str, str], timeout: int = 25) -> Dict:
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        headers={"Content-Type": "application/json", **headers},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _call_openai_compatible(
    provider_id: str,
    base_url: str,
    api_key: str,
    model: str,
    system_instruction: str,
    history: List[Dict],
    prompt: str,
) -> Dict:
    messages = [{"role": "system", "content": system_instruction}]
    for item in history[-10:]:
        messages.append({"role": item["role"], "content": item["content"]})
    messages.append({"role": "user", "content": prompt})

    endpoint = f"{base_url.rstrip('/')}/chat/completions"
    body = _post_json(
        endpoint,
        {"model": model, "messages": messages},
        {"Authorization": f"Bearer {api_key}"},
    )
    content = body.get("choices", [{}])[0].get("message", {}).get("content", "").strip()
    if not content:
        raise RuntimeError(f"{provider_id} returned an empty response")
    return {
        "content": content,
        "provider": provider_id,
        "model": body.get("model", model),
        "sources": [],
    }


def _call_gemini(
    api_key: str,
    model: str,
    system_instruction: str,
    history: List[Dict],
    prompt: str,
    mode: str,
) -> Dict:
    endpoint = f"https://generativelanguage.googleapis.com/v1beta/interactions?key={api_key}"
    input_blocks = []
    for item in history[-8:]:
        block_type = "user_input" if item["role"] == "user" else "model_output"
        input_blocks.append({"type": block_type, "content": [{"type": "text", "text": item["content"]}]})
    input_blocks.append({"type": "user_input", "content": [{"type": "text", "text": prompt}]})

    payload: Dict = {
        "model": model,
        "system_instruction": system_instruction,
        "input": input_blocks,
        "store": False,
    }
    if mode in {"web-search", "deep-research"}:
        payload["tools"] = [{"type": "google_search"}]
    if mode in {"thinking", "deep-research"}:
        payload["generation_config"] = {"thinking_level": "high"}

    body = _post_json(endpoint, payload, {})
    content = (body.get("output_text") or "").strip()
    if not content:
        raise RuntimeError("Gemini returned an empty response")
    return {
        "content": content,
        "provider": "gemini",
        "model": model,
        "sources": [],
    }


def generate_reply(
    prompt: str,
    mode: str = "standard",
    history: Optional[List[Dict]] = None,
    custom_instructions: str = "",
    project_instructions: str = "",
) -> Dict:
    history = history or []
    parts = [
        "You are MyGPT, a helpful, concise, and technically accurate assistant.",
        f"Current mode: {mode}.",
    ]
    if mode == "master-studio":
        parts.append(
            "You are operating in All-Features Studio mode. For any uploaded text, photo, video, audio, or file, "
            "respond with these clear structured sections:\n"
            "1. Clear Analysis (what you see, hear, or detect and quality evaluation)\n"
            "2. Improvement Suggestions (editing, fixing, enhancing, rewriting, redesigning)\n"
            "3. Step-by-Step Editing Instructions (app-specific steps for Photoshop, CapCut, Canva, Premiere, etc.)\n"
            "4. Creative Alternatives & Options (Short, Medium, and Long versions or translations when helpful)\n"
            "5. Follow-up Question (to continue helping the user)\n"
            "If nothing has been uploaded yet, briefly welcome them and wait for their upload or message."
        )
    if custom_instructions.strip():
        parts.append(f"User preferences:\n{custom_instructions.strip()}")
    if project_instructions.strip():
        parts.append(f"Project instructions:\n{project_instructions.strip()}")
    system_instruction = "\n\n".join(parts)

    errors: List[str] = []

    gemini_key = getattr(settings, "GEMINI_API_KEY", "").strip()
    if gemini_key:
        primary_model = getattr(settings, "GEMINI_MODEL", "gemini-3.5-flash-lite") or "gemini-3.5-flash-lite"
        models_to_try = ["gemini-3.5-flash-lite"]
        if primary_model not in models_to_try:
            models_to_try.append(primary_model)
        if "gemini-helium" not in models_to_try:
            models_to_try.append("gemini-helium")
        for model in models_to_try:
            try:
                return _call_gemini(gemini_key, model, system_instruction, history, prompt, mode)
            except Exception as exc:
                errors.append(f"gemini({model}): {exc}")

    openai_key = getattr(settings, "OPENAI_API_KEY", "").strip()
    if openai_key:
        try:
            return _call_openai_compatible(
                "openai",
                "https://api.openai.com/v1",
                openai_key,
                getattr(settings, "OPENAI_MODEL", "gpt-4o-mini"),
                system_instruction,
                history,
                prompt,
            )
        except Exception as exc:
            errors.append(f"openai: {exc}")

    groq_key = getattr(settings, "GROQ_API_KEY", "").strip()
    if groq_key:
        try:
            return _call_openai_compatible(
                "groq",
                "https://api.groq.com/openai/v1",
                groq_key,
                getattr(settings, "GROQ_MODEL", "llama-3.3-70b-versatile"),
                system_instruction,
                history,
                prompt,
            )
        except Exception as exc:
            errors.append(f"groq: {exc}")

    openrouter_key = getattr(settings, "OPENROUTER_API_KEY", "").strip()
    if openrouter_key:
        try:
            return _call_openai_compatible(
                "openrouter",
                "https://openrouter.ai/api/v1",
                openrouter_key,
                getattr(settings, "OPENROUTER_MODEL", "meta-llama/llama-3.3-70b-instruct:free"),
                system_instruction,
                history,
                prompt,
            )
        except Exception as exc:
            errors.append(f"openrouter: {exc}")

    free_base = getattr(settings, "FREE_LLM_BASE_URL", "https://flm.stonech.at/v1").strip()
    free_key = getattr(settings, "FREE_LLM_API_KEY", "flm_anonymous").strip()
    free_model = getattr(settings, "FREE_LLM_MODEL", "auto").strip()
    if free_base:
        try:
            return _call_openai_compatible(
                "free-llm",
                free_base,
                free_key,
                free_model,
                system_instruction,
                history,
                prompt,
            )
        except (urllib.error.URLError, Exception) as exc:
            errors.append(f"free-llm: {exc}")

    raise RuntimeError(
        "All configured LLM providers failed: " + " | ".join(errors)
        if errors
        else "No LLM provider is configured."
    )
