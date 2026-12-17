import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';

export const IMAGE_RELEASE_BASE = 'https://github.com/sustynats/wirkungsoekonomie.de/releases/download/woek-public-images-v1/';
export const MEDIA_IMAGE_RELEASE_BASE = 'https://github.com/sustynats/wirkungsoekonomie-medien/releases/download/woek-public-images-v1/';
const IMAGE_RELEASE_BASES = [IMAGE_RELEASE_BASE, MEDIA_IMAGE_RELEASE_BASE];
const blogImage = /^assets\/img\/blog\/[a-z0-9][a-z0-9._-]*\.png$/i;
const graffitiDownload = /^debattenraum\/assets\/graffiti-(?:sharepic-4zu5|story-9zu16|wand-16zu9)\.jpg$/;

// Explicit opt-in only, not a new image generator or a blanket media migration.
// Full content hashes make a changed original require a new immutable asset.
export function publicReleaseImageUrl(relative, bytes, releaseBase = IMAGE_RELEASE_BASE) {
  if (!IMAGE_RELEASE_BASES.includes(releaseBase)) throw Error('PUBLIC_RELEASE_IMAGE_DESTINATION_INVALID');
  if (!blogImage.test(relative) && !graffitiDownload.test(relative)) {
    throw Error('PUBLIC_RELEASE_IMAGE_PATH_INVALID');
  }
  const digest = createHash('sha256').update(bytes).digest('hex');
  return releaseBase + relative.replace(/\//g, '__').replace(/\.(png|jpg)$/i, (_, extension) => '__' + digest + '.' + extension.toLowerCase());
}

export function verifyPublicReleaseImages(root, assets) {
  let checked = 0;
  for (const [relative, url] of assets) {
    if (!relative.startsWith('assets/img/') && !relative.startsWith('debattenraum/assets/graffiti-')) continue;
    if (!blogImage.test(relative) && !graffitiDownload.test(relative)) {
      throw Error('PUBLIC_RELEASE_IMAGE_PATH_INVALID');
    }
    // Keep historical references; newly opted-in files can use the media repository.
    const releaseBase = IMAGE_RELEASE_BASES.find(base => String(url).startsWith(base));
    if (!releaseBase) throw Error('PUBLIC_RELEASE_IMAGE_DESTINATION_INVALID:' + relative);
    const expected = publicReleaseImageUrl(relative, fs.readFileSync(path.join(root, relative)), releaseBase);
    if (url !== expected) throw Error('PUBLIC_RELEASE_IMAGE_BYTES_MISMATCH:' + relative);
    checked += 1;
  }
  return checked;
}
