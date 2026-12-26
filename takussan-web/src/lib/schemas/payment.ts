import { z } from 'zod';
import { msgValidation } from './messages';

/**
 * Invoice & payout form schemas — TCK-063.
 *
 * Mirrors Laravel validation in `InvoiceController::store` and
 * `PayoutController::store`.
 */

const isoDate = z
  .string()
  .trim()
  .min(1, msgValidation('common.dateRequired'))
  .regex(/^\d{4}-\d{2}-\d{2}$/, msgValidation('payment.dateInvalid'));

export const invoiceCurrencySchema = z
  .enum(['XOF', 'XAF', 'EUR', 'USD'])
  .default('XOF');

export const invoiceItemSchema = z.object({
  description: z
    .string({ error: msgValidation('payment.itemDescriptionRequired') })
    .trim()
    .min(1, msgValidation('payment.itemDescriptionRequired'))
    .max(500),
  quantity: z
    .number({ error: msgValidation('payment.quantityRequired') })
    .positive(msgValidation('payment.quantityPositive')),
  unit_price: z
    .number({ error: msgValidation('payment.unitPriceRequired') })
    .nonnegative(msgValidation('payment.unitPriceNonNegative')),
});

export type InvoiceItemFormValues = z.infer<typeof invoiceItemSchema>;

export const createInvoiceSchema = z
  .object({
    customer_id: z
      .number({ error: msgValidation('payment.customerRequired') })
      .int()
      .positive(msgValidation('payment.customerRequired')),
    invoiceable_type: z.enum(['lease', 'booking']).optional(),
    invoiceable_id: z
      .number()
      .int()
      .positive()
      .optional(),
    issue_date: isoDate,
    due_date: isoDate.optional().or(z.literal('').transform(() => undefined)),
    items: z
      .array(invoiceItemSchema)
      .min(1, msgValidation('payment.itemsMin')),
    tax_rate: z
      .number()
      .min(0, msgValidation('payment.taxMin'))
      .max(100, msgValidation('payment.taxMax'))
      .optional(),
    currency: invoiceCurrencySchema,
    notes: z.string().trim().max(5000).optional().or(z.literal('')),
  })
  .superRefine((data, ctx) => {
    const hasType = !!data.invoiceable_type;
    const hasId = !!data.invoiceable_id;
    if (hasType !== hasId) {
      ctx.addIssue({
        code: 'custom',
        path: ['invoiceable_id'],
        message: msgValidation('payment.invoiceableBoth'),
      });
    }
    if (data.due_date && data.issue_date && data.due_date < data.issue_date) {
      ctx.addIssue({
        code: 'custom',
        path: ['due_date'],
        message: msgValidation('payment.dueDateAfterIssue'),
      });
    }
  });

export type CreateInvoiceFormValues = z.infer<typeof createInvoiceSchema>;

// TCK-594 (ADR-0039 §1) — `createPayoutSchema` est supprimé : un reversement ne se saisit plus, il se
// prépare depuis les pièces (`CreatePayoutDialog`).

/** ADR-0158, point 8 — les moyens d'un règlement saisi à la main (pénalité, facture). */
export const MOYENS_DU_REGLEMENT = ['cash', 'bank_transfer', 'mobile_money', 'check', 'card'] as const;

export const reglementSchema = z.object({
  payment_method: z.enum(MOYENS_DU_REGLEMENT),
  paid_at: isoDate,
});

export type ReglementFormValues = z.infer<typeof reglementSchema>;
