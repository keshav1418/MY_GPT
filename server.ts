import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import {
  generateChatReply,
  generatePhotoAsset,
  generateVideoAsset,
  getActiveProviderLabel,
  getProviderStatuses,
  streamChatReply,
} from './server/llm.ts';
import {
  ensureUserDefaults,
  getDb,
  hashPassword,
  hashToken,
  issueToken,
  makeId,
  makeInitials,
  MEDIA_ROOT,
  persistDb,
  PLANS_CATALOG,
  PLUGINS_CATALOG,
  sanitizeUser,
  seedWorkspaceForNewUser,
  verifyPassword,
} from './server/store.ts';
import type { ChatMode, LibraryFileRecord, LlmMediaPart, MessageRecord, PlanId, UserRecord } from './server/types.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Per-process ephemeral fallback when Razorpay secret is unset in test mode (no hardcoded secrets)
const RUNTIME_PAYMENT_SECRET = process.env.RAZORPAY_KEY_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
const RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID?.trim() || 'rzp_test_simulated';
const PAYMENT_TEST_MODE = !process.env.RAZORPAY_KEY_SECRET?.trim();

const AVATAR_COLORS = ['#0f172a', '#1e3a8a', '#0f766e', '#334155', '#3730a3', '#155e75'];

interface AuthenticatedRequest extends Request {
  user?: UserRecord;
  rawToken?: string;
  sessionId?: string;
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));

// CORS: allow same-origin, localhost dev ports, and explicitly configured origins (never wildcard with auth)
const defaultLocalOrigins = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:8000',
  'http://127.0.0.1:8000',
  'http://localhost:8001',
  'http://127.0.0.1:8001',
];
const allowedOrigins = new Set(
  [
    ...defaultLocalOrigins,
    ...(process.env.CORS_ALLOWED_ORIGINS || process.env.ALLOWED_ORIGINS || '')
      .split(',')
      .map((s) => s.trim().replace(/\/+$/, ''))
      .filter((s) => s && s !== '*'),
  ]
);
const rawAppUrl = process.env.APP_URL?.trim().replace(/\/+$/, '');
if (rawAppUrl && rawAppUrl !== 'MY_APP_URL') {
  try {
    const parsedApp = new URL(rawAppUrl);
    if (parsedApp.protocol === 'http:' || parsedApp.protocol === 'https:') {
      allowedOrigins.add(`${parsedApp.protocol}//${parsedApp.host}`);
    }
  } catch {
    // Ignore malformed APP_URL
  }
}
const LOCAL_ORIGIN_REGEX = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

const SESSION_COOKIE_NAME = 'mygpt_session';

app.use((req: Request, res: Response, next: NextFunction) => {
  const origin = req.headers.origin;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  if (origin) {
    res.setHeader('Vary', 'Origin');
    const normalized = origin.replace(/\/+$/, '');
    const matchesHost = host ? normalized.endsWith(`://${host}`) : false;
    if (allowedOrigins.has(normalized) || LOCAL_ORIGIN_REGEX.test(normalized) || matchesHost) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,PUT,DELETE,OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Accept,Accept-Encoding,Authorization,Cache-Control,Content-Type,Origin,Pragma,User-Agent,X-CSRFToken,X-Requested-With'
      );
      res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
      res.setHeader('Access-Control-Max-Age', '86400');
    }
  }
  if (req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }
  next();
});

// Safe static media serving with strict path confinement and nosniff header
fs.mkdirSync(MEDIA_ROOT, { recursive: true });
app.use('/media', (req: Request, res: Response) => {
  const requested = path.basename(req.path || '');
  if (!requested) {
    res.status(404).json({ error: 'Not found' });
    return;
  }
  const resolved = path.resolve(MEDIA_ROOT, requested);
  if (!resolved.startsWith(MEDIA_ROOT + path.sep) || !fs.existsSync(resolved)) {
    res.status(404).json({ error: 'File not found' });
    return;
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.sendFile(resolved);
});

const ALLOWED_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.mp4',
  '.webm',
  '.mov',
  '.m4v',
  '.ogg',
  '.mp3',
  '.wav',
  '.m4a',
  '.aac',
  '.flac',
  '.txt',
  '.md',
  '.csv',
  '.json',
  '.pdf',
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.py',
  '.sql',
]);

const EDITABLE_EXTENSIONS = new Set([
  '.txt',
  '.md',
  '.csv',
  '.json',
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.py',
  '.sql',
]);

function isEditableFile(name: string, mime?: string): boolean {
  const ext = path.extname(name || '').toLowerCase();
  if (EDITABLE_EXTENSIONS.has(ext)) return true;
  if (mime && (mime.startsWith('text/') || mime === 'application/json')) return true;
  return false;
}

function summarizeDeviceLabel(req: Request): string {
  const ua = String(req.headers['user-agent'] || '');
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Chrome\//.test(ua)
    ? 'Chrome'
    : /Firefox\//.test(ua)
    ? 'Firefox'
    : /Safari\//.test(ua)
    ? 'Safari'
    : 'Browser';
  const os = /Windows/.test(ua)
    ? 'Windows'
    : /Mac OS X/.test(ua)
    ? 'macOS'
    : /Android/.test(ua)
    ? 'Android'
    : /iPhone|iPad/.test(ua)
    ? 'iOS'
    : /Linux/.test(ua)
    ? 'Linux'
    : 'Web';
  return `${browser} on ${os}`;
}

function saveGeneratedMediaBuffer(buffer: Buffer, mimeType: string, prefix: string): { url: string; storageName: string } {
  fs.mkdirSync(MEDIA_ROOT, { recursive: true });
  const extMap: Record<string, string> = {
    'image/png': '.png',
    'image/jpeg': '.jpg',
    'image/webp': '.webp',
    'video/mp4': '.mp4',
    'video/webm': '.webm',
  };
  const ext = extMap[mimeType.split(';')[0].trim().toLowerCase()] || (prefix === 'vid' ? '.mp4' : '.png');
  const storageName = `${prefix}_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${ext}`;
  fs.writeFileSync(path.join(MEDIA_ROOT, storageName), buffer);
  return {
    url: `/media/${encodeURIComponent(storageName)}`,
    storageName,
  };
}

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      fs.mkdirSync(MEDIA_ROOT, { recursive: true });
      cb(null, MEDIA_ROOT);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      const safeExt = ALLOWED_EXTENSIONS.has(ext) ? ext : '.bin';
      cb(null, `${Date.now()}_${crypto.randomBytes(6).toString('hex')}${safeExt}`);
    },
  }),
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      cb(new Error('Unsupported file extension.'));
      return;
    }
    cb(null, true);
  },
});

function isHttpsRequest(req: Request): boolean {
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return req.secure || proto === 'https';
}

function setSessionCookie(req: Request, res: Response, token: string, expiresAtIso: string): void {
  const secure = isHttpsRequest(req);
  const maxAgeMs = Math.max(0, new Date(expiresAtIso).getTime() - Date.now());
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure,
    sameSite: secure ? 'none' : 'lax',
    partitioned: secure,
    path: '/',
    maxAge: maxAgeMs,
  });
}

function clearSessionCookie(req: Request, res: Response): void {
  const secure = isHttpsRequest(req);
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure,
    sameSite: secure ? 'none' : 'lax',
    partitioned: secure,
    path: '/',
  });
}

function parseCookieValue(req: Request, name: string): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    if (key === name) {
      const value = part.slice(eqIdx + 1).trim();
      return value ? decodeURIComponent(value) : null;
    }
  }
  return null;
}

function extractBearer(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token || null;
}

function resolveUserFromRequest(req: AuthenticatedRequest): UserRecord | null {
  const rawToken = extractBearer(req) || parseCookieValue(req, SESSION_COOKIE_NAME);
  if (!rawToken) return null;
  const db = getDb();
  const hashed = hashToken(rawToken);
  const record = db.tokens.find((t) => t.token_hash === hashed);
  if (!record) return null;
  if (new Date(record.expires_at).getTime() <= Date.now()) {
    db.tokens = db.tokens.filter((t) => t.token_hash !== hashed);
    persistDb(db);
    return null;
  }
  const user = db.users.find((u) => u.id === record.user_id) || null;
  if (user) {
    req.user = user;
    req.rawToken = rawToken;
    req.sessionId = record.id || record.token_hash.slice(0, 12);
  }
  return user;
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const user = resolveUserFromRequest(req);
  if (!user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  next();
}

function pickAvatarColor(email: string): string {
  const hash = crypto.createHash('sha256').update(email).digest();
  return AVATAR_COLORS[hash[0] % AVATAR_COLORS.length];
}

function classifyFileCategory(mime: string, name: string): LibraryFileRecord['category'] {
  if (mime.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(name)) return 'image';
  if (mime.startsWith('audio/') || /\.(mp3|wav|m4a|aac|flac)$/i.test(name)) return 'audio';
  if (mime.startsWith('video/') || /\.(mp4|webm|mov|m4v|ogg)$/i.test(name)) return 'video';
  if (mime.includes('json') || mime.includes('csv') || /\.(csv|json|sql)$/i.test(name)) return 'data';
  if (/\.(ts|tsx|js|jsx|py)$/i.test(name)) return 'code';
  return 'document';
}

function buildBootstrapPayload(userId: string) {
  const db = getDb();
  ensureUserDefaults(db, userId);
  const user = db.users.find((u) => u.id === userId);
  if (!user) return null;

  const personalization = db.personalizations.find((p) => p.user_id === userId)!;
  const settings = db.settings.find((s) => s.user_id === userId)!;
  const projects = db.projects
    .filter((p) => p.user_id === userId)
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  const chats = db.chats
    .filter((c) => c.user_id === userId)
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated_at.localeCompare(a.updated_at));
  const libraryFiles = db.library_files
    .filter((f) => f.user_id === userId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const installedIds = new Set(db.user_plugins.filter((p) => p.user_id === userId).map((p) => p.plugin_id));
  const plugins = PLUGINS_CATALOG.map((plugin) => ({
    ...plugin,
    installed: installedIds.has(plugin.id),
  }));
  const payments = db.payment_orders
    .filter((o) => o.user_id === userId && o.status === 'paid')
    .sort((a, b) => (b.paid_at || b.created_at).localeCompare(a.paid_at || a.created_at));
  const feedback = db.feedback
    .filter((f) => f.user_id === userId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));

  return {
    user: sanitizeUser(user),
    personalization,
    settings,
    projects,
    chats,
    library: libraryFiles,
    plugins,
    plans: PLANS_CATALOG,
    payments,
    feedback,
    providers: getProviderStatuses(),
    active_provider: getActiveProviderLabel(),
  };
}

