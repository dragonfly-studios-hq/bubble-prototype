import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import SignIn from '@/app/(signed-out)/sign-in';

const mockRequestSignInLink = jest.fn();
jest.mock('@/auth/AuthProvider', () => ({ useAuth: () => ({ requestSignInLink: mockRequestSignInLink }) }));

beforeEach(() => mockRequestSignInLink.mockReset());

function submit(email: string) {
  fireEvent.changeText(screen.getByLabelText('Email address'), email);
  fireEvent.press(screen.getByRole('button', { name: 'Email me a sign-in link' }));
}

describe('SignIn', () => {
  it('rejects an invalid address without contacting the server', () => {
    render(<SignIn />);
    submit('not-an-email');
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid email address.');
    expect(mockRequestSignInLink).not.toHaveBeenCalled();
  });

  it('normalizes the address and confirms where the link went', async () => {
    mockRequestSignInLink.mockResolvedValue(undefined);
    render(<SignIn />);
    submit('  Ada@Example.TEST ');
    await waitFor(() => expect(screen.getByText('Check your email')).toBeTruthy());
    expect(mockRequestSignInLink).toHaveBeenCalledWith('ada@example.test');
    expect(screen.getByText(/ada@example\.test/)).toBeTruthy();
  });

  it('shows why a link could not be sent and keeps the form', async () => {
    mockRequestSignInLink.mockRejectedValue(new TypeError('Failed to fetch'));
    render(<SignIn />);
    submit('ada@example.test');
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/Could not reach bubbled/));
    expect(screen.getByLabelText('Email address')).toBeTruthy();
  });
});
