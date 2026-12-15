import * as config from './konfiguration.js';

const base = '/debattenraum/';
const participationPath = base + 'mitmachen/';
const callbackPath = base + 'auth/tiktok/callback/';
const sandboxFragment = '#tiktok-test';
const pkceKey = 'debattenraum.pkce';
const messages = {
  unavailable: 'Das hat gerade nicht geklappt. Versuch es später noch einmal.',
  rate: 'Warte kurz und versuch es noch einmal.',
  session: 'Die Anmeldung ist abgelaufen. Starte die TikTok-Bestätigung erneut.',
  invalid: 'Schau nach, ob deine Angaben stimmen, und versuch es noch einmal.',
  handle: 'Gib deinen TikTok-Namen genau wie bei TikTok ein. Lass das @ am Anfang weg.',
  duplicate: 'Dieses Konto oder Profil ist schon eingetragen.',
  expired: 'Der Vorgang lässt sich nicht mehr öffnen. Starte ihn erneut.',
  closed: 'Du kannst derzeit noch nicht mitmachen.',
  forbidden: 'Dein Konto hat dafür keine Berechtigung.',
  denied: 'Die Freigabe wurde abgebrochen. Du kannst die Anmeldung erneut starten.',
  tiktok: 'TikTok konnte dein Konto gerade nicht bestätigen. Versuch es noch einmal.',
};

const select = (query, parent = document) => parent.querySelector(query);
const show = (element, visible) => { if (element) element.hidden = !visible; };
const value = (key) => { try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; } };
const store = (key, data) => data === null ? sessionStorage.removeItem(key) : sessionStorage.setItem(key, JSON.stringify(data));
const isSandboxLink = () => new URLSearchParams(location.search).get('test') === 'tiktok' || location.hash === sandboxFragment;
const sandbox = location.pathname === callbackPath
  ? value(pkceKey)?.sandbox === true
  : location.pathname === participationPath && isSandboxLink();
const endpoint = sandbox ? config.sandboxEndpoint : config.endpoint;
const scope = sandbox ? 'debattenraum.sandbox.' : 'debattenraum.';
const sessionKey = scope + 'session';
const returnKey = scope + 'status';

if (location.pathname === participationPath) {
  window.addEventListener('hashchange', () => {
    if (isSandboxLink() !== sandbox) location.reload();
  });
}

const label = (handle) => '@' + handle;
function rememberVerifier(verifier) {
  store(pkceKey, { verifier, sandbox, expiry: Date.now() + 15 * 60 * 1000 });
}
function takeVerifier() {
  const saved = value(pkceKey);
  store(pkceKey, null);
  return saved?.expiry >= Date.now() ? saved.verifier : null;
}
const message = (error) => messages[error?.message] || messages.unavailable;
let session = value(sessionKey);

function readLink() {
  const params = new URLSearchParams(location.search);
  const fragment = new URLSearchParams(location.hash.slice(1));
  if (fragment.has('error')) params.set('error', fragment.get('error'));
  if (location.search || location.hash) history.replaceState(null, '', location.pathname);
  return params;
}

async function api(op, body = {}, access = null) {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(access ? { Authorization: 'Bearer ' + access } : {}) },
    body: JSON.stringify({ op, ...body }),
    cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(20000),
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
    if (submitter) {
      submitter.disabled = true;
      submitter.setAttribute('aria-busy', 'true');
    }
    try { await run(e); }
    catch (error) { status.textContent = message(error); }
    finally {
      if (submitter) {
        submitter.removeAttribute('aria-busy');
        submitter.disabled = false;
      }
    }
  });
}

