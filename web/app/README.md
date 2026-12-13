This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Local PostgreSQL and authentication

Copy `.env.example` to `.env`. Replace the administrator and application
password placeholders with two different local passwords. Use the same
application password in `DATABASE_URL`, percent-encoding it there if needed.
Set `NEXT_PUBLIC_YANDEX_MAPS_API_KEY` in the same `.env` to enable the map.
Set `SHADOW_DATABASE_URL` to the separate `questcity_shadow` database, generate
a random 32-byte `AUTH_SECRET`, and choose a local `SEED_EMAIL` and
`SEED_PASSWORD`. Never commit the actual credentials.

Start PostgreSQL from this directory:

```sh
docker compose up -d --wait
```

Compose binds PostgreSQL to `127.0.0.1:5432` and initializes the
`questcity` database with the non-administrative owner `questcity_app`.
Initialization runs only on a fresh Docker data volume. For an existing
volume, changing the local variables alone does not change PostgreSQL passwords.
On a Lab 5 volume without the shadow database, create it once as the local
administrator (without granting CREATEDB to the application role):

```sh
docker compose exec postgres psql -U postgres -d postgres -c 'CREATE DATABASE questcity_shadow OWNER questcity_app'
```

Then prepare the application:

```sh
npm ci
npm run prisma:validate
npm run db:migrate
npm run prisma:generate
npm run db:seed
npm run db:check
```

The migration creates User, Quest and FavoriteQuest. Run `npm run db:status`
to check migration history and `npm run db:studio` to inspect data locally.

## Gallery API and browser tests

| Request | Success response | Errors |
| --- | --- | --- |
| GET /api/quests | 200 `{ quests: QuestDTO[] }` | 500 |
| GET /api/auth/me | 200 `{ user: UserDTO \| null }` | 500 |
| POST /api/auth/register | 201 `{ user: UserDTO }` | 400, 409, 500 |
| POST /api/auth/login | 200 `{ user: UserDTO }` | 400, 401, 500 |
| POST /api/auth/logout | 200 `{ ok: true }` | |
| POST /api/favorites/:slug | 201 `{ favorite: true }` | 401, 404, 500 |
| DELETE /api/favorites/:slug | 200 `{ deleted: number }` | 401, 404, 500 |

`/quests` combines the gallery, map and catalog. `/gallery` redirects to it.
`UserDTO` contains id, name and email. `QuestDTO` contains the ID, slug,
card fields, numeric coordinates and the current user's `isFavorite`.
Pass `?slug=midnight-archive` to load the favorite state for a quest detail page.

With the migrated and seeded local database running:

```sh
npx playwright install chromium
npm run test:unit
npm run build
npm run test:e2e
```

The unit tests run without PostgreSQL. Playwright starts the production build
on port 3107 and deletes its uniquely named test account after the scenario.
