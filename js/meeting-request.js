// Event / Committee Meeting Request (supabase/meeting-requests.sql): the chapter's request form, on the site.
// Every soror can send a request. Officers with the "Events & flyers" tool (the tech team) approve or decline it,
// and are warned when the date and time run into another request, a chapter event or a committee meeting.
(function () {
  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => { if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v); });
    kids.flat().forEach(k => { if (k != null) n.append(k); });
    return n;
  };
  const COMMITTEES = ['Angel Pageant', 'Awards', 'Breakfast Club', 'Chapter Anniversary', 'Decorations', 'Family Celebration',
    'Graphics', 'Ivy Reflections', 'Prince to King', 'Scholarship', 'Spiritual Oversight', 'Strategic Plan', 'Archives',
    'Audit', 'Bylaws', 'Connection and Social Action', 'Courtesy', 'Finance', 'Founders’ Day', 'Leadership Development',
    'Membership/Mentoring', 'Program', 'Protocol', 'Publicity', 'Risk Management', 'Sisterly Relations', 'Standards', 'Technology',
    // the Champion committees: the 2026-2030 program targets
    'AKA Foster the Future: From Here to Hope', 'Target 1: Educational Support & Advocacy', 'Target 2: AKA Family Matters',
    'Target 3: Health Awareness & Well-Being', 'Target 4: Economic Growth & Success', 'Target 5: Environmental & Sustainability Action',
    'Target 6: Arts Advocacy & Cultural Awareness', 'Target 7: The Global Community'];
  const MAX = 10 * 1024 * 1024;
  const TYPES = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic' };

  const day = d => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  const clock = t => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return ((h % 12) || 12) + ':' + String(m).padStart(2, '0') + (h < 12 ? ' AM' : ' PM'); };
  const when = r => day(r.req_date) + ' · ' + clock(r.start_time) + ' to ' + clock(r.end_time);
  const STATUS = { waiting: ['Waiting', ' is-pending'], approved: ['✓ Approved', ''], declined: ['Not approved', ' is-declined'] };

  // ----- date conflicts -----
  const mins = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  // what else is booked that day, split into: same time, within an hour (back to back), or just the same day
  function clashes(booked, r, date, start, end) {
    const out = { same: [], near: [], day: [] };
    booked.filter(b => b.date === date && b.id !== r.id).forEach(b => {
      if (!b.start || !start) { out.day.push(b); return; }
      const a1 = mins(start), a2 = end ? mins(end) : a1 + 60, b1 = mins(b.start), b2 = b.end ? mins(b.end) : b1 + 60;
      if (a1 < b2 && b1 < a2) out.same.push(b);
      else if (a1 < b2 + 60 && b1 < a2 + 60) out.near.push(b);
      else out.day.push(b);
    });
    return out;
  }
  const named = b => '“' + b.title + '”' + (b.start ? ' at ' + clock(b.start) : '') + (b.waiting ? ' (also waiting for approval)' : '');
  function warning(booked, r) {
    const c = clashes(booked, r, r.req_date, r.start_time, r.end_time);
    const box = el('div', { class: 'mr-flag ' + (c.same.length ? 'is-clash' : c.near.length ? 'is-near' : 'is-clear') });
    if (c.same.length) box.append(el('strong', { text: '⚠ Date conflict. Same time as ' + c.same.map(named).join(', ') }));
    else if (c.near.length) box.append(el('strong', { text: 'Heads up, back to back with ' + c.near.map(named).join(', ') }));
    else box.append(el('strong', { text: '✓ No time conflict found' }));
    if (c.day.length) box.append(el('span', { text: 'Also that day: ' + c.day.map(named).join(', ') }));
    if (c.same.length && r.alt_date) {
      const alt = clashes(booked, r, r.alt_date, r.alt_time, null);
      box.append(el('span', { text: 'Their other date, ' + day(r.alt_date) + (alt.same.length ? ', is taken too.' : ', looks open at that time.') }));
    }
    box.append(el('a', { href: 'portal-calendar.html', target: '_blank', rel: 'noopener', text: 'Check the Chapter Calendar' }));
    return { box, same: c.same };
  }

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

    // her name and email are filled in for her (she can change them)
    const fillMe = () => { $('#mr-name').value = me.name || ''; $('#mr-email').value = me.email || ''; };
    fillMe();
    // the Strategic Plan file and the tech team's email are members-only, so they come from the database
    sb.storage.from('portal-files').createSignedUrl('resources/strategic-plan.pdf', 3600).then(({ data }) => {
      if (data && data.signedUrl) { const a = $('#mr-plan'); a.href = data.signedUrl; a.target = '_blank'; a.rel = 'noopener'; }
    }, () => { /* the link then goes to Resources */ });
    sb.from('portal_content').select('data').eq('key', 'request_form').maybeSingle().then(({ data }) => {
      const mail = data && data.data && data.data.tech_email;
      if (mail) $('#mr-tech').replaceChildren(el('a', { href: 'mailto:' + mail, text: mail }));
    }, () => { /* the wording stays "the Technology Committee" */ });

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

    function card(r, booked) {
      const flag = r.status === 'waiting' ? warning(booked, r) : null;
      const line = (label, value) => value ? el('p', {}, el('b', { text: label + ': ' }), value) : null;
      const actions = el('div', { class: 'mr-actions' });
      if (r.status === 'waiting') {
        actions.append(button('Approve', 'btn btn-ivy btn-sm', b => {
          if (flag.same.length && !confirm('This is the same time as ' + flag.same.map(named).join(', ') + '. Approve it anyway?')) return;
          decide(r, 'approved', b);
        }),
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
          flag && flag.same.length ? el('span', { class: 'ma-tag is-declined', text: '⚠ Conflict' }) : null,
          el('span', { class: 'ma-tag' + STATUS[r.status][1], text: STATUS[r.status][0] })),
        flag ? flag.box : null,
        line('Requested by', r.full_name + ' (' + r.email + ')'),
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
      const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
      const [{ data, error }, events, meetings] = await Promise.all([
        sb.rpc('meeting_requests_inbox'),
        sb.from('chapter_events').select('id,title,event_date,start_time,end_time').gte('event_date', today),
        sb.from('committee_meetings').select('id,committee,title,starts_at').gte('starts_at', new Date(Date.now() - 864e5).toISOString())
      ]);
      const box = $('#mr-inbox');
      if (error) { box.replaceChildren(el('p', { class: 'ma-empty', text: 'This is not set up yet.' })); return; }
      // everything already on a date: approved or waiting requests, chapter events, committee meetings
      const central = (iso, opts) => new Date(iso).toLocaleString('en-CA', { timeZone: 'America/Chicago', ...opts });
      const booked = (data || []).filter(r => r.status !== 'declined')
        .map(r => ({ id: r.id, title: r.title, date: r.req_date, start: r.start_time, end: r.end_time, waiting: r.status === 'waiting' }))
        .concat((events.data || []).map(x => ({ id: x.id, title: x.title, date: x.event_date, start: x.start_time, end: x.end_time })))
        .concat((meetings.data || []).map(x => ({ id: x.id, title: x.committee + ': ' + x.title, date: central(x.starts_at, { year: 'numeric', month: '2-digit', day: '2-digit' }).slice(0, 10), start: central(x.starts_at, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }), end: null })));
      (data || []).forEach(r => { r.full_name = r.requester_name || r.full_name; r.email = r.requester_email || r.email; });
      box.replaceChildren(...(data && data.length ? data.map(r => card(r, booked)) : [el('p', { class: 'ma-empty', text: 'No requests yet.' })]));
    }

    form.addEventListener('submit', async ev => {
      ev.preventDefault();
      const val = id => $(id).value.trim();
      const radio = n => { const c = form.querySelector('input[name="' + n + '"]:checked'); return c ? c.value : ''; };
      const other = val('#mr-other');
      const committees = Array.from(form.querySelectorAll('input[name="committee"]:checked')).map(c => c.value === 'Other' ? (other || 'Other') : c.value);
      const missing =
        !val('#mr-name') ? ['your name', '#mr-name'] :
        !/^\S+@\S+\.\S+$/.test(val('#mr-email')) ? ['your email address', '#mr-email'] :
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
        const row = {
          member_id: myId, title: val('#mr-title'), committees, request_type: radio('type'), format: radio('format'),
          req_date: val('#mr-date'), start_time: val('#mr-start').slice(0, 5), end_time: val('#mr-end').slice(0, 5),
          repeats: val('#mr-repeats') || null, send_invite: radio('invite') === 'yes', location: val('#mr-where') || null,
          invitees: val('#mr-invitees') || null, register_online: radio('register') === 'yes',
          flyer_path: path, flyer_name: f ? f.name.slice(-200) : null,
          alt_date: val('#mr-alt-date') || null, alt_time: val('#mr-alt-time').slice(0, 5) || null
        };
        let { error } = await sb.from('meeting_requests').insert({ ...row, requester_name: val('#mr-name'), requester_email: val('#mr-email') });
        if (error && error.code === 'PGRST204') ({ error } = await sb.from('meeting_requests').insert(row));   // database not updated yet
        if (error) throw error;
        form.reset(); fillMe(); $('#mr-other-wrap').hidden = true; $('#mr-busy').hidden = true;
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
