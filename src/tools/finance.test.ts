import assert from 'node:assert/strict';
import test from 'node:test';
import ExcelJS from 'exceljs';
import { demoDirectory } from './propertyModel';
import { exampleAccess, exampleBook } from '../finance/example';
import {
  apply,
  difference,
  flags,
  integrity,
  linked,
  normalize,
  totals,
  type Book,
  type Review,
} from '../finance/register';
import { preview, exportLatest, rows } from '../finance/workbook';

const dir = demoDirectory(),
  a = exampleAccess(true),
  day = '2026-12-10';
const book = () => exampleBook(dir);
const review = (b: Book): Review => ({
  version: b.version,
  source: 'Example statement',
  reason: 'Balance check',
  request: 'sample',
  changes: difference('loan', b.loan[0], { balance: '120000.01', payment: '955' }, day),
});
async function roundtrip(data: Book, modify?: (s: ExcelJS.Worksheet) => void) {
  const wb = new ExcelJS.Workbook();
  const exported = await exportLatest(data, dir, a);
  assert.match(exported.name, /^Financial-Schedule-\d{4}-\d\d-\d\d-v\d+.xlsx$/);
  await wb.xlsx.load(exported.bytes);
  assert.equal(wb.worksheets.length, 1);
  const s = wb.worksheets[0];
  modify?.(s);
  const raw = new Uint8Array(await wb.xlsx.writeBuffer());
  const scan = await preview(raw, data, dir, a, day);
  assert.deepEqual(scan.raw, raw);
  return { scan, s };
}
test('Financial register keeps shared obligations, credit limits, escrow and ownership separate', () => {
  const b = book();
  integrity(b);
  assert.equal(linked(b, 'demo-p0').length, 2);
  assert.equal(linked(b, 'demo-p0')[0], linked(b, 'demo-p1')[0]);
  assert.deepEqual(totals(b, a), { balance: '155900.75', payment: '1125.50', incomplete: true, loans: 3 });
  assert.equal(b.property[0].values.ownership, '1/2');
  assert.equal(b.property[0].values.insuranceBasis, 'Escrowed');
  assert.equal(b.property[2].values.asset, 'Land');
  assert.equal(b.property[1].values.asset, 'Short-term / Airbnb');
  assert.equal(b.property[3].values.lifecycle, 'Sold');
  assert.equal(b.property[3].values.mortgage, 'Unknown');
  assert.ok(flags(b.property[3]).includes('Verify property'));
  assert.ok(rows(b, dir, a).some((r) => r.section === 'Unallocated obligations'));
  b.loan[1].values.frequency = 'Annual';
  assert.equal(totals(b, a).payment, '950.00');
  b.loan.forEach((l) => {
    delete l.values.balance;
  });
  assert.equal(totals(b, a).balance, undefined);
});
test('Financial approval is atomic with actor-bound replay and field evidence', () => {
  const b = book(),
    r = review(b),
    saved = apply(b, a, r);
  assert.equal(b.loan[0].values.payment, '950.00');
  assert.deepEqual(saved.history[0].affected, ['demo-p0', 'demo-p1']);
  assert.equal(saved.loan[0].proof.balance.source, r.source);
  assert.equal(saved.loan[0].proof.bank.asOf, '2026-12-01');
  assert.equal(saved.loan[0].values.payment, '955.00');
  assert.equal(apply(saved, a, r), saved);
  assert.throws(() => apply(saved, a, { ...r, reason: 'Another' }), /already used/);
  assert.throws(() => apply(saved, { ...a, actor: 'another' }, r), /Stale/);
  assert.throws(() => apply(saved, a, { ...r, request: 'new' }), /Stale/);
  r.changes[1].asOf = '2025-01-01';
  assert.throws(() => apply(b, a, r), /date/);
  assert.deepEqual(b, book());
  assert.throws(() => normalize('loan', 'balance', '100.001'));
  assert.throws(() => normalize('property', 'ownership', '2/1'));
  assert.throws(() => normalize('property', 'mortgage', 'Free'));
  assert.throws(
    () =>
      apply(b, a, {
        ...r,
        changes: difference('property', b.property[0], { mortgage: 'Confirmed free and clear' }, day),
      }),
    /obligation/,
  );
});
test('Finance gates deny unauthenticated, viewer, expired and partial-group review or export', async () => {
  const b = book();
  for (const limited of [
    exampleAccess(),
    { ...a, active: false },
    { ...a, expires: 1 },
    { ...a, read: false },
    { ...a, portfolio: false, properties: ['demo-p0'], groups: ['River pair'] },
  ]) {
    assert.throws(() => apply(b, limited, review(b)));
    await assert.rejects(exportLatest(b, dir, limited));
    await assert.rejects(preview(new Uint8Array(), b, dir, limited, day));
  }
  assert.equal(totals(b, { ...exampleAccess(), portfolio: true }).loans, 3);
  const copy = book();
  copy.property[1].entity = 'Different entity';
  assert.throws(() => integrity(copy), /cross-entity/);
});
test('Single-sheet export opens with correct cached totals and no duplicate financial values', async () => {
  const b = book();
  const { scan, s } = await roundtrip(b);
  assert.deepEqual(
    scan.rows.flatMap((r) => r.changes),
    [],
  );
  assert.equal(scan.rows.filter((r) => !r.issue).length, 6);
  const last = s.lastRow!;
  for (const [c, amount] of [
    ['D', 1125.5],
    ['G', 155900.75],
  ] as const) {
    const cell = last.getCell(c);
    assert.equal(cell.result, amount);
    const refs = cell.formula.match(/[DG]\d+/g)!;
    assert.equal(refs.length, 2);
    assert.equal(
      refs.reduce((sum, ref) => sum + Number(s.getCell(ref).value), 0),
      amount,
    );
  }
  let shared = 0;
  s.eachRow((r) => {
    if (r.getCell('B').value === 'Above') {
      shared++;
      assert.equal(r.getCell('G').value, null);
      assert.equal(r.getCell('M').value, 'River pair');
    }
  });
  assert.equal(shared, 1);
});
test('Workbook revisions compare cents, date-only updates and blank preservation, then reject reuse', async () => {
  const b = book();
  const { scan } = await roundtrip(b, (s) =>
    s.eachRow((r) => {
      if (r.getCell('B').value === 'Example Mutual') {
        r.getCell('G').value = 143000.01;
        r.getCell('O').value = '2026-12-08';
        r.getCell('P').value = day;
        r.getCell('C').value = null;
      }
    }),
  );
  const changes = scan.rows.flatMap((r) => r.changes);
  assert.deepEqual(
    changes.map((x) => x.field),
    ['balance', 'payment'],
  );
  const r = { ...review(b), digest: scan.digest, changes };
  const next = apply(b, a, r);
  assert.equal(next.loan[0].proof.payment.asOf, day);
  assert.equal(next.loan[0].values.balance, '143000.01');
  assert.equal(next.property[0].values.rent, b.property[0].values.rent);
  await assert.rejects(preview(scan.raw, next, dir, a, day), /already applied/);
  assert.throws(() => apply(next, a, { ...r, request: 'reuse' }), /already applied/);
});
test('Quarantine conflicting addresses, aliases, wrong entities, stale rows, formulas and group collisions', async () => {
  const { scan } = await roundtrip(book(), (s) => {
    s.eachRow((r) => {
      if (r.getCell('B').value === 'Above') r.getCell('M').value = null;
      if (r.getCell('A').value === '325 Cedar Lane') r.getCell('E').value = { formula: '1+1', result: 2 };
      if (r.getCell('A').value === '400 Willow Court') r.getCell('K').value = 'Different entity';
      if (r.getCell('B').value === 'Fictional Trust') r.getCell('AH').value = '0';
      if (r.getCell('B').value === 'Example Mutual') r.getCell('A').value = 'Unverified alias';
      if (r.getCell('B').value === 'Sample Credit') s.addRow(r.values);
    });
  });
  assert.ok(scan.rows.every((r) => r.issue && r.changes.length === 0));
  const issues = scan.rows.map((r) => r.issue).join(' ');
  for (const reason of ['Duplicate', 'Explicit existing group', 'Formula', 'Stale', 'Unresolved'])
    assert.ok(issues.includes(reason), reason);
});
test('Address + unit + entity requires one exact normalized match, with notes and escrow retained', async () => {
  const b = book(),
    wb = new ExcelJS.Workbook(),
    s = wb.addWorksheet('Examples');
  s.addRow([
    'ADDRESS',
    'BANK',
    'RENT',
    'PAYMENT',
    'VALUE',
    'ZILLOW',
    'BALANCE',
    'INSURANCE',
    'TAXES',
    'ENTITY',
    'UNIT',
  ]);
  const row = s.addRow([
    ' 325  CEDAR lane ',
    null,
    null,
    null,
    52000,
    null,
    null,
    'Escrow',
    null,
    b.property[2].entity,
    null,
  ]);
  row.getCell(5).note = 'Synthetic annotation';
  s.addRow(['Footnote · verify example']);
  const bytes = new Uint8Array(await wb.xlsx.writeBuffer());
  const scan = await preview(bytes, b, dir, a, day);
  assert.deepEqual(
    scan.rows[0].changes.map((c) => c.after),
    ['52000.00', 'Escrowed'],
  );
  assert.ok(scan.rows[1].issue);
  const reopened = new ExcelJS.Workbook();
  await reopened.xlsx.load(scan.raw.buffer as ArrayBuffer);
  assert.equal(reopened.worksheets[0].getCell('E2').note, 'Synthetic annotation');
  const duplicate = { ...dir, properties: [...dir.properties, { ...dir.properties[2], id: 'other' }] };
  assert.match((await preview(bytes, b, duplicate, a, day)).rows[0].issue!, /Unresolved/);
});
test('Formula-like lender text stays literal and invalid workbooks fail closed', async () => {
  const b = book();
  b.loan[0].values.bank = '=2+2';
  const { s } = await roundtrip(b);
  assert.equal(s.getColumn('B').values.includes("'=2+2"), true);
  await assert.rejects(preview(new Uint8Array(22), b, dir, a, day));
});
test('Nine-column workbook requires explicit reviewed crosswalks for ambiguous loan continuations', async () => {
  const wb = new ExcelJS.Workbook(),
    s = wb.addWorksheet('Synthetic');
  s.addRow(['ADDRESS', 'BANK', 'RENT', 'PAYMENT', 'VALUE', 'ZILLOW', 'BALANCE', 'INSURANCE', 'TAXES']);
  s.addRow(['100 Oakview Terrace', 'Example Mutual', null, 945, null, null, 135000]);
  s.addRow(['210 Maple Crest', 'Above', 2200]);
  const bytes = new Uint8Array(await wb.xlsx.writeBuffer());
  const unresolved = await preview(bytes, book(), dir, a, day);
  assert.ok(unresolved.rows.every((r) => r.issue));
  const mapped = await preview(bytes, book(), dir, a, day, {
    2: { property: 'demo-p0', loan: 'facility-a' },
    3: { property: 'demo-p1', loan: 'facility-a' },
  });
  assert.equal(mapped.rows.flatMap((r) => r.changes).length, 3);
  assert.equal(mapped.rows[1].changes[0].sourceRow, 3);
  const conflict = await preview(bytes, book(), dir, a, day, { 3: { property: 'demo-p1', loan: 'line-b' } });
  assert.ok(conflict.rows[1].issue);
});

test('Excel keeps direct annual costs, gross valuation and active schedule rent on their own bases', async () => {
  const b = book();
  b.property[0].values.insurance = '900.00';
  b.property[1].values.taxBasis = 'Monthly direct';
  b.property[1].values.taxes = '20.00';
  b.property[1].values.valuationBasis = 'Ownership adjusted';
  b.property[3].values.rent = '999.00';
  const { s } = await roundtrip(b);
  const total = s.lastRow!;
  assert.equal(total.getCell('H').result, 750);
  assert.equal(total.getCell('I').result, 560);
  assert.equal(total.getCell('E').result, 260000);
  assert.equal(total.getCell('C').result, 3550);
});
