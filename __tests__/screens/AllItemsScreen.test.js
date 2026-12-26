/**
 * A failed refresh used to replace the saved list with an error message that
 * could only be cleared by restarting the app.
 */
import React from 'react';
import { render, fireEvent, act } from '@testing-library/react-native';
import AllItemsScreen from '../../screens/AllItemsScreen';
import { useAllItems } from '../../contexts/AllItemsContext';

jest.mock('@react-navigation/native', () => ({ useScrollToTop: jest.fn() }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: ({ children }) => children }));
jest.mock('../../contexts/AllItemsContext', () => ({ useAllItems: jest.fn() }));
jest.mock('../../contexts/UserActionsContext', () => ({ useUserActions: () => ({ isOwned: () => false }) }));
jest.mock('../../utils/storage', () => ({
  storageHelpers: { getFilters: jest.fn().mockResolvedValue({}), setFilters: jest.fn() },
}));
jest.mock('../../utils/filterUtils', () => ({ applyAllFilters: (items) => items }));
jest.mock('../../components/items/ItemCard', () => {
  const { Text } = require('react-native');
  return ({ item }) => <Text>{item.name}</Text>;
});
jest.mock('../../components/search/CollapsibleSearchBar', () => ({ __esModule: true, default: () => null }));

const state = (extra) => ({ items: [], loading: false, refreshing: false, error: null, onRefresh: jest.fn(), ...extra });
const show = async (value) => {
  useAllItems.mockReturnValue(value);
  const screen = render(<AllItemsScreen navigation={{ navigate: jest.fn() }} />);
  await act(async () => {});
  return screen;
};

it('keeps showing the saved list when a refresh fails', async () => {
  const screen = await show(state({ items: [{ id: '1', name: 'Primed Flow' }], error: 'Network error' }));
  expect(screen.getByText('Primed Flow')).toBeTruthy();
  expect(screen.queryByText('Error loading items')).toBeNull();
});

it('offers to try again when there is no saved list', async () => {
  const value = state({ error: 'Network error' });
  const screen = await show(value);
  fireEvent.press(screen.getByText('Try again'));
  expect(value.onRefresh).toHaveBeenCalled();
});
