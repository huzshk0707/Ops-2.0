# Phase 5 · private connected workday

Codex · 2026-12-14 · claim released. Branch `phase5/connected-workday` on [PR #8](https://github.com/huzshk0707/Ops-2.0/pull/8) at `df3f3b70bb04ed5db67b7566d0ce735ce61b8d92`. Verified implementation `297fafd516b18b8125f91a2f6b0e243fa9a9f074`. [Assignment](https://github.com/huzshk0707/Ops-2.0/blob/e5af3c41cba5a4279dc96cb53efe13ed06272767/builder-prompts/phase-5-connected-workday.md) · [Previous checkpoint](https://github.com/huzshk0707/Ops-2.0/blob/df3f3b70bb04ed5db67b7566d0ce735ce61b8d92/HANDOFF.md)

**NEXT STEP** — Review the private build, verify operator-only browser access and conduct [one consolidated acceptance shift](docs/PHASE5-ACCEPTANCE.md). The registry confirms the installed migrations, Editor, existing Viewers, fictional fixtures and six approved generation 1 projections. Skip all installers and seeds. Managed acceptance is blocked pending a verified private browser and native staff sessions.

The loopback launcher starts at the read-only gate and delivers the staging publishable key in the uncached page response. Only the private build can load approved staff guidance. In Portfolio, expand the SOP Rail and choose the guidance scope. Use the [single ChatGPT handoff](docs/CHATGPT-WORKDAY.md) from Capture. Staff review and approve in Ops. Park It notes in the private build last for the current session only. Keep reviewed work in task history.

## Targeted evidence

| Check | Result |
|---|---|
| `npm run verify:guards`, `npm run lint`, `git diff --check` | Passed |
| `node --import tsx --test src/tools/proposals.test.ts src/services/brainRead.test.ts` | 10 passed, 0 failed, 0 skipped |
| `node --import tsx scripts/private-preview.mjs --offline-check` | Fictional build passed. The launcher checks all static files for the runtime key. |
| `node_modules/.bin/vite build --outDir /tmp/oak-public-connected-check --emptyOutDir` | Public build passed. Chromium showed synthetic guidance, with zero Supabase requests. |
| `node --import tsx scripts/private-preview.mjs` and the same command with `--approved-editor-test` using a fictional key | Loopback HTTP returned 200 with no-store. Wrong host, forwarded and cross-site requests returned 403. The inspected Editor output contained no key in 92 static files. |
| Temporary Playwright harness `node /tmp/test-ops-private.cjs viewer` and `node /tmp/test-ops-private.cjs editor` | Both passed using intercepted fictional Auth and data responses. Verified the read-only default, Editor opt-in, scoped SOP reads, stale suppression, prompt copy, parser and review gate, session-only notes and logout. |

Real staff retrieval, reviewed mutations, independent receipt verification, printing and end-to-end EOD evidence belong to the operator cycle. Backend changes, OAuth, Brain publication or synchronization, deployment, merges and production access were outside this work.
