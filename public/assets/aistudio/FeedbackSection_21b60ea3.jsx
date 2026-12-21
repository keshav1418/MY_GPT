import { useEffect, useState } from 'react';
import { api, hasAuthToken } from '../services/api.js';

const FEEDBACK_EMAIL = 'keshavmanchikanti05@gmail.com';
const STORAGE_KEY = 'mygpt_feedback_history';

const CATEGORIES = [
  { id: 'General', label: 'General', icon: 'bi-chat-dots' },
  { id: 'Bug Report', label: 'Bug Report', icon: 'bi-bug' },
  { id: 'Feature Request', label: 'Feature Request', icon: 'bi-lightbulb' },
  { id: 'UI / Design', label: 'UI / Design', icon: 'bi-palette2' },
];

const RATING_LABELS = {
  1: 'Needs work',
  2: 'Fair',
  3: 'Good',
  4: 'Great',
  5: 'Excellent',
};

function buildMailtoHref({ name, email, category, rating, subject, message }) {
  const finalSubject =
    subject.trim() || `[MyGPT Feedback] ${category} (${rating}/5)`;
  const bodyLines = [
    `Category: ${category}`,
    `Rating: ${rating} / 5 (${RATING_LABELS[rating]})`,
    `From: ${name.trim() || 'Anonymous'}`,
    `Reply-To: ${email.trim() || 'Not provided'}`,
    '',
    'Feedback:',
    message.trim(),
  ];
  return `mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent(
    finalSubject
  )}&body=${encodeURIComponent(bodyLines.join('\n'))}`;
}

