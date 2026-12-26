/**
 * Runs the real SQLite cache code against an in-memory database, because the
 * bug these tests cover lives in what the SQL leaves behind.
 */
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));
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
jest.mock('../../contexts/AllItemsContext', () => ({ useAllItems: jest.fn() }));
jest.mock('../../services/api', () => ({}));
jest.mock('../../hooks/useItemFieldSync', () => ({}));

import { dbHelpers } from '../../utils/storage';
import { matchInventoryItems } from '../../contexts/InventoryContext';

const item = (id, name, offeringDates, extra = {}) => ({
  id, _id: id, name, type: 'Cosmetic (Operator)', wikiImageLink: 'x.png', offeringDates, ...extra,
});
const NAME = "Masker's Theodolite Crewsuit";
const LIVE = item('69b24a9c', NAME, ['2025-11-07', '2026-08-21', '2026-12-25'], {
  uniqueName: '/Lotus/Upgrades/Skins/Operator/BodySuits/BodySuitNovaEngineer',
});
// A second copy the backend stored by mistake and later deleted.
const DUPLICATE = item('6a870000', NAME, ['2026-08-21']);
const OTHER = item('69b24a00', 'Primed Flow', ['2025-01-10', '2025-06-20']);
const INVENTORY = [{ item: NAME, uniqueName: '/Lotus/StoreItems/x', credits: 275000, ducats: 300 }];

const cachedIds = async () => (await dbHelpers.getCachedItems()).map((i) => i.id);

beforeEach(async () => {
  for (const id of await dbHelpers.getWishlistIds()) await dbHelpers.removeFromWishlist(id);
  await dbHelpers.clearItemsCache();
});

describe('item cache after the backend deletes an item', () => {
  it('drops the deleted item, so a removed duplicate no longer shows as NEW', async () => {
    await dbHelpers.cacheItems([LIVE, DUPLICATE, OTHER]);
    await dbHelpers.cacheItems([LIVE, OTHER]);

    expect(await cachedIds()).toEqual([OTHER.id, LIVE.id]);
    const [match] = matchInventoryItems(INVENTORY, await dbHelpers.getCachedItems());
    expect(match.id).toBe(LIVE.id);
    expect(match.isNew).toBe(false);
  });

  it('keeps a wishlisted item, but does not let it mark the live one as NEW', async () => {
    await dbHelpers.cacheItems([LIVE, DUPLICATE]);
    await dbHelpers.addToWishlist(DUPLICATE);
    await dbHelpers.cacheItems([LIVE]);

    expect(await dbHelpers.getWishlistIds()).toEqual([DUPLICATE.id]);
    const [match] = matchInventoryItems(INVENTORY, await dbHelpers.getCachedItems());
    expect(match.id).toBe(LIVE.id);
    expect(match.isNew).toBe(false);
  });

  it('keeps the whole cache when the backend returns an empty list', async () => {
    await dbHelpers.cacheItems([LIVE, OTHER]);
    await dbHelpers.cacheItems([]);
    expect(await cachedIds()).toEqual([OTHER.id, LIVE.id]);
  });
});

it('keeps uniqueName when an item is wishlisted', async () => {
  await dbHelpers.cacheItems([LIVE]);
  await dbHelpers.addToWishlist(LIVE);
  const [row] = await dbHelpers.getCachedItems();
  expect(row.uniqueName).toBe(LIVE.uniqueName);
});
