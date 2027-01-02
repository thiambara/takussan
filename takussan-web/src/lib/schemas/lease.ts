import { z } from 'zod';
import { optionalPhoneSchema } from './common';
import { msgValidation } from './messages';

/**
 * Lease-related schemas (TCK-044).
 *
 * Aligned with the Laravel Lease, LeasePayment and Guarantor models
 * (`docs/models-spec.md#14-lease-`, `#15-leasepayment-`, `#27-guarantor-`).
 */

const isoDate = z
  .string()
  .trim()
  .min(1, msgValidation('common.dateRequired'))
  .regex(/^\d{4}-\d{2}-\d{2}$/, msgValidation('common.dateInvalid'));

export const leaseTypeSchema = z.enum([
  'residential_rent',
  'commercial_rent',
  'seasonal_rent',
  'sale',
]);

export const paymentFrequencySchema = z.enum(['monthly', 'quarterly', 'yearly']);

/** ADR-0176 — ce qui est dû du mois d'entrée, dans l'ordre des choix à l'écran. */
export const MOIS_D_ENTREE = ['prorated', 'full', 'free'] as const;
export const entryMonthBillingSchema = z.enum(MOIS_D_ENTREE);

export const createLeaseSchema = z
  .object({
    property_id: z
      .number({ error: msgValidation('lease.propertyRequired') })
      .int()
      .positive(msgValidation('lease.propertyRequired')),
    tenant_id: z
      .number({ error: msgValidation('lease.tenantRequired') })
      .int()
      .positive(msgValidation('lease.tenantRequired')),
    // TCK-1372 (P114.05) — plus de `landlord_id` : `StoreLeaseRequest` ne le lit pas, et le service
    // recalcule le bailleur depuis le bien.
    agency_id: z.number().int().positive().optional(),
    // P48.03 (TCK-2352) — le bail tiré d'une candidature : l'API exige alors que `tenant_id` soit le
    // client de la réservation, et la passe à `completed`.
    booking_id: z.number().int().positive().optional(),
    type: leaseTypeSchema,
    start_date: isoDate,
    end_date: isoDate.optional().or(z.literal('').transform(() => undefined)),
    // TCK-2643 — positif NON exigé ici : une vente garde le loyer à 0 du formulaire, et
    // `.positive()` la refusait sans que l'écran (qui ne montre pas le loyer d'une vente) le dise.
    // Une location exige toujours un loyer positif (`superRefine`, `lease.monthlyRentRequired`).
    monthly_rent: z
      .number({ error: msgValidation('lease.rentRequired') })
      .nonnegative(msgValidation('lease.rentPositive'))
      .optional(),
    sale_price: z.number().positive().optional(),
    deposit_amount: z
      .number({ error: msgValidation('lease.depositRequired') })
      .nonnegative(msgValidation('lease.depositNonNegative')),
    payment_frequency: paymentFrequencySchema.default('monthly'),
    payment_day: z
      .number()
      .int()
      .min(1, msgValidation('lease.paymentDayInvalid'))
      .max(28, msgValidation('lease.paymentDayInvalid'))
      .optional(),
    entry_month_billing: entryMonthBillingSchema.optional(),
    terms: z.string().trim().max(5000).optional(),
    special_conditions: z.string().trim().max(5000).optional(),
    // TCK-2679 — les charges mensuelles, terme du bail. TCK-2643 — la pénalité de retard et
    // l'indemnité de départ anticipé dès la création, aux bornes de `StoreLeaseRequest`.
    monthly_charges: z.number().nonnegative(msgValidation('lease.chargesNonNegative')).optional(),
    late_fee_percent: z
      .number()
      .min(0, msgValidation('lease.lateFeePercentInvalid'))
      .max(50, msgValidation('lease.lateFeePercentInvalid'))
      .optional(),
    late_fee_grace_days: z
      .number()
      .int(msgValidation('lease.graceDaysInvalid'))
      .min(0, msgValidation('lease.graceDaysInvalid'))
      .max(30, msgValidation('lease.graceDaysInvalid'))
      .optional(),
    early_termination_penalty_months: z
      .number()
      .int(msgValidation('lease.earlyTerminationInvalid'))
      .min(0, msgValidation('lease.earlyTerminationInvalid'))
      .max(12, msgValidation('lease.earlyTerminationInvalid'))
      .optional(),
    // TCK-2912 — le préavis de départ dès la création, en jours, aux bornes de `StoreLeaseRequest`
    // (`NOTICE_PERIOD_DAYS_MIN`/`_MAX`, TCK-2906).
    notice_period_days: z
      .number()
      .int(msgValidation('lease.noticePeriodInvalid'))
      .min(1, msgValidation('lease.noticePeriodInvalid'))
      .max(365, msgValidation('lease.noticePeriodInvalid'))
      .optional(),
    // TCK-3626 (P304.04) — la commission de l'agence, que seul son personnel écrit ({@link createLeaseSchemaDuPersonnel}).
    commission_amount: z
      .number({ error: msgValidation('lease.commissionRequired') })
      .nonnegative(msgValidation('lease.commissionNonNegative'))
      .nullish(),
  })
  .superRefine((data, ctx) => {
    if (data.type === 'sale') {
      if (!data.sale_price || data.sale_price <= 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['sale_price'],
          message: msgValidation('lease.salePriceRequired'),
        });
      }
    } else {
      if (!data.monthly_rent || data.monthly_rent <= 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['monthly_rent'],
          message: msgValidation('lease.monthlyRentRequired'),
        });
      }
    }
    // TCK-4092 (P392.01) — « location saisonnière » et « fin indéterminée » ne se disent pas dans le même contrat.
    if (data.type === 'seasonal_rent' && !data.end_date) {
      ctx.addIssue({ code: 'custom', path: ['end_date'], message: msgValidation('lease.seasonalEndRequired') });
    }
    // Une vente n'a pas de fin : une date gardée d'une saisie de location ne la bloque pas, et ne part pas (ADR-0151 § 2).
    if (data.type !== 'sale' && data.start_date && data.end_date) {
      const s = new Date(data.start_date);
      const e = new Date(data.end_date);
      if (!Number.isNaN(s.getTime()) && !Number.isNaN(e.getTime()) && e <= s) {
        ctx.addIssue({
          code: 'custom',
          path: ['end_date'],
          message: msgValidation('common.endDateAfterStart'),
        });
      }
    }
  });

