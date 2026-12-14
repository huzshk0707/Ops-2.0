import { fictionalDirectory, type Directory } from '../notices/directory';
import { type Access, type Book, type Item, type Values, integrity } from './register';

export function exampleAccess(editor = false): Access {
  return {
    actor: 'example-reviewer',
    active: true,
    expires: Date.now() + 3600000,
    read: true,
    edit: editor,
    portfolio: true,
    export: editor,
    properties: [],
    groups: [],
  };
}
// One session only. The four existing fictional Portfolio keys are the canonical keys.
export function exampleBook(directory: Directory): Book {
  const proof = {
    actor: 'example-reviewer',
    source: 'Schedule · Example A',
    asOf: '2026-12-01',
    verified: '2026-12-02T12:00:00Z',
    reason: 'Synthetic opening review',
  };
  const entity = fictionalDirectory.properties.find((p) => p.id === 'demo-p0')!.landlordEntity!;
  function row(id: string, values: Values, group?: string): Item {
    return {
      id,
      entity,
      group,
      values,
      proof: Object.fromEntries(
        Object.keys(values).map((k) => [
          k,
          { ...proof, source: group ? 'Lender snapshot · Example A' : proof.source },
        ]),
      ),
    };
  }
  const current = {
    reviewDue: '2027-02-01',
    lifecycle: 'Active',
    mortgage: 'Mortgaged',
    valuationBasis: 'Gross',
  };
  const terms = {
    reviewDue: '2027-02-01',
    status: 'Active',
    kind: 'Loan',
    frequency: 'Monthly',
    escrow: 'Included',
  };
  const book: Book = {
    version: 1,
    history: [],
    property: [
      row('demo-p0', {
        ...current,
        asset: 'Long-term rental',
        marketing: 'Unlisted',
        ownership: '1/2',
        rent: '1450.00',
        value: '210000.00',
        zillow: '216000.00',
        insuranceBasis: 'Escrowed',
        taxBasis: 'Escrowed',
      }),
      row('demo-p1', {
        ...current,
        asset: 'Short-term / Airbnb',
        value: '170000.00',
        rent: '2100.00',
        insurance: '750.00',
        insuranceBasis: 'Annual direct',
        taxBasis: 'Escrowed',
      }),
      row('demo-p2', {
        ...current,
        asset: 'Land',
        lifecycle: 'Held',
        mortgage: 'Confirmed free and clear',
        taxes: '320.00',
        taxBasis: 'Annual direct',
        value: '50000.00',
      }),
      row('demo-p3', {
        asset: 'Mixed',
        lifecycle: 'Sold',
        mortgage: 'Unknown',
        reviewDue: '2026-12-05',
        exception: 'Confirm release',
      }),
    ],
    loan: [
      row(
        'facility-a',
        {
          ...terms,
          bank: 'Example Mutual',
          balance: '143500.75',
          payment: '950.00',
          rate: '4.25',
          maturity: '2035-06-01',
        },
        'River pair',
      ),
      row(
        'line-b',
        {
          ...terms,
          kind: 'Credit line',
          bank: 'Sample Credit',
          balance: '12400.00',
          limit: '40000.00',
          payment: '175.50',
          escrow: 'Separate',
        },
        'Terrace line',
      ),
      row(
        'facility-c',
        { kind: 'Loan', bank: 'Fictional Trust', status: 'Unknown', exception: 'Confirm collateral' },
        'Pending group',
      ),
    ],
    links: [
      ['demo-p0', 'facility-a'],
      ['demo-p1', 'facility-a'],
      ['demo-p0', 'line-b'],
    ].map(([property, loan]) => ({ property, loan, collateral: 'Property', proof })),
  };
  integrity(book);
  return book;
}
