import { webcrypto, randomBytes } from 'node:crypto';

const { subtle } = webcrypto;
const encode = (bytes) => Buffer.from(bytes).toString('base64');
const decode = (value) => Buffer.from(value, 'base64');

function context({ id, version, scope }, keyId) {
  const { kind, propertyId, unitId, deviceId, accountId } = scope;
  return Buffer.from(
    JSON.stringify(['oaktown.secure.v1', id, version, kind, propertyId, unitId, deviceId, accountId, keyId]),
  );
}

// Key custody lives outside this module. No ambient or default provider.
export async function seal(provider, binding, bytes) {
  const key = await subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']);
  const { keyId, wrapped } = await provider.wrap(key);
  const iv = randomBytes(12);
  const ciphertext = await subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: context(binding, keyId),
      tagLength: 128,
    },
    key,
    bytes,
  );
  return { keyId, wrapped: encode(wrapped), nonce: encode(iv), ciphertext: encode(ciphertext) };
}

export async function open(provider, binding, envelope) {
  const { keyId, wrapped, nonce, ciphertext } = envelope;
  const key = await provider.unwrap(keyId, decode(wrapped));
  const bytes = await subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: decode(nonce),
      additionalData: context(binding, keyId),
      tagLength: 128,
    },
    key,
    decode(ciphertext),
  );
  return Buffer.from(bytes);
}
