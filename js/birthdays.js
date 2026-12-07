// Portal home: a birthday slide on the announcement board when sorors have birthdays today or this week
document.addEventListener('rco-auth-ready', async () => {
  if (!window.rcoAnnouncements) return;
  const sb = window.rcoAuth.client;
  const now = new Date();
  const iso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const { data, error } = await sb.rpc('upcoming_birthdays', { on_date: iso, days: 7 });
  if (error || !data || !data.length) return;

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => { if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v); });
    kids.flat().forEach(k => n.append(k));
    return n;
  };
  // official directory photos for these sorors (linked card first, exact name as a fallback)
  const ids = new Set(data.map(b => b.member_id));
  const names = new Set(data.map(b => (b.full_name || '').trim().toLowerCase()));
  const photoOf = {};
  try {
    const { data: cards } = await sb.from('directory').select('display_name,photo_file,member_id').not('photo_file', 'is', null);
    const hits = (cards || []).filter(c => ids.has(c.member_id) || (!c.member_id && names.has((c.display_name || '').trim().toLowerCase())));
    if (hits.length) {
      const { data: signed } = await sb.storage.from('portal-files').createSignedUrls(hits.map(c => 'directory/' + c.photo_file), 3600);
      const byPath = {}; (signed || []).forEach(x => { if (x.signedUrl) byPath[x.path] = x.signedUrl; });
      hits.forEach(c => {
        const url = byPath['directory/' + c.photo_file]; if (!url) return;
        photoOf[c.member_id || ('n:' + c.display_name.trim().toLowerCase())] = url;
      });
    }
  } catch (err) { /* names only */ }
  const urlFor = b => photoOf[b.member_id] || photoOf['n:' + (b.full_name || '').trim().toLowerCase()] || null;
  const initials = n => (n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  const face = (b, cls) => {
    const u = urlFor(b);
    const n = el('span', { class: 'bd-face ' + cls, title: b.full_name }, u ? '' : initials(b.full_name));
    if (u) n.style.backgroundImage = `url("${u}")`;
    return n;
  };


  const today = data.filter(b => b.days_away === 0);
  const soon = data.filter(b => b.days_away > 0);
  const when = b => b.days_away === 0 ? 'Today' : b.days_away === 1 ? 'Tomorrow' : `${MONTHS[b.birth_month - 1]} ${b.birth_day}`;

  // the birthday card: the chapter's frame with the soror's photo showing through the circle (more than one soror rotates)
  const cardsFor = (today.length ? today : soon).slice(0, 8);
  const stage = el('div', { class: 'bd-stage' });
  const cards = cardsFor.map((b, i) => {
    const u = urlFor(b);
    const photo = el('span', { class: 'bd-photo' + (u ? '' : ' is-blank') }, u ? '' : initials(b.full_name));
    if (u) photo.style.backgroundImage = `url("${u}")`;
    const card = el('div', { class: 'bd-card' + (i === 0 ? ' is-on' : '') }, photo, el('img', { class: 'bd-frame', src: 'images/birthday-frame.webp', alt: '', width: '960', height: '918' }));
    stage.append(card); return card;
  });
  const cap = el('p', { class: 'bd-cap' });
  const setCap = i => { const b = cardsFor[i]; cap.textContent = b ? `${b.full_name} \u00b7 ${when(b)}` : ''; };
  setCap(0);
  const visual = el('div', { class: 'ann-visual v-save v-bday', 'aria-hidden': 'true' }, el('div', { class: 'bd-wrap' }, stage, cap));
  if (cards.length > 1) {
    let k = 0;
    const timer = setInterval(() => {
      if (!visual.isConnected) { clearInterval(timer); return; }
      cards[k].classList.remove('is-on'); k = (k + 1) % cards.length; cards[k].classList.add('is-on'); setCap(k);
    }, 4200);
  }

  const facts = el('ul', { class: 'ann-facts' });
  [...today, ...soon].slice(0, 6).forEach(b => facts.append(el('li', { class: 'bd-li' }, face(b, 'is-sm'), `${b.full_name} \u00b7 ${when(b)}`)));
  const more = data.length - 6;

  const slide = el('article', { class: 'ann-slide', 'data-birthdays': '' },
    el('div', { class: 'ann-copy' },
      el('span', { class: 'ann-tag' }, today.length ? 'Happy birthday' : 'Birthdays this week'),
      el('h3', { text: today.length ? (today.length === 1 ? `Happy Birthday, ${today[0].full_name.split(' ')[0]}!` : 'Happy Birthday, sorors!') : 'Celebrating our sorors' }),
      el('p', { text: today.length ? 'Send some love today, and celebrate the sorors with birthdays coming up.' : 'Birthdays coming up in the chapter this week.' }),
      facts,
      more > 0 ? el('p', { class: 'ann-more', text: `and ${more} more this week` }) : ''),
    visual);
  window.rcoAnnouncements.addFirst(slide);
});
