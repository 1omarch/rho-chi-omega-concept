// My Profile > My tickets (supabase/tickets.sql): one QR code for each event she registered for.
// The picture is drawn here from a private code; nothing is stored. Tickets disappear the day after the event.
document.addEventListener('rco-auth-ready', async e => {
  const box = document.getElementById('pf-tickets');
  if (!box || typeof qrcode !== 'function') return;
  const sb = window.rcoAuth.client;
  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => { if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v); });
    kids.flat().forEach(k => { if (k != null) n.append(k); });
    return n;
  };
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date());
  const day = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }); };
  const clock = hm => { const [h, m] = hm.split(':').map(Number); return (h % 12 || 12) + ':' + String(m).padStart(2, '0') + ' ' + (h >= 12 ? 'PM' : 'AM'); };

  try {
    const { data: myId } = await sb.rpc('my_member_id');
    const mine = await sb.from('event_rsvps').select('event_id,guests,code,checked_in_at').eq('member_id', myId);
    if (mine.error || !(mine.data || []).length) return;
    const evs = await sb.from('chapter_events').select('*').in('id', mine.data.map(r => r.event_id)).gte('event_date', today).order('event_date');
    if (evs.error || !(evs.data || []).length) return;

    const tickets = evs.data.map(ev => {
      const r = mine.data.find(x => x.event_id === ev.id);
      const qr = qrcode(0, 'M');
      qr.addData(new URL('portal-door.html#t=' + r.code, location.href).href);
      qr.make();
      const art = el('div', { class: 'tk-qr', role: 'img', 'aria-label': 'QR code for ' + ev.title });
      art.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 8, scalable: true });       // drawn locally from our own address
      const ticket = el('article', { class: 'tk-card' }, art, el('div', { class: 'tk-info' },
        el('strong', { text: ev.title }),
        el('span', { text: day(ev.event_date) + (ev.start_time ? ' · ' + clock(ev.start_time) : '') }),
        ev.location ? el('span', { text: ev.location }) : null,
        el('span', { class: 'tk-who', text: e.detail.name + (r.guests ? ' + ' + r.guests + (r.guests === 1 ? ' guest' : ' guests') : '') }),
        el('span', { class: 'tk-hint', text: r.checked_in_at ? '✓ You are checked in.' : 'Show this at the door.' }),
        ev.price_text && !/^\s*free\b/i.test(ev.price_text) ? el('span', { class: 'tk-cost', text: 'Cost: ' + ev.price_text + '. This code shows you registered, not that you paid.' }) : null));
      const print = el('button', { type: 'button', class: 'btn btn-ghost btn-sm', text: 'Print' });
      print.addEventListener('click', () => {
        document.getElementById('print-sheet')?.remove();
        const sheet = el('div', { id: 'print-sheet' }, el('h1', { text: 'Rho Chi Omega Chapter' }), ticket.cloneNode(true));
        sheet.querySelector('button')?.remove();
        document.body.append(sheet);
        document.body.classList.add('printing-sheet');
        const done = () => { document.body.classList.remove('printing-sheet'); sheet.remove(); window.removeEventListener('afterprint', done); };
        window.addEventListener('afterprint', done);
        window.print();
      });
      ticket.querySelector('.tk-info').append(print);
      return ticket;
    });
    box.replaceChildren(el('section', { class: 'tk', id: 'tickets', 'aria-labelledby': 'tk-h' }, el('h2', { id: 'tk-h', class: 'tk-h', text: 'My tickets' }), el('div', { class: 'tk-list' }, tickets)));
    if (location.hash === '#tickets') box.scrollIntoView({ block: 'start' });
  } catch (err) { /* the rest of the profile still works */ }
});
