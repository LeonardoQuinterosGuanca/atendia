import { describe, expect, it } from 'vitest';
import { fillDays, statsWindow } from './stats-window.js';

describe('statsWindow', () => {
  it('cuenta los días en la hora local, no en UTC', () => {
    // 8 de diciembre 01:30 UTC = 7 de diciembre 22:30 en Argentina.
    const now = new Date('2026-12-08T01:30:00Z');
    const { since, dates } = statsWindow(3, -180, now);
    expect(dates).toEqual(['2026-12-05', '2026-12-06', '2026-12-07']);
    // La medianoche del 5 en Argentina son las 03:00 UTC.
    expect(since.toISOString()).toBe('2026-12-05T03:00:00.000Z');
  });

  it('con un solo día devuelve solo hoy', () => {
    const { dates } = statsWindow(1, 0, new Date('2026-12-08T12:00:00Z'));
    expect(dates).toEqual(['2026-12-08']);
  });
});

describe('fillDays', () => {
  it('completa con ceros los días sin preguntas', () => {
    expect(
      fillDays(
        ['2026-12-06', '2026-12-07'],
        [{ date: '2026-12-07', total: 3, answered: 2 }],
      ),
    ).toEqual([
      { date: '2026-12-06', total: 0, answered: 0 },
      { date: '2026-12-07', total: 3, answered: 2 },
    ]);
  });
});