// ---------- Validation schemas ----------
const signupSchema = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.string().trim().email().max(160),
  password: z.string().min(8).max(128),
});

const loginSchema = z.object({
  email: z.string().trim().email().max(160),
  password: z.string().min(1).max(128),
});

const oauthSchema = z.object({
  provider: z.enum(['google', 'microsoft', 'apple']),
  name: z.string().trim().min(1).max(80).optional(),
  email: z.string().trim().email().max(160).optional(),
});

const chatModeSchema = z.enum(['standard', 'thinking', 'web-search', 'deep-research', 'create-image', 'create-video', 'master-studio']);

const attachmentSchema = z.object({
  id: z.string().max(120),
  name: z.string().trim().min(1).max(160),
  kind: z.string().trim().max(24),
  size: z.string().max(64).optional(),
  icon: z.string().max(64).optional(),
  url: z
    .string()
    .max(400)
    .optional()
    .refine(
      (val) =>
        !val ||
        val.startsWith('/media/') ||
        val.startsWith('/src/assets/') ||
        /^https?:\/\//i.test(val),
      'Invalid attachment URL'
    ),
});

const toolBadgeSchema = z.object({
  id: z.string().max(64),
  title: z.string().max(80).optional(),
  pillLabel: z.string().max(80).optional(),
  icon: z.string().max(64).optional(),
  accent: z.string().max(32).optional(),
});

const projectRefSchema = z.object({
  id: z.string().max(80),
  name: z.string().max(100),
  icon: z.string().max(64).optional(),
});

// ---------- System ----------
app.get('/api/health', (_req: Request, res: Response) => {
  const db = getDb();
  res.json({
    status: 'ok',
    database: 'connected',
    active_provider: getActiveProviderLabel(),
    providers: getProviderStatuses(),
    payment_mode: PAYMENT_TEST_MODE ? 'simulated_test' : 'razorpay_live',
    counts: {
      plans: PLANS_CATALOG.length,
      plugins: PLUGINS_CATALOG.length,
      users: db.users.length,
    },
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/bootstrap', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const payload = buildBootstrapPayload(req.user!.id);
  if (!payload) {
    res.status(404).json({ error: 'Workspace not found.' });
    return;
  }
  res.json(payload);
});

// ---------- Auth ----------
app.post('/api/auth/signup', (req: Request, res: Response) => {
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a valid name, email, and password (min 8 characters).' });
    return;
  }
  const db = getDb();
  const email = parsed.data.email.toLowerCase();
  if (db.users.some((u) => u.email === email)) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const user: UserRecord = {
    id: makeId('usr'),
    email,
    name: parsed.data.name,
    initials: makeInitials(parsed.data.name),
    avatar_color: pickAvatarColor(email),
    plan_id: 'normal',
    auth_provider: 'email',
    password_hash: hashPassword(parsed.data.password),
    created_at: new Date().toISOString(),
  };
  db.users.push(user);
  seedWorkspaceForNewUser(db, user.id);
  const { token, expires_at } = issueToken(db, user.id, summarizeDeviceLabel(req));
  persistDb(db);
  setSessionCookie(req, res, token, expires_at);

  res.status(201).json({
    token,
    expires_at,
    user: sanitizeUser(user),
    bootstrap: buildBootstrapPayload(user.id),
  });
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid email and password.' });
    return;
  }
  const db = getDb();
  const email = parsed.data.email.toLowerCase();
  const user = db.users.find((u) => u.email === email);
  if (!user || !verifyPassword(parsed.data.password, user.password_hash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }
  const { token, expires_at } = issueToken(db, user.id, summarizeDeviceLabel(req));
  persistDb(db);
  setSessionCookie(req, res, token, expires_at);
  res.json({
    token,
    expires_at,
    user: sanitizeUser(user),
    bootstrap: buildBootstrapPayload(user.id),
  });
});

app.post('/api/auth/oauth', (req: Request, res: Response) => {
  const parsed = oauthSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid sign-in provider.' });
    return;
  }
  const db = getDb();
  const provider = parsed.data.provider;
  const email = (parsed.data.email || `guest.${provider}@mygpt.local`).toLowerCase();
  const defaultName =
    parsed.data.name ||
    (provider === 'google' ? 'Ananya Rao' : provider === 'microsoft' ? 'Workspace Member' : 'Studio User');

  let user = db.users.find((u) => u.email === email);
  if (!user) {
    user = {
      id: makeId('usr'),
      email,
      name: defaultName,
      initials: makeInitials(defaultName),
      avatar_color: pickAvatarColor(email),
      avatar_url: '/src/assets/images/avatar_workspace_user_1797834232244.jpg',
      plan_id: 'normal',
      auth_provider: provider,
      password_hash: hashPassword(crypto.randomBytes(24).toString('hex')),
      created_at: new Date().toISOString(),
    };
    db.users.push(user);
    seedWorkspaceForNewUser(db, user.id);
  }
  const { token, expires_at } = issueToken(db, user.id, summarizeDeviceLabel(req));
  persistDb(db);
  setSessionCookie(req, res, token, expires_at);
  res.json({
    token,
    expires_at,
    user: sanitizeUser(user),
    bootstrap: buildBootstrapPayload(user.id),
  });
});

app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  if (req.rawToken) {
    const hashed = hashToken(req.rawToken);
    db.tokens = db.tokens.filter((t) => t.token_hash !== hashed);
    persistDb(db);
  }
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  res.json({ user: sanitizeUser(req.user!) });
});

app.get('/api/auth/sessions', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const currentHash = req.rawToken ? hashToken(req.rawToken) : '';
  const sessions = db.tokens
    .filter((t) => t.user_id === req.user!.id && new Date(t.expires_at).getTime() > Date.now())
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((t) => ({
      id: t.id || t.token_hash.slice(0, 12),
      device_label: t.device_label || 'Web Browser',
      created_at: t.created_at,
      expires_at: t.expires_at,
      is_current: t.token_hash === currentHash,
    }));
  res.json(sessions);
});

app.delete('/api/auth/sessions/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const targetId = req.params.id;
  const idx = db.tokens.findIndex(
    (t) => t.user_id === req.user!.id && (t.id === targetId || t.token_hash.slice(0, 12) === targetId)
  );
  if (idx === -1) {
    res.status(404).json({ error: 'Session not found.' });
    return;
  }
  const currentHash = req.rawToken ? hashToken(req.rawToken) : '';
  const revokedCurrent = db.tokens[idx].token_hash === currentHash;
  db.tokens.splice(idx, 1);
  persistDb(db);
  if (revokedCurrent) clearSessionCookie(req, res);
  res.json({ ok: true, revoked_current: revokedCurrent });
});

app.post('/api/auth/logout-all', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const currentHash = req.rawToken ? hashToken(req.rawToken) : '';
  const before = db.tokens.length;
  db.tokens = db.tokens.filter((t) => t.user_id !== req.user!.id || t.token_hash === currentHash);
  persistDb(db);
  res.json({ ok: true, revoked_count: before - db.tokens.length });
});

app.post('/api/auth/change-password', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const schema = z.object({
    current_password: z.string().min(1).max(128),
    new_password: z.string().min(8).max(128),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'New password must be at least 8 characters.' });
    return;
  }
  const db = getDb();
  const user = db.users.find((u) => u.id === req.user!.id)!;
  if (user.auth_provider !== 'email') {
    res.status(400).json({ error: `Password change is unavailable for ${user.auth_provider} sign-in accounts.` });
    return;
  }
  if (!verifyPassword(parsed.data.current_password, user.password_hash)) {
    res.status(401).json({ error: 'Current password is incorrect.' });
    return;
  }
  user.password_hash = hashPassword(parsed.data.new_password);
  // Keep current session active, revoke all other devices
  const currentHash = req.rawToken ? hashToken(req.rawToken) : '';
  db.tokens = db.tokens.filter((t) => t.user_id !== user.id || t.token_hash === currentHash);
  persistDb(db);
  res.json({ ok: true });
});

