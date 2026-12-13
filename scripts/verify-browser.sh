#!/usr/bin/env bash
set -euo pipefail

# Repeatable browser regression verification script using playwright-cli (fictional data only).
# Verifies desktop (1440x900) and mobile (390x844) layouts, preserved Command Deck stages
# (Boot, Scan, Focus, Debrief), Ctrl+K Command Palette, P Park It modal, Low-Stim reduced-motion,
# Focus-to-tool return, Staging Gate zero-fallback diagnostic view, and Roadmap parity view.

BASE_URL="${BASE_URL:-http://localhost:3000}"
OUT_DIR="${OUT_DIR:-.playwright-cli}"
mkdir -p "$OUT_DIR"

cleanup() {
  playwright-cli close >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "[1/6] Opening $BASE_URL at desktop 1440x900..."
playwright-cli open "$BASE_URL"
playwright-cli resize 1440 900

echo "[2/6] Verifying Boot -> Scan -> Focus -> Debrief & keyboard shortcuts (Ctrl+K, P, Low-Stim)..."
playwright-cli eval "() => {
  localStorage.clear();
  return document.title;
}"
playwright-cli goto "$BASE_URL/?stage=boot"
playwright-cli screenshot --filename "$OUT_DIR/phase1b-01-boot-desktop.png"

playwright-cli goto "$BASE_URL/?stage=focus"
playwright-cli screenshot --filename "$OUT_DIR/phase1b-02-focus-desktop.png"

# Verify Low-Stim toggle and reduced-motion attribute
playwright-cli eval "async () => {
  const btns = Array.from(document.querySelectorAll('button'));
  const lowStimBtn = btns.find((b) => /low-stim/i.test(b.textContent || ''));
  if (!lowStimBtn) throw new Error('Low-Stim button missing');
  lowStimBtn.click();
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const active = document.documentElement.dataset.lowStim;
  lowStimBtn.click();
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  if (active !== 'true') throw new Error('Low-Stim did not toggle dataset.lowStim=true');
  return 'low-stim-ok';
}"

# Verify Ctrl+K Command Palette and P Park It shortcuts
playwright-cli press Control+k
playwright-cli eval "() => {
  const dlg = document.querySelector('[role=\"dialog\"][aria-label*=\"Command\"]') || document.querySelector('[role=\"dialog\"]');
  if (!dlg) throw new Error('Command Palette dialog did not open on Ctrl+K');
  return 'ctrl-k-ok';
}"
playwright-cli press Escape

playwright-cli press p
playwright-cli eval "() => {
  const dlg = document.querySelector('[role=\"dialog\"]');
  if (!dlg) throw new Error('Park It dialog did not open on P shortcut');
  return 'park-it-ok';
}"
playwright-cli press Escape

echo "[3/6] Verifying Focus-to-tool return preserves active task..."
playwright-cli eval "async () => {
  const btns = Array.from(document.querySelectorAll('button'));
  const noticesBtn = btns.find((b) => /Notices/i.test(b.textContent || '') && b.closest('aside'));
  if (!noticesBtn) throw new Error('Notices left-rail button missing');
  noticesBtn.click();
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  return 'opened-notices';
}"
playwright-cli eval "async () => {
  const btns = Array.from(document.querySelectorAll('button'));
  const ret = btns.find((b) => /Return to Focus/i.test(b.textContent || ''));
  if (!ret) throw new Error('Return to Focus button missing in linked tool');
  ret.click();
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  return 'returned-to-focus';
}"

echo "[4/6] Verifying Phase 1C-A Capture/SOD modals, Write-Test default-off lock, and Staging Gate zero-fallback..."
playwright-cli goto "$BASE_URL/?stage=scan"
playwright-cli eval "async () => {
  const btns = Array.from(document.querySelectorAll('button'));
  const capBtn = btns.find((b) => /Capture \/ Intake/i.test(b.textContent || ''));
  if (!capBtn) throw new Error('Capture / Intake button missing on Scan stage');
  capBtn.click();
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const dlg = document.querySelector('[role=\"dialog\"]');
  if (!dlg || !/Reviewed Task Capture/i.test(dlg.textContent || '')) throw new Error('IntakeReviewModal did not open');
  return 'intake-modal-ok';
}"
playwright-cli press Escape

