// Share your talents (portal-talent.html): the chapter's Talent & Expertise Inventory as a short tap-to-answer chat.
// It only asks follow-ups for the fields and talents a soror picks. Answers are saved to Supabase table talent_profiles
// (supabase/talent.sql): she sees only her own; officers with the "Talent finder" tool see everyone's.
document.addEventListener('rco-auth-ready', async e => {
  const me = e.detail;
  const sb = window.rcoAuth.client;
  const D = window.RCO_TALENT;
  const log = document.getElementById('tl-log');
  const composer = document.getElementById('tl-composer');

  /* ---------- small helpers ---------- */
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const mk = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const down = () => requestAnimationFrame(() => { log.scrollTop = log.scrollHeight; });
  const clear = () => { composer.innerHTML = ''; };
  const first = (me.name || '').split(/\s+/)[0] || 'Soror';
  const CHEERS = ['Love that!', 'Ooh, nice.', 'That’s a great mix.', 'The chapter is lucky to have you.', 'Noted! 🙌', 'Yes! Good to know.', 'Okay, talent alert! 🚨', 'Skee-wee! 💕'];
  const cheer = () => CHEERS[Math.floor(Math.random() * CHEERS.length)];

  const STEPS = ['About you', 'Your profession', 'Certifications & tech', 'Beyond your job', 'Giving back', 'Your talent card'];
  function step(i) {
    document.getElementById('tl-bar').style.width = Math.round((i / STEPS.length) * 100) + '%';
    document.getElementById('tl-step').textContent = i >= STEPS.length ? 'All done 🎉' : `Step ${i + 1} of ${STEPS.length} · ${STEPS[i]}`;
  }

  async function say(text, wait) {
    const t = mk('div', 'tl-msg bot tl-typing'); const b = mk('div', 'tl-bubble');
    b.append(mk('i'), mk('i'), mk('i')); t.append(b); log.append(t); down();
    await sleep(wait != null ? wait : Math.min(320 + text.length * 11, 1000));
    t.remove();
    const m = mk('div', 'tl-msg bot'); m.append(mk('div', 'tl-bubble', text)); log.append(m); down();
  }
  function reply(text) { const m = mk('div', 'tl-msg me'); m.append(mk('div', 'tl-bubble', text)); log.append(m); down(); }
  function showCard(node) { const m = mk('div', 'tl-msg bot'); m.append(node); log.append(m); down(); }

  function askText({ placeholder = 'Type here…', type = 'text', optional = false, multiline = false, validate, max = 2000 } = {}) {
    return new Promise(resolve => {
      clear();
      const row = mk('div', 'tl-row');
      const input = mk(multiline ? 'textarea' : 'input', 'tl-input');
      if (!multiline) input.type = type; else input.rows = 3;
      input.placeholder = placeholder; input.maxLength = max;
      input.setAttribute('aria-label', placeholder);
      const send = mk('button', 'tl-btn', 'Send'); send.type = 'button';
      const err = mk('div', 'tl-err');
      row.append(input);
      if (optional) {
        const skip = mk('button', 'tl-btn link', 'Skip'); skip.type = 'button';
        skip.onclick = () => { clear(); reply('Skip'); resolve(''); };
        row.append(skip);
      }
      row.append(send); composer.append(row, err); input.focus();
      const go = () => {
        const v = input.value.trim();
        if (!v) { if (!optional) err.textContent = 'Just need a quick answer here.'; return; }
        const bad = validate && validate(v);
        if (bad) { err.textContent = bad; return; }
        clear(); reply(v); resolve(v);
      };
      send.onclick = go;
      input.addEventListener('keydown', ev => { if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); go(); } });
    });
  }

  // tap-to-answer buttons; multi lets her pick several, then Done
  function askChips(options, { multi = false, min = 0, other = true, none = null, hint } = {}) {
    return new Promise(resolve => {
      clear();
      if (hint) composer.append(mk('p', 'tl-hint', hint));
      const wrap = mk('div', 'tl-chips');
      const picked = new Set();
      const all = other ? [...options, 'Other'] : [...options];
      const done = mk('button', 'tl-btn', 'Done'); done.type = 'button';
      const refresh = () => { done.disabled = picked.size < Math.max(min, 1); done.textContent = picked.size ? `Done (${picked.size})` : 'Done'; };
      all.forEach(opt => {
        const c = mk('button', 'tl-chip', opt); c.type = 'button';
        if (multi) c.setAttribute('aria-pressed', 'false');
        c.onclick = () => {
          if (!multi) { clear(); reply(opt); resolve(opt); return; }
          picked.has(opt) ? picked.delete(opt) : picked.add(opt);
          c.classList.toggle('on'); c.setAttribute('aria-pressed', String(picked.has(opt))); refresh();
        };
        wrap.append(c);
      });
      composer.append(wrap);
      if (multi) {
        const row = mk('div', 'tl-row end');
        if (none) {
          const n = mk('button', 'tl-btn link', none); n.type = 'button';
          n.onclick = () => { clear(); reply(none); resolve([]); };
          row.append(n);
        }
        done.onclick = () => { const list = all.filter(o => picked.has(o)); clear(); reply(list.join(', ')); resolve(list); };
        row.append(done); composer.append(row); refresh();
      }
    });
  }

  async function pick(options, opts = {}) {
    const list = await askChips(options, { multi: true, ...opts });
    if (!list.includes('Other')) return list;
    await say('What’s the “other”? 👀', 450);
    const o = await askText({ placeholder: 'Tell us', max: 120 });
    return list.filter(x => x !== 'Other').concat('Other: ' + o);
  }

  /* ---------- already shared? ---------- */
  let myId = null, existing = null;
  try {
    const { data: id } = await sb.rpc('my_member_id');
    myId = id;
    if (myId) {
      const { data, error } = await sb.from('talent_profiles').select('*').eq('member_id', myId).maybeSingle();
      if (error) throw error;
      existing = data;
    }
  } catch (err) {
    step(0);
    await say('The Talent Chat isn’t switched on yet. Please check back soon! 💕', 300);
    return;
  }
  if (!myId) { await say('We couldn’t find you on the roster. Please contact a site admin.', 300); return; }

  if (existing) {
    step(STEPS.length);
    await say(`Welcome back, ${first}! 💕 Here’s the talent card you shared.`);
    showCard(D.card(existing));
    await say('Want to update it? It only takes a few minutes, and your new answers replace the old ones.');
    const go = await askChips(['Update my answers', 'All good for now'], { other: false });
    if (go !== 'Update my answers') { await say('Perfect. Thank you for sharing your gifts! 🌸'); return; }
  }
  run();

  /* ---------- the chat ---------- */
  async function run() {
    const A = { professional: {}, talents: {}, tech: [] };
    const R = {};

    step(0);
    if (!existing) {
      await say(`Hey ${first}! 👋🏾 Welcome to the Rho Chi Omega Talent Chat.`);
      await say('We’re mapping all the gifts in our chapter so we can tap the right soror for the right moment. Just tap your answers. About 5 minutes!');
    } else {
      await say('Let’s do it! 💕');
    }
    await say(`Should we list you as “${me.name}”?`);
    if (await askChips(['Yes, that’s me', 'Change it'], { other: false }) === 'Change it') {
      await say('What name should we use?');
      R.full_name = await askText({ placeholder: 'Full name', max: 120 });
    } else R.full_name = me.name;

    await say('What’s the best email to reach you?');
    const useMine = 'Use ' + me.email;
    if (await askChips([useMine, 'A different email'], { other: false }) === useMine) R.email = me.email;
    else R.email = await askText({ type: 'email', placeholder: 'you@example.com', max: 200, validate: v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? '' : 'Hmm, that email doesn’t look quite right.' });

    await say('And a phone number? (Optional.)');
    R.phone = await askText({ type: 'tel', placeholder: '(000) 000-0000', optional: true, max: 40, validate: v => v.replace(/\D/g, '').length >= 10 ? '' : 'Please enter a valid phone number.' }) || null;

    await say('What’s your current work situation?');
    R.employment = await askChips(D.EMPLOYMENT, { other: false });

    step(1);
    await say(`${cheer()} Now let’s talk about your professional world.`);
    await say('Which fields do you work in (or have deep experience in)? Pick as many as fit.');
    const fields = await askChips(Object.keys(D.PRO), { multi: true, other: false, none: 'None of these', hint: 'Tap all that apply, then Done' });
    for (const f of fields) {
      await say(`${D.PRO[f].e} ${f}! What are your specialties there?`);
      A.professional[f] = await pick(D.PRO[f].o, { hint: 'Pick any that apply' });
      if (f === 'Law & Legal Services' && A.professional[f].includes('Attorney')) {
        await say('An attorney! ⚖️ Which areas of law do you practice?');
        A.attorneyAreas = await pick(D.ATTORNEY);
      }
    }
    if (!fields.length) await say('No worries at all. Your gifts count wherever they come from. 💕');

    step(2);
    await say('Quick one: do you hold any professional licenses or certifications?');
    A.hasCertifications = await askChips(['Yes', 'No'], { other: false });
    if (A.hasCertifications === 'Yes') {
      await say('Impressive! Which ones?');
      A.certifications = await askText({ placeholder: 'e.g. RN, CPA, PMP…', multiline: true, max: 1000 });
    }
    await say('Which of these tools are you comfortable using? 💻');
    A.tech = await pick(D.TECH, { none: 'None of these' });

    step(3);
    await say('Okay, the fun part! 🎉 Outside of work, what are you great at?');
    const talents = await askChips(Object.keys(D.TALENT), { multi: true, min: 1, hint: 'Pick at least one. Everyone’s got something!' });
    for (const t of talents) {
      if (t === 'Other') {
        await say('Ooh, a hidden talent! Tell us about it.');
        A.talents['Other'] = [await askText({ placeholder: 'Your talent', max: 120 })];
        continue;
      }
      await say(`${D.TALENT[t].e} ${t}! What’s your specialty?`);
      A.talents[t] = await pick(D.TALENT[t].o);
    }

    step(4);
    await say(`${cheer()} Last big question:`);
    await say('How would you be comfortable sharing your gifts with the chapter?');
    R.share_ways = await pick(D.SHARE, { min: 1, hint: 'Pick at least one' });
    await say('Any particular projects, programs, or activities where you’d especially love to use your talents?');
    R.opportunities = await askText({ placeholder: 'Dream it up…', multiline: true, optional: true }) || null;
    await say('And finally, what haven’t we asked that we should know about you?');
    R.anything_else = await askText({ placeholder: 'Anything goes', multiline: true, optional: true }) || null;

    step(5);
    const row = { member_id: myId, ...R, answers: A, tags: D.tagsOf(A) };
    await say(`That’s everything, ${first}! Here’s your talent card ✨`);
    showCard(D.card(row));
    confirmSave(row);
  }

  function confirmSave(row) {
    clear();
    const r = mk('div', 'tl-row end');
    const redo = mk('button', 'tl-btn link', 'Start over'); redo.type = 'button';
    redo.onclick = () => { log.innerHTML = ''; existing = existing || true; run(); };
    const send = mk('button', 'tl-btn pink', 'Looks good! Save it 🚀'); send.type = 'button';
    const err = mk('div', 'tl-err');
    send.onclick = async () => {
      send.disabled = true; send.textContent = 'Saving…'; err.textContent = '';
      // Not an upsert: that also rewrites member_id, which the database does not allow (see supabase/talent.sql).
      // So update her card, and add it if she doesn't have one yet.
      const { member_id, ...changes } = row;
      let { data, error } = await sb.from('talent_profiles').update(changes).eq('member_id', member_id).select('member_id');
      if (!error && !(data && data.length)) ({ error } = await sb.from('talent_profiles').insert(row));
      if (error) { send.disabled = false; send.textContent = 'Try again'; err.textContent = 'Couldn’t save just now. Please try again. If it keeps happening, send a screenshot of this to a site admin: ' + (error.code || '') + ' ' + (error.message || 'no connection'); return; }
      clear(); step(STEPS.length); confetti();
      await say(`You’re officially in the RCO talent book, ${first}! 💕💚 Thank you for sharing your gifts with Rho Chi Omega.`);
      await say('You can come back to this page any time to update your answers.');
      await askChips(['Update my answers'], { other: false });
      existing = row; run();
    };
    r.append(redo, send); composer.append(r, err);
  }

  function confetti() {
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const c = mk('canvas', 'tl-confetti'); document.body.append(c);
    const x = c.getContext('2d'); c.width = innerWidth; c.height = innerHeight;
    const colors = ['#ee6a9b', '#c2185b', '#ffc5da', '#1d7c48', '#7cc24f', '#ffffff'];
    const ps = Array.from({ length: 150 }, () => ({ x: Math.random() * c.width, y: -20 - Math.random() * c.height * .5, r: 4 + Math.random() * 5, vy: 2 + Math.random() * 3, vx: -1.5 + Math.random() * 3, a: Math.random() * 6, col: colors[Math.floor(Math.random() * colors.length)] }));
    let f = 0;
    (function tick() {
      x.clearRect(0, 0, c.width, c.height);
      ps.forEach(p => { p.y += p.vy; p.x += p.vx; p.a += .1; x.fillStyle = p.col; x.save(); x.translate(p.x, p.y); x.rotate(p.a); x.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); x.restore(); });
      if (++f < 210) requestAnimationFrame(tick); else c.remove();
    })();
  }
});
