import { useState, useEffect } from 'react';
import { getItemImageUris } from '../utils/itemImage';

/**
 * Picks the image to show for an item, moving on to the next one when a URL
 * fails to load.
 * @returns {{ uri: string|null, onError: Function }} uri is null once there is
 *   nothing left to try, and the caller should show its own fallback.
 */
export const useItemImage = (item) => {
  const [failedCount, setFailedCount] = useState(0);
  useEffect(() => setFailedCount(0), [item?.wikiImageLink, item?.cdnImageLink]);

  return {
    uri: getItemImageUris(item)[failedCount] ?? null,
    onError: () => setFailedCount((count) => count + 1),
  };
};
