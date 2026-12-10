// Import sorors (officers with the Roster tool): reads a contacts spreadsheet ON THIS DEVICE, shows a preview,
// and adds only name + email to the roster as regular members. Phones, notes and photos are never read into the roster.
document.addEventListener('rco-auth-ready', e => {
  const me = e.detail;
  const $ = s => document.querySelector(s);
  const drop = $('#import');   // the "Import sorors" drop-down on the Roster page
  if (!drop) return;
  if (!me.can('roster')) { drop.hidden = true; return; }
  if (location.hash === '#import') { drop.open = true; drop.scrollIntoView(); }
  const sb = window.rcoAuth.client;
  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => { if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v); });
    kids.flat().forEach(k => { if (k != null) n.append(k); });
    return n;
  };
  const say = (node, t, ok) => { node.textContent = t || ''; node.className = 'rost-msg ' + (ok ? 'is-ok' : (t ? 'is-bad' : '')); };

  // ----- a small CSV reader (handles quotes, commas and line breaks inside quotes, tabs, UTF-16) -----
  function decode(buf) {
    const u = new Uint8Array(buf);
    if (u[0] === 0xFF && u[1] === 0xFE) return new TextDecoder('utf-16le').decode(u).replace(/^﻿/, '');
    if (u[0] === 0xFE && u[1] === 0xFF) return new TextDecoder('utf-16be').decode(u).replace(/^﻿/, '');
    return new TextDecoder('utf-8').decode(u).replace(/^﻿/, '');
  }
  function parse(text) {
    const first = text.split(/\r?\n/, 1)[0] || '';
    const d = (first.match(/\t/g) || []).length > (first.match(/,/g) || []).length ? '\t' : ',';
    const rows = []; let row = [], cur = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
      else if (ch === '"') q = true;
      else if (ch === d) { row.push(cur); cur = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.length > 1 || row[0] !== '') rows.push(row); row = []; }
      else cur += ch;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows;
  }

  const TYPOS = { 'gmil.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gmial.com': 'gmail.com', 'gamil.com': 'gmail.com', 'gnail.com': 'gmail.com', 'gmail.con': 'gmail.com', 'yaho.com': 'yahoo.com', 'yahooo.com': 'yahoo.com', 'yahoo.con': 'yahoo.com', 'hotmial.com': 'hotmail.com', 'hotmai.com': 'hotmail.com', 'outlok.com': 'outlook.com', 'iclould.com': 'icloud.com' };
  const OK_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const SKIP_BY_DEFAULT = ['lost pearl', 'transferred out'];
  const IGNORE_LABELS = ['* mycontacts', 'imported on'];

  let contacts = [];      // {name, email, labels[], fixed}
  let rosterEmails = new Set();
  const skipLabels = new Set();

  function colIndex(head, tests) { for (const t of tests) { const i = head.findIndex(h => t.test(h)); if (i >= 0) return i; } return -1; }

  async function load(file) {
    const msg = $('#im-msg'); say(msg, 'Reading…', true);
    let rows;
    try { rows = parse(decode(await file.arrayBuffer())); } catch (err) { say(msg, 'Could not read that file.'); return; }
    if (rows.length < 2) { say(msg, 'The file looks empty.'); return; }
    const head = rows[0].map(h => h.trim().toLowerCase());
    const iEmail = colIndex(head, [/^e-?mail 1 - value$/, /^e-?mail( address)?$/, /e-?mail/]);
    const iFirst = colIndex(head, [/^first name$/, /^first$/]);
    const iLast = colIndex(head, [/^last name$/, /^last$/]);
    const iFull = colIndex(head, [/^(full )?name$/]);
    const iLabels = colIndex(head, [/^labels?$/, /^group membership$/]);
    if (iEmail < 0) { say(msg, 'I could not find an email column in that file.'); return; }
    contacts = rows.slice(1).map(r => {
      const g = i => (i >= 0 && r[i] ? r[i].trim() : '');
      let name = [g(iFirst), g(iLast)].filter(Boolean).join(' ') || g(iFull);
      return { name, email: g(iEmail).toLowerCase(), labels: g(iLabels).split(/\s*:::\s*/).map(x => x.trim()).filter(Boolean) };
    }).filter(c => c.name || c.email);
    say(msg, contacts.length + ' contacts read from ' + file.name + '.', true);

    // existing roster, so nobody is added twice
    const { data, error } = await sb.from('members').select('email');
    if (error) { say(msg, 'Could not check the current roster. Please refresh and try again.'); return; }
    rosterEmails = new Set((data || []).map(m => (m.email || '').toLowerCase()));
    buildLabels();
  }

  function buildLabels() {
    const counts = new Map();
    contacts.forEach(c => c.labels.forEach(l => { if (!IGNORE_LABELS.some(x => l.toLowerCase().startsWith(x))) counts.set(l, (counts.get(l) || 0) + 1); }));
    skipLabels.clear();
    const box = $('#im-label-list'); box.replaceChildren();
    [...counts.entries()].sort((a, b) => b[1] - a[1]).forEach(([l, n]) => {
      const cb = el('input', { type: 'checkbox' });
      if (SKIP_BY_DEFAULT.includes(l.toLowerCase())) { cb.checked = true; skipLabels.add(l); }
      cb.addEventListener('change', () => { cb.checked ? skipLabels.add(l) : skipLabels.delete(l); render(); });
      box.append(el('label', { class: 'im-check' }, cb, `${l} (${n})`));
    });
    $('#im-unl-n').textContent = contacts.filter(hasNoChapterLabel).length;
    $('#im-labels').hidden = false; $('#im-preview').hidden = false;
    render();
  }
  const hasNoChapterLabel = c => !c.labels.some(l => !IGNORE_LABELS.some(x => l.toLowerCase().startsWith(x)));

  // work out each row's status
  function classify() {
    const includeUnl = $('#im-unlabeled').checked;
    const seen = new Set();
    return contacts.map(c => {
      const row = { c, status: 'new', note: '' , email: c.email };
      const labelSkip = c.labels.some(l => skipLabels.has(l));
      if (labelSkip) return Object.assign(row, { status: 'skip', note: 'Left out (label)' });
      if (hasNoChapterLabel(c) && !includeUnl) return Object.assign(row, { status: 'skip', note: 'No chapter label' });
      if (!c.email) return Object.assign(row, { status: 'bad', note: 'No email' });
      const dom = c.email.split('@')[1];
      if (dom && TYPOS[dom]) { row.email = c.email.split('@')[0] + '@' + TYPOS[dom]; row.note = 'Fixed typo: @' + dom; row.status = 'fixed'; }
      if (!OK_EMAIL.test(row.email)) return Object.assign(row, { status: 'bad', note: 'Check email address' });
      if (rosterEmails.has(row.email)) return Object.assign(row, { status: 'have', note: 'Already on roster' });
      if (seen.has(row.email)) return Object.assign(row, { status: 'dupe', note: 'Same email twice in file' });
      seen.add(row.email);
      return row;
    });
  }

  let rowsState = [];
  function render() {
    rowsState = classify();
    const body = $('#im-body'); body.replaceChildren();
    const n = k => rowsState.filter(r => r.status === k).length;
    rowsState.forEach((r, i) => {
      const addable = r.status === 'new' || r.status === 'fixed';
      const cb = el('input', { type: 'checkbox', 'aria-label': 'Add ' + (r.c.name || r.email) });
      cb.checked = addable; cb.disabled = !addable; cb.dataset.i = i;
      cb.addEventListener('change', updateGo);
      const mail = addable ? el('input', { type: 'text', value: r.email, 'aria-label': 'Email for ' + (r.c.name || ''), 'data-i': i }) : document.createTextNode(r.c.email || '');
      if (addable) mail.addEventListener('input', () => { r.email = mail.value.trim().toLowerCase(); });
      const tag = el('span', { class: 'im-tag' + (r.status === 'new' ? '' : r.status === 'fixed' || r.status === 'bad' || r.status === 'dupe' ? ' is-warn' : ' is-skip'), text: r.status === 'new' ? 'New' : r.note });
      if (r.status === 'fixed') tag.textContent = r.note;
      body.append(el('tr', { class: addable ? '' : 'is-off' }, el('td', {}, cb), el('td', { text: r.c.name || '(no name)' }), el('td', {}, mail), el('td', {}, tag), el('td', { class: 'im-lab', text: r.c.labels.filter(l => !IGNORE_LABELS.some(x => l.toLowerCase().startsWith(x))).join(', ') })));
    });
    $('#im-summary').textContent = `${n('new') + n('fixed')} ready to add · ${n('have')} already on the roster · ${n('skip')} left out · ${n('bad') + n('dupe')} need a look`;
    updateGo();
  }
  function updateGo() {
    const k = [...document.querySelectorAll('#im-body input[type=checkbox]:checked')].length;
    const go = $('#im-go'); go.disabled = k === 0; go.textContent = k ? `Add ${k} to roster` : 'Add to roster';
  }
  $('#im-unlabeled').addEventListener('change', render);
  $('#im-file').addEventListener('change', ev => { const f = ev.target.files && ev.target.files[0]; if (f) load(f); });

  $('#im-go').addEventListener('click', async () => {
    const picked = [...document.querySelectorAll('#im-body input[type=checkbox]:checked')].map(cb => rowsState[+cb.dataset.i]);
    const bad = picked.filter(r => !OK_EMAIL.test(r.email));
    const msg = $('#im-go-msg');
    if (bad.length) { say(msg, 'Please fix the highlighted email addresses first.'); return; }
    if (!confirm(`Add ${picked.length} sorors to the roster as regular members? They will then be able to sign in with their email.`)) return;
    const go = $('#im-go'); go.disabled = true; say(msg, 'Adding…', true);
    const payload = picked.map(r => ({ email: r.email, full_name: r.c.name || null, role: 'member' }));
    let done = 0;
    for (let i = 0; i < payload.length; i += 50) {
      const { error } = await sb.from('members').upsert(payload.slice(i, i + 50), { onConflict: 'email', ignoreDuplicates: true });
      if (error) { say(msg, `Stopped after ${done} added. Please try again (anyone already added is skipped).`); go.disabled = false; return; }
      done += Math.min(50, payload.length - i);
    }
    payload.forEach(p => rosterEmails.add(p.email));
    say(msg, `Done. ${done} sorors added to the roster.`, true);
    document.dispatchEvent(new CustomEvent('rco-roster-changed'));
    render();
  });
});
