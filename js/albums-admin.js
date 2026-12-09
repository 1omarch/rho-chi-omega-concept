// Officer Tools > Events & gallery > Photo albums: paste a Google Photos share link and it shows on the announcement board.
// Needs the Gallery tool. Data: supabase/albums.sql.
document.addEventListener('rco-auth-ready', async e => {
  const $ = s => document.querySelector(s);
  if (!$('#al-form') || !e.detail.can('gallery')) return;
  const sb = window.rcoAuth.client;
  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => { if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v); });
    kids.flat().forEach(k => { if (k != null) n.append(k); });
    return n;
  };
  const msg = (t, ok) => { const m = $('#al-msg'); m.textContent = t || ''; m.className = 'rost-msg ' + (ok ? 'is-ok' : 'is-bad'); };
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const nice = iso => { const [y, m, d] = iso.split('-').map(Number); return `${MONTHS[m - 1]} ${d}, ${y}`; };
  const { data: myId } = await sb.rpc('my_member_id');

  // every cover becomes the same size: the middle of the picture, cut square, 800 x 800
  async function square(file) {
    let src, w, h;
    try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); w = src.width; h = src.height; }
    catch (err) {
      const url = URL.createObjectURL(file);
      src = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
      w = src.naturalWidth; h = src.naturalHeight;
    }
    const side = Math.min(w, h), size = Math.min(800, side);
    const c = document.createElement('canvas'); c.width = c.height = size;
    c.getContext('2d').drawImage(src, (w - side) / 2, (h - side) / 2, side, side, 0, 0, size, size);
    return new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('encode'))), 'image/jpeg', 0.85));
  }

  async function load() {
    const box = $('#al-list');
    const { data, error } = await sb.from('photo_albums').select('*').order('event_date', { ascending: false });
    if (error) { box.replaceChildren(el('p', { class: 'ev-empty', text: 'Photo albums are not set up yet (supabase/albums.sql).' })); return; }
    const rows = data || [];
    if (!rows.length) { box.replaceChildren(el('p', { class: 'ev-empty', text: 'No albums yet. Add the first one above.' })); return; }
    const covers = new Map();
    const paths = rows.map(a => a.cover_path).filter(Boolean);
    if (paths.length) { const s = await sb.storage.from('album-covers').createSignedUrls(paths, 3600); (s.data || []).forEach(x => { if (x.signedUrl) covers.set(x.path, x.signedUrl); }); }
    box.replaceChildren(...rows.map(a => {
      const btns = el('div', { class: 'ev-btns' });
      const open = el('a', { class: 'ev-del', style: 'color:var(--ivy,#1f5a3d)', href: a.album_url, target: '_blank', rel: 'noopener', text: 'Open the album' });
      const del = el('button', { type: 'button', class: 'ev-del', text: 'Remove' });
      let armed = false;
      del.addEventListener('click', async () => {
        if (!armed) { armed = true; del.textContent = 'Tap again to remove'; setTimeout(() => { armed = false; del.textContent = 'Remove'; }, 4000); return; }
        const res = await sb.from('photo_albums').delete().eq('id', a.id);
        if (res.error) { msg('That could not be removed. Please try again.'); return; }
        if (a.cover_path) sb.storage.from('album-covers').remove([a.cover_path]);
        msg('Removed from the site. The photos are still in Google Photos.', true); load();
      });
      btns.append(open, del);
      return el('article', { class: 'ev-item' },
        covers.get(a.cover_path) ? el('img', { src: covers.get(a.cover_path), alt: '' }) : el('div', { class: 'ev-ph', 'aria-hidden': 'true', text: '📷' }),
        el('div', { class: 'ev-info' }, el('strong', { text: a.title }), el('span', { text: nice(a.event_date) })),
        btns);
    }));
  }

  $('#al-form').addEventListener('submit', async ev => {
    ev.preventDefault();
    const title = $('#al-title').value.trim(), date = $('#al-date').value, raw = $('#al-link').value;
    const url = window.rcoJoin.clean(raw);
    if (!title) { msg('Please type the name of the event.'); return; }
    if (!date) { msg('Please choose the date of the event.'); return; }
    if (!url) { msg('Please paste the album link. In Google Photos, tap Share, then Copy link.'); return; }
    if (/photos\.google\.com\//i.test(url) && !/photos\.google\.com\/(u\/\d+\/)?share\//i.test(url)) { msg('That link only works for you. In Google Photos, tap Share, then Copy link, and paste that one.'); return; }
    if ((Date.now() - new Date(date + 'T12:00').getTime()) / 864e5 > 59) { msg('That event was more than 60 days ago, so the album would be removed tonight.'); return; }
    const btn = $('#al-save'); btn.disabled = true; msg('Saving…', true);
    let path = null;
    try {
      const file = $('#al-file').files && $('#al-file').files[0];
      if (file) {
        const blob = await square(file);
        path = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2)) + '.jpg';
        const up = await sb.storage.from('album-covers').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
        if (up.error) throw up.error;
      }
      const res = await sb.from('photo_albums').insert({ title, event_date: date, album_url: url, cover_path: path, created_by: myId });
      if (res.error) { if (path) sb.storage.from('album-covers').remove([path]); throw res.error; }
      $('#al-form').reset(); msg('Added. It is on the announcement board and the Photo albums page now.', true); load();
    } catch (err) {
      msg('That could not be saved. Has the albums SQL been run (supabase/albums.sql)? Please try again.');
    } finally { btn.disabled = false; }
  });
  load();
});
