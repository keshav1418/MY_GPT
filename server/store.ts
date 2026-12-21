import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  DatabaseSchema,
  PersonalizationRecord,
  PlanItem,
  PluginCatalogItem,
  SettingsRecord,
  UserProfile,
  UserRecord,
} from './types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'mygpt-db.json');
export const MEDIA_ROOT = path.resolve(process.cwd(), 'media');

export const PLANS_CATALOG: PlanItem[] = [
  {
    id: 'normal',
    name: 'Normal',
    audience: 'For personal exploration',
    price_inr: 0,
    price_usd: 0,
    annual_discount_pct: 20,
    billing_cycle: 'Free forever',
    message_limit: '60 messages / day',
    model_access: 'Gemini 3.5 Flash-Lite + free fallback',
    storage_limit: '250 MB library',
    features: [
      'Standard & Thinking streaming chat',
      'Photo, video & editable doc uploads',
      '2 active workspace projects',
      'Up to 3 installed plugins & JSON export',
    ],
  },
  {
    id: 'pro',
    name: 'Pro',
    audience: 'For daily builders & creators',
    price_inr: 1499,
    price_usd: 18,
    annual_discount_pct: 20,
    billing_cycle: 'per month',
    message_limit: '600 messages / day',
    model_access: 'Priority multi-provider routing',
    storage_limit: '10 GB library',
    features: [
      'Web Search & Deep Research grounding',
      'AI photo & video generation in chat',
      'Unlimited projects & editable docs',
      'Full plugin store & Razorpay receipts',
    ],
  },
  {
    id: 'ultra',
    name: 'Ultra',
    audience: 'For high-throughput teams',
    price_inr: 4999,
    price_usd: 59,
    annual_discount_pct: 20,
    billing_cycle: 'per month',
    message_limit: 'Unlimited fair use',
    model_access: 'All connected providers + dedicated queues',
    storage_limit: '100 GB library',
    features: [
      'Extended multi-step research synthesis',
      'Full HD AI video & image studio access',
      'Shared team project instructions & sessions',
      'Bulk export, audit receipts & priority support',
    ],
  },
];

export const PLUGINS_CATALOG: PluginCatalogItem[] = [
  {
    id: 'web-search',
    name: 'Live Web Search',
    description: 'Grounds responses with fresh citations and linked sources from the web.',
    category: 'Research',
    provider: 'MyGPT Grounding',
    version: '2.1',
    capabilities: ['Search citations', 'Fresh facts', 'Source links'],
  },
  {
    id: 'deep-research',
    name: 'Research Synthesizer',
    description: 'Produces structured briefs with executive summaries, trade-offs, and references.',
    category: 'Research',
    provider: 'MyGPT Labs',
    version: '1.8',
    capabilities: ['Multi-step briefs', 'Comparison matrices', 'Action plans'],
  },
  {
    id: 'code-analyst',
    name: 'Code & SQL Analyst',
    description: 'Reviews TypeScript, Python, and SQL queries with clear refactoring diffs.',
    category: 'Coding',
    provider: 'MyGPT DevTools',
    version: '2.4',
    capabilities: ['Schema design', 'Bug triage', 'API scaffolding'],
  },
  {
    id: 'doc-reader',
    name: 'Library Document Index',
    description: 'Connects uploaded markdown, CSV, JSON, and text briefs to chat context.',
    category: 'Productivity',
    provider: 'MyGPT Workspace',
    version: '1.5',
    capabilities: ['File metadata search', 'Notes lookup', 'Project context'],
  },
  {
    id: 'diagram-studio',
    name: 'Concept & Photo Studio',
    description: 'Generates AI photos and clean geometric concept diagrams directly in chat.',
    category: 'Media',
    provider: 'MyGPT Creative',
    version: '2.0',
    capabilities: ['AI photo generation', 'Vector diagrams', 'Gallery publishing'],
  },
  {
    id: 'video-studio',
    name: 'AI Video Studio',
    description: 'Generates short cinematic videos from text prompts right inside chat.',
    category: 'Media',
    provider: 'MyGPT Creative',
    version: '1.0',
    capabilities: ['Text-to-video', 'Inline playback', 'Media gallery'],
  },
  {
    id: 'master-studio',
    name: 'All-Features Studio',
    description: 'Deeply analyzes photos, videos, audio, PDFs, spreadsheets, and text with editing steps, Short/Medium/Long rewrites, translation, and creative alternatives.',
    category: 'Media',
    provider: 'MyGPT Studio',
    version: '1.0',
    capabilities: ['Photo & video analysis', 'App editing guides', 'Rewrite S/M/L & translate'],
  },
  {
    id: 'citation-guard',
    name: 'Citation Formatter',
    description: 'Formats outbound briefs with inline source references and summary checklists.',
    category: 'Productivity',
    provider: 'MyGPT Labs',
    version: '1.2',
    capabilities: ['Markdown tables', 'Source verification', 'Clean exports'],
  },
];