// ---------- Account ----------
app.get('/api/profile', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  res.json(sanitizeUser(req.user!));
});

app.patch('/api/profile', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const schema = z.object({
    name: z.string().trim().min(1).max(80).optional(),
    initials: z.string().trim().min(1).max(3).optional(),
    avatar_color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile update payload.' });
    return;
  }
  const db = getDb();
  const user = db.users.find((u) => u.id === req.user!.id)!;
  if (parsed.data.name) user.name = parsed.data.name;
  if (parsed.data.initials) user.initials = parsed.data.initials.toUpperCase();
  else if (parsed.data.name) user.initials = makeInitials(parsed.data.name);
  if (parsed.data.avatar_color) user.avatar_color = parsed.data.avatar_color;
  persistDb(db);
  res.json(sanitizeUser(user));
});

app.get('/api/personalization', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  ensureUserDefaults(db, req.user!.id);
  const record = db.personalizations.find((p) => p.user_id === req.user!.id)!;
  res.json(record);
});

app.patch('/api/personalization', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const schema = z.object({
    custom_instructions: z.string().max(4000).optional(),
    memory_enabled: z.boolean().optional(),
    tone: z.enum(['balanced', 'concise', 'detailed', 'analytical']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid personalization payload.' });
    return;
  }
  const db = getDb();
  ensureUserDefaults(db, req.user!.id);
  const record = db.personalizations.find((p) => p.user_id === req.user!.id)!;
  if (typeof parsed.data.custom_instructions === 'string') {
    record.custom_instructions = parsed.data.custom_instructions;
  }
  if (typeof parsed.data.memory_enabled === 'boolean') {
    record.memory_enabled = parsed.data.memory_enabled;
  }
  if (parsed.data.tone) {
    record.tone = parsed.data.tone;
  }
  record.updated_at = new Date().toISOString();
  persistDb(db);
  res.json(record);
});

app.get('/api/settings', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  ensureUserDefaults(db, req.user!.id);
  const record = db.settings.find((s) => s.user_id === req.user!.id)!;
  res.json(record);
});

app.patch('/api/settings', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const schema = z.object({
    theme: z.enum(['light', 'dark', 'system']).optional(),
    language: z.string().trim().min(2).max(40).optional(),
    voice: z.string().trim().min(2).max(40).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid settings payload.' });
    return;
  }
  const db = getDb();
  ensureUserDefaults(db, req.user!.id);
  const record = db.settings.find((s) => s.user_id === req.user!.id)!;
  if (parsed.data.theme) record.theme = parsed.data.theme;
  if (parsed.data.language) record.language = parsed.data.language;
  if (parsed.data.voice) record.voice = parsed.data.voice;
  record.updated_at = new Date().toISOString();
  persistDb(db);
  res.json(record);
});

// ---------- Projects ----------
app.get('/api/projects', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const list = db.projects
    .filter((p) => p.user_id === req.user!.id)
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  res.json(list);
});

app.post('/api/projects', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const schema = z.object({
    name: z.string().trim().min(1).max(80),
    description: z.string().trim().max(240).optional(),
    instructions: z.string().trim().max(2000).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Project name is required.' });
    return;
  }
  const db = getDb();
  const now = new Date().toISOString();
  const project = {
    id: makeId('proj'),
    user_id: req.user!.id,
    name: parsed.data.name,
    description: parsed.data.description || '',
    instructions: parsed.data.instructions || '',
    created_at: now,
    updated_at: now,
  };
  db.projects.push(project);
  persistDb(db);
  res.status(201).json(project);
});

app.get('/api/projects/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const project = db.projects.find((p) => p.id === req.params.id && p.user_id === req.user!.id);
  if (!project) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  res.json(project);
});

app.patch('/api/projects/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const schema = z.object({
    name: z.string().trim().min(1).max(80).optional(),
    description: z.string().trim().max(240).optional(),
    instructions: z.string().trim().max(2000).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid project payload.' });
    return;
  }
  const db = getDb();
  const project = db.projects.find((p) => p.id === req.params.id && p.user_id === req.user!.id);
  if (!project) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  if (parsed.data.name !== undefined) project.name = parsed.data.name;
  if (parsed.data.description !== undefined) project.description = parsed.data.description;
  if (parsed.data.instructions !== undefined) project.instructions = parsed.data.instructions;
  project.updated_at = new Date().toISOString();
  persistDb(db);
  res.json(project);
});

app.delete('/api/projects/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const idx = db.projects.findIndex((p) => p.id === req.params.id && p.user_id === req.user!.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  const [removed] = db.projects.splice(idx, 1);
  // Detach chats rather than silently deleting conversation history
  for (const chat of db.chats) {
    if (chat.user_id === req.user!.id && chat.project_id === removed.id) {
      chat.project_id = null;
    }
  }
  persistDb(db);
  res.json({ ok: true });
});

// ---------- Chats ----------
function buildPluginContext(db: ReturnType<typeof getDb>, userId: string, activeToolIds: string[]): string {
  if (!activeToolIds.includes('doc-reader')) return '';
  const docs = db.library_files
    .filter((f) => f.user_id === userId && f.editable !== false && isEditableFile(f.name, f.mime_type))
    .slice(0, 5);
  if (docs.length === 0) return '';
  const snippets: string[] = [];
  for (const doc of docs) {
    if (!doc.storage_name) continue;
    const resolved = path.resolve(MEDIA_ROOT, path.basename(doc.storage_name));
    if (!resolved.startsWith(MEDIA_ROOT + path.sep) || !fs.existsSync(resolved)) continue;
    try {
      const content = fs.readFileSync(resolved, 'utf-8').slice(0, 1200);
      snippets.push(`### Document: ${doc.name}\n${content}`);
    } catch {
      // Skip unreadable file
    }
  }
  return snippets.join('\n\n');
}

const MAX_INLINE_BINARY_BYTES = 15 * 1024 * 1024;
const MAX_INLINE_TEXT_BYTES = 24 * 1024;

const MEDIA_MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.m4v': 'video/mp4',
  '.mp3': 'audio/mp3',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.ogg': 'audio/ogg',
  '.pdf': 'application/pdf',
};

function loadAttachmentMediaParts(
  db: ReturnType<typeof getDb>,
  userId: string,
  attachments?: Array<{ id?: string; name: string; kind: string; url?: string }>
): LlmMediaPart[] {
  if (!attachments || attachments.length === 0) return [];
  const parts: LlmMediaPart[] = [];

  for (const att of attachments.slice(0, 6)) {
    const rawUrl = att.url || '';
    if (!rawUrl.startsWith('/media/')) continue;

    let decodedName = '';
    try {
      decodedName = decodeURIComponent(rawUrl.slice('/media/'.length));
    } catch {
      decodedName = rawUrl.slice('/media/'.length);
    }
    const safeBase = path.basename(decodedName);
    if (!safeBase) continue;

    // Multi-user ownership check if tracked in library_files
    const libRecord = db.library_files.find(
      (f) => f.storage_name === safeBase || f.url === rawUrl
    );
    if (libRecord && libRecord.user_id !== userId) continue;

    const resolved = path.resolve(MEDIA_ROOT, safeBase);
    if (!resolved.startsWith(MEDIA_ROOT + path.sep) || !fs.existsSync(resolved)) continue;

    let stat: fs.Stats;
    try {
      stat = fs.statSync(resolved);
    } catch {
      continue;
    }

    const ext = path.extname(att.name || safeBase).toLowerCase();
    const recordMime = (libRecord?.mime_type || '').split(';')[0].trim().toLowerCase();

    if (EDITABLE_EXTENSIONS.has(ext) || recordMime.startsWith('text/') || recordMime === 'application/json') {
      try {
        const rawText = fs.readFileSync(resolved, 'utf-8');
        const truncated = rawText.length > MAX_INLINE_TEXT_BYTES;
        const snippet = truncated ? `${rawText.slice(0, MAX_INLINE_TEXT_BYTES)}\n[...truncated]` : rawText;
        parts.push({
          type: 'text',
          name: att.name,
          mime_type: recordMime || 'text/plain',
          text: `--- Attached File: ${att.name} ---\n${snippet}\n--- End File ---`,
        });
      } catch {
        // Ignore unreadable text file
      }
      continue;
    }

    const mime =
      MEDIA_MIME_BY_EXT[ext] ||
      (recordMime && /^(image|video|audio|application\/pdf)/.test(recordMime) ? recordMime : '');
    if (!mime) continue;

    if (stat.size > MAX_INLINE_BINARY_BYTES) {
      parts.push({
        type: 'text',
        name: att.name,
        mime_type: mime,
        text: `[Attached file "${att.name}" (${mime}) is ${Math.round(stat.size / (1024 * 1024))} MB, which exceeds the 15 MB inline analysis limit. Ask the user for a shorter clip, lower resolution copy, or specific excerpt.]`,
      });
      continue;
    }

    let kind: LlmMediaPart['type'] | null = null;
    if (mime.startsWith('image/')) kind = 'image';
    else if (mime.startsWith('audio/') || att.kind === 'audio') kind = 'audio';
    else if (mime.startsWith('video/')) kind = 'video';
    else if (mime === 'application/pdf') kind = 'document';
    if (!kind) continue;

    try {
      const base64 = fs.readFileSync(resolved).toString('base64');
      parts.push({
        type: kind,
        mime_type: mime,
        data: base64,
        name: att.name,
      });
    } catch {
      // Ignore unreadable binary file
    }
  }

  return parts;
}

