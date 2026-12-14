import ExcelJS from 'exceljs';
import type { Directory } from '../notices/directory';
import {
  authorize,
  cents,
  dollars,
  check,
  difference,
  fields,
  scope,
  linked,
  totals,
  today,
  type Access,
  type Book,
  type Item,
  type Change,
  type Mapping,
  type Values,
  flags,
} from './register';
import { isValidIsoDate } from '../domain/v1Parity';

const headers = [
  'ADDRESS',
  'BANK',
  'RENT',
  'PAYMENT',
  'VALUE',
  'ZILLOW',
  'BALANCE',
  'INSURANCE',
  'TAXES',
  'PROPERTY ID',
  'ENTITY',
  'UNIT',
  'GROUP',
  'LOAN ID',
  'BALANCE AS OF',
  'PAYMENT AS OF',
  'REVIEW',
  'ALLOCATION',
  'ASSET',
  'LIFECYCLE',
  'MARKETING',
  'MORTGAGE',
  'OWNERSHIP',
  'VALUATION BASIS',
  'INSURANCE BASIS',
  'TAX BASIS',
  'KIND',
  'STATUS',
  'LIMIT',
  'FREQUENCY',
  'ESCROW',
  'RATE',
  'MATURITY',
  'VERSION',
  'RENT AS OF',
  'VALUE AS OF',
  'ZILLOW AS OF',
  'PROPERTY REVIEW DUE',
  'LOAN REVIEW DUE',
  'PROPERTY CHECK',
  'LOAN CHECK',
  'COLLATERAL',
  'AS OF',
];
const title = (k: string) => k.replace(/[A-Z]/g, (c) => ' ' + c).toUpperCase();
const column = (kind: 'property' | 'loan', k: string) =>
  k === 'exception'
    ? kind.toUpperCase() + ' CHECK'
    : k === 'reviewDue'
      ? kind.toUpperCase() + ' REVIEW DUE'
      : title(k);
