// Committees page: one-tap "Join" for each committee open for sign-up, plus a names list for chairs.
// Joining writes a row in member_committees (the same list My Profile shows and meeting reminders use).
// supabase/committee-join.sql lets a chair (or a roster officer) read the names of those who joined.
document.addEventListener('rco-auth-ready', async e => {
  const boxes = Array.from(document.querySelectorAll('[data-join-box]'));
  if (!boxes.length) return;
  const me = e.detail;
  const sb = window.rcoAuth.client;
  const note = document.getElementById('cm-join-note');
  const say = t => { if (note) note.textContent = t; };
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

  const { data: myId } = await sb.rpc('my_member_id');
  if (!myId) return;
  // every committee on the current chairmen list (the newest year) can be joined from the drop-down
  const leadRes = await sb.from('portal_content').select('data').eq('key', 'leadership').maybeSingle();
  const groups = (((leadRes.data && leadRes.data.data) || {}).groups || []);
  const yearOf = g => parseInt((String(g.label || '').match(/\d{4}/) || ['0'])[0], 10);
  const newest = groups.reduce((best, g) => (!best || yearOf(g) >= yearOf(best)) ? g : best, null);
  const openNames = new Set(boxes.map(b => b.dataset.join).filter(Boolean));
  const morePick = document.getElementById('cm-more-pick');
  if (morePick && newest) {
    const names = Array.from(new Set((newest.rows || []).map(r => r[0]))).filter(n => !openNames.has(n) && !/^Target \d/.test(n)).sort((a, b) => a.localeCompare(b));
    if (names.length) {
      morePick.replaceChildren(...names.map(n => { const o = document.createElement('option'); o.value = n; o.textContent = n; return o; }));
      document.getElementById('cm-more').hidden = false;
    }
  }
  let mine = [];
  async function load() {
    const { data } = await sb.from('member_committees').select('id,committee,role').eq('member_id', myId);
    mine = data || [];
  }
  await load();

  const nameOf = box => {
    if (box.parentElement.id === 'cm-more' && !morePick.value) return '';
    const pick = box.parentElement.querySelector('[data-join-pick]');
    return pick ? pick.value : box.dataset.join;
  };
  function paint() {
    boxes.forEach(box => {
      const name = nameOf(box);
      if (!name) { box.replaceChildren(); return; }
      const row = mine.find(r => r.committee === name);
      box.replaceChildren();
      if (row) {
        box.append(el('span', 'cm-joined', row.role === 'Member' ? '✓ You’re on this committee' : '✓ You’re ' + (row.role === 'Chair' ? 'the chair' : 'the co-chair')));
        if (row.role === 'Member') {
          const leave = el('button', 'cm-leave', 'Leave');
          leave.type = 'button';
          leave.addEventListener('click', async () => {
            leave.disabled = true;
            const { error } = await sb.from('member_committees').delete().eq('id', row.id);
            say(error ? 'That could not be changed. Please try again.' : 'You left ' + name + '.');
            await load(); paint(); rosterRefresh();
          });
          box.append(leave);
        }
      } else {
        const join = el('button', 'btn btn-ivy btn-sm', 'Join');
        join.type = 'button';
        join.addEventListener('click', async () => {
          join.disabled = true;
          const { error } = await sb.from('member_committees').insert({ member_id: myId, committee: name, role: 'Member' });
          say(error && error.code !== '23505' ? 'That could not be added. Please try again.' : 'You joined ' + name + '. It is now on your profile.');
          await load(); paint(); rosterRefresh();
        });
        box.append(join);
      }
    });
  }
  boxes.forEach(box => { const pick = box.parentElement.querySelector('[data-join-pick]'); if (pick) pick.addEventListener('change', paint); });
  paint();

  /* ---------- names list for chairs and roster officers ---------- */
  const host = document.getElementById('cm-roster');
  let rosterRefresh = () => {};
  if (!host || !me.can('roster')) return;
  let lead = [];
  if (me.can('roster')) {
    lead = Array.from(new Set(groups.flatMap(g => (g.rows || []).map(r => r[0])))).sort((a, b) => a.localeCompare(b));
    boxes.forEach(b => { const n = nameOf(b); if (n && !lead.includes(n)) lead.push(n); });
  }
  const options = () => me.can('roster') ? lead : mine.filter(r => r.role !== 'Member').map(r => r.committee);
  if (!options().length) return;

  const sel = el('select', 'pf-input cm-pick');
  sel.setAttribute('aria-label', 'Choose a committee');
  const out = el('div', 'cm-roster-list');
  async function show() {
    if (!sel.value) return;
    const { data, error } = await sb.rpc('committee_roster', { c: sel.value });
    if (error) { out.replaceChildren(el('p', 'ld-note', 'This list is not available yet.')); return; }
    if (!data.length) { out.replaceChildren(el('p', 'ld-note', 'No one has joined yet.')); return; }
    const ul = el('ul', 'cm-names');
    data.forEach(r => { const li = el('li', null, r.full_name); if (r.role !== 'Member') li.append(el('span', 'cm-role', r.role)); ul.append(li); });
    out.replaceChildren(el('p', 'ld-note', data.length + (data.length === 1 ? ' soror' : ' sorors')), ul);
  }
  function fill() {
    const keep = sel.value;
    const list = options();
    sel.replaceChildren(...list.map(n => { const o = el('option', null, n); o.value = n; return o; }));
    if (list.includes(keep)) sel.value = keep;
  }
  rosterRefresh = () => { fill(); show(); };
  sel.addEventListener('change', show);
  host.replaceChildren(el('h3', null, me.can('roster') ? 'Who has joined' : 'Who has joined your committee'), sel, out);
  host.hidden = false;
  rosterRefresh();
});
