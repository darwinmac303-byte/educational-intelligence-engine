# EIE — Educational Intelligence Engine

AI-powered exam preparation for Indian students: CBSE, JEE Main, JEE Advanced and NEET.

**Status:** Phase 1 (foundation). Sign-in, profiles, exam-track enrolment and the security
model work locally; practice, exams and the intelligence engine are not built yet. See
[docs/PROGRESS.md](docs/PROGRESS.md).

## Run it locally

Needs Node 22 and Docker.

```bash
npm ci
npm run db:start                      # local Supabase (database, auth, Mailpit)
npx supabase status -o env            # copy API_URL and ANON_KEY into .env.local (see .env.example)
npm run dev                           # http://localhost:3000
```

Confirmation emails go to the local Mailpit inbox (http://127.0.0.1:54324). Google sign-in needs a
Google Cloud OAuth client; put its id and secret in `supabase/.env` (see `.env.example`).

Tests: `npm test`, `npm run db:test`, `npm run test:integration`, `npm run test:e2e`.

## Docs

- Engineering instructions: [CLAUDE.md](CLAUDE.md)
- Product: [docs/PRODUCT_SPECIFICATION.md](docs/PRODUCT_SPECIFICATION.md)
- Architecture: [docs/SYSTEM_ARCHITECTURE.md](docs/SYSTEM_ARCHITECTURE.md)
- Database: [docs/DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md)
- AI: [docs/AI_ARCHITECTURE.md](docs/AI_ARCHITECTURE.md)
- Content pipeline & review: [docs/CONTENT_PIPELINE.md](docs/CONTENT_PIPELINE.md)
- Security: [docs/SECURITY.md](docs/SECURITY.md)
- Roadmap & costs: [docs/DEVELOPMENT_ROADMAP.md](docs/DEVELOPMENT_ROADMAP.md)
- Decisions: [docs/DECISIONS.md](docs/DECISIONS.md)
- Testing: [docs/TESTING.md](docs/TESTING.md)
- Progress: [docs/PROGRESS.md](docs/PROGRESS.md)
- Evaluation harness: [eval/README.md](eval/README.md)