async function startTikTok() {
  const verifier = Array.from(crypto.getRandomValues(new Uint8Array(48)), n => n.toString(16).padStart(2, '0')).join('');
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const challenge = btoa(String.fromCharCode(...hash)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  const { destination } = await api('start_oauth', { challenge });
  const url = new URL(destination);
  const tiktok = url.origin === 'https://www.tiktok.com' && url.pathname === '/v2/auth/authorize/';
  const priorStart = url.origin === new URL(endpoint, location.href).origin && url.pathname === '/auth/v1/authorize';
  if (!tiktok && !priorStart) throw new Error('invalid');
  rememberVerifier(verifier);
  location.assign(url.href);
}

function memberUI(root, flags) {
  const login = select('[data-login]', root);
  const account = select('[data-account]', root);
  const status = select('[data-member-status]', root);
  const join = select('[data-action=join]', root);
  const tiktok = select('[data-tiktok]', root);
  const controls = select('[data-controls]', root);

  async function render() {
    show(account, Boolean(session));
    show(login, !session && flags.oauth);
    tiktok.disabled = !flags.oauth;
    if (!session) {
      status.textContent = flags.available ? 'Bestätige dein Creator-Konto bei TikTok.' : flags.sandbox ?
        'Hier kannst du die Anmeldung mit TikTok testen. Der Beitritt ist noch geschlossen.' :
        'Du kannst derzeit noch nicht mitmachen.';
      return;
    }
    const model = await accountApi('account');
    const active = model.status === 'active';
    const suspended = model.status === 'suspended';
    select('[data-verification]', root).textContent = model.verified ?
      'Creator-Konto bestätigt.' : 'Bestätige dein Creator-Konto noch einmal bei TikTok.';
    show(join, flags.available && model.verified && !active && !suspended);
    show(controls, model.sandboxOAuth !== true);
    show(select('[data-member-action=withdraw]', root), active);
    select('[data-member-state]', root).textContent = suspended ? 'Die Moderation hat deine Teilnahme vorläufig ausgesetzt. Bei Fragen kannst du ihr schreiben.' :
      active ? 'Du machst mit. Deine Teilnahme bleibt privat.' :
      'Du bist noch kein Mitglied des Bündnisses.';
    status.textContent = model.sandboxOAuth ? 'Du bist für den TikTok-Test angemeldet.' : 'Du bist angemeldet.';
  }

  bind(tiktok, 'click', status, startTikTok);
  bind(join, 'submit', status, async () => {
    const formData = new FormData(join);
    await accountApi('join', {
      hash: root.dataset.charterHash, adult: formData.has('adult'), charter: formData.has('charter'), public: false,
    });
    join.reset();
    await render();
  });
  for (const element of root.querySelectorAll('[data-member-action]')) {
    bind(element, 'click', status, async () => {
      const op = element.dataset.memberAction;
      const confirmations = {
        delete: 'Bündnisdaten dauerhaft löschen? Dein Zugang für andere Angebote der Wirkungsökonomie bleibt bestehen.',
        withdraw: 'Deine Teilnahme an der Charta widerrufen?',
      };
      if (confirmations[op] && !window.confirm(confirmations[op])) return;
      await accountApi(op);
      await render();
      status.textContent = { withdraw: 'Du hast deine Teilnahme widerrufen.', delete: 'Deine Bündnisdaten wurden gelöscht.' }[op];

    });
  }
  bind(select('[data-sign-out]', root), 'click', status, async () => {
    let confirmation = 'Du bist abgemeldet.';
    try { await accountApi('logout'); }
    catch { confirmation = 'Du bist in diesem Browser abgemeldet. Vom Server kam keine Bestätigung.'; }
    finally {
      updateSession(null);
      store(pkceKey, null);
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
  function action(op, label, id) {
    const form = document.createElement('form');
    const reasonLabel = document.createElement('label');
    reasonLabel.textContent = 'Begründung';
    const reason = document.createElement('input');
    reason.required = true;
    reason.minLength = 10;
    reason.maxLength = 400;
    reasonLabel.append(reason);
    form.append(reasonLabel);
    const submit = document.createElement('button');
    submit.className = 'button secondary';
    submit.textContent = label;
    form.append(submit);
    bind(form, 'submit', status, async () => {
      await accountApi(op, { id, reason: reason.value });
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
    const { members, reports } = await accountApi('admin_list', { offset });
    status.textContent = 'Moderationsbereich · Seite ' + (offset / 60 + 1);
    status.tabIndex = -1;
    output.replaceChildren();
    function group(name, rows, card) {
      const heading = document.createElement('h2');
      heading.textContent = name;
      output.append(heading);
      if (!rows.length) {
        const empty = document.createElement('p');
        empty.textContent = 'Hier gibt es noch keine Einträge.';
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
      paragraph(article, [states[item.status], item.handle ? label(item.handle) : 'Ohne TikTok-Namen', item.verified ? 'Bestätigt' : 'Unbestätigt'].join(' · '));
      if (item.status === 'suspended') article.append(action('admin_restore', 'Teilnahme wiederherstellen', item.id));
      else article.append(action('admin_suspend', 'Teilnahme aussetzen', item.id));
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
    if ([members, reports].some(items => items.length === 60)) output.append(button('Weitere Einträge', move(60)));
  }
  return { render, status };
}

async function completeTikTok(callback) {
  const query = readLink();
  const verifier = takeVerifier();
  const retry = participationPath + (sandbox ? '?test=tiktok' + sandboxFragment : '');
  const retryLink = select('[data-oauth-retry]');
  if (retryLink) retryLink.href = retry;
  if (!endpoint) {
    callback.textContent = messages.closed;
    return;
  }
  try {
    const error = query.get('error');
    if (error === 'expired') throw new Error('session');
    if (error === 'closed' || error === 'tiktok') throw new Error(error);
    if (error) throw new Error('denied');
    if (!verifier || !query.has('code')) throw new Error('session');
    callback.textContent = 'Die Bestätigung wird geprüft.';
    updateSession(await api('exchange', { code: query.get('code'), verifier }));
    store(returnKey, 'Dein Creator-Konto wurde bestätigt.');
  } catch (error) {
    store(returnKey, message(error));
  }
  location.replace(retry);
}

function prepareRulebook() {
  const rules = Array.from(document.querySelectorAll('.rule-detail'));
  if (!rules.length) return;

  function openLinkedRule() {
    const rule = rules.find(({ id }) => '#' + id === location.hash);
    if (rule) rule.open = true;
  }
  openLinkedRule();
  window.addEventListener('hashchange', openLinkedRule);

  let collapsed;
  window.addEventListener('beforeprint', () => {
    if (collapsed) return;
    collapsed = rules.filter(rule => !rule.open);
    for (const rule of collapsed) rule.open = true;
  });
  window.addEventListener('afterprint', () => {
    if (!collapsed) return;
    for (const rule of collapsed) rule.open = false;
    collapsed = undefined;
  });

  if (!navigator.clipboard) return;
  for (const button of document.querySelectorAll('[data-copy-rules]')) {
    const status = select('[data-rules-copy-status]', button.closest('[data-rule-tools]'));
    show(button, true);
    bind(button, 'click', status, async () => {
      try {
        const markdown = fetch(button.dataset.copyRules).then(response => {
          if (!response.ok) throw new Error('unavailable');
          return response.text();
        });
        if (window.ClipboardItem && navigator.clipboard.write) {
          const blob = markdown.then(text => new Blob([text], { type: 'text/plain' }));
          await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]);
        } else {
          await navigator.clipboard.writeText(await markdown);
        }
        status.textContent = 'Regeln kopiert.';
      } catch {
        status.textContent = 'Kopieren hat nicht geklappt. Du kannst den Regeltext herunterladen.';
      }
    });
  }
}

function prepareLinkedDetails() {
  if (!select('[data-linked-detail]')) return;

  function openLinkedDetails() {
    const target = document.getElementById(location.hash.slice(1));
    const details = target?.closest('[data-linked-detail]');
    if (details) details.open = true;
  }
  openLinkedDetails();
  window.addEventListener('hashchange', openLinkedDetails);
}

async function start() {
  const callback = select('[data-oauth-status]');
  if (callback) return await completeTikTok(callback);
  prepareRulebook();
  prepareLinkedDetails();
  const copy = select('[data-copy]');
  if (copy && navigator.clipboard) {
    show(copy, true);
    const status = select('[data-copy-status]');
    bind(copy, 'click', status, async () => {
      try {
        await navigator.clipboard.writeText(select('[data-copy-source]').innerText);
        status.textContent = 'Agenda kopiert.';
      } catch { status.textContent = 'Kopieren hat nicht geklappt. Du kannst den Text markieren oder das PDF herunterladen.'; }
    });
  }
  const print = select('[data-print]');
  show(print, true);
  print?.addEventListener('click', () => window.print());
  if (!endpoint) return;

  const root = select('[data-membership]');
  const authMessage = value(returnKey);
  store(returnKey, null);

  const admin = select('[data-admin]');
  const report = select('[data-report-form]');
  if (!root && !admin && !report) return;
  if (root && sandbox) select('[data-member-status]', root).textContent = 'Der TikTok-Test wird geladen.';
  const flags = await api('status');
  if (!flags.membership || flags.sandbox !== sandbox || (sandbox && flags.available)) {
    if (sandbox) select('[data-member-status]').textContent = 'Du kannst die Anmeldung gerade nicht testen.';
    return;
  }
  if (root) {
    const membership = memberUI(root, flags);
    try {
      await membership.render();
      if (authMessage) membership.status.textContent = authMessage;
    } catch (error) {
      membership.status.textContent = message(error);
    }
  }
  if (admin && session && !flags.sandbox) {
    const controls = adminUI(admin);
    await controls.render().catch((error) => { controls.status.textContent = message(error); });
  }
  if (report && session && !flags.sandbox) {
    show(report, true);
    const form = select('form', report);
    const status = select('[data-report-status]', report);
    bind(form, 'submit', status, async () => {
      const { reference } = await accountApi('report', Object.fromEntries(new FormData(form)));
      form.reset();
      status.textContent = 'Wir haben deinen Hinweis erhalten. Die Nummer lautet ' + reference;
    });
  }
}

start().catch((error) => {
  const status = select('[data-member-status]') || select('[data-admin-status]') || select('[data-oauth-status]');
  if (status) status.textContent = message(error);
});
