import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

function isSafeHttpUrl(raw) {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

async function copyTextToClipboard(text) {
  const value = String(text ?? '');
  if (!value) return false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Fall through to legacy textarea fallback (works inside sandboxed iframes)
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = value;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    textarea.remove();
    return ok;
  } catch {
    return false;
  }
}

function extractNodeText(node) {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractNodeText).join('');
  if (node && typeof node === 'object' && node.props) {
    return extractNodeText(node.props.children);
  }
  return '';
}

function stripMarkdown(md) {
  return String(md ?? '')
    .replace(/```[a-zA-Z0-9_-]*\n?([\s\S]*?)```/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*|_)(.*?)\1/g, '$2')
    .replace(/^>\s?/gm, '')
    .replace(/^\|?[\s:-]+\|[\s|:-]*$/gm, '')
    .replace(/^\s*\|/gm, '')
    .replace(/\|\s*$/gm, '')
    .replace(/\s*\|\s*/g, '\t')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function TableWithCopy({ children }) {
  const [copiedTable, setCopiedTable] = useState(false);

  const handleCopyTable = async (e) => {
    const wrap = e.currentTarget.closest('.table-block-wrap');
    const tableEl = wrap?.querySelector('table');
    if (!tableEl) return;
    const rows = Array.from(tableEl.querySelectorAll('tr')).map((tr) =>
      Array.from(tr.querySelectorAll('th, td'))
        .map((cell) => (cell.textContent || '').replace(/\s+/g, ' ').trim())
        .join('\t')
    );
    const ok = await copyTextToClipboard(rows.join('\n'));
    if (ok) {
      setCopiedTable(true);
      setTimeout(() => setCopiedTable(false), 1800);
    }
  };

  return (
    <div className="table-block-wrap">
      <div className="table-copy-bar">
        <span className="table-copy-label">Table</span>
        <button
          type="button"
          className={`inline-copy-btn ${copiedTable ? 'copied' : ''}`}
          onClick={handleCopyTable}
          title="Copy table for Excel / Google Sheets"
          aria-label="Copy table"
        >
          <i className={`bi ${copiedTable ? 'bi-check2' : 'bi-table'}`} aria-hidden="true" />
          <span>{copiedTable ? 'Copied!' : 'Copy table'}</span>
        </button>
      </div>
      <div className="table-scroll-area">
        <table>{children}</table>
      </div>
    </div>
  );
}

function makeHeadingWithCopy(Tag, level) {
  return function HeadingWithCopy({ children }) {
    const [copiedSection, setCopiedSection] = useState(false);

    const handleCopySection = async (e) => {
      const headingEl = e.currentTarget.closest('.heading-copy-row');
      if (!headingEl) return;
      const parts = [headingEl.querySelector(Tag)?.textContent?.trim() || ''];
      let sib = headingEl.nextElementSibling;
      while (sib) {
        if (sib.classList?.contains('heading-copy-row')) {
          const sibLevel = Number(sib.getAttribute('data-level') || 6);
          if (sibLevel <= level) break;
        }
        const text = sib.textContent?.trim();
        if (text) parts.push(text);
        sib = sib.nextElementSibling;
      }
      const ok = await copyTextToClipboard(parts.filter(Boolean).join('\n\n'));
      if (ok) {
        setCopiedSection(true);
        setTimeout(() => setCopiedSection(false), 1800);
      }
    };

    return (
      <div className="heading-copy-row" data-level={level}>
        <Tag>{children}</Tag>
        <button
          type="button"
          className={`inline-copy-btn heading-copy-btn ${copiedSection ? 'copied' : ''}`}
          onClick={handleCopySection}
          title="Copy this section"
          aria-label="Copy section"
        >
          <i className={`bi ${copiedSection ? 'bi-check2' : 'bi-clipboard'}`} aria-hidden="true" />
          <span>{copiedSection ? 'Copied!' : 'Copy'}</span>
        </button>
      </div>
    );
  };
}

function CodeBlockWithCopy({ children }) {
  const [copiedCode, setCopiedCode] = useState(false);

  const handleCopyCode = async () => {
    const raw = extractNodeText(children).replace(/\n$/, '');
    const ok = await copyTextToClipboard(raw);
    if (ok) {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    }
  };

  return (
    <div className="code-block-wrap">
      <button
        type="button"
        className={`code-copy-btn ${copiedCode ? 'copied' : ''}`}
        onClick={handleCopyCode}
        title="Copy code"
        aria-label="Copy code"
      >
        <i className={`bi ${copiedCode ? 'bi-check2' : 'bi-clipboard'}`} aria-hidden="true" />
        <span>{copiedCode ? 'Copied' : 'Copy code'}</span>
      </button>
      <pre>{children}</pre>
    </div>
  );
}

