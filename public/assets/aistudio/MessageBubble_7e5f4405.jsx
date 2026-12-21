import { useState } from 'react';

export default function MessageBubble({ message }) {
  const [copied, setCopied] = useState(false);
  const [thoughtExpanded, setThoughtExpanded] = useState(false);
  const isUser = message.role === 'user';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.content || '');
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  };

  return (
    <div className={`message-row ${isUser ? 'message-row-user' : 'message-row-ai'}`}>
      {!isUser && (
        <div className="avatar avatar-ai" aria-hidden="true">
          <i className="bi bi-stars" />
        </div>
      )}

      <div className={`message-bubble ${isUser ? 'bubble-user' : 'bubble-ai'}`}>
        {isUser && ((message.tools && message.tools.length > 0) || message.project) && (
          <div className="message-tool-badges">
            {message.project && (
              <span className="message-tool-badge">
                <i className={`bi ${message.project.icon}`} aria-hidden="true" />
                {message.project.name}
              </span>
            )}
            {(message.tools || []).map((tool) => (
              <span key={tool.id} className="message-tool-badge">
                <i className={`bi ${tool.icon}`} aria-hidden="true" />
                {tool.pillLabel || tool.title}
              </span>
            ))}
          </div>
        )}

        {isUser && message.attachments && message.attachments.length > 0 && (
          <div className="message-attachments">
            {message.attachments.map((att) =>
              att.kind === 'image' && att.previewUrl ? (
                <img
                  key={att.id}
                  src={att.previewUrl}
                  alt={att.name}
                  className="message-attachment-img"
                />
              ) : att.kind === 'video' && att.previewUrl ? (
                <video
                  key={att.id}
                  src={att.previewUrl}
                  controls
                  className="message-attachment-video"
                />
              ) : (
                <div key={att.id} className="message-attachment-chip">
                  <i
                    className={`bi ${att.icon || 'bi-file-earmark'}`}
                    aria-hidden="true"
                  />
                  <span>{att.name}</span>
                </div>
              )
            )}
          </div>
        )}

        {!isUser && message.thoughtSummary && (
          <div className="thought-card">
            <button
              type="button"
              className="thought-toggle"
              onClick={() => setThoughtExpanded((prev) => !prev)}
            >
              <i className="bi bi-lightbulb" aria-hidden="true" />
              <span>Thought for 3 seconds</span>
              <i
                className={`bi ${thoughtExpanded ? 'bi-chevron-up' : 'bi-chevron-down'}`}
                aria-hidden="true"
              />
            </button>
            {thoughtExpanded && (
              <p className="thought-details">{message.thoughtSummary}</p>
            )}
          </div>
        )}

        {!isUser && message.sources && message.sources.length > 0 && (
          <div className="search-sources-row">
            {message.sources.map((src, idx) => (
              <div key={idx} className="search-source-card">
                <span className="source-domain">
                  <i className="bi bi-globe2" aria-hidden="true" />
                  {src.domain}
                </span>
                <span className="source-title">{src.title}</span>
              </div>
            ))}
          </div>
        )}

        {!isUser && message.generatedImage && (
          <div className="generated-image-card">
            <img
              src={message.generatedImage.url}
              alt={message.generatedImage.prompt}
              className="generated-image-preview"
            />
          </div>
        )}

        {message.content && (
          <div className="message-content">{message.content}</div>
        )}

        <div className="message-meta">
          <span className="message-time">{message.timestamp}</span>
          {!isUser && (
            <button
              type="button"
              className="copy-btn"
              onClick={handleCopy}
              title="Copy response"
              aria-label="Copy response"
            >
              <i
                className={`bi ${copied ? 'bi-check2' : 'bi-clipboard'}`}
                aria-hidden="true"
              />
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          )}
        </div>
      </div>

      {isUser && (
        <div className="avatar avatar-user" aria-hidden="true">
          <i className="bi bi-person-fill" />
        </div>
      )}
    </div>
  );
}
