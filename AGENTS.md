# AGENTS.md

## Proyecto

FWAI: chat público con un experto en relojería de alta gama que pregunta, deduce perfil y presupuesto y recomienda del stock; admin para stock, fuentes, canales, conocimiento y criterios. Ver README. Una sola app: Vite + React 19 en la web, Express 5 en el servidor, Sequelize (SQLite por defecto, Postgres con `DATABASE_URL`).

## Idioma

El código está en inglés: nombres de archivos, variables, tipos, tablas y columnas, rutas de la API, claves JSON, variables de entorno, logs y nombres de pruebas. En español: comentarios del código, mensajes de commit y todo lo que ve la persona (pantallas, toasts, errores de la API).

## Comandos

- `npm run dev` — servidor de desarrollo (`tsx watch server.ts`, puerto 3000, Vite como middleware)
- `npm run build` — build de producción de la web en `dist/`
- `npm start` — producción (`NODE_ENV=production`, sirve `dist/`)
- `npm run lint` — **solo chequeo de tipos** (`tsc --noEmit`)
- `npm test` — pruebas de la API (vitest + supertest, SQLite temporal); `npm run test:pg` contra Postgres
- `npm run db:seed` — carga los datos de ejemplo **solo si la base está vacía** (si tiene datos no toca nada; es seguro en el build de Render). `npm run db:seed -- --force` (o `SEED_FORCE=1`) **borra la base** y la vuelve a cargar (admin, 44 relojes con fotos, fuentes y notas demo, y los canales de Ferlazzo Watches, CRM Jewelers y Ariel Joyería)
- `npm run sources:sync` — lee los canales activos (vista pública) y procesa las fuentes nuevas con la IA
- `npm run chat:eval` — evals del experto contra la IA real (ver Patrones)
- `npm run sources:reprocess` — vuelve a procesar las fuentes de TikTok e Instagram (o las de `--kind`) que todavía no tienen la transcripción del video; `--all` incluye todas. Lo que no entra en el cupo de Gemini se reintenta en la próxima sincronización
- `npm run sources:dates` — completa la fecha de publicación de las fuentes que no la tienen (YouTube desde la página del video; TikTok e Instagram desde el id del enlace). Cada sincronización ya completa hasta 30

Correr `npm run lint` y `npm test` antes de cada commit.

## Arquitectura

```
server.ts           → Entrada de Express (API + Vite middleware en desarrollo, dist/ en producción)
server/config.ts    → El único lugar que lee process.env
server/db.ts        → Sequelize, initDb({ reset? })
server/app.ts       → createApp(): cors, json, rutas /api, 404 y errores
server/models/      → sequelize-typescript; cada modelo se agrega a `models` en models/index.ts
server/routes/      → health, auth, chat (NDJSON), watches (público), admin (requireAuth)
server/services/expert/ → prompt, tools (neutras), gemini, claude, demo, extract; currentEngine() elige el motor
server/services/scrape/ → vistas públicas de YouTube (pestañas Videos y Shorts paginadas, datos de la página de cada video, feed RSS de respaldo), Instagram (las 12 de la grilla, colaboraciones incluidas) y TikTok (los últimos 10 del embed); lo anterior se suma pegando URLs en Fuentes
server/middleware/  → requireAuth (JWT Bearer), rateLimit, errorHandler (HttpError)
server/services/    → seed, response (helper ok)
shared/             → types.ts (ApiResponse, Me), schemas.ts (zod, compartido con los formularios)
src/                → SPA React: pages/, components/ (ui/ de shadcn, layout/), context/, hooks/, lib/
src/api.ts          → Cliente fetch; desempaqueta { success, data } y lanza ApiError
```

