import { useEffect, useState } from 'react';
import { OAUTH_PROVIDERS } from '../data/mockData';
import MyGPTLogo from './MyGPTLogo';

function ProviderLogo({ providerId }) {
  if (providerId === 'Google') {
    return (
      <svg className="oauth-svg" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#4285F4"
          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
        />
        <path
          fill="#34A853"
          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        />
        <path
          fill="#FBBC05"
          d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
        />
        <path
          fill="#EA4335"
          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
        />
      </svg>
    );
  }
  if (providerId === 'Microsoft') {
    return (
      <svg className="oauth-svg" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="2" y="2" width="9.5" height="9.5" fill="#F25022" />
        <rect x="12.5" y="2" width="9.5" height="9.5" fill="#7FBA00" />
        <rect x="2" y="12.5" width="9.5" height="9.5" fill="#00A4EF" />
        <rect x="12.5" y="12.5" width="9.5" height="9.5" fill="#FFB900" />
      </svg>
    );
  }
  return (
    <svg className="oauth-svg apple-svg" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="currentColor"
        d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z"
      />
    </svg>
  );
}

export default function AuthModal({
  initialMode = 'login',
  isOpen,
  canDismiss,
  onAuthenticate,
  onOAuthSignIn,
  onClose,
}) {
  const [mode, setMode] = useState(initialMode);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState(null);
  const [oauthEmail, setOauthEmail] = useState('');
  const [oauthName, setOauthName] = useState('');

  useEffect(() => {
    setMode(initialMode);
    setError('');
    setConfirmPassword('');
    setShowPassword(false);
    setSelectedProvider(null);
  }, [initialMode, isOpen]);

  if (!isOpen) return null;

  const isSignUp = mode === 'signup';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (isSignUp && password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (!isSignUp && password.length < 1) {
      setError('Please enter your password.');
      return;
    }
    if (isSignUp && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (isSignUp && !fullName.trim()) {
      setError('Please enter your full name.');
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await onAuthenticate({
        mode,
        name: fullName.trim(),
        email: cleanEmail,
        password,
      });

      if (result?.error) {
        setError(result.error);
        return;
      }
      setPassword('');
      setConfirmPassword('');
      setError('');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleProviderClick = (provider) => {
    setError('');
    setSelectedProvider(provider);
    setOauthName(provider.sampleName);
    setOauthEmail(provider.sampleEmail);
  };

  const handleConfirmOAuth = async (e) => {
    e.preventDefault();
    if (!selectedProvider) return;
    setError('');
    setIsSubmitting(true);
    try {
      const result = await onOAuthSignIn({
        provider: selectedProvider.id,
        name: oauthName.trim() || selectedProvider.sampleName,
        email: oauthEmail.trim() || selectedProvider.sampleEmail,
      });
      if (result?.error) {
        setError(result.error);
        return;
      }
      setSelectedProvider(null);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="auth-backdrop"
      onClick={() => {
        if (canDismiss) onClose();
      }}
    >
      <div
        className={`auth-card ${selectedProvider ? 'auth-card-narrow' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={isSignUp ? 'Create an account' : 'Log in to MyGPT'}
        onClick={(e) => e.stopPropagation()}
      >
        {canDismiss && (
          <button
            type="button"
            className="icon-btn auth-close-btn"
            onClick={onClose}
            aria-label="Close authentication dialog"
          >
            <i className="bi bi-x-lg" aria-hidden="true" />
          </button>
        )}

        {selectedProvider ? (
          <form className="auth-oauth-confirm" onSubmit={handleConfirmOAuth}>
            <div className="auth-brand">
              <div className="auth-logo-circle">
                <MyGPTLogo size={26} />
              </div>
            </div>
            <div className="auth-oauth-provider-badge">
              <ProviderLogo providerId={selectedProvider.id} />
              <span>{selectedProvider.id} Sign-In</span>
            </div>
            <h2 className="auth-title">Choose an account</h2>
            <p className="auth-subtitle">
              to continue to <strong>MyGPT</strong>
            </p>

            <label className="modal-field">
              <span>Account name</span>
              <input
                type="text"
                className="auth-input"
                value={oauthName}
                onChange={(e) => setOauthName(e.target.value)}
                required
              />
            </label>

            <label className="modal-field">
              <span>{selectedProvider.id} email</span>
              <input
                type="email"
                className="auth-input"
                value={oauthEmail}
                onChange={(e) => setOauthEmail(e.target.value)}
                required
              />
            </label>

            {error && <div className="auth-error">{error}</div>}

            <button type="submit" className="auth-primary-btn" disabled={isSubmitting}>
              {isSubmitting
                ? 'Signing in...'
                : `Continue as ${oauthName || selectedProvider.sampleName}`}
            </button>

            <button
              type="button"
              className="auth-link-btn"
              onClick={() => setSelectedProvider(null)}
            >
              Back to all sign-in options
            </button>
          </form>
        ) : (
          <div className="auth-split-layout">
            <div className="auth-pane auth-pane-left">
              <div className="auth-brand">
                <div className="auth-logo-circle">
                  <MyGPTLogo size={26} />
                </div>
              </div>

              <h2 className="auth-title">
                {isSignUp ? 'Create your account' : 'Welcome back'}
              </h2>
              <p className="auth-subtitle">
                {isSignUp
                  ? 'Sign up to save your chats, projects, and tools.'
                  : 'Log in to access your MyGPT history and workspace.'}
              </p>

              <div className="auth-tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={!isSignUp}
                  className={`auth-tab ${!isSignUp ? 'active' : ''}`}
                  onClick={() => {
                    setMode('login');
                    setError('');
                  }}
                >
                  Log in
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={isSignUp}
                  className={`auth-tab ${isSignUp ? 'active' : ''}`}
                  onClick={() => {
                    setMode('signup');
                    setError('');
                  }}
                >
                  Sign up
                </button>
              </div>

              <form className="auth-form" onSubmit={handleSubmit}>
                {isSignUp && (
                  <input
                    type="text"
                    className="auth-input"
                    placeholder="Full name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    aria-label="Full name"
                  />
                )}

                <input
                  type="email"
                  className="auth-input"
                  placeholder="Email address"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  aria-label="Email address"
                  required
                />

                <div className="auth-password-wrap">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    className="auth-input"
                    placeholder={isSignUp ? 'Password (min 8 characters)' : 'Password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    aria-label="Password"
                    required
                  />
                  <button
                    type="button"
                    className="auth-eye-btn"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    title={showPassword ? 'Hide password' : 'Show password'}
                  >
                    <i
                      className={`bi ${showPassword ? 'bi-eye-slash' : 'bi-eye'}`}
                      aria-hidden="true"
                    />
                  </button>
                </div>

                {isSignUp && (
                  <input
                    type={showPassword ? 'text' : 'password'}
                    className="auth-input"
                    placeholder="Confirm password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    aria-label="Confirm password"
                    required
                  />
                )}

                {error && <div className="auth-error">{error}</div>}

                <button type="submit" className="auth-primary-btn" disabled={isSubmitting}>
                  {isSubmitting
                    ? 'Please wait...'
                    : isSignUp
                    ? 'Sign up'
                    : 'Continue'}
                </button>
              </form>

              <p className="auth-switch-text">
                {isSignUp ? 'Already have an account?' : "Don't have an account?"}{' '}
                <button
                  type="button"
                  className="auth-inline-link"
                  onClick={() => {
                    setMode(isSignUp ? 'login' : 'signup');
                    setError('');
                  }}
                >
                  {isSignUp ? 'Log in' : 'Sign up'}
                </button>
              </p>
            </div>

            <div className="auth-divider">
              <span>OR</span>
            </div>

            <div className="auth-pane auth-pane-right">
              <div className="auth-oauth-heading">Continue with an account</div>
              <div className="auth-oauth-list">
                {OAUTH_PROVIDERS.map((provider) => (
                  <button
                    key={provider.id}
                    type="button"
                    className="auth-oauth-btn"
                    onClick={() => handleProviderClick(provider)}
                  >
                    <ProviderLogo providerId={provider.id} />
                    <span>{provider.label}</span>
                  </button>
                ))}
              </div>

              {canDismiss && (
                <button
                  type="button"
                  className="auth-guest-btn"
                  onClick={onClose}
                >
                  Stay logged out
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