function ensureDirectories(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(MEDIA_ROOT, { recursive: true });
}

function createEmptyDb(): DatabaseSchema {
  return {
    users: [],
    tokens: [],
    personalizations: [],
    settings: [],
    projects: [],
    chats: [],
    library_files: [],
    user_plugins: [],
    payment_orders: [],
    feedback: [],
  };
}

let dbCache: DatabaseSchema | null = null;

export function getDb(): DatabaseSchema {
  if (dbCache) {
    return dbCache;
  }
  ensureDirectories();
  if (fs.existsSync(DB_PATH)) {
    try {
      const raw = fs.readFileSync(DB_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
      dbCache = {
        ...createEmptyDb(),
        ...parsed,
      };
      return dbCache;
    } catch {
      dbCache = createEmptyDb();
      return dbCache;
    }
  }
  dbCache = createEmptyDb();
  persistDb(dbCache);
  return dbCache;
}

export function persistDb(db: DatabaseSchema): void {
  ensureDirectories();
  const tmpPath = `${DB_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmpPath, DB_PATH);
}

export function sanitizeUser(user: UserRecord): UserProfile {
  const { password_hash: _passwordHash, ...profile } = user;
  return profile;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function makeInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return 'MG';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

export function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

export function ensureUserDefaults(db: DatabaseSchema, userId: string): void {
  const now = new Date().toISOString();
  if (!db.personalizations.some((p) => p.user_id === userId)) {
    const personalization: PersonalizationRecord = {
      user_id: userId,
      custom_instructions: 'Prefer clear, concise structure with actionable next steps and clean code examples.',
      memory_enabled: true,
      tone: 'balanced',
      updated_at: now,
    };
    db.personalizations.push(personalization);
  }
  if (!db.settings.some((s) => s.user_id === userId)) {
    const settings: SettingsRecord = {
      user_id: userId,
      theme: 'dark',
      language: 'English (US)',
      voice: 'Sol',
      updated_at: now,
    };
    db.settings.push(settings);
  }
}

export function seedWorkspaceForNewUser(db: DatabaseSchema, userId: string): void {
  ensureUserDefaults(db, userId);
  const now = Date.now();
  const iso = (offsetMs: number) => new Date(now + offsetMs).toISOString();

  const projectApiId = makeId('proj');
  const projectLaunchId = makeId('proj');

  db.projects.push(
    {
      id: projectApiId,
      user_id: userId,
      name: 'Backend API Architecture',
      description: 'REST endpoints, auth token rotation, and multi-provider LLM routing.',
      instructions: 'Focus on clean Express/TypeScript patterns, strict input validation, and clear error responses.',
      created_at: iso(-86_400_000 * 3),
      updated_at: iso(-3_600_000 * 6),
    },
    {
      id: projectLaunchId,
      user_id: userId,
      name: 'Product Design System',
      description: 'Minimal workspace layouts, typography hierarchy, and component specs.',
      instructions: 'Keep UI copy crisp, avoid unnecessary visual clutter, and prioritize accessibility.',
      created_at: iso(-86_400_000 * 5),
      updated_at: iso(-3_600_000 * 14),
    }
  );

  const chat1Id = makeId('chat');
  const chat2Id = makeId('chat');

  db.chats.push(
    {
      id: chat1Id,
      user_id: userId,
      project_id: projectApiId,
      title: 'Free LLM fallback chain design',
      pinned: true,
      mode: 'thinking',
      created_at: iso(-86_400_000 * 2),
      updated_at: iso(-3_600_000 * 2),
      messages: [
        {
          id: makeId('msg'),
          chat_id: chat1Id,
          role: 'user',
          content: 'Outline the provider fallback order for our MyGPT backend using free-tier APIs.',
          mode: 'thinking',
          created_at: iso(-86_400_000 * 2),
        },
        {
          id: makeId('msg'),
          chat_id: chat1Id,
          role: 'assistant',
          mode: 'thinking',
          provider: 'workspace-seed',
          model: 'gemini-helium',
          content:
            'Here is the active server-side routing chain configured in your backend:\n\n1. **Google Gemini (`gemini-helium`)** — Primary route when `GEMINI_API_KEY` is configured, supporting fast chat, `thinking_level`, and live `google_search` grounding.\n2. **OpenAI (`gpt-4o-mini`)** — Activates automatically when `OPENAI_API_KEY` is provided.\n3. **Groq (`llama-3.3-70b-versatile`)** — Free-tier OpenAI-compatible inference when `GROQ_API_KEY` is set.\n4. **OpenRouter (`meta-llama/llama-3.3-70b-instruct:free`)** — Free-tier model catalog route.\n5. **Anonymous OpenAI-compatible endpoint (`https://flm.stonech.at/v1`)** — Zero-signup fallback (`FREE_LLM_BASE_URL` / `FREE_LLM_API_KEY`).\n\nAll provider keys stay strictly on the server via environment variables.',
          created_at: iso(-86_400_000 * 2 + 4000),
        },
      ],
    },
    {
      id: chat2Id,
      user_id: userId,
      project_id: projectLaunchId,
      title: 'Workspace architecture brief',
      pinned: false,
      mode: 'standard',
      created_at: iso(-86_400_000 * 1),
      updated_at: iso(-3_600_000 * 5),
      messages: [
        {
          id: makeId('msg'),
          chat_id: chat2Id,
          role: 'user',
          content: 'Summarize the core visual assets stored in the gallery.',
          mode: 'standard',
          created_at: iso(-86_400_000 * 1),
        },
        {
          id: makeId('msg'),
          chat_id: chat2Id,
          role: 'assistant',
          mode: 'standard',
          provider: 'workspace-seed',
          model: 'gemini-helium',
          content:
            'Your workspace includes two curated architectural and studio references inside the **Images Gallery** and **File Library**:\n\n- **Alpine Concrete Pavilion** — Blue-hour architectural study exploring muted slate tones and glass transparency.\n- **Ceramic Studio Still Life** — Minimal daylight desk study with matte off-white and charcoal geometric forms.\n\nYou can upload additional images in the **Library** tab or generate fresh vector concept illustrations directly in chat using the **Create Image** mode.',
          created_at: iso(-86_400_000 * 1 + 3000),
        },
      ],
    }
  );

  db.library_files.push(
    {
      id: makeId('file'),
      user_id: userId,
      name: 'alpine-concrete-pavilion.jpg',
      category: 'image',
      mime_type: 'image/jpeg',
      size_bytes: 284120,
      url: '/src/assets/images/gallery_alpine_arch_1797834233586.jpg',
      notes: 'Architectural reference study for calm workspace lighting.',
      created_at: iso(-86_400_000 * 4),
    },
    {
      id: makeId('file'),
      user_id: userId,
      name: 'ceramic-studio-desk.jpg',
      category: 'image',
      mime_type: 'image/jpeg',
      size_bytes: 241880,
      url: '/src/assets/images/gallery_ceramic_studio_1797834233985.jpg',
      notes: 'Material and neutral surface study.',
      created_at: iso(-86_400_000 * 3),
    },
    (() => {
      ensureDirectories();
      const docStorageName = `${Date.now()}_${crypto.randomBytes(6).toString('hex')}.md`;
      const starterDoc = [
        '# MyGPT Workspace API Contract',
        '',
        'Editable workspace brief stored directly in your file library.',
        '',
        '## Core Endpoints',
        '- `POST /api/chat/stream` — Live SSE streaming chat',
        '- `POST /api/media/image` — Generate photo in chat',
        '- `POST /api/media/video` — Generate video in chat',
        '- `GET / PATCH /api/library/:id` — Read & edit workspace documents',
        '- `POST /api/payments/create-order` & `/api/payments/verify` — Razorpay checkout',
        '',
        '## Notes',
        'Enable the **Library Document Index** plugin to pull this document into chat answers automatically.',
      ].join('\n');
      fs.writeFileSync(path.join(MEDIA_ROOT, docStorageName), starterDoc, 'utf-8');
      return {
        id: makeId('file'),
        user_id: userId,
        name: 'mygpt-api-contract.md',
        category: 'document' as const,
        mime_type: 'text/markdown',
        size_bytes: Buffer.byteLength(starterDoc, 'utf-8'),
        url: `/media/${encodeURIComponent(docStorageName)}`,
        storage_name: docStorageName,
        notes: 'Endpoint specifications for auth, chats, library, plugins, billing, and feedback.',
        editable: true,
        created_at: iso(-86_400_000 * 2),
        updated_at: iso(-86_400_000 * 2),
      };
    })()
  );

  db.user_plugins.push(
    { user_id: userId, plugin_id: 'web-search', installed_at: iso(-86_400_000 * 3) },
    { user_id: userId, plugin_id: 'code-analyst', installed_at: iso(-86_400_000 * 2) }
  );
}

export function issueToken(
  db: DatabaseSchema,
  userId: string,
  deviceLabel = 'Web Browser'
): { token: string; id: string; expires_at: string } {
  const ttlDays = Math.max(1, Number(process.env.MYGPT_TOKEN_TTL_DAYS || 30));
  const rawToken = `mgpt_${crypto.randomBytes(32).toString('base64url')}`;
  const sessionId = makeId('ses');
  const createdAt = new Date();
  const expiresAt = new Date(createdAt.getTime() + ttlDays * 24 * 60 * 60 * 1000);

  // Clean up expired tokens opportunistically
  db.tokens = db.tokens.filter((t) => new Date(t.expires_at).getTime() > Date.now());
  db.tokens.push({
    id: sessionId,
    token_hash: hashToken(rawToken),
    user_id: userId,
    device_label: deviceLabel.slice(0, 80),
    created_at: createdAt.toISOString(),
    expires_at: expiresAt.toISOString(),
  });
  return {
    token: rawToken,
    id: sessionId,
    expires_at: expiresAt.toISOString(),
  };
}
