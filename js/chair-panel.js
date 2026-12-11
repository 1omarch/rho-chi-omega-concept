// Committees page: "Find a committee". Every soror can search any committee and see who is on it (names only).
// Chairs and co-chairs (and officers with Roster access) also get Message my committee, scheduling, and their forms.
document.addEventListener('rco-auth-ready', async e => {
  const me = e.detail;
  const panel = document.getElementById('chair');
  if (!panel) return;
  const sb = window.rcoAuth.client;
  const TZ = 'America/Chicago';
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const plain = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();   // "khale" finds "Khalé"
  const { data: myId } = await sb.rpc('my_member_id');
  if (!myId) return;
  const [{ data: mine }, { data: lead }] = await Promise.all([
    sb.from('member_committees').select('committee,role').eq('member_id', myId),
    sb.from('portal_content').select('data').eq('key', 'leadership').maybeSingle()
  ]);
  const joined = Array.from(new Set((mine || []).map(r => r.committee)));
  const leads = Array.from(new Set((mine || []).filter(r => r.role === 'Chair' || r.role === 'Co-Chair').map(r => r.committee)));
  const manages = name => leads.includes(name) || me.can('roster');
  if (leads.length || me.can('roster') || me.can('meeting') || me.can('events')) { const tk = document.getElementById('toolkit'); if (tk) tk.hidden = false; }

  // every committee on the newest chairmen list, the program targets, and the Soror Squads
  const groups = (((lead && lead.data) || {}).groups || []);
  const yearOf = g => parseInt((String(g.label || '').match(/\d{4}/) || ['0'])[0], 10);
  const newest = groups.reduce((best, g) => (!best || yearOf(g) >= yearOf(best)) ? g : best, null);
  const listed = ((newest && newest.rows) || []).map(r => r[0]);
  const squads = Array.from(document.querySelectorAll('#cm-squad-pick option'), o => o.value);
  const targets = Array.from(document.querySelectorAll('option[value^="Target "]'), o => o.value);
  const all = Array.from(new Set([...listed, ...targets, ...squads, ...(listed.length ? [] : joined)])).filter(Boolean).sort((a, b) => a.localeCompare(b));
  if (!all.length) return;

  // start on her own committee: one she chairs, else one she belongs to
  let current = all.find(n => leads.includes(n)) || all.find(n => joined.includes(n)) || '';
  const when = iso => new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
  const label = n => n.startsWith('Squad: ') ? n.slice(7) + ' (Soror Squad)' : n;
  const loose = s => plain(s).replace(/[‘’']/g, '').replace(/&/g, 'and');   // "founders day" finds "Founders’ Day"

  const search = el('input', 'pf-input'); search.type = 'search'; search.placeholder = 'Search for a committee';
  search.setAttribute('aria-label', 'Search for a committee');
  const sel = el('select', 'pf-input'); sel.setAttribute('aria-label', 'Choose a committee');
  const blank = el('option', null, 'Choose a committee'); blank.value = ''; sel.append(blank);
  const addGroup = (title, names) => {
    if (!names.length) return;
    const g = el('optgroup'); g.label = title;
    names.forEach(n => { const o = el('option', null, n.replace(/^Squad: /, '')); o.value = n; g.append(o); });
    sel.append(g);
  };
  const own = all.filter(n => joined.includes(n));
  addGroup('My committees', own);
  addGroup('All committees', all.filter(n => !own.includes(n) && !n.startsWith('Squad: ')));
  addGroup('Soror Squads', all.filter(n => !own.includes(n) && n.startsWith('Squad: ')));
  sel.value = current;

  const matches = el('ul', 'cm-matches'); matches.hidden = true;
  const noMatch = el('p', 'ld-note', 'No committee by that name.'); noMatch.hidden = true; noMatch.setAttribute('role', 'status');
  const pick = n => { current = n; sel.value = n; search.value = ''; matches.hidden = true; noMatch.hidden = true; fill(); };
  const hitsFor = () => { const words = loose(search.value).split(/\s+/).filter(Boolean); return words.length ? all.filter(n => words.every(w => loose(label(n)).includes(w))) : null; };
  search.addEventListener('input', () => {
    const hits = hitsFor();
    matches.replaceChildren(...(hits || []).slice(0, 8).map(n => {
      const li = el('li'); const b = el('button', null, label(n)); b.type = 'button';
      b.addEventListener('click', () => pick(n)); li.append(b); return li;
    }));
    matches.hidden = !(hits && hits.length);
    noMatch.hidden = !(hits && !hits.length);
  });
  search.addEventListener('keydown', ev => { if (ev.key !== 'Enter') return; ev.preventDefault(); const hits = hitsFor(); if (hits && hits.length) pick(hits[0]); });
  sel.addEventListener('change', () => pick(sel.value));
  const bar = el('div', 'cm-find cm-find-top'); bar.append(search, sel);
  document.getElementById('chair-top').replaceChildren(bar, matches, noMatch);

  const membersBody = document.getElementById('cf-members-body'), membersHint = document.getElementById('cf-members-hint');
  const meetBody = document.getElementById('cf-meetings-body'), meetHint = document.getElementById('cf-meetings-hint');
  const msgBody = document.getElementById('cf-message-body');

  /* message form: built once, aimed at whichever committee is chosen */
  const title = el('input', 'pf-input'); title.type = 'text'; title.maxLength = 80; title.placeholder = 'Short title';
  const body = el('input', 'pf-input'); body.type = 'text'; body.maxLength = 240; body.placeholder = 'Your message';
  const msg = el('p', 'iv-msg'); msg.setAttribute('role', 'status');
  const send = el('button', 'btn btn-ivy btn-sm', 'Send to my committee'); send.type = 'submit';
  const form = el('form', 'iv-form');
  form.noValidate = true;
  [['Title', title], ['Message', body]].forEach(([l, i]) => { const lab = el('label', 'iv-field'); lab.append(el('span', null, l), i); form.append(lab); });
  const aim = el('p', 'iv-sub');
  form.append(aim, el('div', 'iv-actions'), msg);
  form.querySelector('.iv-actions').append(send);
  msgBody.replaceChildren(form);
  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    if (!title.value.trim() || !body.value.trim()) { msg.textContent = 'Please write a title and a message.'; return; }
    send.disabled = true; msg.textContent = 'Sending…';
    const ins = await sb.from('notifications').insert({ title: title.value.trim(), body: body.value.trim(), audience: 'committee:' + current, url: 'portal-committees.html', created_by: myId });
    if (ins.error) { msg.textContent = 'That could not be sent. Please try again.'; send.disabled = false; return; }
    const run = await sb.functions.invoke('send-reminders', { body: {} });
    msg.textContent = run.error ? 'Saved. It will go out within 5 minutes.' : 'Sent to your committee.';
    title.value = ''; body.value = ''; send.disabled = false;
  });

  /* member list with search and sorting; chairs always stay on top */
  let sortBy = 'last';
  const lastFirst = name => {
    const w = String(name || '').trim().split(/\s+/);
    while (w.length > 1 && /^(jr|sr|ii|iii|iv|phd|ph\.d|md)\.?$/i.test(w[w.length - 1])) w.pop();
    return [w.pop(), ...w].join(' ');
  };
  function memberList(rows) {
    const search = el('input', 'pf-input'); search.type = 'search'; search.placeholder = 'Search by name';
    search.setAttribute('aria-label', 'Search members by name');
    const sort = el('select', 'pf-input'); sort.setAttribute('aria-label', 'Sort members');
    [['last', 'Sort by last name'], ['first', 'Sort by first name']].forEach(([v, t]) => { const o = el('option', null, t); o.value = v; sort.append(o); });
    sort.value = sortBy;
    const bar = el('div', 'cm-find'); bar.append(search, sort);
    const ul = el('ul', 'cm-names');
    const none = el('p', 'ld-note', 'No one by that name on this committee.');
    none.setAttribute('role', 'status');
    const rank = r => r.role === 'Chair' ? 0 : r.role === 'Co-Chair' ? 1 : 2;
    const show = () => {
      const words = plain(search.value).split(/\s+/).filter(Boolean);
      const key = r => plain(sortBy === 'last' ? lastFirst(r.full_name) : r.full_name);
      const found = rows.filter(r => words.every(w => plain(r.full_name).includes(w)))
        .sort((a, b) => rank(a) - rank(b) || key(a).localeCompare(key(b)));
      ul.replaceChildren(...found.map(r => { const li = el('li', null, r.full_name); if (r.role !== 'Member') li.append(el('span', 'cm-role', r.role)); return li; }));
      none.hidden = found.length > 0;
    };
    search.addEventListener('input', show);
    sort.addEventListener('change', () => { sortBy = sort.value; show(); });
    show();
    return [bar, ul, none];
  }

  let turn = 0;
  async function fill() {
    const folds = panel.querySelector('.cm-folds');
    folds.hidden = !current;
    if (!current) return;
    const ticket = ++turn;
    const runsIt = manages(current);
    // messaging and forms are for the chair and co-chair only
    ['cf-message', 'cf-tools'].forEach(id => { const d = document.getElementById(id); d.hidden = !runsIt; });
    msg.textContent = '';
    aim.textContent = 'Goes to everyone on ' + current + ' who turned notifications on. Use it for news they need to see.';
    membersHint.textContent = ''; meetHint.textContent = '';
    membersBody.replaceChildren(el('p', 'ld-note', 'Loading…'));
    meetBody.replaceChildren(el('p', 'ld-note', 'Loading…'));

    const name = current;
    let [roster, meets] = await Promise.all([
      sb.rpc('committee_people', { c: name }),
      sb.from('committee_meetings').select('title,starts_at').eq('committee', name).gte('starts_at', new Date(Date.now() - 2 * 3600e3).toISOString()).order('starts_at').limit(4)
    ]);
    if (roster.error && runsIt) roster = await sb.rpc('committee_roster', { c: name });
    if (ticket !== turn) return;                       // she has already picked another committee

    if (roster.error) membersBody.replaceChildren(el('p', 'ld-note', 'This list is not available yet.'));
    else if (!roster.data.length) { membersHint.textContent = 'No one yet'; membersBody.replaceChildren(el('p', 'ld-note', 'No one has joined yet. Sorors join from the Join cards below.')); }
    else {
      membersHint.textContent = roster.data.length + (roster.data.length === 1 ? ' soror' : ' sorors');
      membersBody.replaceChildren(...memberList(roster.data));
    }

    const list = (meets.data || []);
    meetHint.textContent = list.length ? 'Next: ' + when(list[0].starts_at) : 'None scheduled';
    const kids = [];
    if (list.length) {
      const ul = el('ul', 'cm-names');
      list.forEach(m => ul.append(el('li', null, m.title + ' · ' + when(m.starts_at))));
      kids.push(ul);
    } else kids.push(el('p', 'ld-note', 'No meetings scheduled yet.'));
    if (runsIt) {
      const add = el('button', 'btn btn-ivy btn-sm', 'Schedule a meeting'); add.type = 'button';
      add.addEventListener('click', () => { if (window.rcoSchedule) window.rcoSchedule(current); else document.getElementById('meetings').scrollIntoView({ behavior: 'smooth' }); });
      kids.push(add, el('p', 'rs-fine', 'Meetings on the chapter calendar show up here on their own. To add a Zoom link, use the Committee meetings section below.'));
    }
    meetBody.replaceChildren(...kids);
  }
  panel.hidden = false;
  fill();
});