async function runAssistantTurn(params: {
  userId: string;
  chatId: string;
  projectId: string | null;
  history: MessageRecord[];
  prompt: string;
  mode: ChatMode;
  activeTools?: string[];
  userTimezone?: string;
  mediaParts?: LlmMediaPart[];
}): Promise<MessageRecord> {
  const db = getDb();
  ensureUserDefaults(db, params.userId);
  const personalization = db.personalizations.find((p) => p.user_id === params.userId);
  const project = params.projectId
    ? db.projects.find((p) => p.id === params.projectId && p.user_id === params.userId)
    : undefined;
  const installedPlugins = db.user_plugins
    .filter((p) => p.user_id === params.userId)
    .map((p) => p.plugin_id);
  const activeToolIds = Array.from(new Set(params.activeTools || []));
  const pluginContext = buildPluginContext(db, params.userId, activeToolIds);

  // Real generated photo flow for create-image mode (falls back gracefully to concept SVG)
  if (params.mode === 'create-image') {
    try {
      const photo = await generatePhotoAsset(params.prompt);
      const saved = saveGeneratedMediaBuffer(photo.buffer, photo.mimeType, 'img');
      db.library_files.unshift({
        id: makeId('file'),
        user_id: params.userId,
        name: `generated-${Date.now()}.png`,
        category: 'image',
        mime_type: photo.mimeType,
        size_bytes: photo.buffer.length,
        url: saved.url,
        storage_name: saved.storageName,
        notes: params.prompt.slice(0, 200),
        editable: false,
        created_at: new Date().toISOString(),
      });
      persistDb(db);
      return {
        id: makeId('msg'),
        chat_id: params.chatId,
        role: 'assistant',
        content: `Generated photo for: **${params.prompt}**`,
        mode: params.mode,
        provider: 'gemini',
        model: photo.model,
        image_url: saved.url,
        generated_image: {
          url: saved.url,
          prompt: params.prompt,
          mime_type: photo.mimeType,
          provider: 'gemini',
          model: photo.model,
        },
        created_at: new Date().toISOString(),
      };
    } catch (photoErr) {
      // Fall back to geometric concept SVG illustration so chat always shows a visual result
      const fallback = await generateChatReply({
        mode: 'create-image',
        history: params.history,
        prompt: params.prompt,
        customInstructions: personalization?.memory_enabled ? personalization.custom_instructions : undefined,
        projectInstructions: project?.instructions,
        tone: personalization?.tone,
        installedPlugins,
        activeTools: activeToolIds,
        pluginContext,
        userTimezone: params.userTimezone,
      });
      const reason = photoErr instanceof Error ? photoErr.message : '';
      const note = /429|quota|403|paid|billing|not found/i.test(reason)
        ? '\n\n> *Note: Photorealistic image generation requires a billing-enabled Gemini API key in **Settings > Secrets**, so a vector concept illustration was created instead.*'
        : '';
      return {
        id: makeId('msg'),
        chat_id: params.chatId,
        role: 'assistant',
        content: `${fallback.content}${note}`,
        mode: params.mode,
        provider: fallback.provider,
        model: fallback.model,
        sources: fallback.sources,
        concept_graphic: fallback.concept_graphic,
        created_at: new Date().toISOString(),
      };
    }
  }

  // Real generated video flow for create-video mode
  if (params.mode === 'create-video') {
    const aspectRatio = /\b(vertical|portrait|reel|short|tiktok|9:16)\b/i.test(params.prompt) ? '9:16' : '16:9';
    const video = await generateVideoAsset(params.prompt, aspectRatio);
    const saved = saveGeneratedMediaBuffer(video.buffer, video.mimeType, 'vid');
    db.library_files.unshift({
      id: makeId('file'),
      user_id: params.userId,
      name: `generated-${Date.now()}.mp4`,
      category: 'video',
      mime_type: video.mimeType,
      size_bytes: video.buffer.length,
      url: saved.url,
      storage_name: saved.storageName,
      notes: params.prompt.slice(0, 200),
      editable: false,
      created_at: new Date().toISOString(),
    });
    persistDb(db);
    return {
      id: makeId('msg'),
      chat_id: params.chatId,
      role: 'assistant',
      content: `Generated video (${aspectRatio}, 720p) for: **${params.prompt}**`,
      mode: params.mode,
      provider: 'gemini',
      model: video.model,
      video_url: saved.url,
      generated_video: {
        url: saved.url,
        prompt: params.prompt,
        mime_type: video.mimeType,
        provider: 'gemini',
        model: video.model,
      },
      created_at: new Date().toISOString(),
    };
  }

  const result = await generateChatReply({
    mode: params.mode,
    history: params.history,
    prompt: params.prompt,
    customInstructions: personalization?.memory_enabled ? personalization.custom_instructions : undefined,
    projectInstructions: project?.instructions,
    tone: personalization?.tone,
    installedPlugins,
    activeTools: activeToolIds,
    pluginContext,
    userTimezone: params.userTimezone,
    mediaParts: params.mediaParts,
  });

  return {
    id: makeId('msg'),
    chat_id: params.chatId,
    role: 'assistant',
    content: result.content,
    mode: params.mode,
    provider: result.provider,
    model: result.model,
    sources: result.sources,
    concept_graphic: result.concept_graphic,
    created_at: new Date().toISOString(),
  };
}

function buildPromptWithAttachments(
  baseText: string,
  attachments?: Array<{ name: string; kind: string; size?: string }>
): string {
  if (!attachments || attachments.length === 0) return baseText;
  const summary = attachments.map((a) => `${a.name} (${a.size || a.kind})`).join(', ');
  return `${baseText}\n\n[Attached context: ${summary}]`;
}

app.post('/api/chat', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const schema = z.object({
    message: z.string().trim().min(1).max(8000),
    mode: chatModeSchema.optional(),
    project_id: z.string().nullable().optional(),
    timezone: z.string().max(64).optional(),
    attachments: z.array(attachmentSchema).max(10).optional(),
    tools: z.array(toolBadgeSchema).max(10).optional(),
    project: projectRefSchema.nullable().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Message content is required.' });
    return;
  }

  const db = getDb();
  const mode: ChatMode = parsed.data.mode || 'standard';
  const projectId =
    parsed.data.project_id &&
    db.projects.some((p) => p.id === parsed.data.project_id && p.user_id === req.user!.id)
      ? parsed.data.project_id
      : null;

  const chatId = makeId('chat');
  const now = new Date().toISOString();
  const userMessage: MessageRecord = {
    id: makeId('msg'),
    chat_id: chatId,
    role: 'user',
    content: parsed.data.message,
    mode,
    attachments: parsed.data.attachments,
    tools: parsed.data.tools,
    project: parsed.data.project ?? null,
    created_at: now,
  };

  let assistantMessage: MessageRecord;
  try {
    const mediaParts = loadAttachmentMediaParts(db, req.user!.id, parsed.data.attachments);
    assistantMessage = await runAssistantTurn({
      userId: req.user!.id,
      chatId,
      projectId,
      history: [],
      prompt: buildPromptWithAttachments(parsed.data.message, parsed.data.attachments),
      mode,
      activeTools: (parsed.data.tools || []).map((t) => t.id),
      userTimezone: parsed.data.timezone,
      mediaParts,
    });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to generate reply right now.',
    });
    return;
  }

  const chat = {
    id: chatId,
    user_id: req.user!.id,
    project_id: projectId,
    title: parsed.data.message.slice(0, 56),
    pinned: false,
    mode,
    messages: [userMessage, assistantMessage],
    created_at: now,
    updated_at: assistantMessage.created_at,
  };

  db.chats.unshift(chat);
  persistDb(db);
  res.status(201).json(chat);
});

