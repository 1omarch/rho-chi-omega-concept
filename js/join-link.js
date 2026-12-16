// "Join meeting" buttons for Zoom / Google Meet (supabase/meeting-links.sql).
//   * window.rcoJoin: shared helper for the Committees page, the Events page and the officer form
//   * Portal Home: a "Meetings today" strip (her committee meetings and online chapter events, today and tomorrow)
(function () {
  // Officers often paste a whole Zoom invitation. Keep only the meeting link out of whatever was pasted.
  function clean(text) {
    const t = String(text || '').trim();
    if (!t) return null;
    const links = (t.match(/(?:https?:\/\/)?(?:[\w-]+\.)+[a-z]{2,}\/[^\s<>"']*/gi) || []);
    const pick = links.find(l => /zoom\.us\/|meet\.google\.com\/|teams\.(microsoft|live)\.com\/|webex\.com\//i.test(l)) || links[0];
    if (!pick) return null;
    const url = 'https://' + pick.replace(/^https?:\/\//i, '').replace(/[).,;]+$/, '');
    return url.length <= 500 ? url : null;
  }
  const known = url => /zoom\.us\//i.test(url) ? 'Zoom' : /meet\.google\.com\//i.test(url) ? 'Google Meet' : /teams\.(microsoft|live)\.com\//i.test(url) ? 'Teams' : /webex\.com\//i.test(url) ? 'Webex' : '';
  // the link on a meeting or event; older meetings may have it typed in the "Where" box
  const of = row => {
    if (row.join_url && /^https:\/\//i.test(row.join_url)) return row.join_url;
    const m = String(row.location || '').match(/https?:\/\/[^\s<>"']+/i);
    return m && known(m[0]) ? clean(m[0]) : null;
  };
  function button(url) {
    const a = document.createElement('a');
    a.className = 'join-btn'; a.href = url; a.target = '_blank'; a.rel = 'noopener';
    const app = known(url);
    a.textContent = 'Join meeting' + (app ? ' · ' + app : '');
    return a;
  }
  window.rcoJoin = { clean, of, button };

  const slot = document.getElementById('mtg-today');
  if (!slot) return;
  const T = window.rcoTime;                       // times follow the soror's own device; the chapter's Central time is added when different
  const dayOf = d => T.dayOf(d);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

  document.addEventListener('rco-auth-ready', async () => {
    try {
      const sb = window.rcoAuth.client;
      const today = dayOf(new Date()), tomorrow = dayOf(new Date(Date.now() + 864e5));
      const { data: myId } = await sb.rpc('my_member_id');
      const [meet, evs, mine] = await Promise.all([
        sb.from('committee_meetings').select('*').gte('starts_at', new Date(Date.now() - 2 * 3600e3).toISOString()).lte('starts_at', new Date(Date.now() + 2 * 864e5).toISOString()).order('starts_at'),
        sb.from('chapter_events').select('*').gte('event_date', dayOf(new Date(Date.now() - 864e5))).lte('event_date', dayOf(new Date(Date.now() + 2 * 864e5))).order('event_date'),
        sb.from('member_committees').select('committee').eq('member_id', myId)
      ]);
      const myCommittees = new Set((mine.data || []).map(r => r.committee));
      const rows = [];
      (meet.data || []).forEach(m => {
        const day = dayOf(new Date(m.starts_at));
        if (day !== today && day !== tomorrow) return;
        if (!myCommittees.has(m.committee)) return;          // only her own committees
        rows.push({ day, time: T.clock(new Date(m.starts_at), true), note: T.note(new Date(m.starts_at)), sort: new Date(m.starts_at).getTime(), name: m.committee, sub: m.title, mine: myCommittees.has(m.committee), url: of(m) });
      });
      (evs.data || []).forEach(ev => {
        const url = of(ev);
        if (!url) return;                                   // in-person events already show on the announcement board
        const at = ev.start_time ? T.fromCentral(ev.event_date, ev.start_time) : null;   // event times are written in Central
        const day = at ? dayOf(at) : ev.event_date;
        if (day !== today && day !== tomorrow) return;
        rows.push({ day, time: at ? T.clock(at, true) : '', note: at ? T.note(at) : '', sort: (at || new Date(ev.event_date + 'T00:00')).getTime(), name: ev.title, sub: 'Chapter event', mine: true, url });
      });
      if (!rows.length) return;
      // today first; within a day, my own committees first, then by time
      rows.sort((a, b) => a.day.localeCompare(b.day) || (b.mine - a.mine) || (a.sort - b.sort));

      // one slim line, so the announcements stay the star of the page; tap it to see the list
      const box = el('details', 'mtg-strip');
      const top = rows.find(r => r.day === rows[0].day && r.mine) || rows[0];
      const sum = el('summary', 'mtg-sum');
      sum.append(el('span', 'mtg-pill', top.day === today ? 'Today' : 'Tomorrow'),
        el('span', 'mtg-line', (top.time ? top.time + ' \u00b7 ' : '') + top.name));
      if (rows.length > 1) sum.append(el('span', 'mtg-count', '+' + (rows.length - 1) + ' more'));
      box.append(sum);
      const list = el('ul', 'mtg-list');
      rows.forEach(r => {
        const li = el('li', 'mtg-row' + (r.mine ? ' is-mine' : ''));
        const info = el('div', 'mtg-info');
        info.append(el('span', 'mtg-when', (r.day === today ? 'Today' : 'Tomorrow') + (r.time ? ' · ' + r.time : '')),
          el('strong', null, r.name), el('span', 'mtg-sub', r.sub + (r.note ? ' · ' + r.note : '')));
        li.append(info);
        if (r.url) li.append(button(r.url));
        else { const a = el('a', 'mtg-details', 'Details'); a.href = 'portal-committees.html#meetings'; li.append(a); }
        list.append(li);
      });
      box.append(list);
      slot.replaceChildren(box);
    } catch (err) { /* the strip is a shortcut; the Committees page still lists every meeting */ }
  });
})();
