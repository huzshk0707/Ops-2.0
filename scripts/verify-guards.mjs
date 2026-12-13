import fs from 'node:fs';
import path from 'node:path';

function assertIncludes(filePath, expected, label) {
  const full = path.resolve(process.cwd(), filePath);
  if (!fs.existsSync(full)) {
    console.error(`GUARD FAILED: Missing required file ${filePath}`);
    process.exit(1);
  }
  const content = fs.readFileSync(full, 'utf8');
  if (!content.includes(expected)) {
    console.error(`GUARD FAILED: ${label} (expected "${expected}" in ${filePath})`);
    process.exit(1);
  }
}

function assertDirEmptyOrMissing(dirPath, label) {
  const full = path.resolve(process.cwd(), dirPath);
  if (!fs.existsSync(full)) return;
  const entries = fs.readdirSync(full).filter((name) => !name.startsWith('.'));
  if (entries.length > 0) {
    console.error(`GUARD FAILED: ${label} — found forbidden files in ${dirPath}: ${entries.join(', ')}`);
    process.exit(1);
  }
}

// 1. Live Operations hard-disabled
assertIncludes(
  'src/domain/v1Parity.ts',
  'export const LIVE_OPERATIONS_ENABLED = false;',
  'Live Operations must remain hard-disabled',
);

// 2. Staging project ref strictly pinned & Write-Test OFF by default
assertIncludes(
  'src/services/supabaseClient.ts',
  "ALLOWED_STAGING_PROJECT_REF = 'plfzlbuoqqxfckslfrev'",
  'Staging project ref must stay strictly pinned to plfzlbuoqqxfckslfrev',
);
assertIncludes(
  'src/services/supabaseClient.ts',
  'export const STAGING_WRITE_TEST_DEFAULT_ENABLED = false;',
  'Staging Write-Test mode must default to OFF',
);

// 3. No uploaded internal builder prompts in public/ or dist/
assertDirEmptyOrMissing(
  'public/assets/aistudio',
  'Uploaded internal builder prompts must not exist in public/assets/aistudio',
);
assertDirEmptyOrMissing(
  'dist/assets/aistudio',
  'Uploaded internal builder prompts must not be published in dist/assets/aistudio',
);

// 4. CI and Pages workflows must keep Live & Staging Write-Test OFF
for (const wf of ['.github/workflows/ci.yml', '.github/workflows/pages-preview.yml']) {
  assertIncludes(wf, "VITE_SUPABASE_LIVE_ENABLED: 'false'", `${wf} must keep LIVE_ENABLED false`);
  assertIncludes(
    wf,
    "VITE_SUPABASE_STAGING_WRITE_TEST_ENABLED: 'false'",
    `${wf} must keep STAGING_WRITE_TEST_ENABLED false`,
  );
  assertIncludes(wf, "OAKTOWN_BRAIN_SYNC_ACTIVE: 'false'", `${wf} must keep Brain sync inactive`);
}

console.log(
  'Guards verified: Live disabled + Staging pinned to plfzlbuoqqxfckslfrev + Staging Write-Test OFF by default + public/assets/aistudio clean + CI/Pages guards locked.',
);
