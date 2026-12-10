// Officer Tools > Attendance (supabase/my-attendance.sql), for people with Meeting tools:
//   * approve or turn down photo proof
//   * look up one soror's record, add an event by hand, or remove a mistake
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

  document.addEventListener('rco-auth-ready', async e => {
    const me = e.detail;
    const $ = s => document.querySelector(s);
    if (!me.can('meeting')) { $('#ar-denied').hidden = false; return; }
    $('#ar-app').hidden = false;
    const sb = window.rcoAuth.client;
    const waitBox = $('#ar-waiting'), who = $('#ar-who'), record = $('#ar-record'), addForm = $('#ar-add'), addMsg = $('#ar-add-msg');
    $('#ar-date').max = today();

    async function waiting() {
      const { data, error } = await sb.rpc('attendance_waiting');
      if (error) { waitBox.replaceChildren(el('p', { class: 'ma-empty', text: 'This is not set up yet. Run supabase/my-attendance.sql, then refresh.' })); return; }
      if (!data.length) { waitBox.replaceChildren(el('p', { class: 'ma-empty', text: 'Nothing is waiting. 🎉' })); return; }
      const urls = {};
      const signed = await sb.storage.from('attendance-proof').createSignedUrls(data.map(r => r.photo_path), 3600);
      (signed.data || []).forEach(s => { if (s.signedUrl) urls[s.path] = s.signedUrl; });
      waitBox.replaceChildren(...data.map(r => {
        const msg = el('p', { class: 'ma-msg', role: 'status' });
        const decide = ok => async () => {
          card.querySelectorAll('button').forEach(b => { b.disabled = true; });
          const { error: err } = await sb.rpc('attendance_decide', { p_id: r.id, p_ok: ok });
          if (err) { card.querySelectorAll('button').forEach(b => { b.disabled = false; }); msg.textContent = /own proof/i.test(err.message) ? err.message : 'That did not save. Please try again.'; return; }
          await waiting();
          if (who.value === r.member_id) await show();
        };
        const yes = el('button', { type: 'button', class: 'btn btn-ivy btn-sm', text: 'Approve' });
        const no = el('button', { type: 'button', class: 'btn btn-ghost btn-sm', text: 'Not approved' });
        yes.addEventListener('click', decide(true)); no.addEventListener('click', decide(false));
        const url = urls[r.photo_path];
        const card = el('div', { class: 'ar-card' },
          url ? el('a', { href: url, target: '_blank', rel: 'noopener' }, el('img', { src: url, alt: 'Photo sent by ' + r.full_name })) : el('p', { class: 'ma-empty', text: 'No photo' }),
          el('h3', { text: r.full_name }),
          el('p', { text: r.title + ' · ' + niceDay(r.event_date) + ' · ' + (r.kind === 'meeting' ? 'Meeting' : 'Event') }),
          el('div', { class: 'ar-actions' }, yes, no), msg);
        return card;
      }));
    }

    async function show() {
      if (!who.value) { record.replaceChildren(); return; }
      const { data, error } = await sb.from('attendance').select('id,title,event_date,kind,source,status').eq('member_id', who.value).order('event_date', { ascending: false });
      if (error) { record.replaceChildren(el('p', { class: 'ma-empty', text: 'That record could not be loaded.' })); return; }
      const good = data.filter(r => r.status === 'approved');
      const stat = (n, label) => el('div', { class: 'ma-stat' }, el('b', { text: String(n) }), el('span', { text: label }));
      record.replaceChildren(
        el('div', { class: 'ma-stats' }, stat(good.filter(r => r.kind === 'meeting').length, 'Meetings'), stat(good.filter(r => r.kind === 'event').length, 'Events')),
        good.length ? el('ul', { class: 'ma-list' }, good.map(r => {
          const x = el('button', { type: 'button', class: 'ma-remove', text: 'Remove' });
          x.addEventListener('click', async () => {
            if (!confirm('Remove "' + r.title + '" from this record?')) return;
            await sb.from('attendance').delete().eq('id', r.id); await show();
          });
          return el('li', {}, el('span', { class: 'ma-what' }, el('strong', { text: r.title }), el('small', { text: niceDay(r.event_date) + ' · ' + (HOW[r.source] || '') })), x);
        })) : el('p', { class: 'ma-empty', text: 'Nothing on her record yet.' }));
    }

    addForm.addEventListener('submit', async ev => {
      ev.preventDefault();
      const title = $('#ar-title').value.trim(), date = $('#ar-date').value;
      if (!who.value) { addMsg.textContent = 'Choose a soror first (above).'; return; }
      if (!title || !date) { addMsg.textContent = 'Please type the name and pick the date.'; return; }
      const { error } = await sb.from('attendance').insert({ member_id: who.value, title, event_date: date, kind: $('#ar-kind').value, source: 'officer', status: 'approved' });
      if (error) { addMsg.textContent = error.code === '23505' ? 'That one is already on her record.' : 'That did not save. Please try again.'; return; }
      $('#ar-title').value = ''; addMsg.textContent = 'Added.';
      await show();
    });

    who.addEventListener('change', () => { addMsg.textContent = ''; show(); });
    const { data: people } = await sb.from('members').select('id,full_name,email').eq('active', true).order('full_name');
    (people || []).forEach(p => who.append(el('option', { value: p.id, text: p.full_name || p.email })));
    await waiting();
  });
})();
