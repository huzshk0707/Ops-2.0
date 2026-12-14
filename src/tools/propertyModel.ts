import { type Directory, fictionalDirectory } from '../notices/directory';

export const fields = {
  street_address: 'Street address',
  unit: 'Unit',
  city: 'City',
  state: 'State',
  postal_code: 'ZIP',
  landlord_entity: 'Legal landlord / entity',
  tenant: 'Notice addressee',
};
export type Form = Record<keyof typeof fields, string>;
export function draft(data: Directory, id?: string): Form {
  const p = data.properties.find((p) => p.id === id);
  return {
    street_address: p?.streetAddress ?? '',
    unit: p?.unit ?? '',
    city: p?.city ?? '',
    state: p?.state ?? (id ? '' : 'KY'),
    postal_code: p?.postalCode ?? '',
    landlord_entity: p?.landlordEntity ?? '',
    tenant: data.addressees?.find((a) => a.property_id === id)?.notice_addressee_text ?? '',
  };
}
export function normalize(input: Form) {
  const form = { ...input };
  for (const k of Object.keys(fields) as (keyof Form)[]) {
    form[k] = input[k].trim();
    if (form[k].length > 500) throw Error(fields[k] + ' exceeds 500 characters.');
  }
  form.state = form.state.toUpperCase();
  if (
    !form.street_address ||
    !form.city ||
    !/^[A-Z]{2}$/.test(form.state) ||
    !/^\d{5}(-\d{4})?$/.test(form.postal_code)
  )
    throw Error('Check street, city, two-letter state and ZIP.');
  return form;
}
export function demoDirectory(): Directory {
  return {
    ...fictionalDirectory,
    leases: [
      {
        unit_id: 'demo-u0',
        tenancy_id: 'demo-t',
        id: 'demo-lease',
        lease_label: 'Example lease',
        term_start: '2026-01-01',
        term_end: '2026-12-31',
        verification_status: 'unverified',
      },
    ],
    properties: fictionalDirectory.properties.map((p) => ({
      ...p,
      updatedAt: '2026-01-01T00:00:00.000001Z',
    })),
  };
}
export function saveDemo(
  data: Directory,
  id: string | undefined,
  version: string | null | undefined,
  input: Form,
) {
  const f = normalize(input);
  const old = data.properties.find((p) => p.id === id);
  if (id && (!version || version !== old?.updatedAt)) throw Error('Property changed. Reopen before saving.');
  if (
    data.properties.some(
      (p) =>
        p.id !== id &&
        p.streetAddress === f.street_address &&
        p.city === f.city &&
        p.state === f.state &&
        p.postalCode === f.postal_code,
    )
  )
    throw Error('Address already exists. Edit the existing property.');
  const property = {
    ...old,
    id: id ?? crypto.randomUUID(),
    streetAddress: f.street_address,
    city: f.city,
    state: f.state,
    unit: f.unit || null,
    postalCode: f.postal_code,
    landlordEntity: f.landlord_entity || null,
    updatedAt: new Date().toISOString(),
  };
  const next = {
    ...data,
    properties: [...data.properties.filter((p) => p.id !== id), property],
    addressees: f.tenant
      ? [
          ...(data.addressees ?? []).filter((a) => a.property_id !== id),
          { property_id: property.id, notice_addressee_text: f.tenant },
        ]
      : data.addressees,
  };
  return { next, id: property.id, expected: { ...f, tenant: f.tenant || draft(data, id).tenant } };
}
export function verifyProperty(data: Directory, id: string, expected: Form) {
  const actual = draft(data, id);
  if (
    !data.properties.some((p) => p.id === id) ||
    Object.keys(fields).some((k) => actual[k as keyof Form] !== expected[k as keyof Form])
  )
    throw Error('Could not verify save. Check the directory before retrying.');
}
export function contacts(data: Directory, tenancy?: string | null) {
  const ids = data.parties?.filter((p) => tenancy && p.tenancy_id === tenancy).map((p) => p.person_id);
  return data.people?.filter((p) => ids?.includes(p.id)) ?? [];
}
