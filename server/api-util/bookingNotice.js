// beaway: the same value the booking form uses (MIN_NOTICE_HOURS in booking.shared.js).
const { minNoticeHours: MIN_NOTICE_HOURS } = require('../../src/config/bookingNotice.json');

const BOOKING_NOTICE_TOO_SHORT = 'booking-notice-too-short';
const HOUR_IN_MS = 60 * 60 * 1000;

/**
 * beaway: throw an error if the booking starts less than MIN_NOTICE_HOURS from now.
 * The booking form already hides these departures, but a page left open, a wrong clock or
 * a direct API call could still ask for one.
 * Requests without a booking start (e.g. other transaction processes) are let through.
 *
 * @param {Object} bodyParams body params for the Marketplace API call
 * @param {Date} [now] defaults to the server's current time
 */
const assertBookingNotice = (bodyParams, now = new Date()) => {
  const bookingStart = bodyParams?.params?.bookingStart;
  if (!bookingStart) {
    return;
  }

  const noticeInMs = new Date(bookingStart).getTime() - now.getTime();
  if (noticeInMs < MIN_NOTICE_HOURS * HOUR_IN_MS) {
    const message = `This trip departs in less than ${MIN_NOTICE_HOURS} hours and can no longer be booked.`;
    const error = new Error(message);
    error.status = 400;
    error.statusText = message;
    // The same shape as Marketplace API errors, so the client can recognize the code
    error.data = { errors: [{ status: 400, code: BOOKING_NOTICE_TOO_SHORT, title: message }] };
    throw error;
  }
};

module.exports = { MIN_NOTICE_HOURS, BOOKING_NOTICE_TOO_SHORT, assertBookingNotice };
