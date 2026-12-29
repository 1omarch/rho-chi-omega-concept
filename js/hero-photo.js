// A chapter photo behind the heading at the top of a member page.
// The photos are private: Supabase > Storage > portal-files > heroes. Only signed-in sorors can load them.
// To change a photo, upload a new one there with the same name. No photo there = the page shows its plain heading.
document.addEventListener('rco-auth-ready', async () => {
  // page: [file name in "heroes", how far down the photo to look so faces stay in view]
  const PAGES = {
    'portal.html': ['home', '69%'],
    'portal-calendar.html': ['calendar', '49%'],
    'portal-events.html': ['events', '20%'],
    'portal-resources.html': ['resources', '42%'],
    'portal-committees.html': ['committees', '48%'],
    'portal-directory.html': ['directory', '6%']
  };
  const cfg = PAGES[location.pathname.split('/').pop() || 'portal.html'];
  const hero = document.querySelector('.portal-hero, .rs-hero');
  if (!cfg || !hero) return;
  const [name, lookAt] = cfg;
  const key = 'rco-hero:' + name;

  const show = url => new Promise(done => {
    const im = new Image();
    im.onload = () => {
      hero.style.setProperty('--hero-photo', `url("${url}")`);
      hero.style.setProperty('--hero-y', lookAt);
      hero.classList.add('has-photo');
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
    const { data } = await window.rcoAuth.client.storage.from('portal-files').createSignedUrl(`heroes/${name}.jpg`, 3600);
    if (!data || !data.signedUrl) return;
    if (await show(data.signedUrl)) sessionStorage.setItem(key, JSON.stringify({ url: data.signedUrl, exp: Date.now() + 50 * 60 * 1000 }));
  } catch (e) { /* the plain heading stays */ }
});
