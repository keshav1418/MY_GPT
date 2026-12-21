import { useEffect, useRef, useState } from 'react';
import { LIBRARY_FILES, MOCK_BROWSER_TABS } from '../data/mockData';

const SKETCH_COLORS = ['#ffffff', '#00FFD5', '#A855F7', '#FF2E93', '#3B82F6', '#FACC15'];

function SketchModal({ onClose, onAttach }) {
  const canvasRef = useRef(null);
  const drawingRef = useRef(false);
  const [penColor, setPenColor] = useState('#00FFD5');
  const [brushSize, setBrushSize] = useState(4);
  const [hasStrokes, setHasStrokes] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#11141D';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }, []);

  const getCoords = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: ((clientX - rect.left) / rect.width) * canvas.width,
      y: ((clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const startDraw = (e) => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const { x, y } = getCoords(e);
    drawingRef.current = true;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.strokeStyle = penColor;
    ctx.lineWidth = brushSize;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    setHasStrokes(true);
  };

  const draw = (e) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const { x, y } = getCoords(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const endDraw = () => {
    drawingRef.current = false;
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#11141D';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    setHasStrokes(false);
  };

  const handleAttach = () => {
    const canvas = canvasRef.current;
    const previewUrl = canvas.toDataURL('image/png');
    onAttach({
      id: `sketch-${Date.now()}`,
      name: `Sketch_${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }).replace(/[:\s]/g, '')}.png`,
      kind: 'image',
      previewUrl,
      size: 'PNG Sketch',
    });
    onClose();
  };

  return (
    <div className="composer-modal-backdrop" onClick={onClose}>
      <div
        className="composer-modal sketch-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Draw a sketch"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="composer-modal-header">
          <div className="composer-modal-title">
            <i className="bi bi-brush" aria-hidden="true" />
            <span>Sketch</span>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close sketch modal"
          >
            <i className="bi bi-x-lg" aria-hidden="true" />
          </button>
        </div>

        <div className="sketch-toolbar">
          <div className="sketch-colors">
            {SKETCH_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                className={`sketch-color-dot ${penColor === color ? 'active' : ''}`}
                style={{ backgroundColor: color }}
                onClick={() => setPenColor(color)}
                aria-label={`Select color ${color}`}
              />
            ))}
          </div>

          <label className="sketch-size-control">
            <span>Size</span>
            <input
              type="range"
              min="2"
              max="14"
              value={brushSize}
              onChange={(e) => setBrushSize(Number(e.target.value))}
            />
          </label>

          <button type="button" className="modal-secondary-btn" onClick={handleClear}>
            <i className="bi bi-eraser" aria-hidden="true" />
            Clear
          </button>
        </div>

        <canvas
          ref={canvasRef}
          width={560}
          height={300}
          className="sketch-canvas"
          onMouseDown={startDraw}
          onMouseMove={draw}
          onMouseUp={endDraw}
          onMouseLeave={endDraw}
          onTouchStart={startDraw}
          onTouchMove={draw}
          onTouchEnd={endDraw}
        />

        <div className="composer-modal-footer">
          <button type="button" className="modal-secondary-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="modal-primary-btn"
            onClick={handleAttach}
            disabled={!hasStrokes}
          >
            <i className="bi bi-paperclip" aria-hidden="true" />
            Attach sketch
          </button>
        </div>
      </div>
    </div>
  );
}