function writeSse(res: Response, event: string, payload: unknown): void {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

function initSseHeaders(res: Response): void {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
}

const guestRateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkGuestRateLimit(req: Request): boolean {
  const rawIp = String(req.headers['x-forwarded-for'] || req.ip || 'unknown').split(',')[0].trim();
  const now = Date.now();
  const windowMs = 60_000;
  const maxRequests = 25;
  const entry = guestRateBuckets.get(rawIp);
  if (!entry || now >= entry.resetAt) {
    guestRateBuckets.set(rawIp, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxRequests) return false;
  entry.count += 1;
  return true;
}

app.post('/api/chat/guest/stream', async (req: Request, res: Response) => {
  if (!checkGuestRateLimit(req)) {
    res.status(429).json({ error: 'Too many guest messages. Please sign in or wait a moment.' });
    return;
  }
  const schema = z.object({
    message: z.string().trim().min(1).max(8000),
    mode: chatModeSchema.optional(),
    timezone: z.string().max(64).optional(),
    history: z
      .array(
        z.object({
          role: z.enum(['user', 'assistant']),
          content: z.string().max(4000),
        })
      )
      .max(10)
      .optional(),
    tools: z.array(toolBadgeSchema).max(10).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Message content is required.' });
    return;
  }

  initSseHeaders(res);
  let closed = false;
  res.on('close', () => {
    if (!res.writableEnded) closed = true;
  });

  const mode: ChatMode = parsed.data.mode || 'standard';
  const now = new Date().toISOString();
  const chatId = `guest_${Date.now()}`;
  const userMessage: MessageRecord = {
    id: makeId('msg'),
    chat_id: chatId,
    role: 'user',
    content: parsed.data.message,
    mode,
    tools: parsed.data.tools,
    created_at: now,
  };
  const historyRecords: MessageRecord[] = (parsed.data.history || []).map((h, idx) => ({
    id: `hist_${idx}`,
    chat_id: chatId,
    role: h.role,
    content: h.content,
    mode,
    created_at: now,
  }));

  if (!closed) {
    writeSse(res, 'start', { chat_id: chatId, user_message: userMessage });
  }

  try {
    const activeToolIds = (parsed.data.tools || []).map((t) => t.id);
    const result = await streamChatReply(
      {
        mode,
        history: historyRecords,
        prompt: parsed.data.message,
        activeTools: activeToolIds,
        userTimezone: parsed.data.timezone,
      },
      (chunk) => {
        if (!closed) writeSse(res, 'delta', { text: chunk });
      }
    );
    const assistantMessage: MessageRecord = {
      id: makeId('msg'),
      chat_id: chatId,
      role: 'assistant',
      content: result.content,
      mode,
      provider: result.provider,
      model: result.model,
      sources: result.sources,
      concept_graphic: result.concept_graphic,
      created_at: new Date().toISOString(),
    };
    const guestChat = {
      id: chatId,
      project_id: null,
      title: parsed.data.message.slice(0, 56),
      pinned: false,
      mode,
      messages: [...historyRecords, userMessage, assistantMessage],
      created_at: now,
      updated_at: assistantMessage.created_at,
    };
    if (!closed) {
      writeSse(res, 'done', { chat: guestChat, user_message: userMessage, assistant_message: assistantMessage });
      res.end();
    }
  } catch (err) {
    if (!closed) {
      writeSse(res, 'error', { error: err instanceof Error ? err.message : 'Unable to generate reply right now.' });
      res.end();
    }
  }
});

app.post('/api/chat/stream', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const schema = z.object({
    message: z.string().trim().min(1).max(8000),
    mode: chatModeSchema.optional(),
    project_id: z.string().nullable().optional(),
    timezone: z.string().max(64).optional(),
    attachments: z.array(attachmentSchema).max(10).optional(),
    tools: z.array(toolBadgeSchema).max(10).optional(),
    project: projectRefSchema.nullable().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Message content is required.' });
    return;
  }

  initSseHeaders(res);
  let closed = false;
  res.on('close', () => {
    if (!res.writableEnded) closed = true;
  });

  const db = getDb();
  ensureUserDefaults(db, req.user!.id);
  const mode: ChatMode = parsed.data.mode || 'standard';
  const projectId =
    parsed.data.project_id &&
    db.projects.some((p) => p.id === parsed.data.project_id && p.user_id === req.user!.id)
      ? parsed.data.project_id
      : null;

  const chatId = makeId('chat');
  const now = new Date().toISOString();
  const userMessage: MessageRecord = {
    id: makeId('msg'),
    chat_id: chatId,
    role: 'user',
    content: parsed.data.message,
    mode,
    attachments: parsed.data.attachments,
    tools: parsed.data.tools,
    project: parsed.data.project ?? null,
    created_at: now,
  };

  if (!closed) {
    writeSse(res, 'start', { chat_id: chatId, user_message: userMessage });
  }

  const personalization = db.personalizations.find((p) => p.user_id === req.user!.id);
  const project = projectId ? db.projects.find((p) => p.id === projectId && p.user_id === req.user!.id) : undefined;
  const installedPlugins = db.user_plugins.filter((p) => p.user_id === req.user!.id).map((p) => p.plugin_id);
  const activeToolIds = (parsed.data.tools || []).map((t) => t.id);
  const pluginContext = buildPluginContext(db, req.user!.id, activeToolIds);
  const mediaParts = loadAttachmentMediaParts(db, req.user!.id, parsed.data.attachments);

  try {
    const result = await streamChatReply(
      {
        mode,
        history: [],
        prompt: buildPromptWithAttachments(parsed.data.message, parsed.data.attachments),
        customInstructions: personalization?.memory_enabled ? personalization.custom_instructions : undefined,
        projectInstructions: project?.instructions,
        tone: personalization?.tone,
        installedPlugins,
        activeTools: activeToolIds,
        pluginContext,
        userTimezone: parsed.data.timezone,
        mediaParts,
      },
      (chunk) => {
        if (!closed) writeSse(res, 'delta', { text: chunk });
      }
    );

    const assistantMessage: MessageRecord = {
      id: makeId('msg'),
      chat_id: chatId,
      role: 'assistant',
      content: result.content,
      mode,
      provider: result.provider,
      model: result.model,
      sources: result.sources,
      concept_graphic: result.concept_graphic,
      created_at: new Date().toISOString(),
    };

    const chat = {
      id: chatId,
      user_id: req.user!.id,
      project_id: projectId,
      title: parsed.data.message.slice(0, 56),
      pinned: false,
      mode,
      messages: [userMessage, assistantMessage],
      created_at: now,
      updated_at: assistantMessage.created_at,
    };

    db.chats.unshift(chat);
    persistDb(db);

    if (!closed) {
      writeSse(res, 'done', { chat, user_message: userMessage, assistant_message: assistantMessage });
      res.end();
    }
  } catch (err) {
    if (!closed) {
      writeSse(res, 'error', { error: err instanceof Error ? err.message : 'Unable to generate reply right now.' });
      res.end();
    }
  }
});

app.get('/api/chats', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const projectId = typeof req.query.project_id === 'string' ? req.query.project_id.trim() : '';

  let list = db.chats.filter((c) => c.user_id === req.user!.id);
  if (projectId) {
    list = list.filter((c) => c.project_id === projectId);
  }
  if (q) {
    list = list.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.messages.some((m) => m.content.toLowerCase().includes(q))
    );
  }
  list.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated_at.localeCompare(a.updated_at));
  res.json(list);
});

app.post('/api/chats', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const schema = z.object({
    title: z.string().trim().min(1).max(120).optional(),
    project_id: z.string().nullable().optional(),
    mode: chatModeSchema.optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid chat payload.' });
    return;
  }
  const db = getDb();
  const projectId =
    parsed.data.project_id &&
    db.projects.some((p) => p.id === parsed.data.project_id && p.user_id === req.user!.id)
      ? parsed.data.project_id
      : null;
  const now = new Date().toISOString();
  const chat = {
    id: makeId('chat'),
    user_id: req.user!.id,
    project_id: projectId,
    title: parsed.data.title || 'New chat',
    pinned: false,
    mode: parsed.data.mode || 'standard',
    messages: [],
    created_at: now,
    updated_at: now,
  };
  db.chats.unshift(chat);
  persistDb(db);
  res.status(201).json(chat);
});

app.delete('/api/chats/clear', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  db.chats = db.chats.filter((c) => c.user_id !== req.user!.id);
  persistDb(db);
  res.json({ ok: true });
});

app.get('/api/chats/export', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const chats = db.chats.filter((c) => c.user_id === req.user!.id);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="mygpt-chats-export.json"');
  res.send(JSON.stringify({ exported_at: new Date().toISOString(), count: chats.length, chats }, null, 2));
});

app.get('/api/chats/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const chat = db.chats.find((c) => c.id === req.params.id && c.user_id === req.user!.id);
  if (!chat) {
    res.status(404).json({ error: 'Chat not found.' });
    return;
  }
  res.json(chat);
});

app.patch('/api/chats/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const schema = z.object({
    title: z.string().trim().min(1).max(120).optional(),
    pinned: z.boolean().optional(),
    project_id: z.string().nullable().optional(),
    mode: chatModeSchema.optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid chat update payload.' });
    return;
  }
  const db = getDb();
  const chat = db.chats.find((c) => c.id === req.params.id && c.user_id === req.user!.id);
  if (!chat) {
    res.status(404).json({ error: 'Chat not found.' });
    return;
  }
  if (parsed.data.title !== undefined) chat.title = parsed.data.title;
  if (parsed.data.pinned !== undefined) chat.pinned = parsed.data.pinned;
  if (parsed.data.mode !== undefined) chat.mode = parsed.data.mode;
  if (parsed.data.project_id !== undefined) {
    if (parsed.data.project_id === null) {
      chat.project_id = null;
    } else if (db.projects.some((p) => p.id === parsed.data.project_id && p.user_id === req.user!.id)) {
      chat.project_id = parsed.data.project_id;
    }
  }
  chat.updated_at = new Date().toISOString();
  persistDb(db);
  res.json(chat);
});

