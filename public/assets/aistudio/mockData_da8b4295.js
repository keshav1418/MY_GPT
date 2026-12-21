export const DEFAULT_USER = {
  name: 'Keshav Manchikanti',
  initials: 'KM',
  email: 'keshav.manchikanti@example.com',
  plan: 'Normal',
  authProvider: 'Email',
  avatarColor: '#E54D42',
};

export const PRICING_PLANS = [
  {
    id: 'Normal',
    name: 'Normal',
    price: '$0',
    inrPrice: '₹0',
    period: '/ month',
    tagline: 'Essential AI tools for everyday tasks',
    badge: null,
    features: [
      'Standard chat & conversation history',
      'Basic photo & file uploads',
      'Web search & standard Thinking mode',
      'Voice-to-text search bar dictation',
    ],
  },
  {
    id: 'Pro',
    name: 'Pro',
    price: '$20',
    inrPrice: '₹1,699',
    period: '/ month',
    tagline: 'More power, tools, and higher limits',
    badge: 'Popular',
    features: [
      'Everything in Normal',
      'Extended Photo, Video & Library uploads',
      'Create Image, Sketch & Deep Research',
      'Projects, Browser Tabs & Plugin access',
    ],
  },
  {
    id: 'Ultra',
    name: 'Ultra',
    price: '$200',
    inrPrice: '₹16,999',
    period: '/ month',
    tagline: 'Unlimited capacity & fastest priority access',
    badge: 'Best Value',
    features: [
      'Everything in Pro',
      'Unlimited Thinking & Deep Research runs',
      'Priority Voice Mode & instant rendering',
      'Early access to new plugins & features',
    ],
  },
];

export const OAUTH_PROVIDERS = [
  {
    id: 'Google',
    label: 'Continue with Google',
    sampleName: 'Keshav Manchikanti',
    sampleEmail: 'keshav.manchikanti@gmail.com',
  },
  {
    id: 'Microsoft',
    label: 'Continue with Microsoft',
    sampleName: 'Keshav Manchikanti',
    sampleEmail: 'keshav.manchikanti@outlook.com',
  },
  {
    id: 'Apple',
    label: 'Continue with Apple',
    sampleName: 'Keshav Manchikanti',
    sampleEmail: 'keshav.manchikanti@icloud.com',
  },
];

export const STARTER_PROMPTS = [
  {
    icon: 'bi-palette',
    title: 'Create an image',
    prompt: 'Visualize a glowing futuristic neon skyline over calm water.',
    toolId: 'create-image',
  },
  {
    icon: 'bi-globe2',
    title: 'Search the web',
    prompt: 'Find the latest updates on React performance and web standards.',
    toolId: 'web-search',
  },
  {
    icon: 'bi-binoculars',
    title: 'Run deep research',
    prompt: 'Give me a detailed report on modern frontend state management.',
    toolId: 'deep-research',
  },
  {
    icon: 'bi-lightbulb',
    title: 'Think step-by-step',
    prompt: 'Compare local storage vs IndexedDB for saving chat history and media.',
    toolId: 'thinking',
  },
];

export const DEFAULT_PERSONALIZATION = {
  aboutYou: 'Frontend developer building modern React interfaces.',
  responseStyle: 'Concise, practical, with clean code examples.',
  memoryEnabled: true,
};

export const DEFAULT_SETTINGS = {
  theme: 'dark',
  language: 'English (US)',
  voice: 'Sol',
  autoScroll: true,
  sendWithEnter: true,
};