export type CreateLeaseFormValues = z.infer<typeof createLeaseSchema>;

/**
 * TCK-3626 (P304.04) — le personnel de l'agence dit toujours la commission, 0 compris : figée à l'activation, une
 * commission tue ne se rattrape plus.
 */
export const createLeaseSchemaDuPersonnel = createLeaseSchema.superRefine((data, ctx) => {
  if (data.commission_amount === undefined || data.commission_amount === null) {
    ctx.addIssue({ code: 'custom', path: ['commission_amount'], message: msgValidation('lease.commissionRequired') });
  }
});

/** TCK-3578 — les termes d'un brouillon que `PATCH /api/leases/{id}` admet (`UpdateLeaseRequest`) et que le contrat imprime. */
export const TERMES_MODIFIABLES = [
  'monthly_charges',
  'late_fee_percent',
  'late_fee_grace_days',
  'notice_period_days',
  'early_termination_penalty_months',
  'rent_review_max_pct',
  // TCK-3624 (P304.09, décision 184) — ces trois-là se figent dès l'envoi en signature.
  'deposit_amount',
  'payment_day',
  'entry_month_billing',
  'end_date',
  // TCK-3626 (P304.04) — le personnel seul, et jamais imprimée : la commission lie l'agence et le bailleur.
  'commission_amount',
] as const;