**Patrones:**
- IA: Gemini por defecto (`GEMINI_API_KEY`, capa gratuita), Claude u Ollama opcionales (`LLM_PROVIDER`), demo sin claves. Las herramientas se definen una vez en `services/expert/tools.ts` (JSON Schema) y cada motor las adapta; no cambiar su texto u orden sin motivo (caché de prompt).
- Modelos de Gemini (`server/services/expert/geminiModels.ts`): toda llamada a Gemini pasa por `withGeminiFallback`, que prueba `GEMINI_MODEL` y después `GEMINI_FALLBACK_MODELS` en orden ante 429, 5xx, falta de respuesta, cortes de red o modelo inexistente (un pedido inválido se lanza sin probar más). El modelo que falla queda en pausa (con el cupo diario agotado, hasta que se renueva a la medianoche del Pacífico) y el que respondió se prueba primero. Cuenta respuestas, 429 y errores por modelo en el día de cupo (`app_settings` `gemini.usage`), los muestra el Resumen del admin y se publican en vivo (`gemini.usage`). Una llamada nueva a Gemini tiene que usar `withGeminiFallback`.
- Memoria semántica (`server/services/memory.ts`): `knowledge_chunks` guarda notas y fragmentos de fuentes con su vector (Transformers.js local, `@xenova/transformers` v2 por compatibilidad con macOS 13). Toda alta, edición o borrado de notas y fuentes debe llamar a `indexNote`/`indexSource`/`forget*` (o `indexLater`). `recall()` es la búsqueda que usa el experto. En pruebas los vectores están apagados y la búsqueda es solo por palabras.
- Videos (`server/services/expert/extract.ts`): al procesar una fuente Gemini mira el video (YouTube por URL; TikTok e Instagram bajando el mp4 con `socialMedia()`, que pide la dirección recién en ese momento porque vence) y devuelve las notas y la transcripción con lo que se ve en pantalla. La transcripción se agrega al `content` de la fuente después de `VIDEO_MARK` (se reemplaza al reprocesar) y entra a la memoria. Si el video no se puede ver, las notas salen del texto y la fuente queda con el aviso "Sin ver el video". El tema de nota `selling` (Argumentos de venta) guarda técnica de venta sin atribuir.
- Aprendizaje (`server/services/expert/learning.ts`): en cada mensaje `knowledgeForTurn()` busca en la memoria y lo manda junto al mensaje en un bloque `<memoria>` (solo para el modelo, no se guarda); además el "criterio experto" (resumen de todas las notas hecho por la IA, en `app_settings` `expert.digest`) va en las instrucciones. Se regenera después de cada sincronización con notas nuevas (como mucho cada 6 h), desde el admin o con `npm run knowledge:digest`.
- Arnés del experto (`server/services/expert/guard.ts`): el prompt (`prompt.ts`) va por secciones (Rol, Alcance, Seguridad, Conocimiento y fuentes, Cómo trabajás, Tarjetas, Formato). Lo que escribe la persona pasa por `neutralizeUserText` (no puede abrir `<memoria>` ni inventar `[Tarjetas mostradas: …]`). Todo lo aprendido de las fuentes (memoria por turno, `search_knowledge`, notas al extraerlas y el criterio) pasa por `cleanKnowledge`: sin nombres de canales, sin "según…" y sin oraciones con instrucciones, enlaces o publicidad. La respuesta pasa por `guardText` mientras se escribe (oración por oración) y al final: quita citas de fuentes y nombres de canales, quita líneas con nombres de herramientas y, si copia o cuenta sus instrucciones, la reemplaza entera. `runExpertTurn` devuelve qué tuvo que corregir (`guard`).
- Tarjetas (`server/services/expert/cards.ts`): `recommend_watches` acepta el id, un id recortado, la referencia o el nombre, y si nada existe devuelve candidatos del stock. Si el modelo termina anunciando relojes ("te muestro estas opciones", "tuve un error") sin tarjetas, `promisesCards` lo detecta, el servidor manda `reset` (el navegador borra ese texto) y el motor rehace la respuesta con `CARDS_NUDGE` (una vez por turno, vía `turn.review`). Después, `watchesMentioned` agrega las tarjetas de relojes del stock nombrados en el texto. Gemini repite el paso si devuelve `MALFORMED_FUNCTION_CALL`.
- Evals: `npm run chat:eval` corre los casos de `server/services/expert/evals.ts` contra la IA del `.env` (descubrimiento, recomendación, conocimiento, fuentes, alcance, seguridad, negocio) y escribe `chat-eval.md`. `--judge` suma un juez con puntajes de 1 a 5, `--only id1,id2` corre algunos, `--min 0.9` cambia el mínimo (sale con código 1 si no llega). Correrlas después de tocar el prompt, las herramientas o el arnés; un caso nuevo por cada problema que aparezca en una conversación real.
- Dictado por voz: el `Composer` graba con MediaRecorder (`src/hooks/useVoiceRecorder.ts`, hasta 60 s; webm/opus en Chrome y Firefox, mp4/aac en Safari) y `POST /api/chat/transcribe` (cuerpo binario `audio/*`) lo transcribe con Gemini; el texto se envía como un mensaje común. Necesita `GEMINI_API_KEY` (`/api/chat/engine` devuelve `voice`) y HTTPS o localhost para el micrófono.
- El chat guarda solo texto en `chat_messages`; el historial que viaja al modelo son los últimos 30 mensajes de texto. El perfil deducido vive en `conversations.profile`. Se deduce en cada turno leyendo toda la charla (`services/expert/profile.ts`): Gemini extrae el perfil en paralelo a la respuesta y las reglas de `profileRules.ts` completan lo que falte; no depende de que el modelo llame a `update_buyer_profile`.
- Conversaciones públicas: el navegador guarda `fwai.chat` ({ id, visitorToken }) y el servidor exige el token para leer o seguir la conversación.
- Fotos de ejemplo en `data/images/watches` (en git, con créditos de Wikimedia Commons); las subidas en `data/uploads` (fuera de git).
- Las respuestas de la API son siempre `{ success, data }` o `{ success: false, error }`, con el error en español. Usar `ok(res, data)`.
- Express 5 atrapa los errores async: lanzar `HttpError` o dejar que zod lance (400 "Datos inválidos").
- Las validaciones viven en `shared/schemas.ts` y las reusan la API y react-hook-form.
- Rutas nuevas de la web: página en `src/pages`, ruta en `src/App.tsx` (lazy) y entrada del menú en `src/components/layout/nav.ts`.
- Las claves de localStorage llevan el prefijo `fwai.` (`fwai.token`, `fwai.theme`, `fwai.sidebar`).

