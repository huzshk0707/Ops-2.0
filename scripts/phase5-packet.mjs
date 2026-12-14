// Offline build only. Deliberately no database or network client.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const dir = 'docs/sql/phase5/';
const read = path => readFileSync(path, 'utf8');
const sha = data => createHash('sha256').update(data).digest('hex');
const manifest = read('docs/sql/phase4-candidate/SHA256SUMS');
assert.equal(sha(manifest), 'f9fe13c5a9c605f28e97c2372d2ab15d305093bc02076509c561f4759de27930');
const sources = manifest.trim().split('\n').map(line => {
  const [hash, path] = line.split('  ');
  const sql = read(path);
  assert.equal(sha(sql), hash, path);
  return {path, hash, sql};
});
assert.equal(sources.length, 14);
const groups = [
  ['01_required.sql', [1,2,3,4,5,6], 'install'],
  ['02_revoke.sql', [7,8,9,10], 'revoke'],
];
const header = '-- STAGING plfzlbuoqqxfckslfrev ONLY. Separate authorization required. One statement. Never replay.\n';
const files = ['00_catalog.sql'];
for (const [filename, indexes, action] of groups) {
  const blocks = indexes.map(i => {
    const {path, hash, sql} = sources[i];
    const bare = i === 9; // The renewal revoke is already a single statement.
    for (const edge of ['begin;', 'commit;'])
      assert.equal(sql.split('\n').filter(line => line === edge).length, bare ? 0 : 1);
    const body = sql.replace(/^begin;\n/m,'').replace(/^commit;\n/m,'');
    assert.doesNotMatch(body, /\$oa5\$|\$unit\$|^\s*(?:commit|rollback|begin)\s*;/im);
    return `-- ${path}  SHA-256 ${hash}\nexecute $unit$\n${body}$unit$;`;
  });
  const template = read(dir + action + '.sql.in');
  assert.equal(template.split('-- INSERT UNITS').length,2);
  const output = header + template.replace('-- INSERT UNITS', () => blocks.join('\n'));
  assert.equal(output.split('$oa5$').length, 3);
  if (process.argv[2] === '--generate') writeFileSync(dir+filename,output);
  else assert.equal(sha(read(dir+filename)), sha(output), filename);
  files.push(filename);
}
const checksums = files.map(name => sha(read(dir+name))+'  '+dir+name+'\n').join('');
if (process.argv[2] === '--generate') writeFileSync(dir+'SHA256SUMS', checksums);
else assert.equal(read(dir+'SHA256SUMS'), checksums);
console.log('14 accepted sources verified. Offline Phase 5 packet hashes:\n' + checksums);