type TermeModifiable = (typeof TERMES_MODIFIABLES)[number];
type TermeNombre = Exclude<TermeModifiable, 'end_date' | 'entry_month_billing'>;
export type TermesDuBail = Record<TermeNombre, number | null> & {
  end_date: string | null;
  entry_month_billing: z.infer<typeof entryMonthBillingSchema> | null;
};

/**
 * Aux bornes d'`UpdateLeaseRequest`. Un champ vide n'est admis que s'il l'était au départ : `null` rendrait la main
 * au réglage de l'agence ou au défaut, ce que « vider » ne dit pas ; « aucune » s'écrit 0. La date de fin, elle, se
 * vide : un bail sans terme est un bail. Elle suit le `debut` du bail, que cette feuille ne change pas.
 */
export function schemaDesTermes(depart: TermesDuBail, debut: string): z.ZodType<TermesDuBail> {
  const terme = (cle: TermeNombre, message: string, max: number, { min = 0, entier = true } = {}) => {
    const borne = z.number({ error: message }).min(min, message).max(max, message);
    const nombre = entier ? borne.int(message) : borne;
    return z.preprocess((v) => (v === '' || v === undefined ? null : v), depart[cle] === null ? nombre.nullable() : nombre);
  };
  return z.object({
    monthly_charges: terme('monthly_charges', msgValidation('lease.chargesNonNegative'), Number.MAX_SAFE_INTEGER, { entier: false }),
    late_fee_percent: terme('late_fee_percent', msgValidation('lease.lateFeePercentInvalid'), 50, { entier: false }),
    late_fee_grace_days: terme('late_fee_grace_days', msgValidation('lease.graceDaysInvalid'), 30),
    notice_period_days: terme('notice_period_days', msgValidation('lease.noticePeriodInvalid'), 365, { min: 1 }),
    early_termination_penalty_months: terme('early_termination_penalty_months', msgValidation('lease.earlyTerminationInvalid'), 12),
    rent_review_max_pct: terme('rent_review_max_pct', msgValidation('lease.rentReviewCapInvalid'), 100, { entier: false }),
    deposit_amount: terme('deposit_amount', msgValidation('lease.depositNonNegative'), Number.MAX_SAFE_INTEGER, { entier: false }),
    payment_day: terme('payment_day', msgValidation('lease.paymentDayInvalid'), 28, { min: 1 }),
    // Nul : un brouillon d'avant l'ADR-0176, tant que personne ne choisit.
    entry_month_billing: z.preprocess((v) => (v === '' || v === undefined ? null : v), entryMonthBillingSchema.nullable()),
    commission_amount: terme('commission_amount', msgValidation('lease.commissionNonNegative'), Number.MAX_SAFE_INTEGER, { entier: false }),
    end_date: z.preprocess(
      (v) => (v === '' || v === undefined ? null : v),
      isoDate.refine((fin) => fin > debut, msgValidation('common.endDateAfterStart')).nullable(),
    ),
  });
}

/** P351.07 (ADR-0049) — la commission et l'agent d'un bail que le bailleur a activé ; 0 si l'agence ne perçoit rien. */
export const schemaDeLaCommission = z.object({
  commission_amount: z
    .number({ error: msgValidation('lease.commissionRequired') })
    .min(0, msgValidation('lease.commissionNonNegative')),
  agent_id: z.string(),
});

export type CommissionDuBail = z.infer<typeof schemaDeLaCommission>;

/**
 * TCK-681 (P13.01) — le loyer reçu règle une échéance EXISTANTE (`mark-paid`) : on choisit
 * l'échéance, pas un montant ni une période. La référence part en `transaction_id`.
 */
