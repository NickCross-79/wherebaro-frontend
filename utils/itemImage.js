import { MOD_IMAGE_SENTINEL } from './normalizeItem';

// Earlier versions stored this URL when an item had no wiki image yet. It loads
// fine, as a grey box reading "150 x 150", so it hid the working CDN image. Item
// caches written by those versions still contain it.
const LEGACY_PLACEHOLDER_HOST = 'via.placeholder.com';

const isUsable = (uri) =>
  !!uri && !uri.endsWith(MOD_IMAGE_SENTINEL) && !uri.includes(LEGACY_PLACEHOLDER_HOST);

/**
 * Image URLs to try for an item, best first. Empty when it has none yet, which
 * is normal for items Baro brings for the first time.
 */
export const getItemImageUris = (item) =>
  [...new Set([item?.wikiImageLink, item?.cdnImageLink].filter(isUsable))];
