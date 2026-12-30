// A chapter photo behind the heading at the top of a member page.
// Officers change them in Officer Tools > Events & gallery > Page photos (js/page-photos-admin.js).
// The pictures are private (Supabase > Storage > portal-files > heroes): only signed-in sorors can load them.
// Which picture, and how it is cropped, is saved in the page_photos table (supabase/page-photos.sql).
// Until a page has a saved choice it uses <page>.jpg, or the "spare" file from the first upload.
(() => {
  // x, y: the spot in the picture to keep in view (0 to 1, left to right and top to bottom).
  // zoom: 1 = as much of the picture as fits, bigger = closer in.
  // wide / phone: about how tall the picture is on a computer (1280 wide) and on a phone (390 wide), for the preview.
  // On phones it is a short, wide strip with only the title on it, so it is cropped much like on a computer.
  const PAGES = {
    home:       { label: 'Portal Home', url: 'portal.html',            title: 'Welcome to the RCO Portal.',       spare: 'pic 4.JPG', x: 0.5,  y: 0.58, zoom: 1,    wide: 400, phone: 195 },
    calendar:   { label: 'Calendar',    url: 'portal-calendar.html',   title: 'What’s coming up.',                spare: 'pic 5.JPG', x: 0.5,  y: 0.49, zoom: 1,    wide: 300, phone: 195 },
    events:     { label: 'Events',      url: 'portal-events.html',     title: 'Upcoming events & registration.',  spare: 'pic 7.JPG', x: 0.5,  y: 0.33, zoom: 1,    wide: 400, phone: 195 },
    resources:  { label: 'Resources',   url: 'portal-resources.html',  title: 'Dues, documents & finances.',      spare: 'pic 3.JPG', x: 0.5,  y: 0.47, zoom: 1,    wide: 620, phone: 195 },
    committees: { label: 'Committees',  url: 'portal-committees.html', title: 'Committee dashboard.',             spare: 'pic 1.JPG', x: 0.51, y: 0.47, zoom: 1.43, wide: 520, phone: 195 },
    directory:  { label: 'Directory',   url: 'portal-directory.html',  title: 'Get to know your chapter members.', spare: 'pic 2.JPG', x: 0.5,  y: 0.28, zoom: 1,    wide: 400, phone: 195 }
  };

  // where a picture (iw x ih) goes inside a heading (w x h): it always covers the whole heading
  function place(iw, ih, w, h, set) {
    const scale = Math.max(set.zoom * w / iw, h / ih);
    const W = iw * scale, H = ih * scale;
    const at = (spot, full, box) => Math.min(0, Math.max(box - full, box / 2 - spot * full));
    return { w: W, h: H, left: at(set.x, W, w), top: at(set.y, H, h) };
  }

  async function saved(client, name) {
    try {
      const { data, error } = await client.from('page_photos').select('*').eq('page', name).maybeSingle();
      return { row: data || null, error };
    } catch (error) { return { row: null, error }; }
  }
  // phones can have their own crop, and their own photo; without them they follow the computer version
  const hasPhone = row => !!row && (row.phone_x != null || !!row.phone_path);
  const settingOf = (name, row, forPhone) => {
    const d = forPhone && hasPhone(row) && row.phone_x != null
      ? { x: row.phone_x, y: row.phone_y, zoom: row.phone_zoom } : row || PAGES[name];
    return { x: Number(d.x), y: Number(d.y), zoom: Number(d.zoom) };
  };
  const filesFor = (name, row, forPhone) => [...new Set([forPhone && row && row.phone_path, row && row.path, `${name}.jpg`, PAGES[name].spare].filter(Boolean))];

  const load = url => new Promise(done => {
    const im = new Image();
    im.onload = () => done(im);
    im.onerror = () => done(null);
    im.src = url;
  });
  // the picture for a file in "heroes", reusing this hour's link so it is not downloaded on every visit
  async function picture(client, file) {
    const key = 'rco-hero:' + file;
    try {
      const kept = JSON.parse(sessionStorage.getItem(key) || 'null');
      if (kept && kept.exp > Date.now()) {
        const im = await load(kept.url);
        if (im) return { im, url: kept.url };
      }
    } catch (e) { /* storage unavailable */ }
    try {
      const { data } = await client.storage.from('portal-files').createSignedUrl(`heroes/${file}`, 3600);
      if (!data || !data.signedUrl) return null;
      const im = await load(data.signedUrl);
      if (!im) return null;
      try { sessionStorage.setItem(key, JSON.stringify({ url: data.signedUrl, exp: Date.now() + 50 * 60 * 1000 })); } catch (e) { /* ignore */ }
      return { im, url: data.signedUrl };
    } catch (e) { return null; }
  }

  window.rcoHero = { PAGES, place, saved, hasPhone, settingOf, filesFor, picture };

  document.addEventListener('rco-auth-ready', async () => {
    const here = location.pathname.split('/').pop() || 'portal.html';
    const name = Object.keys(PAGES).find(k => PAGES[k].url === here);
    const hero = document.querySelector('.portal-hero, .rs-hero');
    if (!name || !hero) return;
    const client = window.rcoAuth.client;
    const { row } = await saved(client, name);
    if (row && row.hidden) return;                  // an officer took the picture off this page

    const phones = window.matchMedia('(max-width: 640px)');
    // the title rides on the photo on phones; the description under it is left out (css/portal.css)
    const title = [...hero.querySelectorAll(':scope > .container > .eyebrow, :scope > .container > h1')];
    const home = title.length ? title[0].parentNode : null;
    let band = null;

    // the picture and crop for this kind of screen, fetched the first time it is needed
    const versions = {};
    const version = forPhone => versions[forPhone] || (versions[forPhone] = (async () => {
      for (const file of filesFor(name, row, forPhone)) {
        const found = await picture(client, file);
        if (found) return { ...found, set: settingOf(name, row, forPhone) };
      }
      return null;
    })());

    const fit = async () => {
      const forPhone = phones.matches;
      const found = await version(forPhone);
      if (!found || forPhone !== phones.matches) return;
      const { im, url, set } = found;
      hero.style.setProperty('--hero-photo', `url("${url}")`);
      if (forPhone && !band) {
        band = document.createElement('div');
        band.className = 'hero-band';
        band.append(...title);
        hero.prepend(band);
      } else if (!forPhone && band) {
        if (home) home.prepend(...title);
        band.remove(); band = null;
      }
      hero.classList.toggle('has-photo', !band);
      hero.classList.toggle('has-band', !!band);
      const box = band || hero;
      const p = place(im.naturalWidth, im.naturalHeight, box.clientWidth, box.clientHeight, set);
      box.style.setProperty('--hero-size', `${Math.ceil(p.w)}px ${Math.ceil(p.h)}px`);
      box.style.setProperty('--hero-x', `${Math.ceil(p.left)}px`);
      box.style.setProperty('--hero-y', `${Math.ceil(p.top)}px`);
    };
    await fit();
    if (window.ResizeObserver) new ResizeObserver(fit).observe(hero);
    phones.addEventListener('change', fit);
  });
})();
