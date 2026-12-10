// My Profile: turn each information card into a drop-down, so the page stays short and calm.
// The cards are drawn by other scripts (and redrawn after changes), so this watches for new cards and folds them.
// Closed by default. If a soror opens one, it stays open while she works on this page.
(function () {
  const main = document.getElementById('pf-main');
  if (!main) return;
  const HINTS = {
    'Details': 'Email, phone, birthday and more',
    'Dues & payments': 'Your balance',
    'Notifications': 'Phone reminders',
    'My attendance': 'Meetings and events you went to',
    'My involvement': 'Positions, committees, events and purchases'
  };
  const openNow = new Set();

  function fold(card) {
    const h3 = Array.from(card.children).find(k => k.tagName === 'H3');
    if (!h3) return;
    const title = h3.textContent.trim();
    const box = document.createElement('details');
    box.className = card.className + ' pf-fold';
    box.dataset.fold = title;
    const sum = document.createElement('summary');
    sum.append(h3);
    if (HINTS[title]) {
      const hint = document.createElement('span');
      hint.className = 'pf-fold-hint'; hint.textContent = HINTS[title];
      sum.append(hint);
    }
    const body = document.createElement('div');
    body.className = 'pf-fold-body';
    while (card.firstChild) body.append(card.firstChild);
    box.append(sum, body);
    box.open = openNow.has(title);
    box.addEventListener('toggle', () => { if (box.open) openNow.add(title); else openNow.delete(title); });
    card.replaceWith(box);
  }

  function sweep() {
    main.querySelectorAll('div.pf-card:not(.pf-top):not(.pf-fold)').forEach(fold);
  }
  new MutationObserver(sweep).observe(main, { childList: true, subtree: true });
  sweep();
})();
