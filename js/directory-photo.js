// Directory pop-out: admins and officers with the Roster tool can change a soror's official photo.
// The picture is cropped to a square here, then saved to portal-files/directory/ (supabase/directory-photos.sql).
// Photos from the first upload are never deleted; only ones made by this tool are tidied up when replaced.
window.rcoDirectoryPhoto = function (person, me, onChange) {
  const box = document.getElementById('soror-edit');
  if (!box) return;
  box.replaceChildren();
  const pop = box.closest('.modal');
  pop.classList.remove('dph-editing');
  if (!me || !me.can('roster') || !person.id) return;

  const sb = window.rcoAuth.client;
  const SIZE = 240;                                        // the square on screen
  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => { if (k === 'text') n.textContent = v; else n.setAttribute(k, v); });
    n.append(...kids);
    return n;
  };
  const msg = el('p', { class: 'dph-msg', role: 'status' });
  const say = (text, bad) => { msg.textContent = text; msg.classList.toggle('is-bad', !!bad); };
  const madeHere = f => /^upload-\d{10,}-[a-z0-9]+\.jpg$/.test(f || '');

  const file = el('input', { type: 'file', accept: 'image/*', class: 'dph-file', 'aria-label': 'Choose a photo for ' + person.display });
  const change = el('button', { type: 'button', class: 'btn btn-ghost btn-sm' });
  const remove = el('button', { type: 'button', class: 'dph-link' });
  const start = el('div', { class: 'dph-row' }, change);
  // the buttons follow whether she has a photo right now
  function labels() {
    change.textContent = person.hasPhoto ? 'Change photo' : 'Add photo';
    remove.textContent = 'Remove photo'; remove.disabled = false; delete remove.dataset.sure;
    if (person.hasPhoto) start.append(remove); else remove.remove();
  }
  labels();
  const crop = el('div', { class: 'dph-crop' });
  box.append(start, file, crop, msg);
  change.addEventListener('click', () => file.click());

  // save the card, then tidy up the picture it replaced
  async function setPhoto(name) {
    const old = person.file;
    const { data, error } = await sb.from('directory').update({ photo_file: name }).eq('id', person.id).select('id');
    if (error || !data || !data.length) throw error || new Error('not allowed');
    if (old && old !== name && madeHere(old)) await sb.storage.from('portal-files').remove(['directory/' + old]);
  }

  remove.addEventListener('click', async () => {
    if (remove.dataset.sure !== '1') { remove.dataset.sure = '1'; remove.textContent = 'Press again to remove'; return; }
    remove.disabled = true;
    try { await setPhoto(null); onChange(null, null); labels(); say('Photo removed.'); }
    catch (e) { remove.disabled = false; say('The photo could not be removed.', true); }
  });

  file.addEventListener('change', () => {
    const chosen = file.files[0];
    if (!chosen) return;
    const url = URL.createObjectURL(chosen);
    const im = new Image();
    im.onerror = () => say('That photo type could not be read. Try a JPG or PNG.', true);
    im.onload = () => edit(im);
    im.src = url;
  });

  function edit(im) {
    say('Drag the picture to center her face, then press Save.');
    start.hidden = true;
    pop.classList.add('dph-editing');          // make room for the cropper
    let x = 0.5, y = 0.4, zoom = 1, from = null;
    const view = el('div', { class: 'dph-view' });
    im.className = 'dph-pic'; im.alt = 'New photo';
    view.append(im);
    const slider = el('input', { type: 'range', min: '100', max: '300', value: '100', 'aria-label': 'Zoom' });
    const save = el('button', { type: 'button', class: 'btn btn-ivy btn-sm', text: 'Save' });
    const cancel = el('button', { type: 'button', class: 'dph-link', text: 'Cancel' });

    // where the picture sits in the square; also keeps x and y inside the picture
    function place() {
      const scale = zoom * SIZE / Math.min(im.naturalWidth, im.naturalHeight);
      const w = im.naturalWidth * scale, h = im.naturalHeight * scale;
      x = Math.min(1 - SIZE / 2 / w, Math.max(SIZE / 2 / w, x));
      y = Math.min(1 - SIZE / 2 / h, Math.max(SIZE / 2 / h, y));
      return { w, h, left: SIZE / 2 - x * w, top: SIZE / 2 - y * h, scale };
    }
    function draw() {
      const p = place();
      Object.assign(im.style, { width: p.w + 'px', height: p.h + 'px', left: p.left + 'px', top: p.top + 'px' });
    }
    view.addEventListener('pointerdown', ev => { from = { px: ev.clientX, py: ev.clientY, x, y }; view.setPointerCapture(ev.pointerId); ev.preventDefault(); });
    view.addEventListener('pointermove', ev => {
      if (!from) return;
      const p = place();
      x = from.x - (ev.clientX - from.px) / p.w; y = from.y - (ev.clientY - from.py) / p.h;
      draw();
    });
    ['pointerup', 'pointercancel'].forEach(t => view.addEventListener(t, () => { from = null; }));
    slider.addEventListener('input', () => { zoom = Number(slider.value) / 100; draw(); });

    const done = () => { pop.classList.remove('dph-editing'); crop.replaceChildren(); start.hidden = false; file.value = ''; };
    cancel.addEventListener('click', () => { done(); say(''); });

    save.addEventListener('click', async () => {
      save.disabled = cancel.disabled = true; say('Saving…');
      let name = null;
      try {
        const p = place();
        const side = SIZE / p.scale;                       // the square, measured on the original picture
        const c = document.createElement('canvas');
        c.width = c.height = Math.round(Math.min(700, side));
        c.getContext('2d').drawImage(im, -p.left / p.scale, -p.top / p.scale, side, side, 0, 0, c.width, c.height);
        // re-drawing drops the phone's location details
        const blob = await new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('encode'))), 'image/jpeg', 0.88));
        name = `upload-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.jpg`;
        const up = await sb.storage.from('portal-files').upload('directory/' + name, blob, { contentType: 'image/jpeg' });
        if (up.error) { name = null; throw up.error; }
        await setPhoto(name);
        onChange(name, URL.createObjectURL(blob));
        done(); labels(); say('Saved.');
      } catch (e) {
        if (name) await sb.storage.from('portal-files').remove(['directory/' + name]);
        save.disabled = cancel.disabled = false;
        say(/row-level security|not allowed|not authorized|permission/i.test(String(e && e.message)) ? 'Saving needs one setup step first. Please ask a site admin.' : 'That could not be saved. Please try again.', true);
      }
    });

    crop.replaceChildren(view, el('label', { class: 'dph-zoom' }, el('span', { text: 'Zoom' }), slider), el('div', { class: 'dph-row' }, save, cancel));
    draw();
  }
};
