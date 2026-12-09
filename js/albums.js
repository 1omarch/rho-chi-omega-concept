// "In Case You Missed It" (supabase/albums.sql). Members only.
//   * Portal Home: one slide on the announcement board, so the page layout stays as it is
//   * portal-photos.html: every current album as same-size picture tiles
document.addEventListener('rco-auth-ready', async () => {
  const page = document.getElementById('icymi-page');
  const board = window.rcoAnnouncements;
  if (!page && !(board && board.add)) return;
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

  const none = () => { if (page) page.replaceChildren(el('p', { class: 'icymi-empty', text: 'No photo albums right now. Check back after our next event.' })); };
  try {
    const { data, error } = await sb.from('photo_albums').select('*').order('event_date', { ascending: false }).limit(60);
    const albums = (error ? [] : data || []).filter(a => /^https:\/\//i.test(a.album_url));
    if (!albums.length) { none(); return; }                          // nothing to show (or not set up yet)

    const shown = page ? albums : albums.slice(0, 1);
    const paths = shown.map(a => a.cover_path).filter(Boolean);
    const covers = new Map();
    if (paths.length) {
      const signed = await sb.storage.from('album-covers').createSignedUrls(paths, 3600);
      (signed.data || []).forEach(s => { if (s.signedUrl) covers.set(s.path, s.signedUrl); });
    }
    const leaf = () => el('img', { src: 'images/single-ivy-leaf-tight.png', alt: '' });

    if (page) {
      page.replaceChildren(el('div', { class: 'icymi-grid' }, albums.map(a => el('a', { class: 'icymi-tile', href: a.album_url, target: '_blank', rel: 'noopener', 'aria-label': 'See the photos: ' + a.title + ', ' + nice(a.event_date) },
        covers.get(a.cover_path) ? el('img', { class: 'icymi-pic', src: covers.get(a.cover_path), alt: '', loading: 'lazy' })
          : el('span', { class: 'icymi-pic is-blank', 'aria-hidden': 'true' }, leaf()),
        el('span', { class: 'icymi-cap' }, el('strong', { text: a.title }), el('span', { text: nice(a.event_date) }))))));
      return;
    }

    // Portal Home: one slide for the newest album, with a way to the rest
    const a = albums[0], url = covers.get(a.cover_path);
    board.add(el('article', { class: 'ann-slide' },
      el('div', { class: 'ann-copy' }, el('span', { class: 'ann-tag', text: 'In case you missed it' }), el('h3', { text: a.title }),
        el('p', { text: 'See the photos from ' + nice(a.event_date) + '.' }),
        el('div', { class: 'ann-actions' },
          el('a', { class: 'btn btn-ivy btn-caps', href: a.album_url, target: '_blank', rel: 'noopener', text: 'See the photos' }),
          el('a', { class: 'btn btn-ghost btn-caps', href: 'portal-photos.html', text: 'All albums' }))),
      url ? el('div', { class: 'ann-visual v-flyer' }, el('a', { class: 'ann-flyer-btn', href: a.album_url, target: '_blank', rel: 'noopener', 'aria-label': 'See the photos: ' + a.title }, el('img', { src: url, alt: '' })))
        : el('div', { class: 'ann-visual v-save', 'aria-hidden': 'true' }, leaf(), el('p', { class: 'script', text: 'Memories' }))));
  } catch (err) { none(); }
});
