# Nimbus

One workspace for class, training, and the rest of your week.

Nimbus is Daniel’s personal command center — schedule, university coursework,
training logs, reading, notes, and daily briefing in one place.

## Stack

- Next.js App Router
- Native Nimbus auth (httpOnly sessions on Neon)
- Neon (users, sync, calendar, notes, feedback)
- Vercel

## Development

```bash
pnpm install
pnpm dev
```

Set `DATABASE_URL`, `NIMBUS_ADMIN_EMAIL`, and `NIMBUS_ADMIN_PASSWORD` (see
`CURSOR FILES/.env.example`). The first boot creates the admin account when none
exists.

Open `http://localhost:3000`.

## Validation

```bash
pnpm check
pnpm build
```

## Production

Live: [https://nimbus-ops.vercel.app/](https://nimbus-ops.vercel.app/)

Architecture notes live in [`CURSOR FILES/ARCHITECTURE.md`](./CURSOR%20FILES/ARCHITECTURE.md).
