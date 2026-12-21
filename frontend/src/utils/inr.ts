export function formatInr(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return '—';
  }
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatCompactInr(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1_00_00_000) return `${sign}₹${(abs / 1_00_00_000).toFixed(2)}Cr`;
  if (abs >= 1_00_000) return `${sign}₹${(abs / 1_00_000).toFixed(2)}L`;
  if (abs >= 1_000) return `${sign}₹${(abs / 1_000).toFixed(1)}k`;
  return `${sign}₹${abs.toFixed(0)}`;
}

export function computeMarginGst18(sellingPrice: number, purchasePrice: number) {
  const grossMargin = Math.max(0, sellingPrice - purchasePrice);
  const gstAmount = Math.round(((grossMargin * 18) / 118) * 100) / 100;
  return {
    grossMargin,
    gstAmount,
    taxableMargin: Math.round((grossMargin - gstAmount) * 100) / 100,
  };
}
