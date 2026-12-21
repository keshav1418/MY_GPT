import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AccountModals from './components/AccountModals.jsx';
import AuthModal from './components/AuthModal.jsx';
import ChatHeader from './components/ChatHeader.jsx';
import ChatInput from './components/ChatInput.jsx';
import ComposerModals from './components/ComposerModals.jsx';
import FeedbackSection from './components/FeedbackSection.jsx';
import MessageBubble from './components/MessageBubble.jsx';
import NeonWaveBackground from './components/NeonWaveBackground.jsx';
import Sidebar from './components/Sidebar.jsx';
import WelcomeScreen from './components/WelcomeScreen.jsx';
import {
  COMPOSER_MENU_ITEMS,
  DEFAULT_PERSONALIZATION,
  DEFAULT_SETTINGS,
  DEFAULT_USER,
  MASTER_PROMPT_TEXT,
  PLUGIN_ITEMS,
} from './data/mockData.js';
import { api, setAuthToken } from './services/api.js';

const UPLOAD_ALLOWED_EXT = new Set([
  '.png', '.jpg', '.jpeg', '.webp', '.gif',
  '.mp4', '.webm', '.mov', '.m4v', '.ogg',
  '.mp3', '.wav', '.m4a', '.aac', '.flac',
  '.txt', '.md', '.csv', '.json', '.pdf', '.ts', '.tsx', '.js', '.jsx', '.py', '.sql',
]);

function formatFileSize(bytes) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function resolveChatMode(activeTools) {
  const ids = new Set(activeTools.map((t) => t.id));
  if (ids.has('create-video') || ids.has('video-studio')) return 'create-video';
  if (ids.has('create-image') || ids.has('diagram-studio')) return 'create-image';
  if (ids.has('master-studio')) return 'master-studio';
  if (ids.has('deep-research')) return 'deep-research';
  if (ids.has('web-search')) return 'web-search';
  if (ids.has('thinking')) return 'thinking';
  return 'standard';
}

