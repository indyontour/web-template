jest.mock('./sdk', () => ({
  ...jest.requireActual('./sdk'),
  createCookieTokenStore: jest.fn(),
  getSdk: jest.fn(),
  getTrustedSdk: jest.fn(),
  fetchCommission: jest.fn(),
}));
jest.mock('./lineItems', () => ({ transactionLineItems: () => [] }));

const { getSdk, getTrustedSdk, fetchCommission } = require('./sdk');
const {
  MIN_NOTICE_HOURS,
  BOOKING_NOTICE_TOO_SHORT,
  assertBookingNotice,
} = require('./bookingNotice');
const initiatePrivileged = require('../api/initiate-privileged');
const transitionPrivileged = require('../api/transition-privileged');

const MINUTE = 60 * 1000;
const now = new Date('2026-12-18T03:00:00.000Z');
const minutesFromNow = minutes => new Date(now.getTime() + minutes * MINUTE);
const noticeInMinutes = MIN_NOTICE_HOURS * 60;
const paramsWithStart = bookingStart => ({ params: { bookingStart } });
const errorText = 'This trip departs in less than 24 hours and can no longer be booked.';

describe('assertBookingNotice()', () => {
  it('rejects a trip that departs in 23h59m', () => {
    expect.assertions(4);
    try {
      assertBookingNotice(paramsWithStart(minutesFromNow(noticeInMinutes - 1)), now);
    } catch (e) {
      expect(e.message).toBe(errorText);
      expect(e.status).toBe(400);
      expect(e.statusText).toBe(errorText);
      expect(e.data.errors[0].code).toBe(BOOKING_NOTICE_TOO_SHORT);
    }
  });

  it('accepts a trip that departs in 24h01m, or in exactly 24h', () => {
    [1, 0].forEach(extra => {
      const params = paramsWithStart(minutesFromNow(noticeInMinutes + extra));
      expect(() => assertBookingNotice(params, now)).not.toThrow();
    });
  });

  it('ignores requests without a booking start', () => {
    expect(() => assertBookingNotice({ params: {} }, now)).not.toThrow();
    expect(() => assertBookingNotice(undefined, now)).not.toThrow();
  });
});

describe('24h notice in the privileged endpoints', () => {
  const listing = { id: { uuid: 'listing' }, attributes: { price: { currency: 'THB' } } };
  const apiCall = jest.fn();

  const callEndpoint = (endpoint, bodyParams, isSpeculative) =>
    new Promise(resolve => {
      const result = {};
      const res = {
        status: status => {
          result.status = status;
          return res;
        },
        set: () => res,
        json: body => {
          result.body = body;
          return res;
        },
        send: () => res,
        end: () => resolve(result),
      };
      endpoint({ body: { isSpeculative, orderData: {}, bodyParams } }, res);
    });

  beforeEach(() => {
    jest.useFakeTimers({ now, doNotFake: ['nextTick', 'setImmediate'] });
    apiCall.mockReset();
    apiCall.mockResolvedValue({ status: 200, statusText: 'OK', data: {} });
    const showTransaction = {
      data: {
        data: {
          attributes: { metadata: {}, transitions: [] },
          relationships: { listing: { data: { id: listing.id } } },
        },
        included: [listing],
      },
    };
    getSdk.mockReturnValue({
      listings: { show: () => Promise.resolve({ data: { data: listing } }) },
      transactions: { show: () => Promise.resolve(showTransaction) },
    });
    fetchCommission.mockResolvedValue({ data: { data: [] } });
    getTrustedSdk.mockResolvedValue({
      transactions: {
        initiate: apiCall,
        initiateSpeculative: apiCall,
        transition: apiCall,
        transitionSpeculative: apiCall,
      },
    });
  });
  afterEach(() => jest.useRealTimers());

  describe.each([
    ['initiate-privileged', initiatePrivileged, 'transition/request-payment'],
    ['transition-privileged', transitionPrivileged, 'transition/request-payment-after-inquiry'],
  ])('%s', (name, endpoint, transition) => {
    it.each([true, false])('rejects 23h59m (speculative: %s)', async isSpeculative => {
      const bodyParams = { transition, ...paramsWithStart(minutesFromNow(noticeInMinutes - 1)) };
      const { status, body } = await callEndpoint(endpoint, bodyParams, isSpeculative);
      expect(status).toBe(400);
      expect(body.statusText).toBe(errorText);
      expect(body.data.errors[0].code).toBe(BOOKING_NOTICE_TOO_SHORT);
      expect(apiCall).not.toHaveBeenCalled();
    });

    it('accepts 24h01m', async () => {
      const bodyParams = { transition, ...paramsWithStart(minutesFromNow(noticeInMinutes + 1)) };
      const { status } = await callEndpoint(endpoint, bodyParams, false);
      expect(status).toBe(200);
      expect(apiCall).toHaveBeenCalledTimes(1);
    });
  });
});