export const INITIAL_CHATS = [
  {
    id: 'chat-pinned-1',
    title: 'Track fresher IT jobs in Hyderabad',
    pinned: true,
    projectId: null,
    updatedAt: 'Today',
    messages: [
      {
        id: 'm-p1',
        role: 'user',
        content: 'How should I track fresher IT job openings in Hyderabad efficiently?',
        timestamp: '10:05 AM',
      },
      {
        id: 'm-p2',
        role: 'assistant',
        content:
          'Set up a focused daily routine: filter LinkedIn, Naukri, and company career portals for "0-1 years" React/Node/Java roles in HITEC City & Gachibowli, and track application status + referral contacts in a structured spreadsheet.',
        timestamp: '10:05 AM',
      },
    ],
  },
  {
    id: 'chat-1',
    title: 'Heart attack symptoms',
    pinned: false,
    projectId: null,
    updatedAt: 'Today',
    messages: [
      {
        id: 'm-1',
        role: 'user',
        content: 'What are common warning signs of a heart attack?',
        timestamp: '09:40 AM',
      },
      {
        id: 'm-2',
        role: 'assistant',
        content:
          'Common signs include chest pressure or tightness, discomfort radiating to the arm, neck, jaw, or back, shortness of breath, cold sweats, and sudden nausea. Always seek emergency medical help immediately if these occur.',
        timestamp: '09:40 AM',
      },
    ],
  },
  {
    id: 'chat-2',
    title: 'Interview Answers Writing',
    pinned: false,
    projectId: null,
    updatedAt: 'Yesterday',
    messages: [
      {
        id: 'm-3',
        role: 'user',
        content: 'Help me structure my "Tell me about yourself" answer for a React role.',
        timestamp: 'Yesterday',
      },
      {
        id: 'm-4',
        role: 'assistant',
        content:
          'Use Present → Past → Future: start with your current React projects, highlight 1-2 measurable UI/performance wins, and close with why you want to contribute to the target team.',
        timestamp: 'Yesterday',
      },
    ],
  },
  {
    id: 'chat-3',
    title: 'ChatGPT Tech Stack',
    pinned: false,
    projectId: null,
    updatedAt: 'Yesterday',
    messages: [
      {
        id: 'm-5',
        role: 'user',
        content: 'What frontend tech stack works best for a responsive ChatGPT clone?',
        timestamp: 'Yesterday',
      },
      {
        id: 'm-6',
        role: 'assistant',
        content:
          'React 18 + Vite for fast HMR, CSS custom properties for instant dark/light theme switching, and Bootstrap Icons for crisp vector UI icons.',
        timestamp: 'Yesterday',
      },
    ],
  },
  {
    id: 'chat-4',
    title: 'Neon Interface Palettes',
    pinned: false,
    projectId: null,
    updatedAt: 'Previous 7 Days',
    messages: [],
  },
  {
    id: 'chat-5',
    title: 'Install React Dependencies',
    pinned: false,
    projectId: null,
    updatedAt: 'Previous 7 Days',
    messages: [],
  },
  {
    id: 'chat-6',
    title: 'Clarify yes',
    pinned: false,
    projectId: null,
    updatedAt: 'Previous 7 Days',
    messages: [],
  },
  {
    id: 'chat-7',
    title: 'Resume Creation',
    pinned: false,
    projectId: null,
    updatedAt: 'Previous 7 Days',
    messages: [],
  },
];

export const COMPOSER_MENU_ITEMS = [
  {
    id: 'upload',
    title: 'Add photos & files',
    subtitle: 'Upload photos, videos & files',
    icon: 'bi-paperclip',
    accent: 'neutral',
    shortcut: 'Ctrl+U',
    actionType: 'upload',
  },
  {
    id: 'library',
    title: 'Add from library',
    subtitle: 'Browse and search your files',
    icon: 'bi-images',
    accent: 'neutral',
    actionType: 'library',
  },
  {
    id: 'create-image',
    title: 'Create image',
    subtitle: 'Visualize anything',
    icon: 'bi-palette',
    accent: 'sky',
    pillLabel: 'Create image',
    actionType: 'toggle-mode',
  },
  {
    id: 'browser-tabs',
    title: 'Add browser tabs',
    subtitle: 'Install the Chrome extension to ask about your browser',
    icon: 'bi-window-stack',
    accent: 'cyan',
    actionType: 'browser-tabs',
  },
  {
    id: 'web-search',
    title: 'Web search',
    subtitle: 'Find real-time news and info',
    icon: 'bi-globe2',
    accent: 'blue',
    pillLabel: 'Search',
    actionType: 'toggle-mode',
  },
  {
    id: 'project',
    title: 'Work in a project',
    subtitle: 'Start a chat in a project',
    icon: 'bi-folder2-open',
    accent: 'neutral',
    pillLabel: 'Project',
    actionType: 'project',
  },
  {
    id: 'deep-research',
    title: 'Deep research',
    subtitle: 'Get a detailed report',
    icon: 'bi-binoculars',
    accent: 'indigo',
    pillLabel: 'Deep research',
    actionType: 'toggle-mode',
  },
  {
    id: 'sketch',
    title: 'Sketch',
    subtitle: 'Draw and attach an image',
    icon: 'bi-brush',
    accent: 'teal',
    actionType: 'sketch',
  },
  {
    id: 'thinking',
    title: 'Thinking',
    subtitle: 'For detailed answers',
    icon: 'bi-lightbulb',
    accent: 'purple',
    pillLabel: 'Think',
    actionType: 'toggle-mode',
  },
];

