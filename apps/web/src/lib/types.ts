// Lo que devuelve la API de Atendía (apps/api).

export type Role = "owner" | "member";

export interface User {
  id: string;
  businessId: string;
  email: string;
  name: string;
  role: Role;
}

export interface Business {
  id: string;
  name: string;
}

export interface Tokens {
  accessToken: string;
  refreshToken: string;
}

export type DocumentStatus = "pending" | "processing" | "ready" | "failed";

export interface DocumentItem {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  status: DocumentStatus;
  error: string | null;
  chunkCount: number;
  createdAt: string;
  processedAt: string | null;
}

export interface Source {
  documentId: string;
  documentName: string;
  page: number | null;
  excerpt: string;
  score: number;
}

export interface Answer {
  found: boolean;
  answer: string;
  sources: Source[];
}

export interface Question {
  id: string;
  question: string;
  answer: string;
  found: boolean;
  source: QuestionSource;
  createdAt: string;
}

export interface QuestionStats {
  total: number;
  answered: number;
  unanswered: number;
}

export interface WidgetSettings {
  businessId: string;
  businessName: string;
  key: string;
  greeting: string;
  color: string;
  contact: string | null;
}

export type QuestionSource = "widget" | "panel" | "api";

export interface StatsReport {
  days: number;
  total: number;
  answered: number;
  unanswered: number;
  bySource: Record<QuestionSource, number>;
  daily: { date: string; total: number; answered: number }[];
  topUnanswered: { question: string; count: number; lastAskedAt: string }[];
  /** Preguntas que no se contestaron por una falla del servicio. */
  failures: {
    total: number;
    quota: number;
    error: number;
    recent: {
      question: string;
      reason: FailureReason;
      source: QuestionSource;
      createdAt: string;
    }[];
  };
}

export type FailureReason = "quota" | "error";

export type ConversationStatus = "bot" | "waiting" | "human" | "closed";
export type MessageRole = "visitor" | "bot" | "agent" | "system";

export interface ConversationSummary {
  id: string;
  status: ConversationStatus;
  assignedTo: { id: string; name: string } | null;
  createdAt: string;
  updatedAt: string;
  lastMessage: { role: MessageRole; text: string } | null;
}

export interface ConversationMessage {
  id: string;
  role: MessageRole;
  text: string;
  authorName: string | null;
  sources: { documentName: string; page: number | null }[] | null;
  createdAt: string;
}

export interface ConversationDetail extends ConversationSummary {
  messages: ConversationMessage[];
}

/** Lo que llega por el WebSocket del panel. */
export type RealtimeEvent =
  | { type: "ready" }
  | { type: "conversation"; conversation: ConversationSummary }
  | {
      type: "message";
      conversationId: string;
      message: ConversationMessage;
    };

export type Plan = "free" | "pro";
export type SubscriptionStatus =
  "pending" | "authorized" | "paused" | "cancelled";

export interface PlanLimits {
  answersPerMonth: number;
  documents: number;
}

export interface BillingOverview {
  plan: Plan;
  limits: PlanLimits;
  usage: { answers: number; documents: number };
  pro: { priceArs: number; limits: PlanLimits; available: boolean };
  subscription: { status: SubscriptionStatus; paidUntil: string | null } | null;
}
