# FWAI

Esqueleto inicial con la misma infraestructura que los otros proyectos: Express + Sequelize en el servidor, React + shadcn/ui + Tailwind v4 en la web, todo en TypeScript y en un solo puerto.

## Estructura

Una sola app con un `package.json`. Express sirve la API en `/api` y la web en el mismo puerto (3000).

```
server.ts            Entrada: Express + Vite (desarrollo) o dist/ (producción)
server/
  config.ts          Lee el .env; avisa con [config] si usa un valor por defecto
  db.ts              Sequelize (SQLite en desarrollo, Postgres en producción) + sync
  app.ts             Arma la app de Express (también la usan las pruebas)
  models/            Un archivo por modelo (sequelize-typescript); se registran en models/index.ts
  routes/            index (health), auth (register, login, me)
  middleware/        requireAuth (token Bearer), rateLimit, errorHandler (HttpError, zod)
  services/          seed, response (helper ok)
shared/              Tipos y validaciones (zod) que usan el servidor y la web
src/                 Web React + shadcn/ui (new-york) + Tailwind v4
  api.ts             Cliente fetch: desempaqueta { success, data } y lanza ApiError
  context/           AuthContext, ThemeContext (claro, oscuro, sistema)
  components/        ui/ (shadcn), layout/ (AppShell con sidebar, menú de usuario, PageHeader)
  pages/             Home, Login, Register
test/                Pruebas de la API (vitest + supertest): SQLite temporal, o Postgres con test:pg
scripts/             seed.ts, setup-mac.sh
```

Las respuestas de la API son siempre `{ success: true, data }` o `{ success: false, error }`, con el error en español. El código está en inglés; los comentarios, los commits y los textos de pantalla en español.

## Comandos

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | API + web con recarga en http://localhost:3000 |
| `npm run build` | Compila la web a `dist/` |
| `npm start` | Producción: sirve `dist/` (necesita `DATABASE_URL` y `JWT_SECRET`) |
| `npm run lint` | Chequeo de tipos (`tsc --noEmit`) |
| `npm test` | Pruebas de la API con SQLite temporal |
| `npm run test:pg` | Las mismas pruebas contra Postgres (`TEST_DATABASE_URL`) |
| `npm run db:seed` | **Borra la base** y carga el usuario demo `admin@demo.uy` / `demo12345` |

## Primera vez en la Mac

```bash
./scripts/setup-mac.sh
```

Copia `.env.example` a `.env`, instala dependencias, carga los datos de ejemplo y corre las pruebas. Con `--postgres` además instala Postgres si falta y crea el usuario y las bases `fwai` y `fwai_test`.

## Base de datos

Igual que en los otros proyectos, el dialecto sale de `DATABASE_URL`:

- **Desarrollo** (sin `DATABASE_URL`): SQLite en `./database.sqlite` (otra ruta con `DATABASE_PATH`). Se crea sola. `sync` crea las tablas que faltan pero no modifica las existentes: si cambia un modelo, `npm run db:seed` (o borrar el archivo).
- **Producción**: `DATABASE_URL=postgres://…` es obligatoria. Ahí `sync` también ajusta columnas (`alter`), hasta que pasemos a migraciones.

## Componentes de shadcn/ui

`components.json` ya está configurado (estilo new-york, base neutral, alias `@/components/ui`). Para agregar uno:

```bash
npx shadcn@latest add <componente>
```
