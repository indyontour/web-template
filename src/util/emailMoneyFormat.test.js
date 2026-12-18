import fs from 'fs';
import path from 'path';
import IntlMessageFormat from 'intl-messageformat';

import { createIntl } from './reactIntl';
import { types as sdkTypes } from './sdkLoader';
import { formatMoney } from './currency';

const { Money } = sdkTypes;

const processDir = path.resolve(__dirname, '../../ext/transaction-processes/default-booking');
const templatesDir = path.join(processDir, 'templates');
const readTemplate = name =>
  fs.readFileSync(path.join(templatesDir, name, `${name}-html.html`), 'utf8');

// The number helper of Sharetribe's email templates
const number = (amount, maxFractionDigits) =>
  new Intl.NumberFormat('en-US', { maximumFractionDigits: maxFractionDigits }).format(amount);

// Amounts are written as: {{#eq (0 decimals) (2 decimals)}}whole baht{{else}}with satang{{/eq}}
const amountBlock = /\{\{#eq \(number (\S+) max-fraction-digits=0\) \(number \1 max-fraction-digits=2\)\}\}(.*?)\{\{else\}\}(.*?)\{\{\/eq\}\}/g;

const getAmountFormatters = html =>
  [...html.matchAll(amountBlock)].map(([, , whole, withSatang]) => (amount, currency) => {
    const helperCall = number(amount, 0) === number(amount, 2) ? whole : withSatang;
    const text = helperCall.match(/"([^"]*\{amount[^"]*)"/)[1];
    return new IntlMessageFormat(text, 'en-US').format({ amount, currency });
  });

const intl = createIntl({ locale: 'en-US', messages: {} });

describe.each([
  ['booking-new-request', 1],
  ['booking-accepted-request', 2],
  ['booking-operator-cancelled-to-customer', 1],
  ['booking-operator-cancelled-to-provider', 1],
])('Money in %s', (name, blockCount) => {
  const html = readTemplate(name);
  const formatters = getAmountFormatters(html);

  it('formats every amount in the same way', () => {
    expect(formatters).toHaveLength(blockCount);
    expect(html).toContain('{{> format-money money=payin-total}}');
    // No amounts are formatted outside of the blocks checked below
    expect(html.replace(amountBlock, '')).not.toContain('{amount');
  });

  it.each([
    [750000, '฿7,500'],
    [750050, '฿7,500.50'],
    [750025, '฿7,500.25'],
    [99, '฿0.99'],
    [100000000, '฿1,000,000'],
  ])('shows baht like the web app: %s satang', (satang, expected) => {
    expect(formatMoney(intl, new Money(satang, 'THB'))).toEqual(expected);
    formatters.forEach(format => expect(format(satang / 100, 'THB')).toContain(expected));
    formatters.forEach(format => expect(format(satang / 100, 'THB')).not.toContain('THB'));
  });

  it('does not add decimals to whole baht', () => {
    formatters.forEach(format => expect(format(7500, 'THB')).not.toContain('7,500.'));
  });

  it('shows the code and decimals for other currencies', () => {
    formatters.forEach(format => expect(format(7500, 'USD')).toContain('USD 7,500.00'));
    formatters.forEach(format => expect(format(7500.5, 'USD')).toContain('USD 7,500.50'));
  });
});

describe('Booking emails: wording', () => {
  it('tells the traveler about the cancellation window', () => {
    expect(readTemplate('booking-accepted-request')).toContain(
      'You can cancel up to 12 hours before departure. After that, please contact your host.'
    );
  });

  it('has no "View order details" left', () => {
    fs.readdirSync(templatesDir).forEach(name => {
      expect(readTemplate(name)).not.toContain('View order details');
    });
  });
});

describe('default-booking process: cancelling', () => {
  const processEdn = fs.readFileSync(path.join(processDir, 'process.edn'), 'utf8');
  const notifications = [
    ...processEdn.matchAll(
      /:on :(transition\/[\w-]+),\s+:to :actor\.role\/(\w+),\s+:template :([\w-]+)/g
    ),
  ].map(([, on, to, template]) => ({ on, to, template }));

  it('lets the host cancel after the 12-hour window', () => {
    expect(processEdn).toMatch(
      /:name :transition\/provider-cancel-after-window,\s+:actor :actor\.role\/provider,\s+:actions \[\{:name :action\/cancel-booking\}\],\s+:from :state\/cancellation-closed,\s+:to :state\/cancelled/
    );
    expect(notifications).toContainEqual({
      on: 'transition/provider-cancel-after-window',
      to: 'customer',
      template: 'booking-cancelled-by-provider',
    });
  });

  it.each(['transition/cancel', 'transition/operator-cancel-after-window'])(
    'emails the traveler and the host after %s',
    on => {
      expect(notifications.filter(n => n.on === on)).toEqual([
        { on, to: 'customer', template: 'booking-operator-cancelled-to-customer' },
        { on, to: 'provider', template: 'booking-operator-cancelled-to-provider' },
      ]);
    }
  );

  it.each([['customer', 'order'], ['provider', 'sale']])(
    'links the %s to their booking page',
    (role, page) => {
      const html = readTemplate(`booking-operator-cancelled-to-${role}`);
      expect(html).toContain('"View your booking"');
      expect(html).toContain(`/${page}/{{url-encode id}}/`);
    }
  );

  it('has both files for every template', () => {
    notifications.forEach(({ template }) => {
      ['html.html', 'subject.txt'].forEach(suffix => {
        const file = path.join(templatesDir, template, `${template}-${suffix}`);
        expect(fs.existsSync(file)).toBe(true);
      });
    });
  });
});
