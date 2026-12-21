import { useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { LIBRARY_FILES, MOCK_BROWSER_TABS } from '../data/mockData';
import { api } from '../services/api.js';

const SKETCH_COLORS = ['#ffffff', '#00FFD5', '#A855F7', '#FF2E93', '#3B82F6', '#FACC15'];

function downloadTextDoc(filename, content) {
  const blob = new Blob([content || ''], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename || 'document.md';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function SketchModal({ onClose, onAttach, onUploadSketch }) {
  const canvasRef = useRef(null);
  const drawingRef = useRef(false);
  const [penColor, setPenColor] = useState('#00FFD5');
  const [brushSize, setBrushSize] = useState(4);
  const [hasStrokes, setHasStrokes] = useState(false);
  const [saving, setSaving] = useState(false);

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

  const handleAttach = async () => {
    const canvas = canvasRef.current;
    const filename = `Sketch_${new Date()
      .toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      .replace(/[:\s]/g, '')}.png`;
    const previewUrl = canvas.toDataURL('image/png');
    setSaving(true);
    try {
      let persisted = null;
      if (onUploadSketch) {
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
        if (blob) {
          const file = new File([blob], filename, { type: 'image/png' });
          persisted = await onUploadSketch(file);
        }
      }
      onAttach({
        id: persisted?.id || `sketch-${Date.now()}`,
        name: persisted?.name || filename,
        kind: 'image',
        previewUrl: persisted?.url || previewUrl,
        url: persisted?.url || '',
        size: persisted?.size || 'PNG Sketch',
        icon: 'bi-file-earmark-image',
      });
      onClose();
    } finally {
      setSaving(false);
    }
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
            disabled={!hasStrokes || saving}
          >
            <i className="bi bi-paperclip" aria-hidden="true" />
            {saving ? 'Saving...' : 'Attach sketch'}
          </button>
        </div>
      </div>
    </div>
  );
}

const LIBRARY_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'document', label: 'Docs' },
  { id: 'image', label: 'Images' },
  { id: 'video', label: 'Videos' },
  { id: 'audio', label: 'Audio' },
  { id: 'code', label: 'Code' },
];

function LibraryModal({
  libraryFiles = LIBRARY_FILES,
  initialEditFile = null,
  isAuthenticated = false,
  onClose,
  onAttach,
  onDeleteLibraryFile,
  onCreateLibraryDoc,
  onUpdateLibraryFile,
}) {
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');

  // Doc editor state
  const [editorMode, setEditorMode] = useState(null); // null | 'new' | 'edit'
  const [editingFile, setEditingFile] = useState(null);
  const [docName, setDocName] = useState('');
  const [docNotes, setDocNotes] = useState('');
  const [docContent, setDocContent] = useState('');
  const [previewTab, setPreviewTab] = useState('edit'); // 'edit' | 'preview'
  const [editorLoading, setEditorLoading] = useState(false);
  const [editorSaving, setEditorSaving] = useState(false);
  const [editorError, setEditorError] = useState('');
  const [editorNotice, setEditorNotice] = useState('');

  const openEditDoc = async (file) => {
    setEditorError('');
    setEditorNotice('');
    setEditorMode('edit');
    setEditingFile(file);
    setDocName(file.name);
    setDocNotes(file.notes || '');
    setDocContent('');
    setPreviewTab('edit');
    setEditorLoading(true);
    try {
      const res = await api.library.getContent(file.id);
      setEditingFile(res.file || file);
      setDocName(res.file?.name || file.name);
      setDocNotes(res.file?.notes || file.notes || '');
      setDocContent(res.content || '');
    } catch (err) {
      setEditorError(err?.message || 'Unable to load document content.');
    } finally {
      setEditorLoading(false);
    }
  };

  useEffect(() => {
    if (initialEditFile) {
      openEditDoc(initialEditFile);
    }
  }, [initialEditFile]);

  const startNewDoc = () => {
    setEditorError('');
    setEditorNotice('');
    setEditorMode('new');
    setEditingFile(null);
    setDocName('notes.md');
    setDocNotes('');
    setDocContent('# New Document\n\nWrite notes, specifications, or prompts here.\n');
    setPreviewTab('edit');
  };

  const handleSaveDoc = async (e) => {
    e.preventDefault();
    const cleanName = docName.trim();
    if (!cleanName) {
      setEditorError('Document filename is required.');
      return;
    }
    if (!isAuthenticated) {
      setEditorError('Please log in to create or edit library documents.');
      return;
    }
    setEditorError('');
    setEditorNotice('');
    setEditorSaving(true);
    try {
      if (editorMode === 'new') {
        const created = onCreateLibraryDoc
          ? await onCreateLibraryDoc({ name: cleanName, content: docContent, notes: docNotes })
          : await api.library.createDoc({ name: cleanName, content: docContent, notes: docNotes });
        setEditingFile(created);
        setEditorMode('edit');
        setEditorNotice('Document created and saved.');
      } else if (editingFile) {
        const updated = onUpdateLibraryFile
          ? await onUpdateLibraryFile(editingFile.id, {
              name: cleanName,
              notes: docNotes,
              content: docContent,
            })
          : await api.library.update(editingFile.id, {
              name: cleanName,
              notes: docNotes,
              content: docContent,
            });
        setEditingFile(updated);
        setEditorNotice('Changes saved to library.');
      }
    } catch (err) {
      setEditorError(err?.message || 'Failed to save document.');
    } finally {
      setEditorSaving(false);
    }
  };

  const filtered = useMemo(() => {
    return libraryFiles.filter((file) => {
      const matchesQuery = file.name.toLowerCase().includes(query.toLowerCase());
      if (!matchesQuery) return false;
      if (categoryFilter === 'all') return true;
      if (categoryFilter === 'code') {
        return /\.(ts|tsx|js|jsx|py|sql|json)$/i.test(file.name);
      }
      return file.type === categoryFilter;
    });
  }, [libraryFiles, query, categoryFilter]);

  const attachLibraryFile = (file) => {
    onAttach({
      id: `${file.id}-${Date.now()}`,
      libraryId: file.id,
      name: file.name,
      kind:
        file.type === 'image'
          ? 'image'
          : file.type === 'video'
          ? 'video'
          : file.type === 'audio'
          ? 'audio'
          : 'file',
      previewUrl:
        file.type === 'image' || file.type === 'video' || file.type === 'audio' ? file.url : '',
      url: file.url || '',
      size: file.size,
      icon: file.icon,
    });
    onClose();
  };

  return (
    <div className="composer-modal-backdrop" onClick={onClose}>
      <div
        className={`composer-modal ${editorMode ? 'doc-editor-modal' : 'library-modal'}`}
        role="dialog"
        aria-modal="true"
        aria-label={editorMode ? 'Document Editor' : 'Add from library'}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="composer-modal-header">
          <div className="composer-modal-title">
            <i className={`bi ${editorMode ? 'bi-file-earmark-richtext' : 'bi-collection'}`} aria-hidden="true" />
            <span>{editorMode === 'new' ? 'New Document' : editorMode === 'edit' ? `Edit · ${docName || 'Document'}` : 'Library & Docs'}</span>
          </div>
          <div className="generated-media-actions">
            {editorMode ? (
              <button
                type="button"
                className="modal-secondary-btn"
                onClick={() => {
                  setEditorMode(null);
                  setEditingFile(null);
                  setEditorError('');
                  setEditorNotice('');
                }}
              >
                <i className="bi bi-arrow-left" aria-hidden="true" /> Back
              </button>
            ) : (
              <button
                type="button"
                className="modal-primary-btn"
                onClick={startNewDoc}
              >
                <i className="bi bi-plus-lg" aria-hidden="true" /> New Doc
              </button>
            )}
            <button
              type="button"
              className="icon-btn"
              onClick={onClose}
              aria-label="Close library modal"
            >
              <i className="bi bi-x-lg" aria-hidden="true" />
            </button>
          </div>
        </div>

        {editorMode ? (
          <form className="doc-editor-shell" onSubmit={handleSaveDoc}>
            <div className="doc-editor-meta-row">
              <label className="modal-field" style={{ flex: 1 }}>
                <span>Filename</span>
                <input
                  type="text"
                  className="modal-text-input"
                  value={docName}
                  onChange={(e) => setDocName(e.target.value)}
                  placeholder="spec.md"
                  required
                />
              </label>
              <label className="modal-field" style={{ flex: 1 }}>
                <span>Notes (optional)</span>
                <input
                  type="text"
                  className="modal-text-input"
                  value={docNotes}
                  onChange={(e) => setDocNotes(e.target.value)}
                  placeholder="Short summary..."
                />
              </label>
            </div>

            <div className="doc-editor-toolbar">
              <div className="doc-editor-tabs">
                <button
                  type="button"
                  className={`settings-tab-btn ${previewTab === 'edit' ? 'active' : ''}`}
                  onClick={() => setPreviewTab('edit')}
                >
                  <i className="bi bi-pencil" aria-hidden="true" /> Edit
                </button>
                <button
                  type="button"
                  className={`settings-tab-btn ${previewTab === 'preview' ? 'active' : ''}`}
                  onClick={() => setPreviewTab('preview')}
                >
                  <i className="bi bi-eye" aria-hidden="true" /> Preview
                </button>
              </div>
              <div className="generated-media-actions">
                <button
                  type="button"
                  className="modal-secondary-btn"
                  onClick={() => downloadTextDoc(docName, docContent)}
                >
                  <i className="bi bi-download" aria-hidden="true" /> Download
                </button>
                {editingFile && (
                  <button
                    type="button"
                    className="modal-secondary-btn"
                    onClick={() => attachLibraryFile({ ...editingFile, name: docName || editingFile.name })}
                  >
                    <i className="bi bi-paperclip" aria-hidden="true" /> Attach
                  </button>
                )}
              </div>
            </div>

            {editorLoading ? (
              <div className="modal-empty">Loading document...</div>
            ) : previewTab === 'edit' ? (
              <textarea
                className="doc-editor-textarea"
                value={docContent}
                onChange={(e) => setDocContent(e.target.value)}
                placeholder="Write Markdown, plain text, JSON, CSV, or code..."
                spellCheck={false}
              />
            ) : (
              <div className="doc-preview-pane message-markdown">
                {/\.(md|txt)$/i.test(docName) ? (
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>
                    {docContent || '*Nothing to preview yet.*'}
                  </ReactMarkdown>
                ) : (
                  <pre>
                    <code>{docContent || '// Empty file'}</code>
                  </pre>
                )}
              </div>
            )}

            {editorError && <div className="auth-error">{editorError}</div>}
            {editorNotice && (
              <div className="doc-editor-notice">
                <i className="bi bi-check-circle-fill" aria-hidden="true" /> {editorNotice}
              </div>
            )}

            <div className="composer-modal-footer">
              <button
                type="button"
                className="modal-secondary-btn"
                onClick={() => {
                  setEditorMode(null);
                  setEditingFile(null);
                }}
              >
                Close editor
              </button>
              <button
                type="submit"
                className="modal-primary-btn"
                disabled={editorSaving || editorLoading}
              >
                <i className="bi bi-save" aria-hidden="true" />
                {editorSaving ? 'Saving...' : editorMode === 'new' ? 'Create document' : 'Save changes'}
              </button>
            </div>
          </form>
        ) : (
          <>
            <div className="modal-search-wrap">
              <i className="bi bi-search" aria-hidden="true" />
              <input
                type="text"
                className="modal-search-input"
                placeholder="Search docs, images, videos & code..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                autoFocus
              />
            </div>

            <div className="library-filter-row">
              {LIBRARY_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={`library-filter-chip ${categoryFilter === f.id ? 'active' : ''}`}
                  onClick={() => setCategoryFilter(f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="modal-list">
              {filtered.length === 0 ? (
                <div className="modal-empty">
                  {libraryFiles.length === 0
                    ? 'No saved files yet. Click "+ New Doc" or upload a photo, video, or document via the + menu.'
                    : 'No matching files found'}
                </div>
              ) : (
                filtered.map((file) => (
                  <div key={file.id} className="modal-list-item library-row">
                    {file.type === 'image' && file.url ? (
                      <img src={file.url} alt={file.name} className="library-thumb" />
                    ) : file.type === 'video' && file.url ? (
                      <video src={file.url} className="library-thumb" muted preload="metadata" />
                    ) : (
                      <i className={`bi ${file.icon} modal-list-icon`} aria-hidden="true" />
                    )}
                    <div className="modal-list-text">
                      <span className="modal-list-title">{file.name}</span>
                      <span className="modal-list-sub">
                        {file.size} ·{' '}
                        {file.type === 'video'
                          ? 'Video'
                          : file.type === 'image'
                          ? 'Image'
                          : file.type === 'audio'
                          ? 'Audio'
                          : file.editable
                          ? 'Editable Doc'
                          : 'Library'}
                        {file.notes ? ` · ${file.notes}` : ''}
                      </span>
                    </div>
                    {file.editable && (
                      <button
                        type="button"
                        className="modal-list-action secondary"
                        onClick={() => openEditDoc(file)}
                      >
                        <i className="bi bi-pencil" aria-hidden="true" /> Edit
                      </button>
                    )}
                    <button
                      type="button"
                      className="modal-list-action"
                      onClick={() => attachLibraryFile(file)}
                    >
                      Attach
                    </button>
                    {onDeleteLibraryFile && (
                      <button
                        type="button"
                        className="history-action-btn danger"
                        onClick={() => onDeleteLibraryFile(file.id)}
                        title={`Delete ${file.name}`}
                        aria-label={`Delete ${file.name}`}
                      >
                        <i className="bi bi-trash3" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </>
        )}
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
          Connect the Chrome extension or pick an open reference tab below to include page context in your prompt.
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
                      {selected ? 'Active project (click to clear)' : project.description || 'Keep files & instructions organized'}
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
  initialEditFile = null,
  isAuthenticated = false,
  onClose,
  onAttach,
  onUploadSketch,
  onDeleteLibraryFile,
  onCreateLibraryDoc,
  onUpdateLibraryFile,
  onSelectProject,
  onCreateProject,
}) {
  if (!activeModal) return null;

  if (activeModal === 'sketch') {
    return (
      <SketchModal
        onClose={onClose}
        onAttach={onAttach}
        onUploadSketch={onUploadSketch}
      />
    );
  }
  if (activeModal === 'library') {
    return (
      <LibraryModal
        libraryFiles={libraryFiles}
        initialEditFile={initialEditFile}
        isAuthenticated={isAuthenticated}
        onClose={onClose}
        onAttach={onAttach}
        onDeleteLibraryFile={onDeleteLibraryFile}
        onCreateLibraryDoc={onCreateLibraryDoc}
        onUpdateLibraryFile={onUpdateLibraryFile}
      />
    );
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
