import { z } from 'zod';

// Standard Indian Vehicle Registration (e.g. MH 12 AB 4567, DL01CAB9999)
export const INDIAN_REG_REGEX = /^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{4}$/;

// Bharat (BH) Series Registration (e.g. 22 BH 1234 AB)
export const INDIAN_BH_REG_REGEX = /^[0-9]{2}BH[0-9]{4}[A-Z]{1,2}$/;

// Indian PAN: 5 letters, 4 digits, 1 letter (e.g. ABCDE1234F)
export const INDIAN_PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;

// Indian Aadhaar: 12 digits (not starting with 0 or 1)
export const INDIAN_AADHAAR_REGEX = /^[2-9]{1}[0-9]{11}$/;

// Indian GSTIN: 15 characters
export const INDIAN_GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

// Indian 10-digit mobile number (optional +91 prefix)
export const INDIAN_PHONE_REGEX = /^(\+91[\-\s]?)?[6-9]\d{9}$/;

export const indianRegSchema = z
  .string()
  .trim()
  .transform((v) => v.toUpperCase().replace(/[\s-]/g, ''))
  .refine((v) => INDIAN_REG_REGEX.test(v) || INDIAN_BH_REG_REGEX.test(v), {
    message: 'Invalid registration number (e.g. MH 12 AB 4567 or 22 BH 1234 AB)',
  });

export const indianPhoneSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, ''))
  .refine((v) => INDIAN_PHONE_REGEX.test(v), {
    message: 'Invalid 10-digit Indian mobile number',
  });

export const indianPanSchema = z
  .string()
  .trim()
  .transform((v) => v.toUpperCase())
  .refine((v) => v === '' || INDIAN_PAN_REGEX.test(v), {
    message: 'Invalid PAN format (e.g. ABCDE1234F)',
  });

export const indianAadhaarSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, ''))
  .refine((v) => v === '' || INDIAN_AADHAAR_REGEX.test(v), {
    message: 'Invalid 12-digit Aadhaar number',
  });

export const indianGstinSchema = z
  .string()
  .trim()
  .transform((v) => v.toUpperCase())
  .refine((v) => v === '' || INDIAN_GSTIN_REGEX.test(v), {
    message: 'Invalid 15-character GSTIN',
  });

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Invalid email address');

export const positiveMoneySchema = z
  .number({ invalid_type_error: 'Amount must be a number' })
  .nonnegative('Amount cannot be negative')
  .max(999999999999.99, 'Amount exceeds NUMERIC(14,2) limit');

export const strictlyPositiveMoneySchema = z
  .number({ invalid_type_error: 'Amount must be a number' })
  .positive('Amount must be greater than 0')
  .max(999999999999.99, 'Amount exceeds NUMERIC(14,2) limit');

export const paymentModeWithBankSchema = z
  .object({
    paymentMode: z.enum(['Cash', 'Cheque']),
    bankName: z.string().trim().optional().nullable(),
  })
  .superRefine((val, ctx) => {
    if (val.paymentMode === 'Cheque' && (!val.bankName || val.bankName.trim().length < 2)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['bankName'],
        message: 'Bank name is required when payment mode is Cheque',
      });
    }
  });

export const MARGIN_GST_RATE = 18;
export const MARGIN_GST_DIVISOR = 118;
