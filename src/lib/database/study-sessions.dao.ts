import { getDatabase } from './connection';
import type { StudySession } from '../../types';

interface SessionRow {
  id: number;
  deck_id: number;
  cards_studied: number;
  cards_correct: number;
  duration_seconds: number;
  started_at: string;
  finished_at: string | null;
}

function rowToSession(row: SessionRow): StudySession {
  return {
    id: row.id,
    deckId: row.deck_id,
    cardsStudied: row.cards_studied,
    cardsCorrect: row.cards_correct,
    durationSeconds: row.duration_seconds,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
  };
}

export async function createSession(deckId: number): Promise<number> {
  const db = await getDatabase();
  const result = await db.runAsync('INSERT INTO study_sessions (deck_id) VALUES (?)', deckId);
  return result.lastInsertRowId;
}

export async function updateSession(
  id: number,
  cardsStudied: number,
  cardsCorrect: number,
  durationSeconds: number,
): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    "UPDATE study_sessions SET cards_studied = ?, cards_correct = ?, duration_seconds = ?, finished_at = datetime('now') WHERE id = ?",
    cardsStudied,
    cardsCorrect,
    durationSeconds,
    id,
  );
}

export async function getSessionsByDeck(
  deckId: number,
  limit: number = 30,
): Promise<StudySession[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<SessionRow>(
    'SELECT * FROM study_sessions WHERE deck_id = ? ORDER BY started_at DESC LIMIT ?',
    deckId,
    limit,
  );
  return rows.map(rowToSession);
}

export async function getTodayStats(): Promise<{
  cardsStudied: number;
  cardsCorrect: number;
  totalTime: number;
}> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{
    cards_studied: number;
    cards_correct: number;
    total_time: number;
  }>(
    `SELECT
      COALESCE(SUM(cards_studied), 0) as cards_studied,
      COALESCE(SUM(cards_correct), 0) as cards_correct,
      COALESCE(SUM(duration_seconds), 0) as total_time
    FROM study_sessions
    WHERE date(started_at) = date('now')`,
  );
  return {
    cardsStudied: row?.cards_studied ?? 0,
    cardsCorrect: row?.cards_correct ?? 0,
    totalTime: row?.total_time ?? 0,
  };
}

export async function getStreak(): Promise<number> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ study_date: string }>(
    `SELECT DISTINCT date(started_at) as study_date
     FROM study_sessions
     WHERE cards_studied > 0
     ORDER BY study_date DESC
     LIMIT 365`,
  );

  if (rows.length === 0) return 0;

  let streak = 0;
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  for (let i = 0; i < rows.length; i++) {
    const expectedDate = new Date(today);
    expectedDate.setDate(expectedDate.getDate() - i);
    const dateStr = expectedDate.toISOString().split('T')[0];

    if (rows[i].study_date === dateStr) {
      streak++;
    } else if (i === 0 && streak === 0) {
      continue;
    } else {
      break;
    }
  }

  return streak;
}

export interface DailyStats {
  date: string;
  cardsStudied: number;
  cardsCorrect: number;
  totalTime: number;
}

export async function getLast30DaysStats(): Promise<DailyStats[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    study_date: string;
    cards_studied: number;
    cards_correct: number;
    total_time: number;
  }>(
    `SELECT
      date(started_at) as study_date,
      COALESCE(SUM(cards_studied), 0) as cards_studied,
      COALESCE(SUM(cards_correct), 0) as cards_correct,
      COALESCE(SUM(duration_seconds), 0) as total_time
    FROM study_sessions
    WHERE started_at >= datetime('now', '-30 days')
    GROUP BY date(started_at)
    ORDER BY study_date ASC`,
  );

  return rows.map((r) => ({
    date: r.study_date,
    cardsStudied: r.cards_studied,
    cardsCorrect: r.cards_correct,
    totalTime: r.total_time,
  }));
}

export async function getLast90DaysStats(): Promise<DailyStats[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    study_date: string;
    cards_studied: number;
    cards_correct: number;
    total_time: number;
  }>(
    `SELECT
      date(started_at) as study_date,
      COALESCE(SUM(cards_studied), 0) as cards_studied,
      COALESCE(SUM(cards_correct), 0) as cards_correct,
      COALESCE(SUM(duration_seconds), 0) as total_time
    FROM study_sessions
    WHERE started_at >= datetime('now', '-90 days')
    GROUP BY date(started_at)
    ORDER BY study_date ASC`,
  );

  return rows.map((r) => ({
    date: r.study_date,
    cardsStudied: r.cards_studied,
    cardsCorrect: r.cards_correct,
    totalTime: r.total_time,
  }));
}

export interface DeckStats {
  deckId: number;
  deckName: string;
  totalCards: number;
  totalCorrect: number;
  totalSessions: number;
  avgAccuracy: number;
}

export async function getPerDeckStats(): Promise<DeckStats[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    deck_id: number;
    deck_name: string;
    total_cards: number;
    total_correct: number;
    total_sessions: number;
  }>(
    `SELECT
      s.deck_id,
      d.name as deck_name,
      COALESCE(SUM(s.cards_studied), 0) as total_cards,
      COALESCE(SUM(s.cards_correct), 0) as total_correct,
      COUNT(*) as total_sessions
    FROM study_sessions s
    JOIN decks d ON d.id = s.deck_id
    WHERE s.cards_studied > 0
    GROUP BY s.deck_id, d.name
    ORDER BY total_cards DESC`,
  );

  return rows.map((r) => ({
    deckId: r.deck_id,
    deckName: r.deck_name,
    totalCards: r.total_cards,
    totalCorrect: r.total_correct,
    totalSessions: r.total_sessions,
    avgAccuracy: r.total_cards > 0 ? Math.round((r.total_correct / r.total_cards) * 100) : 0,
  }));
}

export async function getAllTimeStats(): Promise<{
  totalCards: number;
  totalCorrect: number;
  totalTime: number;
  totalSessions: number;
  avgAccuracy: number;
}> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{
    total_cards: number;
    total_correct: number;
    total_time: number;
    total_sessions: number;
  }>(
    `SELECT
      COALESCE(SUM(cards_studied), 0) as total_cards,
      COALESCE(SUM(cards_correct), 0) as total_correct,
      COALESCE(SUM(duration_seconds), 0) as total_time,
      COUNT(*) as total_sessions
    FROM study_sessions
    WHERE cards_studied > 0`,
  );

  const totalCards = row?.total_cards ?? 0;
  const totalCorrect = row?.total_correct ?? 0;

  return {
    totalCards,
    totalCorrect,
    totalTime: row?.total_time ?? 0,
    totalSessions: row?.total_sessions ?? 0,
    avgAccuracy: totalCards > 0 ? Math.round((totalCorrect / totalCards) * 100) : 0,
  };
}
