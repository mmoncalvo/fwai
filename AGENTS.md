# AGENTS.md

## Proyecto

FWAI: esqueleto fullstack (todavía sin lógica de negocio). Una sola app: Vite + React 19 en la web, Express 5 en el servidor, Sequelize (SQLite por defecto, Postgres con `DATABASE_URL`).

## Idioma

El código está en inglés: nombres de archivos, variables, tipos, tablas y columnas, rutas de la API, claves JSON, variables de entorno, logs y nombres de pruebas. En español: comentarios del código, mensajes de commit y todo lo que ve la persona (pantallas, toasts, errores de la API).

## Comandos

- `npm run dev` — servidor de desarrollo (`tsx watch server.ts`, puerto 3000, Vite como middleware)
- `npm run build` — build de producción de la web en `dist/`
- `npm start` — producción (`NODE_ENV=production`, sirve `dist/`)
- `npm run lint` — **solo chequeo de tipos** (`tsc --noEmit`)
- `npm test` — pruebas de la API (vitest + supertest, SQLite temporal); `npm run test:pg` contra Postgres
- `npm run db:seed` — **borra la base** y carga los datos de ejemplo

Correr `npm run lint` y `npm test` antes de cada commit.

## Arquitectura

```
server.ts           → Entrada de Express (API + Vite middleware en desarrollo, dist/ en producción)
server/config.ts    → El único lugar que lee process.env
server/db.ts        → Sequelize, initDb({ reset? })
server/app.ts       → createApp(): cors, json, rutas /api, 404 y errores
server/models/      → sequelize-typescript; cada modelo se agrega a `models` en models/index.ts
server/routes/      → health, auth
server/middleware/  → requireAuth (JWT Bearer), rateLimit, errorHandler (HttpError)
server/services/    → seed, response (helper ok)
shared/             → types.ts (ApiResponse, Me), schemas.ts (zod, compartido con los formularios)
src/                → SPA React: pages/, components/ (ui/ de shadcn, layout/), context/, hooks/, lib/
src/api.ts          → Cliente fetch; desempaqueta { success, data } y lanza ApiError
```

**Patrones:**
- Las respuestas de la API son siempre `{ success, data }` o `{ success: false, error }`, con el error en español. Usar `ok(res, data)`.
- Express 5 atrapa los errores async: lanzar `HttpError` o dejar que zod lance (400 "Datos inválidos").
- Las validaciones viven en `shared/schemas.ts` y las reusan la API y react-hook-form.
- Rutas nuevas de la web: página en `src/pages`, ruta en `src/App.tsx` (lazy) y entrada del menú en `src/components/layout/nav.ts`.
- Las claves de localStorage llevan el prefijo `fwai.` (`fwai.token`, `fwai.theme`, `fwai.sidebar`).

## Interfaz

- shadcn/ui estilo new-york, base neutral, íconos lucide. Los tokens de color están en `src/index.css` (incluye `success` y `warning`).
- Todo lo clickeable muestra la mano: lo resuelve `src/index.css` (`@layer base`). Un `div` con `onClick` necesita `cursor-pointer`, o mejor ser un `button` o `Link`.
- Tema claro, oscuro o sistema (`ThemeContext`); el script de `index.html` lo aplica antes de pintar.

## Cuidado

- No hay migraciones y `sync` no altera tablas de SQLite: después de cambiar un modelo, `npm run db:seed`.
- `tsx` (esbuild) no emite metadata de decoradores: pasar siempre un `DataType` explícito a `@Column`.
- Nunca devolver un valor por accidente desde la flecha de un `useEffect`.
- `.env` y `database.sqlite` no se suben nunca.
