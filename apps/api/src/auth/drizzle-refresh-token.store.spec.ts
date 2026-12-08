import { AuthenticationStorage } from '@nestjs/authentication';
import { authenticationStoreContract } from '@nestjs/authentication/testing';
import { sql } from 'drizzle-orm';
import { createDatabase, type Database } from '../database/database.js';
import { DrizzleRefreshTokenStore } from './drizzle-refresh-token.store.js';

// El paquete trae las reglas que todo store tiene que cumplir como tests
// (incluidas las carreras: dos refresh simultáneos con el mismo token, etc.).
describe('DrizzleRefreshTokenStore', () => {
  let db: Database;

  beforeAll(async () => {
    db = await createDatabase({});
  });

  const freshStore = async () => {
    await db.execute(sql`truncate refresh_tokens`);
    return {
      refreshTokens: new DrizzleRefreshTokenStore(
        db,
        new AuthenticationStorage(),
      ),
    };
  };

  for (const c of authenticationStoreContract(freshStore, {
    contracts: ['refreshTokens'],
    concurrent: true,
  })) {
    it(c.name, () => c.run());
  }
});
