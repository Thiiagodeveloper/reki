# CONTEXT.md - Estado del proyecto Reki

> Archivo para que una nueva sesion de Claude entienda rapidamente el proyecto.
> Ultima actualizacion: 2026-12-10

---

## Que es Reki

App de flashcards open-source para iPhone, alternativa gratuita a Anki. Santiago la usa para:

- Estudiar certificaciones AWS y Microsoft Azure
- Aprender ingles (mazos de Refold, 282MB)

Repo en GitHub. Instalada en el iPhone de Santiago via **Xcode Free Provisioning** (sideload sin pagar $99/anio).

---

## Stack tecnico

| Capa               | Tecnologia                                                            |
| ------------------ | --------------------------------------------------------------------- |
| Framework          | Expo SDK 58, React Native 0.88, TypeScript                            |
| Routing            | expo-router (file-based, app/)                                        |
| DB local           | expo-sqlite (offline-first)                                           |
| State              | Zustand 5                                                             |
| Algoritmo SRS      | ts-fsrs v5 (FSRS v4)                                                  |
| Animaciones        | React Native Reanimated 4                                             |
| Import/Export Anki | JSZip (.apkg = ZIP con SQLite)                                        |
| TTS                | expo-speech (voz del sistema iOS, gratis)                             |
| IA                 | Gemini API - modelo `gemini-2.5-flash-preview-05-14` (gratis, 15 RPM) |
| Notificaciones     | expo-notifications (locales)                                          |
| Gamificacion       | Sistema XP + 10 logros (implementado en src/lib/gamification.ts)      |
| DB name            | `reki_v2.db` (el v2 es porque la v1 quedo corrupta en desarrollo)     |

---

## Estructura de archivos

```
app/
  (tabs)/
    _layout.tsx       - Tab bar: Home, Decks, Stats
    index.tsx         - Dashboard: stats hoy, XP bar, decks pendientes
    decks.tsx         - Lista de mazos con boton crear
    stats.tsx         - Stats all-time + heatmap 13 semanas + por-deck
  deck/[id].tsx       - Detalle de mazo: lista cards, editar, eliminar, export
  study/[deckId].tsx  - Pantalla de estudio (FlipCard o ClozeCard segun tipo)
  achievements/index.tsx - Pantalla de logros con profile card
  generate/index.tsx  - Generar flashcards con IA (Gemini)
  import/index.tsx    - Importar .apkg de Anki
  search/index.tsx    - Buscar cards por texto
  settings/index.tsx  - Configuracion: limites diarios, notificaciones, API key

src/
  components/study/
    FlipCard.tsx      - Card basica con animacion 3D flip (Reanimated)
    ClozeCard.tsx     - Card fill-in-the-blank para type='cloze'
    CardBack.tsx      - Parsea el reverso: definicion, ejemplo, imagen, formas irregulares
    AnswerButtons.tsx - 4 botones: Again/Hard/Good/Easy con preview de intervalo
    AiExplain.tsx     - Boton "Ask AI" en el reverso

  lib/
    database/
      connection.ts   - Singleton con Promise para evitar race conditions
      migrations.ts   - Migracion v1: tablas decks, cards, reviews, study_sessions, media
      decks.dao.ts
      cards.dao.ts
      reviews.dao.ts  - getDueCards(), updateReview(), getDueCountForDeck()
      study-sessions.dao.ts - getTodayStats(), getStreak(), getLast90DaysStats(), getPerDeckStats()
      index.ts        - Exporta todos los DAOs
    apkg/
      parser.ts       - Importa .apkg (copia al cache sin cargar en RAM, smart field detection)
      exporter.ts     - Exporta mazo como .apkg compatible con Anki
    fsrs/
      engine.ts       - gradeCard(), previewGrades() - calcula intervalos desde fecha due
    ai/
      gemini.ts       - generateFlashcards(), explainCard() con Gemini API
    gamification.ts   - addXp(), getXpData(), 10 logros
    notifications.ts  - scheduleDaily(), cancelAll()
    settings.ts       - UserSettings: dailyNewCardLimit=20, dailyReviewLimit=100

  stores/
    study.store.ts    - Zustand: startSession, flipCard, answerCard, endSession
    decks.store.ts

  types/index.ts      - Card, Deck, ReviewState, StudySession, etc.
  hooks/
    useSpeech.ts      - Hook para expo-speech
    useThemeColors.ts - Colores del tema
  constants/theme.ts
```

---

## Esquema de base de datos (v1)