const moneyCols = [
  'RENT',
  'PAYMENT',
  'VALUE',
  'ZILLOW',
  'BALANCE',
  'INSURANCE',
  'TAXES',
  'LIMIT',
  'ALLOCATION',
];
const safe = (v: string) => v.replace(/[\x00-\x1f]/g, ' ').replace(/^(\s*[=+@-])/, "'$1");
const dateOf = (r: Item | undefined, f: string) => r?.proof[f]?.asOf;
export function rows(b: Book, d: Directory, a: Access) {
  authorize(a, 'export');
  authorize(a, 'portfolio');
  const list: {
    section: string;
    property?: Item;
    loan?: Item;
    firstProperty: boolean;
    firstLoan: boolean;
    values: Values;
  }[] = [];
  const seen = new Set<string>();
  function add(p: Item | undefined, l: Item | undefined, firstProperty: boolean) {
    const canonical = d.properties.find((x) => x.id === p?.id);
    check(
      !p || (canonical && canonical.landlordEntity === p.entity),
      'Resolve property and entity before export.',
    );
    const firstLoan = !!l && !seen.has(l.id);
    if (l) seen.add(l.id);
    const rel = b.links.find((x) => x.property === p?.id && x.loan === l?.id);
    const values: Values = {
      ADDRESS: canonical?.streetAddress ?? 'Unallocated',
      'PROPERTY ID': p?.id ?? '',
      ENTITY: p?.entity ?? l!.entity,
      UNIT: canonical?.unit ?? '',
      GROUP: l?.group ?? '',
      'LOAN ID': l?.id ?? '',
      VERSION: String(b.version),
      REVIEW:
        [...new Set([...(p ? flags(p) : []), ...(l ? flags(l) : []), ...(!p ? ['Unallocated'] : [])])].join(
          ' · ',
        ) || 'Reviewed',
      ALLOCATION: rel?.allocation ?? '',
      COLLATERAL: rel?.collateral ?? '',
    };
    for (const kind of ['property', 'loan'] as const) {
      const r = kind === 'property' ? p : l;
      if (!r) continue;
      if (kind === 'property' ? !firstProperty : !firstLoan) {
        if (kind === 'loan') values.BANK = 'Above';
        continue;
      }
      for (const [key, val] of Object.entries(r.values)) {
        values[column(kind, key)] = val;
        if (headers.includes(title(key) + ' AS OF')) values[title(key) + ' AS OF'] = dateOf(r, key) ?? '';
      }
    }
    list.push({
      section: p?.values.asset ?? (p ? 'Under review' : 'Unallocated obligations'),
      property: p,
      loan: l,
      firstLoan,
      firstProperty,
      values,
    });
  }
  for (const p of [...b.property].sort((x, y) =>
    (x.values.asset ?? '').localeCompare(y.values.asset ?? ''),
  )) {
    const loans = linked(b, p.id);
    if (!loans.length) add(p, undefined, true);
    loans.forEach((l, i) => add(p, l, i === 0));
  }
  for (const l of b.loan) if (!seen.has(l.id)) add(undefined, l, false);
  return list;
}
export async function exportLatest(b: Book, d: Directory, a: Access) {
  const data = rows(b, d, a),
    sums = totals(b, a),
    day = today();
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Financial Schedule', {
    views: [{ state: 'frozen', xSplit: 1, ySplit: 2 }],
  });
  sheet.addRow([
    'Financial Schedule',
    day,
    'Version ' + b.version,
    sums.incomplete ? 'Partial totals · verify unknowns' : 'Reviewed',
  ]);
  sheet.addRow(headers);
  sheet.columns.forEach((c, i) => {
    c.width = i === 0 ? 32 : i === 16 ? 50 : i < 9 ? 17 : 24;
  });
  let section = '';
  const terms = new Map<string, { refs: string[]; amount: bigint }>();
  function include(col: string, number: number, amount?: string, multiplier = 1) {
    if (!amount) return;
    const group = terms.get(col) ?? { refs: [] as string[], amount: 0n };
    group.refs.push(col + number + (multiplier === 1 ? '' : '*' + multiplier));
    group.amount += cents(amount) * BigInt(multiplier);
    terms.set(col, group);
  }
  for (const r of data) {
    if (section !== r.section) {
      section = r.section;
      const line = sheet.addRow(['Section · ' + section]);
      line.font = { bold: true, color: { argb: 'FF16547A' } };
    }
    const line = sheet.addRow(
      headers.map((h) => {
        const value = r.values[h];
        if (!value) return null;
        if (moneyCols.includes(h)) return Number(value);
        if (h.endsWith('AS OF') || h.endsWith('REVIEW DUE') || h === 'MATURITY')
          return new Date(value + 'T00:00:00Z');
        return safe(value);
      }),
    );
    if (r.firstLoan && r.loan?.values.status !== 'Paid off') {
      include('G', line.number, r.values.BALANCE);
      if (r.values.FREQUENCY === 'Monthly') include('D', line.number, r.values.PAYMENT);
    }
    if (r.firstProperty && ['Active', 'Held'].includes(r.values.LIFECYCLE)) {
      if (r.values.LIFECYCLE === 'Active') include('C', line.number, r.values.RENT);
      if (r.values['VALUATION BASIS'] === 'Gross') {
        include('E', line.number, r.values.VALUE);
        include('F', line.number, r.values.ZILLOW);
      }
      for (const [col, field, basis] of [
        ['H', 'INSURANCE', 'INSURANCE BASIS'],
        ['I', 'TAXES', 'TAX BASIS'],
      ]) {
        const period = r.values[basis];
        if (period === 'Annual direct' || period === 'Monthly direct')
          include(col, line.number, r.values[field], period === 'Monthly direct' ? 12 : 1);
      }
    }
  }
  const total = sheet.addRow(['Known totals', 'See cell notes']);
  const basis = {
    C: 'Active monthly schedule estimates',
    D: 'Monthly payments per open facility',
    E: 'Gross values on active or held assets',
    F: 'Gross Zillow estimates on active or held assets',
    G: 'Outstanding per facility, including unallocated obligations',
    H: 'Annual direct insurance on active or held assets, excluding escrow',
    I: 'Annual direct tax on active or held assets, excluding escrow',
  };
  for (const [col, description] of Object.entries(basis)) {
    const group = terms.get(col);
    const cell = total.getCell(col);
    cell.note = description + '. Unknown amounts omitted.';
    if (!group) {
      cell.value = 'Unknown';
      continue;
    }
    const formula = 'ROUND(SUM(' + group.refs.join('+') + '),2)';
    const value = dollars(group.amount);
    check(formula.length <= 8000 && Number(value) < 1e13, 'Schedule too large for exact Excel totals.');
    if (col === 'D' || col === 'G')
      check(value === (col === 'D' ? sums.payment : sums.balance), 'Inconsistent facility totals.');
    cell.value = { formula, result: Number(value) };
  }
  for (const i of [1, 2, total.number])
    sheet.getRow(i).eachCell((c) => {
      c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF12354E' } };
    });
  headers.forEach((h, i) => {
    if (moneyCols.includes(h)) sheet.getColumn(i + 1).numFmt = '"$"#,##0.00';
    if (h.endsWith('AS OF') || h.endsWith('REVIEW DUE') || h === 'MATURITY')
      sheet.getColumn(i + 1).numFmt = 'yyyy-mm-dd';
  });
  const bytes = await workbook.xlsx.writeBuffer();
  authorize(a, 'export');
  return { bytes, name: 'Financial-Schedule-' + day + '-v' + b.version + '.xlsx' };
}

