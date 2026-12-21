import test from 'node:test';
import assert from 'node:assert/strict';
import {
  indianAadhaarSchema,
  indianGstinSchema,
  indianPanSchema,
  indianPhoneSchema,
  indianRegSchema,
  paymentModeWithBankSchema,
} from '@motorledger/shared';
import { computeMarginGst, fromPaise, toPaise } from '../utils/money';

test('Margin GST 18/118 computes accurately on positive margin and 0 on loss', () => {
  const res = computeMarginGst(800000, 682000);
  // Margin = 118,000 -> GST = 18,000 -> Taxable = 100,000
  assert.equal(res.grossMargin, 118000);
  assert.equal(res.gstAmount, 18000);
  assert.equal(res.taxableMargin, 100000);

  const loss = computeMarginGst(500000, 550000);
  assert.equal(loss.grossMargin, 0);
  assert.equal(loss.gstAmount, 0);
});

test('Custom closing GST and payment mode reconciliation in paise', () => {
  const agreedSellingPrice = 950000;
  const discount = 25000;
  const netSellingExclGst = agreedSellingPrice - discount; // 925,000
  const customAppliedGst = 18000;
  const grandTotal = netSellingExclGst + customAppliedGst;
  assert.equal(grandTotal, 943000);

  const token = 25000;
  const entries = [
    { mode: 'UPI', amount: 100000 },
    { mode: 'Bank Transfer', amount: 200000 },
  ];
  const loanAmount = 600000;
  const totalAllocatedPaise =
    toPaise(token) +
    entries.reduce((acc, e) => acc + toPaise(e.amount), 0) +
    toPaise(loanAmount);

  assert.equal(fromPaise(totalAllocatedPaise), netSellingExclGst);
});

test('Indian validators accept standard, BH-series, PAN, Aadhaar, GSTIN, mobile & Cheque bank rule', () => {
  assert.equal(indianRegSchema.parse('mh 12 ab 4567'), 'MH12AB4567');
  assert.equal(indianRegSchema.parse('22 BH 1234 AB'), '22BH1234AB');
  assert.throws(() => indianRegSchema.parse('INVALID123'));

  assert.equal(indianPanSchema.parse('abcde1234f'), 'ABCDE1234F');
  assert.throws(() => indianPanSchema.parse('12345ABCDE'));

  assert.equal(indianAadhaarSchema.parse('2345 6789 0123'), '234567890123');
  assert.throws(() => indianAadhaarSchema.parse('123456789012')); // cannot start with 1

  assert.equal(indianGstinSchema.parse('27aabcm1234f1z5'), '27AABCM1234F1Z5');
  assert.equal(indianPhoneSchema.parse('+91 9820011223'), '+91 9820011223');

  assert.throws(() =>
    paymentModeWithBankSchema.parse({ paymentMode: 'Cheque', bankName: '' })
  );
  assert.doesNotThrow(() =>
    paymentModeWithBankSchema.parse({ paymentMode: 'Cheque', bankName: 'HDFC Bank' })
  );
});
