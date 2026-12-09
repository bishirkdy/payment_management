export const categories = ['General', 'Nercha', 'Yatheem', 'Box'] as const;
export type Category = typeof categories[number];
export function serials(prefix: string, start: number, count: number, numbering: 'PairedAB' | 'Single') {
  if (!Number.isSafeInteger(start) || start < 0 || !Number.isInteger(count) || count < 1 || count > 500) throw new Error('Invalid serial start or count');
  return numbering === 'PairedAB'
    ? Array.from({ length: Math.ceil(count / 2) }, (_, i) => [`${prefix}${start + i}A`, `${prefix}${start + i}B`]).flat()
    : Array.from({ length: count }, (_, i) => `${prefix}${start + i}`);
}
export function calculateBill(items: { type: Category; amountPaise: number; collectionMode: string }[], salary: Record<string, number | undefined>, mode: string) {
  let allowanceUsed = false;
  const categoryRows = categories.map(category => {
    const collectedPaise = items.filter(i => i.type === category && i.collectionMode !== 'Skip').reduce((sum, i) => sum + i.amountPaise, 0);
    const rateBps = mode === 'Commission' ? (salary[category.toLowerCase()] ?? 0) : 0;
    const commissionPaise = Math.round(collectedPaise * rateBps / 10000);
    const allowancePaise = mode === 'Commission' && collectedPaise > 0 && !allowanceUsed ? (salary.allowancePaise ?? 0) : 0;
    if (allowancePaise || (mode === 'Commission' && collectedPaise > 0)) allowanceUsed = true;
    return { category, collectedPaise, rateBps, commissionPaise, allowancePaise, netAfterCommissionPaise: collectedPaise - commissionPaise, netPaise: collectedPaise - commissionPaise - allowancePaise };
  });
  return { categoryRows, collectedPaise: categoryRows.reduce((s, r) => s + r.collectedPaise, 0), netAmountPaise: categoryRows.reduce((s, r) => s + r.netPaise, 0) };
}

/** Debt is determined solely by the current bill, before and after allowance is cut. */
export function settleFieldBill(netPaise: number, allowancePaise: number, bankPaise: number, advancePaise: number, cashPaise: number) {
  if (![netPaise, allowancePaise, bankPaise, advancePaise, cashPaise].every(n => Number.isSafeInteger(n) && n >= 0)) throw new Error('Invalid settlement amount');
  if (bankPaise + advancePaise > netPaise) throw new Error('Bank and advance cannot exceed net amount');
  const initialRequiredPaise = netPaise - bankPaise - advancePaise;
  const allowanceCutPaise = cashPaise < initialRequiredPaise ? allowancePaise : 0;
  const finalNetPaise = netPaise + allowanceCutPaise;
  const currentDebtPaise = Math.max(0, finalNetPaise - bankPaise - advancePaise - cashPaise);
  return { initialRequiredPaise, allowanceCutPaise, finalNetPaise, currentDebtPaise,
    categoryCode: currentDebtPaise ? 'CX' : 'Uncategorized' };
}

export function overdueDays(issueDate: string | null | undefined, billDate: string, group: 'G1' | 'G2', extensionDays = 0) {
  const days = (Date.parse(`${billDate}T00:00:00Z`) - Date.parse(`${issueDate || ''}T00:00:00Z`)) / 86400000;
  return Number.isFinite(days) ? Math.max(0, days - (group === 'G2' ? 70 : 40) - extensionDays) : 0;
}

/** V252 bands: collection per period, expressed in integer paise. */
export function periodCategory(totalPaise: number, period: 1 | 2, bad: boolean) {
  const annualizedPaise = totalPaise / period;
  if (annualizedPaise <= 35000 * 100) return 'UN';
  if (bad) return 'CX';
  if (annualizedPaise > 100000 * 100) return 'C1';
  if (annualizedPaise > 80000 * 100) return 'C2';
  if (annualizedPaise > 60000 * 100) return 'C3';
  if (annualizedPaise > 40000 * 100) return 'C4';
  return 'C5';
}
