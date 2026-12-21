import { useEffect, useMemo, useRef, useState } from 'react';
import { COMPOSER_MENU_ITEMS } from '../data/mockData';
import MyGPTLogo from './MyGPTLogo';

export default function Sidebar({
  chats,
  projects,
  activeChatId,
  activeProject,
  activeTools,
  isFeedbackOpen,
  isOpen,
  user,
  isAuthenticated,
  onSelectChat,
  onNewChat,
  onDeleteChat,
  onTogglePinChat,
  onRenameChat,
  onSelectProject,
  onDeleteProject,
  onTriggerMenuItem,
  onOpenSection,
  onOpenAccountModal,
  onOpenAuth,
  onLogout,
  onOpenSidebar,
  onCloseSidebar,
}) {
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [helpExpanded, setHelpExpanded] = useState(false);
  const [moreExpanded, setMoreExpanded] = useState(false);
  const [historyQuery, setHistoryQuery] = useState('');
  const [editingChatId, setEditingChatId] = useState(null);
  const [editingTitle, setEditingTitle] = useState('');
  const footerRef = useRef(null);
  const searchInputRef = useRef(null);

  useEffect(() => {
    const handleOutside = (e) => {
      if (footerRef.current && !footerRef.current.contains(e.target)) {
        setProfileMenuOpen(false);
        setHelpExpanded(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        setProfileMenuOpen(false);
        setHelpExpanded(false);
        setEditingChatId(null);
      }
    };
    const handleFocusSearch = () => {
      searchInputRef.current?.focus();
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    window.addEventListener('mygpt:focus-history-search', handleFocusSearch);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
      window.removeEventListener('mygpt:focus-history-search', handleFocusSearch);
    };
  }, []);

  const filteredChats = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    if (!q) return chats;
    return chats.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.messages?.some((m) => m.content?.toLowerCase().includes(q))
    );
  }, [chats, historyQuery]);

  const pinnedChats = useMemo(
    () => filteredChats.filter((c) => c.pinned),
    [filteredChats]
  );

  const groupedHistory = useMemo(() => {
    const groups = new Map();
    filteredChats
      .filter((c) => !c.pinned)
      .forEach((chat) => {
        const label = chat.updatedAt || 'History';
        if (!groups.has(label)) groups.set(label, []);
        groups.get(label).push(chat);
      });
    return Array.from(groups.entries());
  }, [filteredChats]);

  const handleProfileAction = (modalName) => {
    setProfileMenuOpen(false);
    setHelpExpanded(false);
    onOpenAccountModal(modalName);
  };

  const commitRename = (chatId) => {
    if (editingTitle.trim()) {
      onRenameChat(chatId, editingTitle);
    }
    setEditingChatId(null);
    setEditingTitle('');
  };

  const renderChatItem = (chat) => {
    const isActive = !isFeedbackOpen && chat.id === activeChatId;
    const isEditing = editingChatId === chat.id;

    return (
      <li key={chat.id} className="history-item-wrapper">
        {isEditing ? (
          <form
            className="history-rename-form"
            onSubmit={(e) => {
              e.preventDefault();
              commitRename(chat.id);
            }}
          >
            <input
              type="text"
              className="history-rename-input"
              value={editingTitle}
              onChange={(e) => setEditingTitle(e.target.value)}
              onBlur={() => commitRename(chat.id)}
              autoFocus
            />
          </form>
        ) : (
          <>
            <button
              type="button"
              className={`history-item ${isActive ? 'active' : ''}`}
              onClick={() => onSelectChat(chat.id)}
              title={chat.title}
            >
              <span className="history-title">{chat.title}</span>
            </button>
            <div className="history-item-actions">
              <button
                type="button"
                className="history-action-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onTogglePinChat(chat.id);
                }}
                title={chat.pinned ? 'Unpin chat' : 'Pin chat'}
                aria-label={chat.pinned ? `Unpin ${chat.title}` : `Pin ${chat.title}`}
              >
                <i
                  className={`bi ${chat.pinned ? 'bi-pin-angle-fill' : 'bi-pin-angle'}`}
                  aria-hidden="true"
                />
              </button>
              <button
                type="button"
                className="history-action-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  setEditingChatId(chat.id);
                  setEditingTitle(chat.title);
                }}
                title="Rename chat"
                aria-label={`Rename ${chat.title}`}
              >
                <i className="bi bi-pencil" aria-hidden="true" />
              </button>
              <button
                type="button"
                className="history-action-btn danger"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteChat(chat.id);
                }}
                title="Delete chat"
                aria-label={`Delete ${chat.title}`}
              >
                <i className="bi bi-trash3" aria-hidden="true" />
              </button>
            </div>
          </>
        )}
      </li>
    );
  };

  const renderProfilePopover = (extraClass = '') => {
    if (!profileMenuOpen) return null;
    return (
      <div
        className={`profile-popover-menu ${extraClass}`.trim()}
        role="menu"
        aria-label="User account menu"
      >
        <button
          type="button"
          role="menuitem"
          className="profile-popover-header"
          onClick={() => handleProfileAction('profile')}
        >
          <span
            className="user-avatar-initials"
            style={{ backgroundColor: user.avatarColor }}
          >
            {user.initials}
          </span>
          <span className="profile-popover-meta">
            <span className="profile-popover-name">{user.name}</span>
            <span className="profile-popover-plan">{user.plan}</span>
          </span>
          <i className="bi bi-chevron-right profile-chevron" aria-hidden="true" />
        </button>

        <div className="profile-popover-divider" />

        <button
          type="button"
          role="menuitem"
          className="profile-popover-item"
          onClick={() => handleProfileAction('plus')}
        >
          <i className="bi bi-stars" aria-hidden="true" />
          <span>
            {user.plan === 'Normal'
              ? 'Try Plus (Normal · Pro · Ultra)'
              : `Manage ${user.plan} plan`}
          </span>
        </button>

        <button
          type="button"
          role="menuitem"
          className="profile-popover-item"
          onClick={() => handleProfileAction('personalization')}
        >
          <i className="bi bi-clock-history" aria-hidden="true" />
          <span>Personalization</span>
        </button>

        <button
          type="button"
          role="menuitem"
          className="profile-popover-item"
          onClick={() => handleProfileAction('profile')}
        >
          <i className="bi bi-person-circle" aria-hidden="true" />
          <span>Profile</span>
        </button>

        <button
          type="button"
          role="menuitem"
          className="profile-popover-item"
          onClick={() => handleProfileAction('settings')}
        >
          <i className="bi bi-gear" aria-hidden="true" />
          <span>Settings</span>
        </button>

        <div className="profile-popover-divider" />

        <button
          type="button"
          role="menuitem"
          className="profile-popover-item"
          onClick={() => setHelpExpanded((prev) => !prev)}
          aria-expanded={helpExpanded}
        >
          <i className="bi bi-life-preserver" aria-hidden="true" />
          <span className="profile-item-flex">Help</span>
          <i
            className={`bi ${helpExpanded ? 'bi-chevron-down' : 'bi-chevron-right'} profile-chevron`}
            aria-hidden="true"
          />
        </button>

        {helpExpanded && (
          <div className="profile-help-submenu">
            <button
              type="button"
              className="profile-help-subitem"
              onClick={() => handleProfileAction('help-shortcuts')}
            >
              <i className="bi bi-keyboard" aria-hidden="true" />
              <span>Keyboard shortcuts</span>
            </button>
            <button
              type="button"
              className="profile-help-subitem"
              onClick={() => handleProfileAction('help-center')}
            >
              <i className="bi bi-question-circle" aria-hidden="true" />
              <span>Help Center &amp; FAQ</span>
            </button>
            <button
              type="button"
              className="profile-help-subitem"
              onClick={() => handleProfileAction('help-release')}
            >
              <i className="bi bi-megaphone" aria-hidden="true" />
              <span>Release notes</span>
            </button>
            <button
              type="button"
              className="profile-help-subitem"
              onClick={() => {
                setProfileMenuOpen(false);
                setHelpExpanded(false);
                onOpenSection('feedback');
              }}
            >
              <i className="bi bi-chat-square-heart" aria-hidden="true" />
              <span>Send feedback</span>
            </button>
          </div>
        )}

        <button
          type="button"
          role="menuitem"
          className="profile-popover-item logout"
          onClick={() => {
            setProfileMenuOpen(false);
            onLogout();
          }}
        >
          <i className="bi bi-box-arrow-right" aria-hidden="true" />
          <span>Log out</span>
        </button>
      </div>
    );
  };

  return (
    <>
      {isOpen && (
        <div
          className="sidebar-backdrop"
          onClick={onCloseSidebar}
          aria-hidden="true"
        />
      )}

      <aside
        className={`sidebar ${isOpen ? 'sidebar-open' : 'sidebar-closed'}`}
        aria-label="Chat history sidebar"
      >
        {!isOpen ? (
          <div className="sidebar-rail">
            <div className="sidebar-rail-top">
              <button
                type="button"
                className="rail-brand-btn"
                onClick={onNewChat}
                title="MyGPT"
                aria-label="MyGPT Home"
              >
                <MyGPTLogo size={24} />
              </button>

              <button
                type="button"
                className="rail-icon-btn"
                onClick={onOpenSidebar}
                title="Open sidebar"
                aria-label="Open sidebar"
              >
                <i className="bi bi-layout-sidebar" aria-hidden="true" />
              </button>

              <button
                type="button"
                className="rail-icon-btn rail-new-chat"
                onClick={onNewChat}
                title="New chat"
                aria-label="New chat"
              >
                <i className="bi bi-pencil-square" aria-hidden="true" />
              </button>

              <button
                type="button"
                className="rail-icon-btn"
                onClick={() => {
                  onOpenSidebar();
                  setTimeout(() => searchInputRef.current?.focus(), 200);
                }}
                title="Search chats (Ctrl+K)"
                aria-label="Search chats"
              >
                <i className="bi bi-search" aria-hidden="true" />
              </button>

              <button
                type="button"
                className="rail-icon-btn"
                onClick={onOpenSidebar}
                title="Pinned chats"
                aria-label="Pinned chats"
              >
                <i className="bi bi-pin-angle" aria-hidden="true" />
              </button>

              <button
                type="button"
                className="rail-icon-btn"
                onClick={onOpenSidebar}
                title="Chat history"
                aria-label="Chat history"
              >
                <i className="bi bi-chat" aria-hidden="true" />
              </button>

              <button
                type="button"
                className="rail-icon-btn"
                onClick={() => onOpenSection('library')}
                title="Library"
                aria-label="Library"
              >
                <i className="bi bi-collection" aria-hidden="true" />
              </button>

              <button
                type="button"
                className={`rail-icon-btn ${isFeedbackOpen ? 'active' : ''}`}
                onClick={() => onOpenSection('feedback')}
                title="Feedback"
                aria-label="Feedback"
              >
                <i className="bi bi-chat-square-heart" aria-hidden="true" />
              </button>
            </div>

            <div className="sidebar-rail-footer" ref={footerRef}>
              {isAuthenticated && renderProfilePopover('rail-popover')}

              {isAuthenticated ? (
                <button
                  type="button"
                  className="rail-avatar-btn"
                  onClick={() => setProfileMenuOpen((prev) => !prev)}
                  title={`${user.name} (${user.plan})`}
                  aria-label="Open account menu"
                  aria-expanded={profileMenuOpen}
                >
                  <span
                    className="user-avatar-initials"
                    style={{ backgroundColor: user.avatarColor }}
                  >
                    {user.initials}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  className="rail-icon-btn"
                  onClick={() => onOpenAuth('login')}
                  title="Log in"
                  aria-label="Log in"
                >
                  <i className="bi bi-box-arrow-in-right" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="sidebar-top">
              <button
                type="button"
                className="sidebar-brand"
                onClick={onNewChat}
                title="MyGPT Home"
              >
                <MyGPTLogo size={22} />
                <span className="sidebar-brand-text">MyGPT</span>
              </button>

              <div className="sidebar-top-actions">
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => searchInputRef.current?.focus()}
                  title="Search history (Ctrl+K)"
                  aria-label="Search history"
                >
                  <i className="bi bi-search" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={onCloseSidebar}
                  title="Close sidebar"
                  aria-label="Close sidebar"
                >
                  <i className="bi bi-layout-sidebar" aria-hidden="true" />
                </button>
              </div>
            </div>

            <nav className="sidebar-nav" aria-label="Workspace navigation">
              <button
                type="button"
                className={`sidebar-nav-item ${
                  activeChatId === null && !isFeedbackOpen ? 'active' : ''
                }`}
                onClick={onNewChat}
              >
                <i className="bi bi-pencil-square" aria-hidden="true" />
                <span>New chat</span>
              </button>
              <button
                type="button"
                className="sidebar-nav-item"
                onClick={() => onOpenSection('images')}
              >
                <i className="bi bi-images" aria-hidden="true" />
                <span>Images</span>
              </button>
              <button
                type="button"
                className="sidebar-nav-item"
                onClick={() => onOpenSection('library')}
              >
                <i className="bi bi-collection" aria-hidden="true" />
                <span>Library</span>
              </button>
              <button
                type="button"
                className="sidebar-nav-item"
                onClick={() => onOpenSection('plugins')}
              >
                <i className="bi bi-plugin" aria-hidden="true" />
                <span>Plugins</span>
              </button>
              <button
                type="button"
                className={`sidebar-nav-item ${isFeedbackOpen ? 'active' : ''}`}
                onClick={() => onOpenSection('feedback')}
              >
                <i className="bi bi-chat-square-heart" aria-hidden="true" />
                <span>Feedback</span>
              </button>
              <button
                type="button"
                className={`sidebar-nav-item ${moreExpanded ? 'active' : ''}`}
                onClick={() => setMoreExpanded((prev) => !prev)}
                aria-expanded={moreExpanded}
              >
                <i className="bi bi-grid" aria-hidden="true" />
                <span className="sidebar-nav-label">More</span>
                <i
                  className={`bi ${moreExpanded ? 'bi-chevron-up' : 'bi-chevron-down'} sidebar-nav-chevron`}
                  aria-hidden="true"
                />
              </button>

              {moreExpanded && (
                <div className="sidebar-tools-drawer" role="region" aria-label="Chat tools">
                  {COMPOSER_MENU_ITEMS.map((item) => {
                    const isActive =
                      item.actionType === 'toggle-mode'
                        ? activeTools.some((t) => t.id === item.id)
                        : item.actionType === 'project' && Boolean(activeProject);

                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`sidebar-tool-item ${isActive ? 'active' : ''}`}
                        onClick={() => {
                          onTriggerMenuItem(item);
                          if (window.innerWidth <= 768) {
                            onCloseSidebar();
                          }
                        }}
                        title={item.subtitle}
                      >
                        <i
                          className={`bi ${item.icon} sidebar-tool-icon accent-${item.accent || 'neutral'}`}
                          aria-hidden="true"
                        />
                        <span className="sidebar-tool-title">{item.title}</span>
                        {isActive && (
                          <i className="bi bi-check2 sidebar-tool-check" aria-hidden="true" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </nav>

            <div className="sidebar-search-box">
              <i className="bi bi-search" aria-hidden="true" />
              <input
                ref={searchInputRef}
                type="text"
                value={historyQuery}
                onChange={(e) => setHistoryQuery(e.target.value)}
                placeholder="Search history..."
                aria-label="Search chat history"
              />
              {historyQuery && (
                <button
                  type="button"
                  className="sidebar-search-clear"
                  onClick={() => setHistoryQuery('')}
                  aria-label="Clear search"
                >
                  <i className="bi bi-x" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="sidebar-history">
              <div className="history-group">
                <div className="history-section-row">
                  <span className="history-section-label">Projects</span>
                  <button
                    type="button"
                    className="section-add-btn"
                    onClick={() => onOpenSection('projects')}
                    title="Create or manage projects"
                    aria-label="Create or manage projects"
                  >
                    <i className="bi bi-plus" aria-hidden="true" />
                  </button>
                </div>
                {projects.length === 0 ? (
                  <div className="history-empty-inline">No projects</div>
                ) : (
                  <ul className="history-list">
                    {projects.map((proj) => {
                      const isProjActive = activeProject?.id === proj.id;
                      return (
                        <li key={proj.id} className="history-item-wrapper">
                          <button
                            type="button"
                            className={`history-item ${isProjActive ? 'active' : ''}`}
                            onClick={() => onSelectProject(isProjActive ? null : proj)}
                            title={proj.name}
                          >
                            <i className={`bi ${proj.icon}`} aria-hidden="true" />
                            <span className="history-title">{proj.name}</span>
                          </button>
                          {onDeleteProject && (
                            <div className="history-item-actions">
                              <button
                                type="button"
                                className="history-action-btn danger"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onDeleteProject(proj.id);
                                }}
                                title="Delete project"
                                aria-label={`Delete ${proj.name}`}
                              >
                                <i className="bi bi-trash3" aria-hidden="true" />
                              </button>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {pinnedChats.length > 0 && (
                <div className="history-group">
                  <div className="history-section-label">Pinned</div>
                  <ul className="history-list">{pinnedChats.map(renderChatItem)}</ul>
                </div>
              )}

              <div className="history-section-row">
                <span className="history-section-label">History</span>
                <span className="history-count-badge">{filteredChats.length}</span>
              </div>

              {filteredChats.length === 0 ? (
                <div className="history-empty-inline">
                  {historyQuery ? 'No matching chats' : 'No conversations yet'}
                </div>
              ) : (
                groupedHistory.map(([groupLabel, groupChats]) => (
                  <div key={groupLabel} className="history-group">
                    <div className="history-group-label">{groupLabel}</div>
                    <ul className="history-list">{groupChats.map(renderChatItem)}</ul>
                  </div>
                ))
              )}
            </div>

            <div className="sidebar-footer" ref={footerRef}>
              {isAuthenticated && renderProfilePopover()}

              {isAuthenticated ? (
                <>
                  <button
                    type="button"
                    className={`user-profile-trigger ${profileMenuOpen ? 'active' : ''}`}
                    onClick={() => setProfileMenuOpen((prev) => !prev)}
                    aria-expanded={profileMenuOpen}
                    aria-haspopup="menu"
                  >
                    <div
                      className="user-avatar-initials"
                      style={{ backgroundColor: user.avatarColor }}
                    >
                      {user.initials}
                    </div>
                    <div className="user-meta">
                      <span className="user-name">{user.name}</span>
                      <span className="user-plan">
                        {user.plan} · {user.authProvider || 'Email'}
                      </span>
                    </div>
                    <i className="bi bi-three-dots" aria-hidden="true" />
                  </button>

                  {user.plan === 'Normal' && (
                    <button
                      type="button"
                      className="claim-offer-btn"
                      onClick={() => onOpenAccountModal('plus')}
                    >
                      <i className="bi bi-gift" aria-hidden="true" />
                      <span>Try Plus</span>
                    </button>
                  )}
                </>
              ) : (
                <div className="sidebar-auth-footer">
                  <button
                    type="button"
                    className="sidebar-auth-btn primary"
                    onClick={() => onOpenAuth('signup')}
                  >
                    Sign up
                  </button>
                  <button
                    type="button"
                    className="sidebar-auth-btn"
                    onClick={() => onOpenAuth('login')}
                  >
                    Log in
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </aside>
    </>
  );
}