export const PLUGIN_ITEMS = [
  {
    id: 'plugin-canva',
    title: 'Canva',
    subtitle: 'Design presentations, posters, and social graphics',
    icon: 'bi-easel2',
    accent: 'cyan',
    pillLabel: 'Canva',
    actionType: 'toggle-mode',
    installed: true,
  },
  {
    id: 'plugin-figma',
    title: 'Figma',
    subtitle: 'Inspect components and turn designs into code',
    icon: 'bi-vector-pen',
    accent: 'purple',
    pillLabel: 'Figma',
    actionType: 'toggle-mode',
    installed: true,
  },
  {
    id: 'plugin-github',
    title: 'GitHub',
    subtitle: 'Search repositories, PRs, and issues',
    icon: 'bi-github',
    accent: 'neutral',
    pillLabel: 'GitHub',
    actionType: 'toggle-mode',
    installed: false,
  },
  {
    id: 'plugin-wolfram',
    title: 'Wolfram',
    subtitle: 'Compute math, science, and curated data',
    icon: 'bi-calculator',
    accent: 'sky',
    pillLabel: 'Wolfram',
    actionType: 'toggle-mode',
    installed: false,
  },
  {
    id: 'plugin-notion',
    title: 'Notion',
    subtitle: 'Search docs, wikis, and project trackers',
    icon: 'bi-journal-richtext',
    accent: 'indigo',
    pillLabel: 'Notion',
    actionType: 'toggle-mode',
    installed: false,
  },
];

export const LIBRARY_FILES = [
  {
    id: 'lib-1',
    name: 'Keshav_Resume_2026.pdf',
    size: '420 KB',
    type: 'document',
    icon: 'bi-file-earmark-pdf',
  },
  {
    id: 'lib-2',
    name: 'Neon_Interface_Palette.png',
    size: '1.2 MB',
    type: 'image',
    icon: 'bi-file-earmark-image',
  },
  {
    id: 'lib-3',
    name: 'React_Dependencies_Notes.md',
    size: '18 KB',
    type: 'document',
    icon: 'bi-file-earmark-text',
  },
  {
    id: 'lib-4',
    name: 'Hyderabad_IT_Jobs_Tracker.csv',
    size: '64 KB',
    type: 'document',
    icon: 'bi-file-earmark-spreadsheet',
  },
];

export const MOCK_BROWSER_TABS = [
  {
    id: 'tab-1',
    title: 'React Documentation – useEffect',
    url: 'react.dev/reference/react/useEffect',
  },
  {
    id: 'tab-2',
    title: 'Bootstrap Icons · Official open source SVG icon library',
    url: 'icons.getbootstrap.com',
  },
  {
    id: 'tab-3',
    title: 'MDN Web Docs – CSS Custom Properties',
    url: 'developer.mozilla.org/en-US/docs/Web/CSS/--*',
  },
];

