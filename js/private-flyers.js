// A flyer that must stay private (for example one that shows dues amounts) is NOT stored in the public website files.
// It lives in the private Supabase "portal-files" bucket. A slide marked data-private-flyer="folder/file.jpg" shows its
// plain fallback picture until a signed-in soror's browser fetches the flyer, then it becomes a normal flyer slide.
document.addEventListener('rco-auth-ready', async () => {
  const holders = document.querySelectorAll('[data-private-flyer]');
  if (!holders.length || !window.rcoAuth) return;
  const sb = window.rcoAuth.client;
  const cache = {};
  for (const box of holders) {
    const path = box.dataset.privateFlyer;
    if (!(path in cache)) {
      const { data, error } = await sb.storage.from('portal-files').createSignedUrl(path, 3600);
      cache[path] = !error && data && data.signedUrl ? data.signedUrl : null;
    }
    const url = cache[path];
    if (!url) continue;                                   // not uploaded yet: keep the fallback
    const modal = document.getElementById(box.dataset.modal);
    const img = document.createElement('img');
    img.src = url; img.alt = box.dataset.alt || 'Flyer';
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'ann-flyer-btn';
    btn.setAttribute('data-modal-open', box.dataset.modal);
    btn.setAttribute('aria-label', box.dataset.label || 'View the flyer');
    btn.append(img);
    box.className = 'ann-visual v-flyer';
    box.replaceChildren(btn);
    const slide = box.closest('.ann-slide');
    if (slide) slide.querySelectorAll('[data-private-flyer-btn]').forEach(b => { b.hidden = false; });
    if (modal) modal.querySelectorAll('img[data-private-modal-img]').forEach(m => { m.src = url; m.alt = box.dataset.alt || 'Flyer'; m.hidden = false; });
    if (window.rcoBindModals) window.rcoBindModals(slide || document);
  }
});
