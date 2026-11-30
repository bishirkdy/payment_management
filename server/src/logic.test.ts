import { describe, it, expect } from 'vitest';
import { serials, calculateBill } from './logic.js';
describe('numbering and accounting', () => {
  it('produces complete A/B pairs including the final odd pair', () => { expect(serials('Q', 100, 100, 'PairedAB')).toHaveLength(100); expect(serials('Q', 1, 5, 'PairedAB')).toEqual(['Q1A','Q1B','Q2A','Q2B','Q3A','Q3B']); });
  it('applies allowance once and removes all deductions for noncommission', () => {
    const items = [{ type: 'General' as const, amountPaise: 100000, collectionMode: 'Collected' }, { type: 'Nercha' as const, amountPaise: 50000, collectionMode: 'Collected' }];
    const salary = { general: 1000, nercha: 500, allowancePaise: 10000 };
    expect(calculateBill(items, salary, 'Commission').netAmountPaise).toBe(127500);
    expect(calculateBill(items, salary, 'Commission').categoryRows.filter(r => r.allowancePaise > 0)).toHaveLength(1);
    expect(calculateBill(items, salary, 'Non-Commission').netAmountPaise).toBe(150000);
  });
});