app.delete('/api/chats/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const idx = db.chats.findIndex((c) => c.id === req.params.id && c.user_id === req.user!.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Chat not found.' });
    return;
  }
  db.chats.splice(idx, 1);
  persistDb(db);
  res.json({ ok: true });
});

app.post('/api/chats/:id/toggle-pin', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const chat = db.chats.find((c) => c.id === req.params.id && c.user_id === req.user!.id);
  if (!chat) {
    res.status(404).json({ error: 'Chat not found.' });
    return;
  }
  chat.pinned = !chat.pinned;
  chat.updated_at = new Date().toISOString();
  persistDb(db);
  res.json(chat);
});

app.post('/api/chats/:id/messages', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const schema = z.object({
    content: z.string().trim().min(1).max(8000),
    mode: chatModeSchema.optional(),
    timezone: z.string().max(64).optional(),
    attachments: z.array(attachmentSchema).max(10).optional(),
    tools: z.array(toolBadgeSchema).max(10).optional(),
    project: projectRefSchema.nullable().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Message content is required.' });
    return;
  }
  const db = getDb();
  const chat = db.chats.find((c) => c.id === req.params.id && c.user_id === req.user!.id);
  if (!chat) {
    res.status(404).json({ error: 'Chat not found.' });
    return;
  }

  const mode: ChatMode = parsed.data.mode || chat.mode || 'standard';
  const priorMessages = [...chat.messages];
  const userMessage: MessageRecord = {
    id: makeId('msg'),
    chat_id: chat.id,
    role: 'user',
    content: parsed.data.content,
    mode,
    attachments: parsed.data.attachments,
    tools: parsed.data.tools,
    project: parsed.data.project ?? null,
    created_at: new Date().toISOString(),
  };

  let assistantMessage: MessageRecord;
  try {
    const mediaParts = loadAttachmentMediaParts(db, req.user!.id, parsed.data.attachments);
    assistantMessage = await runAssistantTurn({
      userId: req.user!.id,
      chatId: chat.id,
      projectId: chat.project_id,
      history: priorMessages,
      prompt: buildPromptWithAttachments(parsed.data.content, parsed.data.attachments),
      mode,
      activeTools: (parsed.data.tools || []).map((t) => t.id),
      userTimezone: parsed.data.timezone,
      mediaParts,
    });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to generate reply right now.',
    });
    return;
  }

  chat.messages.push(userMessage, assistantMessage);
  if (chat.title === 'New chat') {
    chat.title = parsed.data.content.slice(0, 56);
  }
  chat.mode = mode;
  chat.updated_at = assistantMessage.created_at;
  persistDb(db);

  res.status(201).json({
    chat,
    user_message: userMessage,
    assistant_message: assistantMessage,
  });
});

app.post('/api/chats/:id/messages/stream', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const schema = z.object({
    content: z.string().trim().min(1).max(8000),
    mode: chatModeSchema.optional(),
    timezone: z.string().max(64).optional(),
    attachments: z.array(attachmentSchema).max(10).optional(),
    tools: z.array(toolBadgeSchema).max(10).optional(),
    project: projectRefSchema.nullable().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Message content is required.' });
    return;
  }
  const db = getDb();
  const chat = db.chats.find((c) => c.id === req.params.id && c.user_id === req.user!.id);
  if (!chat) {
    res.status(404).json({ error: 'Chat not found.' });
    return;
  }

  initSseHeaders(res);
  let closed = false;
  res.on('close', () => {
    if (!res.writableEnded) closed = true;
  });

  ensureUserDefaults(db, req.user!.id);
  const mode: ChatMode = parsed.data.mode || chat.mode || 'standard';
  const priorMessages = [...chat.messages];
  const userMessage: MessageRecord = {
    id: makeId('msg'),
    chat_id: chat.id,
    role: 'user',
    content: parsed.data.content,
    mode,
    attachments: parsed.data.attachments,
    tools: parsed.data.tools,
    project: parsed.data.project ?? null,
    created_at: new Date().toISOString(),
  };

  if (!closed) {
    writeSse(res, 'start', { chat_id: chat.id, user_message: userMessage });
  }

  const personalization = db.personalizations.find((p) => p.user_id === req.user!.id);
  const project = chat.project_id
    ? db.projects.find((p) => p.id === chat.project_id && p.user_id === req.user!.id)
    : undefined;
  const installedPlugins = db.user_plugins.filter((p) => p.user_id === req.user!.id).map((p) => p.plugin_id);
  const activeToolIds = (parsed.data.tools || []).map((t) => t.id);
  const pluginContext = buildPluginContext(db, req.user!.id, activeToolIds);
  const mediaParts = loadAttachmentMediaParts(db, req.user!.id, parsed.data.attachments);

  try {
    const result = await streamChatReply(
      {
        mode,
        history: priorMessages,
        prompt: buildPromptWithAttachments(parsed.data.content, parsed.data.attachments),
        customInstructions: personalization?.memory_enabled ? personalization.custom_instructions : undefined,
        projectInstructions: project?.instructions,
        tone: personalization?.tone,
        installedPlugins,
        activeTools: activeToolIds,
        pluginContext,
        userTimezone: parsed.data.timezone,
        mediaParts,
      },
      (chunk) => {
        if (!closed) writeSse(res, 'delta', { text: chunk });
      }
    );

    const assistantMessage: MessageRecord = {
      id: makeId('msg'),
      chat_id: chat.id,
      role: 'assistant',
      content: result.content,
      mode,
      provider: result.provider,
      model: result.model,
      sources: result.sources,
      concept_graphic: result.concept_graphic,
      created_at: new Date().toISOString(),
    };

    chat.messages.push(userMessage, assistantMessage);
    if (chat.title === 'New chat') {
      chat.title = parsed.data.content.slice(0, 56);
    }
    chat.mode = mode;
    chat.updated_at = assistantMessage.created_at;
    persistDb(db);

    if (!closed) {
      writeSse(res, 'done', { chat, user_message: userMessage, assistant_message: assistantMessage });
      res.end();
    }
  } catch (err) {
    if (!closed) {
      writeSse(res, 'error', { error: err instanceof Error ? err.message : 'Unable to generate reply right now.' });
      res.end();
    }
  }
});

// ---------- Media Gallery & Direct Generation ----------
app.post('/api/media/image', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const schema = z.object({ prompt: z.string().trim().min(2).max(1000) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a prompt to generate an image.' });
    return;
  }
  try {
    const photo = await generatePhotoAsset(parsed.data.prompt);
    const saved = saveGeneratedMediaBuffer(photo.buffer, photo.mimeType, 'img');
    const db = getDb();
    const record: LibraryFileRecord = {
      id: makeId('file'),
      user_id: req.user!.id,
      name: `generated-${Date.now()}.png`,
      category: 'image',
      mime_type: photo.mimeType,
      size_bytes: photo.buffer.length,
      url: saved.url,
      storage_name: saved.storageName,
      notes: parsed.data.prompt.slice(0, 200),
      editable: false,
      created_at: new Date().toISOString(),
    };
    db.library_files.unshift(record);
    persistDb(db);
    res.status(201).json({ url: saved.url, prompt: parsed.data.prompt, model: photo.model, file: record });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Unable to generate image.' });
  }
});

app.post('/api/media/video', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const schema = z.object({
    prompt: z.string().trim().min(2).max(1000),
    aspect_ratio: z.enum(['16:9', '9:16']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a prompt to generate a video.' });
    return;
  }
  try {
    const video = await generateVideoAsset(parsed.data.prompt, parsed.data.aspect_ratio || '16:9');
    const saved = saveGeneratedMediaBuffer(video.buffer, video.mimeType, 'vid');
    const db = getDb();
    const record: LibraryFileRecord = {
      id: makeId('file'),
      user_id: req.user!.id,
      name: `generated-${Date.now()}.mp4`,
      category: 'video',
      mime_type: video.mimeType,
      size_bytes: video.buffer.length,
      url: saved.url,
      storage_name: saved.storageName,
      notes: parsed.data.prompt.slice(0, 200),
      editable: false,
      created_at: new Date().toISOString(),
    };
    db.library_files.unshift(record);
    persistDb(db);
    res.status(201).json({ url: saved.url, prompt: parsed.data.prompt, model: video.model, file: record });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Unable to generate video.' });
  }
});

app.get('/api/images', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const uploads = db.library_files
    .filter((f) => f.user_id === req.user!.id && (f.category === 'image' || f.category === 'video') && f.url)
    .map((f) => ({
      id: f.id,
      kind: f.category === 'video' ? ('video' as const) : ('upload' as const),
      title: f.name,
      caption: f.notes || (f.category === 'video' ? 'Library video asset' : 'Library image asset'),
      url: f.url!,
      created_at: f.created_at,
    }));

  const generated = db.chats
    .filter((c) => c.user_id === req.user!.id)
    .flatMap((c) =>
      c.messages.flatMap((m) => {
        const items: Array<Record<string, unknown>> = [];
        if (m.generated_image?.url) {
          items.push({
            id: `${m.id}-img`,
            kind: 'generated-photo',
            title: m.generated_image.prompt || 'Generated photo',
            caption: m.generated_image.model || 'AI Photo',
            url: m.generated_image.url,
            chat_id: c.id,
            created_at: m.created_at,
          });
        }
        if (m.generated_video?.url) {
          items.push({
            id: `${m.id}-vid`,
            kind: 'generated-video',
            title: m.generated_video.prompt || 'Generated video',
            caption: m.generated_video.model || 'AI Video',
            url: m.generated_video.url,
            chat_id: c.id,
            created_at: m.created_at,
          });
        }
        if (m.concept_graphic) {
          items.push({
            id: m.id,
            kind: 'generated',
            title: m.concept_graphic.title,
            caption: m.concept_graphic.caption,
            concept_graphic: m.concept_graphic,
            chat_id: c.id,
            created_at: m.created_at,
          });
        }
        return items;
      })
    );

  const items = [...generated, ...uploads].sort((a, b) =>
    String(b.created_at).localeCompare(String(a.created_at))
  );
  res.json(items);
});

