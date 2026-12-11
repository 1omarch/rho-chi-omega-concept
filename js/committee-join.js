// Committees page: "Join" for each committee open for sign-up, plus a names list for chairs.
// For the committees on the chairman's Committee Sign Up form, Join also opens that form. Its link is kept in the
// members-only table portal_content (not in this public file).
// Joining writes a row in member_committees (the same list My Profile shows and meeting reminders use).
// supabase/committee-join.sql lets a chair (or a roster officer) read the names of those who joined.
document.addEventListener('rco-auth-ready', async e => {
  const boxes = Array.from(document.querySelectorAll('[data-join-box]'));
  if (!boxes.length) return;
  const me = e.detail;
  const sb = window.rcoAuth.client;
  const note = document.getElementById('cm-join-note');
  const say = t => { if (note) note.textContent = t; };
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

  const { data: myId } = await sb.rpc('my_member_id');
  if (!myId) return;
  // every committee on the current chairmen list (the newest year) can be joined from the drop-down
  const leadRes = await sb.from('portal_content').select('data').eq('key', 'leadership').maybeSingle();
  const groups = (((leadRes.data && leadRes.data.data) || {}).groups || []);
  const yearOf = g => parseInt((String(g.label || '').match(/\d{4}/) || ['0'])[0], 10);
  const newest = groups.reduce((best, g) => (!best || yearOf(g) >= yearOf(best)) ? g : best, null);
  // anything already offered on a card above (including the program targets drop-down) is not repeated
  const openNames = new Set([...boxes.map(b => b.dataset.join), ...Array.from(document.querySelectorAll('.cm-grid [data-join-pick] option'), o => o.value)].filter(Boolean));
  const morePick = document.getElementById('cm-more-pick');
  if (morePick && newest) {
    const names = Array.from(new Set((newest.rows || []).map(r => r[0]))).filter(n => !openNames.has(n) && !/^Target \d/.test(n)).sort((a, b) => a.localeCompare(b));
    if (names.length) {
      morePick.replaceChildren(...names.map(n => { const o = document.createElement('option'); o.value = n; o.textContent = n; return o; }));
      document.getElementById('cm-more').hidden = false;
    }
  }
  const content = key => sb.from('portal_content').select('data').eq('key', key).maybeSingle().then(r => (r.data && r.data.data) || {});
  const [signup, resources] = await Promise.all([content('signup_form'), content('resources')]);
  const listed = (resources.thisYear || []).find(i => /committee sign.?up/i.test((i.find || '') + ' ' + (i.title || '')));
  const formUrl = [signup.url, listed && listed.url].find(u => /^https:\/\//.test(u || '')) || '';
  const onForm = name => /^(Target \d|AKA Foster the Future|Founders|Angel Pageant|Prince to King)/.test(name);

  let mine = [];
  async function load() {
    const { data } = await sb.from('member_committees').select('id,committee,role').eq('member_id', myId);
    mine = data || [];
  }
  await load();

  const nameOf = box => {
    if (box.parentElement.id === 'cm-more' && !morePick.value) return '';
    const pick = box.parentElement.querySelector('[data-join-pick]');
    return pick ? pick.value : box.dataset.join;
  };
  function paint() {
    boxes.forEach(box => {
      const name = nameOf(box);
      if (!name) { box.replaceChildren(); return; }
      const row = mine.find(r => r.committee === name);
      const squad = name.startsWith('Squad: ');
      box.replaceChildren();
      if (row) {
        box.append(el('span', 'cm-joined', row.role === 'Member' ? (squad ? '✓ You’re in this squad' : '✓ You’re on this committee') : '✓ You’re ' + (row.role === 'Chair' ? 'the chair' : 'the co-chair')));
        if (formUrl && onForm(name)) {
          const again = el('a', 'cm-again', 'Open the form');
          again.href = formUrl; again.target = '_blank'; again.rel = 'noopener';
          box.append(again);
        }
        if (row.role === 'Member') {
          const leave = el('button', 'cm-leave', 'Leave');
          leave.type = 'button';
          leave.addEventListener('click', async () => {
            leave.disabled = true;
            const { error } = await sb.from('member_committees').delete().eq('id', row.id);
            say(error ? 'That could not be changed. Please try again.' : 'You left ' + (squad ? 'the ' + name.slice(7) + ' squad' : name) + '.');
            await load(); paint();
          });
          box.append(leave);
        }
      } else {
        const form = formUrl && onForm(name);
        // a real link, so phones never block the form from opening
        const join = el(form ? 'a' : 'button', 'btn btn-ivy btn-sm', 'Join');
        if (form) { join.href = formUrl; join.target = '_blank'; join.rel = 'noopener'; } else join.type = 'button';
        join.addEventListener('click', async () => {
          if (join.dataset.busy) return;
          join.dataset.busy = '1';
          const { error } = await sb.from('member_committees').insert({ member_id: myId, committee: name, role: 'Member' });
          say(error && error.code !== '23505' ? 'That could not be added. Please try again.' : form ? 'Now fill out the sign-up form that opened, and tap Submit to finish.' : 'You joined ' + (squad ? 'the ' + name.slice(7) + ' squad' : name) + '. It is now on your profile.');
          await load(); paint();
        });
        box.append(join);
      }
    });
  }
  boxes.forEach(box => { const pick = box.parentElement.querySelector('[data-join-pick]'); if (pick) pick.addEventListener('change', paint); });
  paint();
});
