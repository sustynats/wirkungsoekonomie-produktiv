import { endpoint } from './konfiguration.js';

const base = '/debattenraum/';
const sessionKey = 'debattenraum.session';
const pkceKey = 'debattenraum.pkce';
const returnKey = 'debattenraum.status';
const handlePattern = /^[a-z0-9_][a-z0-9_.]{0,24}$/;
const messages = {
  unavailable: 'Der Dienst ist gerade nicht erreichbar.',
  rate: 'Bitte warte einen Moment, bevor du es erneut versuchst.',
  session: 'Die Anmeldung ist abgelaufen. Fordere einen neuen Anmeldelink an.',
  invalid: 'Prüfe deine Eingaben und versuche es erneut.',
  login: 'Der Anmeldelink konnte nicht verschickt werden. Prüfe Adresse und Spam-Schutz.',
  handle: 'Gib den unveränderten TikTok-Handle ein, ohne führendes @.',
  duplicate: 'Für dieses Konto oder Creator-Profil gibt es bereits einen Eintrag.',
  expired: 'Der Vorgang ist abgelaufen oder nicht mehr verfügbar.',
  closed: 'Die bestätigte Teilnahme ist noch geschlossen.',
  forbidden: 'Für diese Aktion fehlt die Berechtigung.',
  denied: 'Die Freigabe wurde abgebrochen. Du kannst einen neuen Versuch starten.',
  'oauth-state': 'Der Bestätigungsvorgang ist abgelaufen oder wurde bereits verwendet.',
  tiktok: 'TikTok konnte das Konto gerade nicht bestätigen.',
  revoke: 'Die TikTok-Bestätigung konnte nicht sicher abgeschlossen werden.',
};

const select = (query, parent = document) => parent.querySelector(query);
const show = (element, visible) => { if (element) element.hidden = !visible; };
const value = (key) => { try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; } };
const store = (key, data) => data === null ? sessionStorage.removeItem(key) : sessionStorage.setItem(key, JSON.stringify(data));
const label = (handle) => '@' + handle;
const profileUrl = (handle) => 'https://www.tiktok.com/' + label(handle);
function rememberVerifier(verifier) {
  localStorage.setItem(pkceKey, JSON.stringify({ verifier, expiry: Date.now() + 15 * 60 * 1000 }));
}
function takeVerifier() {
  const saved = localStorage.getItem(pkceKey);
  localStorage.removeItem(pkceKey);
  try {
    const { verifier, expiry } = JSON.parse(saved);
    return expiry >= Date.now() ? verifier : null;
  } catch { return null; }
}
const message = (error) => messages[error?.message] || messages.unavailable;
let session = value(sessionKey);

function readLink() {
  const params = new URLSearchParams(location.search);
  const authPage = location.pathname === base + 'mitmachen/' || location.pathname === base + 'auth/tiktok/callback/';
  if (authPage && (location.search || location.hash.startsWith('#access_token='))) {
    history.replaceState(null, '', location.pathname);
  }
  return params;
}

async function api(op, body = {}, access = null) {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(access ? { Authorization: 'Bearer ' + access } : {}) },
    body: JSON.stringify({ op, ...body }),
    cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
  });
  const result = await res.json();
  if (!res.ok) throw new Error(result.error);
  return result;
}

function updateSession(next) {
  session = next;
  store(sessionKey, next);
}

async function accountApi(op, body) {
  if (!session) throw new Error('session');
  if (session.expiry < Date.now() / 1000 + 30) {
    try { updateSession(await api('refresh', { refresh: session.refresh })); }
    catch (error) { if (error.message === 'session') updateSession(null); throw error; }
  }
  try {
    return await api(op, body, session.access);
  } catch (error) {
    if (error.message === 'session') updateSession(null);
    throw error;
  }
}

function button(label, fn) {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = 'button secondary';
  element.textContent = label;
  element.addEventListener('click', fn);
  return element;
}

