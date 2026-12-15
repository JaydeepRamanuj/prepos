# Decisions

Why PrepOS is built the way it is. One entry per decision: context, options considered, what we chose, and the trade-off we accepted. Add a new entry (next number) when you make a decision someone could reasonably question later; if a decision is reversed, mark the old entry **Superseded by D-xx** instead of deleting it.

---

## D-01 Content as Markdown files in the repo

**Context.** ~450 questions, each with several long sections and lots of code. Content changes only when we write more; no one edits it from a UI.

**Options.**
- TypeScript objects (`questions.ts`) — typed, but code inside template literals needs escaping and long prose in TS is miserable to write and review.
- A CMS or database (Firestore, Sanity, Notion) — editing UI, but adds a service, network calls, auth for editors, and content leaves git.
- MDX — components inside content, but heavier tooling and authors can break pages with JSX.
- **Markdown files with YAML frontmatter and fixed `##` sections.** ✅

**Decision.** One file per question at `content/<track>/<chapter>/NN-slug.md`, parsed by `src/lib/content/parse.ts`. Track and chapter metadata in `content/<track>/meta.json`.

**Trade-off.** No type checking of content at write time — covered by `npm run validate`, which enforces frontmatter, section names and clue rules. Content is versioned and diffable, and agents can write it easily.

## D-02 Fully static site; Cache Components off

**Context.** Next.js 16 starters enable `cacheComponents` and `partialPrefetching`. Our content only changes on deploy, and all personal data is client-side.

**Options.**
- Cache Components with `use cache` — powerful for mixed static/dynamic pages, but extra concepts and rules we don't need.
- Static export (`output: 'export'`) — no server at all, but loses the route handler for the search index and some Next conveniences on Vercel.
- **Classic static generation:** `generateStaticParams` + `dynamicParams = false`. ✅

**Decision.** Every route is pre-rendered at build time. Cache Components and Partial Prefetching are turned off in `next.config.ts`.

**Trade-off.** Adding content needs a rebuild (a git push on Vercel). No server compute per request, instant pages, nothing to cache-invalidate.

## D-03 Markdown rendered to HTML on the server at build time

**Context.** Explanations are code-heavy; syntax highlighting must look good in light and dark mode without shipping a highlighter to phones.

**Options.**
- Client-side rendering (react-markdown + Prism in the browser) — bigger JS bundle, slower on mobile.
- **unified → remark-gfm → rehype-pretty-code (Shiki, dual theme) → HTML string at build time.** ✅

**Decision.** `src/lib/content/markdown.ts` (server-only) renders each section to HTML; the `Prose` component injects it. Shiki emits both light and dark colors as CSS variables, switched by the `.dark` class.

**Trade-off.** `dangerouslySetInnerHTML` — acceptable only because content is authored in-repo and trusted. Never render user-submitted text this way.

## D-04 Question identity and progress keys

**Context.** Progress must point at questions in a way that survives reordering.

**Decision.** Question id = `<track>/<slug>`, slug taken from the filename without its `NN-` prefix. Reordering (changing `NN`) or moving a question between chapters of the same track keeps the id. Progress keys use `toKey(id)` = `track__slug` because `/` is awkward in Firestore field paths.

**Trade-off.** Renaming a slug or moving a question to another track orphans existing progress for it. Avoid renames once published; if unavoidable, write a small migration.

## D-05 Progress: Zustand + localStorage, synced to one Firestore document per user

**Context.** Mostly one user, possibly more later. Data per user is small: solved/revise/bookmark flags, chapter completion, notes. Must work offline-ish and without an account.

**Options.**
- Firestore subcollections (one doc per question) — scales to huge data, but many reads/writes and more complex sync.
- Server-side API + database — needs a backend we don't want.
- **Client-only: Zustand store persisted to localStorage, mirrored to `users/{uid}` in Firestore when signed in.** ✅

**Decision.** `src/lib/progress/store.ts` holds maps of key → timestamp (`solved`, `revise`, `bookmarks`, `chapters`) and `notes`. `sync.tsx` on sign-in merges local into remote (union, later timestamp wins; longer note wins), then listens with `onSnapshot`. Each toggle writes one field with `updateDoc` + `FieldPath`. Signing out clears the device copy.

**Trade-off.** One document has a 1 MiB limit — fine for flags and moderate notes, but very long notes for hundreds of questions could approach it; move notes to a subcollection if that happens. Union merge means "unsolve on an offline device" can be undone by the other device's copy — acceptable for this data.

## D-06 Firebase is optional at runtime

**Decision.** `firebaseEnabled` is false when `NEXT_PUBLIC_FIREBASE_*` env vars are missing; the app then hides sign-in and keeps progress on the device. Access control is entirely Firestore rules (`firestore.rules`): a user can read/write only `users/{their uid}`.

**Trade-off.** Web config values are public by design; security depends on rules being deployed. Rules must be published in the Firebase console whenever they change.

## D-07 No personal data in server-rendered HTML

