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
