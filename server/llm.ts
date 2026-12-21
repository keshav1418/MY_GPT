import { GoogleGenAI } from '@google/genai';
import type {
  ChatMode,
  CitationSource,
  ConceptGraphic,
  ConceptGraphicShape,
  GeneratedMediaAsset,
  LlmMediaPart,
  MessageRecord,
} from './types.ts';

export interface ProviderStatus {
  id: string;
  label: string;
  model: string;
  configured: boolean;
  tier: 'primary' | 'optional' | 'free-fallback';
}

export interface LlmResult {
  content: string;
  provider: string;
  model: string;
  sources?: CitationSource[];
  concept_graphic?: ConceptGraphic;
  generated_image?: GeneratedMediaAsset;
  generated_video?: GeneratedMediaAsset;
}

let cachedGeminiKey = '';
let cachedGeminiClient: GoogleGenAI | null = null;
let cachedMediaBetaClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  if (cachedGeminiClient && cachedGeminiKey === apiKey) {
    return cachedGeminiClient;
  }
  cachedGeminiKey = apiKey;
  cachedGeminiClient = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
      retryOptions: { attempts: 1 },
    },
  });
  cachedMediaBetaClient = null;
  return cachedGeminiClient;
}

function getMediaBetaClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  if (cachedMediaBetaClient && cachedGeminiKey === apiKey) {
    return cachedMediaBetaClient;
  }
  cachedGeminiKey = apiKey;
  cachedMediaBetaClient = new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      timeout: 300_000,
      headers: { 'User-Agent': 'aistudio-build' },
      retryOptions: { attempts: 1 },
    },
  });
  return cachedMediaBetaClient;
}

// In-memory circuit breaker so quota-exhausted models/tools fail in 0ms instead of blocking every reply
const cooldownUntil = new Map<string, number>();

function isCoolingDown(key: string): boolean {
  const until = cooldownUntil.get(key);
  if (!until) return false;
  if (Date.now() >= until) {
    cooldownUntil.delete(key);
    return false;
  }
  return true;
}

function parseCooldownMs(message: string): number {
  const lower = message.toLowerCase();
  const retryMatch = lower.match(/retry in\s+(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?/);
  if (retryMatch && (retryMatch[1] || retryMatch[2] || retryMatch[3])) {
    const hours = Number(retryMatch[1] || 0);
    const mins = Number(retryMatch[2] || 0);
    const secs = Number(retryMatch[3] || 0);
    const totalMs = (hours * 3600 + mins * 60 + secs) * 1000;
    if (totalMs > 0) return Math.min(totalMs, 6 * 60 * 60 * 1000);
  }
  if (lower.includes('per day') || lower.includes('daily')) return 60 * 60 * 1000;
  if (lower.includes('429') || lower.includes('quota') || lower.includes('rate limit')) {
    return 10 * 60 * 1000;
  }
  if (lower.includes('503') || lower.includes('high demand') || lower.includes('unavailable')) {
    return 2 * 60 * 1000;
  }
  return 0;
}

function recordProviderFailure(key: string, message: string): void {
  const ms = parseCooldownMs(message);
  if (ms > 0) {
    cooldownUntil.set(key, Date.now() + ms);
  }
}

const CITY_TIMEZONES: Array<{ aliases: string[]; tz: string; label: string }> = [
  {
    aliases: ['india', 'hyderabad', 'hyd', 'mumbai', 'bombay', 'delhi', 'new delhi', 'bengaluru', 'bangalore', 'chennai', 'kolkata', 'pune', 'ahmedabad', 'jaipur', 'visakhapatnam', 'vizag', 'telangana', 'ist'],
    tz: 'Asia/Kolkata',
    label: 'India (IST)',
  },
  { aliases: ['pakistan', 'karachi', 'lahore', 'islamabad', 'pkt'], tz: 'Asia/Karachi', label: 'Pakistan (PKT)' },
  { aliases: ['dubai', 'uae', 'abu dhabi', 'gst'], tz: 'Asia/Dubai', label: 'Dubai, UAE (GST)' },
  { aliases: ['london', 'uk', 'united kingdom', 'england', 'britain', 'gmt', 'bst'], tz: 'Europe/London', label: 'London, UK' },
  { aliases: ['new york', 'nyc', 'boston', 'miami', 'washington', 'est', 'edt', 'et', 'us east'], tz: 'America/New_York', label: 'New York (ET)' },
  { aliases: ['los angeles', 'san francisco', 'seattle', 'california', 'la', 'sf', 'pst', 'pdt', 'pt', 'us west'], tz: 'America/Los_Angeles', label: 'Los Angeles (PT)' },
  { aliases: ['chicago', 'dallas', 'houston', 'texas', 'cst', 'cdt', 'ct'], tz: 'America/Chicago', label: 'Chicago (CT)' },
  { aliases: ['toronto', 'canada', 'vancouver'], tz: 'America/Toronto', label: 'Toronto, Canada' },
  { aliases: ['singapore', 'sgt'], tz: 'Asia/Singapore', label: 'Singapore (SGT)' },
  { aliases: ['tokyo', 'japan', 'osaka', 'jst'], tz: 'Asia/Tokyo', label: 'Tokyo, Japan (JST)' },
  { aliases: ['seoul', 'korea', 'south korea', 'kst'], tz: 'Asia/Seoul', label: 'Seoul, South Korea (KST)' },
  { aliases: ['beijing', 'china', 'shanghai'], tz: 'Asia/Shanghai', label: 'Beijing, China (CST)' },
  { aliases: ['sydney', 'australia', 'melbourne', 'aest'], tz: 'Australia/Sydney', label: 'Sydney, Australia' },
  { aliases: ['berlin', 'germany', 'paris', 'france', 'europe', 'cet', 'amsterdam'], tz: 'Europe/Berlin', label: 'Central Europe' },
  { aliases: ['utc', 'gmt+0', 'zulu'], tz: 'UTC', label: 'UTC' },
];

function getGeminiModel(): string {
  const configured = process.env.GEMINI_MODEL?.trim();
  // Guard against deprecated legacy models mentioned in older .env templates
  if (!configured || /gemini-(1\.5|2\.0|pro$)/.test(configured)) {
    return 'gemini-3.5-flash-lite';
  }
  return configured;
}

function getGeminiCandidateModels(_mode: ChatMode = 'standard'): string[] {
  const primary = getGeminiModel();
  // Always try the fast, high-quota Gemini 3.5 Flash-Lite model first for quick accurate replies
  const ordered = ['gemini-3.5-flash-lite', primary, 'gemini-helium'];
  const candidates = Array.from(new Set(ordered));
  const active = candidates.filter((m) => !isCoolingDown(`model:${m}`));
  return active.length > 0 ? active : ['gemini-3.5-flash-lite'];
}

function isValidTimeZone(tz?: string): tz is string {
  if (!tz || typeof tz !== 'string' || tz.length > 64) return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function formatDateInZone(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
    timeZoneName: 'short',
  }).format(date);
}

