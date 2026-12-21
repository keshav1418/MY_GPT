import MyGPTLogo from './MyGPTLogo';

export default function ChatHeader({
  isFeedbackOpen,
  user,
  isAuthenticated,
  theme,
  onToggleSidebar,
  onToggleTheme,
  onToggleFeedback,
  onOpenOffer,
  onOpenProfile,
  onOpenAuth,
}) {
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
