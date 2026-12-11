# Reki - Requerimientos y Especificaciones

> App de flashcards open-source para iPhone. Uso personal: certificaciones AWS/Azure, ingles (Refold), idiomas.
> Ultima actualizacion: 2026-12-11

---

## 1. Vision

Alternativa gratuita y open-source a Anki para iPhone. Al menos tan buena como Anki, idealmente mejor en UX. Funciona 100% offline. Sin tracking ni telemetria.

**Usuarios objetivo:** Santiago (uso personal) → eventualmente open-source para otros.

**Casos de uso principales:**

- Estudiar para certificaciones AWS, Azure, Microsoft
- Aprender ingles con mazos Refold (282MB)
- Estudiar cualquier tema con repeticion espaciada

---

## 2. Stack Tecnico

| Capa           | Tecnologia                                                   |
| -------------- | ------------------------------------------------------------ |
| Framework      | Expo SDK 58, React Native 0.88, TypeScript                   |
| Routing        | expo-router (file-based, app/)                               |
| DB local       | expo-sqlite (offline-first, reki_v2.db)                      |
| State          | Zustand 5                                                    |
| Algoritmo SRS  | ts-fsrs v5 (FSRS v4)                                         |
| Animaciones    | React Native Reanimated 4                                    |
| Import/Export  | JSZip (.apkg = ZIP con SQLite interno)                       |
| TTS            | expo-speech (voz del sistema iOS)                            |
| IA             | Gemini API - gemini-2.5-flash-preview-05-14 (gratis, 15 RPM) |
| Notificaciones | expo-notifications (locales, diarias)                        |

---

## 3. Base de Datos

```sql
decks       (id, name, description, created_at, updated_at)
cards       (id, deck_id, front, back, type, tags, created_at, updated_at)
reviews     (id, card_id, state, due, stability, difficulty, elapsed_days, scheduled_days, reps, lapses, last_review, created_at)
study_sessions (id, deck_id, cards_studied, cards_correct, duration_seconds, started_at, finished_at)
media       (id, card_id, filename, data BLOB, mime_type)
schema_version (version)
```

**Tipos de tarjeta:** `basic` | `cloze` | `typing`

**Estados FSRS:** `new` | `learning` | `review` | `relearning`

---

## 4. Reglas de Negocio

### 4.1 Algoritmo FSRS

- Implementacion: ts-fsrs v5 (FSRS v4)
- Ratings: Again (1) / Hard (2) / Good (3) / Easy (4)
- Al responder: se actualiza `reviews` con nuevo estado, due date, stability, difficulty
- Al voltear carta: se calculan previews de intervalos para los 4 ratings
- Intervalos: minutos → horas → dias → meses → años segun historial

### 4.2 Cola de Estudio

- Orden de prioridad: `relearning` > `learning` > `review` > `new`
- Limite diario configurable: nuevas (default 20) + reviews (default 100)
- El limite es por sesion del dia (no reinicia hasta el dia siguiente)
- Una sesion termina cuando se agotan todas las cartas de la cola

### 4.3 XP y Gamificacion

- 10 XP por carta estudiada
- 5 XP bonus si respuesta correcta (grade >= 3 = Good o Easy)
- Nivel = floor(totalXP / 100) + 1
- XP se acumula globalmente (no por mazo)
- 10 logros definidos (first_card, streak_3, streak_7, cards_50, etc.)
- Racha: dias consecutivos estudiando al menos 1 carta

### 4.4 Configuracion de Usuario

- Limite diario de cartas nuevas: editable (default 20)
- Limite diario de reviews: editable (default 100)
- Notificaciones diarias: hora configurable, activable/desactivable
- API key Gemini: guardada en AsyncStorage

### 4.5 Importacion .apkg

- Formato Anki: ZIP con collection.anki21 o collection.anki2 (SQLite) + media
- Se detecta automaticamente el campo frente/reverso por keywords
- Imagenes extraidas y guardadas en tabla `media`
- Archivo copiado al cache sin cargarlo en RAM (soporte para mazos grandes 282MB+)
- Se crea una sesion de reviews inicial para todas las cartas importadas

