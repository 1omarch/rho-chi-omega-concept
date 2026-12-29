// Officer Tools > Events & gallery > Page photos: choose, crop and place the picture at the top of each member page.
// Needs the Gallery tool. Cropping is saved as a setting, so the original picture is never cut and can be re-adjusted.
document.addEventListener('rco-auth-ready', e => {
  const me = e.detail;
  const $ = s => document.querySelector(s);
  if (!me.can('gallery') || !$('#pgp-form')) return;
  const H = window.rcoHero;
  const sb = window.rcoAuth.client;
  const WIDE = 1280, PHONE = 390;
  const views = [
    { box: $('#pgp-wide'),  w: WIDE,  h: d => d.wide },
    { box: $('#pgp-phone'), w: PHONE, h: d => d.phone }
  ];
  const sliders = { zoom: $('#pgp-zoom'), x: $('#pgp-x'), y: $('#pgp-y') };
  let name = 'home', row = null, set = null, im = null, file = null, fresh = null, ready = true, busy = false, turn = 0;

  const say = (text, ok) => { const m = $('#pgp-msg'); m.textContent = text; m.className = 'rost-msg ' + (ok === false ? 'is-bad' : 'is-ok'); };
  const setup = 'Saving needs one setup step first. Please ask a site admin.';

  Object.entries(H.PAGES).forEach(([key, d]) => $('#pgp-page').add(new Option(d.label, key)));

  function draw() {
    const d = H.PAGES[name];
    views.forEach(v => {
      const width = v.box.clientWidth;
      if (!width) return;
      const k = width / v.w, h = v.h(d);
      v.box.style.height = Math.round(h * k) + 'px';
      v.box.querySelector('b').textContent = d.title;
      const pic = v.box.querySelector('.pgp-pic');
      pic.hidden = !im;
      if (!im) return;
      const p = H.place(im.naturalWidth, im.naturalHeight, v.w, h, set);
      Object.assign(pic.style, { width: p.w * k + 'px', height: p.h * k + 'px', left: p.left * k + 'px', top: p.top * k + 'px' });
      if (pic.getAttribute('src') !== im.src) pic.src = im.src;
    });
  }

  function controls() {
    Object.entries(sliders).forEach(([k, input]) => { input.value = Math.round(set[k] * 100); input.disabled = !im; });
    $('#pgp-save').disabled = busy || !ready || !im;
    $('#pgp-off').disabled = busy || !ready || !im || !!fresh || !!(row && row.hidden);
    $('#pgp-see').href = H.PAGES[name].url;
    $('#pgp-page').disabled = $('#pgp-file').disabled = busy;
  }

  async function open(key) {
    const mine = ++turn;
    name = key; im = null; file = null; fresh = null; set = H.settingOf(key, null); row = null;
    $('#pgp-file').value = '';
    draw(); controls(); say('Loading…', true);
    const got = await H.saved(sb, key);
    if (mine !== turn) return;
    row = got.row; ready = !got.error;
    set = H.settingOf(key, row);
    for (const f of H.filesFor(key, row)) {
      const found = await H.picture(sb, f);
      if (mine !== turn) return;
      if (found) { im = found.im; file = f; break; }
    }
    draw(); controls();
    if (!ready) say(setup, false);
    else if (row && row.hidden) say('This picture is turned off. Press Save to show it again.', true);
    else say(im ? '' : 'There is no picture on this page yet. Choose one below.', true);
  }

  // move the picture by dragging either preview
  views.forEach(v => {
    let from = null;
    v.box.addEventListener('pointerdown', ev => {
      if (!im) return;
      const h = v.h(H.PAGES[name]);
      const p = H.place(im.naturalWidth, im.naturalHeight, v.w, h, set);
      // start from the spot that is really in the middle of this preview
      from = { px: ev.clientX, py: ev.clientY, k: v.box.clientWidth / v.w, p, x: (v.w / 2 - p.left) / p.w, y: (h / 2 - p.top) / p.h, w: v.w, h };
      v.box.setPointerCapture(ev.pointerId);
      ev.preventDefault();
    });
    v.box.addEventListener('pointermove', ev => {
      if (!from) return;
      const move = (axis, start, pixels, full, box) => {
        if (full - box < 1) return;                   // nothing hidden on this side, so nothing to move
        const half = box / 2 / full;
        set[axis] = Math.min(1 - half, Math.max(half, start - pixels / from.k / full));
      };
      move('x', from.x, ev.clientX - from.px, from.p.w, from.w);
      move('y', from.y, ev.clientY - from.py, from.p.h, from.h);
      draw(); controls(); say('Not saved yet.', true);
    });
    ['pointerup', 'pointercancel'].forEach(t => v.box.addEventListener(t, () => { from = null; }));
  });
  Object.entries(sliders).forEach(([k, input]) => input.addEventListener('input', () => {
    set[k] = Number(input.value) / 100;
    draw(); say('Not saved yet.', true);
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
    const mine = ++turn;
    say('Reading the photo…', true);
    try {
      const blob = await shrink(f);
      const next = new Image();
      next.src = URL.createObjectURL(blob);
      await next.decode();
      if (mine !== turn) return;
      im = next; fresh = blob; set = { x: 0.5, y: 0.4, zoom: 1 };
      draw(); controls(); say('Not saved yet. Move or zoom it, then press Save.', true);
    } catch (err) {
      say('That photo type could not be read. Try a JPG or PNG.', false);
    }
  });

  // only files made here are ever deleted; the first hand-uploaded ones are left alone
  const madeHere = f => /^[a-z]+-\d{10,}\.jpg$/.test(f || '');
  const record = (path, hidden) => sb.from('page_photos').upsert({
    page: name, path, x: +set.x.toFixed(3), y: +set.y.toFixed(3), zoom: +set.zoom.toFixed(2), hidden, updated_at: new Date().toISOString()
  }, { onConflict: 'page' });

  async function save(hidden) {
    busy = true; controls(); say('Saving…', true);
    let uploaded = null;
    const mine = turn;
    try {
      const old = row && row.path;
      let path = file;
      if (fresh) {
        uploaded = `${name}-${Date.now()}.jpg`;
        const up = await sb.storage.from('portal-files').upload(`heroes/${uploaded}`, fresh, { contentType: 'image/jpeg' });
        if (up.error) { uploaded = null; throw up.error; }
        path = uploaded;
      }
      const { error } = await record(path, hidden);
      if (error) throw error;
      if (old && old !== path && madeHere(old)) await sb.storage.from('portal-files').remove([`heroes/${old}`]);
      if (mine === turn) {
        row = { path, x: set.x, y: set.y, zoom: set.zoom, hidden }; file = path; fresh = null; $('#pgp-file').value = '';
        say(hidden ? 'Picture removed from that page. Press Save to put it back.' : 'Saved. It is on the page now.', true);
      }
    } catch (err) {
      if (uploaded) await sb.storage.from('portal-files').remove([`heroes/${uploaded}`]);
      say(/row-level security|not authorized|permission|page_photos/i.test(String(err && err.message)) ? setup : 'That could not be saved. Please try again.', false);
    } finally { busy = false; controls(); }
  }
  $('#pgp-form').addEventListener('submit', ev => { ev.preventDefault(); if (im && !busy) save(false); });
  $('#pgp-off').addEventListener('click', () => save(true));

  open(name);
});