// ---------- Plugins ----------
app.get('/api/plugins', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const installedIds = new Set(db.user_plugins.filter((p) => p.user_id === req.user!.id).map((p) => p.plugin_id));
  res.json(
    PLUGINS_CATALOG.map((plugin) => ({
      ...plugin,
      installed: installedIds.has(plugin.id),
    }))
  );
});

app.post('/api/plugins/:id/toggle', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const plugin = PLUGINS_CATALOG.find((p) => p.id === req.params.id);
  if (!plugin) {
    res.status(404).json({ error: 'Plugin not found.' });
    return;
  }
  const db = getDb();
  const idx = db.user_plugins.findIndex((p) => p.user_id === req.user!.id && p.plugin_id === plugin.id);
  let installed = false;
  if (idx >= 0) {
    db.user_plugins.splice(idx, 1);
    installed = false;
  } else {
    db.user_plugins.push({
      user_id: req.user!.id,
      plugin_id: plugin.id,
      installed_at: new Date().toISOString(),
    });
    installed = true;
  }
  persistDb(db);
  res.json({ ...plugin, installed });
});

// ---------- Library ----------
app.get('/api/library', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  let list = db.library_files.filter((f) => f.user_id === req.user!.id);
  if (q) {
    list = list.filter(
      (f) => f.name.toLowerCase().includes(q) || (f.notes || '').toLowerCase().includes(q)
    );
  }
  list.sort((a, b) => b.created_at.localeCompare(a.created_at));
  res.json(list);
});

app.post(
  '/api/library',
  requireAuth,
  (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const contentType = req.headers['content-type'] || '';
    if (contentType.includes('multipart/form-data')) {
      upload.single('file')(req, res, (err) => {
        if (err) {
          res.status(400).json({ error: err.message || 'File upload failed.' });
          return;
        }
        next();
      });
    } else {
      next();
    }
  },
  (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const now = new Date().toISOString();

    if (req.file) {
      const safeName = path.basename(req.file.originalname || req.file.filename).slice(0, 120);
      const mimeType = req.file.mimetype || 'application/octet-stream';
      const record: LibraryFileRecord = {
        id: makeId('file'),
        user_id: req.user!.id,
        name: safeName,
        category: classifyFileCategory(mimeType, safeName),
        mime_type: mimeType,
        size_bytes: req.file.size,
        url: `/media/${encodeURIComponent(req.file.filename)}`,
        storage_name: req.file.filename,
        notes: typeof req.body?.notes === 'string' ? req.body.notes.slice(0, 300) : '',
        editable: isEditableFile(safeName, mimeType),
        created_at: now,
        updated_at: now,
      };
      db.library_files.unshift(record);
      persistDb(db);
      res.status(201).json(record);
      return;
    }

    const schema = z.object({
      name: z.string().trim().min(1).max(120),
      mime_type: z.string().trim().max(80).optional(),
      notes: z.string().trim().max(400).optional(),
      content: z.string().max(250_000).optional(),
      size_bytes: z.number().int().nonnegative().max(100_000_000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a file upload or valid metadata.' });
      return;
    }
    const safeName = path.basename(parsed.data.name).slice(0, 120);
    const mimeType = parsed.data.mime_type || 'text/plain';
    let storageName: string | undefined;
    let url: string | undefined;
    let sizeBytes = parsed.data.size_bytes ?? 0;
    if (typeof parsed.data.content === 'string') {
      fs.mkdirSync(MEDIA_ROOT, { recursive: true });
      const rawExt = path.extname(safeName).toLowerCase();
      const safeExt = EDITABLE_EXTENSIONS.has(rawExt) ? rawExt : '.md';
      storageName = `doc_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${safeExt}`;
      fs.writeFileSync(path.join(MEDIA_ROOT, storageName), parsed.data.content, 'utf-8');
      url = `/media/${encodeURIComponent(storageName)}`;
      sizeBytes = Buffer.byteLength(parsed.data.content, 'utf-8');
    }
    const record: LibraryFileRecord = {
      id: makeId('file'),
      user_id: req.user!.id,
      name: safeName,
      category: classifyFileCategory(mimeType, safeName),
      mime_type: mimeType,
      size_bytes: sizeBytes,
      url,
      storage_name: storageName,
      notes: parsed.data.notes || '',
      editable: isEditableFile(safeName, mimeType),
      created_at: now,
      updated_at: now,
    };
    db.library_files.unshift(record);
    persistDb(db);
    res.status(201).json(record);
  }
);

app.post('/api/library/docs', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const schema = z.object({
    name: z.string().trim().min(1).max(120),
    content: z.string().max(250_000).default(''),
    notes: z.string().trim().max(400).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a valid document name.' });
    return;
  }
  let safeName = path.basename(parsed.data.name).slice(0, 120);
  const rawExt = path.extname(safeName).toLowerCase();
  if (!EDITABLE_EXTENSIONS.has(rawExt)) {
    safeName = `${safeName}.md`;
  }
  const ext = path.extname(safeName).toLowerCase();
  const mimeMap: Record<string, string> = {
    '.md': 'text/markdown',
    '.txt': 'text/plain',
    '.csv': 'text/csv',
    '.json': 'application/json',
    '.ts': 'text/typescript',
    '.tsx': 'text/typescript',
    '.js': 'text/javascript',
    '.jsx': 'text/javascript',
    '.py': 'text/x-python',
    '.sql': 'text/sql',
  };
  const mimeType = mimeMap[ext] || 'text/plain';
  fs.mkdirSync(MEDIA_ROOT, { recursive: true });
  const storageName = `doc_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${ext}`;
  fs.writeFileSync(path.join(MEDIA_ROOT, storageName), parsed.data.content, 'utf-8');
  const now = new Date().toISOString();
  const db = getDb();
  const record: LibraryFileRecord = {
    id: makeId('file'),
    user_id: req.user!.id,
    name: safeName,
    category: classifyFileCategory(mimeType, safeName),
    mime_type: mimeType,
    size_bytes: Buffer.byteLength(parsed.data.content, 'utf-8'),
    url: `/media/${encodeURIComponent(storageName)}`,
    storage_name: storageName,
    notes: parsed.data.notes || '',
    editable: true,
    created_at: now,
    updated_at: now,
  };
  db.library_files.unshift(record);
  persistDb(db);
  res.status(201).json(record);
});

app.get('/api/library/:id/content', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const file = db.library_files.find((f) => f.id === req.params.id && f.user_id === req.user!.id);
  if (!file) {
    res.status(404).json({ error: 'Document not found.' });
    return;
  }
  if (!isEditableFile(file.name, file.mime_type)) {
    res.status(400).json({ error: 'This file type is not editable as text.' });
    return;
  }
  let content = '';
  if (file.storage_name) {
    const resolved = path.resolve(MEDIA_ROOT, path.basename(file.storage_name));
    if (resolved.startsWith(MEDIA_ROOT + path.sep) && fs.existsSync(resolved)) {
      content = fs.readFileSync(resolved, 'utf-8');
    }
  } else {
    content = `# ${file.name}\n\n${file.notes || ''}\n`;
  }
  res.json({ file, content });
});

app.patch('/api/library/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const schema = z.object({
    name: z.string().trim().min(1).max(120).optional(),
    notes: z.string().trim().max(400).optional(),
    content: z.string().max(250_000).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid document update.' });
    return;
  }
  const db = getDb();
  const file = db.library_files.find((f) => f.id === req.params.id && f.user_id === req.user!.id);
  if (!file) {
    res.status(404).json({ error: 'Document not found.' });
    return;
  }
  if (parsed.data.name) {
    file.name = path.basename(parsed.data.name).slice(0, 120);
    file.category = classifyFileCategory(file.mime_type, file.name);
  }
  if (parsed.data.notes !== undefined) {
    file.notes = parsed.data.notes;
  }
  if (typeof parsed.data.content === 'string') {
    if (!isEditableFile(file.name, file.mime_type)) {
      res.status(400).json({ error: 'This file type cannot be edited as text.' });
      return;
    }
    fs.mkdirSync(MEDIA_ROOT, { recursive: true });
    if (!file.storage_name) {
      const rawExt = path.extname(file.name).toLowerCase();
      const safeExt = EDITABLE_EXTENSIONS.has(rawExt) ? rawExt : '.md';
      file.storage_name = `doc_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${safeExt}`;
      file.url = `/media/${encodeURIComponent(file.storage_name)}`;
    }
    const resolved = path.resolve(MEDIA_ROOT, path.basename(file.storage_name));
    if (!resolved.startsWith(MEDIA_ROOT + path.sep)) {
      res.status(400).json({ error: 'Invalid storage path.' });
      return;
    }
    fs.writeFileSync(resolved, parsed.data.content, 'utf-8');
    file.size_bytes = Buffer.byteLength(parsed.data.content, 'utf-8');
    file.editable = true;
  }
  file.updated_at = new Date().toISOString();
  persistDb(db);
  res.json(file);
});