```sql
decks (id, name, description, created_at, updated_at)
cards (id, deck_id, front, back, type CHECK('basic','cloze','typing'), tags, created_at, updated_at)
reviews (id, card_id, state CHECK('new','learning','review','relearning'), due, stability, difficulty, elapsed_days, scheduled_days, reps, lapses, last_review, created_at)
study_sessions (id, deck_id, cards_studied, cards_correct, duration_seconds, started_at, finished_at)
media (id, card_id, filename, data BLOB, mime_type)
schema_version (version)
```

Schema: sin prefijo (no "dbo"). PRAGMA foreign_keys=ON, WAL mode.

---

## Flujo de estudio

1. `startSession(deckId)` - carga due cards (relearning > learning > new, respetando limites diarios)
2. Se renderiza `FlipCard` (basic) o `ClozeCard` (cloze) segun `card.type`
3. `flipCard()` - voltea la carta y calcula `previewGrades` (intervalos futuros)
4. `answerCard(grade)` - llama `gradeCard()` que actualiza la review en SQLite via ts-fsrs
5. Al terminar: `endSession()` guarda stats, se suma XP (10 XP/carta + 5 bonus si correct)

---

## Bugs conocidos y resueltos

| Bug                                                                        | Fix                                                                                                                                |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Rules of Hooks: useEffect despues de returns condicionales                 | Mover todos los hooks antes de cualquier return                                                                                    |
| "cannot start a transaction within a transaction"                          | Usar runAsync individual, no execAsync multi-statement dentro de withTransactionAsync                                              |
| DB corrupta (schema_version sin tablas)                                    | Check COUNT(*) de tabla 'decks' antes de leer version; renombrar DB a reki_v2.db                                                   |
| Race condition en getDatabase()                                            | Promise singleton dbPromise                                                                                                        |
| Crash importando Refold 282MB                                              | Copiar archivo al cache sin cargarlo en RAM, extraer solo SQLite del ZIP                                                           |
| previewGrades devuelve 0                                                   | Usar diff con fecha due, no scheduled_days                                                                                         |
| expo-av incompatible SDK 58                                                | Usar solo expo-speech                                                                                                              |
| Speaker button volteaba la card                                            | pointerEvents en Animated.View                                                                                                     |
| Good/Easy buttons no aparecen al voltear carta (race condition Reanimated) | AnswerButtons en position:absolute (left:0,right:0); delay visible 420ms con setTimeout para esperar fin de animacion flip (400ms) |
| Gemini modelo deprecado                                                    | gemini-2.0-flash -> gemini-2.5-flash-preview-05-14                                                                                 |
| Reanimated: rotation.value leido durante render                            | Mover a useEffect con withTiming                                                                                                   |
| Certificado iOS expira cada 7 dias                                         | Normal con free provisioning - re-correr npx expo run:ios --device                                                                 |

---

## Como correr en desarrollo

```bash
# Dev server
npx expo start --dev-client

# Instalar en iPhone (primera vez o si caduca el certificado)
npx expo run:ios --device

# TypeCheck
npx tsc --noEmit

# Lint
npx expo lint
```

**IMPORTANTE**: Despues de `npx expo run:ios`, ir en iPhone a:
Settings > VPN & Device Management > [Developer App] > Trust

---

## Configuracion IA (Gemini)

- Conseguir API key gratis en: https://aistudio.google.com/apikey
- Configurar en app: Settings > API Key (Gemini)
- Modelo actual: `gemini-2.5-flash-preview-05-14`
- Rate limit gratis: 15 RPM, 1M tokens/dia
- Guardado en: AsyncStorage key `gemini_api_key`

---

## Sistema de XP y logros

- 10 XP por carta estudiada
- 5 XP bonus si la respuesta es correcta (grade >= 3)
- Nivel = floor(totalXP / 100) + 1
- 10 logros definidos en gamification.ts (first_card, streak_3, streak_7, cards_50, etc.)
- Se muestra en Dashboard como barra tocable -> navega a /achievements

---

## Pendiente (proximas features)

- [ ] **Sync cloud con Supabase** (F3.5) - aun no empezado
- [ ] **Widgets iOS** (F4.3) - requiere expo-widgets o workaround
- [ ] **Mazo Marketplace** (F4.4) - aun no empezado
- [ ] Bug visual: Good/Easy buttons aparecen tarde/inconsistentes en algunos dispositivos (workaround con anchos fijos implementado)

---

## Convenciones de codigo

- Conventional Commits: `feat:`, `fix:`, `chore:`, `docs:`, `refactor:`
- Branch naming: `feat/F{fase}.{num}-descripcion`, feature branches desde `develop`
- Codigo en ingles, documentacion en espanol
- NO agregar comentarios al codigo Java/TS salvo que se pida
- NO agregar Co-Authored-By Claude a los commits
- Preferir editar archivos existentes sobre crear nuevos
- NO agregar features extra que no se pidieron