function createGeneratedArtDataUrl(promptText) {
  const safeText = (promptText || 'Visual Concept')
    .replace(/[<>&"']/g, '')
    .slice(0, 44);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">
    <defs>
      <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#0f172a"/>
        <stop offset="50%" stop-color="#311042"/>
        <stop offset="100%" stop-color="#09203f"/>
      </linearGradient>
      <radialGradient id="glow1" cx="30%" cy="35%" r="45%">
        <stop offset="0%" stop-color="#00ffd5" stop-opacity="0.55"/>
        <stop offset="100%" stop-color="#00ffd5" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="glow2" cx="72%" cy="65%" r="45%">
        <stop offset="0%" stop-color="#a855f7" stop-opacity="0.6"/>
        <stop offset="100%" stop-color="#a855f7" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="640" height="360" fill="url(#bg)"/>
    <rect width="640" height="360" fill="url(#glow1)"/>
    <rect width="640" height="360" fill="url(#glow2)"/>
    <circle cx="320" cy="165" r="76" fill="none" stroke="#00ffd5" stroke-width="2.5" opacity="0.7"/>
    <circle cx="320" cy="165" r="46" fill="none" stroke="#ff2e93" stroke-width="2" opacity="0.8"/>
    <path d="M120 270 Q240 200 320 250 T520 220" fill="none" stroke="#38bdf8" stroke-width="3" opacity="0.85"/>
    <text x="320" y="320" text-anchor="middle" fill="#f5f7ff" font-family="Segoe UI, sans-serif" font-size="16" font-weight="600">${safeText}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function generateDemoReply(userText, options = {}) {
  const {
    tools = [],
    attachments = [],
    project = null,
    user = DEFAULT_USER,
    personalization = DEFAULT_PERSONALIZATION,
  } = options;
  const lower = (userText || '').toLowerCase();

  const result = {
    content: '',
    thoughtSummary: null,
    sources: null,
    generatedImage: null,
  };

  if (tools.some((t) => t.id === 'thinking')) {
    result.thoughtSummary = `Thought for 3 seconds · Analyzed "${
      userText || 'attached files'
    }"${attachments.length ? ` with ${attachments.length} attachment(s)` : ''}${
      personalization?.aboutYou ? ` · Applied personalization` : ''
    }`;
  }

  if (tools.some((t) => t.id === 'web-search')) {
    result.sources = [
      {
        title: `Latest insights on ${userText ? userText.slice(0, 34) : 'your topic'}`,
        domain: 'developer.mozilla.org',
      },
      {
        title: 'Official Documentation & Reference Guide',
        domain: 'react.dev',
      },
    ];
  }

  if (tools.some((t) => t.id === 'create-image')) {
    const imgPrompt = userText || 'Abstract Neon Concept';
    const dataUrl = createGeneratedArtDataUrl(imgPrompt);
    result.generatedImage = {
      url: dataUrl,
      prompt: imgPrompt,
    };
    result.content = `Generated visual artwork for "${imgPrompt}". You can view it below or browse all creations in the Images tab in the sidebar.`;
    return result;
  }

  const contextTags = [];
  if (project) contextTags.push(`Project: ${project.name}`);
  if (tools.length > 0) {
    contextTags.push(`Tools: ${tools.map((t) => t.pillLabel || t.title).join(', ')}`);
  }
  if (attachments.length > 0) {
    contextTags.push(`Attachments: ${attachments.map((a) => a.name).join(', ')}`);
  }
  const header = contextTags.length > 0 ? `${contextTags.join(' · ')}\n\n` : '';

  if (tools.some((t) => t.id === 'deep-research')) {
    result.content = `${header}Deep Research Report: "${userText || 'Topic Overview'}"\n\n1. Executive Summary\nSynthesized core findings across architecture, performance, and user experience.\n\n2. Key Findings\n• Modular state management keeps the composer tools, sidebar history, and profile preferences synchronized.\n• Local persistence retains user profile, custom instructions, and theme across reloads.\n\n3. Recommended Next Steps\nConnect a real streaming LLM endpoint in App.jsx to replace the simulated reply generator.`;
    return result;
  }

  if (lower.includes('react') || lower.includes('useeffect')) {
    result.content = `${header}In React, returning a function from \`useEffect\` registers a cleanup callback. React runs it before re-running the effect and when the component unmounts—ideal for clearing timers, event listeners, or aborting fetch requests.`;
    return result;
  }

  if (lower.includes('css') || lower.includes('theme') || lower.includes('dark')) {
    result.content = `${header}Using CSS custom properties under \`[data-theme="dark"]\` and \`[data-theme="light"]\` keeps theme switching instantaneous without duplicating component styles.`;
    return result;
  }

  if (attachments.length > 0 && !userText.trim()) {
    result.content = `${header}Received ${attachments.length} attachment(s). Ask a question about them or use any tool in the + menu to analyze, search, or visualize!`;
    return result;
  }

  const greetingName = user?.name ? user.name.split(' ')[0] : 'there';
  result.content = `${header}Hi ${greetingName}! Here is a simulated end-to-end response for "${userText}".\n\nAll features in MyGPT—including the + composer tools, Sketch pad, Library, Browser tabs, Projects, Plugins, and your Profile/Personalization/Settings menu—are wired up and persisted locally in your browser.`;
  return result;
}
