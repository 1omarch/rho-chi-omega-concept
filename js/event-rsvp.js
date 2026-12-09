// Events Registration: free RSVP with a headcount (supabase/rsvp.sql).
// Cards an officer marked "Collect RSVPs on this site" get an RSVP box: pick how many guests, tap RSVP, see the totals.
// Extra guests are tickets the soror buys herself, so only sorors sign in. Names are visible to officers only.
document.addEventListener('rco-auth-ready', async () => {
  if (window.rcoEventsLoaded) await window.rcoEventsLoaded;
  const cards = Array.from(document.querySelectorAll('.reg-card[data-rsvp-site]'));
  if (!cards.length) return;
  const sb = window.rcoAuth.client;
  const { data: myId } = await sb.rpc('my_member_id');
  if (!myId) return;

  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => { if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v); });
    kids.flat().forEach(k => { if (k != null && k !== '') n.append(k); });
    return n;
  };

  const mine = new Map();        // event id -> my guests
  const totals = new Map();      // event id -> { sorors, guests, total }
  async function refresh() {
    const [a, b] = await Promise.all([sb.from('event_rsvps').select('event_id,guests').eq('member_id', myId), sb.rpc('event_headcounts')]);
    if (a.error || b.error) return false;                    // rsvp.sql has not been run yet: leave the cards as they are
    mine.clear(); (a.data || []).forEach(r => mine.set(r.event_id, r.guests));
    totals.clear(); (b.data || []).forEach(r => totals.set(r.event_id, r));
    return true;
  }
  if (!(await refresh())) return;

  cards.forEach(card => {
    const id = card.dataset.live, title = (card.querySelector('h3') || {}).textContent, date = card.dataset.expires || null;
    const maxGuests = Number(card.dataset.maxGuests) || 0, cap = Number(card.dataset.capacity) || 0;
    const body = card.querySelector('.rc-body');
    if (!id || !title || !body) return;
    const box = el('div', { class: 'rc-rsvp-site' });
    body.append(box);
    let note = '';

    // keep "My Involvement" on her profile in step with the RSVP
    async function syncProfile(on) {
      try {
        if (on) {
          const have = await sb.from('member_activity').select('id').eq('member_id', myId).eq('kind', 'rsvp').eq('title', title).limit(1);
          if (!have.error && !(have.data || []).length) await sb.from('member_activity').insert({ member_id: myId, kind: 'rsvp', title, event_date: date });
        } else {
          await sb.from('member_activity').delete().eq('member_id', myId).eq('kind', 'rsvp').eq('title', title);
        }
      } catch (err) { /* the RSVP itself is saved; the profile list is a nice-to-have */ }
    }

    function draw() {
      box.replaceChildren();
      const t = totals.get(id) || { sorors: 0, guests: 0, total: 0 };
      const going = mine.has(id);
      const left = cap ? Math.max(cap - t.total, 0) : null;
      box.append(el('div', { class: 'rr-count' },
        el('strong', { text: t.total + (t.total === 1 ? ' person' : ' people') + ' going' }),
        t.guests ? el('span', { text: ' (' + t.sorors + (t.sorors === 1 ? ' soror + ' : ' sorors + ') + t.guests + (t.guests === 1 ? ' guest' : ' guests') + ')' }) : null,
        cap ? el('span', { class: 'rr-left' + (left === 0 ? ' is-full' : ''), text: left === 0 ? ' · Full' : ' · ' + left + ' spots left' }) : null));

      const sel = el('select', { class: 'rr-guests', id: 'rr-' + id, 'aria-label': 'Extra guests' });
      for (let i = 0; i <= maxGuests; i++) sel.append(el('option', { value: String(i), text: i === 0 ? 'Just me' : i === 1 ? 'Me + 1 guest' : 'Me + ' + i + ' guests' }));
      sel.value = String(going ? Math.min(mine.get(id), maxGuests) : 0);

      const go = el('button', { type: 'button', class: 'rc-add', text: going ? 'Update' : 'Register' });
      go.addEventListener('click', async () => {
        go.disabled = true; note = '';
        const { data, error } = await sb.rpc('event_rsvp_set', { p_event: id, p_guests: Number(sel.value) });
        if (error || !data) note = 'That could not be saved. Please try again.';
        else if (data.status === 'ok') { await syncProfile(true); note = going ? 'Updated.' : 'You are registered. Your ticket is on your profile.'; }
        else if (data.status === 'full') note = data.left > 0 ? 'Only ' + data.left + ' spots are left. Please choose fewer guests.' : 'Sorry, this event is full.';
        else if (data.status === 'too_many_guests') note = 'You can bring up to ' + data.max + ' guests.';
        else note = 'Registration is closed for this event.';
        await refresh(); draw();
      });

      if (going) {
        box.append(el('div', { class: 'rr-on', text: '✓ You are registered' + (mine.get(id) ? ' with ' + mine.get(id) + (mine.get(id) === 1 ? ' guest' : ' guests') : '') }));
      }
      if (maxGuests > 0) box.append(el('div', { class: 'rr-row' }, el('label', { for: 'rr-' + id, class: 'rr-lab', text: 'Who is coming?' }), sel));
      else sel.hidden = true;
      box.append(el('div', { class: 'rr-row' }, (maxGuests > 0 || !going) ? go : null));
      if (maxGuests > 0) box.append(el('p', { class: 'rr-hint', text: 'Extra tickets are bought through you, so please count your guests here.' }));
      if (going) {
        box.append(el('div', { class: 'rr-row' }, el('a', { class: 'btn btn-ivy btn-sm', href: 'portal-profile.html#tickets', text: 'My ticket (QR code)' })));
        if (date && window.rcoCal) {
          const ev = { title, start: card.dataset.calStart || date, end: card.dataset.calEnd || undefined, where: card.dataset.calWhere || undefined };
          box.append(el('div', { class: 'rr-row' }, el('a', { class: 'rc-cal', href: window.rcoCal.googleEvent(ev), target: '_blank', rel: 'noopener', text: 'Add to Google Calendar' }),
            el('a', { class: 'rc-cal', href: window.rcoCal.icsEvent(ev), download: 'event.ics', text: 'Apple / Outlook' })));
        }
        const rm = el('button', { type: 'button', class: 'rc-rm', text: 'Cancel my registration' });
        rm.addEventListener('click', async () => {
          rm.disabled = true;
          const { error } = await sb.rpc('event_rsvp_cancel', { p_event: id });
          note = error ? 'That could not be cancelled. Please try again.' : 'Your registration was cancelled.';
          if (!error) await syncProfile(false);
          await refresh(); draw();
        });
        box.append(rm);
      }
      if (note) box.append(el('p', { class: 'rr-note', role: 'status', text: note }));
    }
    draw();
  });
});
