import type { Directory } from '../notices/directory';
import { isValidIsoDate, toEasternLocalDate } from '../domain/v1Parity';

export const fields = {
  property: {
    asset: ['Long-term rental', 'Short-term / Airbnb', 'Land', 'Commercial', 'Mixed', 'Other'],
    lifecycle: ['Active', 'Held', 'Sold', 'Under review'],
    marketing: ['Listed', 'Unlisted', 'Unknown'],
    mortgage: ['Mortgaged', 'Confirmed free and clear', 'Unknown'],
    ownership: 'fraction',
    rent: 'money',
    value: 'money',
    zillow: 'money',
    valuationBasis: ['Gross', 'Ownership adjusted'],
    insurance: 'money',
    insuranceBasis: ['Annual direct', 'Monthly direct', 'Escrowed', 'Unknown'],
    taxes: 'money',
    taxBasis: ['Annual direct', 'Monthly direct', 'Escrowed', 'Unknown'],
    reviewDue: 'date',
    exception: 'text',
  },
  loan: {
    bank: 'text',
    kind: ['Loan', 'Credit line'],
    status: ['Active', 'Paid off', 'Unknown'],
    balance: 'money',
    limit: 'money',
    payment: 'money',
    frequency: ['Monthly', 'Quarterly', 'Annual', 'Other', 'Unknown'],
    escrow: ['Included', 'Separate', 'Unknown'],
    rate: 'percent',
    maturity: 'date',
    reviewDue: 'date',
    exception: 'text',
  },
} as const;
export type Kind = keyof typeof fields;
export type Values = Record<string, string>;
export type Proof = { asOf: string; source: string; reason: string; actor: string; verified: string };
export type Item = {
  id: string;
  entity: string;
  group?: string;
  values: Values;
  proof: Record<string, Proof>;
};
export type Link = { property: string; loan: string; collateral: string; allocation?: string; proof: Proof };
export type Mapping = Record<number, { property: string; loan?: string }>;
export type Change = {
  sourceRow?: number;
  kind: Kind;
  id: string;
  field: string;
  before: string | null;
  after: string;
  asOf: string;
};
export type Review = {
  version: number;
  request: string;
  changes: Change[];
  source: string;
  reason: string;
  digest?: string;
  mapping?: Mapping;
};
export type Receipt = Review & { actor: string; verified: string; next: number; affected: string[] };
export type Book = { version: number; property: Item[]; loan: Item[]; links: Link[]; history: Receipt[] };
export type Access = {
  actor: string;
  active: boolean;
  expires: number;
  read: boolean;
  edit: boolean;
  export: boolean;
  portfolio: boolean;
  properties: string[];
  groups: string[];
};
export const today = () => toEasternLocalDate(new Date().toISOString());
export function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw Error(message);
}
export function authorize(a: Access, action: 'read' | 'edit' | 'export' | 'portfolio' = 'read') {
  check(
    a.active === true && a.actor && a.expires > Date.now() && a.read === true && a[action] === true,
    'Financial access unavailable or expired.',
  );
}
export function scope(book: Book, a: Access, kind: Kind, id: string) {
  authorize(a);
  const item = book[kind].find((r) => r.id === id);
  check(item, 'Unknown register ID.');
  const affected =
    kind === 'property' ? [id] : book.links.filter((l) => l.loan === id).map((l) => l.property);
  check(
    a.portfolio ||
      ((kind === 'property' || a.groups.includes(item.group!)) &&
        affected.every((p) => a.properties.includes(p))),
    'Review requires access to the whole group.',
  );
  return { item, affected };
}
export const label = (field: string) =>
  (
    ({
      bank: 'Lender',
      rent: 'Schedule rent / month',
      value: 'Valuation',
      zillow: 'Zillow estimate',
      ownership: 'Verified interest',
      limit: 'Credit limit',
      rate: 'Rate (%)',
      exception: 'Pending check',
    }) as Values
  )[field] ??
  field
    .replace(/^[a-z]/, (m) => m.toUpperCase())
    .replace(/[A-Z]/g, (m, i) => (i ? ' ' + m.toLowerCase() : m));