function bind(el, event, status, run) {
  el.addEventListener(event, async (e) => {
    e.preventDefault();
    const submitter = event === 'submit' ? e.submitter : el;
    if (submitter?.disabled) return;
    if (submitter) submitter.disabled = true;
    try { await run(e); }
    catch (error) { status.textContent = message(error); }
    finally { if (submitter) submitter.disabled = false; }
  });
}

function renderProfile(person, list) {
  if (!handlePattern.test(person.handle || '') || person.handle.endsWith('.')) return;
  const item = document.createElement('li');
  const link = document.createElement('a');
  link.href = profileUrl(person.handle);
  link.rel = 'noreferrer';
  link.textContent = person.name ? person.name + ' (' + label(person.handle) + ')' : label(person.handle);
  item.append(link);
  list.append(item);
}

async function directory(root) {
  const list = select('[data-profiles]', root);
  const status = select('[data-directory-status]', root);
  let offset = 0;
  let next;
  const more = async () => {
    const { profiles } = await api('directory', { offset });
    profiles.forEach(person => renderProfile(person, list));
    if (list.childElementCount) status.textContent = '';
    offset += profiles.length;
    next.hidden = profiles.length < 60;
  };
  next = button('Weitere bestätigte Profile anzeigen', async () => {
    next.disabled = true;
    try { await more(); } catch (error) { status.textContent = message(error); }
    finally { next.disabled = false; }
  });
  next.hidden = true;
  root.append(next);
  await more();
}

function captcha(form, sitekey) {
  const mount = document.createElement('div');
  mount.setAttribute('aria-label', 'Spam-Schutz zur Anmeldung');
  form.insertBefore(mount, select('button', form));
  const script = document.createElement('script');
  script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  script.async = true;
  let widget;
  script.addEventListener('load', () => window.turnstile.ready(() => {
    widget = window.turnstile.render(mount, { sitekey, action: 'debate_login', language: 'de', size: 'flexible' });
  }));
  document.head.append(script);
  return () => { if (widget !== undefined) window.turnstile.reset(widget); };
}

