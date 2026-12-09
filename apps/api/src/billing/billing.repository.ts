import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, count, eq, gte } from 'drizzle-orm';
import type { Database } from '../database/database.js';
import {
  documents,
  questions,
  subscriptions,
  type SubscriptionStatus,
} from '../database/schema.js';

export type Subscription = typeof subscriptions.$inferSelect;

@Injectable()
export class BillingRepository {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  async find(businessId: string): Promise<Subscription | null> {
    const [row] = await this.db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.businessId, businessId));
    return row ?? null;
  }

  async findByExternalId(externalId: string): Promise<Subscription | null> {
    const [row] = await this.db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.externalId, externalId));
    return row ?? null;
  }

  /**
   * Una suscripción nueva reemplaza a la anterior del negocio. paidUntil se
   * conserva: lo que ya pagó no se pierde mientras paga la nueva.
   */
  async replace(values: {
    businessId: string;
    provider: string;
    externalId: string;
    status: SubscriptionStatus;
    checkoutUrl: string | null;
  }) {
    const [row] = await this.db
      .insert(subscriptions)
      .values(values)
      .onConflictDoUpdate({
        target: subscriptions.businessId,
        set: { ...values, updatedAt: new Date() },
      })
      .returning();
    return row;
  }

  async update(
    businessId: string,
    values: { status: SubscriptionStatus; paidUntil?: Date | null },
  ) {
    const [row] = await this.db
      .update(subscriptions)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(subscriptions.businessId, businessId))
      .returning();
    return row;
  }

  /** Respuestas del asistente desde una fecha (lo que cuenta para el plan). */
  async answersSince(businessId: string, since: Date) {
    const [row] = await this.db
      .select({ total: count() })
      .from(questions)
      .where(
        and(
          eq(questions.businessId, businessId),
          gte(questions.createdAt, since),
        ),
      );
    return row?.total ?? 0;
  }

  async documentCount(businessId: string) {
    const [row] = await this.db
      .select({ total: count() })
      .from(documents)
      .where(eq(documents.businessId, businessId));
    return row?.total ?? 0;
  }
}
