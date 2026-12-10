// My Profile > "My attendance" (supabase/my-attendance.sql): the meetings and events she was checked in to,
// a way to send a photo for one she missed checking in at, and a printable record for running for office.
(function () {
  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => { if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v); });
    kids.flat().forEach(k => { if (k != null) n.append(k); });
    return n;
  };
  const niceDay = d => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date());
  const HOW = { checkin: 'Checked in', door: 'Checked in at the door', photo: 'Photo approved', officer: 'Added by an officer' };

  // shrink the picture on her phone before it is sent
  async function shrink(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
      const k = Math.min(1, 1400 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      return await new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('encode'))), 'image/jpeg', 0.8));
    } finally { URL.revokeObjectURL(url); }
  }

  document.addEventListener('rco-auth-ready', async e => {
    const me = e.detail;
    const host = document.getElementById('pf-attendance');
    if (!host) return;
    const sb = window.rcoAuth.client;
    const { data: myId } = await sb.rpc('my_member_id');
    if (!myId) return;

    const body = el('div', { class: 'ma-body' });
    let rows = [];

    async function load() {
      const { data, error } = await sb.from('attendance').select('id,title,event_date,kind,source,status').eq('member_id', myId).order('event_date', { ascending: false });
      if (error) return false;
      rows = data || [];
      return true;
    }
    if (!await load()) return;                       // my-attendance.sql has not been run yet: show nothing
    host.replaceChildren(el('div', { class: 'pf-card' }, el('h3', { text: 'My attendance' }), body));

    function print() {
      const good = rows.filter(r => r.status === 'approved');
      document.getElementById('print-sheet')?.remove();
      const sheet = el('div', { id: 'print-sheet' },
        el('h1', { text: 'Rho Chi Omega Chapter: Attendance Record' }),
        el('p', {}, el('strong', { text: me.name }), ' · Printed ' + niceDay(today())),
        el('p', {}, el('strong', { text: 'Meetings: ' + good.filter(r => r.kind === 'meeting').length + '     Events: ' + good.filter(r => r.kind === 'event').length })),
        el('table', {}, el('thead', {}, el('tr', {}, el('th', { text: 'Date' }), el('th', { text: 'Meeting or event' }), el('th', { text: 'How it was confirmed' }))),
          el('tbody', {}, good.map(r => el('tr', {}, el('td', { text: niceDay(r.event_date) }), el('td', { text: r.title }), el('td', { text: HOW[r.source] || '' }))))),
        el('p', { class: 'at-sign', text: 'Officer signature: ______________________________      Date: ______________' }));
      document.body.append(sheet);
      document.body.classList.add('printing-sheet');
      const done = () => { document.body.classList.remove('printing-sheet'); sheet.remove(); window.removeEventListener('afterprint', done); };
      window.addEventListener('afterprint', done);
      window.print();
    }

    /* ---------- the form for a missed check-in ---------- */
    const name = el('input', { type: 'text', id: 'ma-title', maxlength: '80', placeholder: 'Family Skate Party', autocomplete: 'off' });
    const date = el('input', { type: 'date', id: 'ma-date', max: today() });
    const kind = el('select', { id: 'ma-kind' }, el('option', { value: 'event', text: 'Event' }), el('option', { value: 'meeting', text: 'Meeting' }));
    const photo = el('input', { type: 'file', id: 'ma-photo', accept: 'image/*' });
    const send = el('button', { type: 'submit', class: 'btn btn-ivy', text: 'Send for approval' });
    const msg = el('p', { class: 'ma-msg', role: 'status' });
    const form = el('form', { class: 'ma-form', novalidate: true },
      el('label', { for: 'ma-title', text: 'What did you attend?' }), name,
      el('label', { for: 'ma-date', text: 'Date' }), date,
      el('label', { for: 'ma-kind', text: 'Type' }), kind,
      el('label', { for: 'ma-photo', text: 'Photo of you there' }), photo,
      send, msg);
    const proof = el('details', { class: 'ma-proof' }, el('summary', { text: 'Missed check-in? Send a photo' }), form);
    form.addEventListener('submit', async ev => {
      ev.preventDefault();
      const f = photo.files && photo.files[0];
      if (!name.value.trim() || !date.value || !f) { msg.textContent = 'Please fill in the name and date, and choose a photo.'; return; }
      if (date.value > today()) { msg.textContent = 'That date is in the future.'; return; }
      send.disabled = true; msg.textContent = 'Sending…';
      let path = null;
      try {
        const blob = await shrink(f);
        path = myId + '/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.jpg';
        const up = await sb.storage.from('attendance-proof').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
        if (up.error) { path = null; throw up.error; }
        const { error } = await sb.from('attendance').insert({ member_id: myId, title: name.value.trim(), event_date: date.value, kind: kind.value, source: 'photo', status: 'pending', photo_path: path });
        if (error) throw error;
        form.reset();
        msg.textContent = 'Sent. It will count once an officer approves it.';
        await load(); draw();
      } catch (err) {
        if (path) sb.storage.from('attendance-proof').remove([path]);
        msg.textContent = err && err.code === '23505' ? 'That one is already on your list.' : 'That did not send. Please try again with a different photo.';
      } finally { send.disabled = false; }
    });

    const top = el('div');
    body.append(top, proof);

    function draw() {
      const good = rows.filter(r => r.status === 'approved');
      const count = k => good.filter(r => r.kind === k).length;
      const stat = (n, label) => el('div', { class: 'ma-stat' }, el('b', { text: String(n) }), el('span', { text: label }));
      const line = r => {
        const tag = r.status === 'approved' ? HOW[r.source] : r.status === 'pending' ? 'Waiting for approval' : 'Not approved';
        const li = el('li', {}, el('span', { class: 'ma-what' }, el('strong', { text: r.title }), el('small', { text: niceDay(r.event_date) })),
          el('span', { class: 'ma-tag is-' + r.status, text: tag }));
        if (r.status !== 'approved') {
          const x = el('button', { type: 'button', class: 'ma-remove', text: 'Remove' });
          x.addEventListener('click', async () => { x.disabled = true; await sb.from('attendance').delete().eq('id', r.id); await load(); draw(); });
          li.append(x);
        }
        return li;
      };
      const btn = el('button', { type: 'button', class: 'btn btn-ghost btn-sm', text: 'Print my record' });
      btn.addEventListener('click', print);
      top.replaceChildren(
        el('div', { class: 'ma-stats' }, stat(count('meeting'), 'Meetings'), stat(count('event'), 'Events')),
        rows.length ? el('ul', { class: 'ma-list' }, rows.map(line))
          : el('p', { class: 'ma-empty', text: 'Nothing here yet. When you are checked in at a meeting or event, it shows up here by itself.' }),
        ...(good.length ? [btn] : []));
    }
    draw();
  });
})();