const norm = (v: string) => v.normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ');
export type ImportRow = {
  number: number;
  address: string;
  mappable?: boolean;
  issue?: string;
  excluded?: 'section' | 'footer' | 'metadata';
  review: string[];
  resolved?: { property?: string; loan?: string; propertyFields: string[]; loanFields: string[] };
  changes: Change[];
};
export type Preview = { raw: Uint8Array; digest: string; version: number; rows: ImportRow[] };
function text(cell: ExcelJS.Cell) {
  const v = cell.value;
  if (v == null) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  check(
    typeof v === 'string' || typeof v === 'number',
    'Formula, link or unsupported cell. Review original.',
  );
  return String(v).trim();
}
// Restrict archive expansion and reject active/embedded content before parsing.
function preflight(bytes: Uint8Array) {
  check(bytes.length >= 22 && bytes.length <= 4_000_000, 'Choose a small XLSX workbook.');
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length),
    end = bytes.length - 22;
  check(v.getUint32(end, true) === 0x06054b50, 'Invalid workbook archive.');
  let pos = v.getUint32(end + 16, true),
    total = 0;
  const count = v.getUint16(end + 10, true);
  check(count > 0 && count < 256, 'Unexpected archive size.');
  for (let i = 0; i < count; i++) {
    check(pos + 46 <= end && v.getUint32(pos, true) === 0x02014b50, 'Invalid workbook entry.');
    total += v.getUint32(pos + 24, true);
    const length = v.getUint16(pos + 28, true);
    const path = new TextDecoder().decode(bytes.slice(pos + 46, pos + 46 + length));
    check(
      total <= 16_000_000 && !/\.\.|vba|externalLinks|embeddings|\.bin$/i.test(path),
      'Unsupported workbook content.',
    );
    pos += 46 + length + v.getUint16(pos + 30, true) + v.getUint16(pos + 32, true);
  }
  check(pos === end, 'Invalid archive directory.');
}
export async function preview(
  bytes: Uint8Array,
  b: Book,
  d: Directory,
  a: Access,
  asOf: string,
  mapping: Mapping = {},
): Promise<Preview> {
  authorize(a, 'edit');
  authorize(a, 'portfolio');
  check(isValidIsoDate(asOf) && asOf <= today(), 'Choose the source effective date first.');
  const raw = new Uint8Array(bytes);
  preflight(raw);
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', raw)), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('');
  check(!b.history.some((h) => h.digest === digest), 'Workbook already applied.');
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(raw.buffer);
  } catch {
    throw Error('Unreadable workbook. Review the original file.');
  }
  const sheet = wb.worksheets[0];
  check(
    wb.worksheets.length === 1 &&
      sheet.state === 'visible' &&
      sheet.rowCount <= 3000 &&
      sheet.columnCount <= 80,
    'Review a single visible schedule sheet.',
  );
  const index = new Map<string, number>();
  let start = 0;
  for (let i = 1; i <= Math.min(sheet.rowCount, 15); i++) {
    const row = sheet.getRow(i);
    if (norm(row.getCell(1).text) !== 'address') continue;
    check(!row.hidden, 'Hidden header. Review layout.');
    row.eachCell((c, j) => {
      const h = text(c).toUpperCase();
      check(
        (headers.includes(h) || h === 'UPDATE NOTES') && !index.has(h),
        'Unknown or duplicate column. Review layout.',
      );
      index.set(h, j);
    });
    start = i;
    break;
  }
  check(start && headers.slice(0, 9).every((h) => index.has(h)), 'Schedule headers missing.');
  const results: ImportRow[] = [],
    targets = new Map<string, ImportRow[]>();
  const continuations = new Map<string, ImportRow[]>();
  const track = (key: string, r: ImportRow) => targets.set(key, [...(targets.get(key) ?? []), r]);
  for (let i = start + 1; i <= sheet.rowCount; i++) {
    const line = sheet.getRow(i);
    if (!line.hasValues) continue;
    const r: ImportRow = { number: i, address: '', changes: [], review: [] };
    results.push(r);
    try {
      check(!line.hidden, 'Hidden row. Verify separately.');
      const heading = text(line.getCell(1));
      if (
        /^(?:section\b|long[- ]term rentals?|short[- ]term rentals?|land|credit lines?|commercial|non[- ]rentals?)(?:$|\s*[·:–—-])/i.test(
          heading,
        )
      )
        r.excluded = 'section';
      else if (/^(?:grand total|known totals|subtotals?|totals?|notes?|footnotes?)\b/i.test(heading))
        r.excluded = 'footer';

      const cells: Values = Object.create(null);
      line.eachCell((c, j) => {
        const h = sheet.getRow(start).getCell(j).text.toUpperCase().trim();
        check(index.get(h) === j, 'Unexpected column.');
        const value = text(c);
        if (h === 'UPDATE NOTES') {
          if (value) r.review.push('Update notes retained in original only');
        } else cells[h] = value;
      });
      const get = (h: string) => cells[h] ?? '';
      if (!heading && !Object.values(cells).some(Boolean)) r.excluded = 'metadata';
      check(!r.excluded, 'Section, metadata or footer · excluded.');
      check(heading || get('PROPERTY ID') || get('LOAN ID'), 'Missing address or canonical ID.');
      check(heading.length <= 180, 'Review original address.');
      r.address = heading;
      check(!get('VERSION') || get('VERSION') === String(b.version), 'Stale schedule version.');
      r.mappable = !!r.address && !get('PROPERTY ID') && !get('LOAN ID') && !get('GROUP');
      const picked = mapping[i];
      check(!picked || r.mappable, 'Cannot replace existing source identities.');
      const mappedLoan = picked?.loan ? scope(b, a, 'loan', picked.loan).item : undefined;
      const id = picked?.property || get('PROPERTY ID'),
        entity = get('ENTITY'),
        unit = get('UNIT'),
        group = mappedLoan?.group ?? get('GROUP'),
        loanId = mappedLoan?.id ?? get('LOAN ID');
      const unallocated = !id && r.address === 'Unallocated' && loanId;
      const matches = d.properties.filter((p) =>
        id
          ? p.id === id
          : entity &&
            norm(p.streetAddress) === norm(r.address) &&
            norm(p.unit ?? '') === norm(unit) &&
            norm(p.landlordEntity ?? '') === norm(entity),
      );
      const p = unallocated ? undefined : matches[0];
      if (!unallocated) {
        check(
          p &&
            matches.length === 1 &&
            p.landlordEntity &&
            (!entity || norm(entity) === norm(p.landlordEntity)) &&
            (!r.address ||
              norm(r.address) === norm(p.streetAddress) ||
              (picked && d.aliases?.[p.id]?.some((x) => norm(x) === norm(r.address)))) &&
            (!unit || norm(unit) === norm(p.unit ?? '')),
          'Unresolved address, unit, alias or entity.',
        );
      }
      const property = p ? scope(b, a, 'property', p.id).item : undefined;
      check(!property || property.entity === p?.landlordEntity, 'Entity changed. Review links.');
      const loans = b.loan.filter((l) => l.group === group && (!loanId || l.id === loanId));
      const loan = loans.length === 1 ? loans[0] : undefined;
      const link = b.links.find((x) => x.property === p?.id && x.loan === loan?.id);
      const marker = (h: string) => norm(get(h));
      const bankAbove = marker('BANK') === 'above';
      const amountsAbove = marker('PAYMENT') === 'above' || marker('BALANCE') === 'above';
      const above = bankAbove || amountsAbove;
      const pending = moneyCols.filter((h) => marker(h) === 'pending');
      for (const h of pending) r.review.push(h + ' pending · keep prior value if known');
      const free = ['BANK', 'PAYMENT', 'BALANCE', 'MORTGAGE'].filter((h) =>
        /^free\s*&\s*clear$/.test(marker(h)),
      );
      if (free.length) {
        check(
          !above &&
            !loanId &&
            !group &&
            property &&
            ['BANK', 'PAYMENT', 'BALANCE', 'MORTGAGE'].every((h) => !get(h) || free.includes(h)) &&
            linked(b, property.id).every((l) => l.values.status === 'Paid off'),
          'Conflicting free and clear marker. Verify obligations separately.',
        );
        for (const h of free) delete cells[h];
        cells.MORTGAGE = 'Confirmed free and clear';
        r.review.push('Free & Clear · verify release evidence before approving classification');
      }
      if (above) {
        check(
          loan &&
            link &&
            b.links.some((x) => x.loan === loan.id && x.property !== property?.id) &&
            (mappedLoan || (get('PROPERTY ID') && get('LOAN ID') && get('GROUP'))),
          'Explicit existing group and shared collateral crosswalk required.',
        );
        const paired = marker('PAYMENT') === 'above' && marker('BALANCE') === 'above';
        check(
          amountsAbove
            ? paired && !bankAbove && !!loan.values.bank && marker('BANK') === norm(loan.values.bank)
            : !get('PAYMENT') && !get('BALANCE'),
          'Conflicting continuation. Check lender and both markers.',
        );
        check(
          !Object.keys(fields.loan).some(
            (k) => !['bank', 'payment', 'balance'].includes(k) && get(column('loan', k)),
          ) &&
            !get('PAYMENT AS OF') &&
            !get('BALANCE AS OF'),
          'Conflicting continuation.',
        );
        r.review.push('Shared facility · property fields only');
      }
      for (const h of pending) {
        delete cells[h];
        delete cells[h + ' AS OF'];
      }
      const has = (kind: 'property' | 'loan') =>
        Object.keys(fields[kind]).some((k) => !!get(column(kind, k)));
      if (group || loanId || has('loan') || get('ALLOCATION') || get('COLLATERAL')) {
        check(
          group &&
            loan &&
            loan.entity === (property?.entity ?? entity) &&
            (link || (unallocated && !b.links.some((x) => x.loan === loan.id))),
          'Explicit existing group and collateral match required.',
        );
        scope(b, a, 'loan', loan.id);
        check(
          (!get('ALLOCATION') || get('ALLOCATION') === String(Number(link?.allocation))) &&
            (!get('COLLATERAL') || get('COLLATERAL') === link?.collateral),
          'Review collateral or allocation separately.',
        );
      }
      check(property || !has('property'), 'Property required.');
      if (above && loan) continuations.set(loan.id, [...(continuations.get(loan.id) ?? []), r]);
      track('pair:' + JSON.stringify([property?.id, loan?.id]), r);
      for (const kind of ['property', 'loan'] as const) {
        const item = kind === 'loan' ? loan : property;
        if (!item || !has(kind) || (kind === 'loan' && above)) continue;
        track(kind + ':' + item.id, r);
        for (const key of Object.keys(fields[kind])) {
          const rawValue = get(column(kind, key));
          const val = rawValue === safe(item.values[key] ?? '') ? item.values[key] : rawValue;
          if (!val) continue;
          if ((key === 'insurance' || key === 'taxes') && /^escrow(ed)?$/i.test(val)) {
            const basis = key === 'insurance' ? 'insuranceBasis' : 'taxBasis';
            check(
              !get(column(kind, basis)) || get(column(kind, basis)) === 'Escrowed',
              'Conflicting escrow basis.',
            );
            if (!get(column(kind, basis)))
              r.changes.push(...difference(kind, item, { [basis]: 'Escrowed' }, asOf));
            continue;
          }
          const explicit = get(title(key) + ' AS OF');
          const original = item.proof[key]?.asOf;
          const changed = difference(kind, item, { [key]: val }, asOf).length > 0;
          const date = explicit && !(changed && explicit === original) ? explicit : get('AS OF') || asOf;
          check(isValidIsoDate(date) && date <= today(), 'Invalid effective date.');
          const delta = difference(kind, item, { [key]: val }, date, !!explicit);
          if (delta.length) check(!item.proof[key] || date >= item.proof[key].asOf, 'Older source date.');
          r.changes.push(...delta);
        }
      }
      if (picked)
        check(
          !mappedLoan || linked(b, picked.property).some((l) => l.id === mappedLoan.id),
          'Group is not attached to this property.',
        );
      const present = (kind: 'property' | 'loan') =>
        Object.keys(fields[kind]).filter((k) => get(column(kind, k)));
      r.resolved = {
        property: property?.id,
        loan: loan?.id,
        propertyFields: present('property'),
        loanFields: above ? [] : present('loan'),
      };
      for (const c of r.changes) c.sourceRow = i;
    } catch (e) {
      r.issue = e instanceof Error ? e.message : 'Review source.';
      r.changes = [];
    }
  }
  for (const set of targets.values())
    if (set.length > 1)
      for (const r of set) {
        r.issue = 'Duplicate property or obligation. Reconcile first.';
        r.changes = [];
      }
  for (const [id, refs] of continuations) {
    const primary = targets.get('loan:' + id) ?? [];
    if (primary.some((r) => r.issue || r.changes.some((c) => c.kind === 'loan' && c.field === 'bank')))
      for (const row of [...primary, ...refs]) {
        row.issue = 'Shared lender or source rows conflict. Verify the facility separately.';
        row.changes = [];
      }
  }
  authorize(a, 'edit');
  return { raw, digest, version: b.version, rows: results };
}
