# FWAI

Chat con un experto en relojería de alta gama. El experto entiende qué viene a buscar cada persona, le hace preguntas para deducir el tipo de reloj, la gama y el presupuesto, y le recomienda piezas del stock con fotos. Aprende de canales de YouTube y redes de relojería, que se leen solos cada tanto desde su vista pública.

Demo de pruebas, sin fin comercial.

## Cómo funciona

- **Chat público** (`/`): sin cuenta. El experto usa herramientas para buscar en el stock, consultar su conocimiento, anotar el perfil de la persona y mostrar tarjetas de relojes. La respuesta llega en streaming.
- **Admin** (`/admin`): stock con fotos (subir o importar por URL), fuentes y canales, notas de conocimiento, criterios del experto y conversaciones con el perfil deducido.
- **Aprendizaje (RAG)**: cada fuente (video o post) se convierte en notas de conocimiento con la IA; los videos de YouTube los mira Gemini desde su URL. Las notas y el texto completo de cada fuente se indexan en una **memoria semántica**: vectores calculados en este equipo con Transformers.js y el modelo multilingüe `Xenova/multilingual-e5-small` (gratis, sin API, la primera vez se descargan unos 120 MB). El experto busca ahí combinando significado y palabras exactas (Reciprocal Rank Fusion), así "reloj para nadar" encuentra notas de buceo y "16610LV" la referencia exacta. No hay reentrenamiento del modelo: lo aprendido le llega como contexto, de dos formas:
  - **En cada mensaje** se busca en la memoria lo relacionado y viaja junto al mensaje, así el experto siempre opina con ese conocimiento como propio, sin nombrar canales ni fuentes (sin gastar cupo de la IA: la búsqueda es local). Si no alcanza, todavía puede buscar más con su herramienta.
  - **Criterio aprendido**: la IA resume todas las notas en principios (qué valoran los expertos, precios, señales de alerta, qué conviene según uso) que van fijos en sus instrucciones. Se regenera solo después de leer los canales si hay notas nuevas (como mucho cada 6 h, una llamada), desde *Criterios del experto* en el admin o con `npm run knowledge:digest`.

## IA

| Motor | Cuándo se usa | Cómo |
| --- | --- | --- |
| Gemini (por defecto) | Con `GEMINI_API_KEY` | Capa gratuita de Google AI Studio, modelo `gemini-3.5-flash-lite` (`GEMINI_MODEL`), elegido por su cupo gratuito; si se agota o está saturado pasa a los de `GEMINI_FALLBACK_MODELS`. Clave gratis en https://aistudio.google.com |
| Claude (opcional) | Con `ANTHROPIC_API_KEY` y `LLM_PROVIDER=claude` | `claude-opus-5-5` |
| Ollama (opcional) | `LLM_PROVIDER=ollama` | 100 % local y gratis. `ollama pull qwen3:4b` (unos 2,5 GB); en una Mac de 8 GB es más lento y menos preciso que Gemini |
| Demo | Sin claves | Reglas simples para probar el flujo; no procesa fuentes |

Ante el límite gratuito de Gemini (429) se reintenta con espera creciente, como en agrovialconecta.

En la capa gratuita de Gemini, Google puede usar el contenido para mejorar sus productos: no cargar datos reales de clientes.

## Canales y fuentes

Se leen las vistas públicas, sin APIs oficiales ni cuentas conectadas:

- **YouTube**: id del canal desde su página, sus `YOUTUBE_VIDEOS_PER_CHANNEL` (100) videos más vistos desde la pestaña Videos y sus `YOUTUBE_SHORTS_PER_CHANNEL` (100, 0 los apaga) Shorts más vistos desde la pestaña Shorts (orden Populares y sus páginas siguientes; `YOUTUBE_SORT=latest` toma los más nuevos). De cada uno se guardan tipo, vistas, duración, fecha, palabras clave y la descripción completa. Se agregan de a `YOUTUBE_MAX_NEW_PER_SYNC` (30) por lectura; las lecturas siguientes solo agregan los que faltan. Si la pestaña no se puede leer, usa el feed RSS público (los últimos 15). Al procesar, Gemini mira el video.
- **Instagram y TikTok**: best effort. Sin sesión muestran muy poco y sus términos prohíben la lectura automática, así que puede no traer nada; en ese caso el canal lo informa. Un post suelto se agrega por URL (leyenda pública) o pegando el texto a mano.

