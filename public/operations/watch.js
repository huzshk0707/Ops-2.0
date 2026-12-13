// Case review extracted from portfolio.js at d1c01a3
(() => {
  const $ = (id) => document.getElementById(id);
  let data, selectedRenewalId;
  const group = (rows, key) => {
    const m = new Map();
    for (const r of rows) {
      const k = r[key];
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(r);
    }
    return m;
  };
  const text = (tag, value, className) => {
    const x = document.createElement(tag);
    x.textContent = String(value ?? '');
    if (className) x.className = className;
    return x;
  };
  function status(id, value) {
    const e = $(id);
    if (e) e.textContent = value;
  }
  function idx() {
    if (!data) return null;
    const p = new Map(data.properties.map((r) => [r.id, r])),
      u = new Map(data.units.map((r) => [r.id, r])),
      people = new Map(data.people.map((r) => [r.id, r]));
    return {
      p,
      u,
      people,
      leases: group(data.leases, 'unit_id'),
      renew: group(data.renewals, 'unit_id'),
      parties: group(data.parties, 'tenancy_id'),
      tasks: group(data.tasks, 'renewal_case_id'),
      bookings: group(data.bookings, 'unit_id'),
    };
  }
  const address = (prop, unit) => {
    const raw = unit?.unit_label && unit.unit_label !== 'MAIN' ? unit.unit_label : '';
    const label = /^\d+[A-Za-z]?$/.test(raw) ? 'Unit ' + raw : raw;
    return [prop?.street_address || 'Unknown address', label].filter(Boolean).join(' · ');
  };
  function summary(target, items) {
    const host = $(target);
    host.replaceChildren();
    for (const [value, label] of items) {
      const b = document.createElement('div');
      b.className = 'ops-kpi';
      b.append(text('strong', value), text('span', label));
      host.append(b);
    }
  }
  function detailLine(label, value) {
    const r = document.createElement('div');
    r.className = 'ops-detail-line';
    r.append(text('strong', label), text('span', value || 'Not verified / not recorded'));
    return r;
  }
  function displayRenewals() {
    if (!data) return;
    const index = idx(),
      q = $('ops-renewals-search').value.trim().toLowerCase();
    const all = data.renewals;
    const currentFor = (id) => window.OpsRenewalTracking?.currentFor(id) || null;
    const pending = all.filter((x) => {
      const update = currentFor(x.id);
      return update && update.status !== 'unreviewed'
        ? [
            'not_started',
            'preparing',
            'ready_to_send',
            'sent_for_signature',
            'awaiting_signatures',
            'partially_signed',
            'follow_up_needed',
            'on_hold',
          ].includes(update.status)
        : String(x.action_status).toLowerCase() === 'pending';
    });
    summary('ops-renewals-summary', [
      [all.length, 'Renewal / asset cases'],
      [pending.length, 'Pending cases'],
      [window.OpsRenewalTracking?.count || 0, 'Updated in Ops'],
      [
        data.tasks.filter((x) => x.workflow_key === 'renewal' && x.status === 'pending').length,
        'Pending tasks',
      ],
      [all.filter((x) => !x.unit_id && x.property_id).length, 'Whole-property cases'],
    ]);
    const host = $('ops-renewals-list');
    host.replaceChildren();
    let shown = 0;
    for (const r of [...all].sort(
      (a, b) =>
        Number(String(b.action_status).toLowerCase() === 'pending') -
          Number(String(a.action_status).toLowerCase() === 'pending') ||
        (a.oak_record_id || '').localeCompare(b.oak_record_id || ''),
    )) {
      const u = index.u.get(r.unit_id),
        p = index.p.get(r.property_id || u?.property_id);
      const label = r.display || address(p, u),
        tracked = currentFor(r.id),
        hay = [
          r.oak_record_id,
          label,
          r.category,
          r.current_status,
          r.action_status,
          r.next_action,
          tracked?.status,
          tracked?.message,
          tracked?.note,
          tracked?.nextAction,
        ]
          .join(' ')
          .toLowerCase();
      if (q && !q.split(/\s+/).every((w) => hay.includes(w))) continue;
      shown++;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'property-record';
      b.dataset.caseId = r.id;
      b.append(
        text('strong', `${r.oak_record_id || 'Case'} · ${label}`),
        text(
          'span',
          [r.category, tracked ? window.OpsRenewalTrackingRules.label(tracked.status) : r.action_status]
            .filter(Boolean)
            .join(' · '),
          'property-record-meta',
        ),
        text(
          'span',
          tracked?.nextAction || r.next_action || 'No follow-up action recorded',
          'property-record-meta',
        ),
      );
      b.onclick = () => {
        selectedRenewalId = r.id;
        const pane = $('ops-renewals-detail');
        pane.replaceChildren();
        pane.append(
          text('h3', `${r.oak_record_id || 'Case'} · ${label}`),
          detailLine('Category', r.category),
          detailLine(
            'Current Ops tracking',
            tracked
              ? window.OpsRenewalTrackingRules.label(tracked.status)
              : data.demo
                ? 'No updates in Ops yet'
                : 'History unavailable',
          ),
          detailLine('Next Ops action', tracked?.nextAction || 'Not set'),
          detailLine('Imported Master action status', r.action_status),
          detailLine('Imported Master status', r.current_status),
          detailLine('Imported next action', r.next_action),
          detailLine('Owner', r.action_owner_label),
          detailLine('Signature', r.signature_status),
          detailLine('TurboTenant', r.turbo_tenant_status),
          detailLine('Verification flags', r.verification_flags),
          detailLine(
            'Recorded term (verify source)',
            [r.recorded_start, r.recorded_end].filter(Boolean).join(' to '),
          ),
          detailLine('Fixed offer reference (not current rent)', r.fixed_offer_raw),
          detailLine('M2M offer reference (not current rent)', r.m2m_offer_raw),
        );
        const details = r.source_details || {};
        for (const field of [
          'Signature Follow-up Detail',
          'Owner Signature Step',
          'TT Terms Check',
          'TT Amount/Date Check',
          'TT Overall Review',
          'Leslie Topic',
          'Leslie Discussion',
          'Leslie Follow-up Status',
          'Notes / Exceptions',
        ]) {
          if (details[field]) pane.append(detailLine(field, details[field]));
        }
        const jobs = index.tasks.get(r.id) || [];
        if (jobs.length) {
          pane.append(text('h4', 'Assigned tasks'));
          for (const t of jobs)
            pane.append(detailLine(t.status, [t.task_title, t.assigned_label].filter(Boolean).join(' · ')));
        }
        window.dispatchEvent(new CustomEvent('ops-renewal-case-selected', { detail: { id: r.id } }));
        pane.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      };
      host.append(b);
    }
    status(
      'ops-renewals-status',
      `${shown} of ${all.length} renewal/asset cases shown. Review before treating source dates or rent offers as verified.`,
    );
  }
  $('ops-renewals-search').oninput = displayRenewals;
  window.addEventListener('ops-renewal-tracking-change', displayRenewals);
  window.addEventListener('ops-portfolio-loaded', () => {
    data = window.OpsPortfolio.getData();
    displayRenewals();
  });
})();
