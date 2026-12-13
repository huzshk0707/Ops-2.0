// In-process counterpart to the disposable SQL contracts. Never accepts a host, token or RPC URL.
(() => {
  let bridge, preview;
  const cloud = (window.OpsCloud = { user: null, api });
  window.OpsToday = { getData: () => ({ canEdit: !!cloud.user && (!bridge?.api || bridge.writable) }) };
  window.OpsSod = { addPriority: (title) => !!cloud.user && bridge.priority(title) };
  const today = () => window.OpsTodayModel.today().slice(0, 8) + '01';
  function bills() {
    const period = today();
    return structuredClone({
      can_edit: true,
      occurrences: bridge.state.occurrences,
      rules: [
        {
          id: '11111111-1111-4111-8111-111111111111',
          label: 'Example service',
          recipient: 'Example manager',
          day_from: 1,
          day_through: 5,
          kind: 'payment',
          instructions: 'Check the fictional monthly statement.',
          start_month: (bridge.state.start ??= period),
          lead_days: 3,
          active: true,
          source_ref: 'Fictional example',
        },
      ],
    });
  }
  function update(request) {
    const {
      p_rule: rule_id,
      p_period: period,
      p_action: last_action,
      p_expected_revision: expected,
      p_note: note,
    } = request;
    const snapshot = bills();
    const item = window.OpsBillRemindersModel.project(snapshot);
    if (![...item.attention, ...item.schedule].some((i) => i.rule.id === rule_id && i.period === period))
      throw Error('Unknown occurrence');
    const list = bridge.state.occurrences;
    const idx = list.findIndex((o) => o.rule_id === rule_id && o.period === period);
    const prior = list[idx];
    if (
      (prior?.revision ?? 0) !== expected ||
      !['reminded', 'verified', 'reopened'].includes(last_action) ||
      !!prior?.verified_at !== (last_action === 'reopened') ||
      (last_action !== 'reminded' && (!note || note.trim().length < 5)) ||
      (note?.length ?? 0) > 500
    )
      throw Error('Review the current reminder first.');
    const stamp = new Date().toISOString();
    const saved = {
      rule_id,
      period,
      last_action,
      revision: expected + 1,
      last_event_id: crypto.randomUUID(),
      updated_at: stamp,
      reminded_at: last_action === 'reminded' ? stamp : (prior?.reminded_at ?? null),
      verified_at: last_action === 'verified' ? stamp : null,
      note,
    };
    list[idx < 0 ? list.length : idx] = saved;
    bridge.state.events.push(saved);
    return structuredClone(saved);
  }
  const versions = () => JSON.stringify(bridge.tasks().map((t) => [t.id, t.code, t.updatedAt]));
  function backlog({ p_mode, p_manifest, p_reviewed, p_preview_token }) {
    const { entries, batch_ref } = window.OpsBacklogImportModel.parse(p_manifest);
    const model = JSON.stringify(p_manifest),
      previous = bridge.state.imports.get(batch_ref);
    if (previous && previous.model !== model) throw Error('Batch already used with different content.');
    const existing = bridge.tasks();
    if (!previous && entries.some((e) => existing.some((t) => t.code === e.task_code)))
      throw Error('Task code already in use.');
    if (p_mode === 'preview') {
      preview = { model, version: versions(), token: crypto.randomUUID() };
      return {
        schema_version: 'oaktown.master-backlog-preview.v1',
        batch_ref,
        rows: entries.length,
        to_create: previous ? 0 : entries.length,
        already_imported: previous ? entries.length : 0,
        task_codes: entries.map((r) => r.task_code),
        preview_token: preview.token,
      };
    }
    if (
      p_mode !== 'save' ||
      p_reviewed !== true ||
      !preview ||
      preview.model !== model ||
      preview.token !== p_preview_token ||
      preview.version !== versions()
    )
      throw Error('Review a fresh preview.');
    preview = null;
    if (previous) return { ...structuredClone(previous.receipt), replayed: true };
    const ids = new Map(entries.map((r) => [r.task_code, crypto.randomUUID()]));
    const rows = entries.map((r) => ({
      id: ids.get(r.task_code),
      task_code: r.task_code,
      task_title: r.task_title,
      status: r.status,
      priority: r.priority,
      workflow_key: 'general',
      parent_task_id: ids.get(r.parent_code) ?? null,
      assigned_label: r.owner_label || null,
      assigned_user_id: null,
      updated_at: new Date().toISOString(),
      intake_details: {
        ...r,
        source_batch: batch_ref,
        source_origin: r.origin,
        source_owner_label: r.owner_label,
        source_property_target: r.property_target,
        source_update_notes: r.update_notes,
      },
    }));
    const receipt = {
      schema_version: 'oaktown.master-backlog-receipt.v1',
      batch_ref,
      rows: rows.map((r, i) => ({
        task_code: r.task_code,
        status: r.status,
        id: r.id,
        parent_code: entries[i].parent_code,
      })),
    };
    bridge.apply(rows);
    bridge.state.imports.set(batch_ref, { model, receipt });
    return structuredClone(receipt);
  }
  async function api(path, options = {}) {
    if (!cloud.user || !bridge || !window.frameElement?.isConnected) throw Error('Inactive session.');
    if (bridge.api) return bridge.api(path,options);
    const payload = options.body ? JSON.parse(options.body) : null;
    if (path === '/rest/v1/rpc/ops_bill_reminders') return bills();
    if (path === '/rest/v1/rpc/ops_bill_reminder_record') return update(payload);
    if (path === '/rest/v1/rpc/ops_master_backlog_import') return backlog(payload);
    if (path.startsWith('/rest/v1/ops_tasks?')) {
      const codes = new URL(path, location.href).searchParams.get('task_code').slice(4, -1).split(',');
      return bridge.read(codes);
    }
    throw Error('Unavailable');
  }
  function select(page) {
    for (const el of document.querySelectorAll('main>section')) el.hidden = el.id !== page + '-workflow';
    for (const tab of document.querySelectorAll('[data-page]'))
      tab.setAttribute('aria-pressed', String(tab.dataset.page === page));
  }
  window.openTools = (page, adapter, handoff) => {
    document.body.hidden = false;
    const guide = page === 'listings';
    document.querySelector('nav').hidden = !guide;
    for (const tab of document.querySelectorAll('[data-page]')) tab.onclick = () => select(tab.dataset.page);
    window.addEventListener('ops-open-deposit', () => handoff('deposit'));
    window.addEventListener('ops-open-new-lease', () => handoff('lease'));
    select(page);
    if (!guide && adapter) {
      bridge = adapter;
      cloud.managed = !!bridge.api;
      cloud.user = { id: bridge.actor ?? '10000000-0000-4000-8000-000000000003' };
      if(bridge.api) window.addEventListener('ops-today-refresh',bridge.imported);
      document.getElementById('backlog-import-settings').open = true;
      window.dispatchEvent(new CustomEvent('ops-auth-change', { detail: { user: cloud.user } }));
      document.getElementById('cancel-import').onclick = () => {
        if (
          document.getElementById('backlog-import-save').disabled === false &&
          !confirm('Cancel the reviewed batch?')
        )
          return;
        window.dispatchEvent(new CustomEvent('ops-today-data', { detail: null }));
        preview = null;
      };
    }
    new ResizeObserver(
      () =>
        window.frameElement && (window.frameElement.style.height = document.body.offsetHeight + 40 + 'px'),
    ).observe(document.body);
  };
  window.addEventListener('pagehide', () => {
    cloud.user = null;
    bridge = null;
    preview = null;
  });
})();
