// Talent finder (portal-talent-admin.html): officers with the "Talent finder" tool (area 'talent') and admins
// search everything sorors shared in the Talent Chat, filter, reach out, remove an entry, or download a spreadsheet.
// The database decides who may read (supabase/talent.sql); this page just hides itself for everyone else.
document.addEventListener('rco-auth-ready', async e => {
  const me = e.detail;
  const $ = s => document.querySelector(s);
  if (!me.can('talent')) { $('#tf-denied').hidden = false; return; }
  const sb = window.rcoAuth.client;
  const D = window.RCO_TALENT;
  const mk = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

  let rows = [];
  try {
    const { data, error } = await sb.from('talent_profiles').select('*').order('full_name');
    if (error) throw error;
    rows = data || [];
  } catch (err) { $('#tf-setup').hidden = false; return; }
  $('#tf-app').hidden = false;

  // what each row is searched by
  const hay = r => [r.full_name, r.email, r.employment, (r.answers || {}).certifications, r.opportunities, r.anything_else,
    ...(r.tags || []), ...(r.share_ways || [])].filter(Boolean).join(' | ').toLowerCase();
  rows.forEach(r => { r._hay = hay(r); });

  /* ---------- filters ---------- */
  const area = $('#tf-area'), share = $('#tf-share'), q = $('#tf-q');
  const og = (label, list) => { const g = document.createElement('optgroup'); g.label = label; list.forEach(v => g.append(new Option(v, v))); area.append(g); };
  og('Professional fields', Object.keys(D.PRO));
  og('Talents beyond work', Object.keys(D.TALENT));
  D.SHARE.forEach(v => share.append(new Option(v, v)));

  ['Event Decorating', 'Grant Writing', 'Photography', 'Public Speaking', 'Mentoring', 'Graphic Design', 'Fundraising', 'Event Planning', 'Spanish', 'Baking'].forEach(w => {
    const c = mk('button', 'tl-chip', w); c.type = 'button';
    c.onclick = () => { q.value = w; draw(); };
    $('#tf-quick').append(c);
  });

  /* ---------- quick numbers ---------- */
  const stat = (n, label) => { const s = mk('div', 'tf-stat'); s.append(mk('b', null, String(n)), mk('span', null, label)); $('#tf-stats').append(s); };
  const willing = w => rows.filter(r => (r.share_ways || []).includes(w)).length;
  stat(rows.length, rows.length === 1 ? 'soror shared' : 'sorors shared');
  stat(willing('Mentoring members'), 'will mentor');
  stat(willing('Leading a workshop or training'), 'will lead a workshop');
  stat(willing('Serving on a committee or task force'), 'will serve on a committee');

  function matches() {
    const words = q.value.toLowerCase().split(/\s+/).filter(Boolean);
    const a = area.value, s = share.value;
    return rows.filter(r => {
      const ans = r.answers || {};
      if (a && !((ans.professional || {})[a] || (ans.talents || {})[a])) return false;
      if (s && !(r.share_ways || []).includes(s)) return false;
      return words.every(w => r._hay.includes(w));
    });
  }

  function draw() {
    const list = matches();
    const grid = $('#tf-grid'); grid.innerHTML = '';
    const filtered = q.value.trim() || area.value || share.value;
    $('#tf-count').textContent = filtered ? `${list.length} of ${rows.length} sorors match` : `${rows.length} sorors have shared their talents`;
    $('#tf-empty').hidden = list.length > 0;
    if (!rows.length) $('#tf-empty').textContent = 'No one has shared yet. Share the “Share your talents” link with the chapter to get started.';
    list.forEach(r => {
      const c = D.card(r, { mark: q.value });
      const act = mk('div', 'tf-actions');
      const mail = mk('a', 'tl-btn', 'Email'); mail.href = 'mailto:' + encodeURIComponent(r.email); act.append(mail);
      if (r.phone) { const tel = mk('a', 'tl-btn', 'Call'); tel.href = 'tel:' + r.phone.replace(/[^\d+]/g, ''); act.append(tel); }
      const del = mk('button', 'tl-btn link', 'Remove'); del.type = 'button';
      del.onclick = async () => {
        if (!confirm(`Remove ${r.full_name}'s talent answers? This can't be undone (she can fill the chat in again).`)) return;
        const { error } = await sb.from('talent_profiles').delete().eq('member_id', r.member_id);
        if (error) { alert('Could not remove it. Please try again.'); return; }
        rows = rows.filter(x => x !== r); draw();
      };
      act.append(del); c.append(act); grid.append(c);
    });
  }
  [q, area, share].forEach(n => n.addEventListener('input', draw));
  draw();

  /* ---------- spreadsheet (the rows on screen right now) ---------- */
  $('#tf-csv').onclick = () => {
    const cell = v => {
      let t = Array.isArray(v) ? v.join('; ') : (v == null ? '' : String(v));
      if (/^[=+\-@\t\r]/.test(t)) t = "'" + t;   // stops a spreadsheet treating a typed answer as a formula
      return '"' + t.replace(/"/g, '""') + '"';
    };
    const head = ['Name', 'Email', 'Phone', 'Employment', 'Professional fields', 'Specialties', 'Areas of law', 'Certifications',
      'Tech & software', 'Talents', 'Talent details', 'Willing to help by', 'Would love to help with', 'Anything else', 'Last updated'];
    const lines = [head.map(cell).join(',')];
    matches().forEach(r => {
      const a = r.answers || {}, pro = a.professional || {}, tal = a.talents || {};
      lines.push([r.full_name, r.email, r.phone, r.employment,
        Object.keys(pro), Object.values(pro).flat(), a.attorneyAreas || [], a.certifications || '',
        a.tech || [], Object.keys(tal), Object.values(tal).flat(), r.share_ways || [], r.opportunities, r.anything_else,
        r.updated_at ? new Date(r.updated_at).toLocaleDateString() : ''].map(cell).join(','));
    });
    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const link = mk('a'); link.href = URL.createObjectURL(blob);
    link.download = 'RCO-talent-inventory-' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 2000);
  };
});
