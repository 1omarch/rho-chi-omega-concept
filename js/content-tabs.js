// Events & gallery page: tabs. Events needs the Events tool; Gallery and Photo albums need the Gallery tool; Page photos is for admins only.
document.addEventListener('rco-auth-ready', e => {
  const me = e.detail;
  const allowed = { events: me.can('events'), gallery: me.can('gallery'), albums: me.can('gallery'), photos: me.role === 'admin' };
  const names = Object.keys(allowed);
  const note = document.getElementById('ct-photos-note');
  if (note) note.hidden = !allowed.photos;
  const tabs = {}, panels = {};
  names.forEach(k => { tabs[k] = document.getElementById('ct-tab-' + k); panels[k] = document.getElementById('ct-' + k); });
  if (names.some(k => !tabs[k] || !panels[k])) return;
  function show(name) {
    names.forEach(k => { tabs[k].setAttribute('aria-selected', String(k === name)); panels[k].hidden = k !== name; });
    try { history.replaceState(null, '', name === 'events' ? location.pathname : '#' + name); } catch (err) { /* ignore */ }
  }
  names.forEach(k => { tabs[k].addEventListener('click', () => show(k)); if (!allowed[k]) { tabs[k].hidden = true; panels[k].hidden = true; } });
  const wanted = location.hash.slice(1);
  const first = allowed[wanted] ? wanted : names.find(k => allowed[k]);
  // with no tool at all, the Events panel shows its "not turned on for you" note
  show(first || 'events');
});
