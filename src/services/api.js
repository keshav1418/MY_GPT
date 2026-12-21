const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

// Keep the Bearer token in memory (never persist raw auth tokens in localStorage)
let authToken = '';

export function getAuthToken() {
  return authToken;
}

export function setAuthToken(token) {
  authToken = token || '';
}

export function hasAuthToken() {
  return Boolean(authToken);
}

function extractErrorMessage(data, fallback) {
  if (!data) return fallback;
  if (typeof data === 'string') return data;
  if (data.error) return data.error;
  if (data.detail) return data.detail;
  const firstKey = Object.keys(data)[0];
  if (firstKey) {
    const val = data[firstKey];
    if (Array.isArray(val) && val.length > 0) return String(val[0]);
    if (typeof val === 'string') return val;
  }
  return fallback;
}

function capitalizePlan(planId) {
  const lower = String(planId || 'normal').toLowerCase();
  if (lower === 'ultra') return 'Ultra';
  if (lower === 'pro') return 'Pro';
  return 'Normal';
}

function capitalizeProvider(provider) {
  const lower = String(provider || 'email').toLowerCase();
  if (lower === 'google') return 'Google';
  if (lower === 'microsoft') return 'Microsoft';
  if (lower === 'apple') return 'Apple';
  return 'Email';
}

function formatBytes(bytes) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function fileIconFor(name = '', category = '') {
  const lower = String(name).toLowerCase();
  if (category === 'image' || /\.(png|jpe?g|webp|gif)$/.test(lower)) return 'bi-file-earmark-image';
  if (category === 'audio' || /\.(mp3|wav|m4a|aac|flac)$/.test(lower)) return 'bi-file-earmark-music';
  if (lower.endsWith('.pdf')) return 'bi-file-earmark-pdf';
  if (/\.(csv|xlsx?)$/.test(lower)) return 'bi-file-earmark-spreadsheet';
  if (/\.(ts|tsx|js|jsx|py|sql|json)$/.test(lower)) return 'bi-file-earmark-code';
  return 'bi-file-earmark-text';
}

function dateGroupLabel(iso) {
  if (!iso) return 'History';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'History';
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.floor((startOfToday - startOfDate) / (24 * 60 * 60 * 1000));
  if (diffDays <= 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays <= 7) return 'Previous 7 Days';
  return 'Earlier';
}

