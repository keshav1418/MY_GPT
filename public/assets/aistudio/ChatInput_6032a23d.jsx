import { useEffect, useMemo, useRef, useState } from 'react';
import { COMPOSER_MENU_ITEMS } from '../data/mockData';

const THINKING_TOOL = COMPOSER_MENU_ITEMS.find((i) => i.id === 'thinking');

export default function ChatInput({
  value,
  onChange,
  onSend,
  isTyping,
  activeTools,
  onToggleTool,
  onTriggerMenuItem,
  plugins,
  activeProject,
  onSelectProject,
  attachments,
  onRemoveAttachment,
  onOpenVoiceModal,
}) {
  const textareaRef = useRef(null);
  const containerRef = useRef(null);
  const recognitionRef = useRef(null);
  const baseValueRef = useRef('');

  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [menuQuery, setMenuQuery] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState('');

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [value]);

  useEffect(() => {
    const handleGlobalKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'u') {
        setIsMenuOpen(false);
      } else if (e.key === 'Escape') {
        setIsMenuOpen(false);
        if (recognitionRef.current) {
          recognitionRef.current.stop();
        }
      }
    };

    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsMenuOpen(false);
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.removeEventListener('keydown', handleGlobalKeyDown);
      document.removeEventListener('mousedown', handleClickOutside);
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
    };
  }, []);

  useEffect(() => {
    if (!isMenuOpen) {
      setMenuQuery('');
    }
  }, [isMenuOpen]);

  const filteredItems = useMemo(() => {
    const q = menuQuery.trim().toLowerCase();
    if (!q) return COMPOSER_MENU_ITEMS;
    const all = [...COMPOSER_MENU_ITEMS, ...plugins];
    return all.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q)
    );
  }, [menuQuery, plugins]);

  const canSend = (value.trim().length > 0 || attachments.length > 0) && !isTyping;

  const stopDictation = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors if already ended
      }
      recognitionRef.current = null;
    }
    setIsListening(false);
    setVoiceStatus('');
  };

  const handleToggleDictation = () => {
    if (isListening) {
      stopDictation();
      return;
    }

    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setVoiceStatus('Voice API not supported in this browser.');
      setTimeout(() => setVoiceStatus(''), 3000);
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.lang = 'en-US';
      recognition.interimResults = true;
      recognition.continuous = true;

      baseValueRef.current = value.trim();
      let finalTranscript = '';

      recognition.onstart = () => {
        setIsListening(true);
        setVoiceStatus('Listening... speak now');
        textareaRef.current?.focus();
      };

      recognition.onresult = (event) => {
        let interimTranscript = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const transcript = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            finalTranscript += transcript;
          } else {
            interimTranscript += transcript;
          }
        }
        const spoken = `${finalTranscript}${interimTranscript}`.trim();
        const combined = baseValueRef.current
          ? `${baseValueRef.current} ${spoken}`.trim()
          : spoken;
        onChange(combined);
      };

      recognition.onerror = (event) => {
        setIsListening(false);
        recognitionRef.current = null;
        if (event.error === 'not-allowed') {
          setVoiceStatus('Microphone permission denied.');
        } else if (event.error !== 'aborted') {
          setVoiceStatus(`Voice error: ${event.error}`);
        } else {
          setVoiceStatus('');
        }
        setTimeout(() => setVoiceStatus(''), 3000);
      };

      recognition.onend = () => {
        setIsListening(false);
        recognitionRef.current = null;
        setVoiceStatus('');
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setIsListening(false);
      setVoiceStatus('Could not start microphone.');
      setTimeout(() => setVoiceStatus(''), 3000);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (canSend) {
        stopDictation();
        onSend();
      }
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (canSend) {
      stopDictation();
      onSend();
    } else if (!isTyping) {
      onOpenVoiceModal();
    }
  };

  const handleMenuItemClick = (item) => {
    setIsMenuOpen(false);
    onTriggerMenuItem(item);
    if (item.actionType === 'toggle-mode') {
      textareaRef.current?.focus();
    }
  };

  const isToolActive = (id) => activeTools.some((t) => t.id === id);

  return (
    <div className="composer-container" ref={containerRef}>
      <div className="composer-wrapper">
        {isMenuOpen && (
          <div
            className="composer-menu"
            role="menu"
            aria-label="Tools and attachments menu"
          >
            <div className="composer-menu-list">
              {filteredItems.length === 0 ? (
                <div className="composer-menu-empty">
                  No tools or plugins match "{menuQuery}"
                </div>
              ) : (
                filteredItems.map((item) => {
                  const active =
                    item.actionType === 'toggle-mode'
                      ? isToolActive(item.id)
                      : item.actionType === 'project' && Boolean(activeProject);

                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="menuitem"
                      className={`composer-menu-item ${active ? 'active' : ''}`}
                      onClick={() => handleMenuItemClick(item)}
                    >
                      <span
                        className={`composer-menu-icon accent-${item.accent || 'neutral'}`}
                      >
                        <i className={`bi ${item.icon}`} aria-hidden="true" />
                      </span>

                      <span className="composer-menu-text">
                        <span className="composer-menu-title">{item.title}</span>
                        <span className="composer-menu-subtitle">
                          {item.subtitle}
                        </span>
                      </span>

                      {item.shortcut && (
                        <kbd className="composer-menu-shortcut">
                          {item.shortcut}
                        </kbd>
                      )}

                      {active && (
                        <i
                          className="bi bi-check2 composer-menu-check"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })
              )}
            </div>

            <div className="composer-menu-search">
              <input
                type="text"
                className="composer-menu-search-input"
                placeholder="Type to search plugins"
                value={menuQuery}
                onChange={(e) => setMenuQuery(e.target.value)}
                aria-label="Search plugins and tools"
              />
            </div>
          </div>
        )}

        <form className="composer-box" onSubmit={handleSubmit}>
          {voiceStatus && (
            <div className="voice-status-banner" role="status" aria-live="polite">
              <span className={`voice-status-dot ${isListening ? 'live' : ''}`} />
              <span>{voiceStatus}</span>
              {isListening && (
                <button
                  type="button"
                  className="voice-stop-link"
                  onClick={stopDictation}
                >
                  Stop
                </button>
              )}
            </div>
          )}

          {attachments.length > 0 && (
            <div className="composer-attachments">
              {attachments.map((att) => (
                <div key={att.id} className="attachment-chip">
                  {att.kind === 'image' && att.previewUrl ? (
                    <img
                      src={att.previewUrl}
                      alt={att.name}
                      className="attachment-thumb"
                    />
                  ) : att.kind === 'video' && att.previewUrl ? (
                    <video
                      src={att.previewUrl}
                      className="attachment-thumb"
                      muted
                    />
                  ) : (
                    <span className="attachment-file-icon">
                      <i
                        className={`bi ${att.icon || 'bi-file-earmark'}`}
                        aria-hidden="true"
                      />
                    </span>
                  )}

                  <div className="attachment-meta">
                    <span className="attachment-name" title={att.name}>
                      {att.name}
                    </span>
                    {att.size && (
                      <span className="attachment-size">{att.size}</span>
                    )}
                  </div>

                  <button
                    type="button"
                    className="attachment-remove-btn"
                    onClick={() => onRemoveAttachment(att.id)}
                    aria-label={`Remove ${att.name}`}
                    title="Remove attachment"
                  >
                    <i className="bi bi-x" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="composer-row">
            <button
              type="button"
              className={`composer-plus-btn ${isMenuOpen ? 'open' : ''}`}
              onClick={() => setIsMenuOpen((prev) => !prev)}
              title="Add photos, videos, files, or tools"
              aria-label="Add photos, videos, files, or tools"
              aria-expanded={isMenuOpen}
              aria-haspopup="menu"
            >
              <i className="bi bi-plus-lg" aria-hidden="true" />
            </button>

            <textarea
              ref={textareaRef}
              className="composer-input"
              rows={1}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={isListening ? 'Listening... speak now' : 'Ask MyGPT'}
              aria-label="Message input"
            />

            <div className="composer-actions">
              {activeProject && (
                <button
                  type="button"
                  className="active-tool-pill"
                  onClick={() => onSelectProject(null)}
                  title={`Project: ${activeProject.name} (click to remove)`}
                >
                  <i className={`bi ${activeProject.icon}`} aria-hidden="true" />
                  <span>{activeProject.name}</span>
                  <i className="bi bi-x pill-close" aria-hidden="true" />
                </button>
              )}

              {activeTools
                .filter((tool) => tool.id !== 'thinking')
                .map((tool) => (
                  <button
                    key={tool.id}
                    type="button"
                    className={`active-tool-pill accent-${tool.accent || 'neutral'}`}
                    onClick={() => onToggleTool(tool)}
                    title={`${tool.title} active (click to turn off)`}
                  >
                    <i className={`bi ${tool.icon}`} aria-hidden="true" />
                    <span>{tool.pillLabel || tool.title}</span>
                    <i className="bi bi-x pill-close" aria-hidden="true" />
                  </button>
                ))}

              {THINKING_TOOL && (
                <button
                  type="button"
                  className={`composer-think-btn ${
                    isToolActive('thinking') ? 'active' : ''
                  }`}
                  onClick={() => onToggleTool(THINKING_TOOL)}
                  title="Toggle Thinking mode"
                  aria-pressed={isToolActive('thinking')}
                >
                  <i className="bi bi-lightbulb" aria-hidden="true" />
                  <span>Think</span>
                </button>
              )}

              <button
                type="button"
                className={`composer-mic-btn ${isListening ? 'listening' : ''}`}
                onClick={handleToggleDictation}
                title={isListening ? 'Stop voice dictation' : 'Voice to text'}
                aria-label={isListening ? 'Stop voice dictation' : 'Voice to text'}
                aria-pressed={isListening}
              >
                <i
                  className={`bi ${isListening ? 'bi-mic-fill' : 'bi-mic'}`}
                  aria-hidden="true"
                />
              </button>

              <button
                type="submit"
                className={`send-btn ${
                  canSend ? 'send-btn-active' : 'send-btn-voice'
                }`}
                disabled={isTyping}
                title={canSend ? 'Send message' : 'Voice mode'}
                aria-label={canSend ? 'Send message' : 'Voice mode'}
              >
                <i
                  className={`bi ${
                    isTyping
                      ? 'bi-hourglass-split'
                      : canSend
                      ? 'bi-arrow-up'
                      : 'bi-soundwave'
                  }`}
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>
        </form>
      </div>

      <p className="composer-disclaimer">
        MyGPT can make mistakes. Check important info.
      </p>
    </div>
  );
}
