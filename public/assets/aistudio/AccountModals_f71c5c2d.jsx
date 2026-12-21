import { useState } from 'react';
import { LIBRARY_FILES, PRICING_PLANS } from '../data/mockData';
import RazorpayCheckoutModal from './RazorpayCheckoutModal';
import MyGPTLogo from './MyGPTLogo';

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
    a: 'Toggle any tool from the + menu, the sidebar More drawer, or the Think pill in the search bar. Active tools appear as removable pills inside the search bar and shape the assistant reply.',
  },
  {
    id: 'faq-voice',
    q: 'How do I use Voice-to-Text in the search bar?',
    a: 'Click the microphone icon inside the search bar to stream live speech-to-text dictation directly into your prompt, or click the Voice button when the bar is empty to launch Voice Mode.',
  },
  {
    id: 'faq-history',
    q: 'How do I search, pin, rename, or delete chat history?',
    a: 'Use the Search history input in the sidebar (or press Ctrl+K). Hover over any chat to Pin, Rename inline, or Delete. Conversations are saved automatically in your browser.',
  },
  {
    id: 'faq-plans',
    q: 'How do Normal, Pro, and Ultra plans & Razorpay checkout work?',
    a: 'Open Try Plus from the header or profile menu to compare Normal ($0), Pro ($20/mo), and Ultra ($200/mo). Paid plans use the built-in Razorpay test checkout supporting UPI/QR, Cards, Netbanking, and Wallets.',
  },
];

