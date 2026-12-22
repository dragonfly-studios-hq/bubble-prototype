import { render, screen } from '@testing-library/react-native';

import Welcome from '@/app/index';

describe('Welcome', () => {
  it('shows the app name', () => {
    render(<Welcome />);
    expect(screen.getByRole('header')).toHaveTextContent('Bubble');
  });
});
