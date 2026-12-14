export const DSV_PUBLIC_PAGE = 'ki-brandmauer/index.html';

// Only the versioned prompt downloads are part of the public assistant.
export function isPublicDsvPrompt(relativePath) {
  return /^ki-brandmauer\/dateien\/dsv-ki-(?:lang|agents)-v\d+\.\d+\.\d+\.md$/.test(relativePath);
}

export function isPublicDsvPromptLink(page, href) {
  if (page !== DSV_PUBLIC_PAGE || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(href)) return false;
  const url = new URL(href, `https://wirkungsoekonomie.de/${page}`);
  return url.origin === 'https://wirkungsoekonomie.de' && isPublicDsvPrompt(url.pathname.slice(1));
}

// Versioned bytes are hashed at generation. Editorial cleanup must not rewrite them.
export function isPublicDsvPackageFile(relativePath) {
  return isPublicDsvPrompt(relativePath)
    || /^ki-brandmauer\/dateien\/dsv-ki-(?:kurz|sha256)-v\d+\.\d+\.\d+\.txt$/.test(relativePath)
    || /^ki-brandmauer\/dateien\/dsv-ki-(?:master|testfaelle)-v\d+\.\d+\.\d+\.json$/.test(relativePath);
}
