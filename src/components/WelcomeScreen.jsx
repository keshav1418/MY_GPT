import { useState } from 'react';
import {
  MASTER_PROMPT_TEXT,
  MASTER_QUICK_ACTIONS,
  STARTER_PROMPTS,
} from '../data/mockData';
import MyGPTLogo from './MyGPTLogo';

export default function WelcomeScreen({
  activeProject,
  onSelectPrompt,
  onActivateMasterAction,
  onInsertMasterPrompt,
}) {
  const [copiedMaster, setCopiedMaster] = useState(false);

  const handleCopyMasterPrompt = async () => {
    try {
      await navigator.clipboard.writeText(MASTER_PROMPT_TEXT);
      setCopiedMaster(true);
      setTimeout(() => setCopiedMaster(false), 1800);
    } catch {
      // Clipboard unavailable in restricted contexts
    }
  };

  return (
    <div className="welcome-screen">
      <div className="welcome-emblem" aria-hidden="true">
        <MyGPTLogo size={28} />
      </div>
      <h1 className="welcome-title">
        {activeProject ? activeProject.name : 'How can I help you today?'}
      </h1>
      <p className="welcome-subtitle">
        {activeProject
          ? `Working inside project ${activeProject.name}. Upload photos, videos, audio, or files for full analysis and editing guidance.`
          : 'Upload photos, videos, audio, PDFs, or text for analysis, editing steps, rewrites, translation, and creative ideas.'}
      </p>

      {!activeProject && onActivateMasterAction && (
        <div className="welcome-master-banner">
          <div className="welcome-master-head">
            <div className="welcome-master-title-wrap">
              <span className="welcome-master-icon" aria-hidden="true">
                <i className="bi bi-magic" />
              </span>
              <div>
                <h2 className="welcome-master-title">All-Features Master Studio</h2>
                <p className="welcome-master-sub">
                  Returns clear analysis, improvements, Photoshop/CapCut/Canva steps, S/M/L versions &amp; a follow-up question.
                </p>
              </div>
            </div>
            <div className="welcome-master-btns">
              <button
                type="button"
                className="master-copy-btn"
                onClick={handleCopyMasterPrompt}
              >
                <i
                  className={`bi ${copiedMaster ? 'bi-check2' : 'bi-clipboard'}`}
                  aria-hidden="true"
                />
                <span>{copiedMaster ? 'Copied' : 'Copy prompt'}</span>
              </button>
              {onInsertMasterPrompt && (
                <button
                  type="button"
                  className="master-insert-btn"
                  onClick={onInsertMasterPrompt}
                >
                  <i className="bi bi-lightning-charge" aria-hidden="true" />
                  <span>Use prompt</span>
                </button>
              )}
            </div>
          </div>

          <div className="welcome-master-actions">
            {MASTER_QUICK_ACTIONS.map((action) => (
              <button
                key={action.id}
                type="button"
                className="welcome-master-chip"
                onClick={() => onActivateMasterAction(action)}
                title={action.desc}
              >
                <i className={`bi ${action.icon}`} aria-hidden="true" />
                <span>{action.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {!activeProject && onSelectPrompt && (
        <div className="starter-grid">
          {STARTER_PROMPTS.map((item) => (
            <button
              key={item.title}
              type="button"
              className="starter-card"
              onClick={() => onSelectPrompt(item.prompt, item.toolId)}
            >
              <i className={`bi ${item.icon} starter-icon`} aria-hidden="true" />
              <div className="starter-text">
                <span className="starter-title">{item.title}</span>
                <span className="starter-desc">{item.prompt}</span>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
