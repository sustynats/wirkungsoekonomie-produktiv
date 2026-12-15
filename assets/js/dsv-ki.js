export async function copyPrompt(control, status, clipboard) {
  try {
    await clipboard.writeText(control.value);
    status.textContent = 'Kopiert.';
  } catch {
    control.focus();
    control.select();
    status.textContent = 'Automatisches Kopieren ist nicht verfügbar. Der Text ist markiert und kann über das Menü oder die Tastatur kopiert werden.';
  }
}

function enhance(page) {
  const links = [...page.querySelectorAll('[data-system-link]')];
  const panels = [...page.querySelectorAll('[data-system-panel]')];

  function showSelection() {
    const target = page.ownerDocument.getElementById(location.hash.slice(1));
    const selected = target?.closest('[data-system-panel]');
    for (const panel of panels) panel.hidden = panel !== selected;
    for (const link of links) {
      if (link.hash === `#${selected?.id}`) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
    let revealed = false;
    for (let detail = target?.closest('details'); detail; detail = detail.parentElement?.closest('details')) {
      if (!detail.open) {
        detail.open = true;
        revealed = true;
      }
    }
    if (target?.matches('[data-system-panel]')) selected.focus({preventScroll: true});
    else if (target?.matches('details')) target.querySelector('summary').focus({preventScroll: true});
    else if (revealed) target.querySelector('a')?.focus({preventScroll: true});
    if (target && (selected || revealed || target.matches('details'))) target.scrollIntoView();
  }

  window.addEventListener('hashchange', showSelection);
  for (const link of page.querySelectorAll('a[href^="#"]')) {
    link.addEventListener('click', () => {
      if (link.hash === location.hash) showSelection();
    });
  }
  showSelection();

  for (const button of page.querySelectorAll('[data-copy-for]')) {
    const control = page.ownerDocument.getElementById(button.dataset.copyFor);
    const status = button.closest('[data-dsv-prompt]').querySelector('[role="status"]');
    button.hidden = false;
    button.addEventListener('click', () => copyPrompt(control, status, navigator.clipboard));
  }
}

if (typeof document !== 'undefined') {
  const page = document.querySelector('.dsv-page');
  if (page) enhance(page);
}
