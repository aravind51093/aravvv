# Calendar

A single-user web calendar with month, week, and day views, recurring events, and persistent storage. See `.kiro/specs/calendar/` for requirements, design, and tasks.

## Stack

| Area | Choice |
| --- | --- |
| Language | TypeScript (strict) on Node.js 20+ |
| HTTP API | Express |
| Storage | SQLite via better-sqlite3 (parameterized queries only) |
| Time zones | Luxon (times stored in UTC, displayed in the configured zone) |
| UI | React single-page app built with Vite |
| Unit and integration tests | Vitest (supertest for API tests) |
| Property-based tests | fast-check |
| Lint | ESLint with typescript-eslint |

## Layout

- `server/`: API, services, recurrence expansion, persistence
- `web/`: React UI

## Scripts

Run from the repository root after `npm install`:

- `npm run lint`: ESLint across the repository
- `npm run typecheck`: TypeScript check for `server` and `web`
- `npm test`: Vitest in both workspaces
- `npm run build`: build both workspaces
- `npm run dev -w server` / `npm run dev -w web`: start dev servers
