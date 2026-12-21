import { useEffect, useMemo, useState } from 'react';
import { LIBRARY_FILES, PRICING_PLANS } from '../data/mockData';
import RazorpayCheckoutModal from './RazorpayCheckoutModal';
import MyGPTLogo from './MyGPTLogo';
import { ConceptGraphicSvg } from './MessageBubble';
import { api } from '../services/api.js';

const AVATAR_COLORS = ['#E54D42', '#7C3AED', '#2563EB', '#059669', '#D97706', '#DB2777'];

const SHORTCUT_GROUPS = [
  {
    group: 'Composer & Media',
    items: [
      { label: 'Upload photos, videos & files', keys: ['Ctrl', 'U'] },
      { label: 'Toggle Thinking mode', keys: ['Alt', 'T'] },
      { label: 'Send message', keys: ['Enter'] },
      { label: 'Insert new line', keys: ['Shift', 'Enter'] },
    ],
  },
  {
    group: 'Navigation & History',
    items: [
      { label: 'Start a new chat', keys: ['Ctrl', 'Shift', 'O'] },
      { label: 'Toggle sidebar (open / mini-rail)', keys: ['Ctrl', 'Shift', 'S'] },
      { label: 'Search chat history', keys: ['Ctrl', 'K'] },
    ],
  },
  {
    group: 'General',
    items: [
      { label: 'Open keyboard shortcuts', keys: ['Ctrl', '/'] },
      { label: 'Close active menu or dialog', keys: ['Esc'] },
    ],
  },
];

const HELP_ARTICLES = [
  {
    id: 'faq-media',
    q: 'How do I attach photos, videos, files, or draw a sketch?',
    a: 'Click the + icon in the search bar (or press Ctrl+U), or open More in the sidebar. You can upload images, videos, and documents, attach from Library, add browser tabs, or draw directly on the Sketch canvas.',
  },
  {
    id: 'faq-tools',
    q: 'How do Thinking, Web Search, Deep Research, and Create Image work?',
    a: 'Toggle any tool from the + menu, the sidebar More drawer, or the Think pill in the search bar. Active tools appear as removable pills inside the search bar and guide the backend AI model.',
  },
  {
    id: 'faq-voice',
    q: 'How do I use Voice-to-Text in the search bar?',
    a: 'Click the microphone icon inside the search bar to stream live speech-to-text dictation directly into your prompt, or click the Voice button when the bar is empty to launch Voice Mode.',
  },
  {
    id: 'faq-history',
    q: 'How do I search, pin, rename, or delete chat history?',
    a: 'Use the Search history input in the sidebar (or press Ctrl+K). Hover over any chat to Pin, Rename inline, or Delete. Conversations are saved automatically on the server.',
  },
  {
    id: 'faq-plans',
    q: 'How do Normal, Pro, and Ultra plans & Razorpay checkout work?',
    a: 'Open Try Plus from the header or profile menu to compare Normal, Pro, and Ultra tiers. Paid plans use the built-in Razorpay test checkout with server-side HMAC-SHA256 verification and receipts.',
  },
];

const RELEASE_NOTES = [
  {
    version: 'v1.4',
    date: 'Dec 2026',
    title: 'Live Multi-Provider Free LLM Backend',
    highlights: [
      'Connected React frontend directly to the full-stack API with server-side Gemini Helium, Groq, OpenRouter, and OpenAI routing.',
      'Added real web search source citations and structured vector concept graphics for Create Image mode.',
      'Kept session tokens in memory with scrypt password hashing and HMAC-SHA256 payment verification.',
    ],
  },
  {
    version: 'v1.3',
    date: 'Dec 2026',
    title: 'Razorpay Checkout, Plans & Help Suite',
    highlights: [
      'Added Normal, Pro, and Ultra subscription tiers.',
      'Integrated Razorpay-style test payment gateway with UPI/QR, Cards, Netbanking, Wallets & receipts.',
      'Upgraded Keyboard Shortcuts, searchable Help Center FAQ, and Release Notes.',
    ],
  },
  {
    version: 'v1.2',
    date: 'Dec 2026',
    title: 'Auth, Sidebar Mini-Rail & Custom MyGPT Logo',
    highlights: [
      'Added Log in / Sign up modal (horizontal on desktop, vertical on tablet/mobile) with Google, Microsoft & Apple sign-in.',
      'Added collapsed 58px sidebar mini-rail and User Profile popover menu.',
      'Created custom MyGPT prism SVG logo and browser tab favicon.',
    ],
  },
];

