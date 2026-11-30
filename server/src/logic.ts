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
