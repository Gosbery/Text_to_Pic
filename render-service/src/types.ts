export type ContentBlockType =
  | "text"
  | "bullet_list"
  | "metric"
  | "card"
  | "table"
  | "timeline"
  | "risk"
  | "budget"
  | "scenario"
  | "quote"
  | "image"
  | "chart"
  | "conclusion"
  | "action";

export interface ContentBlock {
  type: ContentBlockType;
  title?: string | null;
  content?: string | null;
  bullets?: string[];
  value?: string | null;
  description?: string | null;
  headers?: string[];
  rows?: string[][];
  items?: Record<string, unknown>[];
  source?: string | null;
  meta?: Record<string, unknown>;
}

export interface SlideSpec {
  id: string;
  page: number;
  page_role?: string | null;
  layout: string;
  variant?: string | null;
  content_type?: string | null;
  visual_priority?: string | null;
  title: string;
  subtitle?: string | null;
  key_message?: string | null;
  blocks?: ContentBlock[];
  source_refs?: string[];
  speaker_note?: string | null;
}

export interface DeckSpec {
  ppt_title: string;
  ppt_type: string;
  target_audience?: string | null;
  narrative?: string | null;
  slides: SlideSpec[];
  global_avoid?: string[];
  metadata?: Record<string, unknown>;
}
