import { MARGIN_GST_DIVISOR, MARGIN_GST_RATE } from '@motorledger/shared';

export function toPaise(amount: number | string): number {
  const num = typeof amount === 'string' ? Number(amount) : amount;
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

export function fromPaise(paise: number): number {
  return Math.round(paise) / 100;
}

export function roundMoney(amount: number | string): number {
  return fromPaise(toPaise(amount));
}

export function sumMoney(values: Array<number | string>): number {
  const totalPaise = values.reduce<number>((acc, val) => acc + toPaise(val), 0);
  return fromPaise(totalPaise);
}

/**
 * Indian Used Car Margin Scheme GST (18/118 on positive margin = Selling Price - Purchase Price).
 */
export function computeMarginGst(sellingPrice: number, purchasePrice: number): {
  grossMargin: number;
  gstAmount: number;
  taxableMargin: number;
} {
  const marginPaise = Math.max(0, toPaise(sellingPrice) - toPaise(purchasePrice));
  const gstPaise = Math.round((marginPaise * MARGIN_GST_RATE) / MARGIN_GST_DIVISOR);
  const taxablePaise = marginPaise - gstPaise;
  return {
    grossMargin: fromPaise(marginPaise),
    gstAmount: fromPaise(gstPaise),
    taxableMargin: fromPaise(taxablePaise),
  };
}
