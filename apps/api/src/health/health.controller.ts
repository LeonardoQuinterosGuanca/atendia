import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { ConfigService } from '@nestjs/config';
import { InjectDrizzle } from '@nestjs/drizzle';
import { ApiTags } from '@nestjs/swagger';
import { sql } from 'drizzle-orm';
import type { Env } from '../config/env.js';
import type { Database } from '../database/database.js';

@ApiTags('health')
@Public()
@Controller('health')
export class HealthController {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /**
   * Lo usan Docker y Render para saber si la API está viva y llega a la base.
   * `commit` dice qué versión está corriendo: la prueba posterior al deploy
   * espera a ver el commit nuevo antes de probar.
   */
  @Get()
  async check() {
    const commit =
      this.config.get('RENDER_GIT_COMMIT', { infer: true }) ?? null;
    try {
      await this.db.execute(sql`select 1`);
    } catch {
      throw new ServiceUnavailableException({
        status: 'error',
        database: 'down',
        commit,
      });
    }
    return { status: 'ok', database: 'up', commit };
  }
}
