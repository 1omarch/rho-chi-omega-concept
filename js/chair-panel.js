// Committees page: "Your committee" panel. Shown only to chairs and co-chairs.
// Members (names only), meetings, a message to her committee, and her forms. Nothing here is visible to other sorors.
document.addEventListener('rco-auth-ready', async e => {
  const me = e.detail;
  const panel = document.getElementById('chair');
  if (!panel) return;
  const sb = window.rcoAuth.client;
  const TZ = 'America/Chicago';
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const { data: myId } = await sb.rpc('my_member_id');
  if (!myId) return;
  const { data: mine } = await sb.from('member_committees').select('committee,role').eq('member_id', myId).in('role', ['Chair', 'Co-Chair']);
  let chaired = Array.from(new Set((mine || []).map(r => r.committee)));
  const officer = me.can('roster') || me.can('meeting') || me.can('events');
  // an officer with Roster access may open the panel for any committee on the newest chairmen list
  if (me.can('roster')) {
    const { data: lead } = await sb.from('portal_content').select('data').eq('key', 'leadership').maybeSingle();
    const groups = (((lead && lead.data) || {}).groups || []);
    const yearOf = g => parseInt((String(g.label || '').match(/\d{4}/) || ['0'])[0], 10);
    const newest = groups.reduce((best, g) => (!best || yearOf(g) >= yearOf(best)) ? g : best, null);
    ((newest && newest.rows) || []).forEach(r => { if (!chaired.includes(r[0])) chaired.push(r[0]); });
    document.querySelectorAll('#cm-squad-pick option').forEach(o => { if (!chaired.includes(o.value)) chaired.push(o.value); });
  }
  chaired.sort((a, b) => a.localeCompare(b));
  if (chaired.length || officer) { const tk = document.getElementById('toolkit'); if (tk) tk.hidden = false; }
  if (!chaired.length) return;
  let current = chaired[0];
  const when = iso => new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso));

  const top = document.getElementById('chair-top');
  if (chaired.length > 1) {
    const sel = el('select', 'pf-input cm-pick');
    sel.setAttribute('aria-label', 'Choose your committee');
    chaired.forEach(n => { const o = el('option', null, n); o.value = n; sel.append(o); });
    sel.addEventListener('change', () => { current = sel.value; fill(); });
    top.replaceChildren(sel);
  } else {
    top.replaceChildren(el('p', 'cm-chair-name', chaired[0]));
  }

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
  const plain = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();   // "khale" finds "Khalé"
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

  async function fill() {
    aim.textContent = 'Goes to everyone on ' + current + ' who turned notifications on. Use it for news they need to see.';
    membersHint.textContent = ''; meetHint.textContent = '';
    membersBody.replaceChildren(el('p', 'ld-note', 'Loading…'));
    meetBody.replaceChildren(el('p', 'ld-note', 'Loading…'));

    const [roster, meets] = await Promise.all([
      sb.rpc('committee_roster', { c: current }),
      sb.from('committee_meetings').select('title,starts_at').eq('committee', current).gte('starts_at', new Date(Date.now() - 2 * 3600e3).toISOString()).order('starts_at').limit(4)
    ]);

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
    const add = el('button', 'btn btn-ivy btn-sm', 'Schedule a meeting'); add.type = 'button';
    add.addEventListener('click', () => { if (window.rcoSchedule) window.rcoSchedule(current); else document.getElementById('meetings').scrollIntoView({ behavior: 'smooth' }); });
    kids.push(add, el('p', 'rs-fine', 'Meetings on the chapter calendar show up here on their own. To add a Zoom link, use the Committee meetings section below.'));
    meetBody.replaceChildren(...kids);
  }
  panel.hidden = false;
  fill();
});