app.delete('/api/library/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const idx = db.library_files.findIndex((f) => f.id === req.params.id && f.user_id === req.user!.id);
  if (idx === -1) {
    res.status(404).json({ error: 'File not found.' });
    return;
  }
  const [removed] = db.library_files.splice(idx, 1);
  if (removed.storage_name) {
    const resolved = path.resolve(MEDIA_ROOT, path.basename(removed.storage_name));
    if (resolved.startsWith(MEDIA_ROOT + path.sep) && fs.existsSync(resolved)) {
      fs.unlinkSync(resolved);
    }
  }
  persistDb(db);
  res.json({ ok: true });
});

// ---------- Plans & Billing ----------
app.get('/api/plans', (_req: Request, res: Response) => {
  res.json(PLANS_CATALOG);
});

app.get('/api/payments/config', (_req: Request, res: Response) => {
  res.json({
    gateway: 'razorpay',
    key_id: RAZORPAY_KEY_ID,
    test_mode: PAYMENT_TEST_MODE,
    methods: ['upi', 'card', 'netbanking', 'wallet', 'paylater'],
    currency: 'INR',
  });
});

app.post('/api/payments/create-order', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const schema = z.object({
    plan_id: z.enum(['pro', 'ultra']),
    billing_cycle: z.enum(['monthly', 'annual']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Select a valid paid plan (Pro or Ultra).' });
    return;
  }
  const plan = PLANS_CATALOG.find((p) => p.id === parsed.data.plan_id)!;
  const billingCycle = parsed.data.billing_cycle || 'monthly';
  const amountInr =
    billingCycle === 'annual'
      ? Math.round(plan.price_inr * 12 * (1 - plan.annual_discount_pct / 100))
      : plan.price_inr;
  const amountPaise = amountInr * 100;
  const receiptNo = `RCPT-${Date.now().toString().slice(-6)}`;

  let orderId = `order_${crypto.randomBytes(8).toString('hex')}`;
  if (!PAYMENT_TEST_MODE && process.env.RAZORPAY_KEY_ID?.trim() && process.env.RAZORPAY_KEY_SECRET?.trim()) {
    try {
      const authHeader = Buffer.from(
        `${process.env.RAZORPAY_KEY_ID.trim()}:${process.env.RAZORPAY_KEY_SECRET.trim()}`
      ).toString('base64');
      const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Basic ${authHeader}`,
        },
        body: JSON.stringify({
          amount: amountPaise,
          currency: 'INR',
          receipt: receiptNo,
          notes: { plan_id: plan.id, billing_cycle: billingCycle, user_id: req.user!.id },
        }),
      });
      if (!rzpRes.ok) {
        const errBody = await rzpRes.text().catch(() => '');
        res.status(502).json({ error: `Razorpay order creation failed (${rzpRes.status}): ${errBody.slice(0, 120)}` });
        return;
      }
      const rzpData = (await rzpRes.json()) as { id?: string };
      if (!rzpData.id) {
        res.status(502).json({ error: 'Razorpay returned an invalid order response.' });
        return;
      }
      orderId = rzpData.id;
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Could not reach Razorpay.' });
      return;
    }
  }

  const db = getDb();
  const order = {
    id: makeId('pay'),
    user_id: req.user!.id,
    plan_id: plan.id as PlanId,
    plan_name: plan.name,
    billing_cycle: billingCycle,
    amount_paise: amountPaise,
    currency: 'INR',
    status: 'created' as const,
    razorpay_order_id: orderId,
    receipt_no: receiptNo,
    created_at: new Date().toISOString(),
  };
  db.payment_orders.push(order);
  persistDb(db);

  // In simulated test mode, return a server-generated verification signature so the checkout modal can complete cleanly
  const simulatedPaymentId = PAYMENT_TEST_MODE ? `pay_sim_${crypto.randomBytes(6).toString('hex')}` : undefined;
  const simulatedSignature = simulatedPaymentId
    ? crypto
        .createHmac('sha256', RUNTIME_PAYMENT_SECRET)
        .update(`${orderId}|${simulatedPaymentId}`)
        .digest('hex')
    : undefined;

  res.status(201).json({
    order,
    key_id: RAZORPAY_KEY_ID,
    test_mode: PAYMENT_TEST_MODE,
    simulated_payment_id: simulatedPaymentId,
    simulated_signature: simulatedSignature,
  });
});

app.post('/api/payments/verify', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const schema = z.object({
    razorpay_order_id: z.string().min(4),
    razorpay_payment_id: z.string().min(4),
    razorpay_signature: z.string().min(16),
    method: z.string().trim().min(1).max(120).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Missing payment verification details.' });
    return;
  }

  const db = getDb();
  const order = db.payment_orders.find(
    (o) => o.razorpay_order_id === parsed.data.razorpay_order_id && o.user_id === req.user!.id
  );
  if (!order) {
    res.status(404).json({ error: 'Payment order not found.' });
    return;
  }
  if (order.status === 'paid') {
    const existingUser = db.users.find((u) => u.id === req.user!.id)!;
    res.json({ ok: true, receipt: order, user: sanitizeUser(existingUser) });
    return;
  }

  const expectedHex = crypto
    .createHmac('sha256', RUNTIME_PAYMENT_SECRET)
    .update(`${parsed.data.razorpay_order_id}|${parsed.data.razorpay_payment_id}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const receivedBuf = Buffer.from(parsed.data.razorpay_signature, 'hex');
  if (expectedBuf.length !== receivedBuf.length || !crypto.timingSafeEqual(expectedBuf, receivedBuf)) {
    res.status(400).json({ error: 'Payment signature verification failed.' });
    return;
  }

  order.status = 'paid';
  order.razorpay_payment_id = parsed.data.razorpay_payment_id;
  if (parsed.data.method) order.method = parsed.data.method;
  order.paid_at = new Date().toISOString();

  const user = db.users.find((u) => u.id === req.user!.id)!;
  user.plan_id = order.plan_id;
  persistDb(db);

  res.json({
    ok: true,
    receipt: order,
    user: sanitizeUser(user),
  });
});

app.post('/api/payments/select-plan', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const schema = z.object({ plan_id: z.enum(['normal']) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Only the free Normal plan can be selected without checkout.' });
    return;
  }
  const db = getDb();
  const user = db.users.find((u) => u.id === req.user!.id)!;
  user.plan_id = 'normal';
  persistDb(db);
  res.json({ ok: true, user: sanitizeUser(user) });
});

app.get('/api/payments/history', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const list = db.payment_orders
    .filter((o) => o.user_id === req.user!.id && o.status === 'paid')
    .sort((a, b) => (b.paid_at || b.created_at).localeCompare(a.paid_at || a.created_at));
  res.json(list);
});

// ---------- Feedback ----------
app.get('/api/feedback', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const list = db.feedback
    .filter((f) => f.user_id === req.user!.id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  res.json(list);
});

app.post('/api/feedback', (req: AuthenticatedRequest, res: Response) => {
  const user = resolveUserFromRequest(req);
  const schema = z.object({
    name: z.string().trim().min(1).max(80).optional(),
    email: z.string().trim().email().max(160).optional(),
    category: z.enum(['feature', 'bug', 'billing', 'general']).optional(),
    rating: z.number().int().min(1).max(5).optional(),
    subject: z.string().trim().max(160).optional(),
    message: z.string().trim().min(5).max(2000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please write at least 5 characters of feedback.' });
    return;
  }
  const db = getDb();
  const entry = {
    id: makeId('fb'),
    user_id: user ? user.id : null,
    name: parsed.data.name || user?.name || 'Anonymous',
    email: parsed.data.email || user?.email || '',
    category: parsed.data.category || 'general',
    rating: parsed.data.rating ?? 5,
    subject: parsed.data.subject || undefined,
    message: parsed.data.message,
    created_at: new Date().toISOString(),
  };
  db.feedback.unshift(entry);
  persistDb(db);
  res.status(201).json(entry);
});

app.delete('/api/feedback/clear', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  db.feedback = db.feedback.filter((f) => f.user_id !== req.user!.id);
  persistDb(db);
  res.json({ ok: true });
});

app.delete('/api/feedback/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const idx = db.feedback.findIndex((f) => f.id === req.params.id && f.user_id === req.user!.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Feedback entry not found.' });
    return;
  }
  db.feedback.splice(idx, 1);
  persistDb(db);
  res.json({ ok: true });
});

// Unknown API routes return JSON 404
app.all('/api/*', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

async function startServer() {
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MyGPT server listening on http://0.0.0.0:${PORT}`);
    console.log(`Active LLM provider: ${getActiveProviderLabel()}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start MyGPT server:', err);
  process.exit(1);
});
