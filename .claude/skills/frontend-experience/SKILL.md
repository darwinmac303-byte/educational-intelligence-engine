---
name: frontend-experience
description: Building and testing EIE student-facing pages - App Router pages, components, mobile-first Tailwind, accessibility (keyboard, labels, contrast), honest empty states, the ads placement rules, and Playwright E2E on mobile and desktop. Use for any UI work or student-experience testing.
---

# Frontend and student experience

## Building a page

- Pages in `src/app/**/page.tsx` are server components by default; they call
  the service layer and pass plain data to components. Components in
  `src/components/` never import `@/server/*` (ESLint enforces this).
- Mobile first: design for ~360 px wide, then add `sm:`/`md:` variants.
- Semantic HTML: one `h1`, landmarks, `<button>` for actions, `<a>` for
  navigation, labelled form controls, visible focus styles, WCAG AA contrast.
- Every async view has loading, error and empty states. Empty analytics say
  so plainly ("Not enough attempts yet"); never show placeholder or invented
  numbers (CLAUDE.md §5.3).
- Track separation is visible: never show a CBSE pattern, marking or difficulty
  on a JEE/NEET screen or vice versa.
- AI-generated or synthetic questions are never labelled as official exam
  questions; show the origin label from `docs/CONTENT_PIPELINE.md` §1.
- Ads: none in lessons, practice, tutor, before full-length mocks or during any
  exam; only on dashboard and curriculum browsing, behind the feature flag and
  global kill switch (PRODUCT_SPECIFICATION §4.8).

## Testing

```bash
npm run build && npm run test:e2e          # needs the local stack and .env.local
npx playwright test e2e/practice.spec.ts --project=mobile   # one spec, one viewport (mobile | desktop)
```

- Specs live in `e2e/`; `playwright.config.ts` runs mobile and desktop projects.
- Cover the journey, not the implementation: sign in, browse, practice, submit,
  see results. Use role/label locators (`getByRole`, `getByLabel`), which also
  checks accessibility names.
- For randomised content, assert on invariants (as `practice.spec.ts` does),
  not on one specific question.
- Add an E2E assertion whenever a rule is user-visible (no ads on exam routes,
  empty state wording, answer keys hidden during an attempt).
- Keyboard pass: every flow you add must be completable with Tab/Enter/Space.

For an independent check, delegate to the `e2e-tester` agent with the routes
that changed.
