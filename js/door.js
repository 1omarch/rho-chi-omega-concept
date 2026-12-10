// Front desk (supabase/tickets.sql + frontdesk.sql). Two ways to check a soror in:
//   1. point the phone camera at her ticket's QR code (it opens this page)
//   2. type her name in the list for today
(function () {
  const m = location.hash.match(/^#t=([0-9a-f-]{36})$/i);
  if (m) { try { sessionStorage.setItem('rco-ticket', m[1]); } catch (e) { /* ignore */ } }   // kept if she has to sign in first

  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => { if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v); });
    kids.flat().forEach(k => { if (k != null) n.append(k); });
    return n;
  };

  document.addEventListener('rco-auth-ready', async () => {
    const box = document.getElementById('door-result'), list = document.getElementById('door-today');
    if (!box || !list) return;
    const sb = window.rcoAuth.client;
    let code = m && m[1];
    if (!code) { try { code = sessionStorage.getItem('rco-ticket'); } catch (e) { /* ignore */ } }
    const show = (kind, title, ...lines) => {
      box.className = 'door-card is-' + kind;
      box.replaceChildren(el('h2', { text: title }), ...lines.filter(Boolean).map(t => el('p', { text: t })));
    };

    if (code) {
      const { data, error } = await sb.rpc('ticket_scan', { p_code: code });
      try { sessionStorage.removeItem('rco-ticket'); } catch (e) { /* ignore */ }
      if (error || !data) show('bad', 'That did not go through', 'Check the internet connection and scan again.');
      else if (data.status === 'not_staff') show('info', 'Show this code at the front desk', 'The person at the desk scans it with their phone.');
      else if (data.status === 'unknown') show('bad', 'Not a current ticket', 'The registration may have been cancelled. Check her in by name instead.');
      else if (data.status === 'wrong_day') show('bad', 'Wrong day', 'This ticket is for ' + data.title + ' on ' + data.date + '.');
      else show(data.again ? 'warn' : 'ok', data.again ? data.name + ' was already checked in' : '✓ ' + data.name + ' is checked in',
        data.title,
        data.guests ? 'Registered with ' + data.guests + (data.guests === 1 ? ' guest' : ' guests') : '',
        data.cost && !/^\s*free\b/i.test(data.cost) ? 'This event has a cost (' + data.cost + '). Please check payment.' : '',
        data.present != null ? data.present + ' present at this meeting' : '',
        'To check in the next soror, open your camera again.');
    }

    // today's check-in lists (only for people with front desk access)
    const today = await sb.rpc('door_today');
    if (today.error || !today.data) { if (!code) show('info', 'Ready to scan', 'Open your phone’s camera and point it at a soror’s QR code.'); return; }
    if (!today.data.allowed) { if (!code) show('info', 'Front desk only', 'This page is for the sorors checking people in at the door.'); return; }
    const items = today.data.items || [];
    if (!code) show('info', 'Ready to scan', 'Open your phone’s camera and point it at a soror’s QR code.', items.length ? 'No code? Check her in by name below.' : 'To check sorors in at a meeting, start it below.');
    list.replaceChildren(...items.map(block));
    if (!items.some(i => i.is_meeting)) list.prepend(startMeeting());

    function startMeeting() {
      const title = el('input', { type: 'text', class: 'door-search', maxlength: '80', value: 'Chapter meeting', 'aria-label': 'Name of the meeting' });
      const go = el('button', { type: 'button', class: 'btn btn-ivy door-start', text: 'Start meeting check-in' });
      const msg = el('p', { class: 'door-msg', role: 'status' });
      go.addEventListener('click', async () => {
        go.disabled = true;
        const { error } = await sb.rpc('door_start_meeting', { p_title: title.value });
        if (error) { go.disabled = false; msg.textContent = 'That did not start. Please try again.'; return; }
        location.reload();
      });
      return el('section', { class: 'door-block' }, el('h3', { text: 'Holding a meeting today?' }),
        el('p', { text: 'Start it here, then check sorors in as they arrive.' }), title, go, msg);
    }

    function block(item) {
      const count = el('p', { class: 'door-count', text: item.present + ' present' });
      const search = el('input', { type: 'search', class: 'door-search', placeholder: 'Type her name…', autocomplete: 'off', 'aria-label': 'Check in by name for ' + item.title });
      const results = el('ul', { class: 'door-names' });
      const msg = el('p', { class: 'door-msg', role: 'status' });
      let people = [];
      const draw = () => {
        const q = search.value.trim().toLowerCase();
        const hits = q.length < 2 ? [] : people.filter(p => p.full_name.toLowerCase().includes(q)).slice(0, 8);
        results.replaceChildren(...hits.map(p => {
          const b = el('button', { type: 'button', disabled: p.present }, el('span', { text: p.full_name }), el('b', { text: p.present ? '✓ Here' : 'Check in' }));
          b.addEventListener('click', async () => {
            b.disabled = true;
            const { error } = await sb.rpc('door_mark', { p_kind: item.kind, p_id: item.id, p_member: p.member_id });
            if (error) { b.disabled = false; msg.textContent = 'That did not go through. Please try again.'; return; }
            msg.textContent = '✓ ' + p.full_name + ' is checked in.';
            search.value = '';
            await load();
            search.focus();
          });
          return el('li', {}, b);
        }));
        if (q.length >= 2 && !hits.length) results.append(el('li', { class: 'door-none', text: item.is_meeting ? 'No soror by that name.' : 'No registration under that name.' }));
      };
      async function load() {
        const { data, error } = await sb.rpc('door_people', { p_kind: item.kind, p_id: item.id });
        if (error) { msg.textContent = 'The names could not be loaded. Please refresh.'; return; }
        people = data || [];
        count.textContent = people.filter(p => p.present).length + ' present';
        draw();
      }
      search.addEventListener('input', draw);
      load();
      return el('section', { class: 'door-block' }, el('h3', { text: item.title }), count, search, results, msg);
    }
  });
})();