export const leasePaymentSchema = z.object({
  payment_id: z.string().regex(/^\d+$/, msgValidation('lease.installmentRequired')),
  payment_method: z.enum(['cash', 'bank_transfer', 'mobile_money', 'check', 'card']),
  // P324.05 (TCK-3760) — préremplie au jour même, vide pour une échéance ancienne : jamais supposée en silence.
  paid_at: isoDate,
  reference_number: z
    .string()
    .trim()
    .max(100)
    .optional()
    .or(z.literal('').transform(() => undefined)),
});

export type LeasePaymentFormValues = z.infer<typeof leasePaymentSchema>;

/** TCK-4062 — une part du prix d'une vente, saisie reçue ; `recevable` est ce que l'API accepte encore (`sale_settlement`). */
export const partDuPrixSchema = (recevable: number) =>
  leasePaymentSchema.omit({ payment_id: true }).extend({
    amount: z
      .number({ error: msgValidation('common.amountPositive') })
      .positive(msgValidation('common.amountPositive'))
      .max(recevable, msgValidation('lease.exceedsSalePrice')),
  });

export type PartDuPrixFormValues = z.infer<ReturnType<typeof partDuPrixSchema>>;

// TCK-3973 — les longueurs de l'API (`BorneLesChampsDuGarant`) ; le téléphone et les notes restent plus étroits.
export const guarantorSchema = z.object({
  first_name: z.string().trim().min(1, msgValidation('common.firstNameRequired')).max(255),
  last_name: z.string().trim().min(1, msgValidation('common.lastNameRequired')).max(255),
  phone: optionalPhoneSchema,
  email: z
    .string()
    .trim()
    .email(msgValidation('lease.emailInvalid'))
    .optional()
    .or(z.literal('').transform(() => undefined)),
  id_type: z.enum(['id_card', 'passport', 'driving_license']).optional(),
  id_number: z
    .string()
    .trim()
    .max(100)
    .optional()
    .or(z.literal('').transform(() => undefined)),
  occupation: z
    .string()
    .trim()
    .max(255)
    .optional()
    .or(z.literal('').transform(() => undefined)),
  employer: z
    .string()
    .trim()
    .max(255)
    .optional()
    .or(z.literal('').transform(() => undefined)),
  monthly_income: z.number().nonnegative().optional(),
  relationship_to_tenant: z
    .string()
    .trim()
    .max(255)
    .optional()
    .or(z.literal('').transform(() => undefined)),
  notes: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .or(z.literal('').transform(() => undefined)),
});

export type GuarantorFormValues = z.infer<typeof guarantorSchema>;

export const generateScheduleSchema = z.object({
  start_date: isoDate.optional().or(z.literal('').transform(() => undefined)),
  end_date: isoDate.optional().or(z.literal('').transform(() => undefined)),
});

export type GenerateScheduleFormValues = z.infer<typeof generateScheduleSchema>;

// TCK-088 — refund deposit modal. The "reason required iff partial" rule
// is enforced via .superRefine() against `depositRemaining` passed at
// construction time, so the schema instance is built per-render.
export function buildDepositRefundSchema(depositRemaining: number) {
  return z
    .object({
      amount: z.number().positive(msgValidation('common.amountPositive')),
      reason: z
        .string()
        .trim()
        .max(2000)
        .optional()
        .or(z.literal('').transform(() => undefined)),
      attachments: z.array(z.number().int()).optional(),
    })
    .superRefine((values, ctx) => {
      if (values.amount > depositRemaining + 0.001) {
        ctx.addIssue({
          code: 'custom',
          path: ['amount'],
          message: msgValidation('lease.refundExceedsDeposit'),
        });
      }
      const isPartial = values.amount + 0.001 < depositRemaining;
      if (isPartial && (!values.reason || values.reason.length === 0)) {
        ctx.addIssue({
          code: 'custom',
          path: ['reason'],
          message: msgValidation('lease.refundReasonRequired'),
        });
      }
    });
}

export type DepositRefundFormValues = z.infer<ReturnType<typeof buildDepositRefundSchema>>;
