# Gas Mlangoni

LPG cylinder delivery for Kenya. A customer orders a brand and size, pays with M-Pesa, and a rider delivers. The money is held until the cylinder is weighed in front of the customer.

| Folder | What it is |
|---|---|
| `backend/` | API: TypeScript, Express 5, Prisma 7, PostgreSQL, Zod, Vitest, Sentry |
| `mobile/` | Customer app (Expo, React Native): phone-code sign-in, ordering, M-Pesa, tracking |
| `rider/` | Rider app (Expo development build): Google sign-in, sign-up and approval, current job |

Detailed docs (flows, configuration, known gaps) live in Confluence: *API Reference*, *Configuration & Operations*, *Payments: M-Pesa Daraja*, *Dispatch & Rider Tracking*.

## Running the backend

```sh
cd backend
docker compose up -d          # Postgres 16 on port 5432
npm install
npx prisma generate
npx prisma migrate dev        # applies migrations
npm run dev                   # http://localhost:3000, reloads on save
```

Settings come from `backend/.env` (never committed). The minimum to start is `DATABASE_URL`, `JWT_SECRET` and `OTP_SECRET`; with `SMS_PROVIDER` unset, sign-in codes are printed in the terminal, and `PAYMENTS_PROVIDER=fake` completes payments without M-Pesa. Every variable is explained on the *Configuration & Operations* page.

For phones and M-Pesa callbacks, expose the server with `ngrok http 3000` and set `TRUST_PROXY_HOPS=1`.

## The API

- Every route is under **`/api/v1`**, e.g. `POST /api/v1/auth/otp/request`. `GET /health` is at the root.
- **Swagger UI:** <http://localhost:3000/api/v1/docs> lists every route and lets you send requests. The raw document is at `/api/v1/openapi.json`. Both exist outside production only.
- Request bodies in the document are generated from the same Zod schemas the routes validate with (`src/modules/*/…Schema(s).ts`). A new route must be added to `src/modules/docs/openapiDocument.ts`; a test fails until it is.
- Sign-in: customers by SMS code, riders and admins with Google. Admin scripts may send `x-admin-key` instead.

## Running the apps

Each app reads the server's address from its own `.env.local` (ignored by git), without `/api/v1`:

```sh
EXPO_PUBLIC_API_URL=https://<your ngrok address>
```

```sh
cd mobile && npx expo start -c        # customer app
cd rider && npx expo run:android      # rider app (development build); or npx expo run:ios
```

Restart with `-c` after changing `.env.local`: Expo bakes the value in when it bundles.

## Deploying the backend

The API ships as one Docker image built from `backend/Dockerfile`, so it runs on any host that runs Docker. Today that's Railway, configured by `backend/railway.json`:

- Before each new version starts, Railway runs `npx prisma migrate deploy`. A failed migration stops the deploy and the old version keeps running.
- Railway checks `GET /health` before switching traffic to the new version.
- The server reads its port from `PORT`. On shutdown (`SIGTERM`) it finishes requests in progress and closes live connections; the apps reconnect by themselves.

Run only **one** copy of the server: live updates and the offer sweep live in the process until Redis is added.

To try the image locally:

```sh
cd backend
docker build -t gasmlangoni-api .
docker run --rm -p 3000:3000 --env-file .env \
  -e DATABASE_URL=postgresql://gasmlangoni:localdev@host.docker.internal:5432/gasmlangoni \
  gasmlangoni-api
```

Inside the container `localhost` is the container itself, so the database address points at your Mac instead. The image sets `NODE_ENV=production`, so the console SMS sender and fake payments are refused there.

Every variable to set on the host is listed on the *Configuration & Operations* page.

## Tests

```sh
cd backend
npm test                      # Vitest; the database is mocked
npx tsc --noEmit              # type check
```

GitHub Actions runs these on every pull request, type-checks both apps, and builds the Docker image and applies every migration to an empty Postgres (`.github/workflows/ci.yml`).

## Working on the code

- One branch per change, off `main`, merged through a pull request.
- Database changes go in `backend/prisma/schema.prisma` with a migration (`npx prisma migrate dev --name <change>`). Don't edit the generated client in `src/generated/prisma`.
- Validate every request body with a Zod schema and `validate(schema)`.
