import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, count, desc, eq } from 'drizzle-orm';
import type { Database } from '../database/database.js';
import { questions, type QuestionSource } from '../database/schema.js';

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
}