function formatTime(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatDateTime(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}

const ABOUT_MARKER = 'About user: ';
const STYLE_MARKER = 'Response style: ';

function splitInstructions(raw = '') {
  const text = String(raw || '').trim();
  if (!text) {
    return { aboutYou: '', responseStyle: '' };
  }
  const aboutIdx = text.indexOf(ABOUT_MARKER);
  const styleIdx = text.indexOf(STYLE_MARKER);
  if (aboutIdx !== -1 || styleIdx !== -1) {
    let aboutYou = '';
    let responseStyle = '';
    if (aboutIdx !== -1 && styleIdx !== -1 && styleIdx > aboutIdx) {
      aboutYou = text.slice(aboutIdx + ABOUT_MARKER.length, styleIdx).trim();
      responseStyle = text.slice(styleIdx + STYLE_MARKER.length).trim();
    } else if (aboutIdx !== -1) {
      aboutYou = text.slice(aboutIdx + ABOUT_MARKER.length).trim();
    } else {
      responseStyle = text.slice(styleIdx + STYLE_MARKER.length).trim();
    }
    return { aboutYou, responseStyle };
  }
  return { aboutYou: '', responseStyle: text };
}

function combineInstructions({ aboutYou = '', responseStyle = '' }) {
  const parts = [];
  if (aboutYou.trim()) parts.push(`${ABOUT_MARKER}${aboutYou.trim()}`);
  if (responseStyle.trim()) parts.push(`${STYLE_MARKER}${responseStyle.trim()}`);
  return parts.join('\n\n');
}

function extractDomain(urlOrDomain) {
  if (!urlOrDomain) return 'web';
  try {
    const parsed = new URL(urlOrDomain);
    return parsed.hostname.replace(/^www\./, '');
  } catch {
    return String(urlOrDomain);
  }
}

export function normalizeUser(raw) {
  if (!raw) return null;
  return {
    id: raw.id,
    name: raw.name || 'User',
    initials: raw.initials || 'MG',
    email: raw.email || '',
    plan: capitalizePlan(raw.plan_id || raw.plan),
    authProvider: capitalizeProvider(raw.auth_provider || raw.authProvider),
    avatarColor: raw.avatar_color || raw.avatarColor || '#2563EB',
    avatarUrl: raw.avatar_url || raw.avatarUrl || '',
  };
}

export function normalizePersonalization(raw) {
  if (!raw) {
    return { aboutYou: '', responseStyle: '', memoryEnabled: true };
  }
  if ('aboutYou' in raw || 'responseStyle' in raw) {
    return {
      aboutYou: raw.aboutYou || '',
      responseStyle: raw.responseStyle || '',
      memoryEnabled: Boolean(raw.memoryEnabled),
    };
  }
  const split = splitInstructions(raw.custom_instructions);
  return {
    aboutYou: split.aboutYou,
    responseStyle: split.responseStyle,
    memoryEnabled: raw.memory_enabled !== false,
  };
}

export function normalizeSettings(raw) {
  if (!raw) {
    return { theme: 'dark', language: 'English (US)', voice: 'Sol', autoScroll: true, sendWithEnter: true };
  }
  return {
    theme: raw.theme === 'light' ? 'light' : 'dark',
    language: raw.language || 'English (US)',
    voice: raw.voice || 'Sol',
    autoScroll: true,
    sendWithEnter: true,
  };
}

export function normalizeProject(raw) {
  if (!raw) return null;
  return {
    id: raw.id,
    name: raw.name,
    description: raw.description || '',
    instructions: raw.instructions || '',
    icon: raw.icon || 'bi-folder2-open',
  };
}

export function normalizeMessage(raw) {
  if (!raw) return null;
  const sources = Array.isArray(raw.sources)
    ? raw.sources.map((src) => ({
        title: src.title || src.url || src.uri || 'Reference',
        url: src.url || src.uri || '',
        domain: src.domain || extractDomain(src.url || src.uri),
      }))
    : null;

  const attachments = Array.isArray(raw.attachments)
    ? raw.attachments.map((att) => ({
        ...att,
        previewUrl: att.previewUrl || att.url || '',
      }))
    : null;

  const generatedImage =
    raw.generated_image || raw.generatedImage
      ? {
          url: (raw.generated_image || raw.generatedImage).url,
          prompt: (raw.generated_image || raw.generatedImage).prompt || 'Generated photo',
          mimeType: (raw.generated_image || raw.generatedImage).mime_type || 'image/png',
          model: (raw.generated_image || raw.generatedImage).model || '',
        }
      : raw.image_url
      ? { url: raw.image_url, prompt: 'Generated photo', mimeType: 'image/png', model: raw.model || '' }
      : null;

  const generatedVideo =
    raw.generated_video || raw.generatedVideo
      ? {
          url: (raw.generated_video || raw.generatedVideo).url,
          prompt: (raw.generated_video || raw.generatedVideo).prompt || 'Generated video',
          mimeType: (raw.generated_video || raw.generatedVideo).mime_type || 'video/mp4',
          model: (raw.generated_video || raw.generatedVideo).model || '',
        }
      : raw.video_url
      ? { url: raw.video_url, prompt: 'Generated video', mimeType: 'video/mp4', model: raw.model || '' }
      : null;

  return {
    id: raw.id,
    role: raw.role,
    content: raw.content || '',
    timestamp: raw.timestamp || formatTime(raw.created_at),
    mode: raw.mode || 'standard',
    provider: raw.provider || '',
    model: raw.model || '',
    thoughtSummary:
      raw.thoughtSummary ||
      (raw.mode === 'thinking' && raw.role === 'assistant'
        ? `Generated with structured reasoning${raw.model ? ` via ${raw.model}` : ''}.`
        : null),
    sources: sources && sources.length > 0 ? sources : null,
    conceptGraphic: raw.concept_graphic || raw.conceptGraphic || null,
    generatedImage,
    generatedVideo,
    attachments: attachments && attachments.length > 0 ? attachments : null,
    tools: Array.isArray(raw.tools) && raw.tools.length > 0 ? raw.tools : null,
    project: raw.project || null,
  };
}

export function normalizeChat(raw) {
  if (!raw) return null;
  const iso = raw.updated_at || raw.created_at || '';
  const ts = iso ? Date.parse(iso) : 0;
  return {
    id: raw.id,
    title: raw.title || 'New chat',
    pinned: Boolean(raw.pinned),
    projectId: raw.project_id ?? raw.projectId ?? null,
    mode: raw.mode || 'standard',
    updatedAt: dateGroupLabel(iso),
    updatedAtMs: Number.isFinite(ts) ? ts : 0,
    messages: Array.isArray(raw.messages) ? raw.messages.map(normalizeMessage) : [],
  };
}

export function normalizeLibraryFile(raw) {
  if (!raw) return null;
  const type = raw.category || raw.type || 'document';
  const editable =
    typeof raw.editable === 'boolean'
      ? raw.editable
      : /\.(md|txt|csv|json|ts|tsx|js|jsx|py|sql)$/i.test(raw.name || '');
  return {
    id: raw.id,
    name: raw.name,
    size: raw.size || formatBytes(raw.size_bytes),
    type,
    mimeType: raw.mime_type || '',
    icon:
      raw.icon ||
      (type === 'video' ? 'bi-camera-video' : type === 'audio' ? 'bi-file-earmark-music' : fileIconFor(raw.name, type)),
    url: raw.url || '',
    notes: raw.notes || '',
    editable,
    updatedAt: raw.updated_at || raw.created_at || '',
  };
}

const PLUGIN_VISUALS = {
  'web-search': { icon: 'bi-globe2', accent: 'blue', pillLabel: 'Search' },
  'deep-research': { icon: 'bi-binoculars', accent: 'indigo', pillLabel: 'Deep research' },
  'code-analyst': { icon: 'bi-code-slash', accent: 'sky', pillLabel: 'Code Analyst' },
  'doc-reader': { icon: 'bi-file-earmark-text', accent: 'teal', pillLabel: 'Doc Index' },
  'diagram-studio': { icon: 'bi-palette', accent: 'cyan', pillLabel: 'Create image' },
  'video-studio': { icon: 'bi-camera-reels', accent: 'indigo', pillLabel: 'Create video' },
  'master-studio': { icon: 'bi-magic', accent: 'purple', pillLabel: 'All-Features' },
  'citation-guard': { icon: 'bi-journal-check', accent: 'purple', pillLabel: 'Citations' },
};

export function normalizePlugin(raw) {
  const visual = PLUGIN_VISUALS[raw.id] || {
    icon: raw.icon || 'bi-plugin',
    accent: raw.accent || 'neutral',
    pillLabel: raw.pillLabel || raw.name || raw.title,
  };
  return {
    id: raw.id,
    title: raw.title || raw.name || raw.id,
    subtitle: raw.subtitle || raw.description || '',
    icon: visual.icon,
    accent: visual.accent,
    pillLabel: visual.pillLabel,
    actionType: 'toggle-mode',
    installed: Boolean(raw.installed),
  };
}

export function normalizePayment(raw, methodOverride) {
  if (!raw) return null;
  const planName = capitalizePlan(raw.plan_id || raw.planName);
  const amountInr =
    typeof raw.amount_paise === 'number'
      ? `₹${Math.round(raw.amount_paise / 100).toLocaleString('en-IN')}`
      : raw.amount || '₹0';
  return {
    paymentId: raw.razorpay_payment_id || raw.paymentId || raw.razorpay_order_id || raw.id,
    orderId: raw.razorpay_order_id || raw.orderId || '',
    receiptNo: raw.receipt_no || '',
    planId: planName,
    planName,
    billingCycle: raw.billing_cycle || 'monthly',
    method: methodOverride || raw.method || 'Razorpay Checkout',
    amount: amountInr,
    date: raw.date || formatDateTime(raw.paid_at || raw.created_at),
  };
}

const FEEDBACK_CAT_MAP = {
  General: 'general',
  'Bug Report': 'bug',
  'Feature Request': 'feature',
  'UI / Design': 'general',
};

const FEEDBACK_CAT_REVERSE = {
  general: 'General',
  bug: 'Bug Report',
  feature: 'Feature Request',
  billing: 'Billing',
};

export function normalizeFeedback(raw) {
  if (!raw) return null;
  const msg = String(raw.message || '');
  let subject = raw.subject || '';
  let body = msg;
  if (!subject && msg.startsWith('[')) {
    const end = msg.indexOf('] ');
    if (end > 1 && end < 120) {
      subject = msg.slice(1, end);
      body = msg.slice(end + 2);
    }
  }
  const catLabel = FEEDBACK_CAT_REVERSE[raw.category] || raw.category || 'General';
  return {
    id: raw.id,
    category: catLabel,
    rating: raw.rating ?? 5,
    subject: subject || `${catLabel} feedback`,
    message: body,
    sentAt: raw.sentAt || formatDateTime(raw.created_at),
  };
}

function normalizeBootstrap(data) {
  if (!data) return null;
  return {
    user: normalizeUser(data.user),
    personalization: normalizePersonalization(data.personalization),
    settings: normalizeSettings(data.settings),
    projects: Array.isArray(data.projects) ? data.projects.map(normalizeProject) : [],
    chats: Array.isArray(data.chats) ? data.chats.map(normalizeChat) : [],
    library: Array.isArray(data.library) ? data.library.map(normalizeLibraryFile) : [],
    plugins: Array.isArray(data.plugins) ? data.plugins.map(normalizePlugin) : [],
    payments: Array.isArray(data.payments) ? data.payments.map((p) => normalizePayment(p)) : [],
    feedback: Array.isArray(data.feedback) ? data.feedback.map(normalizeFeedback) : [],
    activeProvider: data.active_provider || '',
  };
}

async function apiRequest(path, { method = 'GET', body, auth = true, headers = {} } = {}) {
  const finalHeaders = { Accept: 'application/json', ...headers };
  if (auth && authToken) {
    finalHeaders.Authorization = `Bearer ${authToken}`;
  }

  let payload = body;
  if (body !== undefined && !(body instanceof FormData)) {
    finalHeaders['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  const response = await fetch(`${API_BASE}${path}`, {
    method,
    credentials: 'include',
    headers: finalHeaders,
    body: method === 'GET' || method === 'HEAD' ? undefined : payload,
  });

  if (response.status === 204) {
    return null;
  }

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await response.json().catch(() => null)
    : await response.text().catch(() => null);

  if (!response.ok) {
    const err = new Error(extractErrorMessage(data, `Request failed (${response.status})`));
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data;
}

export const api = {
  health: () => apiRequest('/api/health', { auth: false }),
  bootstrap: async () => normalizeBootstrap(await apiRequest('/api/bootstrap')),

  auth: {
    signup: async ({ name, email, password }) => {
      const res = await apiRequest('/api/auth/signup', {
        method: 'POST',
        body: { name, email, password },
        auth: false,
      });
      return { token: res.token, user: normalizeUser(res.user), bootstrap: normalizeBootstrap(res.bootstrap) };
    },
    login: async ({ email, password }) => {
      const res = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { email, password },
        auth: false,
      });
      return { token: res.token, user: normalizeUser(res.user), bootstrap: normalizeBootstrap(res.bootstrap) };
    },
    oauth: async ({ provider, name, email }) => {
      const res = await apiRequest('/api/auth/oauth', {
        method: 'POST',
        body: {
          provider: String(provider || 'google').toLowerCase(),
          name,
          email,
        },
        auth: false,
      });
      return { token: res.token, user: normalizeUser(res.user), bootstrap: normalizeBootstrap(res.bootstrap) };
    },
    logout: () => apiRequest('/api/auth/logout', { method: 'POST' }),
    me: async () => {
      const res = await apiRequest('/api/auth/me');
      return { user: normalizeUser(res.user) };
    },
    sessions: async () => {
      const res = await apiRequest('/api/auth/sessions');
      return Array.isArray(res)
        ? res.map((s) => ({
            id: s.id,
            deviceLabel: s.device_label || 'Web Browser',
            createdAt: formatDateTime(s.created_at),
            expiresAt: formatDateTime(s.expires_at),
            isCurrent: Boolean(s.is_current),
          }))
        : [];
    },
    revokeSession: (sessionId) =>
      apiRequest(`/api/auth/sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE' }),
    logoutAll: () => apiRequest('/api/auth/logout-all', { method: 'POST' }),
    changePassword: ({ currentPassword, newPassword }) =>
      apiRequest('/api/auth/change-password', {
        method: 'POST',
        body: { current_password: currentPassword, new_password: newPassword },
      }),
  },

  profile: {
    get: async () => normalizeUser(await apiRequest('/api/profile')),
    update: async (data) =>
      normalizeUser(
        await apiRequest('/api/profile', {
          method: 'PATCH',
          body: {
            name: data.name,
            initials: data.initials,
            avatar_color: data.avatarColor || data.avatar_color,
          },
        })
      ),
  },

  personalization: {
    get: async () => normalizePersonalization(await apiRequest('/api/personalization')),
    update: async (data) =>
      normalizePersonalization(
        await apiRequest('/api/personalization', {
          method: 'PATCH',
          body: {
            custom_instructions: combineInstructions(data),
            memory_enabled: Boolean(data.memoryEnabled),
          },
        })
      ),
  },

  settings: {
    get: async () => normalizeSettings(await apiRequest('/api/settings')),
    update: async (data) =>
      normalizeSettings(
        await apiRequest('/api/settings', {
          method: 'PATCH',
          body: {
            theme: data.theme,
            language: data.language,
            voice: data.voice,
          },
        })
      ),
  },

  projects: {
    list: async () => (await apiRequest('/api/projects')).map(normalizeProject),
    create: async (name) =>
      normalizeProject(await apiRequest('/api/projects', { method: 'POST', body: { name } })),
    update: async (id, data) =>
      normalizeProject(await apiRequest(`/api/projects/${id}`, { method: 'PATCH', body: data })),
    remove: (id) => apiRequest(`/api/projects/${id}`, { method: 'DELETE' }),
  },

  chats: {
    list: async (params = {}) => {
      const qs = new URLSearchParams();
      if (params.q) qs.set('q', params.q);
      if (params.projectId) qs.set('project_id', params.projectId);
      const suffix = qs.toString() ? `?${qs.toString()}` : '';
      return (await apiRequest(`/api/chats${suffix}`)).map(normalizeChat);
    },
    create: async (data = {}) =>
      normalizeChat(
        await apiRequest('/api/chats', {
          method: 'POST',
          body: {
            title: data.title,
            project_id: data.projectId ?? data.project_id ?? null,
            mode: data.mode || 'standard',
          },
        })
      ),
    update: async (id, data = {}) =>
      normalizeChat(
        await apiRequest(`/api/chats/${id}`, {
          method: 'PATCH',
          body: {
            ...(data.title !== undefined ? { title: data.title } : {}),
            ...(data.pinned !== undefined ? { pinned: data.pinned } : {}),
            ...(data.projectId !== undefined ? { project_id: data.projectId } : {}),
            ...(data.mode !== undefined ? { mode: data.mode } : {}),
          },
        })
      ),
    remove: (id) => apiRequest(`/api/chats/${id}`, { method: 'DELETE' }),
    togglePin: async (id) =>
      normalizeChat(await apiRequest(`/api/chats/${id}/toggle-pin`, { method: 'POST' })),
    sendMessage: async (chatId, { content, mode = 'standard', attachments, tools, project, timezone: tzOverride }) => {
      const timezone = tzOverride || (() => {
        try {
          return Intl.DateTimeFormat().resolvedOptions().timeZone;
        } catch {
          return undefined;
        }
      })();
      const safeAttachments = Array.isArray(attachments)
        ? attachments.map((a) => ({
            id: String(a.id),
            name: String(a.name),
            kind: String(a.kind || 'file'),
            size: a.size ? String(a.size) : undefined,
            icon: a.icon ? String(a.icon) : undefined,
            url:
              a.url && (a.url.startsWith('/media/') || a.url.startsWith('/src/assets/') || /^https?:\/\//i.test(a.url))
                ? a.url
                : undefined,
          }))
        : undefined;
      const safeTools = Array.isArray(tools)
        ? tools.map((t) => ({
            id: String(t.id),
            title: t.title ? String(t.title) : undefined,
            pillLabel: t.pillLabel ? String(t.pillLabel) : undefined,
            icon: t.icon ? String(t.icon) : undefined,
            accent: t.accent ? String(t.accent) : undefined,
          }))
        : undefined;
      const safeProject = project
        ? { id: String(project.id), name: String(project.name), icon: project.icon ? String(project.icon) : undefined }
        : undefined;

      const res = await apiRequest(`/api/chats/${chatId}/messages`, {
        method: 'POST',
        body: {
          content,
          mode,
          ...(timezone ? { timezone } : {}),
          ...(safeAttachments && safeAttachments.length > 0 ? { attachments: safeAttachments } : {}),
          ...(safeTools && safeTools.length > 0 ? { tools: safeTools } : {}),
          ...(safeProject ? { project: safeProject } : {}),
        },
      });
      return {
        chat: normalizeChat(res.chat),
        userMessage: normalizeMessage(res.user_message),
        assistantMessage: normalizeMessage(res.assistant_message),
      };
    },
    quickChat: async ({ message, mode = 'standard', projectId = null, attachments, tools, project, timezone: tzOverride }) => {
      const timezone = tzOverride || (() => {
        try {
          return Intl.DateTimeFormat().resolvedOptions().timeZone;
        } catch {
          return undefined;
        }
      })();
      const safeAttachments = Array.isArray(attachments)
        ? attachments.map((a) => ({
            id: String(a.id),
            name: String(a.name),
            kind: String(a.kind || 'file'),
            size: a.size ? String(a.size) : undefined,
            icon: a.icon ? String(a.icon) : undefined,
            url:
              a.url && (a.url.startsWith('/media/') || a.url.startsWith('/src/assets/') || /^https?:\/\//i.test(a.url))
                ? a.url
                : undefined,
          }))
        : undefined;
      const safeTools = Array.isArray(tools)
        ? tools.map((t) => ({
            id: String(t.id),
            title: t.title ? String(t.title) : undefined,
            pillLabel: t.pillLabel ? String(t.pillLabel) : undefined,
            icon: t.icon ? String(t.icon) : undefined,
            accent: t.accent ? String(t.accent) : undefined,
          }))
        : undefined;
      const safeProject = project
        ? { id: String(project.id), name: String(project.name), icon: project.icon ? String(project.icon) : undefined }
        : undefined;

      return normalizeChat(
        await apiRequest('/api/chat', {
          method: 'POST',
          body: {
            message,
            mode,
            project_id: projectId,
            ...(timezone ? { timezone } : {}),
            ...(safeAttachments && safeAttachments.length > 0 ? { attachments: safeAttachments } : {}),
            ...(safeTools && safeTools.length > 0 ? { tools: safeTools } : {}),
            ...(safeProject ? { project: safeProject } : {}),
          },
        })
      );
    },
    streamGuestChat: async ({ message, mode = 'standard', history = [], tools, timezone: tzOverride, onStart, onDelta }) => {
      const timezone = tzOverride || (() => {
        try {
          return Intl.DateTimeFormat().resolvedOptions().timeZone;
        } catch {
          return undefined;
        }
      })();
      const safeTools = Array.isArray(tools)
        ? tools.map((t) => ({
            id: String(t.id),
            title: t.title ? String(t.title) : undefined,
            pillLabel: t.pillLabel ? String(t.pillLabel) : undefined,
            icon: t.icon ? String(t.icon) : undefined,
            accent: t.accent ? String(t.accent) : undefined,
          }))
        : undefined;
      const safeHistory = Array.isArray(history)
        ? history
            .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content)
            .slice(-10)
            .map((m) => ({ role: m.role, content: String(m.content).slice(0, 4000) }))
        : [];

      const response = await fetch(`${API_BASE}/api/chat/guest/stream`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
        body: JSON.stringify({
          message,
          mode,
          history: safeHistory,
          ...(timezone ? { timezone } : {}),
          ...(safeTools && safeTools.length > 0 ? { tools: safeTools } : {}),
        }),
      });
      if (!response.ok || !response.body) {
        const errData = await response.json().catch(() => null);
        throw new Error(extractErrorMessage(errData, `Stream failed (${response.status})`));
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let donePayload = null;
      const processChunk = (chunk) => {
        let eventName = 'message';
        let dataLine = '';
        for (const line of chunk.split('\n')) {
          if (line.startsWith('event:')) eventName = line.slice(6).trim();
          else if (line.startsWith('data:')) dataLine += line.slice(5).trim();
        }
        if (!dataLine) return;
        let payload;
        try {
          payload = JSON.parse(dataLine);
        } catch {
          return;
        }
        if (eventName === 'start') onStart?.({ chatId: payload.chat_id, userMessage: normalizeMessage(payload.user_message) });
        else if (eventName === 'delta' && payload.text) onDelta?.(payload.text);
        else if (eventName === 'done') donePayload = payload;
        else if (eventName === 'error') throw new Error(payload.error || 'Streaming reply failed.');
      };
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
        const parts = buffer.split('\n\n');
        buffer = parts.pop() || '';
        for (const chunk of parts) processChunk(chunk);
      }
      if (buffer.trim()) processChunk(buffer);
      if (!donePayload) throw new Error('Stream ended before completion.');
      return {
        chat: normalizeChat(donePayload.chat),
        userMessage: normalizeMessage(donePayload.user_message),
        assistantMessage: normalizeMessage(donePayload.assistant_message),
      };
    },
    streamQuickChat: async ({ message, mode = 'standard', projectId = null, attachments, tools, project, timezone: tzOverride, onStart, onDelta }) => {
      const timezone = tzOverride || (() => {
        try {
          return Intl.DateTimeFormat().resolvedOptions().timeZone;
        } catch {
          return undefined;
        }
      })();
      const safeAttachments = Array.isArray(attachments)
        ? attachments.map((a) => ({
            id: String(a.id),
            name: String(a.name),
            kind: String(a.kind || 'file'),
            size: a.size ? String(a.size) : undefined,
            icon: a.icon ? String(a.icon) : undefined,
            url:
              a.url && (a.url.startsWith('/media/') || a.url.startsWith('/src/assets/') || /^https?:\/\//i.test(a.url))
                ? a.url
                : undefined,
          }))
        : undefined;
      const safeTools = Array.isArray(tools)
        ? tools.map((t) => ({
            id: String(t.id),
            title: t.title ? String(t.title) : undefined,
            pillLabel: t.pillLabel ? String(t.pillLabel) : undefined,
            icon: t.icon ? String(t.icon) : undefined,
            accent: t.accent ? String(t.accent) : undefined,
          }))
        : undefined;
      const safeProject = project
        ? { id: String(project.id), name: String(project.name), icon: project.icon ? String(project.icon) : undefined }
        : undefined;

      const finalHeaders = { 'Content-Type': 'application/json', Accept: 'text/event-stream' };
      if (authToken) finalHeaders.Authorization = `Bearer ${authToken}`;
      const response = await fetch(`${API_BASE}/api/chat/stream`, {
        method: 'POST',
        credentials: 'include',
        headers: finalHeaders,
        body: JSON.stringify({
          message,
          mode,
          project_id: projectId,
          ...(timezone ? { timezone } : {}),
          ...(safeAttachments && safeAttachments.length > 0 ? { attachments: safeAttachments } : {}),
          ...(safeTools && safeTools.length > 0 ? { tools: safeTools } : {}),
          ...(safeProject ? { project: safeProject } : {}),
        }),
      });
      if (!response.ok || !response.body) {
        const errData = await response.json().catch(() => null);
        throw new Error(extractErrorMessage(errData, `Stream failed (${response.status})`));
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let donePayload = null;
      const processChunk = (chunk) => {
        let eventName = 'message';
        let dataLine = '';
        for (const line of chunk.split('\n')) {
          if (line.startsWith('event:')) eventName = line.slice(6).trim();
          else if (line.startsWith('data:')) dataLine += line.slice(5).trim();
        }
        if (!dataLine) return;
        let payload;
        try {
          payload = JSON.parse(dataLine);
        } catch {
          return;
        }
        if (eventName === 'start') onStart?.({ chatId: payload.chat_id, userMessage: normalizeMessage(payload.user_message) });
        else if (eventName === 'delta' && payload.text) onDelta?.(payload.text);
        else if (eventName === 'done') donePayload = payload;
        else if (eventName === 'error') throw new Error(payload.error || 'Streaming reply failed.');
      };
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
        const parts = buffer.split('\n\n');
        buffer = parts.pop() || '';
        for (const chunk of parts) processChunk(chunk);
      }
      if (buffer.trim()) processChunk(buffer);
      if (!donePayload) throw new Error('Stream ended before completion.');
      return {
        chat: normalizeChat(donePayload.chat),
        userMessage: normalizeMessage(donePayload.user_message),
        assistantMessage: normalizeMessage(donePayload.assistant_message),
      };
    },
    streamMessage: async (chatId, { content, mode = 'standard', attachments, tools, project, timezone: tzOverride, onStart, onDelta }) => {
      const timezone = tzOverride || (() => {
        try {
          return Intl.DateTimeFormat().resolvedOptions().timeZone;
        } catch {
          return undefined;
        }
      })();
      const safeAttachments = Array.isArray(attachments)
        ? attachments.map((a) => ({
            id: String(a.id),
            name: String(a.name),
            kind: String(a.kind || 'file'),
            size: a.size ? String(a.size) : undefined,
            icon: a.icon ? String(a.icon) : undefined,
            url:
              a.url && (a.url.startsWith('/media/') || a.url.startsWith('/src/assets/') || /^https?:\/\//i.test(a.url))
                ? a.url
                : undefined,
          }))
        : undefined;
      const safeTools = Array.isArray(tools)
        ? tools.map((t) => ({
            id: String(t.id),
            title: t.title ? String(t.title) : undefined,
            pillLabel: t.pillLabel ? String(t.pillLabel) : undefined,
            icon: t.icon ? String(t.icon) : undefined,
            accent: t.accent ? String(t.accent) : undefined,
          }))
        : undefined;
      const safeProject = project
        ? { id: String(project.id), name: String(project.name), icon: project.icon ? String(project.icon) : undefined }
        : undefined;

      const finalHeaders = { 'Content-Type': 'application/json', Accept: 'text/event-stream' };
      if (authToken) finalHeaders.Authorization = `Bearer ${authToken}`;
      const response = await fetch(`${API_BASE}/api/chats/${chatId}/messages/stream`, {
        method: 'POST',
        credentials: 'include',
        headers: finalHeaders,
        body: JSON.stringify({
          content,
          mode,
          ...(timezone ? { timezone } : {}),
          ...(safeAttachments && safeAttachments.length > 0 ? { attachments: safeAttachments } : {}),
          ...(safeTools && safeTools.length > 0 ? { tools: safeTools } : {}),
          ...(safeProject ? { project: safeProject } : {}),
        }),
      });
      if (!response.ok || !response.body) {
        const errData = await response.json().catch(() => null);
        throw new Error(extractErrorMessage(errData, `Stream failed (${response.status})`));
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let donePayload = null;
      const processChunk = (chunk) => {
        let eventName = 'message';
        let dataLine = '';
        for (const line of chunk.split('\n')) {
          if (line.startsWith('event:')) eventName = line.slice(6).trim();
          else if (line.startsWith('data:')) dataLine += line.slice(5).trim();
        }
        if (!dataLine) return;
        let payload;
        try {
          payload = JSON.parse(dataLine);
        } catch {
          return;
        }
        if (eventName === 'start') onStart?.({ chatId: payload.chat_id, userMessage: normalizeMessage(payload.user_message) });
        else if (eventName === 'delta' && payload.text) onDelta?.(payload.text);
        else if (eventName === 'done') donePayload = payload;
        else if (eventName === 'error') throw new Error(payload.error || 'Streaming reply failed.');
      };
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
        const parts = buffer.split('\n\n');
        buffer = parts.pop() || '';
        for (const chunk of parts) processChunk(chunk);
      }
      if (buffer.trim()) processChunk(buffer);
      if (!donePayload) throw new Error('Stream ended before completion.');
      return {
        chat: normalizeChat(donePayload.chat),
        userMessage: normalizeMessage(donePayload.user_message),
        assistantMessage: normalizeMessage(donePayload.assistant_message),
      };
    },
    clearAll: () => apiRequest('/api/chats/clear', { method: 'DELETE' }),
    exportJson: async () => {
      const response = await fetch(`${API_BASE}/api/chats/export`, {
        credentials: 'include',
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
      });
      if (!response.ok) {
        throw new Error(`Export failed (${response.status})`);
      }
      return response.blob();
    },
  },

  images: {
    list: async () => {
      const raw = await apiRequest('/api/images');
      return Array.isArray(raw)
        ? raw.map((item) => ({
            id: item.id,
            kind: item.kind,
            url: item.url || '',
            prompt: item.title || item.caption || 'Generated visual',
            caption: item.caption || '',
            conceptGraphic: item.concept_graphic || null,
          }))
        : [];
    },
  },

  media: {
    generateImage: (prompt) =>
      apiRequest('/api/media/image', { method: 'POST', body: { prompt } }),
    generateVideo: ({ prompt, aspectRatio = '16:9' }) =>
      apiRequest('/api/media/video', { method: 'POST', body: { prompt, aspect_ratio: aspectRatio } }),
  },

  plugins: {
    list: async () => (await apiRequest('/api/plugins')).map(normalizePlugin),
    toggle: async (pluginId) =>
      normalizePlugin(await apiRequest(`/api/plugins/${pluginId}/toggle`, { method: 'POST' })),
  },

  library: {
    list: async (q = '') =>
      (await apiRequest(`/api/library${q ? `?q=${encodeURIComponent(q)}` : ''}`)).map(
        normalizeLibraryFile
      ),
    upload: async (file) => {
      const formData = new FormData();
      formData.append('file', file);
      return normalizeLibraryFile(await apiRequest('/api/library', { method: 'POST', body: formData }));
    },
    createDoc: async ({ name, content = '', notes = '' }) =>
      normalizeLibraryFile(
        await apiRequest('/api/library/docs', {
          method: 'POST',
          body: { name, content, notes },
        })
      ),
    getContent: async (fileId) => {
      const res = await apiRequest(`/api/library/${encodeURIComponent(fileId)}/content`);
      return {
        file: normalizeLibraryFile(res.file),
        content: res.content || '',
      };
    },
    update: async (fileId, { name, notes, content }) =>
      normalizeLibraryFile(
        await apiRequest(`/api/library/${encodeURIComponent(fileId)}`, {
          method: 'PATCH',
          body: {
            ...(name !== undefined ? { name } : {}),
            ...(notes !== undefined ? { notes } : {}),
            ...(content !== undefined ? { content } : {}),
          },
        })
      ),
    remove: (fileId) => apiRequest(`/api/library/${fileId}`, { method: 'DELETE' }),
  },

  plans: {
    list: () => apiRequest('/api/plans', { auth: false }),
  },

  payments: {
    config: () => apiRequest('/api/payments/config', { auth: false }),
    createOrder: async ({ planId, billingCycle = 'monthly' }) => {
      const res = await apiRequest('/api/payments/create-order', {
        method: 'POST',
        body: {
          plan_id: String(planId || 'pro').toLowerCase(),
          billing_cycle: billingCycle,
        },
      });
      return {
        orderId: res.order.razorpay_order_id,
        keyId: res.key_id,
        testPaymentId: res.simulated_payment_id,
        testSignature: res.simulated_signature,
        testMode: res.test_mode,
        order: res.order,
      };
    },
    verify: async ({ orderId, paymentId, signature, method }) => {
      const res = await apiRequest('/api/payments/verify', {
        method: 'POST',
        body: {
          razorpay_order_id: orderId,
          razorpay_payment_id: paymentId,
          razorpay_signature: signature,
          ...(method ? { method } : {}),
        },
      });
      return {
        receipt: normalizePayment(res.receipt, method),
        user: normalizeUser(res.user),
      };
    },
    selectFreePlan: async () => {
      const res = await apiRequest('/api/payments/select-plan', {
        method: 'POST',
        body: { plan_id: 'normal' },
      });
      return { ok: true, user: normalizeUser(res.user) };
    },
    history: async () =>
      (await apiRequest('/api/payments/history')).map((p) => normalizePayment(p)),
  },

  feedback: {
    list: async () => (await apiRequest('/api/feedback')).map(normalizeFeedback),
    submit: async ({ name, email, category, rating, subject, message }) => {
      const mappedCategory = FEEDBACK_CAT_MAP[category] || 'general';
      const res = await apiRequest('/api/feedback', {
        method: 'POST',
        body: {
          ...(name ? { name } : {}),
          ...(email ? { email } : {}),
          category: mappedCategory,
          rating: Number(rating) || 5,
          ...(subject && subject.trim() ? { subject: subject.trim() } : {}),
          message: message.trim(),
        },
      });
      return normalizeFeedback(res);
    },
    clear: () => apiRequest('/api/feedback/clear', { method: 'DELETE' }),
  },
};
