# Nimbus architecture

Nimbus is Daniel’s personal command center — a
server-rendered Next.js app with calendar, tasks, reminders, notes, and
Observatory intelligence in one workspace. Domain data stays local-first
(IndexedDB) with optional Neon cloud sync. Observatory intelligence remains a
server/cron pipeline.

## Directory responsibilities

```
app/                     Routes + API handlers
components/
  auth/                  Native session login + account control
  brand/                 Nimbus character + empty states
  dashboard/             Shell, Home, Schedule, Notes, admin Control
  intelligence/          Observatory UI
  mission-control/       Cloud sync hook
  universe/              Personal growth + university domains
lib/
  server/                Neon auth, sync, calendar, intelligence
  nimbus-character.ts    Character asset helpers
public/brand/nimbus/     Marks, logos, character kit
```

IndexedDB is scoped per user (`mission-control` for admin, `mission-control.{id}`
for members). `/api/mission/sync` keeps cloud collections aligned by `owner_id`.
