import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, count, desc, eq, gte, max, sql } from 'drizzle-orm';
import type { Database } from '../database/database.js';
import {
  QUESTION_SOURCES,
  questions,
  type QuestionSource,
} from '../database/schema.js';
import { fillDays, statsWindow } from './stats-window.js';

@Injectable()
export class QuestionsRepository {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  async record(input: {
    businessId: string;
    question: string;
    answer: string;
    found: boolean;
    source: QuestionSource;
  }) {
    await this.db.insert(questions).values(input);
  }

  /** Las últimas preguntas; con found=false, las que quedaron sin respuesta. */
  list(businessId: string, filter: { found?: boolean; limit: number }) {
    return this.db
      .select({
        id: questions.id,
        question: questions.question,
        answer: questions.answer,
        found: questions.found,
        source: questions.source,
        createdAt: questions.createdAt,
      })
      .from(questions)
      .where(
        and(
          eq(questions.businessId, businessId),
          filter.found === undefined
            ? undefined
            : eq(questions.found, filter.found),
        ),
      )
      .orderBy(desc(questions.createdAt))
      .limit(filter.limit);
  }

  async stats(businessId: string) {
    const rows = await this.db
      .select({ found: questions.found, total: count() })
      .from(questions)
      .where(eq(questions.businessId, businessId))
      .groupBy(questions.found);
    const answered = rows.find((r) => r.found)?.total ?? 0;
    const unanswered = rows.find((r) => !r.found)?.total ?? 0;
    return { total: answered + unanswered, answered, unanswered };
  }

  /**
   * Reporte de los últimos días: totales, por canal, por día y las preguntas
   * sin respuesta que más se repiten (lo primero que conviene cargar).
   */
  async report(businessId: string, days: number, tzOffset: number) {
    const { since, dates } = statsWindow(days, tzOffset);
    const inWindow = and(
      eq(questions.businessId, businessId),
      gte(questions.createdAt, since),
    );
    // El desplazamiento va escrito en el SQL (no como parámetro) para que el
    // GROUP BY sea exactamente la misma expresión que el SELECT. Es seguro:
    // es un entero ya validado.
    const offset = sql.raw(String(Math.trunc(tzOffset)));
    const day = sql<string>`to_char((${questions.createdAt} at time zone 'UTC') + make_interval(mins => ${offset}), 'YYYY-MM-DD')`;
    const answeredCount = sql<number>`count(*) filter (where ${questions.found})::int`;
    // Mismas preguntas escritas distinto ("Envíos?" / "envíos") cuentan juntas.
    const normalized = sql<string>`lower(trim(${questions.question}))`;

    const [daily, sources, top] = await Promise.all([
      this.db
        .select({ date: day, total: count(), answered: answeredCount })
        .from(questions)
        .where(inWindow)
        .groupBy(day),
      this.db
        .select({ source: questions.source, total: count() })
        .from(questions)
        .where(inWindow)
        .groupBy(questions.source),
      this.db
        .select({
          question: sql<string>`min(${questions.question})`,
          count: count(),
          lastAskedAt: max(questions.createdAt),
        })
        .from(questions)
        .where(and(inWindow, eq(questions.found, false)))
        .groupBy(normalized)
        .orderBy(desc(count()), desc(max(questions.createdAt)))
        .limit(5),
    ]);

    const filled = fillDays(dates, daily);
    const total = filled.reduce((sum, d) => sum + d.total, 0);
    const answered = filled.reduce((sum, d) => sum + d.answered, 0);
    return {
      days,
      total,
      answered,
      unanswered: total - answered,
      bySource: Object.fromEntries(
        QUESTION_SOURCES.map((source) => [
          source,
          sources.find((row) => row.source === source)?.total ?? 0,
        ]),
      ) as Record<QuestionSource, number>,
      daily: filled,
      topUnanswered: top,
    };
  }
}
