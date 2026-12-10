// My Profile: a short reminder of the next meetings for the committees a soror belongs to.
// Shows nothing at all when there is nothing coming up in the next 30 days.
document.addEventListener('rco-auth-ready', async () => {
  const slot = document.getElementById('pf-meetings');
  if (!slot) return;
  const sb = window.rcoAuth.client;
  const TZ = 'America/Chicago';
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const dayOf = d => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  const when = iso => {
    const d = new Date(iso);
    const day = dayOf(d) === dayOf(new Date()) ? 'Today'
      : dayOf(d) === dayOf(new Date(Date.now() + 864e5)) ? 'Tomorrow'
      : new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'long', month: 'short', day: 'numeric' }).format(d);
    return day + ' at ' + new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }).format(d);
  };

  const { data: myId } = await sb.rpc('my_member_id');
  const { data: mine } = await sb.from('member_committees').select('committee').eq('member_id', myId);
  const names = (mine || []).map(r => r.committee);
  if (!names.length) return;
  const { data } = await sb.from('committee_meetings').select('*').in('committee', names)
    .gte('starts_at', new Date(Date.now() - 3600e3).toISOString())
    .lte('starts_at', new Date(Date.now() + 30 * 864e5).toISOString())
    .order('starts_at').limit(50);
  if (!data || !data.length) return;

  const box = el('section', 'pm-box');
  const list = el('ul', 'pm-list');
  const rows = data.map(m => {
    const li = el('li');
    const text = el('div');
    text.append(el('strong', null, when(m.starts_at)), el('span', null, m.committee));
    li.append(text);
    const join = window.rcoJoin && window.rcoJoin.of(m);
    if (join) li.append(window.rcoJoin.button(join));
    return li;
  });
  list.append(...rows.slice(0, 3));
  box.append(el('h3', null, 'Your upcoming meetings'), list);
  const foot = el('p', 'pm-foot');
  if (rows.length > 3) {
    const more = el('button', 'btn btn-ghost btn-sm', `Show ${rows.length - 3} more`);
    more.type = 'button';
    more.addEventListener('click', () => { list.append(...rows.slice(3)); more.remove(); });
    foot.append(more);
  }
  const all = el('a', null, 'Go to my committees');
  all.href = 'portal-committees.html#meetings';
  foot.append(all);
  box.append(foot);
  slot.replaceChildren(box);
});
