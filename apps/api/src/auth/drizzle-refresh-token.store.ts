import { Injectable } from '@nestjs/common';
import {
  AuthenticationStorage,
  type RefreshTokenRecord,
  type RefreshTokenStore,
} from '@nestjs/authentication';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, eq, inArray, isNull, lte, type SQL } from 'drizzle-orm';
import type { Database } from '../database/database.js';
import { refreshTokens } from '../database/schema.js';

/**
 * Guarda los refresh tokens en PostgreSQL. Cada refresh token sirve una sola
 * vez: al usarlo se emite otro de la misma "familia". Si vuelve uno ya usado,
 * lo tienen dos personas (la app y alguien que lo robó), y se revoca la
 * familia entera. Por eso lo que decide "esto se usa una sola vez" es una
 * única sentencia condicional, nunca un SELECT seguido de un UPDATE.
 */
@Injectable()
export class DrizzleRefreshTokenStore implements RefreshTokenStore {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    storage: AuthenticationStorage,
  ) {
    storage.registerSource({ refreshTokens: this });
  }

  async getRefreshToken(id: string): Promise<RefreshTokenRecord | undefined> {
    const [row] = await this.db
      .select()
      .from(refreshTokens)
      .where(eq(refreshTokens.id, id));
    if (!row) return undefined;
    const { revoked: _revoked, usedAt, claims, ...token } = row;
    return {
      ...token,
      ...(usedAt ? { usedAt } : {}),
      ...(claims ? { claims } : {}),
    };
  }

  async saveRefreshToken(record: RefreshTokenRecord): Promise<void> {
    await this.db.insert(refreshTokens).values(record);
    // De paso borra las familias vencidas, así la tabla no crece sin límite.
    // Se bloquean en orden de id, igual que al revocar, para no generar deadlocks.
    const expired = this.db
      .select({ id: refreshTokens.id })
      .from(refreshTokens)
      .where(lte(refreshTokens.familyExpiresAt, record.createdAt))
      .orderBy(refreshTokens.id)
      .for('update');
    await this.db
      .delete(refreshTokens)
      .where(inArray(refreshTokens.id, expired));
  }

  async markRefreshTokenUsed(id: string, at: Date): Promise<boolean> {
    // Condicional: de dos usos simultáneos del mismo token, solo uno actualiza la fila.
    const updated = await this.db
      .update(refreshTokens)
      .set({ usedAt: at })
      .where(and(eq(refreshTokens.id, id), isNull(refreshTokens.usedAt)))
      .returning({ id: refreshTokens.id });
    return updated.length === 1;
  }

  async revokeRefreshTokenFamily(familyId: string): Promise<void> {
    await this.revoke(eq(refreshTokens.familyId, familyId));
  }

  async isRefreshTokenFamilyRevoked(familyId: string): Promise<boolean> {
    const revoked = await this.db
      .select({ id: refreshTokens.id })
      .from(refreshTokens)
      .where(
        and(
          eq(refreshTokens.familyId, familyId),
          eq(refreshTokens.revoked, true),
        ),
      )
      .limit(1);
    return revoked.length > 0;
  }

  async revokeUserRefreshTokens(userId: string): Promise<void> {
    await this.revoke(eq(refreshTokens.userId, userId));
  }

  private async revoke(rows: SQL): Promise<void> {
    const locked = this.db
      .select({ id: refreshTokens.id })
      .from(refreshTokens)
      .where(rows)
      .orderBy(refreshTokens.id)
      .for('update');
    await this.db
      .update(refreshTokens)
      .set({ revoked: true })
      .where(inArray(refreshTokens.id, locked));
  }
}
