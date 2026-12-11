import { getDatabase } from './connection';
import type { ReviewState, Card } from '../../types';

interface ReviewRow {
  id: number;
  card_id: number;
  state: string;
  due: string;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  reps: number;
  lapses: number;
  last_review: string | null;
  created_at: string;
}

function rowToReview(row: ReviewRow): ReviewState {
  return {
    id: row.id,
    cardId: row.card_id,
    state: row.state as ReviewState['state'],
    due: row.due,
    stability: row.stability,
    difficulty: row.difficulty,
    elapsedDays: row.elapsed_days,
    scheduledDays: row.scheduled_days,
    reps: row.reps,
    lapses: row.lapses,
    lastReview: row.last_review,
    createdAt: row.created_at,
  };
}

export async function getReviewByCardId(cardId: number): Promise<ReviewState | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<ReviewRow>(
    'SELECT * FROM reviews WHERE card_id = ? ORDER BY id DESC LIMIT 1',
    cardId,
  );
  return row ? rowToReview(row) : null;
}

export interface DueCard {
  card: Card;
  review: ReviewState;
}

export async function getDueCards(
  deckId: number,
  newLimit: number = 20,
  reviewLimit: number = 100,
): Promise<DueCard[]> {
  const db = await getDatabase();

  type JoinedRow = ReviewRow & {
    front: string;
    back: string;
    type: string;
    tags: string;
    deck_id: number;
    card_created_at: string;
    card_updated_at: string;
  };

  const newCards = await db.getAllAsync<JoinedRow>(
    `SELECT r.*, c.front, c.back, c.type, c.tags, c.deck_id,
      c.created_at as card_created_at, c.updated_at as card_updated_at
    FROM reviews r JOIN cards c ON c.id = r.card_id
    WHERE c.deck_id = ? AND r.state = 'new'
      AND (r.suspended_until IS NULL OR r.suspended_until <= datetime('now'))
    ORDER BY r.id ASC LIMIT ?`,
    deckId,
    newLimit,
  );

  const dueCards = await db.getAllAsync<JoinedRow>(
    `SELECT r.*, c.front, c.back, c.type, c.tags, c.deck_id,
      c.created_at as card_created_at, c.updated_at as card_updated_at
    FROM reviews r JOIN cards c ON c.id = r.card_id
    WHERE c.deck_id = ? AND r.state != 'new' AND r.due <= datetime('now')
      AND (r.suspended_until IS NULL OR r.suspended_until <= datetime('now'))
    ORDER BY
      CASE r.state WHEN 'relearning' THEN 0 WHEN 'learning' THEN 1 ELSE 2 END,
      r.due ASC
    LIMIT ?`,
    deckId,
    reviewLimit,
  );

  const rows = [...dueCards, ...newCards];

  return rows.map((row) => ({
    card: {
      id: row.card_id,
      deckId: row.deck_id,
      front: row.front,
      back: row.back,
      type: row.type as Card['type'],
      tags: row.tags,
      createdAt: row.card_created_at,
      updatedAt: row.card_updated_at,
    },
    review: rowToReview(row),
  }));
}

export async function updateReview(
  cardId: number,
  state: string,
  due: string,
  stability: number,
  difficulty: number,
  elapsedDays: number,
  scheduledDays: number,
  reps: number,
  lapses: number,
  lastReview: string,
): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `UPDATE reviews SET
      state = ?, due = ?, stability = ?, difficulty = ?,
      elapsed_days = ?, scheduled_days = ?, reps = ?, lapses = ?,
      last_review = ?
    WHERE card_id = ?`,
    state,
    due,
    stability,
    difficulty,
    elapsedDays,
    scheduledDays,
    reps,
    lapses,
    lastReview,
    cardId,
  );
}

export interface ForecastDay {
  date: string;
  count: number;
}

export async function getReviewForecast(days: number = 14): Promise<ForecastDay[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ due_date: string; count: number }>(
    `SELECT date(due) as due_date, COUNT(*) as count
     FROM reviews
     WHERE state IN ('review', 'learning', 'relearning')
       AND date(due) > date('now')
       AND date(due) <= date('now', ? || ' days')
     GROUP BY date(due)
     ORDER BY due_date ASC`,
    days,
  );

  const map = new Map(rows.map((r) => [r.due_date, r.count]));
  const result: ForecastDay[] = [];
  for (let i = 1; i <= days; i++) {
    const d = new Date();
    d.setDate(d.getDate() + i);
    const key = d.toISOString().split('T')[0];
    result.push({ date: key, count: map.get(key) ?? 0 });
  }
  return result;
}

export async function buryCard(cardId: number): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `UPDATE reviews SET suspended_until = date('now', '+1 day') WHERE card_id = ?`,
    cardId,
  );
}

export async function suspendCard(cardId: number): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(`UPDATE reviews SET suspended_until = '9999-12-31' WHERE card_id = ?`, cardId);
}

export async function unsuspendCard(cardId: number): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(`UPDATE reviews SET suspended_until = NULL WHERE card_id = ?`, cardId);
}

export async function getSuspendInfo(deckId: number): Promise<Map<number, string | null>> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ card_id: number; suspended_until: string | null }>(
    `SELECT r.card_id, r.suspended_until
     FROM reviews r JOIN cards c ON c.id = r.card_id
     WHERE c.deck_id = ?`,
    deckId,
  );
  return new Map(rows.map((r) => [r.card_id, r.suspended_until]));
}

export async function getDueCountForDeck(
  deckId: number,
): Promise<{ newCount: number; dueCount: number }> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ new_count: number; due_count: number }>(
    `
    SELECT
      COUNT(CASE WHEN r.state = 'new'
        AND (r.suspended_until IS NULL OR r.suspended_until <= date('now')) THEN 1 END) as new_count,
      COUNT(CASE WHEN r.due <= datetime('now') AND r.state != 'new'
        AND (r.suspended_until IS NULL OR r.suspended_until <= date('now')) THEN 1 END) as due_count
    FROM reviews r
    JOIN cards c ON c.id = r.card_id
    WHERE c.deck_id = ?
  `,
    deckId,
  );
  return {
    newCount: row?.new_count ?? 0,
    dueCount: row?.due_count ?? 0,
  };
}
