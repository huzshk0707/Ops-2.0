# Phase 6C · Codex · active claim · phase6c/financial-schedule

**NEXT STEP** — Build synthetic-only Financial Schedule and Property Profile on accepted #11 at 8294581445568b50b51c48f88d68482849632c10. No activation.

# Phase 6B · In-place V1 compatibility

Codex · 2026-12-14 · claim released · [draft #11](https://github.com/huzshk0707/Ops-2.0/pull/11) · `phase6b/live-data-compatibility` on [#10](https://github.com/huzshk0707/Ops-2.0/pull/10) at `1b271cc9443ea4bca23270070462ced1b4b97fb3`. Verified implementation `b90512670ac38f20e3529e0f557397b715d76537`. [Registry](https://github.com/huzshk0707/Ops-2.0/blob/d142f2479a28733d14709123248b21c389f20ff6/builder-prompts/phase-6b-live-data-compatibility.md) · [Previous handoff](https://github.com/huzshk0707/Ops-2.0/blob/1b271cc9443ea4bca23270070462ced1b4b97fb3/HANDOFF.md)

**NEXT STEP** — Review and accept [Phase 6B](https://github.com/huzshk0707/Ops-2.0/pull/11) before starting Phase 6C. Keep the separate [private staff acceptance shift](docs/PHASE5-ACCEPTANCE.md) pending access verification.

[Compatibility matrix, unresolved evidence and release order](docs/PHASE6B.md) · [Planner metadata statement](scripts/phase6b/catalog.sql). No remote SQL. Missing live ACL and receipt evidence keeps writes disabled. The adapter is test-only. Staff reads, task edits and archive readbacks retain tenancy IDs. No real records, managed changes, new endpoints, migration, OAuth, Brain sync, deployment or merge. Vault activation is optional and remains deferred. Full lease export remains held.

### Synthetic verification

| Command | Result |
|---|---|
| `npm run lint`, `npm run verify:guards`, `npm run build` | Passed. Existing bundle-size advisory. |
| `npm test` | 183 passed, zero failed or skipped |
| `node --import tsx scripts/private-preview.mjs --offline-check` | Passed, no listener or remote request |
| `NOTICE_V1_DIR=/tmp/v1 bash scripts/verify-scoped.sh` | PostgreSQL 17, six 6B groups passed. Native property, notice, backlog, bill, task, plan, scoped consent, concurrency and rollback controls passed. V1 disposable checkout pinned to `d1c01a334e3c0a2b2c272cedc602569ef5002522`. |
| `git diff --cached --check` | Passed |
| [Hosted implementation CI](https://github.com/huzshk0707/Ops-2.0/actions/runs/49220994352) | Both jobs passed. 183 unit and parity, 11 isolated vault and 12 scoped API tests passed with zero failures or skips. All six compatibility groups, browser regressions, PostgreSQL 16 SQL and rollback passed. |

## Historical handoff

# Phase 6A · reconciliation and Secure Records

Codex · 2026-12-14 · claim released · `phase6a/reconciliation-secure-records` stacked on [PR #9](https://github.com/huzshk0707/Ops-2.0/pull/9) at `5611edb7d6d738436df466b1ab2616217c4b47b1`. Implementation `a922d4d8ac24ae39bb760c04d1e158baf1973cfc` with component resolution fix `ae44db48a1d11c5fae8a839a89066127af15692a` and verified bundle guards `d721e89ad64df7676fb50a11d02c0b786e390e54`. [Assignment](https://github.com/huzshk0707/Ops-2.0/blob/9c9337cd24947730d8ea948dd5fc1df1cda5d7db/builder-prompts/phase-6a-reconciliation-secure-records.md) · [Previous handoff](https://github.com/huzshk0707/Ops-2.0/blob/5611edb7d6d738436df466b1ab2616217c4b47b1/HANDOFF.md)

**Previous step** — Review [Phase 6A development](docs/PHASE6A.md) and retain the [one private acceptance shift](docs/PHASE5-ACCEPTANCE.md) pending access verification.

Portfolio includes two built-in dry runs. Secure Records replaces the synthetic reveal placeholder. Only the loopback fictional lab activates the protected endpoint. The managed and standard builds stay locked. No real exports, production reads, managed changes, OAuth, Brain synchronization, deployment or merge. Skip existing installers and seeds.

## Local evidence

| Command | Result |
|---|---|
| `node --import tsx --test src/tools/{reconciliation,proposals}.test.ts` | 5 reconciliation and 5 proposal tests passed |
| `PLAYWRIGHT_EXECUTABLE_PATH=/usr/bin/chromium bash scripts/phase6a/run.sh` | 11 passed, zero skipped. PostgreSQL 16, role and scope denials, grants, sessions, audit, encryption, restore, rotation race, two browser contexts, reveal and remask |
| `npm run lint` and `npm run verify:guards` | Passed |
| `node --import tsx scripts/private-preview.mjs --offline-check` | Passed. Both release bundles separately inspected for the absence of disposable API code and prior demo values. |
| `git diff --cached --check` | Passed |

The first hosted run found a component filename collision in the standalone esbuild harness. Renamed the screen to SourceReview, guarded the build flag and added the managed vault lock to `scripts/verify-tool-boundaries.mjs`. Local invocation of `verifyBoundaries(browser, 'http://127.0.0.1:4189')` with Chromium and Vite preview passed. Offline 390 px browser checks also confirmed the private link requires sign-in and the standard screen remains locked.

See [hosted runs for this branch](https://github.com/huzshk0707/Ops-2.0/actions/workflows/ci.yml?query=branch%3Aphase6a%2Freconciliation-secure-records) for final-head regression results. Browser automation used simulated staff and a temporary wrapping service. Graphical operator acceptance, real native step-up, actual managed grants, keys and recovery, real-source evidence and production compatibility, attachments, physical print/current masters and owner approval are outstanding. Keep the source register, Brain and vault separate.
