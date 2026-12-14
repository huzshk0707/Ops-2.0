import { cleanWorkspace, safeFirmSender } from './v1/batch';
import { cents, today, validDate } from './v1/model';
import { parse, summarize } from './v1/notice-statement';

export interface Charge {
  id: string;
  dueDate: string;
  description: string;
  category: string;
  status: string;
  amount: string;
  amountDue: string;
}
export interface Address {
  id: string;
  street: string;
  cityline: string;
  owner: string;
}
export interface Notice extends Address {
  sourcePropertyId?: string;
  tenant: string;
  noticeDate: string;
  firmSender: string;
  refNumber: string;
  charges: Charge[];
  court?: Record<string, string | boolean>;
}
export interface Batch {
  notices: Notice[];
  properties: Address[];
  selected: string;
}
export const emptyBatch = (): Batch => ({ notices: [], properties: [], selected: '' });
export const uid = () => crypto.randomUUID();
export const newCharge = (): Charge => ({
  id: uid(),
  dueDate: '',
  category: 'RENT',
  description: '',
  status: 'DUE',
  amount: '',
  amountDue: '',
});
export const newNotice = (): Notice => ({
  id: uid(),
  street: '',
  cityline: '',
  owner: '',
  tenant: '',
  noticeDate: today(),
  refNumber: '',
  firmSender: '',
  charges: [newCharge()],
});
export function duplicate(n: Notice): Notice {
  const copy = { ...n, id: uid(), charges: n.charges.map((r) => ({ ...r, id: uid() })) };
  delete copy.court;
  delete copy.sourcePropertyId;
  return copy;
}
export function decodeBatch(raw: string, allowEmpty = false): Batch {
  const input = JSON.parse(raw);
  if (
    allowEmpty &&
    Array.isArray(input?.notices) &&
    !input.notices.length &&
    Array.isArray(input.properties)
  ) {
    const checked = cleanWorkspace({ properties: input.properties, notices: [newNotice()] }) as Batch;
    return { ...emptyBatch(), properties: checked.properties };
  }
  const batch = cleanWorkspace({ ...input, properties: input?.properties ?? [] }) as Batch;
  for (const n of batch.notices) {
    for (const row of n.charges) {
      row.amount = String(row.amount);
      row.amountDue = String(row.amountDue);
      if (row.amount.length > 64 || row.amountDue.length > 64) throw Error('Amount too long.');
    }
  }
  return batch;
}

export function amount(value: string) {
  const s = value.trim().replace(/^\$/, '');
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(s)) return null;
  return cents(s.replaceAll(',', ''));
}
export function total(n: Notice) {
  let sum = 0;
  for (const row of n.charges) {
    const due = amount(row.amountDue);
    if (due === null) return null;
    sum += due;
  }
  return sum;
}

export const firmFields = {
  tenant: 'Recipient name(s)',
  street: 'Mailing street address',
  cityline: 'Mailing city, state and ZIP',
  firmSender: 'Firm Book sender name',
};
export type FirmField = keyof typeof firmFields;
export function firmIssue(n: Notice): FirmField | undefined {
  return (Object.keys(firmFields) as FirmField[]).find((key) => {
    const value = key === 'firmSender' ? safeFirmSender(n) : n[key].trim();
    return (
      !value ||
      /[\r\n]/.test(value) ||
      /^(?:unknown|n\/a|tbd|property address required|city, state zip required)$/i.test(value) ||
      (key === 'cityline' && !/^.+[ ,]+[a-z]{2,}(?: [a-z]+)*[ ,]+\d{5}(?:-\d{4})?$/i.test(value)) ||
      (key === 'tenant' && !/\p{L}/u.test(value)) ||
      (key === 'tenant' && /^(unknown|unnamed|tenant name required|all occupants|n\/a|tbd)$/i.test(value))
    );
  });
}

export function issues(n: Notice) {
  const errors: Record<string, string> = {};
  const field = firmIssue(n);
  if (field && field !== 'firmSender') errors[field] = `Check ${firmFields[field].toLowerCase()}`;
  if (!n.owner.trim() || /[\r\n]/.test(n.owner)) errors.owner = 'Verify the landlord name';
  if (!validDate(n.noticeDate)) errors.noticeDate = 'Choose a valid notice date';
  if (!n.charges.length) errors.add = 'Add a charge';
  n.charges.forEach((row, index) => {
    const add = (key: keyof Charge, message: string) => {
      errors[`${index}-${key}`] = `Charge ${index + 1} · ${message}`;
    };
    if (!validDate(row.dueDate)) add('dueDate', 'Check due date');
    for (const k of ['category', 'description', 'status'] as const) if (!row[k].trim()) add(k, `Enter ${k}`);
    const original = amount(row.amount),
      due = amount(row.amountDue);
    if (original === null) add('amount', 'Check amount');
    if (due === null) add('amountDue', 'Check amount due');
    else if (original !== null && due > original) add('amountDue', 'Due exceeds amount');
    else if (due > 0 && /^paid$/i.test(row.status.trim())) add('status', 'Paid with an outstanding balance');
  });
  if (n.charges.length && total(n) === 0) errors['0-amountDue'] = 'Total due must be positive';
  return errors;
}

export function reviewStatement(raw: string, target: Notice) {
  const rows = parse(raw);
  const seen = new Set<string>();
  const repeats: number[] = [];
  for (const row of rows) {
    const key = JSON.stringify([
      row.dueDate,
      row.category.toUpperCase(),
      row.description,
      row.status.toUpperCase(),
      amount(row.amount),
      amount(row.amountDue),
      row.leaseTitle,
    ]);
    if (seen.has(key)) repeats.push(row.line);
    seen.add(key);
    if (
      !row.category ||
      !row.status ||
      [row.category, row.description, row.status].some((s) => s.length > 2000) ||
      !row.dueDate ||
      amount(row.amount) === null ||
      amount(row.amountDue) === null
    )
      throw Error(`Check category, status and amounts on CSV row ${row.line}.`);
  }
  const summary = summarize(rows, target.noticeDate, target.street);
  if (summary.charges.length > 200) throw Error('More than 200 grouped charges. Review the source first.');
  return { ...summary, repeats, target };
}

export function mailingCsv(batch: Batch) {
  const rows = [
    ['Notice date', 'Tenant', 'Property address', 'City state ZIP', 'Total due', 'Landlord'],
    ...batch.notices.map((n) => {
      const [y, m, d] = n.noticeDate.split('-');
      const balance = total(n);
      return [
        `${+m}/${+d}/${y}`,
        n.tenant,
        n.street,
        n.cityline,
        balance === null
          ? ''
          : (balance / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' }),
        n.owner,
      ];
    }),
  ];
  return rows
    .map((row) =>
      row
        .map((value) => {
          const safe = /^\s*[=+@-]/.test(value) ? "'" + value : value;
          return '"' + safe.replaceAll('"', '""') + '"';
        })
        .join(','),
    )
    .join('\r\n');
}
