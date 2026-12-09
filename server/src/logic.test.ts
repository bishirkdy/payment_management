import { describe, it, expect } from 'vitest';
import { serials, calculateBill, settleFieldBill, overdueDays, periodCategory } from './logic.js';
describe('numbering and accounting', () => {
  it('produces complete A/B pairs including the final odd pair', () => { expect(serials('Q', 100, 100, 'PairedAB')).toHaveLength(100); expect(serials('Q', 1, 5, 'PairedAB')).toEqual(['Q1A','Q1B','Q2A','Q2B','Q3A','Q3B']); });
  it('applies allowance once and removes all deductions for noncommission', () => {
    const items = [{ type: 'General' as const, amountPaise: 100000, collectionMode: 'Collected' }, { type: 'Nercha' as const, amountPaise: 50000, collectionMode: 'Collected' }];
    const salary = { general: 1000, nercha: 500, allowancePaise: 10000 };
    expect(calculateBill(items, salary, 'Commission').netAmountPaise).toBe(127500);
    expect(calculateBill(items, salary, 'Commission').categoryRows.filter(r => r.allowancePaise > 0)).toHaveLength(1);
    expect(calculateBill(items, salary, 'Non-Commission').netAmountPaise).toBe(150000);
  });
  it('blocks a one-paise current shortfall, cuts allowance once and ignores prior debt', () => {
    expect(settleFieldBill(100000, 5000, 20000, 0, 80000)).toMatchObject({ currentDebtPaise: 0, allowanceCutPaise: 0 });
    expect(settleFieldBill(100000, 5000, 20000, 0, 79999)).toMatchObject({ currentDebtPaise: 5001, allowanceCutPaise: 5000, finalNetPaise: 105000, categoryCode: 'CX' });
    expect(settleFieldBill(100000, 5000, 20000, 10000, 70000)).toMatchObject({ currentDebtPaise: 0, allowanceCutPaise: 0 });
  });
  it('uses 40/70-day periods and V252 per-period category bands', () => {
    expect(overdueDays('2026-12-01','2027-01-11','G1')).toBe(1);
    expect(overdueDays('2026-12-01','2027-01-11','G1',1)).toBe(0);
    expect(overdueDays('2026-12-01','2027-02-10','G2')).toBe(1);
    expect(periodCategory(11_000_000,1,false)).toBe('C1');
    expect(periodCategory(11_000_000,2,false)).toBe('C4');
    expect(periodCategory(11_000_000,1,true)).toBe('CX');
  });
});
