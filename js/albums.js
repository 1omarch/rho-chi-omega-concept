// "In Case You Missed It" on Portal Home (supabase/albums.sql): picture tiles that open the photo album,
// plus a slide on the announcement board for albums from the last two weeks. Members only.
document.addEventListener('rco-auth-ready', async () => {
  const slot = document.getElementById('icymi');
  if (!slot) return;
  const sb = window.rcoAuth.client;
  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => { if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v); });
    kids.flat().forEach(k => { if (k != null) n.append(k); });
    return n;
  };
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const dateOf = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
  const nice = iso => { const d = dateOf(iso); return `${MONTHS[d.getMonth()]} ${d.getDate()}`; };

  try {
    const { data, error } = await sb.from('photo_albums').select('*').order('event_date', { ascending: false }).limit(8);
    if (error || !data || !data.length) return;                      // nothing to show (or not set up yet)
    const albums = data.filter(a => /^https:\/\//i.test(a.album_url));
    if (!albums.length) return;

    const paths = albums.map(a => a.cover_path).filter(Boolean);
    const covers = new Map();
    if (paths.length) {
      const signed = await sb.storage.from('album-covers').createSignedUrls(paths, 3600);
      (signed.data || []).forEach(s => { if (s.signedUrl) covers.set(s.path, s.signedUrl); });
    }
    const picture = (a, cls) => {
      const url = covers.get(a.cover_path);
      return url ? el('img', { class: cls, src: url, alt: '', loading: 'lazy' })
        : el('span', { class: cls + ' is-blank', 'aria-hidden': 'true' }, el('img', { src: 'images/single-ivy-leaf-tight.png', alt: '' }));
    };

    slot.replaceChildren(el('section', { class: 'icymi', 'aria-labelledby': 'icymi-h' },
      el('h2', { id: 'icymi-h', class: 'icymi-h', text: 'In Case You Missed It' }),
      el('p', { class: 'icymi-sub', text: 'Tap a picture to see the photos.' }),
      el('div', { class: 'icymi-grid' }, albums.map(a => el('a', { class: 'icymi-tile', href: a.album_url, target: '_blank', rel: 'noopener', 'aria-label': 'See the photos: ' + a.title + ', ' + nice(a.event_date) },
        picture(a, 'icymi-pic'),
        el('span', { class: 'icymi-cap' }, el('strong', { text: a.title }), el('span', { text: nice(a.event_date) })))))));

    // fresh albums also get a slide on the announcement board
    if (window.rcoAnnouncements && window.rcoAnnouncements.add) {
      const cutoff = new Date(); cutoff.setHours(0, 0, 0, 0); cutoff.setDate(cutoff.getDate() - 14);
      albums.filter(a => dateOf(a.event_date) >= cutoff).slice(0, 2).forEach(a => {
        const url = covers.get(a.cover_path);
        window.rcoAnnouncements.add(el('article', { class: 'ann-slide' },
          el('div', { class: 'ann-copy' }, el('span', { class: 'ann-tag', text: 'In case you missed it' }), el('h3', { text: a.title }),
            el('p', { text: 'See the photos from ' + nice(a.event_date) + '.' }),
            el('div', { class: 'ann-actions' }, el('a', { class: 'btn btn-ivy btn-caps', href: a.album_url, target: '_blank', rel: 'noopener', text: 'See the photos' }))),
          url ? el('div', { class: 'ann-visual v-flyer' }, el('a', { class: 'ann-flyer-btn', href: a.album_url, target: '_blank', rel: 'noopener', 'aria-label': 'See the photos: ' + a.title }, el('img', { src: url, alt: '' })))
            : el('div', { class: 'ann-visual v-save', 'aria-hidden': 'true' }, el('img', { src: 'images/single-ivy-leaf-tight.png', alt: '' }), el('p', { class: 'script', text: 'Memories' }))));
      });
    }
  } catch (err) { /* the albums are a bonus; the rest of Portal Home still works */ }
});
