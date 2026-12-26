/**
 * Integration tests for Baro inventory matching logic.
 * Tests the matchInventoryItems function extracted from InventoryContext
 * which is the core logic for matching API inventory to cached items.
 */

// The real functions, so these tests cover what the app actually runs.
import { getUniqueNameKey, hasSameItemData, matchInventoryItems } from '../../contexts/InventoryContext';

// --- Test Data ---

const cachedItems = [
  {
    _id: '1',
    name: 'Primed Flow',
    uniqueName: '/Lotus/StoreItems/Types/Mods/FusionMods/PrimedFlow',
    image: '/img/primed_flow.png',
    type: 'Primed Mod',
    likes: 10,
    reviews: [],
    offeringDates: ['2025-01-10', '2025-06-20'],
  },
  {
    _id: '2',
    name: 'Prisma Grinlok',
    uniqueName: '/Lotus/StoreItems/Types/Weapons/Tenno/PrismaGrinlok',
    image: '/img/prisma_grinlok.png',
    type: 'Prisma Primary',
    likes: 5,
    reviews: [],
    offeringDates: ['2025-06-20'],
  },
  {
    _id: '3',
    name: "Ki'Teer Syandana",
    uniqueName: '/Lotus/StoreItems/Types/Cosmetics/KiTeerSyandana',
    image: '/img/kiteer_syandana.png',
    type: 'Cosmetic',
    likes: 2,
    reviews: [],
    offeringDates: [],
  },
];

describe('getUniqueNameKey', () => {
  it('strips /Lotus/StoreItems/ prefix from API paths', () => {
    expect(getUniqueNameKey('/Lotus/StoreItems/Upgrades/Mods/Shotgun/Expert/WeaponClipMaxModExpert')).toBe('Upgrades/Mods/Shotgun/Expert/WeaponClipMaxModExpert');
  });

  it('strips /Lotus/ prefix from DB paths', () => {
    expect(getUniqueNameKey('/Lotus/Upgrades/Mods/Shotgun/Expert/WeaponClipMaxModExpert')).toBe('Upgrades/Mods/Shotgun/Expert/WeaponClipMaxModExpert');
  });

  it('API and DB paths for the same item produce the same key', () => {
    const apiPath = '/Lotus/StoreItems/Types/StoreItems/AvatarImages/AvatarImageDrippy';
    const dbPath  = '/Lotus/Types/StoreItems/AvatarImages/AvatarImageDrippy';
    expect(getUniqueNameKey(apiPath)).toBe(getUniqueNameKey(dbPath));
  });

  it('returns empty string for null/undefined', () => {
    expect(getUniqueNameKey(null)).toBe('');
    expect(getUniqueNameKey(undefined)).toBe('');
    expect(getUniqueNameKey('')).toBe('');
  });

  it('returns the string itself when no /Lotus/ prefix', () => {
    expect(getUniqueNameKey('PrimedFlow')).toBe('PrimedFlow');
  });
});

