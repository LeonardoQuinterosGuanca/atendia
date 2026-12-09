import {
  boolean,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
  vector,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

/** Dimensiones de los embeddings (gemini-embedding-001 recortado a 768). */
export const EMBEDDING_DIMENSIONS = 768;

// bytea: node-postgres devuelve Buffer y PGlite Uint8Array; se unifica en Buffer.
const bytea = customType<{ data: Buffer; driverData: Uint8Array }>({
  dataType: () => 'bytea',
  fromDriver: (value) => Buffer.from(value),
});

const at = (name: string) =>
  timestamp(name, { withTimezone: true, mode: 'date' });

// Cada negocio es un "tenant": sus usuarios y (más adelante) sus documentos y
// conversaciones cuelgan de él, y ninguna consulta cruza de un negocio a otro.
export const businesses = pgTable('businesses', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  // Clave pública del widget: va en el <script> de la web del negocio, así
  // que no es secreta. Solo permite preguntar; se puede regenerar.
  widgetKey: text('widget_key')
    .notNull()
    .unique()
    .default(sql`replace(gen_random_uuid()::text, '-', '')`),
  widgetGreeting: text('widget_greeting')
    .notNull()
    .default('¡Hola! ¿En qué te puedo ayudar?'),
  widgetColor: text('widget_color').notNull().default('#8b5cf6'),
  // Por dónde consultar lo que el asistente no sabe (un WhatsApp, un email).
  contact: text('contact'),
  createdAt: at('created_at').notNull().defaultNow(),
});

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    businessId: uuid('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    email: text('email').notNull().unique(),
    name: text('name').notNull(),
    passwordHash: text('password_hash').notNull(),
    role: text('role', { enum: ['owner', 'member'] }).notNull(),
    createdAt: at('created_at').notNull().defaultNow(),
  },
  (table) => [index('users_business_id_idx').on(table.businessId)],
);

// Refresh tokens de @nestjs/authentication. Se guarda el SHA-256 del token,
// nunca el token: una base filtrada no sirve para iniciar sesión.
export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: text('id').primaryKey(),
    familyId: text('family_id').notNull(),
    userId: text('user_id').notNull(),
    createdAt: at('created_at').notNull(),
    expiresAt: at('expires_at').notNull(),
    familyExpiresAt: at('family_expires_at').notNull(),
    usedAt: at('used_at'),
    // Una familia está revocada si cualquiera de sus tokens lo está.
    revoked: boolean('revoked').notNull().default(false),
    claims: jsonb('claims').$type<Record<string, unknown>>(),
  },
  (table) => [
    index('refresh_tokens_family_id_idx').on(table.familyId),
    index('refresh_tokens_user_id_idx').on(table.userId),
    index('refresh_tokens_family_expires_at_idx').on(table.familyExpiresAt),
  ],
);

export const DOCUMENT_STATUSES = [
  'pending',
  'processing',
  'ready',
  'failed',
] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

// Lo que sube el negocio (precios, horarios, preguntas frecuentes). El archivo
// se guarda en la base para que el worker lo procese aunque corra en otra
// máquina; con archivos grandes iría a un storage tipo S3.
export const documents = pgTable(
  'documents',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    businessId: uuid('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    file: bytea('file').notNull(),
    status: text('status', { enum: DOCUMENT_STATUSES })
      .notNull()
      .default('pending'),
    error: text('error'),
    chunkCount: integer('chunk_count').notNull().default(0),
    createdAt: at('created_at').notNull().defaultNow(),
    processedAt: at('processed_at'),
  },
  (table) => [index('documents_business_id_idx').on(table.businessId)],
);

// Cada documento partido en fragmentos con su embedding: el vector que
// representa su significado. Las preguntas se responden buscando los
// fragmentos más cercanos. businessId se repite acá para filtrar por negocio
// sin hacer un join en la búsqueda.
export const chunks = pgTable(
  'chunks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    documentId: uuid('document_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    businessId: uuid('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    page: integer('page'),
    content: text('content').notNull(),
    embedding: vector('embedding', {
      dimensions: EMBEDDING_DIMENSIONS,
    }).notNull(),
  },
  (table) => [
    index('chunks_document_id_idx').on(table.documentId),
    index('chunks_business_id_idx').on(table.businessId),
    // Índice HNSW: búsqueda aproximada por distancia coseno, rápida aunque
    // haya cientos de miles de fragmentos.
    index('chunks_embedding_idx').using(
      'hnsw',
      table.embedding.op('vector_cosine_ops'),
    ),
  ],
);