const MARKDOWN_COMPONENTS = {
  pre: CodeBlockWithCopy,
  table: TableWithCopy,
  h2: makeHeadingWithCopy('h2', 2),
  h3: makeHeadingWithCopy('h3', 3),
};

export function ConceptGraphicSvg({ graphic, compact = false }) {
  if (!graphic || !Array.isArray(graphic.shapes)) return null;
  return (
    <svg
      viewBox="0 0 640 360"
      className={compact ? 'gallery-card-svg' : 'generated-image-preview'}
      role="img"
      aria-label={graphic.title || 'Concept graphic'}
    >
      <rect x="0" y="0" width="640" height="360" fill={graphic.background || '#0f172a'} />
      {graphic.shapes.map((shape, idx) => {
        const common = {
          fill: shape.fill ?? 'none',
          stroke: shape.stroke ?? undefined,
          strokeWidth: shape.strokeWidth ?? undefined,
          opacity: shape.opacity ?? 1,
        };
        if (shape.kind === 'rect') {
          return (
            <rect
              key={idx}
              x={shape.x ?? 0}
              y={shape.y ?? 0}
              width={shape.width ?? 40}
              height={shape.height ?? 40}
              rx={shape.rx ?? 0}
              {...common}
            />
          );
        }
        if (shape.kind === 'circle') {
          return (
            <circle
              key={idx}
              cx={shape.cx ?? 320}
              cy={shape.cy ?? 180}
              r={shape.r ?? 40}
              {...common}
            />
          );
        }
        if (shape.kind === 'ellipse') {
          return (
            <ellipse
              key={idx}
              cx={shape.cx ?? 320}
              cy={shape.cy ?? 180}
              rx={shape.rx ?? 60}
              ry={shape.ry ?? 30}
              {...common}
            />
          );
        }
        if (shape.kind === 'line') {
          return (
            <line
              key={idx}
              x1={shape.x1 ?? 0}
              y1={shape.y1 ?? 0}
              x2={shape.x2 ?? 640}
              y2={shape.y2 ?? 360}
              {...common}
              stroke={shape.stroke || graphic.accent || '#38bdf8'}
              strokeWidth={shape.strokeWidth ?? 2}
            />
          );
        }
        if (shape.kind === 'polygon' && shape.points) {
          return <polygon key={idx} points={shape.points} {...common} />;
        }
        return null;
      })}
    </svg>
  );
}

