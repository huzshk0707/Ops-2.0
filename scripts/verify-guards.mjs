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

// A release checkout must be reproducible without floating tarball metadata.
const packages = JSON.parse(fs.readFileSync('package-lock.json', 'utf8')).packages;
for (const [name, pkg] of Object.entries(packages)) {
  if (!name) continue;
  if (!pkg.version || !/^sha512-[A-Za-z0-9+/]{86}==$/.test(pkg.integrity) ||
      !pkg.resolved?.startsWith('https://registry.npmjs.org/')) {
    throw Error('Unpinned package in lockfile: ' + name);
  }
}
assertIncludes('src/tools/managed.ts', "MANAGED_TOOLS_AVAILABLE = import.meta.env?.MODE === 'private-staging';",
  'Tool availability requires the private staging build');
assertIncludes('src/services/brainRead.ts', 'MANAGED_KNOWLEDGE_AVAILABLE = PRIVATE_STAGING_PREVIEW;',
  'Managed guidance requires the private preview');
assertIncludes('src/services/supabaseClient.ts', "import.meta.env?.MODE === 'private-staging' &&",
  'Private preview requires staging mode');
assertIncludes('src/services/supabaseClient.ts', "__OAKTOWN_PRIVATE_PREVIEW__ === true;",
  'Private preview requires explicit launcher opt-in');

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

// 5. Phase 1C SQL candidates must exist outside auto-deploy supabase/migrations/ with zero placeholders
assertDirEmptyOrMissing(
  'supabase/migrations',
  'Phase 1C-A.1 must not place unapproved SQL candidates in auto-deploy supabase/migrations/',
);
const requiredSqlCandidates = [
  'docs/sql/phase1c-candidate/00_preflight_readonly_checks.sql',
  'docs/sql/phase1c-candidate/01_staging_phase1c_reviewed_execution_candidate.sql',
  'docs/sql/phase1c-candidate/02_rollback_pre_writes_restore_stub.sql',
  'docs/sql/phase1c-candidate/03_revoke_post_writes_preserve_history.sql',
  'docs/sql/phase1c-candidate/99_disposable_ci_baseline_readonly_foundation.sql',
];
const forbiddenPlaceholderPatterns = [
  /Copy\s+.*\s+verbatim/i,
  /Port\s+.*\s+from/i,
  /\bTODO\b/,
  /\bTBD\b/,
  /PLACEHOLDER/i,
];
for (const sqlPath of requiredSqlCandidates) {
  const full = path.resolve(process.cwd(), sqlPath);
  if (!fs.existsSync(full)) {
    console.error(`GUARD FAILED: Missing required Phase 1C SQL candidate ${sqlPath}`);
    process.exit(1);
  }
  const sql = fs.readFileSync(full, 'utf8');
  if (sql.trim().length < 200) {
    console.error(`GUARD FAILED: SQL candidate ${sqlPath} is unexpectedly short/incomplete.`);
    process.exit(1);
  }
  for (const pat of forbiddenPlaceholderPatterns) {
    if (pat.test(sql)) {
      console.error(`GUARD FAILED: Forbidden placeholder pattern (${pat}) found in ${sqlPath}`);
      process.exit(1);
    }
  }
}

// 6. Disposable Postgres CI harness must fail closed against any remote/Staging/Production database
assertIncludes(
  'scripts/verify-sql-disposable.mjs',
  "parsed.pathname !== '/oaktown_disposable_ci'",
  'Disposable SQL verifier must pin database name to /oaktown_disposable_ci',
);
assertIncludes(
  'scripts/verify-sql-disposable.mjs',
  'supabase.co',
  'Disposable SQL verifier must explicitly reject supabase.co hosts',
);
assertIncludes(
  'scripts/verify-sql-disposable.mjs',
  'plfzlbuoqqxfckslfrev',
  'Disposable SQL verifier must explicitly reject Staging project ref',
);
assertIncludes(
  'scripts/verify-sql-disposable.mjs',
  'wjdzaexhhjsjtdgxivyw',
  'Disposable SQL verifier must explicitly reject Production project ref',
);

console.log(
  'Guards verified: Live disabled + Staging pinned to plfzlbuoqqxfckslfrev + Staging Write-Test OFF by default + public/assets/aistudio clean + CI/Pages guards locked + executable Phase 1C SQL candidates & disposable Postgres guard verified.',
);
