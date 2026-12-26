/**
 * Tests for the image shown on an ItemCard.
 */
import React from 'react';
import { Image } from 'react-native';
import { render, fireEvent } from '@testing-library/react-native';
import ItemCard from '../../components/items/ItemCard';

jest.mock('../../contexts/WishlistContext', () => ({
  useWishlist: () => ({ toggleWishlist: jest.fn(), isInWishlist: () => false }),
}));
jest.mock('../../contexts/AllItemsContext', () => ({
  useAllItems: () => ({ updateItemWishlistCount: jest.fn() }),
}));
jest.mock('../../contexts/InventoryContext', () => ({
  useInventory: () => ({ updateItemWishlistCount: jest.fn(), items: [], isHere: false }),
}));
jest.mock('../../contexts/UserActionsContext', () => ({
  useUserActions: () => ({
    hasLiked: () => false, hasReviewed: () => false, isOwned: () => false, markOwned: jest.fn(),
  }),
}));

const WIKI = 'https://wiki.warframe.com/images/a.png';
const CDN = 'https://cdn.warframestat.us/img/a.png';
const makeItem = (images) => ({
  id: '1', name: 'Blueprint', type: 'Components', creditPrice: 25000, ducatPrice: 100, ...images,
});
const itemImage = (view) => view.UNSAFE_queryAllByType(Image).find((i) => i.props.source?.uri);
const shownUri = (view) => itemImage(view)?.props.source.uri;
const onPress = jest.fn();

describe('ItemCard image', () => {
  it('shows the wiki image when there is one', () => {
    const view = render(<ItemCard item={makeItem({ wikiImageLink: WIKI, cdnImageLink: CDN })} onPress={onPress} />);
    expect(shownUri(view)).toBe(WIKI);
  });

  it.each([
    ['empty', ''],
    ['the old placeholder from an existing cache', 'https://via.placeholder.com/150'],
    ['an unresolved mod image', 'temp:modImage'],
  ])('shows the CDN image when the wiki image is %s', (_, wikiImageLink) => {
    const view = render(<ItemCard item={makeItem({ wikiImageLink, cdnImageLink: CDN })} onPress={onPress} />);
    expect(shownUri(view)).toBe(CDN);
  });

  it('falls back to the CDN image, then to the icon, as each fails to load', () => {
    const view = render(<ItemCard item={makeItem({ wikiImageLink: WIKI, cdnImageLink: CDN })} onPress={onPress} />);
    fireEvent(itemImage(view), 'error');
    expect(shownUri(view)).toBe(CDN);
    fireEvent(itemImage(view), 'error');
    expect(itemImage(view)).toBeUndefined();
  });

  it('picks up an image that becomes available later', () => {
    const view = render(<ItemCard item={makeItem({ wikiImageLink: '', cdnImageLink: '' })} onPress={onPress} />);
    expect(itemImage(view)).toBeUndefined();
    view.rerender(<ItemCard item={makeItem({ wikiImageLink: WIKI, cdnImageLink: '' })} onPress={onPress} />);
    expect(shownUri(view)).toBe(WIKI);
  });
});
