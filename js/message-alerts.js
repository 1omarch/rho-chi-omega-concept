// Messages tab: a soror can have her phone notify her when a new message arrives (supabase/message-alerts.sql).
// The notification only says there is a new message, never who wrote or what it says.
document.addEventListener('rco-auth-ready', async () => {
  const app = document.getElementById('msg-app');
  if (!app || !window.rcoPush) return;
  const sb = window.rcoAuth.client;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

  const first = await sb.rpc('my_message_alerts');
  if (first.error) return;                              // not switched on in the database yet
  let wanted = !!first.data;
  const { data: myId } = await sb.rpc('my_member_id');

  const bar = el('div', 'ma-bar');
  app.before(bar);
  // show it only while the Messages tab is open
  const follow = () => { bar.hidden = app.hidden; };
  new MutationObserver(follow).observe(app, { attributes: true, attributeFilter: ['hidden'] });
  follow();

  async function draw(note) {
    const st = await window.rcoPush.state();
    const text = el('p');
    text.setAttribute('role', 'status');
    let action = null;
    const button = (label, cls, onTap) => { const b = el('button', cls, label); b.type = 'button'; b.addEventListener('click', () => { b.disabled = true; onTap(); }); return b; };

    if (!st.supported || (st.ios && !st.standalone)) {
      text.textContent = st.ios ? 'To get message notifications on an iPhone, first add this site to your Home Screen.' : 'This browser cannot show message notifications.';
      action = el('a', 'btn btn-ghost btn-sm', 'See how'); action.href = 'help.html';
    } else if (st.permission === 'denied') {
      text.textContent = 'Notifications are blocked for this site. Allow them in your phone or browser settings.';
    } else if (wanted && st.subscribed) {
      text.textContent = note || '✓ Message notifications are on.';
      action = button('Turn off', 'btn btn-ghost btn-sm', async () => {
        const { error } = await sb.rpc('set_message_alerts', { wanted: false });
        if (!error) wanted = false;
        draw(error ? 'That did not save. Please try again.' : '');
      });
    } else {
      text.textContent = note || 'Want a notification on this device when you get a message?';
      action = button('Turn on', 'btn btn-ivy btn-sm', async () => {
        // permission has to be asked straight from the tap (iPhone requires this)
        const r = st.subscribed ? { ok: true } : await window.rcoPush.enable(sb, myId);
        if (!r.ok) { draw(r.reason === 'denied' ? '' : 'Notifications could not be turned on. Please try again.'); return; }
        const { error } = await sb.rpc('set_message_alerts', { wanted: true });
        if (!error) wanted = true;
        draw(error ? 'That did not save. Please try again.' : '');
      });
    }
    bar.replaceChildren(text, ...(action ? [action] : []));
  }
  draw();
});