export default function FeedbackSection({ user, onBack }) {
  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [category, setCategory] = useState('General');
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [status, setStatus] = useState(null);
  const [history, setHistory] = useState(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
    } catch {
      // Ignore storage quota errors
    }
  }, [history]);

  useEffect(() => {
    if (!hasAuthToken()) return;
    let active = true;
    api.feedback
      .list()
      .then((entries) => {
        if (active && Array.isArray(entries)) {
          setHistory(entries);
        }
      })
      .catch(() => {
        // Keep cached local history if backend is offline
      });
    return () => {
      active = false;
    };
  }, []);

  const mailtoUrl = buildMailtoHref({
    name,
    email,
    category,
    rating,
    subject,
    message,
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmedMessage = message.trim();
    const trimmedEmail = email.trim();

    if (!trimmedMessage) {
      setStatus({
        type: 'error',
        text: 'Please write your feedback message before sending.',
      });
      return;
    }

    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setStatus({
        type: 'error',
        text: 'Please enter a valid email address or leave the field blank.',
      });
      return;
    }

    setIsSubmitting(true);
    setStatus(null);

    const finalSubject =
      subject.trim() || `[MyGPT Feedback] ${category} (${rating}/5)`;

    try {
      const entry = await api.feedback.submit({
        name: name.trim(),
        email: trimmedEmail,
        category,
        rating,
        subject: finalSubject,
        message: trimmedMessage,
      });

      setHistory((prev) => [entry, ...prev].slice(0, 20));
      setSubject('');
      setMessage('');
      setStatus({
        type: 'success',
        text: `Feedback saved and queued for ${FEEDBACK_EMAIL}. Thank you for helping improve MyGPT!`,
      });
    } catch (err) {
      setStatus({
        type: 'error',
        text:
          err?.message ||
          'Direct submission could not be completed. You can send it via your email app below.',
        mailtoUrl,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const displayRating = hoverRating || rating;

  return (
    <section className="feedback-section" aria-label="Feedback section">
      <div className="feedback-container">
        <div className="feedback-header">
          <div className="feedback-header-top">
            <button
              type="button"
              className="feedback-back-btn"
              onClick={onBack}
            >
              <i className="bi bi-arrow-left" aria-hidden="true" />
              <span>Back to Chat</span>
            </button>

            <a
              href={`mailto:${FEEDBACK_EMAIL}`}
              className="feedback-mail-badge"
              title={`Connected email: ${FEEDBACK_EMAIL}`}
            >
              <i className="bi bi-envelope-check" aria-hidden="true" />
              <span>{FEEDBACK_EMAIL}</span>
            </a>
          </div>

          <h1 className="feedback-title">Find &amp; Share Feedback</h1>
          <p className="feedback-subtitle">
            Share bug reports, ideas, or suggestions for MyGPT. Messages are sent directly to{' '}
            <strong>{FEEDBACK_EMAIL}</strong>.
          </p>
        </div>

        <form className="feedback-card" onSubmit={handleSubmit} noValidate>
          <div className="feedback-field">
            <span className="feedback-label">Category</span>
            <div className="feedback-categories" role="radiogroup" aria-label="Feedback category">
              {CATEGORIES.map((item) => {
                const active = category === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`feedback-category-pill ${active ? 'active' : ''}`}
                    onClick={() => setCategory(item.id)}
                  >
                    <i className={`bi ${item.icon}`} aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="feedback-field">
            <span className="feedback-label">Experience Rating</span>
            <div className="feedback-rating-row">
              <div
                className="feedback-stars"
                role="radiogroup"
                aria-label="Rating out of 5 stars"
                onMouseLeave={() => setHoverRating(0)}
              >
                {[1, 2, 3, 4, 5].map((star) => {
                  const filled = star <= displayRating;
                  return (
                    <button
                      key={star}
                      type="button"
                      role="radio"
                      aria-checked={rating === star}
                      aria-label={`${star} star${star > 1 ? 's' : ''} - ${RATING_LABELS[star]}`}
                      className={`feedback-star-btn ${filled ? 'filled' : ''}`}
                      onMouseEnter={() => setHoverRating(star)}
                      onClick={() => setRating(star)}
                    >
                      <i
                        className={`bi ${filled ? 'bi-star-fill' : 'bi-star'}`}
                        aria-hidden="true"
                      />
                    </button>
                  );
                })}
              </div>
              <span className="feedback-rating-label">
                {displayRating}/5 · {RATING_LABELS[displayRating]}
              </span>
            </div>
          </div>

          <div className="feedback-grid-two">
            <label className="feedback-field">
              <span className="feedback-label">Your Name (optional)</span>
              <input
                type="text"
                className="modal-text-input"
                placeholder="Your name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>

            <label className="feedback-field">
              <span className="feedback-label">Your Email (optional)</span>
              <input
                type="email"
                className="modal-text-input"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
          </div>

          <label className="feedback-field">
            <span className="feedback-label">Subject (optional)</span>
            <input
              type="text"
              className="modal-text-input"
              placeholder="Brief summary of your feedback"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            />
          </label>

          <label className="feedback-field">
            <span className="feedback-label">
              Feedback Message <span className="feedback-required">*</span>
            </span>
            <textarea
              className="modal-textarea feedback-textarea"
              rows={5}
              placeholder="Tell us what works well, any bugs you encountered, or features you'd love to see..."
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              required
            />
          </label>

          {status && (
            <div
              className={`feedback-status feedback-status-${status.type}`}
              role="status"
            >
              <i
                className={`bi ${
                  status.type === 'success'
                    ? 'bi-check-circle-fill'
                    : 'bi-exclamation-triangle-fill'
                }`}
                aria-hidden="true"
              />
              <div className="feedback-status-body">
                <span>{status.text}</span>
                {status.mailtoUrl && (
                  <a
                    href={status.mailtoUrl}
                    className="feedback-fallback-link"
                  >
                    <i className="bi bi-envelope-arrow-up" aria-hidden="true" />
                    Send via Email App instead
                  </a>
                )}
              </div>
            </div>
          )}

          <div className="feedback-actions">
            <a
              href={mailtoUrl}
              className="modal-secondary-btn feedback-mailto-btn"
              title={`Open your email client addressed to ${FEEDBACK_EMAIL}`}
            >
              <i className="bi bi-envelope" aria-hidden="true" />
              <span>Open Email App</span>
            </a>

            <button
              type="submit"
              className="modal-primary-btn"
              disabled={isSubmitting}
            >
              <i
                className={`bi ${isSubmitting ? 'bi-hourglass-split' : 'bi-send-fill'}`}
                aria-hidden="true"
              />
              <span>{isSubmitting ? 'Sending...' : 'Send Feedback'}</span>
            </button>
          </div>
        </form>

        {history.length > 0 && (
          <div className="feedback-history">
            <div className="feedback-history-header">
              <h2 className="feedback-history-title">Submitted Feedback</h2>
              <button
                type="button"
                className="feedback-clear-btn"
                onClick={async () => {
                  setHistory([]);
                  if (hasAuthToken()) {
                    try {
                      await api.feedback.clear();
                    } catch {
                      // Ignore offline errors
                    }
                  }
                }}
              >
                Clear
              </button>
            </div>
            <div className="feedback-history-list">
              {history.map((item) => (
                <div key={item.id} className="feedback-history-item">
                  <div className="feedback-history-meta">
                    <span className="feedback-history-cat">{item.category}</span>
                    <span className="feedback-history-rating">
                      <i className="bi bi-star-fill" aria-hidden="true" />
                      {item.rating}/5
                    </span>
                    <span className="feedback-history-time">{item.sentAt}</span>
                  </div>
                  <div className="feedback-history-subject">{item.subject}</div>
                  <p className="feedback-history-msg">{item.message}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