const RELEASE_NOTES = [
  {
    version: 'v1.3',
    date: 'Dec 2026',
    title: 'Razorpay Checkout, Plans & Help Suite',
    highlights: [
      'Added Normal ($0), Pro ($20/mo), and Ultra ($200/mo) subscription tiers.',
      'Integrated Razorpay-style test payment gateway with UPI/QR, Cards, Netbanking, Wallets & receipts.',
      'Upgraded Keyboard Shortcuts, searchable Help Center FAQ, and Release Notes.',
    ],
  },
  {
    version: 'v1.2',
    date: 'Dec 2026',
    title: 'Auth, Sidebar Mini-Rail & Custom MyGPT Logo',
    highlights: [
      'Added Log in / Sign up modal (horizontal on desktop, vertical on tablet/mobile) with Google, Microsoft & Apple auth.',
      'Added collapsed 58px sidebar mini-rail and User Profile popover menu.',
      'Created custom MyGPT prism SVG logo and browser tab favicon.',
    ],
  },
  {
    version: 'v1.1',
    date: 'Dec 2026',
    title: 'Search Bar Tools, Video Uploads & Voice-to-Text',
    highlights: [
      'Added + menu with all 9 tools, live plugin search, Sketch canvas, Library & Browser Tabs.',
      'Added live Voice-to-Text dictation and Voice Mode inside the search bar.',
      'Added persistent, searchable, pinnable, and renameable sidebar History + top & bottom neon waves.',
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
  const [email, setEmail] = useState(user.email);
  const [avatarColor, setAvatarColor] = useState(user.avatarColor);

  const handleSubmit = (e) => {
    e.preventDefault();
    const cleanName = name.trim() || user.name;
    onSave({
      ...user,
      name: cleanName,
      initials: computeInitials(cleanName),
      email: email.trim() || user.email,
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
              onChange={(e) => setEmail(e.target.value)}
              required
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

function SettingsModal({
  settings,
  onUpdateSettings,
  onClearChats,
  onExportChats,
  onClose,
}) {
  const [tab, setTab] = useState('general');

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
            className={`settings-tab-btn ${tab === 'data' ? 'active' : ''}`}
            onClick={() => setTab('data')}
          >
            <i className="bi bi-database" aria-hidden="true" />
            Data controls
          </button>
        </div>

        {tab === 'general' ? (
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
        ) : (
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
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <i className="bi bi-x-lg" aria-hidden="true" />
          </button>
        </div>

        <p className="modal-helper-text">
          Choose the MyGPT plan that fits your workflow. Paid plans checkout securely via Razorpay. Current plan:{' '}
          <strong>{user.plan}</strong>
        </p>

        <div className="pricing-grid">
          {PRICING_PLANS.map((plan) => {
            const isCurrent = user.plan === plan.id;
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
                  <span className="pricing-price">{plan.price}</span>
                  <span className="pricing-period">
                    {plan.period} {plan.id !== 'Normal' ? `(${plan.inrPrice})` : ''}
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
                      onStartCheckout(plan);
                    }
                  }}
                >
                  {isCurrent
                    ? 'Your current plan'
                    : plan.id === 'Normal'
                    ? 'Switch to Normal'
                    : `Pay ${plan.price} · ${plan.name}`}
                </button>
              </div>
            );
          })}
        </div>

        {payments && payments.length > 0 && (
          <div className="billing-history-box">
            <div className="billing-history-title">
              <i className="bi bi-receipt" aria-hidden="true" />
              <span>Recent Razorpay Receipts</span>
            </div>
            <div className="billing-history-list">
              {payments.slice(0, 3).map((p) => (
                <div key={p.paymentId} className="billing-history-row">
                  <span>
                    <strong>{p.planName}</strong> · {p.method}
                  </span>
                  <span className="billing-history-meta">
                    {p.amount} · <code>{p.paymentId}</code>
                  </span>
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
            <span>MyGPT Help & Resources</span>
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
  return (
    <div className="composer-modal-backdrop" onClick={onClose}>
      <div
        className="composer-modal settings-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Images gallery"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="composer-modal-header">
          <div className="composer-modal-title">
            <i className="bi bi-images" aria-hidden="true" />
            <span>Images</span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <i className="bi bi-x-lg" aria-hidden="true" />
          </button>
        </div>

        {images.length === 0 ? (
          <div className="modal-empty">
            No generated images or sketches yet. Use <strong>Create image</strong> or <strong>Sketch</strong> from the + menu!
          </div>
        ) : (
          <div className="images-gallery-grid">
            {images.map((img, idx) => (
              <div key={idx} className="gallery-card">
                <img src={img.url} alt={img.prompt} />
                <span>{img.prompt}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function PluginsManagerModal({ plugins, onTogglePluginInstall, onClose }) {
  return (
    <div className="composer-modal-backdrop" onClick={onClose}>
      <div
        className="composer-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Plugins"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="composer-modal-header">
          <div className="composer-modal-title">
            <i className="bi bi-plugin" aria-hidden="true" />
            <span>Plugins</span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <i className="bi bi-x-lg" aria-hidden="true" />
          </button>
        </div>

        <div className="modal-list">
          {plugins.map((plugin) => (
            <div key={plugin.id} className="modal-list-item">
              <i className={`bi ${plugin.icon} modal-list-icon`} aria-hidden="true" />
              <div className="modal-list-text">
                <span className="modal-list-title">{plugin.title}</span>
                <span className="modal-list-sub">{plugin.subtitle}</span>
              </div>
              <button
                type="button"
                className={plugin.installed ? 'modal-secondary-btn' : 'modal-primary-btn'}
                onClick={() => onTogglePluginInstall(plugin.id)}
              >
                {plugin.installed ? 'Installed' : 'Install'}
              </button>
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
              <span className="modal-list-sub">Browse generated artwork & sketches</span>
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
              <span className="modal-list-sub">Install Canva, Figma, GitHub, Wolfram</span>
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
  onClearChats,
  onExportChats,
  onSendVoiceText,
  onOpenModal,
  onClose,
}) {
  const [checkoutPlan, setCheckoutPlan] = useState(null);

  if (checkoutPlan) {
    return (
      <RazorpayCheckoutModal
        plan={checkoutPlan}
        user={user}
        onSuccess={(planId, receipt) => {
          onPaymentSuccess(planId, receipt);
        }}
        onClose={() => {
          setCheckoutPlan(null);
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
        settings={settings}
        onUpdateSettings={onUpdateSettings}
        onClearChats={onClearChats}
        onExportChats={onExportChats}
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
        onStartCheckout={(plan) => setCheckoutPlan(plan)}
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
