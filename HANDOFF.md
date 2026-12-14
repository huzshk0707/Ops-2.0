# Phase 6B · Active claim · Codex · phase6b/live-data-compatibility

**NEXT STEP** — Verify in-place compatibility against fictional V1 from #10 at 1b271cc9443ea4bca23270070462ced1b4b97fb3. Locked vault, no live access.

# Phase 6A · reconciliation and Secure Records

Codex · 2026-12-14 · claim released · `phase6a/reconciliation-secure-records` stacked on [PR #9](https://github.com/huzshk0707/Ops-2.0/pull/9) at `5611edb7d6d738436df466b1ab2616217c4b47b1`. Implementation `a922d4d8ac24ae39bb760c04d1e158baf1973cfc` with component resolution fix `ae44db48a1d11c5fae8a839a89066127af15692a` and verified bundle guards `d721e89ad64df7676fb50a11d02c0b786e390e54`. [Assignment](https://github.com/huzshk0707/Ops-2.0/blob/9c9337cd24947730d8ea948dd5fc1df1cda5d7db/builder-prompts/phase-6a-reconciliation-secure-records.md) · [Previous handoff](https://github.com/huzshk0707/Ops-2.0/blob/5611edb7d6d738436df466b1ab2616217c4b47b1/HANDOFF.md)

**NEXT STEP** — Review [Phase 6A development](docs/PHASE6A.md) and retain the [one private acceptance shift](docs/PHASE5-ACCEPTANCE.md) pending access verification.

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
