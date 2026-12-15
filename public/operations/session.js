// Same-origin document surface. No session tokens, network transport or browser storage.
(() => {
  let data, bridge,
    events = [];
  const tabs = document.querySelectorAll('[data-tab]');
  function select(id) {
    for (const tab of tabs) tab.setAttribute('aria-pressed', String(tab.dataset.tab === id));
    for (const pane of document.querySelectorAll('[data-view]')) pane.hidden = pane.dataset.view !== id;
    if (id === 'deposit') document.getElementById('deposit-preparation').open = true;
  }
  for (const tab of tabs) tab.onclick = () => select(tab.dataset.tab);
  window.OpsPortfolio = { getData: () => data };
  window.OpsCloud = {
    user: null,
    async api(path, options = {}) {
      if (data && bridge && window.frameElement?.isConnected) return bridge.api(path, options);
      if (!data?.demo || !path.startsWith('/rest/v1/ops_events'))
        throw Object.assign(Error('Managed history and approvals are unavailable.'), { status: 404 });
      if (options.method === 'POST') {
        const event = JSON.parse(options.body);
        if (
          !data.renewals.some((c) => c.id === event.entity_id) ||
          event.event_type !== 'renewal_progress_updated' ||
          (events.find((e) => e.entity_id === event.entity_id)?.id ?? null) !==
            event.event_metadata.previous_event_id
        )
          throw Error('History changed. Reload and review.');
        events.unshift({ ...event, id: crypto.randomUUID(), occurred_at: new Date().toISOString() });
        return structuredClone([events[0]]);
      }
      const params = new URL(path, location.href).searchParams;
      return structuredClone(
        events
          .filter((e) => ['entity_id', 'id'].every((k) => !params.has(k) || params.get(k) === 'eq.' + e[k]))
          .slice(0, Number(params.get('limit')) || 1000),
      );
    },
  };
  window.openWorkspace = (snapshot, tab, journal, adapter) => {
    if (data) return;
    data = structuredClone(snapshot);
    events = journal;
    bridge = adapter;
    window.OpsCloud.managed=!!adapter;
    window.OpsCloud.readonly=!data.demo&&!adapter?.writable;
    const user = (window.OpsCloud.user = { id: data.actor });
    document.body.hidden = false;
    document.getElementById('mode').textContent = data.demo
      ? 'Fictional session · unsigned files only. Keep this tool open to retain draft fields.'
      : data.native && adapter?.writable ? 'Private · Reviewed renewal updates. Verify source documents. Drafts clear when leaving.'
      : data.native ? 'Private · Read only. Verify source documents. Drafts clear when leaving.'
      : bridge ? 'Staging · Verify source documents. Drafts clear when leaving.' : 'Read only · lease records and activity unavailable. Verify source documents separately. Drafts clear when leaving.';
    if (!data.demo) {
      document.getElementById('ops-renewal-tracker').hidden = !bridge;
      document.getElementById('newlease-rehearsal-start').parentElement.hidden = true;
      document.getElementById('deposit-sender').defaultValue = '';
      document.querySelector('[data-tab=renew]').disabled = !bridge || !data.leases.length;
    }
    document.getElementById('application-deposit-open').hidden = true;
    window.dispatchEvent(new CustomEvent('ops-auth-change', { detail: { user } }));
    window.dispatchEvent(new Event('ops-portfolio-loaded'));
    select(tab);
    document.addEventListener('input', (event) => {
      if (event.target.id !== 'ops-renewals-search' && window.frameElement)
        window.frameElement.dataset.unsaved = 'true';
    });
    window.addEventListener('ops-open-new-lease', () => select('lease'));
    if (data.caseId)
      Array.from(document.querySelectorAll('[data-case-id]'))
        .find((b) => b.dataset.caseId === data.caseId)
        ?.click();
    new ResizeObserver(
      () =>
        window.frameElement && (window.frameElement.style.height = document.body.offsetHeight + 32 + 'px'),
    ).observe(document.body);
  };
  window.addEventListener('pagehide', () => {
    data = null;
    window.OpsCloud.user = null;
    window.dispatchEvent(new CustomEvent('ops-auth-change', { detail: { user: null } }));
  });
})();