describe('matchInventoryItems', () => {
  it('matches items when the inventory API path and cached DB path refer to the same item', () => {
    const inventory = [
      {
        item: 'Primed Flow',
        uniqueName: '/Lotus/Upgrades/Mods/Fusionmods/PrimedFlow',
        credits: 150000,
        ducats: 300,
      },
    ];

    const result = matchInventoryItems(inventory, cachedItems);
    expect(result).toHaveLength(1);
    expect(result[0]._unmatched).toBeUndefined();
    expect(result[0].name).toBe('Primed Flow');
    expect(result[0].creditPrice).toBe(150000); // Overwritten from API
    expect(result[0].ducatPrice).toBe(300);
    expect(result[0].image).toBe('/img/primed_flow.png'); // From cache
    expect(result[0].type).toBe('Primed Mod');
  });

  it('disambiguates items sharing the same suffix using the full uniqueName key', () => {
    const twoModsWithSameSuffix = [
      {
        _id: 'shotgun-mod',
        name: 'Shotgun Clip Max',
        uniqueName: '/Lotus/Upgrades/Mods/Shotgun/Expert/WeaponClipMaxModExpert',
        image: '/img/shotgun.png',
        type: 'Mod',
        likes: 0,
        reviews: [],
        offeringDates: ['2025-01-01'],
      },
      {
        _id: 'rifle-mod',
        name: 'Rifle Clip Max',
        uniqueName: '/Lotus/Upgrades/Mods/Rifle/Expert/WeaponClipMaxModExpert',
        image: '/img/rifle.png',
        type: 'Mod',
        likes: 0,
        reviews: [],
        offeringDates: ['2025-01-01'],
      },
    ];

    // API path targets the Rifle variant
    const inventory = [
      {
        item: 'NOMATCH',
        uniqueName: '/Lotus/StoreItems/Upgrades/Mods/Rifle/Expert/WeaponClipMaxModExpert',
        credits: 50000,
        ducats: 100,
      },
    ];

    const result = matchInventoryItems(inventory, twoModsWithSameSuffix);
    expect(result).toHaveLength(1);
    expect(result[0]._unmatched).toBeUndefined();
    expect(result[0]._id).toBe('rifle-mod');
  });

  it('falls back to name matching when uniqueName does not match', () => {
    const inventory = [
      {
        item: "Ki'Teer Syandana",
        uniqueName: '/Lotus/Something/Completely/Different',
        credits: 50000,
        ducats: 200,
      },
    ];

    const result = matchInventoryItems(inventory, cachedItems);
    expect(result).toHaveLength(1);
    expect(result[0]._unmatched).toBeUndefined();
    expect(result[0].name).toBe("Ki'Teer Syandana");
    expect(result[0].creditPrice).toBe(50000);
  });

  it('marks items as unmatched when neither key nor name matches', () => {
    const inventory = [
      {
        item: 'Brand New Item',
        uniqueName: '/Lotus/StoreItems/Types/NewStuff/BrandNew',
        credits: 75000,
        ducats: 150,
      },
    ];

    const result = matchInventoryItems(inventory, cachedItems);
    expect(result).toHaveLength(1);
    expect(result[0]._unmatched).toBe(true);
    expect(result[0].name).toBe('Brand New Item');
    expect(result[0].creditPrice).toBe(75000);
    expect(result[0].ducatPrice).toBe(150);
    expect(result[0].type).toBe('Unknown');
  });

  it('matches multiple items in a single inventory', () => {
    const inventory = [
      {
        item: 'Primed Flow',
        uniqueName: '/Lotus/Upgrades/PrimedFlow',
        credits: 100000,
        ducats: 300,
      },
      {
        item: 'Prisma Grinlok',
        uniqueName: '/Lotus/Weapons/PrismaGrinlok',
        credits: 125000,
        ducats: 500,
      },
      {
        item: 'Unknown Widget',
        uniqueName: '/Lotus/Unknown/Widget',
        credits: 10000,
        ducats: 50,
      },
    ];

    const result = matchInventoryItems(inventory, cachedItems);
    expect(result).toHaveLength(3);
    expect(result[0]._unmatched).toBeUndefined();
    expect(result[1]._unmatched).toBeUndefined();
    expect(result[2]._unmatched).toBe(true);
  });

  it('handles empty inventory', () => {
    const result = matchInventoryItems([], cachedItems);
    expect(result).toEqual([]);
  });

  it('handles empty cached items (all unmatched)', () => {
    const inventory = [
      { item: 'Primed Flow', uniqueName: '/Lotus/PrimedFlow', credits: 100000, ducats: 300 },
    ];

    const result = matchInventoryItems(inventory, []);
    expect(result).toHaveLength(1);
    expect(result[0]._unmatched).toBe(true);
  });

  it('overrides creditPrice and ducatPrice from API data', () => {
    const inventory = [
      {
        item: 'Primed Flow',
        uniqueName: '/Lotus/PrimedFlow',
        credits: 999999,
        ducats: 888,
      },
    ];

    const result = matchInventoryItems(inventory, cachedItems);
    expect(result[0].creditPrice).toBe(999999);
    expect(result[0].ducatPrice).toBe(888);
  });

  it('is case-insensitive for suffix matching', () => {
    const inventory = [
      {
        item: 'Primed Flow',
        uniqueName: '/Lotus/Something/primedflow', // lowercase
        credits: 100000,
        ducats: 300,
      },
    ];

    const result = matchInventoryItems(inventory, cachedItems);
    expect(result[0]._unmatched).toBeUndefined();
    expect(result[0].name).toBe('Primed Flow');
  });

  it('marks item as new when it has exactly one offering date', () => {
    const inventory = [
      { item: 'Prisma Grinlok', uniqueName: '/Lotus/PrismaGrinlok', credits: 125000, ducats: 500 },
    ];
    // Prisma Grinlok has offeringDates: ['2025-06-20'] (length 1)
    const result = matchInventoryItems(inventory, cachedItems);
    expect(result[0].isNew).toBe(true);
  });

  it('does not mark item as new when it has multiple offering dates', () => {
    const inventory = [
      { item: 'Primed Flow', uniqueName: '/Lotus/PrimedFlow', credits: 100000, ducats: 300 },
    ];
    // Primed Flow has offeringDates: ['2025-01-10', '2025-06-20'] (length 2)
    const result = matchInventoryItems(inventory, cachedItems);
    expect(result[0].isNew).toBe(false);
  });

  it('does not mark item as new when offeringDates is empty', () => {
    const inventory = [
      { item: "Ki'Teer Syandana", uniqueName: '/Lotus/KiTeerSyandana', credits: 50000, ducats: 200 },
    ];
    // Ki'Teer Syandana has offeringDates: []
    const result = matchInventoryItems(inventory, cachedItems);
    expect(result[0].isNew).toBe(false);
  });

  it('marks an item missing from the item list as new', () => {
    // Baro brought something the app has never seen: it is new by definition.
    const inventory = [
      {
        item: 'Liset Prop Baro Ki Teer Xenoflora Pedestal',
        uniqueName: '/Lotus/StoreItems/Types/Items/ShipDecos/Tau/LisetPropBaroKiTeerXenofloraPedestal',
        credits: 1000000,
        ducats: 0,
      },
    ];
    const result = matchInventoryItems(inventory, cachedItems);
    expect(result[0]._unmatched).toBe(true);
    expect(result[0].isNew).toBe(true);
  });

  it('never marks a permanent item as new, even when it is missing from the item list', () => {
    const inventory = [{ item: 'Void Surplus', uniqueName: '/Lotus/StoreItems/VoidSurplus', credits: 0, ducats: 0 }];
    const result = matchInventoryItems(inventory, []);
    expect(result[0].isNew).toBe(false);
  });

  it('does not mark item as new when offeringDates is missing', () => {
    const itemsWithoutDates = [
      { _id: '99', name: 'No Dates Item', uniqueName: '/Lotus/NoDates', image: '', type: 'Mod', likes: 0, reviews: [] },
    ];
    const inventory = [
      { item: 'No Dates Item', uniqueName: '/Lotus/NoDates', credits: 10000, ducats: 50 },
    ];
    const result = matchInventoryItems(inventory, itemsWithoutDates);
    expect(result[0].isNew).toBe(false);
  });

  it('does not mark permanent Baro item as new even with one offering date', () => {
    const permanentItems = [
      { _id: '10', name: 'Void Surplus', uniqueName: '/Lotus/VoidSurplus', image: '', type: 'Resource', likes: 0, reviews: [], offeringDates: ['2026-02-20'] },
    ];
    const inventory = [
      { item: 'Void Surplus', uniqueName: '/Lotus/VoidSurplus', credits: 25000, ducats: 0 },
    ];
    const result = matchInventoryItems(inventory, permanentItems);
    expect(result[0].isNew).toBe(false);
  });
});

describe('hasSameItemData', () => {
  const base = [{ id: '1', name: 'A', wikiImageLink: '', cdnImageLink: 'a.png', offeringDates: ['2026-12-25'], likes: 1 }];
  const withChange = (change) => [{ ...base[0], ...change }];

  it('is false when an image, name, offering date or the item count changes', () => {
    expect(hasSameItemData(base, withChange({ wikiImageLink: 'w.png' }))).toBe(false);
    expect(hasSameItemData(base, withChange({ cdnImageLink: 'b.png' }))).toBe(false);
    expect(hasSameItemData(base, withChange({ name: 'B' }))).toBe(false);
    expect(hasSameItemData(base, withChange({ offeringDates: ['2026-12-11', '2026-12-25'] }))).toBe(false);
    expect(hasSameItemData(base, [])).toBe(false);
  });

  it('ignores likes, which are synced into the inventory separately', () => {
    expect(hasSameItemData(base, withChange({ likes: 2 }))).toBe(true);
  });
});
