// A chapter photo behind the heading at the top of a member page.
// The photos are private: Supabase > Storage > portal-files > heroes. Only signed-in sorors can load them.
// Each page looks for its own name first (home.jpg, calendar.jpg, events.jpg, resources.jpg, committees.jpg,
// directory.jpg), then the "pic" file listed below. So to change a page's photo, upload one with the page's name.
// No photo there = the page shows its plain heading.
document.addEventListener('rco-auth-ready', async () => {
  // page: [page name in "heroes", the file to use if there is none by that name, how far down the photo to look so faces stay in view,
  //        how far across to look, how much of the photo's width to show (1 = all of it, 0.7 = zoomed in on the middle)]
  const PAGES = {
    'portal.html': ['home', 'pic 4.JPG', '69%'],
    'portal-calendar.html': ['calendar', 'pic 5.JPG', '49%'],
    'portal-events.html': ['events', 'pic 7.JPG', '20%'],
    'portal-resources.html': ['resources', 'pic 3.JPG', '42%'],
    'portal-committees.html': ['committees', 'pic 1.JPG', '45%', '53%', 0.7],
    'portal-directory.html': ['directory', 'pic 2.JPG', '6%']
  };
  const cfg = PAGES[location.pathname.split('/').pop() || 'portal.html'];
  const hero = document.querySelector('.portal-hero, .rs-hero');
  if (!cfg || !hero) return;
  const [name, spare, lookAt, across = '50%', keep = 1] = cfg;
  const key = 'rco-hero:' + name;

  const show = url => new Promise(done => {
    const im = new Image();
    im.onload = () => {
      hero.style.setProperty('--hero-photo', `url("${url}")`);
      hero.style.setProperty('--hero-y', lookAt);
      hero.style.setProperty('--hero-x', across);
      hero.classList.add('has-photo');
      if (keep < 1) {
        // zoom in so the empty sides of the picture are cut off, while still covering the whole heading area
        const fit = () => {
          const scale = Math.max(hero.clientWidth / (keep * im.naturalWidth), hero.clientHeight / im.naturalHeight);
          hero.style.setProperty('--hero-size', Math.ceil(im.naturalWidth * scale) + 'px auto');
        };
        fit();
        if (window.ResizeObserver) new ResizeObserver(fit).observe(hero);
      }
      done(true);
    };
    im.onerror = () => done(false);
    im.src = url;
  });

  // reuse this hour's link so the photo is not downloaded again on every visit
  try {
    const kept = JSON.parse(sessionStorage.getItem(key) || 'null');
    if (kept && kept.exp > Date.now() && await show(kept.url)) return;
  } catch (e) { /* storage unavailable */ }
  try {
    for (const file of [`${name}.jpg`, spare]) {
      const { data } = await window.rcoAuth.client.storage.from('portal-files').createSignedUrl(`heroes/${file}`, 3600);
      if (data && data.signedUrl && await show(data.signedUrl)) {
        sessionStorage.setItem(key, JSON.stringify({ url: data.signedUrl, exp: Date.now() + 50 * 60 * 1000 }));
        return;
      }
    }
  } catch (e) { /* the plain heading stays */ }
});
