import { ConflictException, Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, asc, eq } from 'drizzle-orm';
import type { Database } from '../database/database.js';
import { businesses, users } from '../database/schema.js';
import type { Role, User } from './user.js';

type UserRow = typeof users.$inferSelect;

export interface Business {
  id: string;
  name: string;
}

/**
 * Único lugar que toca las tablas de negocios y usuarios. Los hashes de las
 * contraseñas no salen de acá salvo en findCredentials(), que usa el login.
 */
@Injectable()
export class UsersRepository {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  /** Alta de un negocio con su dueño, en una transacción: o se crean los dos o ninguno. */
  async createBusinessWithOwner(input: {
    businessName: string;
    name: string;
    email: string;
    passwordHash: string;
  }): Promise<User> {
    return this.uniqueEmail(() =>
      this.db.transaction(async (tx) => {
        const [business] = await tx
          .insert(businesses)
          .values({ name: input.businessName })
          .returning({ id: businesses.id });
        const [row] = await tx
          .insert(users)
          .values({
            businessId: business.id,
            email: normalizeEmail(input.email),
            name: input.name,
            passwordHash: input.passwordHash,
            role: 'owner',
          })
          .returning();
        return toUser(row);
      }),
    );
  }

  async createMember(input: {
    businessId: string;
    name: string;
    email: string;
    passwordHash: string;
    role: Role;
  }): Promise<User> {
    return this.uniqueEmail(async () => {
      const [row] = await this.db
        .insert(users)
        .values({ ...input, email: normalizeEmail(input.email) })
        .returning();
      return toUser(row);
    });
  }

  async findById(id: string): Promise<User | null> {
    const [row] = await this.db.select().from(users).where(eq(users.id, id));
    return row ? toUser(row) : null;
  }

  /** Solo para el login. */
  async findCredentials(
    email: string,
  ): Promise<{ user: User; passwordHash: string } | null> {
    const [row] = await this.db
      .select()
      .from(users)
      .where(eq(users.email, normalizeEmail(email)));
    return row ? { user: toUser(row), passwordHash: row.passwordHash } : null;
  }

  async updatePasswordHash(id: string, passwordHash: string): Promise<void> {
    await this.db.update(users).set({ passwordHash }).where(eq(users.id, id));
  }

  // Las consultas de un negocio siempre filtran por businessId: es lo que
  // aísla a un tenant de otro.

  async listByBusiness(businessId: string): Promise<User[]> {
    const rows = await this.db
      .select()
      .from(users)
      .where(eq(users.businessId, businessId))
      .orderBy(asc(users.createdAt));
    return rows.map(toUser);
  }

  async findInBusiness(id: string, businessId: string): Promise<User | null> {
    const [row] = await this.db
      .select()
      .from(users)
      .where(and(eq(users.id, id), eq(users.businessId, businessId)));
    return row ? toUser(row) : null;
  }

  async deleteInBusiness(id: string, businessId: string): Promise<boolean> {
    const deleted = await this.db
      .delete(users)
      .where(and(eq(users.id, id), eq(users.businessId, businessId)))
      .returning({ id: users.id });
    return deleted.length > 0;
  }

  async findBusiness(id: string): Promise<Business | null> {
    const [row] = await this.db
      .select({ id: businesses.id, name: businesses.name })
      .from(businesses)
      .where(eq(businesses.id, id));
    return row ?? null;
  }

  /** Traduce la violación del índice único de email a un 409. */
  private async uniqueEmail<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Ese email ya está registrado');
      }
      throw error;
    }
  }
}

export const normalizeEmail = (email: string) =>
  email.trim().normalize('NFC').toLowerCase();

const toUser = ({ id, businessId, email, name, role }: UserRow): User => ({
  id,
  businessId,
  email,
  name,
  role,
});

function isUniqueViolation(error: unknown): boolean {
  // Drizzle envuelve el error del driver: el código de PostgreSQL queda en `cause`.
  for (let e: any = error; e; e = e.cause) {
    if (e.code === '23505') return true;
  }
  return false;
}
