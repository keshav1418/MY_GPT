import json
import urllib.error
import urllib.request
from typing import Any

from . import config

MASTER_STUDIO_INSTRUCTION = (
    "You are operating in All-Features Studio mode. For any uploaded text, photo, video, audio, or file, "
    "respond with these clear structured sections:\n"
    "1. Clear Analysis (what you see, hear, or detect and quality evaluation)\n"
    "2. Improvement Suggestions (editing, fixing, enhancing, rewriting, redesigning)\n"
    "3. Step-by-Step Editing Instructions (app-specific steps for Photoshop, CapCut, Canva, Premiere, etc.)\n"
    "4. Creative Alternatives & Options (Short, Medium, and Long versions or translations when helpful)\n"
    "5. Follow-up Question (to continue helping the user)\n"
    "If nothing has been uploaded yet, briefly welcome them and wait for their upload or message."
)


def get_provider_statuses() -> list[dict[str, Any]]:
    return [
        {
            "id": "gemini",
            "label": "Google Gemini",
            "model": config.GEMINI_MODEL,
            "configured": bool(config.GEMINI_API_KEY),
            "tier": "primary",
        },
        {
            "id": "openai",
            "label": "OpenAI",
            "model": config.OPENAI_MODEL,
            "configured": bool(config.OPENAI_API_KEY),
            "tier": "optional",
        },
        {
            "id": "groq",
            "label": "Groq Free Tier",
            "model": config.GROQ_MODEL,
            "configured": bool(config.GROQ_API_KEY),
            "tier": "free-fallback",
        },
        {
            "id": "openrouter",
            "label": "OpenRouter Free Tier",
            "model": config.OPENROUTER_MODEL,
            "configured": bool(config.OPENROUTER_API_KEY),
            "tier": "free-fallback",
        },
        {
            "id": "free-llm",
            "label": "Stonechat Free LLM",
            "model": config.FREE_LLM_MODEL,
            "configured": bool(config.FREE_LLM_BASE_URL),
            "tier": "free-fallback",
        },
    ]


def _post_json(url: str, payload: dict[str, Any], headers: dict[str, str], timeout: int = 25) -> dict[str, Any]:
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
    history: list[dict[str, str]],
    prompt: str,
) -> dict[str, Any]:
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
    history: list[dict[str, str]],
    prompt: str,
    mode: str,
) -> dict[str, Any]:
    endpoint = f"https://generativelanguage.googleapis.com/v1beta/interactions?key={api_key}"
    input_blocks: list[dict[str, Any]] = []
    for item in history[-8:]:
        block_type = "user_input" if item["role"] == "user" else "model_output"
        input_blocks.append({"type": block_type, "content": [{"type": "text", "text": item["content"]}]})
    input_blocks.append({"type": "user_input", "content": [{"type": "text", "text": prompt}]})

    payload: dict[str, Any] = {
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
    history: list[dict[str, str]] | None = None,
    custom_instructions: str = "",
    project_instructions: str = "",
) -> dict[str, Any]:
    history = history or []
    parts = [
        "You are MyGPT, a helpful, concise, and technically accurate assistant.",
        f"Current mode: {mode}.",
    ]
    if mode == "master-studio":
        parts.append(MASTER_STUDIO_INSTRUCTION)
    if custom_instructions.strip():
        parts.append(f"User preferences:\n{custom_instructions.strip()}")
    if project_instructions.strip():
        parts.append(f"Project instructions:\n{project_instructions.strip()}")
    system_instruction = "\n\n".join(parts)

    errors: list[str] = []

    if config.GEMINI_API_KEY:
        models_to_try = ["gemini-3.5-flash-lite"]
        if config.GEMINI_MODEL and config.GEMINI_MODEL not in models_to_try:
            models_to_try.append(config.GEMINI_MODEL)
        if "gemini-helium" not in models_to_try:
            models_to_try.append("gemini-helium")
        for model in models_to_try:
            try:
                return _call_gemini(config.GEMINI_API_KEY, model, system_instruction, history, prompt, mode)
            except Exception as exc:
                errors.append(f"gemini({model}): {exc}")

    if config.OPENAI_API_KEY:
        try:
            return _call_openai_compatible(
                "openai",
                "https://api.openai.com/v1",
                config.OPENAI_API_KEY,
                config.OPENAI_MODEL,
                system_instruction,
                history,
                prompt,
            )
        except Exception as exc:
            errors.append(f"openai: {exc}")

    if config.GROQ_API_KEY:
        try:
            return _call_openai_compatible(
                "groq",
                "https://api.groq.com/openai/v1",
                config.GROQ_API_KEY,
                config.GROQ_MODEL,
                system_instruction,
                history,
                prompt,
            )
        except Exception as exc:
            errors.append(f"groq: {exc}")

    if config.OPENROUTER_API_KEY:
        try:
            return _call_openai_compatible(
                "openrouter",
                "https://openrouter.ai/api/v1",
                config.OPENROUTER_API_KEY,
                config.OPENROUTER_MODEL,
                system_instruction,
                history,
                prompt,
            )
        except Exception as exc:
            errors.append(f"openrouter: {exc}")

    if config.FREE_LLM_BASE_URL:
        try:
            return _call_openai_compatible(
                "free-llm",
                config.FREE_LLM_BASE_URL,
                config.FREE_LLM_API_KEY,
                config.FREE_LLM_MODEL,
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
