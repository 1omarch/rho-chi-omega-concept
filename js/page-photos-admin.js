// Officer Tools > Events & gallery > Page photos: choose, crop and place the picture at the top of each member page.
// Admins only. Computers and phones are edited and saved separately. Until a page has its own phone version,
// phones follow the computer one. Cropping is saved as a setting, so the original picture is never cut.
document.addEventListener('rco-auth-ready', e => {
  const me = e.detail;
  const $ = s => document.querySelector(s);
  if (me.role !== 'admin' || !$('#pgp-form')) return;
  const H = window.rcoHero;
  const sb = window.rcoAuth.client;
  const WIDE = 1280, PHONE = 390;
  const views = {
    wide:  { box: $('#pgp-wide'),  w: WIDE,  h: d => d.wide },
    phone: { box: $('#pgp-phone'), w: PHONE, h: d => d.phone }
  };
  const sliders = { zoom: $('#pgp-zoom'), x: $('#pgp-x'), y: $('#pgp-y') };
  let name = 'home', mode = 'wide', row = null, ready = true, busy = false, turn = 0;
  let saved = { im: null, set: null };     // what computers show right now
  let wide = {}, phone = {};               // what is being edited: { im, set, fresh, dirty } (phone also: own)

  const say = (text, ok) => { const m = $('#pgp-msg'); m.textContent = text; m.className = 'rost-msg ' + (ok === false ? 'is-bad' : 'is-ok'); };
  const setup = 'Saving needs one setup step first. Please ask a site admin.';

  Object.entries(H.PAGES).forEach(([key, d]) => $('#pgp-page').add(new Option(d.label, key)));

  // what each preview shows: phones without their own version follow the computer one
  const shown = kind => kind === 'wide' ? wide : phone.own ? { im: phone.im || saved.im, set: phone.set } : saved;

  // the thing to change; the first change on the Phone side starts from what phones show now
  function editing() {
    if (mode === 'wide') return wide;
    if (!phone.own) phone = { own: true, im: null, set: { ...saved.set }, fresh: null, dirty: false };
    return phone;
  }

  function draw() {
    const d = H.PAGES[name], v = views[mode], s = shown(mode);
    const width = v.box.clientWidth;
    if (!width || !s.set) return;
    const k = width / v.w, h = v.h(d);
    v.box.style.height = Math.round(h * k) + 'px';
    v.box.querySelector('b').textContent = d.title;
    const pic = v.box.querySelector('.pgp-pic');
    pic.hidden = !s.im;
    if (!s.im) return;
    const p = H.place(s.im.naturalWidth, s.im.naturalHeight, v.w, h, s.set);
    Object.assign(pic.style, { width: p.w * k + 'px', height: p.h * k + 'px', left: p.left * k + 'px', top: p.top * k + 'px' });
    if (pic.getAttribute('src') !== s.im.src) pic.src = s.im.src;
  }

  function controls() {
    const s = shown(mode), onPhone = mode === 'phone';
    Object.values(views).forEach(v => { v.box.hidden = v !== views[mode]; });
    document.querySelectorAll('[data-pgp]').forEach(b => { b.setAttribute('aria-pressed', String(b.dataset.pgp === mode)); b.disabled = busy; });
    $('#pgp-about').textContent = !onPhone
      ? 'What you save here is for computers. A page with no phone version shows this on phones too.'
      : phone.own ? 'Phones have their own version of this page. Changes here do not touch computers.'
      : 'Phones are showing the computer version. Change it here and computers stay as they are.';
    Object.entries(sliders).forEach(([k, input]) => { if (s.set) input.value = Math.round(s.set[k] * 100); input.disabled = !s.im; });
    $('#pgp-file-label').textContent = onPhone ? 'Choose a new photo for phones' : 'Choose a new photo';
    $('#pgp-save').textContent = onPhone ? 'Save for phones' : 'Save for computers';
    $('#pgp-save').disabled = busy || !ready || !s.im;
    $('#pgp-off').hidden = onPhone;
    $('#pgp-off').disabled = busy || !ready || !s.im || !!wide.fresh || !!(row && row.hidden);
    $('#pgp-reset').hidden = !(onPhone && phone.own);
    $('#pgp-reset').disabled = busy || !ready;
    $('#pgp-see').href = H.PAGES[name].url;
    $('#pgp-page').disabled = $('#pgp-file').disabled = busy;
  }
  const refresh = () => { controls(); draw(); };

  async function find(key, r, forPhone, mine) {
    for (const f of H.filesFor(key, r, forPhone)) {
      const found = await H.picture(sb, f);
      if (mine !== turn) return null;
      if (found) return found.im;
    }
    return null;
  }

  async function open(key) {
    const mine = ++turn;
    name = key; row = null;
    saved = { im: null, set: H.settingOf(key, null) };
    wide = { im: null, set: { ...saved.set }, fresh: null, dirty: false };
    phone = { own: false };
    $('#pgp-file').value = '';
    refresh(); say('Loading…', true);
    const got = await H.saved(sb, key);
    if (mine !== turn) return;
    row = got.row; ready = !got.error;
    saved.set = H.settingOf(key, row);
    saved.im = await find(key, row, false, mine);
    if (mine !== turn) return;
    wide = { im: saved.im, set: { ...saved.set }, fresh: null, dirty: false };
    if (H.hasPhone(row)) {
      const own = row.phone_path ? await find(key, row, true, mine) : null;
      if (mine !== turn) return;
      phone = { own: true, im: own, set: H.settingOf(key, row, true), fresh: null, dirty: false };
    }
    refresh();
    if (!ready) say(setup, false);
    else if (row && row.hidden) say('This picture is turned off. Save it for computers to show it again.', true);
    else say(saved.im ? '' : 'There is no picture on this page yet. Choose one below.', true);
  }

  // move the picture by dragging the preview
  Object.entries(views).forEach(([kind, v]) => {
    let from = null;
    v.box.addEventListener('pointerdown', ev => {
      const s = shown(kind);
      if (!s.im || busy) return;
      const h = v.h(H.PAGES[name]);
      const p = H.place(s.im.naturalWidth, s.im.naturalHeight, v.w, h, s.set);
      // start from the spot that is really in the middle of this preview
      from = { px: ev.clientX, py: ev.clientY, k: v.box.clientWidth / v.w, p, x: (v.w / 2 - p.left) / p.w, y: (h / 2 - p.top) / p.h, w: v.w, h };
      v.box.setPointerCapture(ev.pointerId);
      ev.preventDefault();
    });
    v.box.addEventListener('pointermove', ev => {
      if (!from) return;
      if (ev.clientX === from.px && ev.clientY === from.py) return;
      const s = editing();
      const move = (axis, start, pixels, full, box) => {
        if (full - box < 1) return;                   // nothing hidden on this side, so nothing to move
        const half = box / 2 / full;
        s.set[axis] = Math.min(1 - half, Math.max(half, start - pixels / from.k / full));
      };
      move('x', from.x, ev.clientX - from.px, from.p.w, from.w);
      move('y', from.y, ev.clientY - from.py, from.p.h, from.h);
      s.dirty = true; refresh(); say('Not saved yet.', true);
    });
    ['pointerup', 'pointercancel'].forEach(t => v.box.addEventListener(t, () => { from = null; }));
  });
  Object.entries(sliders).forEach(([k, input]) => input.addEventListener('input', () => {
    const value = Number(input.value) / 100;       // read before redrawing puts the old value back
    const s = editing();
    s.set[k] = value; s.dirty = true;
    refresh(); say('Not saved yet.', true);
  }));
  document.querySelectorAll('[data-pgp]').forEach(b => b.addEventListener('click', () => {
    mode = b.dataset.pgp;
    $('#pgp-file').value = '';
    refresh();
    say((mode === 'wide' ? wide : phone).dirty ? 'Not saved yet.' : '', true);
  }));
  $('#pgp-page').addEventListener('change', () => open($('#pgp-page').value));
  window.addEventListener('resize', draw);
  $('#ct-tab-photos').addEventListener('click', () => requestAnimationFrame(draw));

  // shrink to at most 2000 px on the long side, as a JPEG (this also drops the phone's location details)
  async function shrink(f) {
    const bmp = await createImageBitmap(f, { imageOrientation: 'from-image' });
    const scale = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('encode'))), 'image/jpeg', 0.85));
  }

  $('#pgp-file').addEventListener('change', async () => {
    const f = $('#pgp-file').files[0];
    if (!f) return;
    const mine = turn, forMode = mode;
    say('Reading the photo…', true);
    try {
      const blob = await shrink(f);
      const next = new Image();
      next.src = URL.createObjectURL(blob);
      await next.decode();
      if (mine !== turn || forMode !== mode) return;
      const s = editing();
      s.im = next; s.fresh = blob; s.set = { x: 0.5, y: 0.4, zoom: 1 }; s.dirty = true;
      refresh(); say('Not saved yet. Move or zoom it, then press Save.', true);
    } catch (err) {
      say('That photo type could not be read. Try a JPG or PNG.', false);
    }
  });

  // only files made here are ever deleted; the first hand-uploaded ones are left alone
  const madeHere = f => /^[a-z]+(-phone)?-\d{10,}\.jpg$/.test(f || '');
  const rounded = set => ({ x: +set.x.toFixed(3), y: +set.y.toFixed(3), zoom: +set.zoom.toFixed(2) });
  const tidy = async (old, keep) => { if (old && !keep.includes(old) && madeHere(old)) await sb.storage.from('portal-files').remove([`heroes/${old}`]); };
  async function upload(file, blob) {
    const up = await sb.storage.from('portal-files').upload(`heroes/${file}`, blob, { contentType: 'image/jpeg' });
    if (up.error) throw up.error;
    return file;
  }
  async function write(values) {
    const { error } = await sb.from('page_photos').upsert({ page: name, ...values, updated_at: new Date().toISOString() }, { onConflict: 'page' });
    if (error) throw error;
    row = { ...(row || {}), page: name, ...values };
  }

  // one save at a time, with the same error handling for all of them
  async function run(work) {
    busy = true; controls(); say('Saving…', true);
    const made = [];
    try {
      say(await work(made), true);
    } catch (err) {
      if (made.length) await sb.storage.from('portal-files').remove(made.map(f => `heroes/${f}`));
      say(/row-level security|not authorized|permission|page_photos|phone_/i.test(String(err && err.message)) ? setup : 'That could not be saved. Please try again.', false);
    } finally { busy = false; refresh(); }
  }

  const saveWide = hidden => run(async made => {
    const old = row && row.path;
    let path = old || null;
    if (wide.fresh) { path = await upload(`${name}-${Date.now()}.jpg`, wide.fresh); made.push(path); }
    const values = { path, ...rounded(wide.set), hidden };
    // a phone crop made for the old picture does not fit a new one (a separate phone photo stays)
    const dropCrop = !!wide.fresh && H.hasPhone(row) && !row.phone_path;
    if (dropCrop) Object.assign(values, { phone_x: null, phone_y: null, phone_zoom: null });
    await write(values);
    made.length = 0;
    await tidy(old, [path, row.phone_path]);
    saved = { im: wide.im, set: { ...wide.set } };
    wide.fresh = null; wide.dirty = false; $('#pgp-file').value = '';
    if (dropCrop) phone = { own: false };
    return hidden ? 'Picture removed from that page. Save it for computers to put it back.'
      : dropCrop ? 'Saved. Phones show the new photo too, so check the Phone side.' : 'Saved. It is on the page now.';
  });

  const savePhone = () => run(async made => {
    const old = row && row.phone_path;
    let path = old || null;
    if (phone.fresh) { path = await upload(`${name}-phone-${Date.now()}.jpg`, phone.fresh); made.push(path); }
    const p = rounded(phone.set), computer = H.settingOf(name, row);
    // the computer values are sent back exactly as they were saved, never the unsaved edits
    await write({
      path: (row && row.path) || null, ...rounded(computer), hidden: !!(row && row.hidden),
      phone_path: path, phone_x: p.x, phone_y: p.y, phone_zoom: p.zoom
    });
    made.length = 0;
    await tidy(old, [path, row.path]);
    phone.fresh = null; phone.dirty = false; $('#pgp-file').value = '';
    return row.hidden ? 'Saved. This picture is turned off, so turn it on from the Computer side.' : 'Saved for phones. Computers did not change.';
  });

  const resetPhone = () => run(async () => {
    if (H.hasPhone(row)) {
      const old = row.phone_path;
      await write({ phone_path: null, phone_x: null, phone_y: null, phone_zoom: null });
      await tidy(old, [row.path]);
    }
    phone = { own: false }; $('#pgp-file').value = '';
    return 'Phones now show the computer version.';
  });

  $('#pgp-form').addEventListener('submit', ev => {
    ev.preventDefault();
    if (busy || !shown(mode).im) return;
    if (mode === 'wide') saveWide(false); else { editing(); savePhone(); }
  });
  $('#pgp-off').addEventListener('click', () => saveWide(true));
  $('#pgp-reset').addEventListener('click', resetPhone);

  open(name);
});