### 4.6 Exportacion .apkg

- Exporta mazo en formato compatible con Anki
- Incluye cartas y media

### 4.7 Generacion con IA (Gemini)

- El usuario describe el tema y cuantas cartas quiere
- Gemini genera pares frente/reverso
- Se importan directamente al mazo seleccionado
- Rate limit: 15 RPM, 1M tokens/dia (plan gratuito)

---

## 5. Features Implementados ✅

### Fase 1 - MVP

| Feature                                   | Estado | Notas                                         |
| ----------------------------------------- | ------ | --------------------------------------------- |
| Project setup, linting, git               | ✅     | Conventional commits, husky                   |
| Database layer (schema, migrations, DAOs) | ✅     | SQLite, WAL mode, FK ON                       |
| CRUD Mazos                                | ✅     | Crear, editar, eliminar                       |
| CRUD Tarjetas                             | ✅     | Crear, editar, eliminar, tipos basic/cloze    |
| Motor FSRS                                | ✅     | ts-fsrs v5, gradeCard, previewGrades          |
| Sesion de estudio                         | ✅     | FlipCard, ClozeCard, AnswerButtons, cola FSRS |
| Dashboard                                 | ✅     | Stats hoy, XP bar, decks pendientes           |

### Fase 2 - Importacion + UX

| Feature                | Estado | Notas                                 |
| ---------------------- | ------ | ------------------------------------- |
| Importador .apkg       | ✅     | Smart field detection, soporte 282MB+ |
| Busqueda de tarjetas   | ✅     | Por frente/reverso/tags               |
| Estadisticas           | ✅     | Heatmap 90 dias, all-time, por mazo   |
| Dark/Light mode        | ✅     | Automatico segun sistema              |
| Notificaciones diarias | ✅     | expo-notifications, hora configurable |

### Fase 3 - Idiomas + AI

| Feature                      | Estado | Notas                        |
| ---------------------------- | ------ | ---------------------------- |
| TTS (Text-to-Speech)         | ✅     | expo-speech, voz sistema iOS |
| Imagenes en .apkg            | ✅     | Extracion y display          |
| AI: Generacion de flashcards | ✅     | Gemini API                   |
| AI: Explicacion al fallar    | ✅     | "Ask AI" en reverso de carta |

### Fase 4 - Social + Polish

| Feature             | Estado | Notas                          |
| ------------------- | ------ | ------------------------------ |
| Exportar .apkg      | ✅     | Compatible con Anki            |
| Gamificacion basica | ✅     | XP, niveles, 10 logros, rachas |

---

## 6. Features Pendientes (Priorizados)

### P1 - Forecast de Reviews ⬜

**Que es:** Grafica que muestra cuantas cartas vencen en los proximos N dias.

**Por que:** Feature clave de Anki. Permite planificar el estudio. Muy util para saber cuanto trabajo se acumula si fallas un dia.

**Especificacion:**

- Grafica de barras: proximos 7 o 14 dias
- Eje X: fecha, Eje Y: cantidad de cartas due
- Datos: query sobre `reviews.due` agrupado por fecha
- Ubicacion: pantalla Stats, seccion nueva "Upcoming"
- Excluir cartas ya estudiadas hoy

**Reglas:**

- Solo contar cartas con `state IN ('review', 'learning', 'relearning')` y `due <= fecha`
- Cartas `new` no entran en forecast (no tienen due date real)

---

### P2 - Daily Progress en Dashboard ⬜

**Que es:** Barra de progreso diaria visible en el dashboard mostrando cuantas cartas estudie hoy vs mi meta.

**Por que:** Motivacion. Saber de un vistazo si complete el objetivo del dia.

**Especificacion:**

- Barra de progreso: `cards_studied_today / daily_limit`
- Texto: "X / Y tarjetas hoy"
- Colores: rojo (< 50%), amarillo (50-99%), verde (100%+)
- Separado para nuevas y reviews si es posible
- Se actualiza al volver del estudio

**Reglas:**

- `daily_limit` = suma de `dailyNewCardLimit + dailyReviewLimit` de settings
- Conteo de hoy: `SUM(cards_studied)` de sessions donde `date(started_at) = date('now')`