function computeInitials(name) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function ProfileModal({ user, onSave, onClose }) {
  const [name, setName] = useState(user.name);
  const [email] = useState(user.email);
  const [avatarColor, setAvatarColor] = useState(user.avatarColor);

  const handleSubmit = (e) => {
    e.preventDefault();
    const cleanName = name.trim() || user.name;
    onSave({
      ...user,
      name: cleanName,
      initials: computeInitials(cleanName),
      email,
      avatarColor,
    });
    onClose();
  };

  return (
    <div className="composer-modal-backdrop" onClick={onClose}>
      <div
        className="composer-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Profile"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="composer-modal-header">
          <div className="composer-modal-title">
            <i className="bi bi-person-circle" aria-hidden="true" />
            <span>Profile</span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <i className="bi bi-x-lg" aria-hidden="true" />
          </button>
        </div>

        <form className="modal-form" onSubmit={handleSubmit}>
          <div className="profile-avatar-preview-row">
            <div
              className="user-avatar-initials large"
              style={{ backgroundColor: avatarColor }}
            >
              {computeInitials(name)}
            </div>
            <div className="sketch-colors">
              {AVATAR_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`sketch-color-dot ${avatarColor === c ? 'active' : ''}`}
                  style={{ backgroundColor: c }}
                  onClick={() => setAvatarColor(c)}
                  aria-label={`Select avatar color ${c}`}
                />
              ))}
            </div>
          </div>

          <label className="modal-field">
            <span>Display name</span>
            <input
              type="text"
              className="modal-text-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </label>

          <label className="modal-field">
            <span>Email</span>
            <input
              type="email"
              className="modal-text-input"
              value={email}
              readOnly
            />
          </label>

          <div className="modal-readonly-row">
            <span>Plan</span>
            <span className="plan-badge">{user.plan}</span>
          </div>

          <div className="composer-modal-footer">
            <button type="button" className="modal-secondary-btn" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="modal-primary-btn">
              Save profile
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function PersonalizationModal({ personalization, onSave, onClose }) {
  const [aboutYou, setAboutYou] = useState(personalization.aboutYou);
  const [responseStyle, setResponseStyle] = useState(personalization.responseStyle);
  const [memoryEnabled, setMemoryEnabled] = useState(personalization.memoryEnabled);

  const handleSubmit = (e) => {
    e.preventDefault();
    onSave({ aboutYou, responseStyle, memoryEnabled });
    onClose();
  };

  return (
    <div className="composer-modal-backdrop" onClick={onClose}>
      <div
        className="composer-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Personalization"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="composer-modal-header">
          <div className="composer-modal-title">
            <i className="bi bi-clock-history" aria-hidden="true" />
            <span>Personalization</span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <i className="bi bi-x-lg" aria-hidden="true" />
          </button>
        </div>

        <form className="modal-form" onSubmit={handleSubmit}>
          <label className="modal-field">
            <span>What would you like MyGPT to know about you?</span>
            <textarea
              className="modal-textarea"
              rows={3}
              value={aboutYou}
              onChange={(e) => setAboutYou(e.target.value)}
              placeholder="Role, goals, tech stack..."
            />
          </label>

          <label className="modal-field">
            <span>How would you like MyGPT to respond?</span>
            <textarea
              className="modal-textarea"
              rows={3}
              value={responseStyle}
              onChange={(e) => setResponseStyle(e.target.value)}
              placeholder="Tone, formatting, length..."
            />
          </label>

          <label className="modal-toggle-row">
            <div>
              <div className="modal-toggle-title">Reference saved memories</div>
              <div className="modal-toggle-sub">
                Let MyGPT remember preferences across chats
              </div>
            </div>
            <input
              type="checkbox"
              checked={memoryEnabled}
              onChange={(e) => setMemoryEnabled(e.target.checked)}
            />
          </label>

          <div className="composer-modal-footer">
            <button type="button" className="modal-secondary-btn" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="modal-primary-btn">
              Save instructions
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function downloadReceiptTxt(receipt) {
  if (!receipt) return;
  const lines = [
    'MyGPT Payment Receipt',
    '---------------------',
    `Receipt No: ${receipt.receiptNo || 'N/A'}`,
    `Payment ID: ${receipt.paymentId}`,
    `Order ID:   ${receipt.orderId || 'N/A'}`,
    `Plan:       ${receipt.planName} (${receipt.billingCycle === 'annual' ? 'Annual' : 'Monthly'})`,
    `Method:     ${receipt.method}`,
    `Amount:     ${receipt.amount}`,
    `Date:       ${receipt.date}`,
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `mygpt-receipt-${receipt.paymentId}.txt`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function SettingsModal({
  user,
  isAuthenticated = false,
  settings,
  onUpdateSettings,
  onClearChats,
  onExportChats,
  onRevokeCurrentSession,
  onClose,
}) {
  const [tab, setTab] = useState('general');
  const [sessions, setSessions] = useState([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [securityMsg, setSecurityMsg] = useState({ text: '', type: 'info' });
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [pwSubmitting, setPwSubmitting] = useState(false);

  const loadSessions = async () => {
    if (!isAuthenticated) return;
    setSessionsLoading(true);
    try {
      const list = await api.auth.sessions();
      setSessions(list);
    } catch (err) {
      setSecurityMsg({ text: err?.message || 'Could not load active sessions.', type: 'error' });
    } finally {
      setSessionsLoading(false);
    }
  };

  useEffect(() => {
    if (tab === 'security' && isAuthenticated) {
      loadSessions();
    }
  }, [tab, isAuthenticated]);

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setSecurityMsg({ text: '', type: 'info' });
    if (newPassword.length < 8) {
      setSecurityMsg({ text: 'New password must be at least 8 characters.', type: 'error' });
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setSecurityMsg({ text: 'New passwords do not match.', type: 'error' });
      return;
    }
    setPwSubmitting(true);
    try {
      await api.auth.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setSecurityMsg({ text: 'Password updated successfully.', type: 'success' });
    } catch (err) {
      setSecurityMsg({ text: err?.message || 'Could not update password.', type: 'error' });
    } finally {
      setPwSubmitting(false);
    }
  };

  const handleRevokeSession = async (session) => {
    try {
      await api.auth.revokeSession(session.id);
      if (session.isCurrent && onRevokeCurrentSession) {
        onRevokeCurrentSession();
        return;
      }
      setSessions((prev) => prev.filter((s) => s.id !== session.id));
      setSecurityMsg({ text: 'Session revoked.', type: 'success' });
    } catch (err) {
      setSecurityMsg({ text: err?.message || 'Could not revoke session.', type: 'error' });
    }
  };

  const handleLogoutAllOthers = async () => {
    try {
      await api.auth.logoutAll();
      await loadSessions();
      setSecurityMsg({ text: 'Signed out of all other devices.', type: 'success' });
    } catch (err) {
      setSecurityMsg({ text: err?.message || 'Could not sign out other devices.', type: 'error' });
    }
  };

  const isEmailAuth = (user?.authProvider || 'Email').toLowerCase() === 'email';

  return (
    <div className="composer-modal-backdrop" onClick={onClose}>
      <div
        className="composer-modal settings-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="composer-modal-header">
          <div className="composer-modal-title">
            <i className="bi bi-gear" aria-hidden="true" />
            <span>Settings</span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <i className="bi bi-x-lg" aria-hidden="true" />
          </button>
        </div>

        <div className="settings-tabs">
          <button
            type="button"
            className={`settings-tab-btn ${tab === 'general' ? 'active' : ''}`}
            onClick={() => setTab('general')}
          >
            <i className="bi bi-sliders" aria-hidden="true" />
            General
          </button>
          <button
            type="button"
            className={`settings-tab-btn ${tab === 'security' ? 'active' : ''}`}
            onClick={() => setTab('security')}
          >
            <i className="bi bi-shield-lock" aria-hidden="true" />
            Security &amp; Sessions
          </button>
          <button
            type="button"
            className={`settings-tab-btn ${tab === 'data' ? 'active' : ''}`}
            onClick={() => setTab('data')}
          >
            <i className="bi bi-database" aria-hidden="true" />
            Data controls
          </button>
        </div>

        {tab === 'general' && (
          <div className="modal-form">
            <div className="modal-readonly-row">
              <span>Theme</span>
              <select
                className="modal-select"
                value={settings.theme}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, theme: e.target.value })
                }
              >
                <option value="dark">Dark</option>
                <option value="light">Light</option>
              </select>
            </div>

            <div className="modal-readonly-row">
              <span>Language</span>
              <select
                className="modal-select"
                value={settings.language}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, language: e.target.value })
                }
              >
                <option value="English (US)">English (US)</option>
                <option value="English (IN)">English (IN)</option>
                <option value="Spanish">Spanish</option>
              </select>
            </div>

            <div className="modal-readonly-row">
              <span>Voice</span>
              <select
                className="modal-select"
                value={settings.voice}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, voice: e.target.value })
                }
              >
                <option value="Sol">Sol</option>
                <option value="Breeze">Breeze</option>
                <option value="Cove">Cove</option>
              </select>
            </div>
          </div>
        )}

        {tab === 'security' && (
          <div className="modal-form security-panel">
            {!isAuthenticated ? (
              <div className="modal-empty">
                Log in to manage passwords, authorization provider, and active device sessions.
              </div>
            ) : (
              <>
                <div className="modal-readonly-row">
                  <div>
                    <div className="modal-toggle-title">{user?.email}</div>
                    <div className="modal-toggle-sub">
                      Signed in with {user?.authProvider || 'Email'} · HttpOnly Session Cookie
                    </div>
                  </div>
                  <span className="plan-badge">{user?.authProvider || 'Email'}</span>
                </div>

                {isEmailAuth && (
                  <form className="security-pw-form" onSubmit={handleChangePassword}>
                    <div className="shortcut-group-title">Change Password</div>
                    <input
                      type="password"
                      className="modal-text-input"
                      placeholder="Current password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      required
                    />
                    <div className="rzp-card-row">
                      <input
                        type="password"
                        className="modal-text-input"
                        placeholder="New password (min 8)"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        required
                      />
                      <input
                        type="password"
                        className="modal-text-input"
                        placeholder="Confirm new"
                        value={confirmNewPassword}
                        onChange={(e) => setConfirmNewPassword(e.target.value)}
                        required
                      />
                    </div>
                    <button
                      type="submit"
                      className="modal-primary-btn"
                      disabled={pwSubmitting}
                    >
                      {pwSubmitting ? 'Updating...' : 'Update password'}
                    </button>
                  </form>
                )}

                <div className="security-sessions-header">
                  <div className="shortcut-group-title" style={{ margin: 0 }}>
                    Active Sessions ({sessions.length})
                  </div>
                  {sessions.length > 1 && (
                    <button
                      type="button"
                      className="modal-danger-btn"
                      onClick={handleLogoutAllOthers}
                    >
                      Sign out other devices
                    </button>
                  )}
                </div>

                {securityMsg.text && (
                  <div
                    className={
                      securityMsg.type === 'error' ? 'auth-error' : 'doc-editor-notice'
                    }
                  >
                    {securityMsg.text}
                  </div>
                )}

                {sessionsLoading ? (
                  <div className="modal-empty">Loading sessions...</div>
                ) : sessions.length === 0 ? (
                  <div className="modal-empty">No active sessions found.</div>
                ) : (
                  <div className="security-sessions-list">
                    {sessions.map((session) => (
                      <div key={session.id} className="security-session-row">
                        <div className="security-session-info">
                          <div className="security-session-title">
                            <i className="bi bi-laptop" aria-hidden="true" />
                            <span>{session.deviceLabel}</span>
                            {session.isCurrent && (
                              <span className="session-current-badge">Current</span>
                            )}
                          </div>
                          <span className="modal-toggle-sub">
                            Started {session.createdAt || 'Recently'}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="modal-secondary-btn"
                          onClick={() => handleRevokeSession(session)}
                        >
                          {session.isCurrent ? 'Sign out' : 'Revoke'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {tab === 'data' && (
          <div className="modal-form">
            <div className="modal-readonly-row">
              <div>
                <div className="modal-toggle-title">Export data</div>
                <div className="modal-toggle-sub">Download all chats as JSON</div>
              </div>
              <button
                type="button"
                className="modal-secondary-btn"
                onClick={onExportChats}
              >
                Export
              </button>
            </div>

            <div className="modal-readonly-row">
              <div>
                <div className="modal-toggle-title">Delete all chats</div>
                <div className="modal-toggle-sub">Clear conversation history</div>
              </div>
              <button
                type="button"
                className="modal-danger-btn"
                onClick={() => {
                  onClearChats();
                  onClose();
                }}
              >
                Clear all
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function PlusOfferModal({
  user,
  payments,
  onSelectPlan,
  onStartCheckout,
  onClose,
}) {
  const [billingCycle, setBillingCycle] = useState('monthly');
  const [paymentConfig, setPaymentConfig] = useState({ test_mode: true, gateway: 'razorpay' });
  const [plans, setPlans] = useState(PRICING_PLANS);
  const [copiedReceiptId, setCopiedReceiptId] = useState('');

  useEffect(() => {
    let active = true;
    api.payments
      .config()
      .then((cfg) => {
        if (active && cfg) setPaymentConfig(cfg);
      })
      .catch(() => {});
    api.plans
      .list()
      .then((serverPlans) => {
        if (!active || !Array.isArray(serverPlans) || serverPlans.length === 0) return;
        const merged = serverPlans.map((sp) => {
          const idCap = sp.id === 'ultra' ? 'Ultra' : sp.id === 'pro' ? 'Pro' : 'Normal';
          const fallback = PRICING_PLANS.find((p) => p.id === idCap) || {};
          return {
            ...fallback,
            id: idCap,
            name: sp.name || idCap,
            price_inr: sp.price_inr,
            price_usd: sp.price_usd,
            annual_discount_pct: sp.annual_discount_pct || 20,
            inrPrice: `₹${Number(sp.price_inr || 0).toLocaleString('en-IN')}`,
            price: `$${Number(sp.price_usd || 0).toLocaleString('en-US')}`,
            features: Array.isArray(sp.features) && sp.features.length > 0 ? sp.features : fallback.features || [],
            badge: sp.id === 'pro' ? 'Popular' : sp.id === 'ultra' ? 'Best Power' : undefined,
          };
        });
        setPlans(merged);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const formatCyclePrice = (plan) => {
    if (plan.id === 'Normal') return { inr: '₹0', usd: '$0', period: '/month' };
    const baseInr =
      typeof plan.price_inr === 'number'
        ? plan.price_inr
        : Number(String(plan.inrPrice || '0').replace(/[^\d]/g, '')) || 0;
    const baseUsd =
      typeof plan.price_usd === 'number'
        ? plan.price_usd
        : Number(String(plan.price || '0').replace(/[^\d.]/g, '')) || 0;
    const disc = Number(plan.annual_discount_pct || 20);
    if (billingCycle === 'annual') {
      const annualInr = Math.round(baseInr * 12 * (1 - disc / 100));
      const annualUsd = Math.round(baseUsd * 12 * (1 - disc / 100));
      return {
        inr: `₹${annualInr.toLocaleString('en-IN')}`,
        usd: `$${annualUsd.toLocaleString('en-US')}`,
        period: '/year',
      };
    }
    return {
      inr: `₹${baseInr.toLocaleString('en-IN')}`,
      usd: `$${baseUsd.toLocaleString('en-US')}`,
      period: '/month',
    };
  };

  const handleCopyId = async (id) => {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedReceiptId(id);
      setTimeout(() => setCopiedReceiptId(''), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="composer-modal-backdrop" onClick={onClose}>
      <div
        className="composer-modal pricing-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Upgrade your plan"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="composer-modal-header">
          <div className="composer-modal-title">
            <i className="bi bi-stars" aria-hidden="true" />
            <span>Upgrade your plan</span>
            <span className={`rzp-mode-badge ${paymentConfig.test_mode === false ? 'live' : 'test'}`}>
              {paymentConfig.test_mode === false ? 'Razorpay Live' : 'Razorpay Test Mode'}
            </span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <i className="bi bi-x-lg" aria-hidden="true" />
          </button>
        </div>

        <div className="pricing-top-bar">
          <p className="modal-helper-text" style={{ margin: 0 }}>
            UPI, Cards, Netbanking, Wallets &amp; Pay Later via Razorpay. Current plan:{' '}
            <strong>{user.plan}</strong>
          </p>
          <div className="billing-cycle-toggle" role="tablist" aria-label="Billing cycle">
            <button
              type="button"
              role="tab"
              aria-selected={billingCycle === 'monthly'}
              className={`billing-cycle-btn ${billingCycle === 'monthly' ? 'active' : ''}`}
              onClick={() => setBillingCycle('monthly')}
            >
              Monthly
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={billingCycle === 'annual'}
              className={`billing-cycle-btn ${billingCycle === 'annual' ? 'active' : ''}`}
              onClick={() => setBillingCycle('annual')}
            >
              Annual <span className="save-tag">Save 20%</span>
            </button>
          </div>
        </div>

        <div className="pricing-grid">
          {plans.map((plan) => {
            const isCurrent = user.plan === plan.id;
            const price = formatCyclePrice(plan);
            return (
              <div
                key={plan.id}
                className={`pricing-card ${isCurrent ? 'current' : ''} ${
                  plan.id === 'Pro' ? 'featured' : ''
                }`}
              >
                <div className="pricing-card-head">
                  <span className="pricing-plan-name">{plan.name}</span>
                  {plan.badge && (
                    <span className="pricing-badge">{plan.badge}</span>
                  )}
                </div>

                <div className="pricing-price-row">
                  <span className="pricing-price">{price.inr}</span>
                  <span className="pricing-period">
                    {price.period} {plan.id !== 'Normal' ? `(${price.usd})` : ''}
                  </span>
                </div>

                <p className="pricing-tagline">{plan.tagline}</p>

                <ul className="pricing-features">
                  {plan.features.map((feat) => (
                    <li key={feat}>
                      <i className="bi bi-check2" aria-hidden="true" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>

                <button
                  type="button"
                  className={
                    isCurrent
                      ? 'modal-secondary-btn pricing-cta'
                      : 'modal-primary-btn pricing-cta'
                  }
                  disabled={isCurrent}
                  onClick={() => {
                    if (plan.id === 'Normal') {
                      onSelectPlan(plan.id);
                      onClose();
                    } else {
                      onStartCheckout(plan, billingCycle);
                    }
                  }}
                >
                  {isCurrent
                    ? 'Your current plan'
                    : plan.id === 'Normal'
                    ? 'Switch to Normal'
                    : `Pay ${price.inr} · ${plan.name}`}
                </button>
              </div>
            );
          })}
        </div>

        {payments && payments.length > 0 && (
          <div className="billing-history-box">
            <div className="billing-history-title">
              <i className="bi bi-receipt" aria-hidden="true" />
              <span>Razorpay Receipts ({payments.length})</span>
            </div>
            <div className="billing-history-list">
              {payments.map((p) => (
                <div key={p.paymentId} className="billing-history-row">
                  <div>
                    <strong>{p.planName}</strong>{' '}
                    <span className="billing-cycle-label">
                      ({p.billingCycle === 'annual' ? 'Annual' : 'Monthly'})
                    </span>{' '}
                    · {p.method}
                    <div className="modal-toggle-sub">{p.date}</div>
                  </div>
                  <div className="billing-history-meta">
                    <strong>{p.amount}</strong>
                    <code>{p.paymentId}</code>
                    <button
                      type="button"
                      className="media-mini-btn"
                      onClick={() => handleCopyId(p.paymentId)}
                      title="Copy payment ID"
                    >
                      <i
                        className={`bi ${
                          copiedReceiptId === p.paymentId ? 'bi-check2' : 'bi-clipboard'
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                    <button
                      type="button"
                      className="media-mini-btn"
                      onClick={() => downloadReceiptTxt(p)}
                      title="Download receipt"
                    >
                      <i className="bi bi-download" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function HelpModal({ section, onClose }) {
  const [activeTab, setActiveTab] = useState(
    section === 'help-release'
      ? 'release'
      : section === 'help-center'
      ? 'center'
      : 'shortcuts'
  );
  const [faqQuery, setFaqQuery] = useState('');
  const [openFaqId, setOpenFaqId] = useState(HELP_ARTICLES[0].id);

  const filteredFaq = HELP_ARTICLES.filter(
    (item) =>
      item.q.toLowerCase().includes(faqQuery.trim().toLowerCase()) ||
      item.a.toLowerCase().includes(faqQuery.trim().toLowerCase())
  );

  return (
    <div className="composer-modal-backdrop" onClick={onClose}>
      <div
        className="composer-modal help-modal"
        role="dialog"
        aria-modal="true"
        aria-label="MyGPT Help & Shortcuts"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="composer-modal-header">
          <div className="composer-modal-title">
            <MyGPTLogo size={22} />
            <span>MyGPT Help &amp; Resources</span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <i className="bi bi-x-lg" aria-hidden="true" />
          </button>
        </div>

        <div className="help-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'shortcuts'}
            className={`help-tab-btn ${activeTab === 'shortcuts' ? 'active' : ''}`}
            onClick={() => setActiveTab('shortcuts')}
          >
            <i className="bi bi-keyboard" aria-hidden="true" />
            <span>Shortcuts</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'center'}
            className={`help-tab-btn ${activeTab === 'center' ? 'active' : ''}`}
            onClick={() => setActiveTab('center')}
          >
            <i className="bi bi-question-circle" aria-hidden="true" />
            <span>Help Center</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'release'}
            className={`help-tab-btn ${activeTab === 'release' ? 'active' : ''}`}
            onClick={() => setActiveTab('release')}
          >
            <i className="bi bi-megaphone" aria-hidden="true" />
            <span>Release Notes</span>
          </button>
        </div>

        {activeTab === 'shortcuts' && (
          <div className="help-scroll-body">
            {SHORTCUT_GROUPS.map((grp) => (
              <div key={grp.group} className="shortcut-group">
                <div className="shortcut-group-title">{grp.group}</div>
                <div className="shortcut-list">
                  {grp.items.map((item) => (
                    <div key={item.label} className="shortcut-row">
                      <span>{item.label}</span>
                      <span className="shortcut-keys">
                        {item.keys.map((k, idx) => (
                          <kbd key={idx} className="composer-menu-shortcut">
                            {k}
                          </kbd>
                        ))}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {activeTab === 'center' && (
          <div className="help-scroll-body">
            <div className="modal-search-wrap">
              <i className="bi bi-search" aria-hidden="true" />
              <input
                type="text"
                className="modal-search-input"
                placeholder="Search Help Center..."
                value={faqQuery}
                onChange={(e) => setFaqQuery(e.target.value)}
                autoFocus
              />
            </div>

            <div className="faq-list">
              {filteredFaq.length === 0 ? (
                <div className="modal-empty">No help topics match "{faqQuery}"</div>
              ) : (
                filteredFaq.map((item) => {
                  const expanded = openFaqId === item.id;
                  return (
                    <div key={item.id} className="faq-item">
                      <button
                        type="button"
                        className="faq-question"
                        onClick={() => setOpenFaqId(expanded ? null : item.id)}
                        aria-expanded={expanded}
                      >
                        <span>{item.q}</span>
                        <i
                          className={`bi ${
                            expanded ? 'bi-chevron-up' : 'bi-chevron-down'
                          }`}
                          aria-hidden="true"
                        />
                      </button>
                      {expanded && <p className="faq-answer">{item.a}</p>}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {activeTab === 'release' && (
          <div className="help-scroll-body">
            <div className="release-list">
              {RELEASE_NOTES.map((rel) => (
                <div key={rel.version} className="release-card">
                  <div className="release-card-head">
                    <span className="release-version-badge">{rel.version}</span>
                    <span className="release-date">{rel.date}</span>
                  </div>
                  <h4 className="release-title">{rel.title}</h4>
                  <ul className="release-points">
                    {rel.highlights.map((pt) => (
                      <li key={pt}>{pt}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function ImagesGalleryModal({ images, onClose }) {
  const [filter, setFilter] = useState('all');
  const [previewItem, setPreviewItem] = useState(null);

  const filtered = useMemo(() => {
    return (images || []).filter((item) => {
      if (filter === 'all') return true;
      if (filter === 'videos') return item.kind === 'video' || item.kind === 'generated-video';
      if (filter === 'diagrams') return Boolean(item.conceptGraphic);
      return !item.conceptGraphic && item.kind !== 'video' && item.kind !== 'generated-video';
    });
  }, [images, filter]);

  const downloadItem = (item) => {
    if (!item?.url) return;
    const a = document.createElement('a');
    a.href = item.url;
    a.download = item.prompt || 'mygpt-media';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div className="composer-modal-backdrop" onClick={onClose}>
      <div
        className="composer-modal settings-modal media-gallery-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Media Gallery"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="composer-modal-header">
          <div className="composer-modal-title">
            <i className="bi bi-collection-play" aria-hidden="true" />
            <span>Media Gallery · Photos &amp; Videos</span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <i className="bi bi-x-lg" aria-hidden="true" />
          </button>
        </div>

        <div className="library-filter-row">
          {[
            { id: 'all', label: `All (${images.length})` },
            { id: 'photos', label: 'Photos' },
            { id: 'videos', label: 'Videos' },
            { id: 'diagrams', label: 'Diagrams' },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              className={`library-filter-chip ${filter === f.id ? 'active' : ''}`}
              onClick={() => setFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>

        {filtered.length === 0 ? (
          <div className="modal-empty">
            No media in this category yet. Upload photos/videos or use <strong>Create image</strong> / <strong>Create video</strong> from the + menu!
          </div>
        ) : (
          <div className="images-gallery-grid">
            {filtered.map((img, idx) => {
              const isVideo = img.kind === 'video' || img.kind === 'generated-video';
              return (
                <div key={img.id || idx} className="gallery-card">
                  {img.conceptGraphic ? (
                    <button
                      type="button"
                      className="media-zoom-trigger"
                      onClick={() => setPreviewItem(img)}
                    >
                      <ConceptGraphicSvg graphic={img.conceptGraphic} compact />
                    </button>
                  ) : isVideo ? (
                    <video
                      src={img.url}
                      controls
                      playsInline
                      preload="metadata"
                      className="gallery-card-video"
                    />
                  ) : (
                    <button
                      type="button"
                      className="media-zoom-trigger"
                      onClick={() => setPreviewItem(img)}
                    >
                      <img src={img.url} alt={img.prompt} />
                    </button>
                  )}
                  <div className="gallery-card-footer">
                    <span title={img.prompt}>{img.prompt}</span>
                    {img.url && (
                      <button
                        type="button"
                        className="media-mini-btn"
                        onClick={() => downloadItem(img)}
                        title="Download"
                      >
                        <i className="bi bi-download" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {previewItem && (
          <div className="media-lightbox" onClick={() => setPreviewItem(null)}>
            <div className="media-lightbox-card" onClick={(e) => e.stopPropagation()}>
              <div className="media-lightbox-header">
                <span>{previewItem.prompt}</span>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setPreviewItem(null)}
                  aria-label="Close preview"
                >
                  <i className="bi bi-x-lg" aria-hidden="true" />
                </button>
              </div>
              <div className="media-lightbox-body">
                {previewItem.conceptGraphic ? (
                  <ConceptGraphicSvg graphic={previewItem.conceptGraphic} />
                ) : (
                  <img
                    src={previewItem.url}
                    alt={previewItem.prompt}
                    className="media-lightbox-media"
                  />
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const PLUGIN_CATEGORY_MAP = {
  'web-search': 'Research',
  'deep-research': 'Research',
  'citation-guard': 'Research',
  'code-analyst': 'Coding',
  'doc-reader': 'Docs',
  'diagram-studio': 'Media',
  'video-studio': 'Media',
};

function PluginsManagerModal({
  plugins,
  onTogglePluginInstall,
  onUsePluginInChat,
  onClose,
}) {
  const [category, setCategory] = useState('All');
  const categories = ['All', 'Research', 'Docs', 'Coding', 'Media'];

  const filtered = plugins.filter((p) => {
    if (category === 'All') return true;
    return (PLUGIN_CATEGORY_MAP[p.id] || 'Tools') === category;
  });

  return (
    <div className="composer-modal-backdrop" onClick={onClose}>
      <div
        className="composer-modal plugins-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Plugins"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="composer-modal-header">
          <div className="composer-modal-title">
            <i className="bi bi-plugin" aria-hidden="true" />
            <span>Plugins &amp; Integrations</span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <i className="bi bi-x-lg" aria-hidden="true" />
          </button>
        </div>

        <div className="library-filter-row">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`library-filter-chip ${category === cat ? 'active' : ''}`}
              onClick={() => setCategory(cat)}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="modal-list">
          {filtered.map((plugin) => (
            <div key={plugin.id} className="modal-list-item plugin-store-row">
              <i className={`bi ${plugin.icon} modal-list-icon`} aria-hidden="true" />
              <div className="modal-list-text">
                <span className="modal-list-title">
                  {plugin.title}
                  <span className="plugin-cat-tag">
                    {PLUGIN_CATEGORY_MAP[plugin.id] || 'Tool'}
                  </span>
                </span>
                <span className="modal-list-sub">{plugin.subtitle}</span>
              </div>
              <div className="plugin-row-actions">
                {onUsePluginInChat && (
                  <button
                    type="button"
                    className="modal-list-action"
                    onClick={() => {
                      onUsePluginInChat(plugin);
                      onClose();
                    }}
                  >
                    Use in chat
                  </button>
                )}
                <button
                  type="button"
                  className={plugin.installed ? 'modal-secondary-btn' : 'modal-primary-btn'}
                  onClick={() => onTogglePluginInstall(plugin.id)}
                >
                  {plugin.installed ? 'Installed' : 'Install'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function VoiceModal({ voiceName, onSendVoiceText, onClose }) {
  const [transcript, setTranscript] = useState('');
  const [listening, setListening] = useState(false);

  const startVoiceCapture = () => {
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setTranscript('Explain how React useEffect cleanup functions work.');
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = 'en-US';
    recognition.interimResults = true;
    setListening(true);
    recognition.onresult = (e) => {
      const text = Array.from(e.results)
        .map((r) => r[0].transcript)
        .join('');
      setTranscript(text);
    };
    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);
    recognition.start();
  };

  return (
    <div className="composer-modal-backdrop" onClick={onClose}>
      <div
        className="composer-modal voice-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Voice mode"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="composer-modal-header">
          <div className="composer-modal-title">
            <i className="bi bi-soundwave" aria-hidden="true" />
            <span>Voice Mode · {voiceName}</span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <i className="bi bi-x-lg" aria-hidden="true" />
          </button>
        </div>

        <div className="voice-orb-wrap">
          <button
            type="button"
            className={`voice-orb ${listening ? 'listening' : ''}`}
            onClick={startVoiceCapture}
            aria-label="Tap to speak"
            title="Tap to speak"
          />
          <p className="modal-helper-text">
            {listening
              ? 'Listening... speak your prompt.'
              : 'Tap the orb to speak, or type/edit your voice prompt below.'}
          </p>
        </div>

        <input
          type="text"
          className="modal-text-input"
          placeholder="Voice transcript appears here..."
          value={transcript}
          onChange={(e) => setTranscript(e.target.value)}
        />

        <div className="composer-modal-footer">
          <button type="button" className="modal-secondary-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="modal-primary-btn"
            disabled={!transcript.trim()}
            onClick={() => {
              onSendVoiceText(transcript.trim());
              onClose();
            }}
          >
            Send voice message
          </button>
        </div>
      </div>
    </div>
  );
}

function MoreToolsModal({ libraryCount = LIBRARY_FILES.length, onOpenModal, onClose }) {
  return (
    <div className="composer-modal-backdrop" onClick={onClose}>
      <div
        className="composer-modal"
        role="dialog"
        aria-modal="true"
        aria-label="More tools"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="composer-modal-header">
          <div className="composer-modal-title">
            <i className="bi bi-grid" aria-hidden="true" />
            <span>Explore More</span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <i className="bi bi-x-lg" aria-hidden="true" />
          </button>
        </div>

        <div className="modal-list">
          <button
            type="button"
            className="modal-list-item"
            onClick={() => onOpenModal('images')}
          >
            <i className="bi bi-images modal-list-icon" aria-hidden="true" />
            <div className="modal-list-text">
              <span className="modal-list-title">Images Gallery</span>
              <span className="modal-list-sub">Browse generated artwork &amp; sketches</span>
            </div>
          </button>
          <button
            type="button"
            className="modal-list-item"
            onClick={() => onOpenModal('plugins')}
          >
            <i className="bi bi-plugin modal-list-icon" aria-hidden="true" />
            <div className="modal-list-text">
              <span className="modal-list-title">Plugin Store</span>
              <span className="modal-list-sub">Install Web Search, Code Analyst, Docs &amp; more</span>
            </div>
          </button>
          <button
            type="button"
            className="modal-list-item"
            onClick={() => onOpenModal('library-view')}
          >
            <i className="bi bi-collection modal-list-icon" aria-hidden="true" />
            <div className="modal-list-text">
              <span className="modal-list-title">File Library</span>
              <span className="modal-list-sub">
                {libraryCount} saved files ready to attach
              </span>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
}

export default function AccountModals({
  activeModal,
  user,
  personalization,
  settings,
  plugins,
  galleryImages,
  payments,
  libraryFiles = LIBRARY_FILES,
  onSaveUser,
  onSavePersonalization,
  onUpdateSettings,
  onSelectPlan,
  onPaymentSuccess,
  onTogglePluginInstall,
  onUsePluginInChat,
  onRevokeCurrentSession,
  onClearChats,
  onExportChats,
  onSendVoiceText,
  onOpenModal,
  onClose,
  isAuthenticated = false,
}) {
  const [checkoutState, setCheckoutState] = useState(null); // { plan, billingCycle }

  if (checkoutState?.plan) {
    return (
      <RazorpayCheckoutModal
        plan={checkoutState.plan}
        billingCycle={checkoutState.billingCycle || 'monthly'}
        user={user}
        isAuthenticated={isAuthenticated}
        onSuccess={(planId, receipt) => {
          onPaymentSuccess(planId, receipt);
        }}
        onClose={() => {
          setCheckoutState(null);
          onClose();
        }}
      />
    );
  }

  if (!activeModal) return null;

  if (activeModal === 'profile') {
    return <ProfileModal user={user} onSave={onSaveUser} onClose={onClose} />;
  }
  if (activeModal === 'personalization') {
    return (
      <PersonalizationModal
        personalization={personalization}
        onSave={onSavePersonalization}
        onClose={onClose}
      />
    );
  }
  if (activeModal === 'settings') {
    return (
      <SettingsModal
        user={user}
        isAuthenticated={isAuthenticated}
        settings={settings}
        onUpdateSettings={onUpdateSettings}
        onClearChats={onClearChats}
        onExportChats={onExportChats}
        onRevokeCurrentSession={onRevokeCurrentSession}
        onClose={onClose}
      />
    );
  }
  if (activeModal === 'plus') {
    return (
      <PlusOfferModal
        user={user}
        payments={payments}
        onSelectPlan={onSelectPlan}
        onStartCheckout={(plan, billingCycle) =>
          setCheckoutState({ plan, billingCycle: billingCycle || 'monthly' })
        }
        onClose={onClose}
      />
    );
  }
  if (activeModal.startsWith('help-')) {
    return <HelpModal section={activeModal} onClose={onClose} />;
  }
  if (activeModal === 'images') {
    return <ImagesGalleryModal images={galleryImages} onClose={onClose} />;
  }
  if (activeModal === 'plugins') {
    return (
      <PluginsManagerModal
        plugins={plugins}
        onTogglePluginInstall={onTogglePluginInstall}
        onUsePluginInChat={onUsePluginInChat}
        onClose={onClose}
      />
    );
  }
  if (activeModal === 'voice') {
    return (
      <VoiceModal
        voiceName={settings.voice}
        onSendVoiceText={onSendVoiceText}
        onClose={onClose}
      />
    );
  }
  if (activeModal === 'more') {
    return (
      <MoreToolsModal
        libraryCount={libraryFiles.length}
        onOpenModal={onOpenModal}
        onClose={onClose}
      />
    );
  }

  return null;
}
