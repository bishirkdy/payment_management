export type MoneyEntry = { amountPaise?: number | null; cashPaise?: number | null; voucherPaise?: number | null; method?: string | null; direction?: string | null; type?: string | null; reversedAt?: Date | null };
export function balances(payments: MoneyEntry[], vouchers: MoneyEntry[], handovers: MoneyEntry[] = []) {
  let cashPaise = 0;
  let voucherPaise = 0;
  for (const p of payments) {
    if (p.reversedAt) continue;
    const sign = p.direction === 'Pay' ? -1 : 1;
    cashPaise += sign * (p.cashPaise == null ? (p.method === 'Cash' ? p.amountPaise || 0 : 0) : p.cashPaise);
    voucherPaise += sign * (p.voucherPaise || 0);
  }
  for (const v of vouchers) {
    if (v.reversedAt) continue;
    const amount = v.amountPaise || 0;
    if (v.type === 'Conversion') { cashPaise -= amount; voucherPaise += amount; }
    else voucherPaise += v.type === 'Payment' ? -amount : amount;
  }
  for (const h of handovers) {
    cashPaise -= h.cashPaise || 0;
    voucherPaise -= h.voucherPaise || 0;
  }
  return { cashPaise, voucherPaise, handOverPaise: cashPaise + voucherPaise };
}
