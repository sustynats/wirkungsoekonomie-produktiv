const PAGE_SIZE = 24;
const formatNumber = new Intl.NumberFormat("de-DE");

function normalize(value = "") {
  return value.toLocaleLowerCase("de").replaceAll("ß", "ss").normalize("NFD")
    .replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function prepareCatalog(records) {
  return records.map(([title, url, type, status, edition, keywords]) => {
    const titleKey = normalize(title);
    return { title, titleKey, url, type, status, edition,
      searchText: `${titleKey} ${normalize(`${type} ${status} ${keywords}`)}` };
  });
}

export function findPublications(catalog, { q = "", typ = "", stand = "" }) {
  const query = normalize(q);
  const words = query.split(" ").filter(Boolean);
  const priority = (record) => {
    if (!query) return 0;
    if (record.titleKey === query) return 3;
    if (record.titleKey.includes(query)) return 2;
    return words.every((word) => record.titleKey.includes(word)) ? 1 : 0;
  };
  const typeGroups = {
    "Arbeitspapiere-und-Konzepte": ["Arbeitspapier", "Konzeptpapier", "Konzeptsammlung"],
    Dossier: ["Dossier", "Dossiersammlung"],
  };
  const selectedTypes = Object.hasOwn(typeGroups, typ) ? typeGroups[typ] : [typ];
  return catalog.filter((record) => (!typ || selectedTypes.includes(record.type)) && (!stand || record.status === stand)
    && words.every((word) => record.searchText.includes(word)))
    .sort((left, right) => priority(right) - priority(left));
}

function resultItem({ title, url, type, status, edition }) {
  const item = document.createElement("li");
  const link = document.createElement("a");
  link.href = url;
  link.className = "text-link";
  link.textContent = title;
  const details = document.createElement("span");
  details.textContent = [type, status, edition].filter(Boolean).join(" · ");
  item.append(link, details);
  return item;
}

function activateCatalog(section) {
  const form = section.querySelector("[data-library-catalog-form]");
  const list = section.querySelector("[data-library-catalog-results]");
  const status = section.querySelector("[data-library-catalog-status]");
  const more = section.querySelector("[data-library-catalog-more]");
  const fields = ["q", "typ", "stand"];
  let catalog;
  let pending;
  let matches = [];
  let displayed = 0;
  let revision = 0;

  function readLocation() {
    const params = new URLSearchParams(location.search);
    for (const key of fields) form.elements.namedItem(key).value = params.get(key) || "";
  }

  function paintNext(focus) {
    const items = matches.slice(displayed, displayed + PAGE_SIZE).map(resultItem);
    list.append(...items);
    displayed += items.length;
    more.hidden = displayed >= matches.length;
    status.textContent = matches.length
      ? `${formatNumber.format(displayed)} von ${formatNumber.format(matches.length)} Treffern angezeigt`
      : "Keine passenden Einträge gefunden.";
    if (focus) items[0]?.firstElementChild.focus();
  }

  async function search(updateUrl) {
    const version = ++revision;
    const filters = Object.fromEntries(new FormData(form));
    if (updateUrl) {
      const url = new URL(location.href);
      for (const key of fields) {
        const value = filters[key].trim();
        if (value) url.searchParams.set(key, value);
        else url.searchParams.delete(key);
      }
      url.hash = "vollregister";
      history.replaceState(null, "", url);
    }
    list.replaceChildren();
    more.hidden = true;
    if (!catalog) status.textContent = "Katalog wird geladen …";
    try {
      pending ??= fetch(section.dataset.libraryCatalog, { cache: "no-cache" }).then((response) => {
        if (!response.ok) throw new Error("Katalog nicht erreichbar");
        return response.json();
      }).then(prepareCatalog);
      catalog = await pending;
    } catch {
      pending = undefined;
      if (version === revision) status.textContent = "Der Katalog konnte nicht geladen werden. Über das Seitenverzeichnis sind die Einträge weiterhin erreichbar.";
      return;
    }
    if (version !== revision) return;
    matches = findPublications(catalog, filters);
    displayed = 0;
    paintNext(false);
  }

  form.hidden = false;
  readLocation();
  if (fields.some((key) => form.elements.namedItem(key).value)) search(false);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    search(true);
  });
  more.addEventListener("click", () => paintNext(true));
}

if (typeof document !== "undefined") {
  const section = document.querySelector("[data-library-catalog]");
  if (section) activateCatalog(section);
}