La lectura corre sola cada `SYNC_INTERVAL_MINUTES` minutos (30 por defecto, 0 la apaga; `SYNC_INTERVAL_HOURS` sigue andando si no está la otra; nunca se pisan dos lecturas) mientras el servidor está levantado, y a mano con `npm run sources:sync` (sirve para cron) o desde el admin.

## WhatsApp y enlaces compartidos

Las tarjetas de los relojes tienen un botón de WhatsApp que abre un chat con `WHATSAPP_NUMBER` (con código de país; sin valor el botón no aparece) con un mensaje que es solo el enlace a la página pública del reloj, `/watch/:slug`: la foto, el nombre, el precio y la descripción los muestra WhatsApp en la vista previa. Como la web es una SPA y los robots que arman la vista previa no ejecutan JavaScript, el servidor inyecta en esa página los metadatos Open Graph y Twitter (título, descripción, `og:url` y `og:image`) con direcciones absolutas; la imagen sale de `/og/watches/:slug.jpg`, la primera foto del reloj en 1200×630.

Las direcciones se arman con `PUBLIC_URL` (en Render, `RENDER_EXTERNAL_URL`) o, sin ella, con el Host del pedido (y `X-Forwarded-*`), así que funcionan detrás de un túnel. WhatsApp no puede leer `localhost`: para probar la vista previa en local, levantá un túnel (`cloudflared tunnel --url http://localhost:3000`), abrí el chat desde la dirección `https://….trycloudflare.com` y mandá el mensaje. WhatsApp guarda la vista previa de cada dirección un tiempo; si cambiás algo, probá con otro reloj o con otro túnel.

## Datos de ejemplo

`npm run db:seed` carga lo siguiente si la base está vacía (si ya tiene datos no hace nada, así que puede quedar en el build de Render sin borrar nada en cada deploy). Para empezar de cero: `npm run db:seed -- --force` (o `SEED_FORCE=1`), que **borra la base** antes de cargar.

- Admin `admin@demo.uy` / `demo12345` (el registro queda cerrado después de la primera cuenta).
- 44 relojes (`server/data/seed/watches.json`) con 79 fotos en `data/images/watches/`. Las fotos son de Wikimedia Commons con licencia libre, revisadas una por una; autor y licencia en `server/data/seed/image-credits.json` y en la ficha de cada reloj. Para regenerarlas: `scripts/commons-candidates.ts`, `scripts/contact-sheet.ts` (revisión visual) y `scripts/commons-pick.ts` con `image-picks.json`.
- 8 fuentes de prueba con 24 notas (`server/data/seed/sources.json`), marcadas como contenido demo: no son transcripciones reales.
- Tres canales reales de YouTube ya cargados, Ferlazzo Watches, CRM Jewelers en Español y Ariel Joyería: `npm run sources:sync` trae sus últimos videos (título y descripción quedan en la memoria al instante) y, con `GEMINI_API_KEY`, Gemini mira cada video y saca notas de lo que se dice.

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
  services/memory.ts      Memoria semántica: fragmentos, vectores locales y búsqueda híbrida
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
| `npm run db:seed` | Carga los datos de ejemplo si la base está vacía (`-- --force` la **borra** antes) |
| `npm run sources:sync` | Lee los canales activos y procesa lo nuevo |
| `npm run sources:dates` | Completa la fecha de publicación de las fuentes que no la tienen |
| `npm run knowledge:digest` | Regenera el criterio aprendido de las fuentes |
| `npm run chat:try -- salida.md` | Hace preguntas de prueba al experto con la IA real y guarda las respuestas |
| `npm run knowledge:index` | Recalcula la memoria semántica (por ejemplo al cambiar `EMBEDDINGS_MODEL`) |

## Base de datos

Transformers.js usa `@xenova/transformers` (v2) porque el runtime ONNX de la v3 no carga en macOS 13; en el servidor Linux no hay diferencia.

SQLite en `./database.sqlite` en desarrollo (se crea sola) y Postgres con `DATABASE_URL` en producción. No hay migraciones: si cambia un modelo, `npm run db:seed -- --force` en desarrollo. En producción, si `DATABASE_URL` está definida pero no es una URL de Postgres, la app no arranca (antes caía en silencio a SQLite, que en Render se pierde en cada deploy).
