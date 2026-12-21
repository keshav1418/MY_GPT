import { useEffect, useMemo, useRef, useState } from 'react';
import { COMPOSER_MENU_ITEMS, MASTER_QUICK_ACTIONS } from '../data/mockData';

const THINKING_TOOL = COMPOSER_MENU_ITEMS.find((i) => i.id === 'thinking');
const MASTER_TOOL = COMPOSER_MENU_ITEMS.find((i) => i.id === 'master-studio');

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
  onActivateMasterAction,
  onInsertMasterPrompt,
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

  const menuCoreIds = useMemo(
    () => new Set(COMPOSER_MENU_ITEMS.map((i) => i.id)),
    []
  );

  const installedExtraPlugins = useMemo(
    () =>
      (plugins || []).filter(
        (p) =>
          p.installed &&
          !menuCoreIds.has(p.id) &&
          !(p.id === 'diagram-studio' && menuCoreIds.has('create-image')) &&
          !(p.id === 'video-studio' && menuCoreIds.has('create-video'))
      ),
    [plugins, menuCoreIds]
  );

  const filteredItems = useMemo(() => {
    const q = menuQuery.trim().toLowerCase();
    if (!q) return COMPOSER_MENU_ITEMS;
    const all = [...COMPOSER_MENU_ITEMS, ...installedExtraPlugins, ...(plugins || []).filter((p) => !p.installed)];
    const seen = new Set();
    return all.filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return (
        item.title.toLowerCase().includes(q) ||
        (item.subtitle || '').toLowerCase().includes(q)
      );
    });
  }, [menuQuery, plugins, installedExtraPlugins]);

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

  const renderMenuItem = (item) => {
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
          <span className="composer-menu-subtitle">{item.subtitle}</span>
        </span>

        {item.shortcut && (
          <kbd className="composer-menu-shortcut">{item.shortcut}</kbd>
        )}

        {active && (
          <i
            className="bi bi-check2 composer-menu-check"
            aria-hidden="true"
          />
        )}
      </button>
    );
  };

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
                <>
                  {filteredItems.map(renderMenuItem)}
                  {!menuQuery.trim() && installedExtraPlugins.length > 0 && (
                    <>
                      <div className="composer-menu-divider">
                        <span>Installed Plugins</span>
                      </div>
                      {installedExtraPlugins.map(renderMenuItem)}
                    </>
                  )}
                </>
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
          {isToolActive('master-studio') && onActivateMasterAction && (
            <div className="master-quick-strip" role="toolbar" aria-label="All-Features quick actions">
              {MASTER_QUICK_ACTIONS.map((action) => (
                <button
                  key={action.id}
                  type="button"
                  className="master-quick-chip"
                  onClick={() => onActivateMasterAction(action)}
                  title={action.desc}
                >
                  <i className={`bi ${action.icon}`} aria-hidden="true" />
                  <span>{action.shortLabel}</span>
                </button>
              ))}
              {onInsertMasterPrompt && (
                <button
                  type="button"
                  className="master-quick-chip prompt-chip"
                  onClick={onInsertMasterPrompt}
                  title="Insert full Master Prompt template"
                >
                  <i className="bi bi-file-earmark-text" aria-hidden="true" />
                  <span>Master Prompt</span>
                </button>
              )}
            </div>
          )}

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
              placeholder={
                isListening
                  ? 'Listening... speak now'
                  : isToolActive('master-studio')
                  ? 'Upload photo, video, audio, file or paste text for full analysis & editing steps...'
                  : 'Ask MyGPT'
              }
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
                .filter((tool) => tool.id !== 'thinking' && tool.id !== 'master-studio')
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

              {MASTER_TOOL && (
                <button
                  type="button"
                  className={`composer-master-btn ${
                    isToolActive('master-studio') ? 'active' : ''
                  }`}
                  onClick={() => onToggleTool(MASTER_TOOL)}
                  title="Toggle All-Features Master Studio (photo, video, audio, file & text analysis + editing guides)"
                  aria-pressed={isToolActive('master-studio')}
                >
                  <i className="bi bi-magic" aria-hidden="true" />
                  <span>Studio</span>
                </button>
              )}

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
