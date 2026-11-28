# Contributing to Lantern

Thanks for helping. Lantern is a Next.js 16 app (App Router) with MongoDB Atlas, the Vercel AI
SDK and on-device voice models. The README covers setup; this file covers the workflow.

## Before you open a pull request

```bash
npm run lint
npm run typecheck   # next typegen + tsc --noEmit
npm test
npm run build
```

CI runs the same four checks on every push and pull request.

## Conventions

- **Every LLM call goes through `runText`** (`lib/ai/generate.ts`) or the agent loop, so usage is
  metered and rate-limited keys are respected. Don't call provider SDKs directly.
- **Every database query is scoped by `userId`.** There is no row-level security in MongoDB; the
  query is the guard. Collections and indexes live in `lib/server/db.ts`.
- **Pure logic stays pure.** Scoring, parsing, caption timing and similar helpers take plain data
  and have no database access, so they can be tested in `tests/` without a database.
- **New API routes** use `RouteContext<"/api/...">`. Run `npx next typegen` after adding one, or
  the type-check fails.
- **Agent skills** are Markdown files in `lib/ai/skills/` with `name` and `description` front
  matter. The agent sees the index and loads a skill when it needs it.
- Keep changes small and focused, and match the style of the surrounding code.

## Tests

Tests use Node's built-in runner through tsx (`tests/*.test.ts`). `tests/setup.cjs` stubs
`server-only` so server modules can be imported. Add a test next to any pure helper you change.
When fixing a bug, add a test that fails without the fix first.

Run one file while you work:

```bash
npx tsx --require ./tests/setup.cjs --test tests/quiz.test.ts
```

Code that calls Canvas or another HTTP API can be tested by replacing `globalThis.fetch` for the
test (see `tests/canvas.test.ts`); restore it afterwards.

## Commit messages

Use [Conventional Commits](https://www.conventionalcommits.org/): `feat(feed): …`,
`fix(video): …`, `docs: …`, `test: …`, `chore: …`. Say why in the body when it isn't obvious.

## Reporting bugs

Use **Report an issue** in the app (it fills in your version and browser), or open a GitHub
issue with the steps to reproduce. Never paste API keys or your `.env.local`.
