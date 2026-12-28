/* global jest */

// Tests have no graphics to draw with, so moving backdrops leave the plain page.
jest.mock('@/looks/Living', () => ({ Living: () => null }));
jest.mock('@/albums/Drift', () => ({ Drift: ({ children }) => children }));
jest.mock('@/bets/Press', () => ({ Press: () => null }));
