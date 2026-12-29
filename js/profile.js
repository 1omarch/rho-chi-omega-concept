// My Profile: view and edit your own details; the directory shows everyone's.
document.addEventListener('rco-auth-ready', async e => {
  const me = e.detail;
  const sb = window.rcoAuth.client;
  const $ = s => document.querySelector(s);
  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => { if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v); });
    kids.flat().forEach(k => n.append(k));
    return n;
  };
  const placeholder = 'images/single-ivy-leaf-tight.png';
  const isOfficer = me.can('roster');   // may set titles

  const { data: myId } = await sb.rpc('my_member_id');
  if (!myId) { $('#pf-status').textContent = 'We could not find your roster entry.'; return; }

  let profile = {};
  let avatarUrl = placeholder;
  let hasPhoto = false;

  async function load() {
    const { data, error } = await sb.from('profiles').select('*').eq('member_id', myId).maybeSingle();
    if (error) { $('#pf-status').textContent = 'Your profile could not be loaded. Please refresh.'; return false; }
    profile = data || {};
    // picture: her own upload first, otherwise the directory photo that matches her name
    let path = profile.photo_file || null;
    if (!path) {
      const { data: d } = await sb.from('directory').select('photo_file').ilike('display_name', me.name).not('photo_file', 'is', null).limit(1);
      if (d && d[0]) path = 'directory/' + d[0].photo_file;
    }
    avatarUrl = placeholder; hasPhoto = false;
    if (path) {
      const { data: s } = await sb.storage.from('portal-files').createSignedUrl(path, 3600);
      if (s && s.signedUrl) { avatarUrl = (await wholePicture(path)) || s.signedUrl; hasPhoto = true; }
    }
    return true;
  }

  // Phones could show only the top of a picture still on its way. Fetch all of it (one retry) before showing it.
  const fetched = {};
  async function wholePicture(path) {
    if (fetched[path]) return fetched[path];
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const { data, error } = await sb.storage.from('portal-files').download(path);
        if (error || !data) continue;
        const url = URL.createObjectURL(data);
        const im = new Image();
        im.src = url;
        await im.decode();
        fetched[path] = url;
        return url;
      } catch (e) { /* try again */ }
    }
    return null;                                   // fall back to the ordinary link
  }

  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const val = v => (v === null || v === undefined || v === '' ? null : String(v));

  function row(label, value, href) {
    const v = val(value);
    const dd = el('dd', { class: v ? '' : 'is-empty' });
    if (v && href) dd.append(el('a', { href, text: v })); else dd.textContent = v || 'Not added yet';
    return [el('dt', { text: label }), dd];
  }

  // details the chapter already had are filled in but hidden from other sorors until she confirms them
  function confirmBox() {
    const note = el('p', { class: 'pf-msg', role: 'status' });
    const go = el('button', { type: 'button', class: 'btn btn-ivy btn-sm', text: 'These are right. Confirm' });
    go.addEventListener('click', async () => {
      go.disabled = true;
      const { error } = await sb.from('profiles').update({ prefilled: false }).eq('member_id', myId);
      if (error) { note.textContent = 'That could not be saved. Please try again.'; note.className = 'pf-msg is-bad'; go.disabled = false; return; }
      await load(); renderView();
      const ok = $('#pf-status'); ok.textContent = 'Thank you. Your details are confirmed.'; ok.className = 'pf-status is-ok';
    });
    const fix = el('button', { type: 'button', class: 'btn btn-ghost btn-sm', text: 'Change something' });
    fix.addEventListener('click', () => { const e = document.getElementById('pf-edit'); if (e) e.click(); });
    return el('div', { class: 'pf-confirm' },
      el('p', {}, el('strong', { text: 'Please check your details. ' }),
        'We filled in the phone, address and email the chapter already had, so sorors can reach you in the directory. Fix anything that is out of date.'),
      el('div', { class: 'pf-confirm-btns' }, go, fix), note);
  }

  function renderView() {
    const wrap = $('#pf-view');
    wrap.replaceChildren();
    const email = val(profile.contact_email) || me.email;
    const img = el('img', { src: avatarUrl, alt: '' });
    const av = el('div', { class: 'pf-avatar' + (hasPhoto ? '' : ' no-photo') }, img);
    wrap.append(
      el('div', { class: 'pf-card pf-top' },
        av,
        el('div', { class: 'pf-id' },
          el('p', { class: 'pf-eyebrow', text: 'My profile' }),
          el('h2', { text: me.name }),
          val(profile.title) ? el('span', { class: 'pf-title', text: profile.title }) : el('span', { class: 'pf-title is-empty', text: 'Member' }),
          el('button', { type: 'button', class: 'btn btn-ivy btn-sm', id: 'pf-edit', text: 'Edit my profile' }))),
      ...(profile.prefilled ? [confirmBox()] : []),
      el('div', { class: 'pf-card' },
        el('h3', { text: 'Details' }),
        el('dl', { class: 'pf-list' },
          row('Email', email, 'mailto:' + email),
          row('Phone', profile.phone, profile.phone ? 'tel:' + profile.phone.replace(/[^\d+]/g, '') : null),
          row('Home address', profile.address),
          row('Birthday', profile.birth_month && profile.birth_day ? `${MONTHS[profile.birth_month - 1]} ${profile.birth_day}${profile.show_birthday === false ? ' (private)' : ''}` : null),
          row('School', profile.school),
          row('Year initiated', profile.initiation_year),
          row('Chapter initiated', profile.initiated_chapter)),
        el('p', { class: 'pf-note', text: 'Sorors on the chapter roster can see these details in the directory.' })),
      el('div', { class: 'pf-card pf-dues' },
        el('h3', { text: 'Dues & payments' }),
        el('p', { text: 'Your dues, payments and balance will appear here once the chapter turns this on. Only you and the chapter treasurer will be able to see them.' })));
    $('#pf-edit').addEventListener('click', renderEdit);
  }

  function field(label, id, value, attrs = {}) {
    const input = el(attrs.tag || 'input', Object.assign({ id, name: id, class: 'pf-input' }, attrs.tag ? {} : { type: attrs.type || 'text' }, attrs.extra || {}));
    if (attrs.tag === 'textarea') input.value = value || ''; else input.value = value == null ? '' : value;
    return el('div', { class: 'pf-field' }, el('label', { for: id, text: label }), input);
  }

  function renderEdit() {
    const wrap = $('#pf-view');
    wrap.replaceChildren();
    const msg = el('p', { class: 'pf-msg', role: 'status' });
    const photoInput = el('input', { type: 'file', accept: 'image/*', id: 'pf-photo', class: 'pf-file' });
    const pic = el('img', { src: avatarUrl, alt: '' });
    const av = el('div', { class: 'pf-avatar' + (hasPhoto ? '' : ' no-photo') }, pic);

    photoInput.addEventListener('change', async () => {
      const f = photoInput.files[0];
      if (!f) return;
      if (!/^image\//.test(f.type)) { msg.textContent = 'Please choose a picture file.'; msg.className = 'pf-msg is-bad'; return; }
      msg.textContent = 'Uploading your picture…'; msg.className = 'pf-msg';
      try {
        const blob = await squareJpeg(f, 600);
        const path = `profiles/${myId}/avatar.jpg`;
        delete fetched[path];
        const up = await sb.storage.from('portal-files').upload(path, blob, { upsert: true, contentType: 'image/jpeg' });
        if (up.error) throw up.error;
        const { error } = await sb.from('profiles').upsert({ member_id: myId, photo_file: path }, { onConflict: 'member_id' });
        if (error) throw error;
        const { data: s } = await sb.storage.from('portal-files').createSignedUrl(path, 3600);
        if (s && s.signedUrl) {
          pic.src = s.signedUrl; av.classList.remove('no-photo'); avatarUrl = s.signedUrl; hasPhoto = true; profile.photo_file = path;
          try { sessionStorage.setItem('rco-avatar', JSON.stringify({ email: me.email, url: s.signedUrl, exp: Date.now() + 50 * 60 * 1000 })); } catch (e) { /* ignore */ }
          document.dispatchEvent(new CustomEvent('rco-avatar-changed', { detail: { url: s.signedUrl } }));
        }
        msg.textContent = 'Picture updated.'; msg.className = 'pf-msg is-ok';
      } catch (err) {
        msg.textContent = 'The picture could not be uploaded. Please try a different image.'; msg.className = 'pf-msg is-bad';
      }
    });

    const form = el('form', { class: 'pf-card pf-form', novalidate: true },
      el('h3', { text: 'Edit my profile' }),
      el('div', { class: 'pf-photo-row' }, av, el('div', {}, el('label', { for: 'pf-photo', class: 'btn btn-ghost btn-sm', text: 'Change picture' }), photoInput, el('p', { class: 'pf-note', text: 'This is your personal picture, shown on your profile page. The directory keeps your official chapter photo.' }))),
      el('div', { class: 'pf-field' }, el('label', { text: 'Title or position' }),
        isOfficer ? el('input', { id: 'f-title', class: 'pf-input', type: 'text', maxlength: '80', value: profile.title || '' })
                  : el('p', { class: 'pf-readonly', text: profile.title || 'Titles are set by a site admin.' })),
      field('Email', 'f-email', profile.contact_email || me.email, { type: 'email', extra: { maxlength: '160', autocomplete: 'email' } }),
      field('Phone', 'f-phone', profile.phone, { type: 'tel', extra: { maxlength: '40', autocomplete: 'tel' } }),
      field('Home address', 'f-address', profile.address, { tag: 'textarea', extra: { rows: '2', maxlength: '240', autocomplete: 'street-address' } }),
      el('div', { class: 'pf-field' }, el('label', { for: 'f-bmonth', text: 'Birthday (month and day)' }),
        el('div', { class: 'pf-two' },
          (() => { const sel = el('select', { id: 'f-bmonth', class: 'pf-input' }, el('option', { value: '', text: 'Month' }), ...MONTHS.map((m, i) => el('option', { value: String(i + 1), text: m }))); sel.value = profile.birth_month ? String(profile.birth_month) : ''; return sel; })(),
          (() => { const sel = el('select', { id: 'f-bday', class: 'pf-input', 'aria-label': 'Day' }, el('option', { value: '', text: 'Day' }), ...Array.from({ length: 31 }, (_, i) => el('option', { value: String(i + 1), text: String(i + 1) }))); sel.value = profile.birth_day ? String(profile.birth_day) : ''; return sel; })()),
        el('label', { class: 'pf-check' }, (() => { const c = el('input', { type: 'checkbox', id: 'f-bshow' }); c.checked = profile.show_birthday !== false; return c; })(), ' Celebrate my birthday on the portal announcement board. Only the month and day are shown, never the year.')),
      field('School', 'f-school', profile.school, { extra: { maxlength: '120' } }),
      el('div', { class: 'pf-two' },
        field('Year initiated', 'f-year', profile.initiation_year, { type: 'number', extra: { min: '1908', max: '2100', inputmode: 'numeric' } }),
        field('Chapter initiated', 'f-chapter', profile.initiated_chapter, { extra: { maxlength: '120' } })),
      el('p', { class: 'pf-note', text: 'Everything here is visible to sorors on the chapter roster, including your home address. Only add what you are comfortable sharing.' }),
      el('div', { class: 'pf-actions' },
        el('button', { type: 'submit', class: 'btn btn-ivy btn-sm', text: 'Save' }),
        el('button', { type: 'button', class: 'btn btn-ghost btn-sm', id: 'pf-cancel', text: 'Cancel' })),
      msg);
    wrap.append(form);

    $('#pf-cancel').addEventListener('click', renderView);
    form.addEventListener('submit', async ev => {
      ev.preventDefault();
      const t = id => { const v = $(id).value.trim(); return v === '' ? null : v; };
      const year = t('#f-year');
      const row = { member_id: myId, contact_email: t('#f-email'), phone: t('#f-phone'), address: t('#f-address'), school: t('#f-school'), initiation_year: year ? parseInt(year, 10) : null, initiated_chapter: t('#f-chapter') };
      const bm = t('#f-bmonth'), bd = t('#f-bday');
      if ((bm && !bd) || (!bm && bd)) { msg.textContent = 'Please choose both a month and a day for your birthday, or leave both empty.'; msg.className = 'pf-msg is-bad'; return; }
      row.birth_month = bm ? parseInt(bm, 10) : null; row.birth_day = bd ? parseInt(bd, 10) : null; row.show_birthday = $('#f-bshow').checked;
      row.prefilled = false;   // she has looked at her details, so they can be shown
      if (isOfficer) row.title = t('#f-title');
      if (row.initiation_year !== null && (isNaN(row.initiation_year) || row.initiation_year < 1908 || row.initiation_year > 2100)) { msg.textContent = 'Please enter a valid year, such as 2008.'; msg.className = 'pf-msg is-bad'; return; }
      msg.textContent = 'Saving…'; msg.className = 'pf-msg';
      const { error } = await sb.from('profiles').upsert(row, { onConflict: 'member_id' });
      if (error) { msg.textContent = 'Your changes could not be saved. Please check the fields and try again.'; msg.className = 'pf-msg is-bad'; return; }
      await load();
      renderView();
      const ok = $('#pf-status'); ok.textContent = 'Profile saved.'; ok.className = 'pf-status is-ok';
    });
  }

  // center-crop to a square and shrink, so uploads stay small
  function squareJpeg(file, size) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const im = new Image();
      im.onload = () => {
        const s = Math.min(im.naturalWidth, im.naturalHeight);
        const c = document.createElement('canvas');
        c.width = c.height = Math.min(size, s);
        c.getContext('2d').drawImage(im, (im.naturalWidth - s) / 2, (im.naturalHeight - s) / 2, s, s, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(b => b ? resolve(b) : reject(new Error('encode')), 'image/jpeg', 0.88);
      };
      im.onerror = () => { URL.revokeObjectURL(url); reject(new Error('load')); };
      im.src = url;
    });
  }

  if (await load()) renderView();
});
