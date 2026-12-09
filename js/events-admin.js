// Events & flyers (admins): add an event once and it shows on the Events Registration page and the Portal Home announcement board.
// It is hidden the day after the event and permanently deleted 7 days later (supabase/events.sql).
document.addEventListener('rco-auth-ready', async e => {
  const me = e.detail;
  const $ = s => document.querySelector(s);
  if (!me.can('events')) { $('#ev-denied').hidden = false; $('#ev-app').hidden = true; return; }
  $('#ev-app').hidden = false;

  const sb = window.rcoAuth.client;
  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => { if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v); });
    kids.flat().forEach(k => { if (k != null) n.append(k); });
    return n;
  };
  const msg = (t, ok) => { const m = $('#ev-msg'); m.textContent = t || ''; m.className = 'rost-msg ' + (ok ? 'is-ok' : 'is-bad'); };
  const { data: myId } = await sb.rpc('my_member_id');
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const niceDate = iso => { const [y, m, d] = iso.split('-').map(Number); return `${MONTHS[m - 1]} ${d}, ${y}`; };
  const todayIso = () => { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
  const flyerUrl = p => sb.storage.from('event-flyers').getPublicUrl(p).data.publicUrl;

  const CHAPTER_CAL = 'rhochiomega1908@gmail.com';
  // a Google Calendar link with the event filled in and the chapter calendar pre-selected; the admin just taps Save
  function calUrl(ev) {
    if (!window.rcoCal) return null;
    return window.rcoCal.googleEvent({ title: ev.title, start: ev.start_time ? `${ev.event_date}T${ev.start_time}` : ev.event_date,
      end: ev.start_time && ev.end_time ? `${ev.event_date}T${ev.end_time}` : undefined, where: ev.location || undefined, note: ev.description || undefined, src: CHAPTER_CAL });
  }
  function showCalStep(ev) {
    const box = $('#ev-cal'), href = calUrl(ev);
    if (!href) { box.hidden = true; return; }
    box.replaceChildren(el('strong', { text: 'One more step: put it on the chapter Google Calendar.' }),
      el('div', { text: 'Google opens with everything filled in. Sign in as the chapter account if asked, then tap Save.' }),
      el('a', { class: 'btn btn-ivy btn-sm', href, target: '_blank', rel: 'noopener', text: 'Add to chapter Google Calendar' }));
    box.hidden = false;
  }

  let events = [];
  let editing = null;          // the event being edited, or null when adding
  const f = { title: $('#ev-title'), date: $('#ev-date'), start: $('#ev-start'), end: $('#ev-end'), where: $('#ev-where'), desc: $('#ev-desc'),
    price: $('#ev-price'), url: $('#ev-rsvp-url'), rsvp: $('#ev-rsvp'), file: $('#ev-file'),
    join: $('#ev-join'), meeting: $('#ev-meeting'), rsvpOn: $('#ev-rsvp-on'), cap: $('#ev-cap'), maxg: $('#ev-maxg') };
  const showOpts = () => { $('#ev-rsvp-opts').hidden = !f.rsvpOn.checked; };
  f.rsvpOn.addEventListener('change', showOpts);

  // shrink the flyer to at most 1800 px on the long side, as a JPEG (keeps small print readable)
  async function shrink(file) {
    let w, h, draw;
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      w = bmp.width; h = bmp.height; draw = (ctx, cw, ch) => ctx.drawImage(bmp, 0, 0, cw, ch);
    } catch (err) {
      const url = URL.createObjectURL(file);
      const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
      w = img.naturalWidth; h = img.naturalHeight; draw = (ctx, cw, ch) => { ctx.drawImage(img, 0, 0, cw, ch); URL.revokeObjectURL(url); };
    }
    const k = Math.min(1, 1800 / Math.max(w, h));
    const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); draw(ctx, c.width, c.height);
    return new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('encode'))), 'image/jpeg', 0.86));
  }

  function resetForm() {
    editing = null; $('#ev-form').reset(); showOpts(); $('#ev-form-h').textContent = 'Add an event'; $('#ev-save').textContent = 'Add event';
    $('#ev-cancel').hidden = true; $('#ev-flyer-now').replaceChildren(); document.querySelector('.ev-check').hidden = false;
  }
  function startEdit(ev) {
    editing = ev; $('#ev-form-h').textContent = 'Change this event'; $('#ev-save').textContent = 'Save changes'; $('#ev-cancel').hidden = false;
    f.title.value = ev.title; f.date.value = ev.event_date; f.start.value = ev.start_time || ''; f.end.value = ev.end_time || '';
    f.where.value = ev.location || ''; f.desc.value = ev.description || ''; f.price.value = ev.price_text || ''; f.url.value = ev.rsvp_url || ''; f.rsvp.value = ev.rsvp_text || '';
    f.join.value = ev.join_url || ''; f.meeting.checked = !!ev.is_meeting; f.rsvpOn.checked = !!ev.rsvp_on; f.cap.value = ev.rsvp_capacity || ''; f.maxg.value = String(ev.rsvp_max_guests || 0); showOpts();
    f.file.value = ''; $('#ev-notify').checked = false; document.querySelector('.ev-check').hidden = true;
    $('#ev-flyer-now').replaceChildren(...(ev.flyer_path ? [el('img', { src: flyerUrl(ev.flyer_path), alt: 'Current flyer' }), el('span', { text: 'Current flyer. Choose a new picture only if you want to replace it.' })] : [el('span', { text: 'No flyer yet.' })]));
    msg('', true); $('#ev-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  $('#ev-cancel').addEventListener('click', () => { resetForm(); msg('', true); });

  $('#ev-form').addEventListener('submit', async ev => {
    ev.preventDefault();
    const title = f.title.value.trim();
    if (!title) { msg('Please type the event name.'); return; }
    if (!f.date.value) { msg('Please choose the date.'); return; }
    if (f.end.value && !f.start.value) { msg('Please add a start time too, or clear the end time.'); return; }
    const url = f.url.value.trim();
    if (url && !/^https?:\/\//i.test(url)) { msg('The RSVP link must start with https://'); return; }
    const join = window.rcoJoin.clean(f.join.value);
    if (f.join.value.trim() && !join) { msg('The meeting link does not look right. Copy it again from Zoom or Google Meet.'); return; }
    const btn = $('#ev-save'); btn.disabled = true; msg('Saving…', true);
    let newPath = null;
    try {
      if (f.file.files && f.file.files[0]) {
        const blob = await shrink(f.file.files[0]);
        newPath = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2)) + '.jpg';
        const up = await sb.storage.from('event-flyers').upload(newPath, blob, { contentType: 'image/jpeg', upsert: false });
        if (up.error) throw up.error;
      }
      const row = { title, event_date: f.date.value, start_time: f.start.value || null, end_time: f.end.value || null, location: f.where.value.trim() || null,
        description: f.desc.value.trim() || null, price_text: f.price.value.trim() || null, rsvp_text: f.rsvp.value.trim() || null, rsvp_url: url || null };
      // only touch the RSVP settings when they are in use, so events still save before supabase/rsvp.sql has been run
      if (f.rsvpOn.checked || (editing && editing.rsvp_on)) Object.assign(row, { rsvp_on: f.rsvpOn.checked,
        rsvp_capacity: f.rsvpOn.checked && f.cap.value ? (Math.max(1, Math.min(2000, parseInt(f.cap.value, 10) || 0)) || null) : null,
        rsvp_max_guests: f.rsvpOn.checked ? parseInt(f.maxg.value, 10) || 0 : 0 });
      if (join || (editing && editing.join_url)) row.join_url = join;
      const meeting = f.rsvpOn.checked && f.meeting.checked;
      if (meeting || (editing && editing.is_meeting)) row.is_meeting = meeting;
      if (newPath) row.flyer_path = newPath;
      let res;
      if (editing) res = await sb.from('chapter_events').update(row).eq('id', editing.id);
      else res = await sb.from('chapter_events').insert({ ...row, created_by: myId });
      if (res.error) { if (newPath) sb.storage.from('event-flyers').remove([newPath]); throw res.error; }
      if (editing && newPath && editing.flyer_path) sb.storage.from('event-flyers').remove([editing.flyer_path]);   // the replaced picture
      const editing_was = !!editing;
      let note = editing ? 'Saved.' : 'Added. It is on the Events Registration page and the announcement board now.';
      if (!editing && $('#ev-notify').checked) {
        try {
          const ins = await sb.from('notifications').insert({ title: 'New event', body: (title + ' · ' + niceDate(row.event_date) + (row.rsvp_on ? ' · Tap to register.' : '')).slice(0, 240), audience: 'all', url: 'portal-events.html', created_by: myId });
          if (!ins.error) await sb.functions.invoke('send-reminders', { body: {} });
        } catch (err) { note += ' (The phone notification could not be sent.)'; }
      }
      resetForm(); msg(note, true); $('#ev-cal').hidden = true; if (!editing_was) showCalStep(row); await load();
    } catch (err) {
      msg('That could not be saved. Have the events SQL and the RSVP SQL been run (supabase/events.sql, rsvp.sql, meeting-links.sql, tickets.sql)? Please try again.');
    } finally { btn.disabled = false; }
  });

  let counts = new Map();
  const csvCell = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  function showWho(ev, holder) {
    holder.replaceChildren(el('p', { class: 'ev-note', text: 'Loading…' }));
    sb.rpc('event_rsvp_list', { p_event: ev.id }).then(({ data, error }) => {
      if (error) { holder.replaceChildren(el('p', { class: 'ev-note', text: 'The list could not be loaded.' })); return; }
      const rows = data || [];
      if (!rows.length) { holder.replaceChildren(el('p', { class: 'ev-note', text: 'No RSVPs yet.' })); return; }
      const dl = el('button', { type: 'button', class: 'btn btn-ghost btn-sm', text: 'Download the list (CSV)' });
      dl.addEventListener('click', () => {
        const lines = [['Name', 'Email', 'Guests', 'Total people'].map(csvCell).join(',')]
          .concat(rows.map(r => [r.full_name || '', r.email, r.guests, 1 + r.guests].map(csvCell).join(',')));
        const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
        const a = el('a', { href: URL.createObjectURL(blob), download: (ev.title || 'event').replace(/[^\w]+/g, '-').toLowerCase() + '-rsvps.csv' });
        document.body.append(a); a.click(); a.remove();
      });
      holder.replaceChildren(
        el('ul', { class: 'ev-who' }, rows.map(r => el('li', {}, el('span', { text: r.full_name || r.email }), el('em', { text: r.guests ? '+ ' + r.guests + (r.guests === 1 ? ' guest' : ' guests') : '' })))),
        dl);
    });
  }

  function render() {
    const box = $('#ev-list');
    if (!events.length) { box.replaceChildren(el('p', { class: 'ev-empty', text: 'No events yet. Add the first one above.' })); return; }
    box.replaceChildren(...events.map(ev => {
      const past = ev.event_date < todayIso();
      const del = el('button', { type: 'button', class: 'ev-del', text: 'Delete' });
      const edit = el('button', { type: 'button', class: 'btn btn-ghost btn-sm', text: 'Change' });
      const calHref = calUrl(ev);
      const btns = el('div', { class: 'ev-btns' }, calHref && !past ? el('a', { class: 'ev-del', style: 'text-decoration:underline;color:var(--ivy,#1f5a3d)', href: calHref, target: '_blank', rel: 'noopener', text: 'Add to chapter calendar' }) : null, edit, del);
      edit.addEventListener('click', () => startEdit(ev));
      del.addEventListener('click', () => {
        const yes = el('button', { type: 'button', class: 'btn btn-ivy btn-sm', text: 'Yes, delete' });
        const no = el('button', { type: 'button', class: 'ev-del', text: 'Keep' });
        btns.replaceChildren(el('span', { class: 'ev-note', text: 'Delete for good?' }), yes, no);
        no.addEventListener('click', render);
        yes.addEventListener('click', async () => {
          yes.disabled = true;
          const { error } = await sb.from('chapter_events').delete().eq('id', ev.id);
          if (error) { msg('That could not be deleted. Please try again.'); render(); return; }
          if (ev.flyer_path) sb.storage.from('event-flyers').remove([ev.flyer_path]);
          if (editing && editing.id === ev.id) resetForm();
          msg('Deleted.', true); load();
        });
      });
      const c = counts.get(ev.id) || { sorors: 0, guests: 0, total: 0 };
      const who = el('div', { class: 'ev-whobox', hidden: true });
      let rsvpLine = null;
      if (ev.rsvp_on) {
        const see = el('button', { type: 'button', class: 'ev-del', style: 'color:var(--ivy,#1f5a3d)', text: 'See who is coming' });
        see.addEventListener('click', () => { who.hidden = !who.hidden; if (!who.hidden) showWho(ev, who); });
        rsvpLine = el('span', { class: 'ev-rsvp-line' }, el('strong', { text: c.total + ' going' }),
          el('span', { text: ' (' + c.sorors + (c.sorors === 1 ? ' soror, ' : ' sorors, ') + c.guests + ' guests' + (ev.rsvp_capacity ? ' · limit ' + ev.rsvp_capacity : '') + ') ' }), see);
      }
      return el('article', { class: 'ev-item' },
        ev.flyer_path ? el('img', { src: flyerUrl(ev.flyer_path), alt: '', loading: 'lazy' }) : el('div', { class: 'ev-ph', 'aria-hidden': 'true', text: '📅' }),
        el('div', { class: 'ev-info' }, el('strong', { text: ev.title }),
          el('span', { text: niceDate(ev.event_date) + (ev.start_time ? ' · ' + ev.start_time : '') + (ev.location ? ' · ' + ev.location : '') }),
          rsvpLine, who,
          past ? el('span', { class: 'ev-past', text: 'Ended: hidden from sorors' }) : null),
        btns);
    }));
  }

  async function load() {
    const { data, error } = await sb.from('chapter_events').select('*').order('event_date', { ascending: true });
    if (error) { msg('Events could not be loaded. Has the events SQL been run (supabase/events.sql)?'); return; }
    events = data || [];
    counts = new Map();
    if (events.some(e => e.rsvp_on)) { const h = await sb.rpc('event_headcounts'); if (!h.error) (h.data || []).forEach(r => counts.set(r.event_id, r)); }
    render();
  }
  load();
});