---

### P3 - Fix Back Button "(tabs)" en Study Screen ⬜

**Que es:** El back button en la pantalla de estudio muestra "(tabs)" en vez de el nombre del mazo.

**Por que:** UX, se ve mal.

**Fix:** Usar `Stack.Screen` con `headerBackTitle` o configurar el titulo del back button desde la pantalla anterior.

---

### P4 - Card States en Lista de Mazos ⬜

**Que es:** En la lista de mazos mostrar cuantas cartas son New / Due (learning+review+relearning vencidas hoy).

**Por que:** En Anki es lo primero que ves. Sabes exactamente cuanto trabajo tienes por mazo.

**Especificacion:**

- Ya existen `new_count` y `due_count` en la tabla `decks` (se calculan al cargar)
- Mostrar en la card de cada mazo: "12 new · 34 due" con colores distintos
- Azul para new, verde/naranja para due

---

### P5 - Suspender/Enterrar Cartas ⬜

**Que es:** Poder saltarse una carta temporalmente sin que vuelva a aparecer.

**Por que:** Anki lo tiene. Util cuando una carta esta mal formulada o quieres ignorarla un tiempo.

**Especificacion:**

- "Bury" = no aparece hasta manana
- "Suspend" = no aparece hasta que manualmente la reactives
- Implementar con un campo `suspended_until` en `reviews` o flag `is_suspended`
- Accesible desde el detalle del mazo (swipe o menu contextual en cada carta)

---

### Futuro (Nice-to-have)

| Feature                | Prioridad | Notas                                                           |
| ---------------------- | --------- | --------------------------------------------------------------- |
| Sync cloud (Supabase)  | Media     | Backup + multi-device                                           |
| Widgets iOS            | Baja      | Cartas pendientes en home screen                                |
| Mazo Marketplace       | Baja      | Browse/descargar mazos publicos                                 |
| Estadisticas avanzadas | Media     | Retention rate, true retention, review forecast por mazo        |
| Custom study           | Media     | Estudiar solo cartas especificas (solo new, solo leeches, etc.) |
| Leech detection        | Baja      | Cartas falladas muchas veces = leech, alertar al usuario        |
| Card templates         | Baja      | Tipos de carta personalizados                                   |
| Audio en cartas        | Baja      | Mas alla de TTS, audio grabado                                  |

---

## 7. Bugs Resueltos

| Bug                                                        | Fix                                                                                       |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Rules of Hooks: useEffect despues de returns condicionales | Mover todos los hooks antes de cualquier return                                           |
| "cannot start a transaction within a transaction"          | Usar runAsync individual, no execAsync multi-statement                                    |
| DB corrupta (schema_version sin tablas)                    | Check COUNT(*) antes de leer version; renombrar a reki_v2.db                              |
| Race condition en getDatabase()                            | Promise singleton dbPromise                                                               |
| Crash importando Refold 282MB                              | Copiar al cache sin cargar en RAM                                                         |
| previewGrades devuelve 0                                   | Usar diff con fecha due, no scheduled_days                                                |
| expo-av incompatible SDK 58                                | Usar solo expo-speech                                                                     |
| Speaker button volteaba la card                            | pointerEvents en Animated.View                                                            |
| Good/Easy buttons desaparecen al voltear carta             | AnswerButtons en position:absolute; delay visible 420ms (espera fin animacion flip 400ms) |
| Gemini modelo deprecado                                    | gemini-2.0-flash -> gemini-2.5-flash-preview-05-14                                        |
| Reanimated: rotation.value leido durante render            | Mover a useEffect con withTiming                                                          |

---

## 8. Convenciones

- Conventional Commits: `feat:`, `fix:`, `chore:`, `docs:`, `refactor:`
- Branch naming: `feat/F{fase}.{num}-descripcion`, desde `develop`
- Codigo en ingles, documentacion en espanol
- NO agregar comentarios al codigo salvo que se pida
- NO agregar Co-Authored-By Claude a los commits
- Preferir editar archivos existentes sobre crear nuevos
- NO agregar features extra que no se pidieron
