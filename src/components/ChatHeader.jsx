import { useEffect, useRef, useState } from 'react';
import MyGPTLogo from './MyGPTLogo';

const CLOCK_ZONES = [
  { id: 'local', label: 'Local Time', short: 'LOCAL' },
  { id: 'Asia/Kolkata', label: 'India · Hyderabad', short: 'IST' },
  { id: 'UTC', label: 'Coordinated Universal', short: 'UTC' },
  { id: 'America/New_York', label: 'New York', short: 'ET' },
  { id: 'America/Los_Angeles', label: 'Los Angeles', short: 'PT' },
  { id: 'Europe/London', label: 'London', short: 'UK' },
  { id: 'Asia/Dubai', label: 'Dubai', short: 'GST' },
  { id: 'Asia/Singapore', label: 'Singapore', short: 'SGT' },
  { id: 'Asia/Tokyo', label: 'Tokyo', short: 'JST' },
];

function resolveBrowserTz() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

function formatClock(date, zoneId) {
  const tz = zoneId === 'local' ? resolveBrowserTz() : zoneId;
  try {
    const time = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }).format(date);
    const day = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    }).format(date);
    const found = CLOCK_ZONES.find((z) => z.id === zoneId);
    const badge = found && found.id !== 'local'
      ? found.short
      : new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'short' })
          .formatToParts(date)
          .find((p) => p.type === 'timeZoneName')?.value || 'LOCAL';
    return { time, day, badge, tz };
  } catch {
    return { time: date.toLocaleTimeString(), day: date.toDateString(), badge: 'LOCAL', tz: 'UTC' };
  }
}

export default function ChatHeader({
  isFeedbackOpen,
  user,
  isAuthenticated,
  theme,
  clockZone = 'Asia/Kolkata',
  onChangeClockZone,
  onToggleSidebar,
  onToggleTheme,
  onToggleFeedback,
  onOpenOffer,
  onOpenProfile,
  onOpenAuth,
}) {
  const [now, setNow] = useState(() => new Date());
  const [clockMenuOpen, setClockMenuOpen] = useState(false);
  const clockRef = useRef(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!clockMenuOpen) return;
    const handleOutside = (e) => {
      if (clockRef.current && !clockRef.current.contains(e.target)) {
        setClockMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [clockMenuOpen]);

  const clock = formatClock(now, clockZone);

  return (
    <header className="chat-header">
      <div className="header-left">
        <button
          type="button"
          className="icon-btn mobile-menu-btn"
          onClick={onToggleSidebar}
          title="Toggle menu"
          aria-label="Toggle chat history menu"
        >
          <i className="bi bi-list" aria-hidden="true" />
        </button>

        <div className="model-badge">
          <MyGPTLogo size={20} />
          <span>MyGPT</span>
          <span className="model-pill">
            <i className="bi bi-stars" aria-hidden="true" />
            {user?.plan || 'Normal'}
          </span>
        </div>

        <div className="header-clock-wrap" ref={clockRef}>
          <button
            type="button"
            className="header-clock-btn"
            onClick={() => setClockMenuOpen((prev) => !prev)}
            title={`${clock.day} · ${clock.tz} (click to switch timezone)`}
            aria-label={`Live clock: ${clock.time} ${clock.badge}`}
            aria-expanded={clockMenuOpen}
          >
            <i className="bi bi-clock" aria-hidden="true" />
            <span className="header-clock-time">{clock.time}</span>
            <span className="header-clock-zone">{clock.badge}</span>
          </button>

          {clockMenuOpen && (
            <div className="header-clock-menu" role="menu" aria-label="Select clock timezone">
              <div className="header-clock-date">{clock.day}</div>
              {CLOCK_ZONES.map((zone) => {
                const preview = formatClock(now, zone.id);
                const selected = clockZone === zone.id;
                return (
                  <button
                    key={zone.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={selected}
                    className={`header-clock-option ${selected ? 'active' : ''}`}
                    onClick={() => {
                      onChangeClockZone?.(zone.id);
                      setClockMenuOpen(false);
                    }}
                  >
                    <span className="header-clock-opt-label">{zone.label}</span>
                    <span className="header-clock-opt-time">{preview.time}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="header-right">
        {isAuthenticated ? (
          <button
            type="button"
            className="header-offer-btn"
            onClick={onOpenOffer}
            title="View Normal, Pro, and Ultra plans"
          >
            <i className="bi bi-stars" aria-hidden="true" />
            <span>{user?.plan === 'Normal' ? 'Try Plus' : `${user?.plan} Plan`}</span>
          </button>
        ) : (
          <div className="header-auth-actions">
            <button
              type="button"
              className="header-login-btn"
              onClick={() => onOpenAuth('login')}
            >
              Log in
            </button>
            <button
              type="button"
              className="header-signup-btn"
              onClick={() => onOpenAuth('signup')}
            >
              Sign up
            </button>
          </div>
        )}

        <button
          type="button"
          className={`icon-btn header-feedback-icon ${isFeedbackOpen ? 'active' : ''}`}
          onClick={onToggleFeedback}
          title={
            isFeedbackOpen
              ? 'Back to chat'
              : 'Send feedback (keshavmanchikanti05@gmail.com)'
          }
          aria-label="Open feedback section"
          aria-pressed={isFeedbackOpen}
        >
          <i className="bi bi-chat-square-heart" aria-hidden="true" />
        </button>

        <a
          href="mailto:keshavmanchikanti05@gmail.com?subject=MyGPT%20Feedback"
          className="icon-btn header-mail-icon"
          title="Email keshavmanchikanti05@gmail.com"
          aria-label="Email feedback to keshavmanchikanti05@gmail.com"
        >
          <i className="bi bi-envelope" aria-hidden="true" />
        </a>

        <button
          type="button"
          className="icon-btn"
          onClick={onToggleTheme}
          title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          aria-label="Toggle dark and light theme"
        >
          <i
            className={`bi ${theme === 'dark' ? 'bi-sun' : 'bi-moon-stars'}`}
            aria-hidden="true"
          />
        </button>

        {isAuthenticated && (
          <button
            type="button"
            className="icon-btn"
            onClick={onOpenProfile}
            title="Profile"
            aria-label="Open profile"
          >
            <i className="bi bi-person-circle" aria-hidden="true" />
          </button>
        )}
      </div>
    </header>
  );
}
