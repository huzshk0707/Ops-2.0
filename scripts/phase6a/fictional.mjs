// Test-only provider. A recovery handle represents separately held key custody.
import { randomUUID, webcrypto } from 'node:crypto';
const { subtle } = webcrypto;
export async function fictionalProvider(keys = new Map()) {
  let keyId;
  async function rotate() {
    keyId = randomUUID();
    keys.set(
      keyId,
      await subtle.generateKey({ name: 'AES-KW', length: 256 }, false, ['wrapKey', 'unwrapKey']),
    );
  }
  await rotate();
  return {
    environment: 'disposable',
    rotate,
    recoveryHandle: () => new Map(keys),
    wrap: async (key) => ({ keyId, wrapped: await subtle.wrapKey('raw', key, keys.get(keyId), 'AES-KW') }),
    unwrap: (id, bytes) =>
      subtle.unwrapKey('raw', bytes, keys.get(id), 'AES-KW', { name: 'AES-GCM' }, false, ['decrypt']),
  };
}
export const uuid = (prefix, n) => prefix + '0000000-0000-4000-8000-' + String(n).padStart(12, '0');
export const id = uuid(6, 1);
export const scope = {
  kind: 'lockbox',
  deviceId: uuid(5, 1),
  accountId: null,
  propertyId: uuid(3, 1),
  unitId: uuid(4, 1),
};
export const future = () => new Date(Date.now() + 3600000).toISOString();
export const identity = (n) => ({
  actor: uuid(1, n),
  session: uuid(2, n),
  aal: 'aal2',
  client: 'native',
  expiresAt: future(),
  strongAt: new Date().toISOString(),
});
export const search = () => ({
  action: 'search',
  field: 'unit',
  lookup: scope.unitId,
  purpose: 'record_review',
  request: randomUUID(),
});
export function operation(action, version, extras = {}) {
  const purpose = ['revoke', 'withdraw', 'grant'].includes(action)
    ? 'administration'
    : action === 'reveal'
      ? 'property_access'
      : 'record_review';
  const payload = ['create', 'rotate'].includes(action)
    ? { sourceKind: 'staff_report', expiresAt: future() }
    : {};
  return { id, scope, action, version, request: randomUUID(), purpose, ...payload, ...extras };
}