**Context.** Pages are static and shared by everyone; progress lives in the browser. Rendering progress during hydration would cause mismatches.

**Decision.** Components read progress through `useProgress((s) => s.hydrated && …)`. Server HTML and the first client render always show the "empty" state; real progress appears after the persisted store rehydrates.

**Trade-off.** A brief flash of empty progress on first load. Accepted for correctness and simplicity.

## D-08 Google sign-in with a popup, redirect as fallback

**Decision.** `signInWithPopup`, falling back to `signInWithRedirect` only when the popup is blocked. Popup avoids redirect issues with third-party storage partitioning on some mobile browsers.

**Trade-off.** Popups can be blocked; the fallback covers it. The Vercel domain must be added to Firebase Auth's authorized domains.

## D-09 Search index served as a static JSON route

**Context.** Search, Saved and Mock need titles and metadata for every question on the client; pages shouldn't each embed the whole index.

**Decision.** `/search-index.json` (route handler with `dynamic = "force-static"`) is generated at build time and fetched lazily, once, by `loadIndex()` in `components/search.tsx`. Filtering uses cmdk's built-in matcher.

**Trade-off.** One extra request the first time search opens. At ~450 questions the index is small; revisit (e.g. a proper search library) only if search quality becomes a problem.

## D-10 Answer hidden by default, with a reading-mode preference

**Context.** The owner's goal is recall: knowing concepts but forgetting implementation details. Active recall needs an attempt before seeing the answer, but reading on a phone should also be quick.

**Decision.** `AnswerGate` hides the answer until "Reveal answer"; a persisted `autoReveal` preference ("Always show answers") turns it into reading mode. Mock rounds always hide answers. Hard/advanced questions have 2–3 progressive clues.

## D-11 Design: "study notebook" visual identity

**Decision.** Cool paper and ink-blue palette with a highlighter-yellow accent used sparingly (answer reveal, revise state, `.hl-mark`). Literata (designed for long on-screen reading) for headings and content, Instrument Sans for UI, JetBrains Mono for code. Difficulty as 1–4 filled pips plus a label, so it reads without color. Mobile-first with a bottom nav and ~720px reading width. Tokens live in `globals.css`.

**Trade-off.** Serif body text is a deliberate choice for long reading sessions; UI chrome stays sans for density.

## D-12 Self-hosted fonts

**Decision.** `@fontsource-variable/*` packages imported in `globals.css` instead of `next/font/google`.

**Why.** Builds don't depend on reaching Google Fonts (the build sandbox couldn't), and fonts are served from our own domain.

**Trade-off.** We lose `next/font`'s automatic size-adjust fallback metrics, so there can be slight layout shift while fonts load.

## D-13 No ESLint, Husky or tests

**Context.** Owner's explicit choice for speed on a personal project.

**Decision.** Quality gates are `npm run build` (TypeScript strict + Next build) for code and `npm run validate` for content.

**Trade-off.** Regressions are caught by building and by using the app. Revisit if the app gains other users or contributors.

## D-14 Content written track by track, not with many parallel agents

**Context.** The first content pass ran 14 parallel subagents and exhausted the owner's usage limit within a couple of hours, leaving tracks half-finished.

**Decision.** Write one track (or chapter) at a time, checking quality before moving on. If delegation is needed, use one mid-tier (Sonnet) subagent at a time.

**Trade-off.** Slower total throughput; predictable usage and better review of each batch.

## D-15 Controls from shadcn/ui on Radix, restyled with the notebook tokens

**Context.** Controls were hand-rolled per screen: native `<select>` menus (unstyled in some browsers), a custom search overlay with a focus box around its input, checkboxes styled with `accent-color`, and a dozen button and chip variants with different radii and heights. Accessibility (focus, keyboard, `aria-pressed`, dialog focus trap) was re-implemented each time, and sometimes missing.

**Decision.** Adopt the shadcn/ui pattern: source-owned components in `src/components/ui/` built on Radix primitives and `class-variance-authority`, configured by `components.json`. `globals.css` defines shadcn's semantic names (`--background`, `--primary`, `--muted`, `--accent`, …) as aliases of the notebook palette, so one token change restyles every control in both themes. Components use semantic classes (`bg-primary`, `bg-accent`, `text-muted-foreground`) and never hardcoded colors. Brand-specific roles stay as named tokens (`bg-hl`, `text-good`, `text-lv-hard`).

**Trade-off.** More dependencies (Radix packages, CVA) and a larger component surface to maintain. In return, native-quality keyboard and screen-reader behavior comes from Radix, and the look stays in one place. The components are copied into the repo, so they can be edited freely rather than upgraded through a package.

## D-16 Judging runs in GitHub Actions on the owner's Claude subscription

**Context.** The owner wants typed answers scored by Claude with written feedback. There is no Anthropic API key and no wish to pay per token; the owner already has a Claude subscription. The repo is public, so Actions minutes are free but logs are public.

