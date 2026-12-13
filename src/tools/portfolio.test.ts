import test from 'node:test';
import assert from 'node:assert/strict';
import { demoDirectory, draft, saveDemo, verifyProperty, normalize } from './propertyModel';
import { emailLookup, directoryItems } from '../notices/directory';
import { remember, purgeDraft, memoryDraft } from '../notices/drafts';
test('Property version, duplicate, optional addressee, normalization and failed readback', () => {
  const data = demoDirectory(),
    { id, updatedAt } = data.properties[1];
  const form = { ...draft(data, id), street_address: ' 12 New Way ', state: 'ky', tenant: '' };
  const result = saveDemo(data, id, updatedAt, form);
  verifyProperty(result.next, id, result.expected);
  assert.throws(() => verifyProperty(data, id, result.expected));
  assert.equal(draft(result.next, id).tenant, draft(data, id).tenant);
  assert.throws(() => saveDemo(result.next, id, updatedAt, form));
  assert.throws(() => saveDemo(result.next, undefined, null, form));
  assert.throws(() => normalize({ ...form, postal_code: '0000' }));
  assert.throws(() => normalize({ ...form, tenant: 'x'.repeat(501) }));
});
test('No unverifiable email, historical contacts or ambiguous recipients', () => {
  const d = demoDirectory(),
    p = d.people![0],
    unit = d.units[0].id;
  for (const data of [
    { ...d, people: [{ ...p, contact_verification: undefined }] },
    { ...d, parties: [] },
    { ...d, tenancies: [...d.tenancies!, { ...d.tenancies![0], id: 'another' }] },
  ]) {
    assert.equal(emailLookup(data, unit, p.display_name).emails.length, 0);
  }
  d.addressees!.push({ property_id: d.properties[0].id, notice_addressee_text: 'Not a unit' });
  assert.equal(directoryItems(d)[1].tenant, '');
});
test('Memory-only staging drafts are account isolated and purged', () => {
  remember('staff1', 'private');
  assert.equal(memoryDraft('staff2'), null);
  assert.equal(memoryDraft('staff1'), 'private');
  purgeDraft();
  assert.equal(memoryDraft('staff1'), null);
});
