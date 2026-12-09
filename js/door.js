// The page a ticket's QR code opens (supabase/tickets.sql). The front desk, signed in, points the phone camera at a
// soror's code: she is checked in, and for a chapter meeting counted in attendance.
(function () {
  const m = location.hash.match(/^#t=([0-9a-f-]{36})$/i);
  if (m) { try { sessionStorage.setItem('rco-ticket', m[1]); } catch (e) { /* ignore */ } }   // kept if she has to sign in first
  document.addEventListener('rco-auth-ready', async () => {
    const box = document.getElementById('door-result');
    if (!box) return;
    let code = m && m[1];
    if (!code) { try { code = sessionStorage.getItem('rco-ticket'); } catch (e) { /* ignore */ } }
    const show = (kind, title, ...lines) => {
      box.className = 'door-card is-' + kind;
      const h = document.createElement('h2'); h.textContent = title;
      box.replaceChildren(h, ...lines.filter(Boolean).map(t => { const p = document.createElement('p'); p.textContent = t; return p; }));
    };
    if (!code) { show('info', 'Ready to scan', 'Open your phone’s camera and point it at a soror’s QR code.'); return; }
    const { data, error } = await window.rcoAuth.client.rpc('ticket_scan', { p_code: code });
    try { sessionStorage.removeItem('rco-ticket'); } catch (e) { /* ignore */ }
    if (error || !data) { show('bad', 'That did not go through', 'Check the internet connection and scan again.'); return; }
    const next = 'To check in the next soror, open your camera again.';
    if (data.status === 'not_staff') show('info', 'Show this code at the front desk', 'The person at the desk scans it with their phone.');
    else if (data.status === 'unknown') show('bad', 'Not a current ticket', 'The registration may have been cancelled. Check her in by name instead.');
    else if (data.status === 'wrong_day') show('bad', 'Wrong day', 'This ticket is for ' + data.title + ' on ' + data.date + '.');
    else show(data.again ? 'warn' : 'ok', data.again ? data.name + ' was already checked in' : '✓ ' + data.name + ' is checked in',
      data.title,
      data.guests ? 'Registered with ' + data.guests + (data.guests === 1 ? ' guest' : ' guests') : '',
      data.cost && !/^\s*free\b/i.test(data.cost) ? 'This event has a cost (' + data.cost + '). Please check payment.' : '',
      data.present != null ? data.present + ' present at this meeting' : '',
      next);
  });
})();
