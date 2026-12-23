// Member portal sign-in. Sorors sign in with an emailed link; the roster (Supabase) decides who gets in.
(function () {
  const doc = document.documentElement;

  // Features that can be switched off until the chapter is ready for them.
  // To show RCO Rewards again, change `rewards` to true (one word, then publish).
  // `testPasswords` shows a password sign-in for invited testers while sign-in emails are not set up yet.
  // Their accounts are made by hand in Supabase > Authentication > Users. Change to false at launch.
  const FEATURES = { rewards: false, testPasswords: true };
  if (!FEATURES.rewards) {
    doc.classList.add('no-rewards');
    const css = document.createElement('style');
    css.textContent = 'html.no-rewards a[href="portal-rewards.html"], html.no-rewards [data-feature="rewards"] { display: none !important; }';
    document.head.append(css);
    if (location.pathname.endsWith('portal-rewards.html')) { location.replace('portal.html'); return; }
  }

  doc.classList.add('auth-pending');
  if ('serviceWorker' in navigator) window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });

  const state = { client: null, member: null, session: null, checking: false };
  window.rcoAuth = state;

  // Times: the chapter lives in Central Time, but every soror sees meeting times in her own device's time zone.
  // Anyone not on Central also sees the Central time, so a chair's "7:30 Central" always matches.
  window.rcoTime = (function () {
    const CT = 'America/Chicago';
    let dev = CT;
    try { dev = Intl.DateTimeFormat().resolvedOptions().timeZone || CT; } catch (e) { /* stay on Central */ }
    const WALL = { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' };
    const wall = (t, tz) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', Object.assign({ timeZone: tz, hourCycle: 'h23' }, WALL)).formatToParts(new Date(t)).map(x => [x.type, x.value])); return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second); };
    const offset = (d, tz) => Math.round((wall(d, tz) - Math.floor(d.getTime() / 1000) * 1000) / 60000);
    const same = d => offset(d, dev) === offset(d, CT);
    const fmt = (d, o, tz) => new Intl.DateTimeFormat('en-US', Object.assign({ timeZone: tz || dev }, o)).format(d);
    const dayOf = (d, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz || dev, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
    const abbr = d => { const s = fmt(d, { timeZoneName: 'short' }); return s.slice(s.lastIndexOf(' ') + 1); };
    const T = { hour: 'numeric', minute: '2-digit' };
    // "7:30 PM" on a Central device; elsewhere "8:30 PM EST (7:30 PM Central)", or just "8:30 PM EST" when short
    const clock = (d, short) => { const t = fmt(d, T); return same(d) ? t : t + ' ' + abbr(d) + (short ? '' : ' (' + fmt(d, T, CT) + ' Central)'); };
    // a date and time written in Central ("2026-12-11", "18:00") as the exact moment it means
    const fromCentral = (day, time) => {
      const [y, m, d] = day.split('-').map(Number), [h, mi] = String(time || '00:00').split(':').map(Number);
      const guess = Date.UTC(y, m - 1, d, h, mi);
      let t = guess - (wall(guess, CT) - guess);
      t = guess - (wall(t, CT) - t);
      return new Date(t);
    };
    const note = d => same(d) ? '' : fmt(d, T, CT) + ' Central';        // the Central time, only when it differs from hers
    return { zone: dev, central: CT, dayOf, fmt, clock, note, same, fromCentral };
  })();
  // the tools an officer can be given (admins have all of them); the database enforces it, see supabase/access.sql
  window.RCO_TOOLS = [
    ['roster', 'Roster', 'Add and update sorors.'],
    ['events', 'Events & flyers', 'Post events with flyers and RSVP info.'],
    ['gallery', 'Gallery', 'Add and arrange the home page photos.'],
    ['suggestions', 'Suggestions', 'Read ideas sorors send from the Help page.'],
    ['meeting', 'Meeting tools', 'Open check-in and start quick votes.'],
    ['finance', 'Finance', 'Financial reports now; dues and payments when they are set up.'],
    ['reports', 'Report drop box', 'Read the reports sorors send to the Grammateus.'],
    ['talent', 'Talent finder', 'Search the chapter\u2019s Talent & Expertise answers and download them.']
  ];
  // job titles (same names as the Wix roles) with the tools each one starts with; admins can change the ticks
  window.RCO_JOBS = {
    'Pecunious Grammateus': ['finance'],
    'Grammateus': ['reports'],
    'Website Manager': ['roster', 'events', 'gallery', 'suggestions', 'meeting'],
    'Limited Website Manager': ['events', 'gallery', 'suggestions'],
    'Website Designer': ['events', 'gallery'],
    'Website Assistant': ['gallery', 'suggestions'],
    'Meeting Manager': ['meeting'],
    'Talent Coordinator': ['talent']
  };
  state.buildAppBar = m => buildAppBar(m);

  // Links to private files only work for one hour. If a page has been left open longer than that,
  // make a fresh link at the moment it is tapped, so it never fails with "InvalidJWT".
  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('a[href*="/storage/v1/object/sign/"]');
    if (!a || !state.client) return;
    let url, bucket, path;
    try {
      url = new URL(a.href);
      const found = url.pathname.match(/\/storage\/v1\/object\/sign\/([^/]+)\/(.+)$/);
      const claim = url.searchParams.get('token').split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      if (JSON.parse(atob(claim)).exp * 1000 - Date.now() > 5 * 60000) return;    // still good: open it as usual
      bucket = found[1]; path = decodeURIComponent(found[2]);
    } catch (err) { return; }
    e.preventDefault();
    const saves = url.searchParams.has('download') || a.hasAttribute('download');
    const win = saves ? null : window.open('', '_blank');        // opened now, while her tap still counts
    if (win) win.opener = null;
    const options = url.searchParams.has('download') ? { download: url.searchParams.get('download') || true } : undefined;
    state.client.storage.from(bucket).createSignedUrl(path, 3600, options).then(({ data }) => {
      if (!data || !data.signedUrl) throw new Error('no link');
      a.href = data.signedUrl;
      if (win) win.location.replace(data.signedUrl); else location.assign(data.signedUrl);
    }).catch(() => { if (win) win.close(); location.reload(); });   // a reload makes every link new again
  }, true);

  const cfg = window.RCO_SUPABASE;
  const lib = window.supabase;

  /* ---------- small helpers ---------- */
  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => {
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v);
    });
    kids.flat().forEach(k => n.append(k));
    return n;
  };
  const page = () => location.origin + location.pathname;

  /* ---------- the sign-in gate ---------- */
  let gate = null;

  function lock() {
    doc.classList.remove('auth-pending');
    doc.classList.add('auth-locked');
    Array.from(document.body.children).forEach(c => { if (c !== gate && c.tagName !== 'SCRIPT') c.setAttribute('inert', ''); });
  }
  function unlock() {
    doc.classList.remove('auth-pending', 'auth-locked');
    Array.from(document.body.children).forEach(c => c.removeAttribute('inert'));
    if (gate) { gate.remove(); gate = null; }
  }

  function showGate(content) {
    if (!gate) {
      gate = el('div', { class: 'auth-gate', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'auth-title' });
      document.body.append(gate);
    }
    gate.replaceChildren(el('div', { class: 'auth-card' },
      el('img', { class: 'auth-crest', src: 'images/aka-emblem.png', alt: '' }),
      el('p', { class: 'auth-eyebrow', text: 'Rho Chi Omega · Member Portal' }),
      content));
    lock();
    const first = gate.querySelector('input, button');
    if (first) first.focus({ preventScroll: true });
  }

  function viewSignIn(message) {
    const input = el('input', { type: 'email', id: 'auth-email', name: 'email', required: true, autocomplete: 'email', inputmode: 'email', placeholder: 'you@example.com', 'aria-describedby': 'auth-help' });
    const btn = el('button', { type: 'submit', class: 'btn btn-primary auth-btn', text: 'Email me a sign-in link' });
    const note = el('p', { class: 'auth-msg', role: 'alert', text: message || '' });
    const form = el('form', { class: 'auth-form' },
      el('label', { for: 'auth-email', text: 'Your email address' }), input, btn, note);
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const email = input.value.trim().toLowerCase();
      if (!email) return;
      btn.disabled = true; btn.textContent = 'Sending…'; note.textContent = '';
      const { error } = await state.client.auth.signInWithOtp({ email, options: { emailRedirectTo: page(), shouldCreateUser: true } });
      if (error) {
        btn.disabled = false; btn.textContent = 'Email me a sign-in link';
        note.textContent = /rate|too many|seconds/i.test(error.message)
          ? 'Too many requests right now. Please wait a minute and try again.'
          : 'We couldn’t send the link. Please check the address and try again.';
        return;
      }
      viewSent(email);
    });
    showGate([
      el('h1', { id: 'auth-title', text: 'Sign in' }),
      el('p', { id: 'auth-help', class: 'auth-help', text: 'Enter the email address the chapter has on file for you. We’ll send you a secure link to sign in. No password needed.' }),
      form,
      FEATURES.testPasswords ? testerButton(input) : ''
    ]);
  }

  function testerButton(emailInput) {
    const b = el('button', { type: 'button', class: 'btn btn-ghost auth-btn', text: 'Testers: use a password' });
    b.addEventListener('click', () => viewPassword(emailInput.value));
    return b;
  }

  function viewPassword(startEmail) {
    const email = el('input', { type: 'email', id: 'auth-email', name: 'email', required: true, autocomplete: 'username', inputmode: 'email', placeholder: 'you@example.com' });
    email.value = startEmail || '';
    const pass = el('input', { type: 'password', id: 'auth-password', name: 'password', required: true, autocomplete: 'current-password', placeholder: 'The password you were given' });
    const btn = el('button', { type: 'submit', class: 'btn btn-primary auth-btn', text: 'Sign in' });
    const note = el('p', { class: 'auth-msg', role: 'alert' });
    const form = el('form', { class: 'auth-form' },
      el('label', { for: 'auth-email', text: 'Your email address' }), email,
      el('label', { for: 'auth-password', text: 'Password' }), pass,
      btn, note);
    form.addEventListener('submit', async e => {
      e.preventDefault();
      btn.disabled = true; btn.textContent = 'Checking\u2026'; note.textContent = '';
      const { error } = await state.client.auth.signInWithPassword({ email: email.value.trim().toLowerCase(), password: pass.value.trim() });
      if (error) {
        btn.disabled = false; btn.textContent = 'Sign in';
        note.textContent = /rate|too many|seconds/i.test(error.message)
          ? 'Too many tries right now. Please wait a minute and try again.'
          : 'That email and password didn\u2019t match. Check for typos, or ask the person who invited you.';
      }
      // on success, onAuthStateChange takes over and checks the roster
    });
    const back = el('button', { type: 'button', class: 'btn btn-ghost auth-btn', text: 'Go back' });
    back.addEventListener('click', () => viewSignIn());
    showGate([
      el('h1', { id: 'auth-title', text: 'Tester sign in' }),
      el('p', { class: 'auth-help', text: 'For sorors invited to try the site early. Use your email address and the password you were given.' }),
      form,
      back
    ]);
  }

  function viewSent(email) {
    const input = el('input', { type: 'text', id: 'auth-code', name: 'code', required: true, autocomplete: 'one-time-code', inputmode: 'numeric', pattern: '[0-9]*', maxlength: '10', placeholder: 'Code from the email', 'aria-describedby': 'auth-help' });
    const btn = el('button', { type: 'submit', class: 'btn btn-primary auth-btn', text: 'Sign in with code' });
    const note = el('p', { class: 'auth-msg', role: 'alert' });
    const form = el('form', { class: 'auth-form' }, el('label', { for: 'auth-code', text: 'Sign-in code' }), input, btn, note);
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const token = input.value.replace(/\s+/g, '');
      if (!token) return;
      btn.disabled = true; btn.textContent = 'Checking…'; note.textContent = '';
      const { error } = await state.client.auth.verifyOtp({ email, token, type: 'email' });
      if (error) {
        btn.disabled = false; btn.textContent = 'Sign in with code';
        note.textContent = 'That code didn’t work. It may have expired. Check the digits or request a new one.';
        input.focus();
      }
      // on success, onAuthStateChange takes over and checks the roster
    });
    const again = el('button', { type: 'button', class: 'btn btn-ghost auth-btn', text: 'Use a different email' });
    again.addEventListener('click', () => viewSignIn());
    showGate([
      el('h1', { id: 'auth-title', text: 'Check your email' }),
      el('p', { id: 'auth-help', class: 'auth-help' }, 'We sent a sign-in email to ', el('strong', { text: email }), '. It can take a minute and may land in spam. Open the link in it, or type the code from it below.'),
      form,
      again
    ]);
  }

  function viewNotOnRoster(email) {
    const out = el('button', { type: 'button', class: 'btn btn-ghost auth-btn', text: 'Sign out' });
    out.addEventListener('click', signOut);
    showGate([
      el('h1', { id: 'auth-title', text: 'Not on the roster yet' }),
      el('p', { class: 'auth-help' }, 'You’re signed in as ', el('strong', { text: email }), ', but that address isn’t on the chapter roster. If you think it should be, please contact a site admin. They can add you, or tell them which email address to use.'),
      out
    ]);
  }

  function viewError(msg) {
    const retry = el('button', { type: 'button', class: 'btn btn-primary auth-btn', text: 'Try again' });
    retry.addEventListener('click', () => location.reload());
    showGate([
      el('h1', { id: 'auth-title', text: navigator.onLine === false ? 'You’re offline' : 'Sign-in is unavailable' }),
      el('p', { class: 'auth-help', text: navigator.onLine === false ? 'Please check your Wi-Fi or mobile data, then try again.' : (msg || 'We couldn’t reach the sign-in service. Please try again in a moment.') }),
      retry
    ]);
  }

  /* ---------- membership check + reveal ---------- */
  async function checkMembership(session) {
    if (state.checking) return;
    state.checking = true;
    state.session = session;
    try {
      const { data, error } = await state.client.rpc('my_membership');
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      if (!row) { state.member = null; viewNotOnRoster(session.user.email); return; }
      state.member = { name: row.full_name || session.user.email, role: row.role, email: session.user.email, areas: [], title: null };
      // which tools she may use; before supabase/access.sql is installed, officers keep what they had (roster, gallery, suggestions)
      let areas = row.role === 'officer' ? ['roster', 'gallery', 'suggestions'] : [];
      try {
        const acc = await state.client.rpc('my_access');
        const a = !acc.error && Array.isArray(acc.data) ? acc.data[0] : null;
        if (a) { areas = a.access_areas || []; state.member.title = a.access_title || null; }
      } catch (e2) { /* keep the fallback */ }
      try { const fd = await state.client.rpc('my_front_desk'); state.member.frontDesk = !fd.error && fd.data === true; }
      catch (e3) { /* supabase/frontdesk.sql not installed yet */ }
      state.member.areas = row.role === 'admin' ? window.RCO_TOOLS.map(t => t[0]) : areas;
      state.member.can = area => state.member.role === 'admin' || (state.member.role === 'officer' && state.member.areas.includes(area));
      reveal();
    } catch (err) {
      viewError();
    } finally {
      state.checking = false;
    }
  }

  // saves the device's time zone on her own roster row (once per device, and only when it changes)
  async function rememberZone(m) {
    try {
      const z = window.rcoTime.zone, mark = 'rco-tz:' + m.email;
      if (!z || localStorage.getItem(mark) === z || sessionStorage.getItem(mark + ':tried')) return;
      sessionStorage.setItem(mark + ':tried', '1');
      const { error } = await state.client.rpc('set_my_timezone', { tz: z });
      if (!error) localStorage.setItem(mark, z);
    } catch (e) { /* reminders just stay on Central */ }
  }

  function reveal() {
    unlock();
    const m = state.member;
    const header = document.querySelector('.portal-header .container');
    if (header && !header.querySelector('.auth-who')) {
      const out = el('button', { type: 'button', class: 'auth-out', text: 'Sign out' });
      out.addEventListener('click', signOut);
      const initials = m.name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
      const avatar = el('a', { class: 'auth-avatar', href: 'portal-profile.html', title: 'My profile', 'aria-label': 'My profile', text: initials });
      const badge = el('span', { class: 'auth-badge', 'aria-live': 'polite', hidden: true });
      header.append(el('div', { class: 'auth-who' }, el('span', { class: 'auth-avatar-wrap' }, avatar, badge), el('a', { class: 'auth-name', href: 'portal-profile.html', title: 'My profile', text: m.name }), out));
      loadAvatar(avatar, m);
      startInbox(badge, avatar);
      sweepFiles();
    }
    const tabBar = document.querySelector('.portal-tabs .container');
    if (tabBar && !tabBar.querySelector('[href="portal-profile.html"]')) {
      const mine = el('a', { href: 'portal-profile.html', text: 'My Profile' });
      if (location.pathname.endsWith('portal-profile.html')) mine.classList.add('is-active');
      tabBar.append(mine);
    }
    // the Philacter (front desk) gets one extra tab and nothing else
    if (m.frontDesk && tabBar && !tabBar.querySelector('[href="portal-door.html"]')) {
      const d = el('a', { href: 'portal-door.html', text: 'Front Desk' });
      if (location.pathname.endsWith('portal-door.html')) d.classList.add('is-active');
      tabBar.append(d);
    }
    // officers and admins get ONE extra tab, "Officer Tools"; roster, gallery, suggestions and message review live behind it
    const OFFICER_PAGES = ['portal-officer.html', 'portal-roster.html', 'portal-gallery.html', 'portal-feedback.html', 'portal-message-review.html', 'portal-events-admin.html', 'portal-access.html', 'portal-import.html', 'portal-talent-admin.html', 'portal-attendance.html'];   // portal-reports.html is for every soror, so it is not listed
    if (m.role === 'officer' || m.role === 'admin') {
      if (tabBar && !tabBar.querySelector('[href="portal-officer.html"]')) {
        const t = el('a', { href: 'portal-officer.html', text: 'Officer Tools' });
        if (OFFICER_PAGES.some(pg => location.pathname.endsWith(pg))) t.classList.add('is-active');
        tabBar.append(t);
      }
      if (OFFICER_PAGES.some(pg => location.pathname.endsWith(pg)) && !location.pathname.endsWith('portal-officer.html')) {
        const hero = document.querySelector('.portal-hero .container');
        if (hero && !hero.querySelector('.officer-back')) hero.prepend(el('a', { class: 'officer-back', href: 'portal-officer.html', text: '\u2190 Officer Tools' }));
      }
    }
    try { buildAppBar(m); } catch (err) { /* the app bar is a nicety; never block the page */ }
    rememberZone(m);
    try {   // quick-vote pop-up on every portal page (same version stamp as this script, so updates are picked up)
      const me = document.querySelector('script[src*="portal-auth.js"]');
      const ver = me && (me.getAttribute('src').match(/\?v=(\d+)/) || [])[1];
      const sc = document.createElement('script'); sc.src = 'js/poll-popup.js' + (ver ? '?v=' + ver : ''); sc.defer = true;
      document.head.append(sc);
    } catch (err) { /* the pop-up is optional */ }
    document.dispatchEvent(new CustomEvent('rco-auth-ready', { detail: m }));
  }

  // small picture beside the name: her personal picture, else her directory photo, else her initials
  function showAvatar(node, url) {
    const im = new Image();
    im.onload = () => { node.style.backgroundImage = `url("${url}")`; node.textContent = ''; node.classList.add('has-photo'); };
    im.src = url;
  }
  async function loadAvatar(node, m) {
    document.addEventListener('rco-avatar-changed', e => { if (e.detail && e.detail.url) showAvatar(node, e.detail.url); });
    try {
      const c = JSON.parse(sessionStorage.getItem('rco-avatar') || 'null');
      if (c && c.email === m.email && c.exp > Date.now()) { showAvatar(node, c.url); return; }
    } catch (e) { /* storage unavailable */ }
    try {
      const sb = state.client;
      const { data: id } = await sb.rpc('my_member_id');
      if (!id) return;
      let path = null;
      const { data: p } = await sb.from('profiles').select('photo_file').eq('member_id', id).maybeSingle();
      if (p && p.photo_file) path = p.photo_file;
      if (!path) {
        const { data: d } = await sb.from('directory').select('photo_file').eq('member_id', id).not('photo_file', 'is', null).limit(1);
        if (d && d[0]) path = 'directory/' + d[0].photo_file;
      }
      if (!path) {
        const { data: d } = await sb.from('directory').select('photo_file').ilike('display_name', m.name).not('photo_file', 'is', null).limit(1);
        if (d && d[0]) path = 'directory/' + d[0].photo_file;
      }
      if (!path) return;
      const { data: s } = await sb.storage.from('portal-files').createSignedUrl(path, 3600);
      if (!s || !s.signedUrl) return;
      showAvatar(node, s.signedUrl);
      try { sessionStorage.setItem('rco-avatar', JSON.stringify({ email: m.email, url: s.signedUrl, exp: Date.now() + 50 * 60 * 1000 })); } catch (e) { /* ignore */ }
    } catch (e) { /* initials stay */ }
  }

  // unread messages: a pink dot on the profile picture, updated live and every minute
  async function startInbox(badge, avatar) {
    const sb = state.client;
    async function refresh() {
      const { data, error } = await sb.rpc('unread_total');
      if (error) return;
      const n = Number(data) || 0;
      badge.hidden = n === 0;
      badge.textContent = n > 9 ? '9+' : String(n);
      document.dispatchEvent(new CustomEvent('rco-unread', { detail: n }));
      try { if (n && navigator.setAppBadge) navigator.setAppBadge(n); else if (navigator.clearAppBadge) navigator.clearAppBadge(); } catch (e) { /* not supported */ }
      avatar.href = n ? 'portal-profile.html#messages' : 'portal-profile.html';
      avatar.title = n ? `My profile (${n} unread message${n === 1 ? '' : 's'})` : 'My profile';
      const tab = document.getElementById('pf-badge');
      if (tab) { tab.hidden = n === 0; tab.textContent = n > 9 ? '9+' : String(n); }
    }
    await refresh();
    document.addEventListener('rco-inbox-refresh', refresh);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
    setInterval(() => { if (!document.hidden) refresh(); }, 60000);
    sb.channel('inbox-badge').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, refresh).subscribe();
  }

  // attachments whose message was destroyed are removed from storage the next time anyone opens the portal
  async function sweepFiles() {
    try {
      const last = Number(sessionStorage.getItem('rco-sweep') || 0);
      if (Date.now() - last < 30 * 60 * 1000) return;
      sessionStorage.setItem('rco-sweep', String(Date.now()));
    } catch (e) { /* storage unavailable */ }
    try {
      const sb = state.client;
      const { data, error } = await sb.from('storage_purge_queue').select('path').eq('bucket', 'message-files').limit(25);
      if (error || !data || !data.length) return;
      const paths = data.map(r => r.path);
      await sb.storage.from('message-files').remove(paths);
      await sb.from('storage_purge_queue').delete().in('path', paths);
    } catch (e) { /* try again next time */ }
  }

  /* ---------- phone app bar: the bottom tabs a real app has ---------- */
  function buildAppBar(m) {
    if (document.getElementById('rco-appbar')) return;
    const svg = d => { const n = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); n.setAttribute('viewBox', '0 0 24 24'); n.setAttribute('width', '24'); n.setAttribute('height', '24'); n.setAttribute('fill', 'none'); n.setAttribute('stroke', 'currentColor'); n.setAttribute('stroke-width', '1.9'); n.setAttribute('stroke-linecap', 'round'); n.setAttribute('stroke-linejoin', 'round'); n.setAttribute('aria-hidden', 'true'); d.forEach(p => { const e = document.createElementNS('http://www.w3.org/2000/svg', 'path'); e.setAttribute('d', p); n.append(e); }); return n; };
    const ICON = {
      home: ['M3 11l9-8 9 8', 'M5 10v10h14V10', 'M10 20v-6h4v6'],
      events: ['M7 3v4M17 3v4', 'M4 8h16v12H4z', 'M4 12h16', 'M8 16h3'],
      chat: ['M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z'],
      committees: ['M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z', 'M2.5 20c0-3.3 2.9-6 6.5-6s6.5 2.7 6.5 6', 'M16 4.4a3.5 3.5 0 0 1 0 6.2', 'M18.2 14.3c2 .7 3.5 2.6 3.5 5.2'],
      more: ['M5 12h.01M12 12h.01M19 12h.01']
    };
    const here = location.pathname.split('/').pop() || 'portal.html';
    const onMessages = here === 'portal-profile.html' && location.hash === '#messages';
    const items = [
      ['Home', 'portal.html', ICON.home, here === 'portal.html'],
      ['Events', 'portal-events.html', ICON.events, here === 'portal-events.html'],
      ['Committees', 'portal-committees.html', ICON.committees, here === 'portal-committees.html'],
      ['Messages', 'portal-profile.html#messages', ICON.chat, onMessages, 'msg']
    ];
    const bar = el('nav', { id: 'rco-appbar', 'aria-label': 'App navigation' });
    items.forEach(([label, href, icon, active, key]) => {
      const a = el('a', { href, class: 'ab-item' + (active ? ' is-active' : ''), 'data-ab': key || '' }, svg(icon), el('span', { text: label }));
      if (key === 'msg') a.append(el('i', { class: 'ab-dot', hidden: true }));
      bar.append(a);
    });
    const more = el('button', { type: 'button', class: 'ab-item', 'aria-haspopup': 'dialog' }, svg(ICON.more), el('span', { text: 'More' }));
    bar.append(more);
    // her own profile, bottom right: her picture (or initials), like other apps
    const initials = m.name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
    const face = el('span', { class: 'ab-avatar', 'aria-hidden': 'true', text: initials });
    const me = el('a', { href: 'portal-profile.html', class: 'ab-item ab-me' + (here === 'portal-profile.html' && !onMessages ? ' is-active' : ''), 'aria-label': 'My profile' }, face, el('span', { text: 'Profile' }));
    bar.append(me);
    if (window.matchMedia('(max-width: 640px)').matches) loadAvatar(face, m);

    const links = [['Chapter calendar', 'portal-calendar.html'], ['Resources', 'portal-resources.html'], ['Directory', 'portal-directory.html'], ['Officer nominations', 'portal-nominations.html'], ['Send a report', 'portal-reports.html'], ['Request a meeting', 'portal-request.html']];
    if (m.frontDesk) links.unshift(['Front desk check-in', 'portal-door.html']);
    if (m.role === 'officer' || m.role === 'admin') links.push(['Officer tools', 'portal-officer.html']);
    links.push(['Help', 'help.html'], ['Public website', 'index.html']);
    const out = el('button', { type: 'button', class: 'ab-signout', text: 'Sign out' });
    out.addEventListener('click', signOut);
    const close = el('button', { type: 'button', class: 'ab-close', 'aria-label': 'Close', text: '×' });
    const sheet = el('div', { class: 'ab-sheet', role: 'dialog', 'aria-label': 'More' }, close, el('p', { class: 'ab-name', text: m.name }),
      el('ul', {}, links.map(([t, h]) => el('li', {}, el('a', { href: h, class: here === h.split('#')[0] ? 'is-active' : '', text: t })))), out);
    const shade = el('div', { class: 'ab-shade', hidden: true }, sheet);
    const toggle = open => { shade.hidden = !open; document.body.classList.toggle('ab-open', open); };
    more.addEventListener('click', () => toggle(true));
    close.addEventListener('click', () => toggle(false));
    shade.addEventListener('click', e => { if (e.target === shade) toggle(false); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') toggle(false); });

    document.body.append(bar, shade);
    document.body.classList.add('has-appbar');
    document.addEventListener('rco-unread', ev => { const d = bar.querySelector('.ab-dot'); const n = Number(ev.detail) || 0; if (d) { d.hidden = n === 0; d.textContent = n > 9 ? '9+' : String(n); } });
  }

  async function signOut() {
    try { sessionStorage.removeItem('rco-avatar'); } catch (e) { /* ignore */ }
    await state.client.auth.signOut();
    state.member = null;
    location.href = 'portal.html';
  }

  /* ---------- start ---------- */
  async function start() {
    if (!cfg || !lib) { document.addEventListener('DOMContentLoaded', () => viewError()); return; }
    state.client = lib.createClient(cfg.url, cfg.anonKey, {
      auth: { flowType: 'implicit', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });

    const ready = () => new Promise(r => (document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', r) : r()));
    await ready();

    state.client.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') { state.member = null; viewSignIn(); }
      else if (event === 'SIGNED_IN' && session && !state.member && !state.checking) checkMembership(session);
    });

    const { data } = await state.client.auth.getSession();
    if (data.session) checkMembership(data.session);
    else if (!/access_token|refresh_token|error_description/.test(location.hash + location.search)) viewSignIn();
    else {
      // returning from the emailed link: give the library a moment to read it
      setTimeout(async () => {
        const again = await state.client.auth.getSession();
        if (!again.data.session && !state.member && !state.checking) {
          const bad = /error_description|otp_expired|access_denied/.test(location.hash + location.search);
          viewSignIn(bad ? 'That sign-in link has expired or was already used. Please request a new one.' : '');
        }
      }, 2500);
    }
  }
  start();
})();
