// Keep deck shortcuts available when focus is inside a tool, including form controls.
window.addEventListener('keydown', (event) => {
  if (!window.frameElement || event.defaultPrevented) return;
  const key = event.key.toLowerCase();
  const typing = event.target.closest('input,textarea,select,[contenteditable]');
  if (
    ((event.metaKey || event.ctrlKey) && key === 'k') ||
    (!typing && !event.ctrlKey && !event.metaKey && !event.altKey && key === 'p')
  ) {
    event.preventDefault();
    window.parent.dispatchEvent(
      new window.parent.KeyboardEvent('keydown', { key, metaKey: event.metaKey, ctrlKey: event.ctrlKey }),
    );
  }
});
