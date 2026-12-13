// Managed work is transient. Never put names, addresses or charges into persistent storage.
let pending: { key: string; value: string } | undefined;
export function memoryDraft(key: string) {
  return pending?.key === key ? pending.value : null;
}
export function remember(key: string, value: string | null) {
  pending = value ? { key, value } : undefined;
}
export function purgeDraft(ask = false) {
  if (
    pending &&
    ask &&
    !confirm('Leaving removes unsaved notice drafts. Cancel to export JSON first. Continue?')
  )
    return false;
  pending = undefined;
  return true;
}
export function warnBeforeReload(e: BeforeUnloadEvent) {
  if (pending) {
    e.preventDefault();
    e.returnValue = true;
  }
}
