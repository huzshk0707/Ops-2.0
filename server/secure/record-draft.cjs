// Metadata contract adapted from V1 PR #97 at 6c1ea8729daae9f4dda770b36edea3090dceda8e.
function recordDraft(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Invalid draft");
  const allowed = ["kind", "propertyId", "unitId", "deviceId", "accountId", "sourceKind", "verification", "expiresAt"];
  if (Object.keys(input).some(k => !allowed.includes(k))) throw new Error("Unexpected field");
  const uuid = v => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
  const propertyKinds = ["lockbox", "door", "gate"];
  const accountKinds = ["utility_reference", "utility_verifier", "vendor_reference"];
  if (!propertyKinds.includes(input.kind) && !accountKinds.includes(input.kind)) throw new Error("Unknown record kind");
  const property = propertyKinds.includes(input.kind);
  const nullish = v => v === null || v === undefined;
  if (property) {
    if (!uuid(input.propertyId) || !uuid(input.deviceId) || (!nullish(input.unitId) && !uuid(input.unitId)) || !nullish(input.accountId)) throw new Error("Exact property/device scope required");
  } else {
    if (!uuid(input.accountId) || !nullish(input.propertyId) || !nullish(input.unitId) || !nullish(input.deviceId)) throw new Error("Exact account scope required");
  }
  if (!["owner_confirmation", "staff_report", "legacy_document", "transcript"].includes(input.sourceKind)) throw new Error("Invalid source");
  if (input.verification !== "unverified") throw new Error("New drafts start unverified");
  if (!nullish(input.expiresAt) && (typeof input.expiresAt !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(input.expiresAt) || !Number.isFinite(Date.parse(input.expiresAt)) || new Date(input.expiresAt).toISOString() !== input.expiresAt)) throw new Error("Invalid expiry");
  return Object.freeze({kind:input.kind, propertyId:input.propertyId??null, unitId:input.unitId??null, deviceId:input.deviceId??null, accountId:input.accountId??null, sourceKind:input.sourceKind, verification:"unverified", expiresAt:input.expiresAt??null});
}
module.exports = { recordDraft };
