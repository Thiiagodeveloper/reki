import { useState, useCallback } from 'react';
import { StyleSheet, Text, View, ScrollView, RefreshControl } from 'react-native';
import { useFocusEffect } from 'expo-router';

import { studySessionsDao, reviewsDao } from '@/src/lib/database';
import { useThemeColors } from '@/src/hooks/useThemeColors';
import type { DailyStats, DeckStats } from '@/src/lib/database/study-sessions.dao';
import type { ForecastDay } from '@/src/lib/database/reviews.dao';

function buildHeatmap(data: DailyStats[]): Array<{ date: string; count: number }[]> {
  const map = new Map<string, number>();
  data.forEach((d) => map.set(d.date, d.cardsStudied));

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const dayOfWeek = today.getDay();
  const totalDays = 13 * 7;
  const startOffset = totalDays - 1 + dayOfWeek;

  const days: { date: string; count: number }[] = [];
  for (let i = startOffset; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const key = d.toISOString().split('T')[0];
    days.push({ date: key, count: map.get(key) ?? 0 });
  }

  const weeks: Array<{ date: string; count: number }[]> = [];
  for (let i = 0; i < days.length; i += 7) {
    weeks.push(days.slice(i, i + 7));
  }
  return weeks;
}

function heatColor(count: number, isDark: boolean): string {
  if (count === 0) return isDark ? '#2D3436' : '#EAEAEA';
  if (count < 5) return '#A29BFE';
  if (count < 15) return '#6C5CE7';
  return '#4834D4';
}

