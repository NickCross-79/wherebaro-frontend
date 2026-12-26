/**
 * Keeps the backend's wishlist data in step with this device's.
 *
 * Every change is saved before it is sent and forgotten only once the backend
 * confirms it, so one that fails (no signal, app closed mid-request) is sent
 * again later. Repeating a change is safe: the backend uses this device's uid to
 * count it once.
 */
import { dbHelpers, largeStorage, storageHelpers } from '../utils/storage';
import { addWishlistPushToken, removeWishlistPushToken, bulkSyncWishlistPushToken } from './api';

const ITEMS_KEY = 'pendingWishlistChanges'; // { [itemId]: { adding, first, rejections } }
const ALERTS_KEY = 'pendingWishlistAlerts'; // { action: 'add' | 'remove', pushToken }

// The backend answered but refused, e.g. for an item that no longer exists.
// Being offline doesn't count towards this.
const MAX_REJECTIONS = 20;

let queue = Promise.resolve();

/** Read-modify-write on the pending changes, one at a time. */
const updatePending = (change) => {
  queue = queue.then(async () => {
    const pending = await getPendingWishlistChanges();
    change(pending);
    await largeStorage.setItem(ITEMS_KEY, JSON.stringify(pending));
  }).catch((error) => console.warn('Failed to save pending wishlist changes:', error));
  return queue;
};

const parse = (value) => {
  try {
    return JSON.parse(value || 'null');
  } catch {
    return null;
  }
};

export const getPendingWishlistChanges = async () =>
  parse(await largeStorage.getItem(ITEMS_KEY)) ?? {};

/**
 * Save a change that still has to be sent. `first` is the oldest one the backend
 * hasn't confirmed: someone who adds and removes an item while offline still has
 * to send both, or the backend would subtract a wishlist it never counted.
 */
export const rememberWishlistChange = (itemId, adding) => updatePending((pending) => {
  if (pending[itemId]?.adding === adding) return;
  pending[itemId] = { adding, first: pending[itemId]?.first ?? adding, rejections: 0 };
});

/** Send one wishlist change, remembering it until the backend confirms it. */
export const syncWishlistChange = async (itemId, adding) => {
  await rememberWishlistChange(itemId, adding);

  try {
    const [uid, alertsOn, storedToken] = await Promise.all([
      storageHelpers.getOrCreateUID(),
      storageHelpers.getBoolean('wishlistAlertsEnabled', true),
      storageHelpers.get('expoPushToken'),
    ]);
    const send = (add) =>
      (add ? addWishlistPushToken : removeWishlistPushToken)(itemId, alertsOn ? storedToken : null, uid);
    const { first = adding } = (await getPendingWishlistChanges())[itemId] ?? {};
    if (first !== adding) await send(first);
    await send(adding);
    await updatePending((pending) => {
      const entry = pending[itemId];
      if (!entry) return;
      if (entry.adding === adding) delete pending[itemId];
      else entry.first = entry.adding; // changed again while this was being sent
    });
  } catch (error) {
    console.warn('Failed to sync wishlist change, will retry:', error);
    if (!error?.status) return;
    await updatePending((pending) => {
      if (pending[itemId]?.adding !== adding) return;
      pending[itemId].rejections += 1;
      if (pending[itemId].rejections >= MAX_REJECTIONS) delete pending[itemId];
    });
  }
};

/** Turn alerts on or off for every wishlisted item, retried like the above. */
export const syncWishlistAlerts = async (action, pushToken) => {
  const pending = JSON.stringify({ action, pushToken });
  await largeStorage.setItem(ALERTS_KEY, pending);
  try {
    const itemIds = await dbHelpers.getWishlistIds();
    if (itemIds.length > 0) await bulkSyncWishlistPushToken(itemIds, pushToken, action);
    if ((await largeStorage.getItem(ALERTS_KEY)) === pending) await largeStorage.deleteItem(ALERTS_KEY);
  } catch (error) {
    console.warn('Failed to sync wishlist alerts, will retry:', error);
  }
};

export const retryWishlistAlerts = async () => {
  const pending = parse(await largeStorage.getItem(ALERTS_KEY));
  if (pending?.pushToken) await syncWishlistAlerts(pending.action, pending.pushToken);
};