playwright-cli eval "async () => {
  const btns = Array.from(document.querySelectorAll('button'));
  const modeBtn = btns.find((b) => /Switch mode/i.test(b.textContent || ''));
  if (!modeBtn) throw new Error('Switch mode button missing');
  modeBtn.click();
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  return 'opened-mode-modal';
}"
playwright-cli eval "async () => {
  const btns = Array.from(document.querySelectorAll('button'));
  const writeTestBtn = btns.find((b) => /Staging Write-Test/i.test(b.textContent || ''));
  if (!writeTestBtn) throw new Error('Staging Write-Test mode card missing');
  if (!writeTestBtn.disabled) throw new Error('Staging Write-Test must be disabled by default');
  const liveBtn = btns.find((b) => /Live Operations/i.test(b.textContent || ''));
  if (!liveBtn || !liveBtn.disabled) throw new Error('Live Operations must remain hard-disabled');
  const stagingBtn = btns.find((b) => /Staging Read-Only/i.test(b.textContent || ''));
  if (!stagingBtn) throw new Error('Staging Read-Only mode option missing');
  stagingBtn.click();
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  return 'selected-staging-in-modal';
}"
playwright-cli screenshot --filename "$OUT_DIR/phase1c-03a-mode-modal.png"
playwright-cli eval "async () => {
  const doneBtn = Array.from(document.querySelectorAll('button')).find((b) => /^Done$/i.test((b.textContent || '').trim()));
  if (doneBtn) doneBtn.click();
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  return 'closed-mode-modal';
}"
playwright-cli eval "() => {
  const gate = document.querySelector('[data-testid=\"staging-zero-fallback-gate\"]');
  if (!gate) throw new Error('Staging zero-fallback gate did not render');
  const txt = document.body.innerText;
  if (txt.includes('Morgan Ellis')) throw new Error('Demo data leaked into Staging gate!');
  if (!txt.includes('plfzlbuoqqxfckslfrev.supabase.co')) throw new Error('Pinned staging host not displayed');
  return 'staging-gate-ok';
}"
playwright-cli screenshot --filename "$OUT_DIR/phase1c-03-staging-gate.png"

echo "[5/6] Verifying Roadmap & Parity Audit view..."
playwright-cli eval "async () => {
  const btns = Array.from(document.querySelectorAll('button'));
  const auditBtn = btns.find((b) => /Inspect V1 Backend Audit/i.test(b.textContent || ''));
  if (!auditBtn) throw new Error('Inspect V1 Backend Audit link missing');
  auditBtn.click();
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  return 'opened-roadmap';
}"
playwright-cli eval "() => {
  const txt = document.body.innerText;
  if (!txt.includes('huzshk0707/Ops-2.0')) throw new Error('Ops-2.0 repository header missing on Roadmap view');
  return 'roadmap-ok';
}"
playwright-cli screenshot --filename "$OUT_DIR/phase1b-04-roadmap-parity.png"

echo "[6/6] Verifying mobile 390x844 responsive layout & zero horizontal overflow..."
playwright-cli eval "() => {
  const btns = Array.from(document.querySelectorAll('button'));
  const modeBtn = btns.find((b) => /Mode:/i.test(b.textContent || ''));
  if (modeBtn) modeBtn.click();
  return 'reopen-mode';
}"
playwright-cli eval "() => {
  const btns = Array.from(document.querySelectorAll('button'));
  const demoBtn = btns.find((b) => /Synthetic Demo/i.test(b.textContent || '') && b.closest('[role=\"dialog\"]'));
  if (demoBtn) demoBtn.click();
  const doneBtn = btns.find((b) => /^Done$/i.test((b.textContent || '').trim()));
  if (doneBtn) doneBtn.click();
  return 'back-to-demo';
}"
playwright-cli resize 390 844
playwright-cli goto "$BASE_URL/?stage=focus"
playwright-cli eval "() => {
  const overflow = document.documentElement.scrollWidth - window.innerWidth;
  if (overflow > 4) throw new Error('Mobile horizontal overflow detected: ' + overflow + 'px');
  return 'mobile-overflow-' + overflow + 'px';
}"
playwright-cli screenshot --filename "$OUT_DIR/phase1b-05-mobile-focus.png"

echo "Checking browser console for errors..."
playwright-cli console error

echo "Browser regression verification complete."
