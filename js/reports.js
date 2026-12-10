// Report drop box (supabase/reports.sql). Every soror can send a report file; her name and the date are added for her.
// The Grammateus (officer tool "Report drop box") and admins also see everything that has been received.
(function () {
  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => { if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v); });
    kids.flat().forEach(k => { if (k != null) n.append(k); });
    return n;
  };
  const niceDay = iso => new Date(iso).toLocaleDateString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', year: 'numeric' });
  const TYPES = {
    pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    pages: 'application/vnd.apple.pages', txt: 'text/plain', csv: 'text/csv', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', heic: 'image/heic'
  };
  const MAX = 20 * 1024 * 1024;

  document.addEventListener('rco-auth-ready', async e => {
    const me = e.detail;
    const $ = s => document.querySelector(s);
    const sb = window.rcoAuth.client;
    const form = $('#rp-form'), file = $('#rp-file'), title = $('#rp-title'), send = $('#rp-send'), msg = $('#rp-msg');
    const mine = $('#rp-mine'), inbox = $('#rp-inbox');
    const staff = me.can('reports');
    const { data: myId } = await sb.rpc('my_member_id');

    // open or save a file through a short-lived private link
    async function open(path, name, btn) {
      btn.disabled = true;
      const { data, error } = await sb.storage.from('reports').createSignedUrl(path, 300, { download: name });
      btn.disabled = false;
      if (error || !data) { alert('That file could not be opened. Please try again.'); return; }
      const a = el('a', { href: data.signedUrl, download: name, rel: 'noopener' });
      document.body.append(a); a.click(); a.remove();
    }
    const button = (text, cls, fn) => { const b = el('button', { type: 'button', class: cls, text }); b.addEventListener('click', () => fn(b)); return b; };

    async function loadMine() {
      const { data, error } = await sb.from('reports').select('id,title,file_name,file_path,status,created_at').eq('member_id', myId).order('created_at', { ascending: false });
      if (error) { mine.replaceChildren(el('p', { class: 'ma-empty', text: 'The drop box is being set up. Please check back soon.' })); send.disabled = true; return false; }
      mine.replaceChildren(data.length ? el('ul', { class: 'ma-list' }, data.map(r => el('li', {},
        el('span', { class: 'ma-what' }, el('strong', { text: r.title }), el('small', { text: 'Sent ' + niceDay(r.created_at) })),
        el('span', { class: 'ma-tag', text: r.status === 'filed' ? '✓ Filed' : '✓ Delivered' }),
        r.status === 'new' ? button('Remove', 'ma-remove', async b => {
          if (!confirm('Remove "' + r.title + '"? The Grammateus will no longer see it.')) return;
          b.disabled = true; await sb.from('reports').delete().eq('id', r.id); await loadMine(); if (staff) await loadInbox();
        }) : null))) : el('p', { class: 'ma-empty', text: 'You have not sent a report yet.' }));
      return true;
    }

    async function loadInbox() {
      const { data, error } = await sb.rpc('reports_inbox');
      if (error) { inbox.replaceChildren(el('p', { class: 'ma-empty', text: 'This is not set up yet. Run supabase/reports.sql, then refresh.' })); return; }
      inbox.replaceChildren(data.length ? el('ul', { class: 'ma-list' }, data.map(r => el('li', {},
        el('span', { class: 'ma-what' }, el('strong', { text: r.title }),
          el('small', { text: r.full_name + (r.chairs ? ' (' + r.chairs + ')' : '') + ' · ' + niceDay(r.created_at) })),
        el('span', { class: 'ma-tag' + (r.status === 'new' ? ' is-pending' : ''), text: r.status === 'new' ? 'New' : 'Filed' }),
        button('Download', 'btn btn-ivy btn-sm', b => open(r.file_path, r.file_name, b)),
        button(r.status === 'new' ? 'Mark as filed' : 'Mark as new', 'btn btn-ghost btn-sm', async b => {
          b.disabled = true; await sb.from('reports').update({ status: r.status === 'new' ? 'filed' : 'new' }).eq('id', r.id); await loadInbox(); await loadMine();
        }),
        button('Delete', 'ma-remove', async b => {
          if (!confirm('Delete "' + r.title + '" from ' + r.full_name + ' for good?')) return;
          b.disabled = true; await sb.from('reports').delete().eq('id', r.id); await loadInbox(); await loadMine();
        })))) : el('p', { class: 'ma-empty', text: 'No reports yet.' }));
    }

    form.addEventListener('submit', async ev => {
      ev.preventDefault();
      const f = file.files && file.files[0];
      if (!f) { msg.textContent = 'Please choose your report first.'; return; }
      const ext = (f.name.split('.').pop() || '').toLowerCase();
      if (!TYPES[ext]) { msg.textContent = 'Please send a Word, PDF, Excel, PowerPoint or picture file.'; return; }
      if (f.size > MAX) { msg.textContent = 'That file is too big. The limit is 20 MB.'; return; }
      send.disabled = true; msg.textContent = 'Sending…';
      const path = myId + '/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.' + ext;
      let uploaded = false;
      try {
        const up = await sb.storage.from('reports').upload(path, f, { contentType: TYPES[ext], upsert: false });
        if (up.error) throw up.error;
        uploaded = true;
        const name = (title.value.trim() || f.name.replace(/\.[^.]+$/, '')).slice(0, 120);
        const { error } = await sb.from('reports').insert({ member_id: myId, title: name, file_name: f.name.slice(-200), file_path: path });
        if (error) throw error;
        form.reset();
        msg.textContent = '✓ Your report was delivered to the Grammateus.';
        await loadMine(); if (staff) await loadInbox();
      } catch (err) {
        if (uploaded) sb.storage.from('reports').remove([path]);
        msg.textContent = 'That did not send. Please try again.';
      } finally { send.disabled = false; }
    });

    const ready = await loadMine();
    if (ready && staff) { $('#rp-staff').hidden = false; await loadInbox(); }
  });
})();
