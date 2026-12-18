import { types as sdkTypes } from '../../util/sdkLoader';
import { createTransaction, createUser, createListing } from '../../util/testData';
import { getProcess } from '../../transactions/transaction';

import reducer, { makeTransitionThunk } from './TransactionPage.duck';

jest.mock('../../util/log');

const { UUID } = sdkTypes;
const { transitions } = getProcess('default-booking');
const txId = new UUID('tx-booking');

const makeTransition = async (transitionName, show) => {
  const transaction = createTransaction({
    id: 'tx-booking',
    processName: 'default-booking',
    lastTransition: transitions.ACCEPT,
    customer: createUser('customer'),
    provider: createUser('provider'),
    listing: createListing('listing'),
  });
  const state = {
    TransactionPage: { transitionInProgress: null },
    marketplaceData: { entities: { transaction: { 'tx-booking': transaction } } },
  };
  const error = Object.assign(new Error('Conflict'), { status: 409 });
  const sdk = { transactions: { transition: jest.fn(() => Promise.reject(error)), show } };
  const dispatch = jest.fn();
  const result = await makeTransitionThunk({ txId, transitionName, params: {} })(
    dispatch,
    () => state,
    sdk
  );
  return { result, dispatched: dispatch.mock.calls.map(([action]) => action) };
};

describe('TransactionPage.duck makeTransition (beaway)', () => {
  const response = { data: { data: { id: txId, type: 'transaction', attributes: {} } } };

  it('reloads the transaction when the customer-cancel fails', async () => {
    const show = jest.fn(() => Promise.resolve(response));
    const { result, dispatched } = await makeTransition(transitions.CUSTOMER_CANCEL, show);
    expect(show).toHaveBeenCalledWith({ id: txId }, { expand: true });
    expect(JSON.stringify(dispatched)).toContain('marketplaceData/');
    expect(result.type).toEqual('TransactionPage/makeTransition/rejected');
    expect(result.payload.status).toEqual(409);
    expect(reducer(undefined, result).transitionError.status).toEqual(409);
  });

  it('still reports the cancel error when reloading fails too', async () => {
    const show = jest.fn(() => Promise.reject(new Error('Network error')));
    const { result } = await makeTransition(transitions.CUSTOMER_CANCEL, show);
    expect(result.payload.status).toEqual(409);
  });

  it('does not reload after other failed transitions', async () => {
    const show = jest.fn();
    const { result } = await makeTransition(transitions.CUSTOMER_WITHDRAW_REQUEST, show);
    expect(show).not.toHaveBeenCalled();
    expect(result.payload.status).toEqual(409);
  });
});
