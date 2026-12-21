export type PlanId = 'normal' | 'pro' | 'ultra';
export type ChatMode = 'standard' | 'thinking' | 'web-search' | 'deep-research' | 'create-image' | 'create-video' | 'master-studio';
export type ThemeMode = 'light' | 'dark' | 'system';

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  initials: string;
  avatar_color: string;
  avatar_url?: string;
  plan_id: PlanId;
  auth_provider: 'email' | 'google' | 'microsoft' | 'apple';
  created_at: string;
}

export interface UserRecord extends UserProfile {
  password_hash: string;
}

export interface TokenRecord {
  id?: string;
  token_hash: string;
  user_id: string;
  device_label?: string;
  created_at: string;
  expires_at: string;
}

export interface PersonalizationRecord {
  user_id: string;
  custom_instructions: string;
  memory_enabled: boolean;
  tone: 'balanced' | 'concise' | 'detailed' | 'analytical';
  updated_at: string;
}

export interface SettingsRecord {
  user_id: string;
  theme: ThemeMode;
  language: string;
  voice: string;
  updated_at: string;
}

export interface ProjectRecord {
  id: string;
  user_id: string;
  name: string;
  description: string;
  instructions: string;
  created_at: string;
  updated_at: string;
}

export interface CitationSource {
  title?: string;
  url: string;
}

export interface ConceptGraphicShape {
  kind: 'rect' | 'circle' | 'ellipse' | 'line' | 'polygon';
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  opacity?: number;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  rx?: number;
  cx?: number;
  cy?: number;
  r?: number;
  ry?: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  points?: string;
}

export interface ConceptGraphic {
  title: string;
  caption: string;
  background: string;
  accent: string;
  shapes: ConceptGraphicShape[];
}

export interface GeneratedMediaAsset {
  url: string;
  prompt: string;
  mime_type?: string;
  provider?: string;
  model?: string;
}

export interface MessageAttachment {
  id: string;
  name: string;
  kind: string;
  size?: string;
  icon?: string;
  url?: string;
}

export interface MessageToolBadge {
  id: string;
  title?: string;
  pillLabel?: string;
  icon?: string;
  accent?: string;
}

export interface MessageProjectRef {
  id: string;
  name: string;
  icon?: string;
}

export interface MessageRecord {
  id: string;
  chat_id: string;
  role: 'user' | 'assistant';
  content: string;
  mode: ChatMode;
  provider?: string;
  model?: string;
  sources?: CitationSource[];
  image_url?: string;
  video_url?: string;
  generated_image?: GeneratedMediaAsset;
  generated_video?: GeneratedMediaAsset;
  concept_graphic?: ConceptGraphic;
  attachments?: MessageAttachment[];
  tools?: MessageToolBadge[];
  project?: MessageProjectRef | null;
  created_at: string;
}

export interface ChatRecord {
  id: string;
  user_id: string;
  project_id: string | null;
  title: string;
  pinned: boolean;
  mode: ChatMode;
  messages: MessageRecord[];
  created_at: string;
  updated_at: string;
}

export interface LibraryFileRecord {
  id: string;
  user_id: string;
  name: string;
  category: 'document' | 'image' | 'video' | 'audio' | 'data' | 'code';
  mime_type: string;
  size_bytes: number;
  url?: string;
  storage_name?: string;
  notes?: string;
  editable?: boolean;
  created_at: string;
  updated_at?: string;
}

export interface PluginCatalogItem {
  id: string;
  name: string;
  description: string;
  category: 'Research' | 'Coding' | 'Productivity' | 'Media';
  provider: string;
  version: string;
  capabilities: string[];
}

export interface UserPluginState {
  user_id: string;
  plugin_id: string;
  installed_at: string;
}

export interface PlanItem {
  id: PlanId;
  name: string;
  audience: string;
  price_inr: number;
  price_usd: number;
  annual_discount_pct: number;
  billing_cycle: string;
  message_limit: string;
  model_access: string;
  storage_limit: string;
  features: string[];
}

export interface PaymentOrderRecord {
  id: string;
  user_id: string;
  plan_id: PlanId;
  plan_name?: string;
  billing_cycle?: 'monthly' | 'annual';
  amount_paise: number;
  currency: string;
  status: 'created' | 'paid';
  razorpay_order_id: string;
  razorpay_payment_id?: string;
  method?: string;
  receipt_no: string;
  created_at: string;
  paid_at?: string;
}

export interface FeedbackRecord {
  id: string;
  user_id: string | null;
  name: string;
  email: string;
  category: 'feature' | 'bug' | 'billing' | 'general';
  rating: number;
  subject?: string;
  message: string;
  created_at: string;
}

export interface LlmMediaPart {
  type: 'image' | 'audio' | 'document' | 'video' | 'text';
  mime_type?: string;
  data?: string;
  text?: string;
  name?: string;
}

export interface DatabaseSchema {
  users: UserRecord[];
  tokens: TokenRecord[];
  personalizations: PersonalizationRecord[];
  settings: SettingsRecord[];
  projects: ProjectRecord[];
  chats: ChatRecord[];
  library_files: LibraryFileRecord[];
  user_plugins: UserPluginState[];
  payment_orders: PaymentOrderRecord[];
  feedback: FeedbackRecord[];
}
