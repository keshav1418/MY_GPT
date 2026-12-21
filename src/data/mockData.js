export const DEFAULT_USER = {
  name: 'Guest User',
  initials: 'GU',
  email: 'guest@mygpt.local',
  plan: 'Normal',
  authProvider: 'Email',
  avatarColor: '#2563EB',
};

export const PRICING_PLANS = [
  {
    id: 'Normal',
    name: 'Normal',
    price: '$0',
    inrPrice: '₹0',
    period: '/ month',
    tagline: 'For personal exploration and everyday chat',
    badge: null,
    features: [
      'Standard & Thinking chat modes',
      'Basic photo, sketch & file uploads',
      '2 active workspace projects',
      'JSON chat export & history search',
    ],
  },
  {
    id: 'Pro',
    name: 'Pro',
    price: '$18',
    inrPrice: '₹1,499',
    period: '/ month',
    tagline: 'For daily builders, creators & analysts',
    badge: 'Popular',
    features: [
      'Everything in Normal',
      'Web Search & Deep Research grounding',
      'Unlimited projects & custom instructions',
      'Full plugin store & priority library',
    ],
  },
  {
    id: 'Ultra',
    name: 'Ultra',
    price: '$59',
    inrPrice: '₹4,999',
    period: '/ month',
    tagline: 'For high-throughput teams & deep workflows',
    badge: 'Best Value',
    features: [
      'Everything in Pro',
      'Extended multi-step research synthesis',
      'Shared team project instructions',
      'Bulk export, audit receipts & priority routing',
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
    sampleName: 'Workspace Member',
    sampleEmail: 'member@outlook.com',
  },
  {
    id: 'Apple',
    label: 'Continue with Apple',
    sampleName: 'Studio User',
    sampleEmail: 'user@icloud.com',
  },
];

export const MASTER_PROMPT_TEXT = `I will upload text, photos, videos, audio, or files. Use all available features to help me:

1. Analyze the content in detail (image, video, audio, text, or file).
2. Explain what you see or detect clearly.
3. Suggest improvements (editing, fixing, enhancing, rewriting, redesigning).
4. Guide me step-by-step on how to edit or change it using common apps (Photoshop, CapCut, Canva, Premiere Pro, Lightroom, Sheets, etc.).
5. Generate new ideas based on the content (creative, professional, technical).
6. Rewrite or expand any text in multiple styles if needed.
7. Summarize long files, audio, or videos when I ask.
8. Translate content if needed.
9. Give me options (short, medium, long versions).

Always respond with:
- A clear analysis
- Improvement suggestions
- Step-by-step editing instructions
- Creative alternatives & Short/Medium/Long versions
- A follow-up question to continue the task`;

export const MASTER_QUICK_ACTIONS = [
  {
    id: 'photo-analyze',
    icon: 'bi-camera',
    label: 'Photo Analyze',
    shortLabel: 'Photo',
    desc: 'Detect objects, text, lighting & Photoshop/Canva steps',
    prompt: 'Analyze the attached photo in detail: detect objects and text, evaluate quality & lighting, suggest improvements, give step-by-step editing instructions for Photoshop, Lightroom & Canva, and offer creative redesign ideas.',
    needsUpload: true,
    accept: 'image/*',
  },
  {
    id: 'video-guide',
    icon: 'bi-film',
    label: 'Video Guide',
    shortLabel: 'Video',
    desc: 'Scene breakdown, pacing, color, audio & CapCut/Premiere steps',
    prompt: 'Analyze the attached video clip: summarize the scenes, evaluate pacing, color grading, and audio quality, suggest story improvements, and give step-by-step editing instructions for CapCut and Premiere Pro.',
    needsUpload: true,
    accept: 'video/*',
  },
  {
    id: 'audio-analyze',
    icon: 'bi-mic-fill',
    label: 'Audio Insights',
    shortLabel: 'Audio',
    desc: 'Summarize speech/sound, clarity tips & cleanup steps',
    prompt: 'Analyze the attached audio clip: summarize key points or sounds, assess clarity and background noise, suggest enhancements, and give step-by-step editing instructions.',
    needsUpload: true,
    accept: 'audio/*',
  },
  {
    id: 'file-summary',
    icon: 'bi-file-earmark-spreadsheet',
    label: 'File & PDF Summary',
    shortLabel: 'File / PDF',
    desc: 'PDF summaries, CSV/spreadsheet extraction & formatting',
    prompt: 'Analyze and summarize the attached document or spreadsheet: extract key data and takeaways, highlight gaps or formatting fixes, give step-by-step editing instructions, and provide short, medium, and long summary options.',
    needsUpload: true,
    accept: '.pdf,.txt,.md,.csv,.json,.ts,.tsx,.js,.jsx,.py,.sql',
  },
  {
    id: 'rewrite-sml',
    icon: 'bi-pen',
    label: 'Rewrite (S / M / L)',
    shortLabel: 'Rewrite S/M/L',
    desc: 'Rewrite & expand text in multiple tones and lengths',
    prompt: 'Rewrite and improve the text below. Give me Short, Medium, and Long versions across Professional, Casual, and Persuasive tones, plus suggestions to make it clearer:\n\n',
    needsUpload: false,
  },
  {
    id: 'translate-adapt',
    icon: 'bi-translate',
    label: 'Translate & Adapt',
    shortLabel: 'Translate',
    desc: 'Translate with tone adaptation and cultural polish',
    prompt: 'Translate the content below into [target language] while keeping natural tone and clarity. Also include a concise version, a formal version, and key terminology notes:\n\n',
    needsUpload: false,
  },
];

export const STARTER_PROMPTS = [
  {
    icon: 'bi-magic',
    title: 'All-Features Studio',
    prompt: 'Analyze my photo, video, audio, file, or text with editing steps and Short/Medium/Long options.',
    toolId: 'master-studio',
  },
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
    id: 'master-studio',
    title: 'All-Features Studio',
    subtitle: 'Analyze photos, videos, audio, files & text with editing guides',
    icon: 'bi-magic',
    accent: 'purple',
    pillLabel: 'All-Features',
    actionType: 'toggle-mode',
  },
  {
    id: 'create-image',
    title: 'Create image',
    subtitle: 'Generate photos & concept visuals',
    icon: 'bi-palette',
    accent: 'sky',
    pillLabel: 'Create image',
    actionType: 'toggle-mode',
  },
  {
    id: 'create-video',
    title: 'Create video',
    subtitle: 'Generate short videos in chat',
    icon: 'bi-camera-reels',
    accent: 'indigo',
    pillLabel: 'Create video',
    actionType: 'toggle-mode',
  },
  {
    id: 'browser-tabs',
    title: 'Add browser tabs',
    subtitle: 'Attach open page context to your prompt',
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
    id: 'web-search',
    title: 'Live Web Search',
    subtitle: 'Grounds responses with fresh citations and linked sources',
    icon: 'bi-globe2',
    accent: 'blue',
    pillLabel: 'Search',
    actionType: 'toggle-mode',
    installed: true,
  },
  {
    id: 'deep-research',
    title: 'Research Synthesizer',
    subtitle: 'Structured briefs with summaries, trade-offs, and references',
    icon: 'bi-binoculars',
    accent: 'indigo',
    pillLabel: 'Deep research',
    actionType: 'toggle-mode',
    installed: false,
  },
  {
    id: 'code-analyst',
    title: 'Code & SQL Analyst',
    subtitle: 'Reviews TypeScript, Python, and SQL queries with clear diffs',
    icon: 'bi-code-slash',
    accent: 'sky',
    pillLabel: 'Code Analyst',
    actionType: 'toggle-mode',
    installed: false,
  },
  {
    id: 'doc-reader',
    title: 'Library Document Index',
    subtitle: 'Connects uploaded notes, CSV, JSON, and briefs to chat context',
    icon: 'bi-file-earmark-text',
    accent: 'teal',
    pillLabel: 'Doc Index',
    actionType: 'toggle-mode',
    installed: false,
  },
  {
    id: 'diagram-studio',
    title: 'Concept & Photo Studio',
    subtitle: 'Generates AI photos and clean geometric diagrams in chat',
    icon: 'bi-palette',
    accent: 'cyan',
    pillLabel: 'Create image',
    actionType: 'toggle-mode',
    installed: false,
  },
  {
    id: 'video-studio',
    title: 'AI Video Studio',
    subtitle: 'Generates short cinematic videos from text prompts in chat',
    icon: 'bi-camera-reels',
    accent: 'indigo',
    pillLabel: 'Create video',
    actionType: 'toggle-mode',
    installed: false,
  },
  {
    id: 'master-studio',
    title: 'All-Features Studio',
    subtitle: 'Analyze photos, videos, audio, PDFs, spreadsheets & text with editing guides',
    icon: 'bi-magic',
    accent: 'purple',
    pillLabel: 'All-Features',
    actionType: 'toggle-mode',
    installed: true,
  },
  {
    id: 'citation-guard',
    title: 'Citation Formatter',
    subtitle: 'Formats outbound briefs with inline source references',
    icon: 'bi-journal-check',
    accent: 'purple',
    pillLabel: 'Citations',
    actionType: 'toggle-mode',
    installed: false,
  },
];

export const LIBRARY_FILES = [];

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