function downloadMedia(url, filename) {
  if (!url) return;
  const a = document.createElement('a');
  a.href = url;
  a.download = filename || 'mygpt-media';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export default function MessageBubble({ message, onOpenLibraryDoc }) {
  const [copiedKey, setCopiedKey] = useState(null);
  const [thoughtExpanded, setThoughtExpanded] = useState(false);
  const [lightboxMedia, setLightboxMedia] = useState(null);
  const isUser = message.role === 'user';

  if (!isUser && message.streaming && !message.content) {
    return null;
  }

  const triggerCopy = async (key, text) => {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    }
  };

  const handleCopyMarkdown = () => triggerCopy('md', message.content || '');
  const handleCopyPlain = () => triggerCopy('plain', stripMarkdown(message.content || ''));
  const handleCopyPrompt = () => triggerCopy('prompt', message.content || '');

  return (
    <div className={`message-row ${isUser ? 'message-row-user' : 'message-row-ai'}`}>
      {!isUser && (
        <div className="avatar avatar-ai" aria-hidden="true">
          <i className="bi bi-stars" />
        </div>
      )}

      <div className={`message-bubble ${isUser ? 'bubble-user' : 'bubble-ai'}`}>
        {!isUser && !message.streaming && message.content && (
          <div className="answer-box-header">
            <span className="answer-box-label">
              {message.model === 'live-clock' ? 'Live Clock' : 'Answer'}
            </span>
            <div className="copy-btn-group">
              <button
                type="button"
                className={`copy-btn ${copiedKey === 'md' ? 'copied' : ''}`}
                onClick={handleCopyMarkdown}
                title="Copy full answer"
                aria-label="Copy full answer"
              >
                <i
                  className={`bi ${copiedKey === 'md' ? 'bi-check2' : 'bi-clipboard'}`}
                  aria-hidden="true"
                />
                <span>{copiedKey === 'md' ? 'Copied!' : 'Copy'}</span>
              </button>
              <button
                type="button"
                className={`copy-btn ${copiedKey === 'plain' ? 'copied' : ''}`}
                onClick={handleCopyPlain}
                title="Copy plain text without formatting"
                aria-label="Copy plain text"
              >
                <i
                  className={`bi ${copiedKey === 'plain' ? 'bi-check2' : 'bi-file-text'}`}
                  aria-hidden="true"
                />
                <span>{copiedKey === 'plain' ? 'Copied!' : 'Plain text'}</span>
              </button>
            </div>
          </div>
        )}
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
            {message.attachments.map((att) => {
              const src = att.previewUrl || att.url || '';
              if (att.kind === 'image' && src) {
                return (
                  <div key={att.id} className="message-media-tile">
                    <button
                      type="button"
                      className="media-zoom-trigger"
                      onClick={() =>
                        setLightboxMedia({ kind: 'image', url: src, title: att.name })
                      }
                      title={`Preview ${att.name}`}
                    >
                      <img
                        src={src}
                        alt={att.name}
                        className="message-attachment-img"
                      />
                    </button>
                    <div className="media-action-bar">
                      <span className="media-caption-text" title={att.name}>
                        {att.name}
                      </span>
                      <button
                        type="button"
                        className="media-mini-btn"
                        onClick={() => downloadMedia(src, att.name)}
                        title="Download image"
                        aria-label={`Download ${att.name}`}
                      >
                        <i className="bi bi-download" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              }
              if (att.kind === 'video' && src) {
                return (
                  <div key={att.id} className="message-media-tile video-tile">
                    <video
                      src={src}
                      controls
                      playsInline
                      preload="metadata"
                      className="message-attachment-video"
                    />
                    <div className="media-action-bar">
                      <span className="media-caption-text" title={att.name}>
                        <i className="bi bi-camera-video" aria-hidden="true" /> {att.name}
                      </span>
                      <button
                        type="button"
                        className="media-mini-btn"
                        onClick={() => downloadMedia(src, att.name)}
                        title="Download video"
                        aria-label={`Download ${att.name}`}
                      >
                        <i className="bi bi-download" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              }
              if (att.kind === 'audio' && src) {
                return (
                  <div key={att.id} className="message-media-tile message-audio-tile">
                    <div className="media-action-bar">
                      <span className="media-caption-text" title={att.name}>
                        <i className="bi bi-file-earmark-music" aria-hidden="true" /> {att.name}
                      </span>
                      <button
                        type="button"
                        className="media-mini-btn"
                        onClick={() => downloadMedia(src, att.name)}
                        title="Download audio"
                        aria-label={`Download ${att.name}`}
                      >
                        <i className="bi bi-download" aria-hidden="true" />
                      </button>
                    </div>
                    <audio
                      src={src}
                      controls
                      preload="metadata"
                      className="message-attachment-audio"
                    />
                  </div>
                );
              }
              const isEditableDoc =
                onOpenLibraryDoc &&
                att.kind !== 'tab' &&
                (att.libraryId || /\.(md|txt|csv|json|ts|tsx|js|jsx|py|sql)$/i.test(att.name || ''));
              if (isEditableDoc) {
                return (
                  <button
                    key={att.id}
                    type="button"
                    className="message-attachment-chip clickable-chip"
                    onClick={() => onOpenLibraryDoc(att)}
                    title={`Open and edit ${att.name}`}
                  >
                    <i className={`bi ${att.icon || 'bi-file-earmark-text'}`} aria-hidden="true" />
                    <span>{att.name}</span>
                    <i className="bi bi-pencil-square" aria-hidden="true" />
                  </button>
                );
              }
              return (
                <div key={att.id} className="message-attachment-chip">
                  <i
                    className={`bi ${att.icon || 'bi-file-earmark'}`}
                    aria-hidden="true"
                  />
                  <span>{att.name}</span>
                </div>
              );
            })}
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
              <span>Reasoning details</span>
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
            {message.sources.map((src, idx) => {
              const safeUrl = isSafeHttpUrl(src.url) ? src.url : null;
              if (safeUrl) {
                return (
                  <a
                    key={idx}
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="search-source-card"
                  >
                    <span className="source-domain">
                      <i className="bi bi-globe2" aria-hidden="true" />
                      {src.domain}
                    </span>
                    <span className="source-title">{src.title}</span>
                  </a>
                );
              }
              return (
                <div key={idx} className="search-source-card">
                  <span className="source-domain">
                    <i className="bi bi-globe2" aria-hidden="true" />
                    {src.domain}
                  </span>
                  <span className="source-title">{src.title}</span>
                </div>
              );
            })}
          </div>
        )}

        {!isUser && message.generatedImage?.url && (
          <figure className="generated-image-card chat-photo-card" style={{ margin: 0 }}>
            <button
              type="button"
              className="media-zoom-trigger"
              onClick={() =>
                setLightboxMedia({
                  kind: 'image',
                  url: message.generatedImage.url,
                  title: message.generatedImage.prompt || 'Generated photo',
                })
              }
              title="Open full size"
            >
              <img
                src={message.generatedImage.url}
                alt={message.generatedImage.prompt || 'Generated photo'}
                className="generated-image-preview"
              />
            </button>
            <figcaption className="generated-image-caption">
              <div className="generated-media-meta">
                <strong>
                  <i className="bi bi-image" aria-hidden="true" /> Generated photo
                </strong>
                {message.generatedImage.model && (
                  <span className="media-model-tag">{message.generatedImage.model}</span>
                )}
              </div>
              <div className="generated-media-actions">
                <button
                  type="button"
                  className="media-mini-btn"
                  onClick={() =>
                    setLightboxMedia({
                      kind: 'image',
                      url: message.generatedImage.url,
                      title: message.generatedImage.prompt || 'Generated photo',
                    })
                  }
                  title="Fullscreen"
                  aria-label="Fullscreen photo"
                >
                  <i className="bi bi-arrows-fullscreen" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="media-mini-btn"
                  onClick={() =>
                    downloadMedia(
                      message.generatedImage.url,
                      `mygpt-photo-${message.id || 'asset'}.png`
                    )
                  }
                  title="Download photo"
                  aria-label="Download generated photo"
                >
                  <i className="bi bi-download" aria-hidden="true" />
                </button>
              </div>
            </figcaption>
          </figure>
        )}

        {!isUser && message.generatedVideo?.url && (
          <figure className="generated-image-card chat-video-card" style={{ margin: 0 }}>
            <video
              src={message.generatedVideo.url}
              controls
              playsInline
              preload="metadata"
              className="generated-video-preview"
            />
            <figcaption className="generated-image-caption">
              <div className="generated-media-meta">
                <strong>
                  <i className="bi bi-camera-reels" aria-hidden="true" /> Generated video
                </strong>
                {message.generatedVideo.model && (
                  <span className="media-model-tag">{message.generatedVideo.model}</span>
                )}
              </div>
              <div className="generated-media-actions">
                <button
                  type="button"
                  className="media-mini-btn"
                  onClick={() =>
                    setLightboxMedia({
                      kind: 'video',
                      url: message.generatedVideo.url,
                      title: message.generatedVideo.prompt || 'Generated video',
                    })
                  }
                  title="Expand video"
                  aria-label="Expand generated video"
                >
                  <i className="bi bi-arrows-fullscreen" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="media-mini-btn"
                  onClick={() =>
                    downloadMedia(
                      message.generatedVideo.url,
                      `mygpt-video-${message.id || 'clip'}.mp4`
                    )
                  }
                  title="Download video"
                  aria-label="Download generated video"
                >
                  <i className="bi bi-download" aria-hidden="true" />
                </button>
              </div>
            </figcaption>
          </figure>
        )}

        {!isUser && message.conceptGraphic && !message.generatedImage?.url && (
          <figure className="generated-image-card" style={{ margin: 0 }}>
            <button
              type="button"
              className="media-zoom-trigger"
              onClick={() =>
                setLightboxMedia({
                  kind: 'graphic',
                  graphic: message.conceptGraphic,
                  title: message.conceptGraphic.title || 'Concept visual',
                })
              }
              title="Open larger view"
            >
              <ConceptGraphicSvg graphic={message.conceptGraphic} />
            </button>
            <figcaption className="generated-image-caption">
              <div className="generated-media-meta">
                <strong>{message.conceptGraphic.title}</strong>
                {message.conceptGraphic.caption && (
                  <span>{message.conceptGraphic.caption}</span>
                )}
              </div>
            </figcaption>
          </figure>
        )}

        {message.content &&
          (isUser ? (
            <div className="message-content">{message.content}</div>
          ) : (
            <div className={`message-content message-markdown ${message.streaming ? 'is-streaming' : ''}`}>
              <ReactMarkdown remarkPlugins={[remarkGfm]} components={MARKDOWN_COMPONENTS}>
                {message.content}
              </ReactMarkdown>
            </div>
          ))}

        {!message.streaming && (
          <div className="message-meta">
            <span className="message-time">{message.timestamp}</span>
            {isUser ? (
              message.content && (
                <button
                  type="button"
                  className={`copy-btn ${copiedKey === 'prompt' ? 'copied' : ''}`}
                  onClick={handleCopyPrompt}
                  title="Copy prompt"
                  aria-label="Copy prompt"
                >
                  <i
                    className={`bi ${copiedKey === 'prompt' ? 'bi-check2' : 'bi-clipboard'}`}
                    aria-hidden="true"
                  />
                  <span>{copiedKey === 'prompt' ? 'Copied!' : 'Copy'}</span>
                </button>
              )
            ) : (
              <div className="copy-btn-group">
                <button
                  type="button"
                  className={`copy-btn ${copiedKey === 'md' ? 'copied' : ''}`}
                  onClick={handleCopyMarkdown}
                  title="Copy full answer (Markdown)"
                  aria-label="Copy full answer"
                >
                  <i
                    className={`bi ${copiedKey === 'md' ? 'bi-check2' : 'bi-clipboard'}`}
                    aria-hidden="true"
                  />
                  <span>{copiedKey === 'md' ? 'Copied!' : 'Copy answer'}</span>
                </button>
                <button
                  type="button"
                  className={`copy-btn ${copiedKey === 'plain' ? 'copied' : ''}`}
                  onClick={handleCopyPlain}
                  title="Copy clean plain text"
                  aria-label="Copy plain text"
                >
                  <i
                    className={`bi ${copiedKey === 'plain' ? 'bi-check2' : 'bi-file-text'}`}
                    aria-hidden="true"
                  />
                  <span>{copiedKey === 'plain' ? 'Copied!' : 'Copy plain'}</span>
                </button>
                <button
                  type="button"
                  className={`copy-btn ${copiedKey === 'raw' ? 'copied' : ''}`}
                  onClick={() => triggerCopy('raw', message.content || '')}
                  title="Copy raw Markdown source"
                  aria-label="Copy Markdown"
                >
                  <i
                    className={`bi ${copiedKey === 'raw' ? 'bi-check2' : 'bi-markdown'}`}
                    aria-hidden="true"
                  />
                  <span>{copiedKey === 'raw' ? 'Copied!' : 'Markdown'}</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {isUser && (
        <div className="avatar avatar-user" aria-hidden="true">
          <i className="bi bi-person-fill" />
        </div>
      )}

      {lightboxMedia && (
        <div
          className="media-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={lightboxMedia.title || 'Media preview'}
          onClick={() => setLightboxMedia(null)}
        >
          <div className="media-lightbox-card" onClick={(e) => e.stopPropagation()}>
            <div className="media-lightbox-header">
              <span>{lightboxMedia.title}</span>
              <div className="generated-media-actions">
                {lightboxMedia.url && (
                  <button
                    type="button"
                    className="modal-secondary-btn"
                    onClick={() =>
                      downloadMedia(lightboxMedia.url, lightboxMedia.title || 'mygpt-media')
                    }
                  >
                    <i className="bi bi-download" aria-hidden="true" /> Download
                  </button>
                )}
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setLightboxMedia(null)}
                  aria-label="Close preview"
                >
                  <i className="bi bi-x-lg" aria-hidden="true" />
                </button>
              </div>
            </div>
            <div className="media-lightbox-body">
              {lightboxMedia.kind === 'video' ? (
                <video
                  src={lightboxMedia.url}
                  controls
                  autoPlay
                  playsInline
                  className="media-lightbox-media"
                />
              ) : lightboxMedia.kind === 'graphic' ? (
                <ConceptGraphicSvg graphic={lightboxMedia.graphic} />
              ) : (
                <img
                  src={lightboxMedia.url}
                  alt={lightboxMedia.title}
                  className="media-lightbox-media"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
