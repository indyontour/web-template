import { createTransaction, createUser, createListing, fakeIntl } from '../../util/testData';
import { getProcess } from '../../transactions/transaction';
import enMessages from '../../translations/en.json';

import { getStateData } from './TransactionPage.stateData';

const process = getProcess('default-booking');
const { transitions } = process;

const getBookingStateData = (lastTransition, transactionRole, options = {}) => {
  const { customer = createUser('customer'), ...params } = options;
  const transaction = createTransaction({
    id: 'tx-booking',
    processName: 'default-booking',
    lastTransition,
    customer,
    provider: createUser('provider'),
    listing: createListing('listing'),
  });
  return getStateData(
    {
      transaction,
      transactionRole,
      intl: fakeIntl,
      transitionInProgress: null,
      transitionError: null,
      onTransition: () => {},
      sendReviewInProgress: false,
      sendReviewError: null,
      onOpenReviewModal: () => {},
      ...params,
    },
    process
  );
};

describe('TransactionPage state data for default-booking (beaway)', () => {
  it('shows a "Withdraw request" button to the traveler while the request is pending', () => {
    const stateData = getBookingStateData(transitions.REQUEST_PAYMENT, 'customer');
    expect(stateData.processState).toEqual('preauthorized');
    expect(stateData.showActionButtons).toBe(true);
    expect(stateData.secondaryButtonProps.buttonText).toEqual(
      'TransactionPage.default-booking.customer.transition-customer-withdraw-request.actionButton'
    );
    expect(stateData.primaryButtonProps).toBeUndefined();
  });

  it('still shows Accept and Decline to the host while the request is pending', () => {
    const stateData = getBookingStateData(transitions.REQUEST_PAYMENT, 'provider');
    expect(stateData.primaryButtonProps.buttonText).toContain('transition-accept');
    expect(stateData.secondaryButtonProps.buttonText).toContain('transition-decline');
  });

  it('shows no action buttons after the traveler withdrew the request', () => {
    const stateData = getBookingStateData(transitions.CUSTOMER_WITHDRAW_REQUEST, 'customer');
    expect(stateData.processState).toEqual('withdrawn');
    expect(stateData.showActionButtons).toBeFalsy();
  });

  it.each([['customer', 'transition-customer-cancel'], ['provider', 'transition-provider-cancel']])(
    'shows "Cancel booking" to the %s while an accepted booking can be cancelled',
    (role, key) => {
      const stateData = getBookingStateData(transitions.ACCEPT, role);
      expect(stateData.processState).toEqual('accepted');
      expect(stateData.showActionButtons).toBe(true);
      expect(stateData.secondaryButtonProps.buttonText).toEqual(
        `TransactionPage.default-booking.${role}.${key}.actionButton`
      );
    }
  );

  it('shows no cancel button to the traveler less than 12 hours before departure', () => {
    const stateData = getBookingStateData(transitions.CLOSE_CANCELLATION, 'customer');
    expect(stateData.processState).toEqual('cancellation-closed');
    expect(stateData.showActionButtons).toBeFalsy();
    expect(stateData.primaryButtonProps).toBeUndefined();
    expect(stateData.secondaryButtonProps).toBeUndefined();
    expect(stateData.showExtraInfo).toBe(true);
  });

  it('shows bookings the host cancelled after the window as canceled', () => {
    const stateData = getBookingStateData(transitions.PROVIDER_CANCEL_AFTER_WINDOW, 'customer');
    expect(stateData.processState).toEqual('canceled');
  });

  it('tells the traveler why cancelling failed when the window closed meanwhile', () => {
    const formatMessage = jest.fn(({ id }) => id);
    const stateData = getBookingStateData(transitions.CLOSE_CANCELLATION, 'customer', {
      transitionError: { type: 'error', name: 'Error' },
      intl: { ...fakeIntl, formatMessage },
    });
    const id = 'TransactionPage.default-booking.customer.cancellation-closed.cancelFailed';
    expect(stateData.showActionButtons).toBe(true);
    expect(stateData.secondaryButtonProps).toBeUndefined();
    expect(stateData.actionErrorText).toEqual(id);
    expect(formatMessage).toHaveBeenCalledWith({ id }, { providerName: 'provider display name' });
  });

  it('lets the host cancel after the window, once they confirm', () => {
    const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false);
    const onTransition = jest.fn();
    const stateData = getBookingStateData(transitions.CLOSE_CANCELLATION, 'provider', {
      onTransition,
    });
    expect(stateData.showActionButtons).toBe(true);

    // Nothing happens until the host confirms
    stateData.secondaryButtonProps.onAction();
    expect(confirm).toHaveBeenCalledWith(
      'TransactionPage.default-booking.provider.cancelBooking.confirm'
    );
    expect(onTransition).not.toHaveBeenCalled();

    confirm.mockReturnValue(true);
    stateData.secondaryButtonProps.onAction();
    expect(onTransition).toHaveBeenCalledTimes(1);
    confirm.mockRestore();
  });

  it('names the host cancel action and says that the traveler will be notified', () => {
    const provider = 'TransactionPage.default-booking.provider';
    ['transition-provider-cancel', 'transition-provider-cancel-after-window'].forEach(key => {
      expect(enMessages[`${provider}.${key}.actionButton`]).toEqual(
        'Cancel this trip for the traveler'
      );
    });
    expect(enMessages[`${provider}.cancelBooking.confirm`]).toContain(
      'The traveler will be notified'
    );
  });

  it('hides Accept and Decline from the host only when the traveler is banned', () => {
    const banned = createUser('customer');
    banned.attributes.banned = true;
    const stateData = getBookingStateData(transitions.REQUEST_PAYMENT, 'provider', {
      customer: banned,
    });
    expect(stateData.primaryButtonProps).toBeNull();
    expect(stateData.secondaryButtonProps).toBeNull();
  });

  it.each([
    ['CUSTOMER_CANCEL', 'The booking was cancelled by the traveler.'],
    ['PROVIDER_CANCEL', 'The booking was cancelled by the host.'],
    ['PROVIDER_CANCEL_AFTER_WINDOW', 'The booking was cancelled by the host.'],
    ['CANCEL', 'The booking was cancelled by the operator.'],
    ['OPERATOR_CANCEL_AFTER_WINDOW', 'The booking was cancelled by the operator.'],
  ])('says in the activity feed who cancelled: %s', (name, text) => {
    const { transitionMessages } = getBookingStateData(transitions[name], 'customer');
    const message = transitionMessages.find(m => m.transition === transitions[name]);
    expect(enMessages[message.translationId]).toEqual(text);
  });
});