export function decimal(text: string) {
  check(
    /^(0|[1-9]\d{0,10})(\.\d{1,2})?$/.test(text),
    'Enter a nonnegative amount with at most two decimals.',
  );
  const [whole, part = ''] = text.split('.');
  return whole + '.' + part.padEnd(2, '0');
}
export const cents = (v: string) => BigInt(decimal(v).replace('.', ''));
export function dollars(n: bigint) {
  return n / 100n + '.' + String(n % 100n).padStart(2, '0');
}
export function money(v?: string) {
  return v == null ? 'Unknown' : '$' + v.replace(/\B(?=(\d{3})+\.)/g, ',');
}
export function clean(text: string) {
  check(
    typeof text === 'string' &&
      text.trim().length > 0 &&
      text.length <= 120 &&
      !/[\x00-\x1f]|https?:|www\.|@|\d{9}/i.test(text),
    'Use a short non-sensitive label without URLs or account details.',
  );
  return text.trim();
}
export function normalize(kind: Kind, key: string, value: string) {
  check(typeof value === 'string' && Object.hasOwn(fields[kind], key), 'Unsupported financial field.');
  const type = (fields[kind] as Record<string, string | readonly string[]>)[key];
  if (type === 'money') return decimal(value);
  if (type === 'date') check(isValidIsoDate(value), 'Use a valid ISO date.');
  else if (type === 'fraction') {
    const [n, d] = value.split('/').map(Number);
    check(/^[1-9]\d{0,4}\/[1-9]\d{0,4}$/.test(value) && n <= d, 'Use a verified fraction such as 1/2.');
  } else if (type === 'percent')
    check(/^\d{1,3}(\.\d{1,6})?$/.test(value) && Number(value) <= 100, 'Check rate.');
  else if (type === 'text') return clean(value);
  else check(type.includes(value), 'Unsupported ' + label(key) + '.');
  return value;
}
export function difference(kind: Kind, row: Item, values: Values, asOf: string, refresh = false): Change[] {
  return Object.entries(values)
    .filter(([, v]) => v !== '')
    .flatMap(([field, text]) => {
      const after = normalize(kind, field, text),
        before = row.values[field] ?? null;
      return before === after && (!refresh || row.proof[field]?.asOf === asOf)
        ? []
        : [{ kind, id: row.id, field, before, after, asOf }];
    });
}
export const linked = (b: Book, id: string) =>
  b.loan.filter((l) => b.links.some((x) => x.loan === l.id && x.property === id));