export const QUESTION_SOURCES = ['widget', 'panel', 'api'] as const;
export type QuestionSource = (typeof QUESTION_SOURCES)[number];

// Cada pregunta que recibe el asistente. Las que quedaron sin respuesta le
// dicen al negocio qué información le falta cargar.
export const questions = pgTable(
  'questions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    businessId: uuid('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    question: text('question').notNull(),
    answer: text('answer').notNull(),
    found: boolean('found').notNull(),
    source: text('source', { enum: QUESTION_SOURCES }).notNull(),
    createdAt: at('created_at').notNull().defaultNow(),
  },
  (table) => [
    index('questions_business_created_idx').on(
      table.businessId,
      table.createdAt,
    ),
  ],
);

export const FAILURE_REASONS = ['quota', 'error'] as const;
export type FailureReason = (typeof FAILURE_REASONS)[number];

// Preguntas que el asistente no pudo contestar por una falla (cuota de la IA
// agotada, un error), no por falta de información. Van aparte para no
// mezclarse con las "sin respuesta", y para que una caída se vea en el panel.
export const answerFailures = pgTable(
  'answer_failures',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    businessId: uuid('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    question: text('question').notNull(),
    source: text('source', { enum: QUESTION_SOURCES }).notNull(),
    reason: text('reason', { enum: FAILURE_REASONS }).notNull(),
    createdAt: at('created_at').notNull().defaultNow(),
  },
  (table) => [
    index('answer_failures_business_created_idx').on(
      table.businessId,
      table.createdAt,
    ),
  ],
);

/**
 * Quién atiende una conversación del widget:
 * - bot: el asistente responde solo.
 * - waiting: el visitante pidió hablar con una persona y nadie la tomó todavía.
 * - human: una persona del equipo la tomó; el asistente no responde.
 * - closed: terminó. Si el visitante vuelve a escribir, la atiende el asistente.
 */
export const CONVERSATION_STATUSES = [
  'bot',
  'waiting',
  'human',
  'closed',
] as const;
export type ConversationStatus = (typeof CONVERSATION_STATUSES)[number];

export const conversations = pgTable(
  'conversations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    businessId: uuid('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    // El visitante no tiene cuenta: guarda un token al azar en su navegador y
    // con él retoma su conversación. Acá va el SHA-256, nunca el token.
    visitorTokenHash: text('visitor_token_hash').notNull(),
    status: text('status', { enum: CONVERSATION_STATUSES })
      .notNull()
      .default('bot'),
    assignedUserId: uuid('assigned_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: at('created_at').notNull().defaultNow(),
    updatedAt: at('updated_at').notNull().defaultNow(),
  },
  (table) => [
    index('conversations_business_updated_idx').on(
      table.businessId,
      table.updatedAt,
    ),
  ],
);

export const MESSAGE_ROLES = ['visitor', 'bot', 'agent', 'system'] as const;
export type MessageRole = (typeof MESSAGE_ROLES)[number];

export interface MessageSource {
  documentName: string;
  page: number | null;
}

export const conversationMessages = pgTable(
  'conversation_messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    role: text('role', { enum: MESSAGE_ROLES }).notNull(),
    text: text('text').notNull(),
    // La persona del equipo que escribió (role = agent).
    authorId: uuid('author_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    sources: jsonb('sources').$type<MessageSource[]>(),
    createdAt: at('created_at').notNull().defaultNow(),
  },
  (table) => [
    index('conversation_messages_conversation_created_idx').on(
      table.conversationId,
      table.createdAt,
    ),
  ],
);

export const SUBSCRIPTION_STATUSES = [
  'pending', // creada, esperando que el dueño pague en Mercado Pago
  'authorized', // activa: se cobra todos los meses
  'paused',
  'cancelled',
] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

// La suscripción al plan Pro de cada negocio (una por negocio: se reusa la
// fila si se vuelve a suscribir). El estado real lo tiene Mercado Pago; esta
// es la copia que se actualiza con cada webhook o sincronización.
export const subscriptions = pgTable('subscriptions', {
  businessId: uuid('business_id')
    .primaryKey()
    .references(() => businesses.id, { onDelete: 'cascade' }),
  provider: text('provider').notNull(),
  externalId: text('external_id').notNull().unique(),
  status: text('status', { enum: SUBSCRIPTION_STATUSES }).notNull(),
  checkoutUrl: text('checkout_url'),
  // Hasta cuándo está pago: si se cancela, sigue siendo Pro hasta esa fecha.
  paidUntil: at('paid_until'),
  createdAt: at('created_at').notNull().defaultNow(),
  updatedAt: at('updated_at').notNull().defaultNow(),
});