function nowTimeLabel() {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authModalState, setAuthModalState] = useState({ open: false, mode: 'login' });

  const [user, setUser] = useState(DEFAULT_USER);
  const [personalization, setPersonalization] = useState(DEFAULT_PERSONALIZATION);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);

  const [chats, setChats] = useState([]);
  const [projects, setProjects] = useState([]);
  const [plugins, setPlugins] = useState(PLUGIN_ITEMS);
  const [libraryFiles, setLibraryFiles] = useState([]);
  const [payments, setPayments] = useState([]);
  const [galleryExtras, setGalleryExtras] = useState([]);

  const [activeChatId, setActiveChatId] = useState(null);
  const [activeProject, setActiveProject] = useState(null);
  const [activeTools, setActiveTools] = useState([]);
  const [attachments, setAttachments] = useState([]);
  const [composerValue, setComposerValue] = useState('');
  const [isTyping, setIsTyping] = useState(false);

  const [isSidebarOpen, setIsSidebarOpen] = useState(
    () => (typeof window !== 'undefined' ? window.innerWidth > 768 : true)
  );
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false);
  const [composerModal, setComposerModal] = useState(null);
  const [initialEditLibraryFile, setInitialEditLibraryFile] = useState(null);
  const [accountModal, setAccountModal] = useState(null);
  const [toast, setToast] = useState(null);
  const [clockZone, setClockZone] = useState(() => {
    try {
      return localStorage.getItem('mygpt_clock_zone') || 'Asia/Kolkata';
    } catch {
      return 'Asia/Kolkata';
    }
  });

  const handleChangeClockZone = useCallback((nextZone) => {
    setClockZone(nextZone);
    try {
      localStorage.setItem('mygpt_clock_zone', nextZone);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const fileInputRef = useRef(null);
  const threadEndRef = useRef(null);
  const toastTimerRef = useRef(null);

  const showToast = useCallback((text, type = 'info') => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ text, type });
    toastTimerRef.current = setTimeout(() => setToast(null), 3500);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme || 'dark');
  }, [settings.theme]);

  useEffect(() => {
    if (settings.autoScroll) {
      threadEndRef.current?.scrollIntoView({ behavior: isTyping ? 'auto' : 'smooth' });
    }
  }, [chats, activeChatId, isTyping, settings.autoScroll]);

  const applyBootstrap = useCallback((payload) => {
    if (!payload) return;
    if (payload.user) setUser(payload.user);
    if (payload.personalization) setPersonalization(payload.personalization);
    if (payload.settings) setSettings((prev) => ({ ...prev, ...payload.settings }));
    if (payload.projects) setProjects(payload.projects);
    if (payload.chats) {
      setChats(payload.chats);
      setActiveChatId((prev) =>
        prev && payload.chats.some((c) => c.id === prev) ? prev : payload.chats[0]?.id ?? null
      );
    }
    if (payload.plugins) setPlugins(payload.plugins);
    if (payload.library) setLibraryFiles(payload.library);
    if (payload.payments) setPayments(payload.payments);
    setIsAuthenticated(true);
  }, []);

  // Restore existing HttpOnly cookie session on page reload (no localStorage tokens)
  useEffect(() => {
    let active = true;
    api
      .bootstrap()
      .then((payload) => {
        if (active && payload) applyBootstrap(payload);
      })
      .catch(() => {
        // 401 simply means user is currently logged out
      });
    return () => {
      active = false;
    };
  }, [applyBootstrap]);

  // Load images gallery whenever the user opens it
  useEffect(() => {
    if (accountModal === 'images' && isAuthenticated) {
      api.images
        .list()
        .then((items) => {
          if (Array.isArray(items)) setGalleryExtras(items);
        })
        .catch(() => {});
    }
  }, [accountModal, isAuthenticated]);

  const activeChat = useMemo(
    () => chats.find((c) => c.id === activeChatId) || null,
    [chats, activeChatId]
  );

  const galleryImages = useMemo(() => {
    const fromChats = [];
    for (const chat of chats) {
      for (const msg of chat.messages || []) {
        if (msg.generatedImage?.url) {
          fromChats.push({
            id: `${msg.id}-img`,
            kind: 'generated-photo',
            prompt: msg.generatedImage.prompt || 'Generated photo',
            url: msg.generatedImage.url,
          });
        }
        if (msg.generatedVideo?.url) {
          fromChats.push({
            id: `${msg.id}-vid`,
            kind: 'generated-video',
            prompt: msg.generatedVideo.prompt || 'Generated video',
            url: msg.generatedVideo.url,
          });
        }
        if (msg.conceptGraphic && !msg.generatedImage?.url) {
          fromChats.push({
            id: `${msg.id}-svg`,
            kind: 'generated',
            prompt: msg.conceptGraphic.title || 'Concept visual',
            conceptGraphic: msg.conceptGraphic,
          });
        }
        for (const att of msg.attachments || []) {
          const mediaUrl = att.url || att.previewUrl || '';
          if (mediaUrl && (att.kind === 'image' || att.kind === 'video')) {
            fromChats.push({
              id: att.id || `${msg.id}-${att.name}`,
              kind: att.kind === 'video' ? 'video' : 'upload',
              prompt: att.name || 'Uploaded media',
              url: mediaUrl,
            });
          }
        }
      }
    }
    const merged = [...fromChats];
    const seenUrls = new Set(merged.map((m) => m.url).filter(Boolean));
    const seenIds = new Set(merged.map((m) => m.id));
    for (const item of galleryExtras) {
      if (!seenIds.has(item.id) && (!item.url || !seenUrls.has(item.url))) {
        seenIds.add(item.id);
        if (item.url) seenUrls.add(item.url);
        merged.push(item);
      }
    }
    for (const file of libraryFiles) {
      if ((file.type === 'image' || file.type === 'video') && file.url && !seenIds.has(file.id) && !seenUrls.has(file.url)) {
        seenIds.add(file.id);
        seenUrls.add(file.url);
        merged.push({
          id: file.id,
          kind: file.type === 'video' ? 'video' : 'upload',
          prompt: file.name,
          url: file.url,
        });
      }
    }
    return merged;
  }, [chats, galleryExtras, libraryFiles]);

  const handleToggleTool = useCallback((tool) => {
    setActiveTools((prev) => {
      const exists = prev.some((t) => t.id === tool.id);
      if (exists) return prev.filter((t) => t.id !== tool.id);
      return [...prev, tool];
    });
  }, []);

  const handleNewChat = useCallback(() => {
    setActiveChatId(null);
    setIsFeedbackOpen(false);
    setComposerValue('');
    setAttachments([]);
    if (typeof window !== 'undefined' && window.innerWidth <= 768) {
      setIsSidebarOpen(false);
    }
  }, []);

  const handleTriggerMenuItem = useCallback(
    (item) => {
      if (!item) return;
      if (item.actionType === 'upload') {
        fileInputRef.current?.click();
      } else if (item.actionType === 'library') {
        setComposerModal('library');
      } else if (item.actionType === 'browser-tabs') {
        setComposerModal('browser-tabs');
      } else if (item.actionType === 'project') {
        setComposerModal('project');
      } else if (item.actionType === 'sketch') {
        setComposerModal('sketch');
      } else if (item.actionType === 'toggle-mode') {
        handleToggleTool(item);
      }
    },
    [handleToggleTool]
  );

  // Global keyboard shortcuts matching Help modal
  useEffect(() => {
    const handleKeyDown = (e) => {
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && key === 'u') {
        e.preventDefault();
        fileInputRef.current?.click();
      } else if (e.altKey && key === 't') {
        e.preventDefault();
        const thinkingTool = COMPOSER_MENU_ITEMS.find((i) => i.id === 'thinking');
        if (thinkingTool) handleToggleTool(thinkingTool);
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && key === 'o') {
        e.preventDefault();
        handleNewChat();
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && key === 's') {
        e.preventDefault();
        setIsSidebarOpen((prev) => !prev);
      } else if ((e.ctrlKey || e.metaKey) && key === 'k') {
        e.preventDefault();
        setIsSidebarOpen(true);
        setTimeout(() => {
          window.dispatchEvent(new Event('mygpt:focus-history-search'));
        }, 120);
      } else if ((e.ctrlKey || e.metaKey) && e.key === '/') {
        e.preventDefault();
        setAccountModal('help-shortcuts');
      } else if (e.key === 'Escape') {
        setComposerModal(null);
        setAccountModal(null);
        if (isAuthenticated) {
          setAuthModalState((prev) => ({ ...prev, open: false }));
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleNewChat, handleToggleTool, isAuthenticated]);

  const handleFileChange = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    for (const file of files) {
      const dotIdx = file.name.lastIndexOf('.');
      const ext = dotIdx >= 0 ? file.name.slice(dotIdx).toLowerCase() : '';
      const isImage = file.type.startsWith('image/');
      const isAudio = file.type.startsWith('audio/') || ['.mp3', '.wav', '.m4a', '.aac', '.flac'].includes(ext);
      const isVideo = !isAudio && file.type.startsWith('video/');
      const previewUrl = isImage || isVideo || isAudio ? URL.createObjectURL(file) : '';
      const localAttachment = {
        id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: file.name,
        kind: isImage ? 'image' : isAudio ? 'audio' : isVideo ? 'video' : 'file',
        previewUrl,
        size: formatFileSize(file.size),
        icon: isImage
          ? 'bi-file-earmark-image'
          : isAudio
          ? 'bi-file-earmark-music'
          : isVideo
          ? 'bi-camera-video'
          : 'bi-file-earmark',
      };
      setAttachments((prev) => [...prev, localAttachment]);

      if (isAuthenticated && UPLOAD_ALLOWED_EXT.has(ext)) {
        try {
          const uploaded = await api.library.upload(file);
          setLibraryFiles((prev) => [uploaded, ...prev]);
          if (uploaded?.url) {
            setAttachments((prev) =>
              prev.map((a) => (a.id === localAttachment.id ? { ...a, url: uploaded.url } : a))
            );
          }
        } catch (err) {
          showToast(err?.message || 'File attached to prompt, but library upload failed.', 'error');
        }
      }
    }
  };

  const handleSend = async (overrideText) => {
    const text = (typeof overrideText === 'string' ? overrideText : composerValue).trim();
    const currentAttachments = [...attachments];
    const currentTools = [...activeTools];
    const currentProject = activeProject;

    if (!text && currentAttachments.length === 0) return;
    if (isTyping) return;

    const promptText = text || 'Analyze the attached items.';
    const mode = resolveChatMode(currentTools);
    const effectiveTimezone =
      clockZone && clockZone !== 'local' ? clockZone : undefined;

    setComposerValue('');
    setAttachments([]);
    setIsFeedbackOpen(false);
    setIsTyping(true);

    const optimisticUserMsg = {
      id: `temp-${Date.now()}`,
      role: 'user',
      content: promptText,
      timestamp: nowTimeLabel(),
      attachments: currentAttachments,
      tools: currentTools,
      project: currentProject,
    };

    const targetChatId = activeChatId;
    const streamAssistantId = `stream-ai-${Date.now()}`;
    const placeholderTempChatId = `temp-chat-${Date.now()}`;

    if (!isAuthenticated) {
      const priorGuestMessages =
        targetChatId && String(targetChatId).startsWith('guest_')
          ? (chats.find((c) => c.id === targetChatId)?.messages || [])
          : [];
      const guestChatId =
        targetChatId && String(targetChatId).startsWith('guest_') ? targetChatId : placeholderTempChatId;
      if (guestChatId === placeholderTempChatId) {
        setChats((prev) => [
          {
            id: placeholderTempChatId,
            title: promptText.slice(0, 56),
            pinned: false,
            projectId: null,
            mode,
            updatedAt: 'Today',
            updatedAtMs: Date.now(),
            messages: [
              optimisticUserMsg,
              { id: streamAssistantId, role: 'assistant', content: '', timestamp: nowTimeLabel(), mode, streaming: true },
            ],
          },
          ...prev,
        ]);
        setActiveChatId(placeholderTempChatId);
      } else {
        setChats((prev) =>
          prev.map((c) =>
            c.id !== guestChatId
              ? c
              : {
                  ...c,
                  messages: [
                    ...c.messages,
                    optimisticUserMsg,
                    { id: streamAssistantId, role: 'assistant', content: '', timestamp: nowTimeLabel(), mode, streaming: true },
                  ],
                }
          )
        );
      }
      try {
        let streamed = '';
        const result = await api.chats.streamGuestChat({
          message: promptText,
          mode,
          history: priorGuestMessages,
          tools: currentTools,
          timezone: effectiveTimezone,
          onDelta: (chunk) => {
            streamed += chunk;
            setChats((prev) =>
              prev.map((c) =>
                c.id !== guestChatId
                  ? c
                  : {
                      ...c,
                      messages: c.messages.map((m) =>
                        m.id === streamAssistantId ? { ...m, content: streamed } : m
                      ),
                    }
              )
            );
          },
        });
        setChats((prev) =>
          prev.map((c) => {
            if (c.id !== guestChatId) return c;
            const kept = c.messages.filter(
              (m) => m.id !== optimisticUserMsg.id && m.id !== streamAssistantId
            );
            return {
              ...c,
              id: guestChatId === placeholderTempChatId ? result.chat.id : c.id,
              updatedAtMs: Date.now(),
              messages: [
                ...kept,
                { ...result.userMessage, content: promptText, attachments: currentAttachments, tools: currentTools },
                result.assistantMessage,
              ],
            };
          })
        );
        if (guestChatId === placeholderTempChatId) {
          setActiveChatId(result.chat.id);
        }
      } catch (err) {
        if (guestChatId === placeholderTempChatId) {
          setChats((prev) => prev.filter((c) => c.id !== placeholderTempChatId));
          setActiveChatId(null);
        } else {
          setChats((prev) =>
            prev.map((c) =>
              c.id === guestChatId
                ? {
                    ...c,
                    messages: c.messages.filter(
                      (m) => m.id !== optimisticUserMsg.id && m.id !== streamAssistantId
                    ),
                  }
                : c
            )
          );
        }
        setComposerValue(text);
        showToast(err?.message || 'Unable to generate reply right now.', 'error');
      } finally {
        setIsTyping(false);
      }
      return;
    }

    if (targetChatId) {
      setChats((prev) =>
        prev.map((c) =>
          c.id === targetChatId ? { ...c, messages: [...c.messages, optimisticUserMsg] } : c
        )
      );
    }

    try {
      if (mode === 'create-image' || mode === 'create-video') {
        if (!targetChatId) {
          const createdChat = await api.chats.quickChat({
            message: promptText,
            mode,
            projectId: currentProject?.id ?? null,
            attachments: currentAttachments,
            tools: currentTools,
            project: currentProject,
            timezone: effectiveTimezone,
          });
          const decoratedMessages = createdChat.messages.map((m, idx) =>
            idx === 0
              ? {
                  ...m,
                  content: promptText,
                  attachments: currentAttachments,
                  tools: currentTools,
                  project: currentProject,
                }
              : m
          );
          const finalChat = { ...createdChat, messages: decoratedMessages };
          setChats((prev) =>
            [finalChat, ...prev].sort(
              (a, b) => Number(b.pinned) - Number(a.pinned) || (b.updatedAtMs || 0) - (a.updatedAtMs || 0)
            )
          );
          setActiveChatId(finalChat.id);
        } else {
          const result = await api.chats.sendMessage(targetChatId, {
            content: promptText,
            mode,
            attachments: currentAttachments,
            tools: currentTools,
            project: currentProject,
            timezone: effectiveTimezone,
          });
          setChats((prev) =>
            prev
              .map((c) => {
                if (c.id !== targetChatId) return c;
                const kept = c.messages.filter((m) => m.id !== optimisticUserMsg.id);
                const userMsg = {
                  ...result.userMessage,
                  content: promptText,
                  attachments: currentAttachments,
                  tools: currentTools,
                  project: currentProject,
                };
                return {
                  ...result.chat,
                  messages: [...kept, userMsg, result.assistantMessage],
                };
              })
              .sort(
                (a, b) => Number(b.pinned) - Number(a.pinned) || (b.updatedAtMs || 0) - (a.updatedAtMs || 0)
              )
          );
        }
      } else if (!targetChatId) {
        const tempChat = {
          id: placeholderTempChatId,
          title: promptText.slice(0, 56),
          pinned: false,
          projectId: currentProject?.id ?? null,
          mode,
          updatedAt: 'Today',
          updatedAtMs: Date.now(),
          messages: [
            optimisticUserMsg,
            { id: streamAssistantId, role: 'assistant', content: '', timestamp: nowTimeLabel(), mode, streaming: true },
          ],
        };
        setChats((prev) => [tempChat, ...prev]);
        setActiveChatId(placeholderTempChatId);

        let streamed = '';
        const result = await api.chats.streamQuickChat({
          message: promptText,
          mode,
          projectId: currentProject?.id ?? null,
          attachments: currentAttachments,
          tools: currentTools,
          project: currentProject,
          timezone: effectiveTimezone,
          onDelta: (chunk) => {
            streamed += chunk;
            setChats((prev) =>
              prev.map((c) =>
                c.id !== placeholderTempChatId
                  ? c
                  : {
                      ...c,
                      messages: c.messages.map((m) =>
                        m.id === streamAssistantId ? { ...m, content: streamed } : m
                      ),
                    }
              )
            );
          },
        });
        const finalChat = {
          ...result.chat,
          messages: result.chat.messages.map((m, idx) =>
            idx === 0
              ? {
                  ...m,
                  content: promptText,
                  attachments: currentAttachments,
                  tools: currentTools,
                  project: currentProject,
                }
              : m
          ),
        };
        setChats((prev) =>
          [finalChat, ...prev.filter((c) => c.id !== placeholderTempChatId)].sort(
            (a, b) => Number(b.pinned) - Number(a.pinned) || (b.updatedAtMs || 0) - (a.updatedAtMs || 0)
          )
        );
        setActiveChatId(finalChat.id);
      } else {
        setChats((prev) =>
          prev.map((c) =>
            c.id !== targetChatId
              ? c
              : {
                  ...c,
                  messages: [
                    ...c.messages,
                    { id: streamAssistantId, role: 'assistant', content: '', timestamp: nowTimeLabel(), mode, streaming: true },
                  ],
                }
          )
        );
        let streamed = '';
        const result = await api.chats.streamMessage(targetChatId, {
          content: promptText,
          mode,
          attachments: currentAttachments,
          tools: currentTools,
          project: currentProject,
          timezone: effectiveTimezone,
          onDelta: (chunk) => {
            streamed += chunk;
            setChats((prev) =>
              prev.map((c) =>
                c.id !== targetChatId
                  ? c
                  : {
                      ...c,
                      messages: c.messages.map((m) =>
                        m.id === streamAssistantId ? { ...m, content: streamed } : m
                      ),
                    }
              )
            );
          },
        });
        setChats((prev) =>
          prev
            .map((c) => {
              if (c.id !== targetChatId) return c;
              const kept = c.messages.filter(
                (m) => m.id !== optimisticUserMsg.id && m.id !== streamAssistantId
              );
              const userMsg = {
                ...result.userMessage,
                content: promptText,
                attachments: currentAttachments,
                tools: currentTools,
                project: currentProject,
              };
              return {
                ...result.chat,
                messages: [...kept, userMsg, result.assistantMessage],
              };
            })
            .sort(
              (a, b) => Number(b.pinned) - Number(a.pinned) || (b.updatedAtMs || 0) - (a.updatedAtMs || 0)
            )
        );
      }
    } catch (err) {
      if (!targetChatId) {
        setChats((prev) => prev.filter((c) => c.id !== placeholderTempChatId));
        setActiveChatId(null);
      } else {
        setChats((prev) =>
          prev.map((c) =>
            c.id === targetChatId
              ? {
                  ...c,
                  messages: c.messages.filter(
                    (m) => m.id !== optimisticUserMsg.id && m.id !== streamAssistantId
                  ),
                }
              : c
          )
        );
      }
      setComposerValue(text);
      showToast(err?.message || 'Unable to generate reply right now.', 'error');
    } finally {
      setIsTyping(false);
    }
  };

  const handleSelectPrompt = (prompt, toolId) => {
    setComposerValue(prompt);
    if (toolId) {
      const found = COMPOSER_MENU_ITEMS.find((i) => i.id === toolId);
      if (found && !activeTools.some((t) => t.id === found.id)) {
        setActiveTools((prev) => [...prev, found]);
      }
    }
  };

  const ensureMasterToolActive = useCallback(() => {
    const masterTool = COMPOSER_MENU_ITEMS.find((i) => i.id === 'master-studio');
    if (!masterTool) return;
    setActiveTools((prev) =>
      prev.some((t) => t.id === 'master-studio') ? prev : [...prev, masterTool]
    );
  }, []);

  const handleActivateMasterAction = useCallback(
    (action) => {
      if (!action) return;
      ensureMasterToolActive();
      setComposerValue(action.prompt);
      if (action.needsUpload) {
        showToast(`All-Features Studio ready — choose a ${action.shortLabel.toLowerCase()} file to upload.`);
        fileInputRef.current?.click();
      }
    },
    [ensureMasterToolActive, showToast]
  );

  const handleInsertMasterPrompt = useCallback(() => {
    ensureMasterToolActive();
    setComposerValue(MASTER_PROMPT_TEXT);
    showToast('Master Prompt loaded. Attach any file or click Send.');
  }, [ensureMasterToolActive, showToast]);

  const handleAuthenticate = async ({ mode, name, email, password }) => {
    try {
      const res =
        mode === 'signup'
          ? await api.auth.signup({ name, email, password })
          : await api.auth.login({ email, password });
      setAuthToken(res.token);
      applyBootstrap(res.bootstrap);
      setAuthModalState({ open: false, mode: 'login' });
      showToast(`Welcome, ${res.user.name}!`);
      return { ok: true };
    } catch (err) {
      return { error: err?.message || 'Authentication failed.' };
    }
  };

  const handleOAuthSignIn = async ({ provider, name, email }) => {
    try {
      const res = await api.auth.oauth({ provider, name, email });
      setAuthToken(res.token);
      applyBootstrap(res.bootstrap);
      setAuthModalState({ open: false, mode: 'login' });
      showToast(`Signed in with ${provider}.`);
      return { ok: true };
    } catch (err) {
      return { error: err?.message || 'OAuth sign-in failed.' };
    }
  };

  const handleLogout = async () => {
    try {
      if (isAuthenticated) await api.auth.logout();
    } catch {
      // Clear local session regardless
    }
    setAuthToken('');
    setIsAuthenticated(false);
    setUser(DEFAULT_USER);
    setChats([]);
    setProjects([]);
    setLibraryFiles([]);
    setPayments([]);
    setGalleryExtras([]);
    setActiveChatId(null);
    setActiveProject(null);
    setActiveTools([]);
    setAttachments([]);
    setIsFeedbackOpen(false);
    setAccountModal(null);
    setAuthModalState({ open: true, mode: 'login' });
  };

  const handleSaveUser = async (updatedUser) => {
    setUser(updatedUser);
    if (!isAuthenticated) return;
    try {
      const saved = await api.profile.update(updatedUser);
      setUser(saved);
      showToast('Profile saved.');
    } catch (err) {
      showToast(err?.message || 'Failed to save profile.', 'error');
    }
  };

  const handleSavePersonalization = async (updated) => {
    setPersonalization(updated);
    if (!isAuthenticated) return;
    try {
      const saved = await api.personalization.update(updated);
      setPersonalization(saved);
      showToast('Personalization saved.');
    } catch (err) {
      showToast(err?.message || 'Failed to save personalization.', 'error');
    }
  };

  const handleUpdateSettings = async (updated) => {
    setSettings(updated);
    if (!isAuthenticated) return;
    try {
      await api.settings.update(updated);
    } catch (err) {
      showToast(err?.message || 'Failed to save settings.', 'error');
    }
  };

  const handleToggleTheme = () => {
    const nextTheme = settings.theme === 'dark' ? 'light' : 'dark';
    handleUpdateSettings({ ...settings, theme: nextTheme });
  };

  const handleSelectPlan = async (planId) => {
    if (planId === 'Normal' && isAuthenticated) {
      try {
        const res = await api.payments.selectFreePlan();
        setUser(res.user);
        showToast('Switched to Normal plan.');
      } catch (err) {
        showToast(err?.message || 'Could not update plan.', 'error');
      }
    }
  };

  const handlePaymentSuccess = (planId, receipt) => {
    setUser((prev) => ({ ...prev, plan: planId }));
    if (receipt) {
      setPayments((prev) => [receipt, ...prev]);
    }
    showToast(`Upgraded to ${planId} plan!`);
  };

  const handleTogglePluginInstall = async (pluginId) => {
    if (!isAuthenticated) {
      setAuthModalState({ open: true, mode: 'login' });
      return;
    }
    try {
      const updated = await api.plugins.toggle(pluginId);
      setPlugins((prev) => prev.map((p) => (p.id === pluginId ? updated : p)));
      showToast(`${updated.title} ${updated.installed ? 'installed' : 'removed'}.`);
    } catch (err) {
      showToast(err?.message || 'Could not update plugin.', 'error');
    }
  };

  const handleCreateProject = async (name) => {
    if (!isAuthenticated) {
      setAuthModalState({ open: true, mode: 'login' });
      return;
    }
    try {
      const created = await api.projects.create(name);
      setProjects((prev) => [created, ...prev]);
      setActiveProject(created);
      showToast(`Project "${created.name}" created.`);
    } catch (err) {
      showToast(err?.message || 'Could not create project.', 'error');
    }
  };

  const handleDeleteProject = async (projectId) => {
    if (!isAuthenticated) return;
    try {
      await api.projects.remove(projectId);
      const removed = projects.find((p) => p.id === projectId);
      setProjects((prev) => prev.filter((p) => p.id !== projectId));
      setActiveProject((prev) => (prev?.id === projectId ? null : prev));
      setChats((prev) =>
        prev.map((c) => (c.projectId === projectId ? { ...c, projectId: null } : c))
      );
      showToast(removed ? `Project "${removed.name}" deleted.` : 'Project deleted.');
    } catch (err) {
      showToast(err?.message || 'Could not delete project.', 'error');
    }
  };

  const handleDeleteChat = async (chatId) => {
    if (!isAuthenticated) return;
    try {
      await api.chats.remove(chatId);
      setChats((prev) => prev.filter((c) => c.id !== chatId));
      if (activeChatId === chatId) setActiveChatId(null);
    } catch (err) {
      showToast(err?.message || 'Could not delete chat.', 'error');
    }
  };

  const handleTogglePinChat = async (chatId) => {
    if (!isAuthenticated) return;
    try {
      const updated = await api.chats.togglePin(chatId);
      setChats((prev) =>
        prev
          .map((c) =>
            c.id === chatId ? { ...c, pinned: updated.pinned, updatedAtMs: updated.updatedAtMs } : c
          )
          .sort(
            (a, b) => Number(b.pinned) - Number(a.pinned) || (b.updatedAtMs || 0) - (a.updatedAtMs || 0)
          )
      );
    } catch (err) {
      showToast(err?.message || 'Could not pin chat.', 'error');
    }
  };

  const handleRenameChat = async (chatId, title) => {
    if (!isAuthenticated) return;
    try {
      const updated = await api.chats.update(chatId, { title: title.trim() });
      setChats((prev) => prev.map((c) => (c.id === chatId ? { ...c, title: updated.title } : c)));
    } catch (err) {
      showToast(err?.message || 'Could not rename chat.', 'error');
    }
  };

  const handleClearChats = async () => {
    if (!isAuthenticated) return;
    try {
      await api.chats.clearAll();
      setChats([]);
      setActiveChatId(null);
      showToast('All chats cleared.');
    } catch (err) {
      showToast(err?.message || 'Could not clear chats.', 'error');
    }
  };

  const handleExportChats = async () => {
    if (!isAuthenticated) return;
    try {
      const blob = await api.chats.exportJson();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'mygpt-chats-export.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('Exported chats as JSON.');
    } catch (err) {
      showToast(err?.message || 'Export failed.', 'error');
    }
  };

  const handleUsePluginInChat = async (plugin) => {
    if (!plugin) return;
    if (isAuthenticated && !plugin.installed) {
      try {
        const updated = await api.plugins.toggle(plugin.id);
        setPlugins((prev) => prev.map((p) => (p.id === plugin.id ? updated : p)));
      } catch (err) {
        showToast(err?.message || 'Could not install plugin.', 'error');
        return;
      }
    }
    setActiveTools((prev) =>
      prev.some((t) => t.id === plugin.id) ? prev : [...prev, plugin]
    );
    showToast(`${plugin.title} added to your prompt.`);
  };

  const handleUploadSketchFile = async (file) => {
    if (!isAuthenticated || !file) return null;
    try {
      const uploaded = await api.library.upload(file);
      setLibraryFiles((prev) => [uploaded, ...prev]);
      showToast('Sketch saved to Library.');
      return uploaded;
    } catch (err) {
      showToast(err?.message || 'Could not save sketch to library.', 'error');
      return null;
    }
  };

  const handleCreateLibraryDoc = async ({ name, content, notes }) => {
    const created = await api.library.createDoc({ name, content, notes });
    setLibraryFiles((prev) => [created, ...prev]);
    showToast(`Created "${created.name}".`);
    return created;
  };

  const handleUpdateLibraryFile = async (fileId, payload) => {
    const updated = await api.library.update(fileId, payload);
    setLibraryFiles((prev) => prev.map((f) => (f.id === fileId ? updated : f)));
    showToast(`Saved "${updated.name}".`);
    return updated;
  };

  const handleOpenLibraryDoc = (att) => {
    if (!att) return;
    const match = libraryFiles.find(
      (f) =>
        (att.libraryId && f.id === att.libraryId) ||
        (att.url && f.url === att.url) ||
        f.name === att.name
    );
    if (!match) {
      showToast('Document not found in your Library.', 'error');
      return;
    }
    setInitialEditLibraryFile(match);
    setComposerModal('library');
  };

  const handleDeleteLibraryFile = async (fileId) => {
    if (!isAuthenticated) return;
    try {
      await api.library.remove(fileId);
      setLibraryFiles((prev) => prev.filter((f) => f.id !== fileId));
      showToast('File removed from library.');
    } catch (err) {
      showToast(err?.message || 'Could not delete file.', 'error');
    }
  };

  const handleOpenSection = (section) => {
    if (section === 'feedback') {
      setIsFeedbackOpen(true);
    } else if (section === 'images') {
      setAccountModal('images');
    } else if (section === 'plugins') {
      setAccountModal('plugins');
    } else if (section === 'library') {
      setComposerModal('library');
    } else if (section === 'projects') {
      setComposerModal('project');
    }
    if (typeof window !== 'undefined' && window.innerWidth <= 768) {
      setIsSidebarOpen(false);
    }
  };

  return (
    <div className="app-shell">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,video/*,audio/*,.pdf,.txt,.md,.csv,.json,.ts,.tsx,.js,.jsx,.py,.sql"
        className="sr-only-file-input"
        onChange={handleFileChange}
        aria-hidden="true"
      />

      <Sidebar
        chats={chats}
        projects={projects}
        activeChatId={activeChatId}
        activeProject={activeProject}
        activeTools={activeTools}
        isFeedbackOpen={isFeedbackOpen}
        isOpen={isSidebarOpen}
        user={user}
        isAuthenticated={isAuthenticated}
        onSelectChat={(id) => {
          setActiveChatId(id);
          setIsFeedbackOpen(false);
          if (typeof window !== 'undefined' && window.innerWidth <= 768) {
            setIsSidebarOpen(false);
          }
        }}
        onNewChat={handleNewChat}
        onDeleteChat={handleDeleteChat}
        onTogglePinChat={handleTogglePinChat}
        onRenameChat={handleRenameChat}
        onSelectProject={setActiveProject}
        onDeleteProject={handleDeleteProject}
        onTriggerMenuItem={handleTriggerMenuItem}
        onOpenSection={handleOpenSection}
        onOpenAccountModal={(modal) => setAccountModal(modal)}
        onOpenAuth={(mode) => setAuthModalState({ open: true, mode })}
        onLogout={handleLogout}
        onOpenSidebar={() => setIsSidebarOpen(true)}
        onCloseSidebar={() => setIsSidebarOpen(false)}
      />

      <main className="chat-main">
        <NeonWaveBackground />

        <ChatHeader
          isFeedbackOpen={isFeedbackOpen}
          user={user}
          isAuthenticated={isAuthenticated}
          theme={settings.theme}
          clockZone={clockZone}
          onChangeClockZone={handleChangeClockZone}
          onToggleSidebar={() => setIsSidebarOpen((prev) => !prev)}
          onToggleTheme={handleToggleTheme}
          onToggleFeedback={() => setIsFeedbackOpen((prev) => !prev)}
          onOpenOffer={() => setAccountModal('plus')}
          onOpenProfile={() => setAccountModal('profile')}
          onOpenAuth={(mode) => setAuthModalState({ open: true, mode })}
        />

        {toast && (
          <div className={`app-toast ${toast.type === 'error' ? 'error' : ''}`} role="status">
            <i
              className={`bi ${
                toast.type === 'error' ? 'bi-exclamation-triangle-fill' : 'bi-check-circle-fill'
              }`}
              aria-hidden="true"
            />
            <span>{toast.text}</span>
          </div>
        )}

        {isFeedbackOpen ? (
          <FeedbackSection
            user={user}
            isAuthenticated={isAuthenticated}
            onBack={() => setIsFeedbackOpen(false)}
          />
        ) : !activeChat || activeChat.messages.length === 0 ? (
          <div className="welcome-center-stage">
            <WelcomeScreen
              activeProject={activeProject}
              onSelectPrompt={handleSelectPrompt}
              onActivateMasterAction={handleActivateMasterAction}
              onInsertMasterPrompt={handleInsertMasterPrompt}
            />
            <ChatInput
              value={composerValue}
              onChange={setComposerValue}
              onSend={() => handleSend()}
              isTyping={isTyping}
              activeTools={activeTools}
              onToggleTool={handleToggleTool}
              onTriggerMenuItem={handleTriggerMenuItem}
              plugins={plugins}
              activeProject={activeProject}
              onSelectProject={setActiveProject}
              attachments={attachments}
              onRemoveAttachment={(id) =>
                setAttachments((prev) => prev.filter((a) => a.id !== id))
              }
              onOpenVoiceModal={() => setAccountModal('voice')}
              onActivateMasterAction={handleActivateMasterAction}
              onInsertMasterPrompt={handleInsertMasterPrompt}
            />
          </div>
        ) : (
          <>
            <div className="chat-thread">
              <div className="messages-container">
                {activeChat.messages.map((msg) => (
                  <MessageBubble
                    key={msg.id}
                    message={msg}
                    onOpenLibraryDoc={handleOpenLibraryDoc}
                  />
                ))}
                {isTyping && !activeChat.messages.some((m) => m.streaming && m.content) && (
                  <div className="message-row message-row-ai">
                    <div className="avatar avatar-ai" aria-hidden="true">
                      <i className="bi bi-stars" />
                    </div>
                    <div className="message-bubble bubble-ai typing-bubble" aria-label="Thinking">
                      <span className="typing-dot" />
                      <span className="typing-dot" />
                      <span className="typing-dot" />
                    </div>
                  </div>
                )}
                <div ref={threadEndRef} />
              </div>
            </div>

            <ChatInput
              value={composerValue}
              onChange={setComposerValue}
              onSend={() => handleSend()}
              isTyping={isTyping}
              activeTools={activeTools}
              onToggleTool={handleToggleTool}
              onTriggerMenuItem={handleTriggerMenuItem}
              plugins={plugins}
              activeProject={activeProject}
              onSelectProject={setActiveProject}
              attachments={attachments}
              onRemoveAttachment={(id) =>
                setAttachments((prev) => prev.filter((a) => a.id !== id))
              }
              onOpenVoiceModal={() => setAccountModal('voice')}
              onActivateMasterAction={handleActivateMasterAction}
              onInsertMasterPrompt={handleInsertMasterPrompt}
            />
          </>
        )}
      </main>

      <ComposerModals
        activeModal={composerModal}
        projects={projects}
        activeProject={activeProject}
        libraryFiles={libraryFiles}
        initialEditFile={initialEditLibraryFile}
        isAuthenticated={isAuthenticated}
        onClose={() => {
          setComposerModal(null);
          setInitialEditLibraryFile(null);
        }}
        onAttach={(att) => setAttachments((prev) => [...prev, att])}
        onUploadSketch={handleUploadSketchFile}
        onDeleteLibraryFile={handleDeleteLibraryFile}
        onCreateLibraryDoc={handleCreateLibraryDoc}
        onUpdateLibraryFile={handleUpdateLibraryFile}
        onSelectProject={setActiveProject}
        onCreateProject={handleCreateProject}
      />

      <AccountModals
        activeModal={accountModal}
        user={user}
        isAuthenticated={isAuthenticated}
        personalization={personalization}
        settings={settings}
        plugins={plugins}
        galleryImages={galleryImages}
        payments={payments}
        libraryFiles={libraryFiles}
        onSaveUser={handleSaveUser}
        onSavePersonalization={handleSavePersonalization}
        onUpdateSettings={handleUpdateSettings}
        onSelectPlan={handleSelectPlan}
        onPaymentSuccess={handlePaymentSuccess}
        onTogglePluginInstall={handleTogglePluginInstall}
        onUsePluginInChat={handleUsePluginInChat}
        onRevokeCurrentSession={handleLogout}
        onClearChats={handleClearChats}
        onExportChats={handleExportChats}
        onSendVoiceText={(voiceText) => handleSend(voiceText)}
        onOpenModal={(nextModal) => {
          if (nextModal === 'library-view') {
            setAccountModal(null);
            setInitialEditLibraryFile(null);
            setComposerModal('library');
          } else {
            setAccountModal(nextModal);
          }
        }}
        onClose={() => setAccountModal(null)}
      />

      <AuthModal
        initialMode={authModalState.mode}
        isOpen={authModalState.open}
        canDismiss={true}
        onAuthenticate={handleAuthenticate}
        onOAuthSignIn={handleOAuthSignIn}
        onClose={() => setAuthModalState((prev) => ({ ...prev, open: false }))}
      />
    </div>
  );
}