export function integrity(b: Book) {
  const unique = (ids: string[]) =>
    check(ids.every(Boolean) && new Set(ids).size === ids.length, 'Duplicate or missing identity.');
  unique(b.property.map((p) => p.id));
  unique(b.loan.map((l) => l.id));
  unique(b.links.map((l) => JSON.stringify([l.property, l.loan])));
  const groups = new Map<string, string>();
  for (const l of b.loan) {
    check(
      l.group && l.entity && (!groups.has(l.group) || groups.get(l.group) === l.entity),
      'Conflicting loan group.',
    );
    groups.set(l.group, l.entity);
    check(!l.values.limit || l.values.kind === 'Credit line', 'Limit belongs to a credit line.');
    check(
      l.values.status !== 'Paid off' || l.values.balance === '0.00',
      'Verify a zero outstanding balance before paid off.',
    );
    let allocated = 0n;
    for (const link of b.links.filter((x) => x.loan === l.id)) {
      const p = b.property.find((x) => x.id === link.property);
      check(p && p.entity === l.entity, 'Unresolved or cross-entity collateral.');
      check(
        p.values.mortgage !== 'Confirmed free and clear' || l.values.status === 'Paid off',
        'Resolve the active or unknown obligation first.',
      );
      if (link.allocation !== undefined) allocated += cents(link.allocation);
    }
    check(
      !allocated || (l.values.balance && allocated <= cents(l.values.balance)),
      'Review documented allocations.',
    );
  }
  check(
    b.links.every((x) => b.loan.some((l) => l.id === x.loan)),
    'Unresolved loan.',
  );
}
export function apply(book: Book, a: Access, review: Review): Book {
  authorize(a, 'edit');
  check(
    /^[a-zA-Z0-9_-]{1,80}$/.test(review.request) && review.changes.length > 0,
    'Select changes to review.',
  );
  const prior = book.history.find((h) => h.actor === a.actor && h.request === review.request);
  if (prior) {
    check(
      prior.version === review.version &&
        prior.source === review.source &&
        prior.reason === review.reason &&
        prior.digest === review.digest &&
        JSON.stringify(prior.mapping) === JSON.stringify(review.mapping) &&
        JSON.stringify(prior.changes) === JSON.stringify(review.changes),
      'Request already used for different changes.',
    );
    return book;
  }
  check(
    !review.digest ||
      (/^[a-f0-9]{64}$/.test(review.digest) && !book.history.some((h) => h.digest === review.digest)),
    'Workbook already applied.',
  );
  check(review.version === book.version, 'Stale schedule. Refresh and review again.');
  check(review.digest || !review.mapping, 'Workbook mapping requires a source.');
  const next = structuredClone(book),
    seen = new Set(),
    affected = new Set<string>();
  const proof = {
    actor: a.actor,
    source: clean(review.source),
    reason: clean(review.reason),
    verified: new Date().toISOString(),
  };
  for (const c of review.changes) {
    check(c.kind === 'loan' || c.kind === 'property', 'Invalid target.');
    const { item, affected: ids } = scope(next, a, c.kind, c.id);
    ids.forEach((id) => affected.add(id));
    const key = JSON.stringify([c.kind, c.id, c.field]);
    check(
      !seen.has(key) && normalize(c.kind, c.field, c.after) === c.after,
      'Duplicate or invalid financial change.',
    );
    seen.add(key);
    check((item.values[c.field] ?? null) === c.before, 'Stale value.');
    const last = item.proof[c.field]?.asOf;
    check(
      isValidIsoDate(c.asOf) && c.asOf <= today() && (!last || last <= c.asOf),
      'Check effective date against the latest source.',
    );
    check(c.before !== c.after || last !== c.asOf, 'No change to approve.');
    item.values[c.field] = c.after;
    item.proof[c.field] = { ...proof, asOf: c.asOf };
  }
  integrity(next);
  next.version++;
  next.history.push({ ...structuredClone(review), ...proof, next: next.version, affected: [...affected] });
  return next;
}
export function flags(row: Item, day = today()) {
  const v = row.values,
    out: string[] = [];
  if (v.exception) out.push(v.exception);
  if (!v.reviewDue || v.reviewDue <= day) out.push('Review due');
  if (v.reviewDue && v.reviewDue < day) out.push('Stale');
  if (row.group) {
    if (!v.balance || !v.bank || !v.status || v.status === 'Unknown') out.push('Verify obligation');
    if (v.status !== 'Paid off' && (!v.payment || !v.frequency || v.frequency === 'Unknown'))
      out.push('Check payment');
  } else if (!v.mortgage || v.mortgage === 'Unknown' || !v.asset || !v.lifecycle) out.push('Verify property');
  return out;
}
export function totals(b: Book, a: Access) {
  authorize(a, 'portfolio');
  integrity(b);
  const loans = b.loan.filter((l) => l.values.status !== 'Paid off');
  const sum = (rows: Item[], field: string) => {
    const known = rows.filter((r) => r.values[field] !== undefined);
    return known.length ? dollars(known.reduce((s, r) => s + cents(r.values[field]), 0n)) : undefined;
  };
  return {
    balance: sum(loans, 'balance'),
    payment: sum(
      loans.filter((l) => l.values.frequency === 'Monthly'),
      'payment',
    ),
    incomplete: loans.some((l) => flags(l).length || l.values.frequency !== 'Monthly'),
    loans: loans.length,
  };
}
export type DirectoryProperty = Directory['properties'][number];
