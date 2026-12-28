/* global jest */

// Tests have no graphics to draw with, so moving backdrops leave the plain page.
jest.mock('@/looks/Living', () => ({ Living: () => null }));
jest.mock('@/looks/Drift', () => ({ Drift: ({ children }) => children }));
jest.mock('@/bets/Press', () => ({ Press: () => null }));
jest.mock('react-native-maps', () => {
  const { View } = jest.requireActual('react-native');
  return { __esModule: true, default: View, Marker: View };
});
