// Committees page: one-tap "Sign Me Up" for each committee open for sign-up (same list as the chapter\u2019s sign-up form), plus a names list for chairs.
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
  const openNames = new Set(boxes.map(b => b.dataset.join).filter(Boolean));
  const morePick = document.getElementById('cm-more-pick');
  if (morePick && newest) {
    const names = Array.from(new Set((newest.rows || []).map(r => r[0]))).filter(n => !openNames.has(n)).sort((a, b) => a.localeCompare(b));
    if (names.length) {
      morePick.replaceChildren(...names.map(n => { const o = document.createElement('option'); o.value = n; o.textContent = n; return o; }));
      document.getElementById('cm-more').hidden = false;
    }
  }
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
    const count = document.getElementById('cm-count');
    if (count) {
      const n = mine.length;
      count.hidden = false;
      count.classList.toggle('is-done', n >= 2);
      count.textContent = n >= 2 ? '✓ You are on ' + n + ' committees.' : 'You are on ' + n + ' of the 2 committees every active member serves on.';
    }
    boxes.forEach(box => {
      const name = nameOf(box);
      if (!name) { box.replaceChildren(); return; }
      const row = mine.find(r => r.committee === name);
      box.replaceChildren();
      if (row) {
        box.append(el('span', 'cm-joined', row.role === 'Member' ? '✓ Signed up' : '✓ You’re ' + (row.role === 'Chair' ? 'the chair' : 'the co-chair')));
        if (row.role === 'Member') {
          const leave = el('button', 'cm-leave', 'Remove');
          leave.type = 'button';
          leave.addEventListener('click', async () => {
            leave.disabled = true;
            const { error } = await sb.from('member_committees').delete().eq('id', row.id);
            say(error ? 'That could not be changed. Please try again.' : 'You were removed from ' + name + '.');
            await load(); paint();
          });
          box.append(leave);
        }
      } else {
        const join = el('button', 'btn btn-ivy btn-sm', 'Sign Me Up');
        join.type = 'button';
        join.addEventListener('click', async () => {
          join.disabled = true;
          const { error } = await sb.from('member_committees').insert({ member_id: myId, committee: name, role: 'Member' });
          say(error && error.code !== '23505' ? 'That could not be added. Please try again.' : 'You are signed up for ' + name + '. It is now on your profile.');
          await load(); paint();
        });
        box.append(join);
      }
    });
  }
  boxes.forEach(box => { const pick = box.parentElement.querySelector('[data-join-pick]'); if (pick) pick.addEventListener('change', paint); });
  paint();
});