export default function StatsScreen() {
  const c = useThemeColors();
  const isDark = c.background === '#1A1A2E' || c.background < '#888888';
  const [dailyStats, setDailyStats] = useState<DailyStats[]>([]);
  const [deckStats, setDeckStats] = useState<DeckStats[]>([]);
  const [forecast, setForecast] = useState<ForecastDay[]>([]);
  const [allTime, setAllTime] = useState({
    totalCards: 0,
    totalCorrect: 0,
    totalTime: 0,
    totalSessions: 0,
    avgAccuracy: 0,
  });
  const [streak, setStreak] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const loadData = useCallback(async () => {
    const [daily, allTimeData, currentStreak, perDeck, forecastData] = await Promise.all([
      studySessionsDao.getLast90DaysStats(),
      studySessionsDao.getAllTimeStats(),
      studySessionsDao.getStreak(),
      studySessionsDao.getPerDeckStats(),
      reviewsDao.getReviewForecast(14),
    ]);
    setDailyStats(daily);
    setAllTime(allTimeData);
    setStreak(currentStreak);
    setDeckStats(perDeck);
    setForecast(forecastData);
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData]),
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  }, [loadData]);

  const formatTime = (seconds: number): string => {
    if (seconds < 60) return `${seconds}s`;
    const mins = Math.round(seconds / 60);
    if (mins < 60) return `${mins}m`;
    const hours = Math.floor(mins / 60);
    const remainMins = mins % 60;
    return `${hours}h ${remainMins}m`;
  };

  const weeks = buildHeatmap(dailyStats);
  const DAY_LABELS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: c.background }]}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    >
      <Text style={[styles.sectionTitle, { color: c.text }]}>All Time</Text>
      <View style={styles.statsGrid}>
        {[
          { value: allTime.totalCards, label: 'Cards Reviewed', color: c.primary },
          { value: `${allTime.avgAccuracy}%`, label: 'Avg Accuracy', color: c.success },
          { value: streak, label: 'Day Streak', color: c.danger },
          { value: formatTime(allTime.totalTime), label: 'Total Time', color: c.primary },
        ].map((s, i) => (
          <View key={i} style={[styles.statCard, { backgroundColor: c.surface }]}>
            <Text style={[styles.statValue, { color: s.color }]}>{s.value}</Text>
            <Text style={[styles.statLabel, { color: c.textSecondary }]}>{s.label}</Text>
          </View>
        ))}
      </View>

      <Text style={[styles.sectionTitle, { color: c.text }]}>Activity</Text>
      <View style={[styles.heatmapCard, { backgroundColor: c.surface }]}>
        {dailyStats.length === 0 ? (
          <View style={styles.emptyHeat}>
            <Text style={[styles.emptyText, { color: c.textSecondary }]}>No study data yet</Text>
          </View>
        ) : (
          <View style={styles.heatmapWrap}>
            <View style={styles.dayLabels}>
              {DAY_LABELS.map((d, i) => (
                <Text key={i} style={[styles.dayLabel, { color: c.textSecondary }]}>
                  {d}
                </Text>
              ))}
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.heatmapGrid}>
                {weeks.map((week, wi) => (
                  <View key={wi} style={styles.heatmapWeek}>
                    {week.map((day, di) => (
                      <View
                        key={di}
                        style={[styles.heatCell, { backgroundColor: heatColor(day.count, isDark) }]}
                      />
                    ))}
                  </View>
                ))}
              </View>
            </ScrollView>
          </View>
        )}
        <View style={styles.heatLegend}>
          <Text style={[styles.legendLabel, { color: c.textSecondary }]}>Less</Text>
          {[0, 3, 10, 20].map((v) => (
            <View key={v} style={[styles.heatCell, { backgroundColor: heatColor(v, isDark) }]} />
          ))}
          <Text style={[styles.legendLabel, { color: c.textSecondary }]}>More</Text>
        </View>
      </View>

      <Text style={[styles.sectionTitle, { color: c.text }]}>Upcoming (14 days)</Text>
      <View style={[styles.forecastCard, { backgroundColor: c.surface }]}>
        {forecast.every((d) => d.count === 0) ? (
          <View style={styles.emptyHeat}>
            <Text style={[styles.emptyText, { color: c.textSecondary }]}>No reviews scheduled</Text>
          </View>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={styles.forecastBars}>
              {forecast.map((day) => {
                const maxCount = Math.max(...forecast.map((d) => d.count), 1);
                const heightPct = day.count / maxCount;
                const label = new Date(day.date + 'T00:00:00').toLocaleDateString('en', {
                  weekday: 'narrow',
                  day: 'numeric',
                });
                return (
                  <View key={day.date} style={styles.forecastCol}>
                    <Text
                      style={[
                        styles.forecastCount,
                        { color: day.count > 0 ? c.primary : c.textSecondary },
                      ]}
                    >
                      {day.count > 0 ? day.count : ''}
                    </Text>
                    <View style={[styles.forecastBarBg, { backgroundColor: c.border }]}>
                      <View
                        style={[
                          styles.forecastBarFill,
                          {
                            height: `${Math.max(heightPct * 100, day.count > 0 ? 8 : 0)}%`,
                            backgroundColor: c.primary,
                          },
                        ]}
                      />
                    </View>
                    <Text style={[styles.forecastLabel, { color: c.textSecondary }]}>{label}</Text>
                  </View>
                );
              })}
            </View>
          </ScrollView>
        )}
      </View>

      {deckStats.length > 0 && (
        <>
          <Text style={[styles.sectionTitle, { color: c.text }]}>By Deck</Text>
          {deckStats.map((deck) => (
            <View key={deck.deckId} style={[styles.deckStatCard, { backgroundColor: c.surface }]}>
              <View style={styles.deckStatHeader}>
                <Text style={[styles.deckStatName, { color: c.text }]} numberOfLines={1}>
                  {deck.deckName}
                </Text>
                <Text
                  style={[
                    styles.deckStatAccuracy,
                    {
                      color:
                        deck.avgAccuracy >= 80
                          ? c.success
                          : deck.avgAccuracy >= 50
                            ? c.primary
                            : c.danger,
                    },
                  ]}
                >
                  {deck.avgAccuracy}%
                </Text>
              </View>
              <View style={styles.deckStatRow}>
                <Text style={[styles.deckStatMeta, { color: c.textSecondary }]}>
                  {deck.totalCards} cards · {deck.totalSessions} sessions
                </Text>
              </View>
              <View style={[styles.deckAccBar, { backgroundColor: c.border }]}>
                <View
                  style={[
                    styles.deckAccBarFill,
                    {
                      width: `${deck.avgAccuracy}%`,
                      backgroundColor:
                        deck.avgAccuracy >= 80
                          ? c.success
                          : deck.avgAccuracy >= 50
                            ? c.primary
                            : c.danger,
                    },
                  ]}
                />
              </View>
            </View>
          ))}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 20, paddingBottom: 40 },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 12,
    marginTop: 16,
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 8,
  },
  statCard: {
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    flexGrow: 1,
    flexBasis: '45%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  statValue: { fontSize: 24, fontWeight: '700' },
  statLabel: { fontSize: 12, marginTop: 4 },
  heatmapCard: {
    borderRadius: 12,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  heatmapWrap: { flexDirection: 'row' },
  dayLabels: { justifyContent: 'space-between', paddingVertical: 2, marginRight: 4 },
  dayLabel: { fontSize: 9, height: 14, lineHeight: 14 },
  heatmapGrid: { flexDirection: 'row', gap: 2 },
  heatmapWeek: { gap: 2 },
  heatCell: { width: 12, height: 12, borderRadius: 2 },
  heatLegend: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
    marginTop: 10,
  },
  legendLabel: { fontSize: 10 },
  emptyHeat: { alignItems: 'center', paddingVertical: 24 },
  emptyText: { fontSize: 14 },
  deckStatCard: {
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 1,
  },
  deckStatHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  deckStatName: { fontSize: 15, fontWeight: '600', flex: 1 },
  deckStatAccuracy: { fontSize: 16, fontWeight: '700', marginLeft: 8 },
  deckStatRow: { marginTop: 4 },
  deckStatMeta: { fontSize: 12 },
  deckAccBar: {
    height: 4,
    borderRadius: 2,
    marginTop: 10,
    overflow: 'hidden',
  },
  deckAccBarFill: { height: 4, borderRadius: 2 },
  forecastCard: {
    borderRadius: 12,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  forecastBars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
    height: 120,
    paddingTop: 20,
  },
  forecastCol: {
    alignItems: 'center',
    width: 36,
    height: '100%',
    justifyContent: 'flex-end',
  },
  forecastCount: {
    fontSize: 9,
    fontWeight: '600',
    marginBottom: 2,
    height: 12,
  },
  forecastBarBg: {
    width: 24,
    height: 60,
    borderRadius: 4,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  forecastBarFill: {
    width: '100%',
    borderRadius: 4,
  },
  forecastLabel: {
    fontSize: 9,
    marginTop: 4,
    textAlign: 'center',
  },
});