**Options.**
- Anthropic API called from a Vercel route — simplest, but needs an API key and per-token billing.
- Scheduled tasks on the owner's Claude account — no key, but each task shows up in the sidebar and the schedule, not a click, decides when it runs.
- Owner's own machine only ("judge my queue" in local Claude Code) — free and simple, but never works from a phone.
- **A `workflow_dispatch` GitHub Action that runs `claude -p` with the subscription's OAuth token (`CLAUDE_CODE_OAUTH_TOKEN` from `claude setup-token`), triggered by the app.** ✅

**Decision.** The app dispatches `.github/workflows/judge.yml`; the job runs the Claude Code CLI directly (not `claude-code-action`) so we control exactly what is logged, with only the two prepos MCP tools. Claude reads queued answers and saves verdicts through the MCP server; the app watches Firestore. The same MCP server also works from the owner's own Claude Code as a manual path. Full design in `docs/JUDGE_SPEC.md`.

**Trade-off.** Judging takes a minute or more (runner start, CLI install) instead of seconds, and uses the subscription's usage window, so a failed or rejected run still costs quota. `--bare` cannot be used (it ignores the OAuth token), so the job loads the repo's `.claude/` config. Logs are public, so the workflow prints counts only and writes model output to a file that is never uploaded.

## D-17 The first server-side code: route handlers and the Admin SDK

**Context.** D-02 made every route static and D-05 kept all data client-side behind Firestore rules. Judging needs code that runs on request: verify who is calling, claim and write attempts the client may not change, and start a workflow with a secret token.

**Options.**
- Firebase Cloud Functions — separate deploy target and tooling.
- A separate backend service — more to host.
- **Next.js route handlers on Vercel using `firebase-admin`.** ✅

**Decision.** Three routes under `src/app/api/` (`/api/mcp`, `/api/judge/trigger`, `/api/judge/run-failed`) on the Node.js runtime. Every page stays statically generated (D-02 still holds); only these routes run per request. Server modules import `server-only` and read secrets from Vercel env vars. The client may only create `queued` attempts; every status change and verdict is written by the server (Admin SDK bypasses rules).

**Trade-off.** The app now has secrets, a service account and an attack surface it did not have. Mitigations: a dedicated least-privilege service account, constant-time token comparison, request-size limits, owner-only checks on the server as well as in the rules, and no secrets in the client bundle. Judge data lives in subcollections so the progress document (D-05, 1 MiB) is untouched.

## D-18 Verdicts stored as sanitized HTML; the overall score is computed by the server

**Context.** Claude's feedback is Markdown with code blocks. D-03 allows `dangerouslySetInnerHTML` only for trusted, in-repo content and says never to render user-submitted text that way. Model output derived from user text is not trusted, and models can be wrong at arithmetic.

**Options.**
- Store Markdown and render it in the browser — ships a renderer to the client and renders untrusted text there.
- Store raw model HTML — an injection risk.
- **Render on the server when saving, with the existing unified pipeline plus `rehype-sanitize`, and store only the sanitized HTML.** ✅

**Decision.** `save_verdicts` converts each field to HTML (sanitize first, then syntax-highlight; no images; http(s) links only) and stores the result; the UI never renders raw model output, and the user's own answer is shown as plain text. Claude supplies four integer scores (1–5); the server computes the weighted overall (35/25/20/20, integer maths, one decimal) and the label, so the numbers are consistent and cannot be prompt-steered. Mock-round averages are computed the same way.

**Trade-off.** A fixed rubric version is baked into stored verdicts (`rubricVersion`); changing weights later means old and new scores differ. HTML in documents is larger than Markdown. Sanitizer rules must be tested whenever the schema changes.

## D-19 Judging is owner-only; everyone else gets a copy-prompt fallback without the reference answer

**Context.** The judge spends the owner's subscription and writes to the owner's database. Others can sign in to PrepOS, but cannot be allowed to trigger runs. Showing them a useless disabled box would be poor, but giving them the reference answer to paste would spoil the practice.

**Options.**
- Let any signed-in user judge — spends the owner's quota, opens the trigger to abuse.
- Hide the feature from everyone but the owner — simple, but no value for other users.
- **Owner-only trigger and storage, with a copy-prompt fallback for signed-out and non-owner users.** ✅

**Decision.** The owner is identified by `JUDGE_OWNER_UID` on the server (the token's uid must match) and by the same uid in the Firestore rules. `NEXT_PUBLIC_JUDGE_OWNER_UID` only decides which buttons the UI shows. Other users get **Copy prompt for Claude** and **Open in Claude** (`claude.ai/new?q=`, copy-only when the URL is too long). The prompt contains the question, their answer and the rubric, and **never the reference answer**; nothing is saved. The whole feature is hidden when Firebase or the judge env vars are missing (D-06).

**Trade-off.** Fallback feedback comes from Claude's own knowledge without the reference, so it can be less aligned with the app's content. The owner uid appears in the rules text and a public env var; a uid is an identifier, not a secret.
