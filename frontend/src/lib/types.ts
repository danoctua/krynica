// Mirrors backend/app/schemas.py.

export type Status = "yes" | "no" | "legacy" | "nonstandard";
export type Mode = "all" | "official" | "classical";
export type Standard = "official" | "classical";
export type Origin =
  | "belarusian"
  | "polonism"
  | "russianism"
  | "ukrainianism"
  | "dialectism"
  | "typo"
  | "unknown";
export type Confidence = "high" | "medium" | "low";

export interface SourceRef {
  id: string;
  short: string;
  title: string;
  url?: string | null;
}

export interface StandardStatus {
  status: Status;
  sources: SourceRef[];
  form_found: boolean;
}

export interface Bridge {
  to_standard: Standard;
  lemma: string;
  key: string;
}

export interface BeResult {
  lemma: string;
  key: string;
  pos: string | null;
  matched_form: string | null;
  official: StandardStatus;
  classical: StandardStatus;
  bridge: Bridge | null;
  gloss: { ru: string; source: string } | null;
  definition?: { text: string; source: string; senses?: string[]; examples?: string[] } | null;
  note: string | null;
  forms: {
    form: string;
    display?: string | null;
    tag?: string | null;
    standard: "official" | "classical" | "nonstandard";
  }[];
}

export interface RuResult {
  lemma: string;
  key: string;
  official: { lemma: string; key: string; source: string }[];
  classical: { lemma: string; key: string; derived: boolean }[];
}

export interface Suggestion {
  lemma: string;
  key: string;
  official: boolean;
  classical: boolean;
}

export interface CheckResponse {
  query: string;
  key: string;
  dataset: string;
  be: BeResult[];
  ru: RuResult | null;
  suggestions: Suggestion[];
  ai_cached: { likely_origin: Origin; suggestion: string | null } | null;
}

export interface AutocompleteItem {
  key: string;
  lemma: string;
  lang: "be" | "ru";
  official: boolean;
  classical: boolean;
}

export interface AutocompleteResponse {
  query: string;
  items: AutocompleteItem[];
}

export interface Alternative {
  word: string;
  key: string | null;
  verified: boolean;
}

export interface AiResponse {
  key: string;
  cached: boolean;
  model: string;
  likely_origin: Origin;
  summary: string;
  etymology?: string | null;
  examples?: string[];
  confidence: Confidence;
  alternatives_official: Alternative[];
  alternatives_classical: Alternative[];
  credits: Credits | null;
}

export interface AuthUser {
  id: number;
  username?: string | null;
  first_name?: string | null;
  photo_url?: string | null;
}

export interface TelegramLoginPayload {
  id: number;
  auth_date: number;
  hash: string;
  first_name?: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
}

/** AI breakdowns left this week. `enabled` is false when the server has no Gemini key. */
export interface Credits {
  enabled: boolean;
  limit: number;
  remaining: number;
  free_remaining?: number;
  paid_remaining?: number;
  resets_at: string;
  is_admin?: boolean;
  user?: AuthUser | null;
  bot_username?: string | null;
}

export type CreditEventKind = "spend" | "refund" | "purchase" | "stars_refund";
export type CreditBucket = "free" | "paid";

export interface CreditEvent {
  id: number;
  kind: CreditEventKind;
  bucket: CreditBucket;
  delta: number;
  action: string;
  ref: string;
  created_at: string;
}

export interface StarPack {
  id: string;
  credits: number;
  stars: number;
  title: string;
}

export interface InvoiceResponse {
  invoice_url: string;
  payment_id: string;
  pack: StarPack;
}

export interface ProfileResponse {
  credits: Credits;
  packs: StarPack[];
  stars_enabled: boolean;
  stars_per_credit?: number;
  min_credits?: number;
  max_credits?: number;
  active_referral?: string | null;
  events: CreditEvent[];
}

export interface ReferralCode {
  code: string;
  label: string;
  extra_credits: number;
  enabled: boolean;
  used_this_week: number;
  limit: number;
  created_at: string;
}

export interface TelegramGrant {
  telegram_user_id: number;
  label: string;
  extra_credits: number;
  enabled: boolean;
  used_this_week: number;
  limit: number;
  created_at: string;
}

export interface AdminOverview {
  week: string;
  base_limit: number;
  global_used_today: number;
  global_daily_limit: number;
  codes: ReferralCode[];
  telegram_grants: TelegramGrant[];
}

export type TextStatus = "ok" | "wrong_standard" | "russian" | "nonstandard" | "unknown";
export type EditCategory =
  | "russianism"
  | "polonism"
  | "ukrainianism"
  | "orthography"
  | "grammar"
  | "punctuation"
  | "typo"
  | "usage"
  | "collocation"
  | "other";

export type VerificationSource = "dictionary" | "corpus" | "unverified";

export interface SegmentEvidence {
  query: string;
  total_count: number;
  deep_link: string;
  example: string | null;
}

export interface TextToken {
  text: string;
  is_word: boolean;
  key: string | null;
  status: TextStatus;
  note: string | null;
  suggestions: string[];
}

export interface TextScanResponse {
  text: string;
  standard: Standard;
  tokens: TextToken[];
  summary: { total_words: number; ok: number; flagged: number };
}

export interface DiffSegment {
  kind: "equal" | "change";
  original: string;
  replacement: string;
  category: EditCategory | null;
  reason: string | null;
  verified: boolean | null;
  verified_by?: VerificationSource | null;
  evidence?: SegmentEvidence | null;
}

export interface TextAiResponse {
  original: string;
  corrected: string;
  standard: Standard;
  mode?: TextAiMode;
  segments: DiffSegment[];
  edits_count: number;
  credits: Credits | null;
  corpus_queries?: CorpusQueryRef[];
}

export type TextAiMode = "simple" | "deep";

export interface CorpusQueryRef {
  word: string;
  total_count: number;
  deep_link: string;
}

export interface CorpusToken {
  text: string;
  matched: boolean;
}

export interface CorpusSubcorpus {
  id: string;
  label: string;
}

export interface CorpusExample {
  tokens: CorpusToken[];
  text: string;
  subcorpus: string;
  subcorpus_label: string;
  author?: string | null;
  title?: string | null;
  year?: string | null;
  style_genres: string[];
  source_link?: string | null;
}

export interface CorpusResponse {
  query: string;
  key: string;
  total_count: number;
  subcorpuses: CorpusSubcorpus[];
  examples: CorpusExample[];
  deep_link: string;
  cached: boolean;
}

export interface WordOfDay {
  day: string;
  result: BeResult;
}

export interface PopularWord {
  lemma: string;
  key: string;
  lang: "be" | "ru";
  official: boolean;
  classical: boolean;
}

export interface Popular {
  days: number;
  words: PopularWord[];
}
