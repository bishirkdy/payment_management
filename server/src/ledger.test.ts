import { describe, expect, it } from 'vitest';
import { balances } from './ledger.js';

describe('V212 in-hand balances', () => {
  it('counts receipt, expense, cash-to-voucher conversion and handover once', () => {
    expect(balances([
      { direction: 'Receive', cashPaise: 100000, voucherPaise: 20000 },
      { direction: 'Pay', cashPaise: 15000, voucherPaise: 5000 },
    ], [{ type: 'Conversion', amountPaise: 30000 }], [{ cashPaise: 25000, voucherPaise: 10000 }]))
      .toEqual({ cashPaise: 30000, voucherPaise: 35000, handOverPaise: 65000 });
  });
  it('ignores reversed entries and preserves legacy incoming cash', () => {
    expect(balances([{ method: 'Cash', amountPaise: 10000 }, { cashPaise: 8000, reversedAt: new Date() }], [])).toEqual({ cashPaise: 10000, voucherPaise: 0, handOverPaise: 10000 });
  });
});