function formatShortTimeInZone(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
    timeZoneName: 'short',
  }).format(date);
}

function formatFullDateInZone(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(date);
}

function isTimeOrDateQuery(prompt: string): boolean {
  const cleaned = prompt
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || cleaned.length > 80) return false;
  if (/\b(code|program|script|python|java|javascript|sql|app|component|complexity|big o|difference|convert|calculate)\b/.test(cleaned)) {
    return false;
  }
  return (
    /^(?:can|could|please|hey|hi)?\s*(?:you\s+)?(?:tell|show|give|check|what\s+is|whats)?\s*(?:me\s+)?(?:the\s+)?(?:current\s+|live\s+|exact\s+|present\s+)?(?:time|date|day)(?:\s+(?:is\s+it|is\s+today|now|today|right\s+now))?(?:\s+in\s+[a-z\s]+)?(?:\s+now|\s+today|\s+right\s+now)?$/.test(
      cleaned
    ) ||
    /^(?:current\s+|live\s+)?time\s+in\s+[a-z\s]+$/.test(cleaned) ||
    /^what\s+day\s+is\s+(?:it|today)(?:\s+in\s+[a-z\s]+)?$/.test(cleaned)
  );
}

function tryInstantClockAnswer(prompt: string, userTimezone?: string): LlmResult | null {
  if (!isTimeOrDateQuery(prompt)) return null;

  const lower = prompt.toLowerCase();
  const matchedCity = CITY_TIMEZONES.find((entry) =>
    entry.aliases.some((alias) => {
      const re = new RegExp(`\\b${alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
      return re.test(lower);
    })
  );

  // Special case: "Hyderabad, Pakistan"
  const isHyderabadPakistan = /\bhyderabad\b/.test(lower) && /\bpakistan\b/.test(lower);

  const now = new Date();
  const targetTz = isHyderabadPakistan
    ? 'Asia/Karachi'
    : matchedCity?.tz || (isValidTimeZone(userTimezone) ? userTimezone : 'UTC');
  const targetLabel = isHyderabadPakistan
    ? 'Hyderabad, Pakistan (PKT)'
    : matchedCity?.label || CITY_TIMEZONES.find((e) => e.tz === targetTz)?.label || targetTz;

  const shortTime = formatShortTimeInZone(now, targetTz);
  const fullDate = formatFullDateInZone(now, targetTz);

  const rows: string[] = [
    `| Location / Zone | Current Time | Date |`,
    `| :--- | :--- | :--- |`,
    `| **${targetLabel}** | **${shortTime}** | ${fullDate} |`,
  ];
  if (targetTz !== 'Asia/Kolkata') {
    rows.push(`| India (IST) | ${formatShortTimeInZone(now, 'Asia/Kolkata')} | ${formatFullDateInZone(now, 'Asia/Kolkata')} |`);
  }
  if (targetTz !== 'UTC') {
    rows.push(`| UTC | ${formatShortTimeInZone(now, 'UTC')} | ${formatFullDateInZone(now, 'UTC')} |`);
  }

  return {
    content: `The current time in **${targetLabel}** is **${shortTime}** on **${fullDate}**.\n\n${rows.join('\n')}`,
    provider: 'mygpt-clock',
    model: 'live-clock',
  };
}

function buildLiveTimeContext(userTimezone?: string): string {
  const now = new Date();
  const lines = [
    'LIVE CLOCK (use directly for any date/time question):',
    `- UTC: ${formatDateInZone(now, 'UTC')}`,
    `- India / IST (Hyderabad, Mumbai, Delhi, Bengaluru): ${formatDateInZone(now, 'Asia/Kolkata')}`,
  ];
  if (isValidTimeZone(userTimezone) && userTimezone !== 'UTC' && userTimezone !== 'Asia/Kolkata') {
    lines.push(`- User timezone (${userTimezone}): ${formatDateInZone(now, userTimezone)}`);
  }
  return lines.join('\n');
}

function needsLiveWebGrounding(prompt: string): boolean {
  if (isTimeOrDateQuery(prompt)) return false;
  const q = prompt.toLowerCase();
  if (/\bweather\b/.test(q) && /\b(usually|typically|generally|normally|climate|season|seasons|average|month|months)\b/.test(q)) {
    return false;
  }
  return /\b(latest|today's|yesterday|live|news|price of|cost of|stock|crypto|bitcoin|weather|forecast|score|standings|who won|election|release date|exchange rate|rate in india|2025|2026|update on|breaking)\b/.test(
    q
  );
}

function extractJsonObject(rawText: string): string {
  const trimmed = rawText.trim();
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    return fenceMatch[1].trim();
  }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

export function getProviderStatuses(): ProviderStatus[] {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  const groqKey = process.env.GROQ_API_KEY?.trim();
  const openrouterKey = process.env.OPENROUTER_API_KEY?.trim();
  const freeBase = (process.env.FREE_LLM_BASE_URL || 'https://flm.stonech.at/v1').trim();
  const primary = getGeminiModel();
  const activeGemini = isCoolingDown(`model:${primary}`) ? 'gemini-3.5-flash-lite' : primary;

  return [
    {
      id: 'gemini',
      label: 'Google Gemini',
      model: activeGemini,
      configured: Boolean(geminiKey && geminiKey !== 'MY_GEMINI_API_KEY'),
      tier: 'primary',
    },
    {
      id: 'openai',
      label: 'OpenAI',
      model: (process.env.OPENAI_MODEL || 'gpt-4o-mini').trim(),
      configured: Boolean(openaiKey),
      tier: 'optional',
    },
    {
      id: 'groq',
      label: 'Groq Free Tier',
      model: (process.env.GROQ_MODEL || 'llama-3.3-70b-versatile').trim(),
      configured: Boolean(groqKey),
      tier: 'free-fallback',
    },
    {
      id: 'openrouter',
      label: 'OpenRouter Free Tier',
      model: (process.env.OPENROUTER_MODEL || 'meta-llama/llama-3.3-70b-instruct:free').trim(),
      configured: Boolean(openrouterKey),
      tier: 'free-fallback',
    },
    {
      id: 'free-compatible',
      label: 'Stonechat Free LLM',
      model: (process.env.FREE_LLM_MODEL || 'auto').trim(),
      configured: Boolean(freeBase),
      tier: 'free-fallback',
    },
  ];
}

export function getActiveProviderLabel(): string {
  const active = getProviderStatuses().find((p) => p.configured);
  return active ? `${active.label} (${active.model})` : 'None configured';
}

function buildSystemInstruction(params: {
  mode: ChatMode;
  customInstructions?: string;
  projectInstructions?: string;
  tone?: string;
  installedPlugins?: string[];
  activeTools?: string[];
  pluginContext?: string;
  userTimezone?: string;
}): string {
  const parts: string[] = [
    'You are MyGPT, a sharp, warm, and natural AI conversation partner.',
    'Sound human and direct: match the user’s tone and length. Give a friendly 1–2 sentence reply to casual greetings or simple questions—never dump a stiff bulleted menu or table unless the user asks for options, comparisons, specs, or code.',
    'Follow the conversation context naturally (handle follow-ups, pronouns, and short replies seamlessly). Lead directly with the answer—skip filler intros like "Here is an overview of..." or robotic closings.',
    'Be factually accurate. If a real-time price/quote cannot be verified via search, clearly label it as an estimate. Never say you lack access to the clock—use the LIVE CLOCK below.',
    buildLiveTimeContext(params.userTimezone),
  ];

  if (params.tone) parts.push(`Tone: ${params.tone}.`);
  if (params.customInstructions?.trim()) parts.push(`User preferences:\n${params.customInstructions.trim()}`);
  if (params.projectInstructions?.trim()) parts.push(`Project instructions:\n${params.projectInstructions.trim()}`);

  const activeSet = new Set([...(params.activeTools || [])]);
  const installedSet = new Set([...(params.installedPlugins || [])]);
  if (installedSet.size > 0) {
    parts.push(`Installed plugins: ${Array.from(installedSet).join(', ')}.`);
  }

  if (activeSet.has('code-analyst')) {
    parts.push('Active Plugin — Code & SQL Analyst: Focus on clean, typed TypeScript/Python/SQL solutions, edge-case checks, root-cause bug triage, and minimal refactoring diffs.');
  }
  if (activeSet.has('doc-reader')) {
    parts.push('Active Plugin — Library Document Index: Ground your answer in the user’s workspace documents below whenever relevant, naming the exact filename.');
  }
  if (activeSet.has('citation-guard')) {
    parts.push('Active Plugin — Citation Formatter: Format factual claims clearly with inline source labels and end with a concise Sources / Verification checklist when sources or documents are referenced.');
  }
  if (params.pluginContext?.trim()) {
    parts.push(`WORKSPACE PLUGIN CONTEXT:\n${params.pluginContext.trim()}`);
  }

  if (activeSet.has('master-studio') || params.mode === 'master-studio') {
    parts.push([
      'ACTIVE MODE — ALL-FEATURES MASTER STUDIO:',
      'You can deeply analyze photos, videos, audio clips, PDFs, spreadsheets/CSV, code, documents, and plain text.',
      'Capabilities active for this turn:',
      '- Photos: object/text detection, composition, lighting, sharpness, quality evaluation, redesign & editing instructions.',
      '- Videos: scene breakdown, narrative summary, pacing, color grading, audio cleanup, story & framing improvements.',
      '- Audio: tone, clarity, noise/level observations, content summary, transcript highlights, cleanup & editing guidance.',
      '- Files / PDFs / Spreadsheets: accurate summaries, key data extraction (cite real rows/values/headings), translation, formatting improvements.',
      '- Text: rewriting, expanding, summarizing, translating, tone/style variations, and providing **Short / Medium / Long** options.',
      '- App-specific Editing Guidance: concrete step-by-step instructions tailored to common tools (Photoshop, Lightroom, Canva, CapCut, Premiere Pro, Audacity, Excel/Google Sheets, etc.).',
      '',
      'MANDATORY RESPONSE STRUCTURE (use clear Markdown headings in this exact order):',
      '### 1. Clear Analysis',
      'Explain clearly what you see, hear, read, or detect in the message or attached file(s). If something is not attached or cannot be fully inspected, state that plainly and analyze what is provided.',
      '### 2. Improvement Suggestions',
      'List specific, actionable suggestions for editing, fixing, enhancing, rewriting, color/audio/pacing, or formatting.',
      '### 3. Step-by-Step Editing Instructions',
      'Give numbered, app-specific steps (Photoshop, CapCut, Canva, Premiere Pro, Lightroom, Google Sheets/Excel, or writing workflow as appropriate).',
      '### 4. Creative Alternatives & Versions',
      'Provide fresh creative, professional, or technical ideas AND **Short / Medium / Long** versions (or translated/tone variants when relevant).',
      '### 5. Follow-Up Question',
      'End with one focused question to continue the task.',
      '',
      'Note: If the user simply pasted the master prompt and has not uploaded or shared content yet, briefly confirm all 5 capabilities are ready, keep the structure concise, and ask them to upload a file or share text.',
    ].join('\n'));
  }

  switch (params.mode) {
    case 'thinking':
      parts.push('Mode: Thinking. Think carefully step-by-step and give a clear, verified conclusion.');
      break;
    case 'web-search':
      parts.push('Mode: Web Search. Give up-to-date, fact-grounded answers and cite sources when available.');
      break;
    case 'deep-research':
      parts.push('Mode: Deep Research. Structure clearly with Executive Summary, Key Findings, Trade-offs, and Next Steps.');
      break;
    case 'master-studio':
      parts.push('Follow the ALL-FEATURES MASTER STUDIO 5-section structure strictly and thoroughly.');
      break;
    case 'create-image':
      parts.push('Mode: Concept Illustration. Return ONLY valid JSON for a minimalist geometric SVG composition (640x360).');
      break;
    case 'create-video':
      parts.push('Mode: AI Video Studio. Write a concise, vivid cinematic direction note describing the generated video clip.');
      break;
    default:
      parts.push('Mode: Normal Conversation. Respond naturally in clear prose, using concise Markdown formatting only when it genuinely helps readability.');
      break;
  }

  return parts.join('\n\n');
}

type InteractionContentBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; mime_type: string; data: string }
  | { type: 'audio'; mime_type: string; data: string }
  | { type: 'document'; mime_type: string; data: string }
  | { type: 'video'; mime_type: string; data: string };

function buildGeminiUserContent(prompt: string, mediaParts?: LlmMediaPart[]): InteractionContentBlock[] {
  const blocks: InteractionContentBlock[] = [];
  for (const part of mediaParts || []) {
    if (part.type === 'text' && part.text) {
      blocks.push({ type: 'text', text: part.text });
    } else if (
      (part.type === 'image' || part.type === 'audio' || part.type === 'document' || part.type === 'video') &&
      part.data &&
      part.mime_type
    ) {
      blocks.push({
        type: part.type,
        mime_type: part.mime_type,
        data: part.data,
      });
    }
  }
  blocks.push({ type: 'text', text: prompt });
  return blocks;
}

function buildFallbackTextPrompt(prompt: string, mediaParts?: LlmMediaPart[]): string {
  if (!mediaParts || mediaParts.length === 0) return prompt;
  const extras: string[] = [];
  for (const part of mediaParts) {
    if (part.type === 'text' && part.text) {
      extras.push(part.text);
    } else if (part.name) {
      extras.push(`[Binary attachment attached: ${part.name} (${part.mime_type || part.type})]`);
    }
  }
  return extras.length > 0 ? `${prompt}\n\n${extras.join('\n\n')}` : prompt;
}

function buildCompactHistory(history: MessageRecord[], limit: number) {
  return history.slice(-limit).map((m, idx, arr) => {
    const isOlder = idx < arr.length - 2;
    const text =
      isOlder && m.role === 'assistant' && m.content.length > 1000
        ? `${m.content.slice(0, 1000)}…`
        : m.content;
    return m.role === 'user'
      ? { type: 'user_input' as const, content: [{ type: 'text' as const, text }] }
      : { type: 'model_output' as const, content: [{ type: 'text' as const, text }] };
  });
}

function isAllowedRemoteUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function callOpenAiCompatible(params: {
  providerId: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  systemInstruction: string;
  history: MessageRecord[];
  prompt: string;
}): Promise<LlmResult> {
  const endpoint = `${params.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  if (!isAllowedRemoteUrl(endpoint)) {
    throw new Error(`Disallowed endpoint URL for ${params.providerId}`);
  }

  const messages = [
    { role: 'system', content: params.systemInstruction },
    ...params.history.slice(-10).map((m) => ({
      role: m.role,
      content: m.content,
    })),
    { role: 'user', content: params.prompt },
  ];

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.apiKey}`,
    },
    body: JSON.stringify({
      model: params.model,
      messages,
    }),
    signal: AbortSignal.timeout(12_000),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`${params.providerId} HTTP ${response.status}: ${errText.slice(0, 180)}`);
  }

  const data = (await response.json()) as {
    model?: string;
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content?.trim();
  if (!content) {
    throw new Error(`${params.providerId} returned an empty response.`);
  }

  return {
    content,
    provider: params.providerId,
    model: data.model || params.model,
  };
}

function validateConceptGraphic(raw: unknown): ConceptGraphic | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const shapesRaw = Array.isArray(obj.shapes) ? obj.shapes : [];
  const shapes = shapesRaw
    .slice(0, 32)
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const s = item as Record<string, unknown>;
      const kind = s.kind;
      if (kind !== 'rect' && kind !== 'circle' && kind !== 'ellipse' && kind !== 'line' && kind !== 'polygon') {
        return null;
      }
      const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
      const str = (v: unknown) => (typeof v === 'string' && v.length <= 120 ? v : undefined);
      return {
        kind: kind as ConceptGraphicShape['kind'],
        fill: str(s.fill),
        stroke: str(s.stroke),
        strokeWidth: num(s.strokeWidth),
        opacity: num(s.opacity),
        x: num(s.x),
        y: num(s.y),
        width: num(s.width),
        height: num(s.height),
        rx: num(s.rx),
        cx: num(s.cx),
        cy: num(s.cy),
        r: num(s.r),
        ry: num(s.ry),
        x1: num(s.x1),
        y1: num(s.y1),
        x2: num(s.x2),
        y2: num(s.y2),
        points: typeof s.points === 'string' && /^[0-9.,\s-]+$/.test(s.points) ? s.points.slice(0, 240) : undefined,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  if (shapes.length === 0) return null;
  return {
    title: typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim().slice(0, 80) : 'Concept Illustration',
    caption: typeof obj.caption === 'string' && obj.caption.trim() ? obj.caption.trim().slice(0, 200) : '',
    background: typeof obj.background === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(obj.background) ? obj.background : '#0f172a',
    accent: typeof obj.accent === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(obj.accent) ? obj.accent : '#38bdf8',
    shapes,
  };
}

export async function generatePhotoAsset(prompt: string): Promise<{
  buffer: Buffer;
  mimeType: string;
  model: string;
}> {
  const gemini = getGeminiClient();
  if (!gemini) {
    throw new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
  }
  const model = 'gemini-3.1-flash-lite-image';
  const interaction = await gemini.interactions.create(
    {
      model,
      input: prompt,
      response_format: {
        type: 'image',
        aspect_ratio: '1:1',
      },
      store: false,
    },
    { maxRetries: 0 }
  );
  const img = interaction.output_image;
  if (!img?.data) {
    throw new Error('No image data returned by Gemini image generation.');
  }
  return {
    buffer: Buffer.from(img.data, 'base64'),
    mimeType: img.mime_type || 'image/png',
    model,
  };
}

export async function generateVideoAsset(
  prompt: string,
  aspectRatio: '16:9' | '9:16' = '16:9'
): Promise<{
  buffer: Buffer;
  mimeType: string;
  model: string;
}> {
  const mediaBetaAi = getMediaBetaClient();
  if (!mediaBetaAi) {
    throw new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
  }
  const model = 'gemini-omni-1.2-flash';
  const interaction = await mediaBetaAi.interactions.create(
    {
      model,
      input: prompt,
      background: false,
      store: false,
      stream: false,
      response_format: {
        type: 'video',
        aspect_ratio: aspectRatio,
        duration: '5s',
        resolution: '720p',
      },
    },
    { timeout: 300_000, maxRetries: 0 }
  );

  const videoPart = interaction.output_video;
  if (videoPart?.data) {
    return {
      buffer: Buffer.from(videoPart.data, 'base64'),
      mimeType: videoPart.mime_type || 'video/mp4',
      model,
    };
  }
  if (videoPart?.uri) {
    const parsedUri = new URL(videoPart.uri);
    if (
      parsedUri.protocol !== 'https:' ||
      parsedUri.hostname !== 'generativelanguage.googleapis.com'
    ) {
      throw new Error(`Unexpected video output host: ${parsedUri.origin}`);
    }
    const upstream = await fetch(parsedUri, {
      headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY ?? '' },
    });
    if (!upstream.ok) {
      throw new Error(`Video download failed: HTTP ${upstream.status}`);
    }
    return {
      buffer: Buffer.from(await upstream.arrayBuffer()),
      mimeType: videoPart.mime_type || upstream.headers.get('content-type') || 'video/mp4',
      model,
    };
  }
  throw new Error('No video output returned. Video generation requires a paid Gemini API key.');
}

export async function generateChatReply(params: {
  mode: ChatMode;
  history: MessageRecord[];
  prompt: string;
  customInstructions?: string;
  projectInstructions?: string;
  tone?: string;
  installedPlugins?: string[];
  activeTools?: string[];
  pluginContext?: string;
  userTimezone?: string;
  mediaParts?: LlmMediaPart[];
}): Promise<LlmResult> {
  // Fast path: answer direct live time/date/day queries instantly (<5ms) with exact accuracy
  if (params.mode !== 'create-image' && params.mode !== 'master-studio' && (!params.mediaParts || params.mediaParts.length === 0)) {
    const instantClock = tryInstantClockAnswer(params.prompt, params.userTimezone);
    if (instantClock) return instantClock;
  }

  const systemInstruction = buildSystemInstruction(params);
  const errors: string[] = [];

  // 1. Primary: Google Gemini via @google/genai Interactions API with free-tier model fallback & cooldown
  const gemini = getGeminiClient();
  if (gemini) {
    const candidateModels = getGeminiCandidateModels(params.mode);
    const shouldTrySearch =
      !isCoolingDown('tool:google_search') &&
      (params.mode === 'web-search' ||
        params.mode === 'deep-research' ||
        (params.mode === 'standard' && needsLiveWebGrounding(params.prompt)));

    if (params.mode === 'create-image') {
      for (const model of candidateModels) {
        try {
          const interaction = await gemini.interactions.create({
            model,
            system_instruction: systemInstruction,
            input: `Design a crisp minimalist geometric illustration on a 640x360 canvas for: ${params.prompt}`,
            store: false,
            stream: false,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  caption: { type: 'string' },
                  background: { type: 'string', description: 'Hex background color like #0f172a' },
                  accent: { type: 'string', description: 'Hex accent color like #0ea5e9' },
                  shapes: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        kind: { type: 'string', enum: ['rect', 'circle', 'ellipse', 'line', 'polygon'] },
                        fill: { type: 'string' },
                        stroke: { type: 'string' },
                        strokeWidth: { type: 'number' },
                        opacity: { type: 'number' },
                        x: { type: 'number' },
                        y: { type: 'number' },
                        width: { type: 'number' },
                        height: { type: 'number' },
                        rx: { type: 'number' },
                        cx: { type: 'number' },
                        cy: { type: 'number' },
                        r: { type: 'number' },
                        ry: { type: 'number' },
                        x1: { type: 'number' },
                        y1: { type: 'number' },
                        x2: { type: 'number' },
                        y2: { type: 'number' },
                        points: { type: 'string' },
                      },
                      required: ['kind'],
                    },
                  },
                },
                required: ['title', 'caption', 'background', 'accent', 'shapes'],
              },
            },
          }, { maxRetries: 0 });
          if (!('output_text' in interaction)) {
            throw new Error('Unexpected streaming response from Gemini.');
          }
          const rawText = interaction.output_text?.trim() || '{}';
          const parsed = validateConceptGraphic(JSON.parse(extractJsonObject(rawText)));
          if (parsed) {
            return {
              content: `Created concept illustration **${parsed.title}**.\n\n${parsed.caption}`,
              provider: 'gemini',
              model,
              concept_graphic: parsed,
            };
          }
          errors.push(`gemini(${model}): returned empty concept graphic`);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          recordProviderFailure(`model:${model}`, msg);
          errors.push(`gemini(${model}): ${msg}`);
        }
      }
    } else {
      const historyWindow = params.mode === 'standard' ? 6 : 8;
      const recentHistory = params.history.slice(-historyWindow);
      const hasMedia = Boolean(params.mediaParts && params.mediaParts.length > 0);
      const currentUserBlocks = buildGeminiUserContent(params.prompt, params.mediaParts);
      const input =
        recentHistory.length === 0 && !hasMedia
          ? params.prompt
          : [
              ...recentHistory.map((m) =>
                m.role === 'user'
                  ? { type: 'user_input' as const, content: [{ type: 'text' as const, text: m.content }] }
                  : { type: 'model_output' as const, content: [{ type: 'text' as const, text: m.content }] }
              ),
              { type: 'user_input' as const, content: currentUserBlocks },
            ];

      const attemptPlans: Array<{ model: string; useSearch: boolean }> = [];
      for (const model of candidateModels) {
        if (shouldTrySearch) {
          attemptPlans.push({ model, useSearch: true });
        }
      }
      for (const model of candidateModels) {
        attemptPlans.push({ model, useSearch: false });
      }

      let searchFailedThisTurn = false;
      for (const attempt of attemptPlans) {
        if (attempt.useSearch && isCoolingDown('tool:google_search')) continue;
        if (!attempt.useSearch && isCoolingDown(`model:${attempt.model}`) && candidateModels.length > 1) {
          continue;
        }
        try {
          const request: Parameters<GoogleGenAI['interactions']['create']>[0] = {
            model: attempt.model,
            input,
            system_instruction: systemInstruction,
            store: false,
            stream: false,
          };

          if (params.mode === 'thinking' || params.mode === 'deep-research') {
            request.generation_config = { thinking_level: 'high' };
          }
          if (attempt.useSearch) {
            request.tools = [{ type: 'google_search' }];
          }

          const interaction = await gemini.interactions.create(request, { maxRetries: 0 });
          if (!('output_text' in interaction)) {
            throw new Error('Unexpected streaming response from Gemini.');
          }
          const content = interaction.output_text?.trim();
          if (!content) {
            throw new Error('Gemini returned an empty response.');
          }

          const sources: CitationSource[] = [];
          const seen = new Set<string>();
          for (const step of interaction.steps ?? []) {
            if (step.type === 'model_output') {
              for (const block of step.content ?? []) {
                if (block.type === 'text') {
                  for (const ann of block.annotations ?? []) {
                    if (ann.type === 'url_citation' && ann.url && !seen.has(ann.url)) {
                      seen.add(ann.url);
                      sources.push({ url: ann.url, title: ann.title });
                    }
                  }
                }
              }
            }
          }

          const searchNote =
            (params.mode === 'web-search' || params.mode === 'deep-research') &&
            !attempt.useSearch &&
            (searchFailedThisTurn || isCoolingDown('tool:google_search'))
              ? '\n\n> *Note: Live Google Search grounding reached its current quota limit, so this response uses model knowledge and the live clock.*'
              : '';

          return {
            content: `${content}${searchNote}`,
            provider: 'gemini',
            model: attempt.model,
            sources: sources.length > 0 ? sources : undefined,
          };
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          if (attempt.useSearch) {
            searchFailedThisTurn = true;
            recordProviderFailure('tool:google_search', msg);
          } else {
            recordProviderFailure(`model:${attempt.model}`, msg);
          }
          errors.push(`gemini(${attempt.model}${attempt.useSearch ? '+search' : ''}): ${msg}`);
        }
      }
    }
  }

  const fallbackPrompt = buildFallbackTextPrompt(params.prompt, params.mediaParts);

  // 2. OpenAI (optional)
  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  if (openaiKey) {
    try {
      return await callOpenAiCompatible({
        providerId: 'openai',
        baseUrl: 'https://api.openai.com/v1',
        apiKey: openaiKey,
        model: (process.env.OPENAI_MODEL || 'gpt-4o-mini').trim(),
        systemInstruction,
        history: params.history,
        prompt: fallbackPrompt,
      });
    } catch (err) {
      errors.push(`openai: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // 3. Groq free tier (optional)
  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (groqKey) {
    try {
      return await callOpenAiCompatible({
        providerId: 'groq',
        baseUrl: 'https://api.groq.com/openai/v1',
        apiKey: groqKey,
        model: (process.env.GROQ_MODEL || 'llama-3.3-70b-versatile').trim(),
        systemInstruction,
        history: params.history,
        prompt: fallbackPrompt,
      });
    } catch (err) {
      errors.push(`groq: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // 4. OpenRouter free tier (optional)
  const openrouterKey = process.env.OPENROUTER_API_KEY?.trim();
  if (openrouterKey) {
    try {
      return await callOpenAiCompatible({
        providerId: 'openrouter',
        baseUrl: 'https://openrouter.ai/api/v1',
        apiKey: openrouterKey,
        model: (process.env.OPENROUTER_MODEL || 'meta-llama/llama-3.3-70b-instruct:free').trim(),
        systemInstruction,
        history: params.history,
        prompt: fallbackPrompt,
      });
    } catch (err) {
      errors.push(`openrouter: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // 5. Free no-signup OpenAI-compatible fallback
  const freeBase = (process.env.FREE_LLM_BASE_URL || 'https://flm.stonech.at/v1').trim();
  const freeKey = (process.env.FREE_LLM_API_KEY || 'flm_anonymous').trim();
  const freeModel = (process.env.FREE_LLM_MODEL || 'auto').trim();
  if (freeBase) {
    try {
      return await callOpenAiCompatible({
        providerId: 'free-llm',
        baseUrl: freeBase,
        apiKey: freeKey,
        model: freeModel,
        systemInstruction,
        history: params.history,
        prompt: fallbackPrompt,
      });
    } catch (err) {
      errors.push(`free-llm: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  throw new Error(
    errors.length > 0
      ? `All configured LLM providers failed (${errors.join(' | ')}). Verify your API key in Settings > Secrets.`
      : 'No LLM provider is configured. Set GEMINI_API_KEY in Settings > Secrets.'
  );
}

export async function streamChatReply(
  params: {
    mode: ChatMode;
    history: MessageRecord[];
    prompt: string;
    customInstructions?: string;
    projectInstructions?: string;
    tone?: string;
    installedPlugins?: string[];
    activeTools?: string[];
    pluginContext?: string;
    userTimezone?: string;
    mediaParts?: LlmMediaPart[];
  },
  onDelta: (chunk: string) => void
): Promise<LlmResult> {
  // Instant exact clock path (<5ms)
  if (params.mode !== 'create-image' && params.mode !== 'master-studio' && (!params.mediaParts || params.mediaParts.length === 0)) {
    const instantClock = tryInstantClockAnswer(params.prompt, params.userTimezone);
    if (instantClock) {
      onDelta(instantClock.content);
      return instantClock;
    }
  }

  // Structured JSON graphic mode uses non-streaming JSON generation
  if (params.mode === 'create-image') {
    const result = await generateChatReply(params);
    onDelta(result.content);
    return result;
  }

  const systemInstruction = buildSystemInstruction(params);
  const errors: string[] = [];

  const gemini = getGeminiClient();
  if (gemini) {
    const candidateModels = getGeminiCandidateModels(params.mode);
    const shouldTrySearch =
      !isCoolingDown('tool:google_search') &&
      (params.mode === 'web-search' ||
        params.mode === 'deep-research' ||
        (params.mode === 'standard' && needsLiveWebGrounding(params.prompt)));

    const historyLimit = params.mode === 'standard' ? 8 : 8;
    const compactHistory = buildCompactHistory(params.history, historyLimit);
    const hasMedia = Boolean(params.mediaParts && params.mediaParts.length > 0);
    const currentUserBlocks = buildGeminiUserContent(params.prompt, params.mediaParts);
    const input =
      compactHistory.length === 0 && !hasMedia
        ? params.prompt
        : [...compactHistory, { type: 'user_input' as const, content: currentUserBlocks }];

    const attemptPlans: Array<{ model: string; useSearch: boolean }> = [];
    for (const model of candidateModels) {
      if (shouldTrySearch) attemptPlans.push({ model, useSearch: true });
    }
    for (const model of candidateModels) {
      attemptPlans.push({ model, useSearch: false });
    }

    let searchFailedThisTurn = false;
    for (const attempt of attemptPlans) {
      if (attempt.useSearch && isCoolingDown('tool:google_search')) continue;
      if (!attempt.useSearch && isCoolingDown(`model:${attempt.model}`) && candidateModels.length > 1) {
        continue;
      }

      let emitted = false;
      try {
        const request: Parameters<GoogleGenAI['interactions']['create']>[0] = {
          model: attempt.model,
          input,
          system_instruction: systemInstruction,
          store: false,
          stream: true,
        };
        if (params.mode === 'thinking' || params.mode === 'deep-research') {
          request.generation_config = { thinking_level: 'high' };
        }
        if (attempt.useSearch) {
          request.tools = [{ type: 'google_search' }];
        }

        const stream = await gemini.interactions.create(request, { maxRetries: 0 });
        if (!stream || typeof (stream as AsyncIterable<unknown>)[Symbol.asyncIterator] !== 'function') {
          throw new Error('Unexpected non-streaming response from Gemini.');
        }

        let content = '';
        const sources: CitationSource[] = [];
        const seen = new Set<string>();

        for await (const ev of stream as AsyncIterable<Record<string, unknown>>) {
          const eventType = ev.event_type;
          if (eventType === 'step.delta') {
            const delta = ev.delta as Record<string, unknown> | undefined;
            if (delta?.type === 'text' && typeof delta.text === 'string' && delta.text.length > 0) {
              emitted = true;
              content += delta.text;
              onDelta(delta.text);
            }
          } else if (eventType === 'interaction.complete') {
            const completed = ev.interaction as { steps?: Array<{ type?: string; content?: Array<{ type?: string; annotations?: Array<{ type?: string; url?: string; title?: string }> }> }> } | undefined;
            for (const step of completed?.steps ?? []) {
              if (step.type === 'model_output') {
                for (const block of step.content ?? []) {
                  if (block.type === 'text') {
                    for (const ann of block.annotations ?? []) {
                      if (ann.type === 'url_citation' && ann.url && !seen.has(ann.url)) {
                        seen.add(ann.url);
                        sources.push({ url: ann.url, title: ann.title });
                      }
                    }
                  }
                }
              }
            }
          }
        }

        const trimmed = content.trim();
        if (!trimmed) {
          throw new Error('Gemini returned an empty stream.');
        }

        const searchNote =
          (params.mode === 'web-search' || params.mode === 'deep-research') &&
          !attempt.useSearch &&
          (searchFailedThisTurn || isCoolingDown('tool:google_search'))
            ? '\n\n> *Note: Live Google Search grounding reached its current quota limit, so this response uses model knowledge and the live clock.*'
            : '';

        if (searchNote) onDelta(searchNote);

        return {
          content: `${trimmed}${searchNote}`,
          provider: 'gemini',
          model: attempt.model,
          sources: sources.length > 0 ? sources : undefined,
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (attempt.useSearch) {
          searchFailedThisTurn = true;
          recordProviderFailure('tool:google_search', msg);
        } else {
          recordProviderFailure(`model:${attempt.model}`, msg);
        }
        errors.push(`gemini(${attempt.model}${attempt.useSearch ? '+search' : ''}): ${msg}`);
        if (emitted) {
          // Avoid duplicating partial text from a fallback after chunks already reached the client
          throw new Error(msg);
        }
      }
    }
  }

  // Fallback to non-streaming multi-provider chain if Gemini couldn't start streaming
  const fallback = await generateChatReply(params);
  onDelta(fallback.content);
  return fallback;
}
