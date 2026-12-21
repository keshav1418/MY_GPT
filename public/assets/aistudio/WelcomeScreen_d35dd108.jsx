import { STARTER_PROMPTS } from '../data/mockData';
import MyGPTLogo from './MyGPTLogo';

export default function WelcomeScreen({ activeProject, onSelectPrompt }) {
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
          ? `Working inside project ${activeProject.name}. Use + or the sidebar for photos, videos, sketches, web search, or deep research.`
          : 'Use + or the sidebar for photos, videos, sketches, web search, deep research, or pick a tool below.'}
      </p>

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
