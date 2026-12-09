import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { eq } from 'drizzle-orm';
import type { Database } from '../database/database.js';
import { businesses } from '../database/schema.js';

const settings = {
  businessId: businesses.id,
  businessName: businesses.name,
  key: businesses.widgetKey,
  greeting: businesses.widgetGreeting,
  color: businesses.widgetColor,
  contact: businesses.contact,
};

@Injectable()
export class WidgetRepository {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  async findByKey(key: string) {
    const [row] = await this.db
      .select(settings)
      .from(businesses)
      .where(eq(businesses.widgetKey, key));
    return row;
  }

  async get(businessId: string) {
    const [row] = await this.db
      .select(settings)
      .from(businesses)
      .where(eq(businesses.id, businessId));
    return row;
  }

  async update(
    businessId: string,
    input: { greeting?: string; color?: string; contact?: string },
  ) {
    const [row] = await this.db
      .update(businesses)
      .set({
        widgetGreeting: input.greeting,
        widgetColor: input.color,
        // Vacío borra el contacto.
        contact:
          input.contact === undefined ? undefined : input.contact || null,
      })
      .where(eq(businesses.id, businessId))
      .returning(settings);
    return row;
  }

  /** Clave nueva: el <script> con la anterior deja de funcionar. */
  async rotateKey(businessId: string) {
    const [row] = await this.db
      .update(businesses)
      .set({ widgetKey: randomBytes(16).toString('hex') })
      .where(eq(businesses.id, businessId))
      .returning(settings);
    return row;
  }
}
