/**
 * Runs the retry logic and the storage under it against an in-memory database,
 * and a stand-in backend that counts the way the real one does.
 */
jest.mock('expo-secure-store', () => {
  const values = new Map();
  return {
    values,
    getItemAsync: jest.fn(async (key) => values.get(key) ?? null),
    setItemAsync: jest.fn(async (key, value) => {
      if (value.length > 2048) throw new Error('value too large');
      values.set(key, value);
    }),
    deleteItemAsync: jest.fn(async (key) => { values.delete(key); }),
  };
});
jest.mock('react-native-get-random-values', () => ({}));
jest.mock('uuid', () => ({ v4: () => 'uid' }));
jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: async () => {
    const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
    const db = new DatabaseSync(':memory:');
    return {
      execAsync: async (sql) => db.exec(sql),
      runAsync: async (sql, params = []) => db.prepare(sql).run(...params),
      getAllAsync: async (sql, params = []) => db.prepare(sql).all(...params).map((r) => ({ ...r })),
      getFirstAsync: async (sql, params = []) => db.prepare(sql).get(...params) ?? null,
      withTransactionAsync: async (fn) => {
        db.exec('BEGIN');
        try { await fn(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
      },
    };
  },
}));
jest.mock('../../services/api', () => ({
  addWishlistPushToken: jest.fn(),
  removeWishlistPushToken: jest.fn(),
  bulkSyncWishlistPushToken: jest.fn(),
}));

import * as SecureStore from 'expo-secure-store';
import { largeStorage, dbHelpers } from '../../utils/storage';
import { addWishlistPushToken, removeWishlistPushToken, bulkSyncWishlistPushToken } from '../../services/api';
import {
  getPendingWishlistChanges, retryWishlistAlerts, syncWishlistAlerts, syncWishlistChange,
} from '../../services/wishlistSync';

const offline = () => new Error('Network request failed');
const refused = () => Object.assign(new Error('API request failed: 500'), { status: 500 });

let count, record, fail;
const backend = (active) => async () => {
  if (fail) throw fail();
  if (record !== active) count += active ? 1 : -1;
  record = active;
};

beforeEach(async () => {
  count = 0;
  record = undefined;
  fail = null;
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  addWishlistPushToken.mockReset().mockImplementation(backend(true));
  removeWishlistPushToken.mockReset().mockImplementation(backend(false));
  bulkSyncWishlistPushToken.mockReset().mockResolvedValue({});
  await largeStorage.deleteItem('pendingWishlistChanges');
  await largeStorage.deleteItem('pendingWishlistAlerts');
});

const retryAll = async () => {
  for (const [id, { adding }] of Object.entries(await getPendingWishlistChanges())) {
    await syncWishlistChange(id, adding);
  }
};

describe('wishlist changes', () => {
  it('are forgotten once the backend confirms them', async () => {
    await syncWishlistChange('a', true);
    expect(count).toBe(1);
    expect(await getPendingWishlistChanges()).toEqual({});
  });

  it.each([
    ['add', [true], 1],
    ['add, remove', [true, false], 0],
    ['add, remove, add', [true, false, true], 1],
  ])('made offline (%s) count correctly once back online', async (_name, changes, expected) => {
    fail = offline;
    for (const adding of changes) await syncWishlistChange('a', adding);
    expect(Object.keys(await getPendingWishlistChanges())).toEqual(['a']);

    fail = null;
    await retryAll();
    expect(count).toBe(expected);
    expect(await getPendingWishlistChanges()).toEqual({});
  });

  it('keep retrying while offline, but not forever once refused', async () => {
    fail = offline;
    for (let i = 0; i < 30; i++) await syncWishlistChange('a', true);
    expect(await getPendingWishlistChanges()).toHaveProperty('a');

    fail = refused;
    for (let i = 0; i < 20; i++) await syncWishlistChange('a', true);
    expect(await getPendingWishlistChanges()).toEqual({});
  });
});

it('retries turning alerts off, so alerts stop as asked', async () => {
  await dbHelpers.addToWishlist({ id: 'a', name: 'Item', type: 'Mod', wikiImageLink: 'x.png', offeringDates: [] });
  bulkSyncWishlistPushToken.mockRejectedValueOnce(offline());
  await syncWishlistAlerts('remove', 'token');
  await retryWishlistAlerts();
  await retryWishlistAlerts(); // nothing left to do
  expect(bulkSyncWishlistPushToken).toHaveBeenCalledTimes(2);
  expect(bulkSyncWishlistPushToken).toHaveBeenLastCalledWith(['a'], 'token', 'remove');
});

describe('largeStorage', () => {
  it('keeps a list too long for SecureStore', async () => {
    const owned = JSON.stringify(Array.from({ length: 400 }, (_, i) => `69b24a9c4c981c61a14c0${100 + i}`));
    await largeStorage.setItem('user_owned_items', owned);
    expect(await largeStorage.getItem('user_owned_items')).toBe(owned);
  });

  it('still reads a list saved by an earlier version', async () => {
    SecureStore.values.set('user_liked_items', '["x"]');
    expect(await largeStorage.getItem('user_liked_items')).toBe('["x"]');
  });
});
