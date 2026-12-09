// Meeting attendance (supabase/attendance.sql), on My Profile > Quick votes, for people with Meeting tools:
//   * while check-in is open: add a soror by name (for the front desk)
//   * Attendance records: view, print (or save as PDF) and download each meeting's list
// polls.js announces the open check-in with the "rco-checkin" event.
(function () {
  const TZ = 'America/Chicago';
  const day = iso => new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(new Date(iso));
  const time = iso => iso ? new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }).format(new Date(iso)) : '';
  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => { if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v); });
    kids.flat().forEach(k => { if (k != null) n.append(k); });
    return n;
  };

  let session = null, ready = null, onSession = () => {};
  document.addEventListener('rco-checkin', ev => {
    const next = ev.detail || null;
    const changed = (next && next.session_id) !== (session && session.session_id);
    const moved = !changed && !!next && next.present_count !== session.present_count;   // someone checked in or was removed
    session = next;
    if (ready) onSession(changed, moved);
  });

  document.addEventListener('rco-auth-ready', async e => {
    const me = e.detail;
    const addBox = document.getElementById('ci-add'), recBox = document.getElementById('ci-records');
    if (!addBox || !recBox || !me.can('meeting')) return;
    const sb = window.rcoAuth.client;
    const isAdmin = me.role === 'admin';

    /* ---------- add a soror by name ---------- */
    let people = null;
    async function drawAdd() {
      if (!session) { addBox.replaceChildren(); return; }
      if (!people) {
        const r = await sb.from('members').select('id,full_name,email').eq('active', true).order('full_name');
        people = (r.data || []).map(m => ({ id: m.id, name: m.full_name || m.email }));
      }
      const input = el('input', { type: 'search', class: 'pf-input', placeholder: 'Start typing her name', 'aria-label': 'Check in a soror by name', autocomplete: 'off' });
      const results = el('div', { class: 'at-results' });
      const note = el('p', { class: 'at-note', role: 'status' });
      input.addEventListener('input', () => {
        const q = input.value.trim().toLowerCase();
        note.textContent = '';
        const hits = q.length < 2 ? [] : people.filter(p => p.name.toLowerCase().includes(q)).slice(0, 6);
        results.replaceChildren(...hits.map(p => {
          const b = el('button', { type: 'button', class: 'btn btn-ghost btn-sm', text: p.name });
          b.addEventListener('click', async () => {
            b.disabled = true;
            const { error } = await sb.rpc('checkin_add', { p_session: session.session_id, p_member: p.id });
            if (error) { b.disabled = false; note.textContent = 'That did not save. Has the attendance SQL been run (supabase/attendance.sql)?'; return; }
            note.textContent = '✓ ' + p.name + ' is checked in.';
            input.value = ''; results.replaceChildren(); input.focus();
          });
          return b;
        }));
        if (q.length >= 2 && !hits.length) results.replaceChildren(el('span', { class: 'at-note', text: 'No soror found with that name.' }));
      });
      addBox.replaceChildren(el('div', { class: 'rost-card at-add' }, el('h2', { text: 'Front desk: check in by name' }),
        el('p', { class: 'pl-intro', text: 'For a soror without her phone. Type her name, then tap it.' }), input, results, note));
    }

    /* ---------- records ---------- */
    async function roster(s) {
      const { data, error } = await sb.rpc('checkin_roster', { p_session: s.session_id });
      if (error) throw error;
      return data || [];
    }
    const csvCell = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    function download(s, rows) {
      const lines = [['Meeting', s.title], ['Date', day(s.opened_at)], ['Check-in opened', time(s.opened_at)], ['Check-in closed', time(s.closed_at)], ['Opened by', s.opened_by_name || ''], ['Total present', rows.length], [], ['#', 'Name', 'Checked in at']]
        .concat(rows.map((r, i) => [i + 1, r.full_name || '', time(r.checked_in_at)]))
        .map(r => r.map(csvCell).join(','));
      const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
      const a = el('a', { href: URL.createObjectURL(blob), download: 'attendance-' + new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(s.opened_at)) + '.csv' });
      document.body.append(a); a.click(); a.remove();
    }
    function print(s, rows) {
      document.getElementById('print-sheet')?.remove();
      const sheet = el('div', { id: 'print-sheet' },
        el('h1', { text: 'Rho Chi Omega Chapter: Attendance' }),
        el('p', {}, el('strong', { text: s.title }), ' · ' + day(s.opened_at)),
        el('p', { text: 'Check-in opened ' + time(s.opened_at) + (s.closed_at ? ', closed ' + time(s.closed_at) : '') + (s.opened_by_name ? ' · Opened by ' + s.opened_by_name : '') }),
        el('p', {}, el('strong', { text: 'Total present: ' + rows.length })),
        el('table', {}, el('thead', {}, el('tr', {}, el('th', { text: '#' }), el('th', { text: 'Name' }), el('th', { text: 'Checked in at' }))),
          el('tbody', {}, rows.map((r, i) => el('tr', {}, el('td', { text: String(i + 1) }), el('td', { text: r.full_name || '' }), el('td', { text: time(r.checked_in_at) }))))),
        el('p', { class: 'at-sign', text: 'Secretary signature: ______________________________      Date: ______________' }));
      document.body.append(sheet);
      document.body.classList.add('printing-sheet');
      const done = () => { document.body.classList.remove('printing-sheet'); sheet.remove(); window.removeEventListener('afterprint', done); };
      window.addEventListener('afterprint', done);
      window.print();
    }

    function record(s) {
      const detail = el('div', { class: 'at-detail', hidden: true });
      const open = session && session.session_id === s.session_id;
      const act = (label, fn) => {
        const b = el('button', { type: 'button', class: 'btn btn-ghost btn-sm', text: label });
        b.addEventListener('click', async () => {
          b.disabled = true;
          try { fn(await roster(s)); } catch (err) { detail.hidden = false; detail.replaceChildren(el('p', { class: 'at-note', text: 'The list could not be loaded. Please try again.' })); }
          b.disabled = false;
        });
        return b;
      };
      function showNames(rows) {
        detail.hidden = false;
        detail.replaceChildren(rows.length ? el('ul', { class: 'at-names' }, rows.map(r => {
          const x = el('button', { type: 'button', class: 'pl-del', text: 'Remove', 'aria-label': 'Remove ' + (r.full_name || '') });
          let armed = false;
          x.addEventListener('click', async () => {
            if (!armed) { armed = true; x.textContent = 'Tap again'; setTimeout(() => { armed = false; x.textContent = 'Remove'; }, 4000); return; }
            const { error } = await sb.rpc('checkin_remove', { p_session: s.session_id, p_member: r.member_id });
            if (!error) load();
          });
          return el('li', {}, el('span', { text: r.full_name || '(no name)' }), el('em', { text: time(r.checked_in_at) }), x);
        })) : el('p', { class: 'at-note', text: 'Nobody checked in.' }));
      }
      const actions = el('div', { class: 'at-actions' },
        act('View names', rows => { if (!detail.hidden) { detail.hidden = true; return; } showNames(rows); }),
        act('Print or save as PDF', rows => print(s, rows)),
        act('Download (CSV)', rows => download(s, rows)));
      if (isAdmin && !open) {
        const del = el('button', { type: 'button', class: 'pl-del', text: 'Delete record' });
        let armed = false;
        del.addEventListener('click', async () => {
          if (!armed) { armed = true; del.textContent = 'Tap again to delete for good'; setTimeout(() => { armed = false; del.textContent = 'Delete record'; }, 4000); return; }
          const { error } = await sb.rpc('checkin_delete', { p_session: s.session_id });
          if (!error) load();
        });
        actions.append(del);
      }
      return el('article', { class: 'at-item' },
        el('div', {}, el('strong', { text: s.title + (open ? ' (open now)' : '') }),
          el('span', { class: 'at-note', text: day(s.opened_at) + ' · ' + time(s.opened_at) + ' · ' + s.present_count + ' present' })),
        actions, detail);
    }

    async function load() {
      const { data, error } = await sb.rpc('checkin_history');
      if (error) { recBox.replaceChildren(); return; }               // attendance.sql has not been run yet
      const rows = data || [];
      recBox.replaceChildren(el('h2', { class: 'at-h', text: 'Attendance records' }),
        rows.length ? el('div', { class: 'at-list' }, rows.map(record)) : el('p', { class: 'at-note', text: 'No meetings yet. Each check-in you open is saved here.' }));
    }

    ready = true;
    onSession = (changed, moved) => { if (changed) drawAdd(); if (changed || moved) load(); };
    drawAdd(); load();
    // keep the numbers fresh without closing a list someone is reading
    document.addEventListener('rco-tab', ev => { if (ev.detail === 'votes') load(); });
  });
})();
