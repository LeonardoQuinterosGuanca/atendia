import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, asc, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import type { Database } from '../database/database.js';
import {
  conversationMessages,
  conversations,
  users,
  type ConversationStatus,
  type MessageRole,
  type MessageSource,
} from '../database/schema.js';

export const hashToken = (token: string) =>
  createHash('sha256').update(token).digest('hex');

export interface ConversationMessage {
  id: string;
  role: MessageRole;
  text: string;
  authorName: string | null;
  sources: MessageSource[] | null;
  createdAt: Date;
}

export interface ConversationSummary {
  id: string;
  status: ConversationStatus;
  assignedTo: { id: string; name: string } | null;
  createdAt: Date;
  updatedAt: Date;
  lastMessage: { role: MessageRole; text: string } | null;
}

const summaryColumns = {
  id: conversations.id,
  status: conversations.status,
  assignedUserId: conversations.assignedUserId,
  assignedName: users.name,
  createdAt: conversations.createdAt,
  updatedAt: conversations.updatedAt,
};

/**
 * Acceso a conversaciones y mensajes. Todo filtra por negocio: una
 * conversación de otro negocio es, para estas consultas, una que no existe.
 */
@Injectable()
export class ConversationsRepository {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  /** Una conversación nueva y el token con el que el visitante la retoma. */
  async create(businessId: string) {
    const token = randomBytes(24).toString('base64url');
    const [row] = await this.db
      .insert(conversations)
      .values({ businessId, visitorTokenHash: hashToken(token) })
      .returning({ id: conversations.id });
    return { id: row.id, token };
  }

  /** La conversación si el token del visitante coincide. */
  async findForVisitor(businessId: string, id: string, token: string) {
    const [row] = await this.db
      .select({ id: conversations.id })
      .from(conversations)
      .where(
        and(
          eq(conversations.id, id),
          eq(conversations.businessId, businessId),
          eq(conversations.visitorTokenHash, hashToken(token)),
        ),
      );
    return row ? this.summary(businessId, row.id) : undefined;
  }

  async summary(
    businessId: string,
    id: string,
  ): Promise<ConversationSummary | undefined> {
    const [row] = await this.listSummaries(businessId, [id]);
    return row;
  }

  /**
   * Las conversaciones abiertas: primero las que esperan a una persona y
   * después por actividad reciente.
   */
  async listActive(businessId: string, limit = 50) {
    const rows = await this.db
      .select({ id: conversations.id })
      .from(conversations)
      .where(
        and(
          eq(conversations.businessId, businessId),
          ne(conversations.status, 'closed'),
        ),
      )
      .orderBy(
        sql`${conversations.status} = 'waiting' desc`,
        desc(conversations.updatedAt),
      )
      .limit(limit);
    const summaries = await this.listSummaries(
      businessId,
      rows.map((r) => r.id),
    );
    // listSummaries no respeta el orden: se reordena como vino.
    const byId = new Map(summaries.map((s) => [s.id, s]));
    return rows.map((r) => byId.get(r.id)!).filter(Boolean);
  }

  private async listSummaries(
    businessId: string,
    ids: string[],
  ): Promise<ConversationSummary[]> {
    if (ids.length === 0) return [];
    const rows = await this.db
      .select(summaryColumns)
      .from(conversations)
      .leftJoin(users, eq(users.id, conversations.assignedUserId))
      .where(
        and(
          eq(conversations.businessId, businessId),
          inArray(conversations.id, ids),
        ),
      );
    const last = await this.db
      .selectDistinctOn([conversationMessages.conversationId], {
        conversationId: conversationMessages.conversationId,
        role: conversationMessages.role,
        text: conversationMessages.text,
      })
      .from(conversationMessages)
      .where(inArray(conversationMessages.conversationId, ids))
      .orderBy(
        conversationMessages.conversationId,
        desc(conversationMessages.createdAt),
      );
    const lastById = new Map(last.map((m) => [m.conversationId, m]));
    return rows.map((row) => {
      const message = lastById.get(row.id);
      return {
        id: row.id,
        status: row.status,
        assignedTo:
          row.assignedUserId && row.assignedName
            ? { id: row.assignedUserId, name: row.assignedName }
            : null,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        lastMessage: message
          ? { role: message.role, text: message.text }
          : null,
      };
    });
  }

  async messages(conversationId: string): Promise<ConversationMessage[]> {
    return this.db
      .select({
        id: conversationMessages.id,
        role: conversationMessages.role,
        text: conversationMessages.text,
        authorName: users.name,
        sources: conversationMessages.sources,
        createdAt: conversationMessages.createdAt,
      })
      .from(conversationMessages)
      .leftJoin(users, eq(users.id, conversationMessages.authorId))
      .where(eq(conversationMessages.conversationId, conversationId))
      .orderBy(
        asc(conversationMessages.createdAt),
        asc(conversationMessages.id),
      );
  }

  /** Agrega un mensaje y marca la conversación como recién activa. */
  async addMessage(input: {
    conversationId: string;
    role: MessageRole;
    text: string;
    author?: { id: string; name: string };
    sources?: MessageSource[];
  }): Promise<ConversationMessage> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(conversationMessages)
        .values({
          conversationId: input.conversationId,
          role: input.role,
          text: input.text,
          authorId: input.author?.id,
          sources: input.sources,
        })
        .returning();
      await tx
        .update(conversations)
        .set({ updatedAt: row.createdAt })
        .where(eq(conversations.id, input.conversationId));
      return {
        id: row.id,
        role: row.role,
        text: row.text,
        authorName: input.author?.name ?? null,
        sources: row.sources,
        createdAt: row.createdAt,
      };
    });
  }

  /**
   * Cambia el estado solo si el actual es uno de `from`: así dos personas que
   * aprietan "Tomar" a la vez no se pisan (la segunda recibe false).
   */
  async transition(
    businessId: string,
    id: string,
    from: readonly ConversationStatus[],
    to: { status: ConversationStatus; assignedUserId: string | null },
  ) {
    const rows = await this.db
      .update(conversations)
      .set({ ...to, updatedAt: new Date() })
      .where(
        and(
          eq(conversations.id, id),
          eq(conversations.businessId, businessId),
          inArray(conversations.status, [...from]),
        ),
      )
      .returning({ id: conversations.id });
    return rows.length > 0;
  }
}
