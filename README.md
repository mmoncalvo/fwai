# FWAI

Chat con un experto en relojería de alta gama. El experto entiende qué viene a buscar cada persona, le hace preguntas para deducir el tipo de reloj, la gama y el presupuesto, y le recomienda piezas del stock con fotos. Aprende de canales de YouTube y redes de relojería, que se leen solos cada tanto desde su vista pública.

Demo de pruebas, sin fin comercial.

## Cómo funciona

- **Chat público** (`/`): sin cuenta. El experto usa herramientas para buscar en el stock, consultar su conocimiento, anotar el perfil de la persona y mostrar tarjetas de relojes. La respuesta llega en streaming.
- **Admin** (`/admin`): stock con fotos (subir o importar por URL), fuentes y canales, notas de conocimiento, criterios del experto y conversaciones con el perfil deducido.
- **Aprendizaje**: cada fuente (video o post) se convierte en notas de conocimiento con la IA. Los videos de YouTube los mira Gemini desde su URL. No hay reentrenamiento del modelo: el experto busca en esas notas mientras charla.

## IA

| Motor | Cuándo se usa | Cómo |
| --- | --- | --- |
| Gemini (por defecto) | Con `GEMINI_API_KEY` | Capa gratuita de Google AI Studio, modelo `gemini-3.8-flash` (`GEMINI_MODEL`). Clave gratis en https://aistudio.google.com |
| Claude (opcional) | Con `ANTHROPIC_API_KEY` y `LLM_PROVIDER=claude` | `claude-opus-5-5` |
| Demo | Sin claves | Reglas simples para probar el flujo; no procesa fuentes |

En la capa gratuita de Gemini, Google puede usar el contenido para mejorar sus productos: no cargar datos reales de clientes.

## Canales y fuentes

Se leen las vistas públicas, sin APIs oficiales ni cuentas conectadas:

- **YouTube**: id del canal desde su página y videos nuevos desde el feed RSS público (hasta 15 por lectura). Al procesar, Gemini mira el video.
- **Instagram y TikTok**: best effort. Sin sesión muestran muy poco y sus términos prohíben la lectura automática, así que puede no traer nada; en ese caso el canal lo informa. Un post suelto se agrega por URL (leyenda pública) o pegando el texto a mano.

La lectura corre sola cada `SYNC_INTERVAL_HOURS` horas (12 por defecto, 0 la apaga) mientras el servidor está levantado, y a mano con `npm run sources:sync` (sirve para cron) o desde el admin.

## Datos de ejemplo

`npm run db:seed` borra la base y carga:

- Admin `admin@demo.uy` / `demo12345` (el registro queda cerrado después de la primera cuenta).
- 35 relojes (`server/data/seed/watches.json`) con 55 fotos en `data/images/watches/`. Las fotos son de Wikimedia Commons con licencia libre, revisadas una por una; autor y licencia en `server/data/seed/image-credits.json` y en la ficha de cada reloj. Para regenerarlas: `scripts/commons-candidates.ts`, `scripts/contact-sheet.ts` (revisión visual) y `scripts/commons-pick.ts` con `image-picks.json`.
- 8 fuentes de prueba con 24 notas (`server/data/seed/sources.json`), marcadas como contenido demo: no son transcripciones reales.

## Estructura

```
server.ts                 Entrada: Express + Vite (desarrollo) o dist/ (producción); arranca la sincronización
server/
  config.ts               Lee el .env (único lugar)
  models/                 User, Watch, Source, KnowledgeNote, Channel, AppSetting, Conversation, ChatMessage
  routes/                 auth, chat (streaming NDJSON), watches (público), admin
  services/expert/        prompt, tools (búsqueda de stock, conocimiento, perfil, recomendación), gemini, claude, demo, extract
  services/scrape/        Lectura de vistas públicas (YouTube, Instagram, TikTok)
  services/sync.ts        Canales → fuentes → notas
shared/                   watches, knowledge, chat: tipos, etiquetas y validaciones (zod)
src/
  pages/Chat.tsx          Chat público
  pages/admin/            Resumen, Stock, Ficha, Fuentes y canales, Conocimiento, Criterios, Conversaciones
  components/chat|watches Mensajes, compositor, perfil, tarjetas y ficha de reloj
test/                     API y experto demo (vitest + supertest, SQLite temporal)
```

## Comandos

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | API + web con recarga en http://localhost:3000 |
| `npm run build` | Compila la web a `dist/` |
| `npm start` | Producción: sirve `dist/` (necesita `DATABASE_URL` y `JWT_SECRET`) |
| `npm run lint` | Chequeo de tipos |
| `npm test` | Pruebas (sin IA: usan el experto demo) |
| `npm run db:seed` | **Borra la base** y carga los datos de ejemplo |
| `npm run sources:sync` | Lee los canales activos y procesa lo nuevo |

## Base de datos

SQLite en `./database.sqlite` en desarrollo (se crea sola) y Postgres con `DATABASE_URL` en producción. No hay migraciones: si cambia un modelo, `npm run db:seed`.