function LibraryModal({ libraryFiles = LIBRARY_FILES, onClose, onAttach }) {
  const [query, setQuery] = useState('');
  const filtered = libraryFiles.filter((file) =>
    file.name.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div className="composer-modal-backdrop" onClick={onClose}>
      <div
        className="composer-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Add from library"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="composer-modal-header">
          <div className="composer-modal-title">
            <i className="bi bi-images" aria-hidden="true" />
            <span>Add from library</span>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close library modal"
          >
            <i className="bi bi-x-lg" aria-hidden="true" />
          </button>
        </div>

        <div className="modal-search-wrap">
          <i className="bi bi-search" aria-hidden="true" />
          <input
            type="text"
            className="modal-search-input"
            placeholder="Search your files..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
          />
        </div>

        <div className="modal-list">
          {filtered.length === 0 ? (
            <div className="modal-empty">No matching files found</div>
          ) : (
            filtered.map((file) => (
              <button
                key={file.id}
                type="button"
                className="modal-list-item"
                onClick={() => {
                  onAttach({
                    id: `${file.id}-${Date.now()}`,
                    name: file.name,
                    kind: 'file',
                    size: file.size,
                    icon: file.icon,
                  });
                  onClose();
                }}
              >
                <i className={`bi ${file.icon} modal-list-icon`} aria-hidden="true" />
                <div className="modal-list-text">
                  <span className="modal-list-title">{file.name}</span>
                  <span className="modal-list-sub">{file.size} · Library</span>
                </div>
                <span className="modal-list-action">Attach</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

function BrowserTabsModal({ onClose, onAttach }) {
  return (
    <div className="composer-modal-backdrop" onClick={onClose}>
      <div
        className="composer-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Add browser tabs"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="composer-modal-header">
          <div className="composer-modal-title">
            <i className="bi bi-window-stack" aria-hidden="true" />
            <span>Add browser tabs</span>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close browser tabs modal"
          >
            <i className="bi bi-x-lg" aria-hidden="true" />
          </button>
        </div>

        <p className="modal-helper-text">
          Connect the Chrome extension or pick an open tab below to include page context in your prompt.
        </p>

        <div className="modal-list">
          {MOCK_BROWSER_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className="modal-list-item"
              onClick={() => {
                onAttach({
                  id: `${tab.id}-${Date.now()}`,
                  name: tab.title,
                  kind: 'tab',
                  size: tab.url,
                  icon: 'bi-window',
                });
                onClose();
              }}
            >
              <i className="bi bi-globe modal-list-icon" aria-hidden="true" />
              <div className="modal-list-text">
                <span className="modal-list-title">{tab.title}</span>
                <span className="modal-list-sub">{tab.url}</span>
              </div>
              <span className="modal-list-action">Add tab</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function ProjectModal({
  projects,
  activeProject,
  onClose,
  onSelectProject,
  onCreateProject,
}) {
  const [newName, setNewName] = useState('');

  const handleCreate = (e) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    onCreateProject(trimmed);
    setNewName('');
    onClose();
  };

  return (
    <div className="composer-modal-backdrop" onClick={onClose}>
      <div
        className="composer-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Work in a project"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="composer-modal-header">
          <div className="composer-modal-title">
            <i className="bi bi-folder2-open" aria-hidden="true" />
            <span>Work in a project</span>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close project modal"
          >
            <i className="bi bi-x-lg" aria-hidden="true" />
          </button>
        </div>

        <form className="project-create-row" onSubmit={handleCreate}>
          <input
            type="text"
            className="modal-text-input"
            placeholder="New project name..."
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            autoFocus
          />
          <button
            type="submit"
            className="modal-primary-btn"
            disabled={!newName.trim()}
          >
            Create
          </button>
        </form>

        <div className="modal-list">
          {projects.length === 0 ? (
            <div className="modal-empty">
              No projects yet. Create one above to organize your chats!
            </div>
          ) : (
            projects.map((project) => {
              const selected = activeProject?.id === project.id;
              return (
                <button
                  key={project.id}
                  type="button"
                  className={`modal-list-item ${selected ? 'selected' : ''}`}
                  onClick={() => {
                    onSelectProject(selected ? null : project);
                    onClose();
                  }}
                >
                  <i className={`bi ${project.icon} modal-list-icon`} aria-hidden="true" />
                  <div className="modal-list-text">
                    <span className="modal-list-title">{project.name}</span>
                    <span className="modal-list-sub">
                      {selected ? 'Active project (click to clear)' : 'Keep files & instructions organized'}
                    </span>
                  </div>
                  <span className="modal-list-action">
                    {selected ? 'Selected' : 'Select'}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

export default function ComposerModals({
  activeModal,
  projects,
  activeProject,
  libraryFiles = LIBRARY_FILES,
  onClose,
  onAttach,
  onSelectProject,
  onCreateProject,
}) {
  if (!activeModal) return null;

  if (activeModal === 'sketch') {
    return <SketchModal onClose={onClose} onAttach={onAttach} />;
  }
  if (activeModal === 'library') {
    return <LibraryModal libraryFiles={libraryFiles} onClose={onClose} onAttach={onAttach} />;
  }
  if (activeModal === 'browser-tabs') {
    return <BrowserTabsModal onClose={onClose} onAttach={onAttach} />;
  }
  if (activeModal === 'project') {
    return (
      <ProjectModal
        projects={projects}
        activeProject={activeProject}
        onClose={onClose}
        onSelectProject={onSelectProject}
        onCreateProject={onCreateProject}
      />
    );
  }
  return null;
}
