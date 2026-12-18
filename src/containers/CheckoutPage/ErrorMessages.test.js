import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import enMessages from '../../translations/en.json';

import { getErrorMessages } from './ErrorMessages';

const { screen } = testingLibrary;

describe('CheckoutPage error messages (beaway)', () => {
  const error = { status: 400, apiErrors: [{ status: 400, code: 'booking-notice-too-short' }] };
  const text = 'This trip departs in less than 24 hours and can no longer be booked.';

  it.each([
    ['initiateOrderErrorMessage', [false, error, false, null, null]],
    ['speculateErrorMessage', [false, null, false, null, error]],
  ])('shows that the trip departs too soon: %s', (name, args) => {
    const messages = getErrorMessages(...args, 'listing link');
    render(<div>{messages[name]}</div>, { messages: enMessages });
    expect(screen.getByText(text)).toBeInTheDocument();
  });
});
