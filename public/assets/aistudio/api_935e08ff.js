const TOKEN_KEY = 'mygpt_auth_token';
const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

export function getAuthToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setAuthToken(token) {
  try {
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function hasAuthToken() {
  return Boolean(getAuthToken());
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

async function apiRequest(path, { method = 'GET', body, auth = true, headers = {} } = {}) {
  const finalHeaders = { Accept: 'application/json', ...headers };
  const token = getAuthToken();
  if (auth && token) {
    finalHeaders.Authorization = `Bearer ${token}`;
  }

  let payload = body;
  if (body !== undefined && !(body instanceof FormData)) {
    finalHeaders['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  const response = await fetch(`${API_BASE}${path}`, {
    method,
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
  health: () => apiRequest('/api/health/', { auth: false }),
  bootstrap: () => apiRequest('/api/bootstrap/'),

  auth: {
    signup: ({ name, email, password }) =>
      apiRequest('/api/auth/signup/', {
        method: 'POST',
        body: { name, email, password },
        auth: false,
      }),
    login: ({ email, password }) =>
      apiRequest('/api/auth/login/', {
        method: 'POST',
        body: { email, password },
        auth: false,
      }),
    oauth: ({ provider, name, email }) =>
      apiRequest('/api/auth/oauth/', {
        method: 'POST',
        body: { provider, name, email },
        auth: false,
      }),
    logout: () => apiRequest('/api/auth/logout/', { method: 'POST' }),
    me: () => apiRequest('/api/auth/me/'),
  },

  profile: {
    get: () => apiRequest('/api/profile/'),
    update: (data) => apiRequest('/api/profile/', { method: 'PATCH', body: data }),
  },

  personalization: {
    get: () => apiRequest('/api/personalization/'),
    update: (data) => apiRequest('/api/personalization/', { method: 'PATCH', body: data }),
  },

  settings: {
    get: () => apiRequest('/api/settings/'),
    update: (data) => apiRequest('/api/settings/', { method: 'PATCH', body: data }),
  },

  projects: {
    list: () => apiRequest('/api/projects/'),
    create: (name) => apiRequest('/api/projects/', { method: 'POST', body: { name } }),
    update: (id, data) => apiRequest(`/api/projects/${id}/`, { method: 'PATCH', body: data }),
    remove: (id) => apiRequest(`/api/projects/${id}/`, { method: 'DELETE' }),
  },

  chats: {
    list: (params = {}) => {
      const qs = new URLSearchParams();
      if (params.q) qs.set('q', params.q);
      if (params.projectId) qs.set('project_id', params.projectId);
      const suffix = qs.toString() ? `?${qs.toString()}` : '';
      return apiRequest(`/api/chats/${suffix}`);
    },
    create: (data) => apiRequest('/api/chats/', { method: 'POST', body: data }),
    update: (id, data) => apiRequest(`/api/chats/${id}/`, { method: 'PATCH', body: data }),
    remove: (id) => apiRequest(`/api/chats/${id}/`, { method: 'DELETE' }),
    togglePin: (id) => apiRequest(`/api/chats/${id}/toggle-pin/`, { method: 'POST' }),
    sendMessage: (chatId, payload) =>
      apiRequest(`/api/chats/${chatId}/messages/`, { method: 'POST', body: payload }),
    quickChat: (payload) => apiRequest('/api/chat/', { method: 'POST', body: payload }),
    clearAll: () => apiRequest('/api/chats/clear/', { method: 'DELETE' }),
    exportJson: async () => {
      const token = getAuthToken();
      const response = await fetch(`${API_BASE}/api/chats/export/`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!response.ok) {
        throw new Error(`Export failed (${response.status})`);
      }
      return response.blob();
    },
  },

  images: {
    list: () => apiRequest('/api/images/'),
  },

  plugins: {
    list: () => apiRequest('/api/plugins/'),
    toggle: (pluginId) => apiRequest(`/api/plugins/${pluginId}/toggle/`, { method: 'POST' }),
  },

  library: {
    list: (q = '') => apiRequest(`/api/library/${q ? `?q=${encodeURIComponent(q)}` : ''}`),
    upload: (file) => {
      const formData = new FormData();
      formData.append('file', file);
      return apiRequest('/api/library/', { method: 'POST', body: formData });
    },
    remove: (fileId) => apiRequest(`/api/library/${fileId}/`, { method: 'DELETE' }),
  },

  plans: {
    list: () => apiRequest('/api/plans/', { auth: false }),
  },

  payments: {
    createOrder: ({ planId, currency, phone }) =>
      apiRequest('/api/payments/create-order/', {
        method: 'POST',
        body: { planId, currency, phone },
      }),
    verify: (payload) =>
      apiRequest('/api/payments/verify/', { method: 'POST', body: payload }),
    selectFreePlan: (planId = 'Normal') =>
      apiRequest('/api/payments/select-plan/', { method: 'POST', body: { planId } }),
    history: () => apiRequest('/api/payments/history/'),
  },

  feedback: {
    list: () => apiRequest('/api/feedback/'),
    submit: (payload) =>
      apiRequest('/api/feedback/', { method: 'POST', body: payload }),
    clear: () => apiRequest('/api/feedback/clear/', { method: 'DELETE' }),
  },
};
