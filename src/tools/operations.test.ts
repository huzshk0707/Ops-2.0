import test from 'node:test';
import assert from 'node:assert/strict';
import { driveUrl, demoOperations, createBridge } from './operations';
import { fromSnapshot, propertyRequest } from './directoryContract';
import { draft } from './propertyModel';
import { directoryItems, emailLookup, search } from '../notices/directory';
import type { OpsTask } from '../types/ops';
test('Private catalog only builds Drive links from restricted provider IDs', () => {
  assert.equal(driveUrl('https://example.invalid'), null);
  assert.equal(driveUrl('abc123_456789/../'), null);
  assert.equal(driveUrl('abc123_456789'), 'https://drive.google.com/file/d/abc123_456789/view');
});
test('Candidate snapshot joins aliases, tenant and verified lease without dropping property version digits', () => {
  const version = '2026-12-01T09:00:00.012345Z';
  const raw = {
    properties: [
      {
        id: 'p',
        street_address: '10 Fictional Road',
        city: 'Example',
        state: 'KY',
        postal_code: '40001',
        updated_at: version,
      },
    ],
    units: [{ id: 'u', property_id: 'p' }],
    propertyAliases: [{ property_id: 'p', alias: 'Demo' }],
    unitAliases: [{ unit_id: 'u', alias: 'Top' }],
    addressees: [],
    bookings: [],
    tenancies: [{ id: 't', unit_id: 'u', status: 'Current' }],
    parties: [{ tenancy_id: 't', person_id: 'r', party_role: 'Tenant' }],
    people: [
      {
        id: 'r',
        display_name: 'Example Person',
        email: 'r@example.invalid',
        contact_verification: 'verified',
      },
    ],
    leases: [{ id:'lease', unit_id: 'u', tenancy_id: 't' }],
  };
  const data = fromSnapshot(raw);
  const [item] = search(directoryItems(data), 'Demo Top');
  assert.equal(item.tenant, 'Example Person');
  assert.deepEqual(emailLookup(data, item.unit.id, item.tenant).emails, ['r@example.invalid']);
  assert.equal(
    propertyRequest('p', data.properties[0].updatedAt!, draft(data, 'p')).p_expected_updated_at,
    version,
  );
  assert.throws(() => propertyRequest('p', null, draft(data, 'p')));
  assert.throws(() => fromSnapshot({ ...raw, people: [] }));
  assert.throws(() => fromSnapshot({ ...raw, units: [] }));
  assert.throws(() => fromSnapshot({ ...raw, units: [...raw.units, ...raw.units] }));
  assert.throws(() => fromSnapshot({ ...raw, leases: [{ id:'lease', unit_id: 'u', tenancy_id: 'bad' }] }));
});
test('Demo deck handoff checks code conflicts and avoids duplicate reminder tasks', () => {
  const list: OpsTask[] = [];
  const bridge = createBridge(
    demoOperations(),
    () => list,
    (rows) => {
      for (const r of rows) if (!list.includes(r)) list.push(r);
    },
  );
  bridge.priority('Example');
  bridge.priority('Example');
  assert.equal(list.length, 1);
  const row = {
    id: 'test',
    task_code: 'W82',
    task_title: 'Test work',
    status: 'waiting',
    assigned_label: 'Example owner',
    updated_at: '2026-12-01T09:00:00.012345Z',
  };
  bridge.apply([row]);
  assert.equal(bridge.read(['W82'])[0].assigned_label, 'Example owner');
  assert.throws(() => bridge.apply([row]));
  assert.equal(list.length, 2);
});