async function loginRequest(form, status, reset) {
  const formData = new FormData(form);
  if (reset && !formData.get('cf-turnstile-response')) {
    status.textContent = 'Schließe bitte den Spam-Schutz vor dem Versand ab.';
    return;
  }
  const verifier = Array.from(crypto.getRandomValues(new Uint8Array(48)), n => n.toString(16).padStart(2, '0')).join('');
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const challenge = btoa(String.fromCharCode(...hash)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  rememberVerifier(verifier);
  try {
    await api('login', { email: formData.get('email'), challenge, captcha: formData.get('cf-turnstile-response') });
    status.textContent = 'Wenn der Versand möglich war, findest du den Anmeldelink im Postfach. Öffne ihn im selben Browser.';
  } finally { reset?.(); }
}

function memberUI(root, flags) {
  const login = select('[data-login]', root);
  const loginForm = select('[data-action=login]', root);
  const account = select('[data-account]', root);
  const status = select('[data-member-status]', root);
  const join = select('[data-action=join]', root);
  const tiktok = select('[data-tiktok]', root);
  const manual = select('[data-action=manual]', root);
  const proof = select('[data-proof]', root);
  const proofSubmit = select('[data-proof-submit]', root);
  const controls = select('[data-controls]', root);
  let reset;

  async function render() {
    show(account, Boolean(session));
    show(login, !session && Boolean(flags.captcha || flags.sandbox));
    if (!session) {
      status.textContent = flags.available ? 'Melde dich für die bestätigte Teilnahme an.' : flags.sandbox ?
        'Die Teilnahme ist geschlossen. Der Anmeldelink ist für das freigegebene Testkonto vorgesehen.' :
        'Neue Teilnahmen sind geschlossen. Du kannst ein bestehendes Konto weiterhin verwalten.';
      if (flags.captcha) reset ??= captcha(loginForm, flags.captcha);
      return;
    }
    const model = await accountApi('account');
    const active = model.status === 'active';
    const suspended = model.status === 'suspended';
    const publicName = model.handle ? [model.name, label(model.handle)].filter(Boolean).join(' · ') : '';
    select('[data-verification]', root).textContent = model.verified ?
      'Creator-Konto bestätigt.' : model.manualPending ? 'Dein Profilnachweis wartet auf Prüfung.' : 'Bestätige den Zugriff auf dein Creator-Konto.';
    show(tiktok, (flags.oauth || model.sandboxOAuth === true) && !suspended);
    show(manual, flags.manual && !suspended);
    show(join, flags.available && model.verified && !active && !suspended);
    show(controls, model.sandboxOAuth !== true);
    show(select('[data-public-choice]', root), Boolean(publicName));
    if (!publicName) join.elements.namedItem('public').checked = false;
    select('[data-preview]', root).textContent = publicName ? 'Vorschau der öffentlichen Anzeige: ' + publicName : 'Für eine öffentliche Anzeige ist ein bestätigter @Handle erforderlich.';
    show(select('[data-member-action=public]', root), active && Boolean(publicName) && !model.visible);
    show(select('[data-member-action=private]', root), active && model.visible);
    show(select('[data-member-action=withdraw]', root), active);
    select('[data-member-state]', root).textContent = suspended ? 'Teilnahme vorläufig ausgesetzt. Wende dich an die Moderation.' :
      active ? (model.visible ? (model.approved ? 'Dein Profil ist öffentlich.' : 'Deine öffentliche Anzeige wartet auf Prüfung.') : 'Du nimmst privat teil.') :
      'Deine Teilnahme ist noch nicht aktiv.';
    status.textContent = model.sandboxOAuth ? 'Du bist im TikTok-Testzugang angemeldet.' : 'Du bist angemeldet.';
  }

  bind(loginForm, 'submit', status, () => loginRequest(loginForm, status, reset));
  bind(tiktok, 'click', status, async () => {
    const { destination } = await accountApi('start_oauth');
    const url = new URL(destination);
    if (url.origin !== 'https://www.tiktok.com' || url.pathname !== '/v2/auth/authorize/') throw new Error('invalid');
    location.assign(url.href);
  });
  bind(manual, 'submit', status, async () => {
    const result = await accountApi('start_manual', { handle: String(new FormData(manual).get('handle')).trim().replace(/^@/, '') });
    proof.textContent = 'Setze ' + result.code + ' für die Prüfung in die öffentliche Profilbeschreibung von ' + label(result.handle) + '. Entferne den Code, sobald der Nachweis geprüft wurde oder nach Ablauf von 24 Stunden.';
    show(proofSubmit, true);
  });
  bind(proofSubmit, 'click', status, async () => {
    await accountApi('request_manual');
    show(proofSubmit, false);
    await render();
  });
  bind(join, 'submit', status, async () => {
    const formData = new FormData(join);
    await accountApi('join', {
      hash: root.dataset.charterHash, adult: formData.has('adult'), charter: formData.has('charter'), public: formData.has('public'),
    });
    join.reset();
    await render();
  });
  for (const element of root.querySelectorAll('[data-member-action]')) {
    bind(element, 'click', status, async () => {
      const op = element.dataset.memberAction;
      const confirmations = {
        delete: 'Bündnisdaten dauerhaft löschen? Dein Zugang für andere Angebote der Wirkungsökonomie bleibt bestehen.',
        public: 'Willigst du freiwillig in die öffentliche Anzeige deines bestätigten Creator-Profils nach der Moderationsprüfung ein?',
        withdraw: 'Deine Teilnahme an der Charta widerrufen?',
      };
      if (confirmations[op] && !window.confirm(confirmations[op])) return;
      await accountApi(op, op === 'public' ? { public: true } : {});
      await render();
      status.textContent = { private: 'Dein Profil ist jetzt privat.', withdraw: 'Du hast deine Teilnahme widerrufen.', delete: 'Deine Bündnisdaten wurden gelöscht.', public: 'Deine öffentliche Anzeige wartet auf Prüfung.' }[op];
      document.querySelectorAll('[data-directory]').forEach((list) => {
        select('[data-profiles]', list).replaceChildren();
        select('[data-directory-status]', list).textContent = 'Aktualisiere die Seite für die aktuelle Teilnehmerliste.';
        list.querySelector('button')?.remove();
      });
    });
  }
  bind(select('[data-sign-out]', root), 'click', status, async () => {
    let confirmation = 'Du bist abgemeldet.';
    try { await accountApi('logout'); }
    catch { confirmation = 'Du bist in diesem Browser abgemeldet. Der Server konnte die Abmeldung nicht bestätigen.'; }
    finally {
      updateSession(null);
      localStorage.removeItem(pkceKey);
      await render();
      status.textContent = confirmation;
    }
  });
  return { render, status };
}

function adminUI(root) {
  const status = select('[data-admin-status]', root);
  const output = select('[data-admin-output]', root);
  let offset = 0;
  function action(op, label, id, proofRequired = false) {
    const form = document.createElement('form');
    const reasonLabel = document.createElement('label');
    reasonLabel.textContent = 'Begründung';
    const reason = document.createElement('input');
    reason.required = true;
    reason.minLength = 10;
    reason.maxLength = 400;
    reasonLabel.append(reason);
    form.append(reasonLabel);
    let code;
    if (proofRequired) {
      const proofLabel = document.createElement('label');
      proofLabel.textContent = 'Code, den du selbst live im öffentlichen TikTok-Profil geprüft hast';
      code = document.createElement('input');
      code.required = true;
      code.maxLength = 27;
      proofLabel.append(code);
      form.append(proofLabel);
    }
    const submit = document.createElement('button');
    submit.className = 'button secondary';
    submit.textContent = label;
    form.append(submit);
    bind(form, 'submit', status, async () => {
      await accountApi(op, { id, reason: reason.value, proof: code?.value });
      await render();
      status.textContent = 'Entscheidung gespeichert.';
      status.focus();
    });
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = label;
    details.append(summary, form);
    return details;
  }

  async function render() {
    const { members, proofs, reports } = await accountApi('admin_list', { offset });
    status.textContent = 'Moderationsbereich · Seite ' + (offset / 60 + 1);
    status.tabIndex = -1;
    output.replaceChildren();
    function group(name, rows, card) {
      const heading = document.createElement('h2');
      heading.textContent = name;
      output.append(heading);
      if (!rows.length) {
        const empty = document.createElement('p');
        empty.textContent = 'Keine Einträge auf dieser Seite.';
        output.append(empty);
      }
      for (const item of rows) {
        const article = document.createElement('article');
        card(article, item);
        output.append(article);
      }
    }
    function paragraph(article, text) {
      const p = document.createElement('p');
      p.textContent = text;
      article.append(p);
    }
    const states = { pending: 'Offen', active: 'Aktiv', withdrawn: 'Widerrufen', suspended: 'Suspendiert' };
    group('Teilnahmen', members, (article, item) => {
      paragraph(article, [states[item.status], item.handle ? label(item.handle) : 'Ohne öffentliches Handle', item.verified ? 'Bestätigt' : 'Unbestätigt', item.visible ? (item.approved ? 'Öffentlich' : 'Freigabe ausstehend') : 'Privat'].join(' · '));
      if (item.status === 'active' && item.visible && !item.approved) article.append(action('admin_approve', 'Profil freigeben', item.id));
      if (item.visible) article.append(action('admin_hide', 'Profil ausblenden', item.id));
      if (item.status === 'suspended') article.append(action('admin_restore', 'Teilnahme wiederherstellen', item.id));
      else article.append(action('admin_suspend', 'Teilnahme aussetzen', item.id));
    });
    group('Offene Profilnachweise', proofs, (article, item) => {
      renderProfile(item, article);
      paragraph(article, 'Nachweis gültig bis ' + new Date(item.expires_at).toLocaleString('de-DE'));
      article.append(action('admin_verify', 'Profilnachweis bestätigen', item.id, true), action('admin_reject_proof', 'Profilnachweis ablehnen', item.id));
    });
    group('Beschwerden und Korrekturen', reports, (article, item) => {
      paragraph(article, { correction: 'Korrektur', conduct: 'Regelverstoß', privacy: 'Datenschutz' }[item.category]);
      paragraph(article, { open: 'Offen', review: 'In Prüfung', resolved: 'Erledigt' }[item.status]);
      paragraph(article, item.details);
      if (item.link) paragraph(article, item.link);
      if (item.resolution) paragraph(article, 'Begründung: ' + item.resolution);
      article.append(action('admin_report_review', 'In Prüfung nehmen', item.id), action('admin_report_resolved', 'Abschließen', item.id));
    });
    function move(step) {
      return async () => {
        const previous = offset;
        offset += step;
        try { await render(); status.focus(); }
        catch (error) { offset = previous; status.textContent = message(error); }
      };
    }
    if (offset > 0) output.append(button('Vorherige Seite', move(-60)));
    if ([members, proofs, reports].some(items => items.length === 60)) output.append(button('Weitere Einträge', move(60)));
  }
  return { render, status };
}

async function start() {
  const query = readLink();
  const copy = select('[data-copy]');
  if (copy && navigator.clipboard) {
    show(copy, true);
    const status = select('[data-copy-status]');
    bind(copy, 'click', status, async () => {
      try {
        await navigator.clipboard.writeText(select('[data-copy-source]').innerText);
        status.textContent = 'Agenda kopiert.';
      } catch { status.textContent = 'Kopieren ist hier nicht verfügbar. Markiere den Text oder lade die PDF-Datei herunter.'; }
    });
  }
  const print = select('[data-print]');
  show(print, true);
  print?.addEventListener('click', () => window.print());
  if (!endpoint) return;

  const callback = select('[data-oauth-status]');
  if (callback) {
    try {
      const result = await accountApi('finish_oauth', { state: query.get('state'), code: query.get('code'), denied: query.has('error') });
      store(returnKey, result.sandboxVerified ? 'Die TikTok-Kontobestätigung war im Test erfolgreich.' : 'Dein Creator-Konto wurde bestätigt.');
    } catch (error) { store(returnKey, message(error)); }
    location.replace(base + 'mitmachen/');
    return;
  }

  const root = select('[data-membership]');
  let authMessage = value(returnKey);
  store(returnKey, null);
  if (root && query.has('code')) {
    const verifier = takeVerifier();
    try {
      if (!verifier) throw new Error('session');
      updateSession(await api('exchange', { code: query.get('code'), verifier }));
    } catch (error) { authMessage = message(error); }
  } else if (root && query.has('error')) authMessage = messages.session;

  const admin = select('[data-admin]');
  const report = select('[data-report-form]');
  const directories = document.querySelectorAll('[data-directory]');
  if (!root && !admin && !report && !directories.length) return;
  const flags = await api('status');
  if (!flags.membership) return;
  for (const list of directories) {
    directory(list).catch(() => {
      select('[data-directory-status]', list).textContent = 'Die Teilnehmerliste ist gerade nicht erreichbar.';
    });
  }
  if (root) {
    const membership = memberUI(root, flags);
    await membership.render().catch((error) => { membership.status.textContent = message(error); });
    if (authMessage) membership.status.textContent = authMessage;
  }
  if (admin && session) {
    const controls = adminUI(admin);
    await controls.render().catch((error) => { controls.status.textContent = message(error); });
  }
  if (report && session) {
    show(report, true);
    const form = select('form', report);
    const status = select('[data-report-status]', report);
    bind(form, 'submit', status, async () => {
      const { reference } = await accountApi('report', Object.fromEntries(new FormData(form)));
      form.reset();
      status.textContent = 'Dein Hinweis wurde übermittelt. Vorgangsnummer: ' + reference;
    });
  }
}

start().catch((error) => {
  const status = select('[data-member-status]') || select('[data-admin-status]') || select('[data-oauth-status]');
  if (status) status.textContent = message(error);
});