## Interfaz

- shadcn/ui estilo new-york, base neutral, íconos lucide. Los tokens de color están en `src/index.css` (incluye `gold`, `success`, `warning`, `destructive-foreground` y `bubble` para el globo de la persona en el chat). Paleta "esfera medianoche": claro en porcelana con tinta azul medianoche y bronce; oscuro en azul noche con oro champagne. Colores nuevos solo como tokens ahí, nunca hex sueltos ni texto con opacidad (`text-muted-foreground/80`). `test/contrast.test.ts` exige WCAG AA en ambos modos (texto 4.5:1, bordes de campos y foco 3:1). Si cambia el fondo, actualizar también `theme-color` en `index.html` y `ThemeContext`.
- Tablas del admin: `DataTable` de `src/components/data-table` (shadcn + TanStack Table v8) con `DataTableToolbar` (búsqueda, filtros con casillas, "Limpiar", menú "Columnas"), encabezados que ordenan (`DataTableColumnHeader`) y paginado con filas por página. Listados largos con `useServerTable` (`src/hooks/useDataTable.ts`): manda `?page&limit&sort&dir&q` y un parámetro por filtro (`?status=a,b`), y el servidor responde la página con `total` filtrado y `facets` (conteos de cada filtro); ver `tableQuery`/`listFilter` en `server/services/pagination.ts`. Listados chicos que llegan completos con `useClientTable`. Columnas visibles y filas por página se guardan en `fwai.table.<id>`. Filtros con casillas solo donde la vista lo amerita; si no, búsqueda, orden y paginado.
- Confirmaciones (borrar, quitar, etc.): nunca `window.confirm`, `alert` ni `prompt`. Usar `useConfirm()` de `src/context/ConfirmContext.tsx` (AlertDialog de shadcn con Cancelar/Confirmar; `destructive: true` para borrar). `test/ui-rules.test.ts` falla si aparece un diálogo nativo en `src/`.
- Todo lo clickeable muestra la mano: lo resuelve `src/index.css` (`@layer base`). Un `div` con `onClick` necesita `cursor-pointer`, o mejor ser un `button` o `Link`.
- Tema claro, oscuro o sistema (`ThemeContext`); el script de `index.html` lo aplica antes de pintar.

## Cuidado

- No hay migraciones y `sync` no altera tablas de SQLite: después de cambiar un modelo, `npm run db:seed -- --force`.
- `tsx` (esbuild) no emite metadata de decoradores: pasar siempre un `DataType` explícito a `@Column`.
- Nunca devolver un valor por accidente desde la flecha de un `useEffect`.
- `.env` y `database.sqlite` no se suben nunca.
