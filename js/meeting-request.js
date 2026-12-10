// Event / Committee Meeting Request (supabase/meeting-requests.sql): the chapter's request form, on the site.
// Every soror can send a request. Officers with the "Events & flyers" tool approve or decline it.
(function () {
  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => { if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v); });
    kids.flat().forEach(k => { if (k != null) n.append(k); });
    return n;
  };
  const COMMITTEES = ['Angel Pageant', 'Awards', 'Breakfast Club', 'Chapter Anniversary', 'Decorations', 'Family Celebration', 'Foundation Exploration',
    'Fundraiser', 'Graphics', 'Ivy Reflections', 'Pink Impact 2.0', 'Prince to King', 'Scholarship', 'Spiritual Oversight', 'Strategic Plan', 'Archives',
    'Audit', 'Constitution (Bylaws)', 'Connection and Social Action', 'Courtesy', 'Finance', 'Founders’ Day', 'Leadership Development',
    'Membership/Mentoring', 'Program', 'Protocol', 'Publicity', 'Risk Management', 'Sisterly Relations', 'Standards', 'Technology',
    'Empower Our Families - CHIPP', 'Build Our Economic Wealth', 'Empower Our Families - Our Seniors', 'Empower Our Families - Mental Health Awareness',
    'Empower Our Families - YLI', 'Enhance Our Environment', 'Uplift Our Local Community'];
  const MAX = 10 * 1024 * 1024;
  const TYPES = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic' };

  const day = d => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  const clock = t => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return ((h % 12) || 12) + ':' + String(m).padStart(2, '0') + (h < 12 ? ' AM' : ' PM'); };
  const when = r => day(r.req_date) + ' · ' + clock(r.start_time) + ' to ' + clock(r.end_time);
  const STATUS = { waiting: ['Waiting', ' is-pending'], approved: ['✓ Approved', ''], declined: ['Not approved', ' is-declined'] };

  // a Google Calendar "new event" page with everything already typed in
  function calendarLink(r) {
    const stamp = t => r.req_date.replace(/-/g, '') + 'T' + t.replace(':', '') + '00';
    const lines = ['Committee: ' + r.committees.join(', '), r.request_type + ' · ' + r.format, 'Requested by ' + r.full_name + ' (' + r.email + ')'];
    if (r.repeats) lines.push('Repeats: ' + r.repeats);
    if (r.invitees) lines.push('Also invite: ' + r.invitees);
    return 'https://calendar.google.com/calendar/render?' + new URLSearchParams({
      action: 'TEMPLATE', text: r.title, dates: stamp(r.start_time) + '/' + stamp(r.end_time), ctz: 'America/Chicago',
      details: lines.join('\n'), location: r.location || ''
    });
  }

  document.addEventListener('rco-auth-ready', async e => {
    const me = e.detail;
    const $ = s => document.querySelector(s);
    const sb = window.rcoAuth.client;
    const form = $('#mr-form'), send = $('#mr-send'), msg = $('#mr-msg');
    const staff = me.can('events');
    const { data: myId } = await sb.rpc('my_member_id');

    $('#mr-committees').replaceChildren(...COMMITTEES.concat('Other').map(name =>
      el('label', { class: 'mr-check' }, el('input', { type: 'checkbox', name: 'committee', value: name }), el('span', { text: name }))));
    const otherBox = $('#mr-committees input[value="Other"]');
    otherBox.addEventListener('change', () => { $('#mr-other-wrap').hidden = !otherBox.checked; });

    // warn about other things already asked for on that day
    $('#mr-date').addEventListener('change', async () => {
      const box = $('#mr-busy'), d = $('#mr-date').value;
      box.hidden = true;
      if (!d) return;
      const { data } = await sb.rpc('meeting_day', { p_date: d });
      if (!data || !data.length || $('#mr-date').value !== d) return;
      box.replaceChildren(el('strong', { text: 'Heads up, also on that day:' }), el('ul', {}, data.map(x =>
        el('li', { text: x.title + (x.start_time ? ' at ' + clock(x.start_time) : '') + (x.status === 'waiting' ? ' (waiting for approval)' : '') }))));
      box.hidden = false;
    });

    const button = (text, cls, fn) => { const b = el('button', { type: 'button', class: cls, text }); b.addEventListener('click', () => fn(b)); return b; };

    async function openFlyer(r, btn) {
      btn.disabled = true;
      const { data, error } = await sb.storage.from('request-flyers').createSignedUrl(r.flyer_path, 300, { download: r.flyer_name || 'flyer' });
      btn.disabled = false;
      if (error || !data) { alert('That flyer could not be opened. Please try again.'); return; }
      const a = el('a', { href: data.signedUrl, rel: 'noopener' }); document.body.append(a); a.click(); a.remove();
    }

    async function loadMine() {
      const { data, error } = await sb.from('meeting_requests').select('id,title,req_date,start_time,end_time,status,officer_note')
        .eq('member_id', myId).order('created_at', { ascending: false });
      const box = $('#mr-mine');
      if (error) { box.replaceChildren(el('p', { class: 'ma-empty', text: 'Requests are being set up. Please check back soon.' })); send.disabled = true; return false; }
      box.replaceChildren(data.length ? el('ul', { class: 'ma-list' }, data.map(r => el('li', {},
        el('span', { class: 'ma-what' }, el('strong', { text: r.title }), el('small', { text: when(r) }),
          r.officer_note ? el('small', { text: 'Note: ' + r.officer_note }) : null),
        el('span', { class: 'ma-tag' + STATUS[r.status][1], text: STATUS[r.status][0] }),
        r.status === 'waiting' ? button('Cancel request', 'ma-remove', async b => {
          if (!confirm('Cancel your request for "' + r.title + '"?')) return;
          b.disabled = true; await sb.from('meeting_requests').delete().eq('id', r.id); await loadMine(); if (staff) await loadInbox();
        }) : null))) : el('p', { class: 'ma-empty', text: 'You have not sent a request yet.' }));
      return true;
    }

    async function decide(r, status, btn) {
      let note = null;
      if (status === 'declined') {
        note = prompt('Why not? The soror will see this note. (You can leave it empty.)', '');
        if (note === null) return;
        note = note.trim().slice(0, 300) || null;
      }
      btn.disabled = true;
      const { error } = await sb.from('meeting_requests').update({ status, officer_note: note }).eq('id', r.id);
      if (error) { alert('That could not be saved. Please try again.'); btn.disabled = false; return; }
      await loadInbox(); await loadMine();
    }

    function card(r) {
      const line = (label, value) => value ? el('p', {}, el('b', { text: label + ': ' }), value) : null;
      const actions = el('div', { class: 'mr-actions' });
      if (r.status === 'waiting') {
        actions.append(button('Approve', 'btn btn-ivy btn-sm', b => decide(r, 'approved', b)),
          button('Don’t approve', 'btn btn-ghost btn-sm', b => decide(r, 'declined', b)));
      }
      if (r.status === 'approved') {
        actions.append(el('a', { class: 'btn btn-ivy btn-sm', href: calendarLink(r), target: '_blank', rel: 'noopener', text: 'Add to Google Calendar' }));
        if (r.register_online) actions.append(el('a', { class: 'btn btn-ghost btn-sm', href: 'portal-events-admin.html', text: 'Post it for sign-up' }));
      }
      if (r.status !== 'waiting') {
        actions.append(el('a', { class: 'btn btn-ghost btn-sm', text: 'Email the soror',
          href: 'mailto:' + r.email + '?subject=' + encodeURIComponent('Your request: ' + r.title + (r.status === 'approved' ? ' is approved' : '')) }));
      }
      if (r.flyer_path) actions.append(button('Open flyer', 'btn btn-ghost btn-sm', b => openFlyer(r, b)));
      actions.append(button('Delete', 'ma-remove', async b => {
        if (!confirm('Delete the request "' + r.title + '" for good?')) return;
        b.disabled = true; await sb.from('meeting_requests').delete().eq('id', r.id); await loadInbox(); await loadMine();
      }));
      return el('details', { class: 'mr-request', open: r.status === 'waiting' },
        el('summary', {}, el('span', { class: 'ma-what' }, el('strong', { text: r.title }), el('small', { text: when(r) + ' · ' + r.full_name })),
          el('span', { class: 'ma-tag' + STATUS[r.status][1], text: STATUS[r.status][0] })),
        line('Committee', r.committees.join(', ')),
        line('Type', r.request_type),
        line('Format', r.format),
        line('Where', r.location),
        line('Repeats', r.repeats),
        line('Also invite', r.invitees),
        line('Send calendar invite', r.send_invite ? 'Yes' : 'No'),
        line('Sign-up on the website', r.register_online ? 'Yes' : 'No'),
        line('Other date that works', r.alt_date ? day(r.alt_date) + (r.alt_time ? ' at ' + clock(r.alt_time) : '') : ''),
        actions);
    }

    async function loadInbox() {
      const { data, error } = await sb.rpc('meeting_requests_inbox');
      const box = $('#mr-inbox');
      if (error) { box.replaceChildren(el('p', { class: 'ma-empty', text: 'This is not set up yet.' })); return; }
      box.replaceChildren(...(data && data.length ? data.map(card) : [el('p', { class: 'ma-empty', text: 'No requests yet.' })]));
    }

    form.addEventListener('submit', async ev => {
      ev.preventDefault();
      const val = id => $(id).value.trim();
      const radio = n => { const c = form.querySelector('input[name="' + n + '"]:checked'); return c ? c.value : ''; };
      const other = val('#mr-other');
      const committees = Array.from(form.querySelectorAll('input[name="committee"]:checked')).map(c => c.value === 'Other' ? (other || 'Other') : c.value);
      const missing =
        !val('#mr-title') ? ['the title', '#mr-title'] :
        !committees.length ? ['your committee', '#mr-committees input'] :
        !radio('type') ? ['the request type', 'input[name="type"]'] :
        !radio('format') ? ['the format', 'input[name="format"]'] :
        !val('#mr-date') ? ['the date', '#mr-date'] :
        !val('#mr-start') ? ['the start time', '#mr-start'] :
        !val('#mr-end') ? ['the end time', '#mr-end'] :
        !radio('register') ? ['whether attendees sign up on the website', 'input[name="register"]'] : null;
      if (missing) { msg.textContent = 'Please add ' + missing[0] + '.'; form.querySelector(missing[1]).focus(); return; }
      if (val('#mr-end') <= val('#mr-start')) { msg.textContent = 'The end time needs to be after the start time.'; $('#mr-end').focus(); return; }
      const f = $('#mr-flyer').files[0];
      const ext = f ? (f.name.split('.').pop() || '').toLowerCase() : '';
      if (f && !TYPES[ext]) { msg.textContent = 'The flyer needs to be a picture or a PDF.'; return; }
      if (f && f.size > MAX) { msg.textContent = 'That flyer is too big. The limit is 10 MB.'; return; }

      send.disabled = true; msg.textContent = 'Sending…';
      let path = null;
      try {
        if (f) {
          const p = myId + '/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.' + ext;
          const up = await sb.storage.from('request-flyers').upload(p, f, { contentType: TYPES[ext], upsert: false });
          if (up.error) throw up.error;
          path = p;
        }
        const { error } = await sb.from('meeting_requests').insert({
          member_id: myId, title: val('#mr-title'), committees, request_type: radio('type'), format: radio('format'),
          req_date: val('#mr-date'), start_time: val('#mr-start').slice(0, 5), end_time: val('#mr-end').slice(0, 5),
          repeats: val('#mr-repeats') || null, send_invite: radio('invite') === 'yes', location: val('#mr-where') || null,
          invitees: val('#mr-invitees') || null, register_online: radio('register') === 'yes',
          flyer_path: path, flyer_name: f ? f.name.slice(-200) : null,
          alt_date: val('#mr-alt-date') || null, alt_time: val('#mr-alt-time').slice(0, 5) || null
        });
        if (error) throw error;
        form.reset(); $('#mr-other-wrap').hidden = true; $('#mr-busy').hidden = true;
        msg.textContent = '✓ Your request was sent. You will see the answer below.';
        await loadMine(); if (staff) await loadInbox();
      } catch (err) {
        if (path) sb.storage.from('request-flyers').remove([path]);
        msg.textContent = 'That did not send. Please try again.';
      } finally { send.disabled = false; }
    });

    const ready = await loadMine();
    if (ready && staff) { $('#mr-staff').hidden = false; await loadInbox(); }
  });
})();
