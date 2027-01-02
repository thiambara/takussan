import { describe, it, expect } from 'vitest';
import { bookingRequestSchema } from '../schemas/booking';
import { createLeaseSchema, guarantorSchema, leasePaymentSchema } from '../schemas/lease';
import { contenuAEnvoyer } from '../schemas/contenu-du-message';
import { isAllowedAttachment, sendMessageSchema } from '../schemas/message';

describe('bookingRequestSchema', () => {
  const base = {
    property_id: 1,
    start_date: '2026-05-01',
    end_date: '2026-05-05',
    guests: 2,
    accept_terms: true,
  };

  it('accepts a well-formed booking', () => {
    const r = bookingRequestSchema.safeParse(base);
    expect(r.success).toBe(true);
  });

  it('rejects end_date ≤ start_date', () => {
    const r = bookingRequestSchema.safeParse({ ...base, end_date: '2026-05-01' });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues.some((i) => i.path.includes('end_date'))).toBe(true);
    }
  });

  it('requires accept_terms', () => {
    const r = bookingRequestSchema.safeParse({ ...base, accept_terms: false });
    expect(r.success).toBe(false);
  });

  it('caps guests at 20', () => {
    const r = bookingRequestSchema.safeParse({ ...base, guests: 21 });
    expect(r.success).toBe(false);
  });
});

describe('createLeaseSchema', () => {
  const rentBase = {
    property_id: 1,
    tenant_id: 2,
    landlord_id: 3,
    type: 'residential_rent' as const,
    start_date: '2026-05-01',
    monthly_rent: 250000,
    deposit_amount: 500000,
    currency: 'XOF' as const,
    payment_frequency: 'monthly' as const,
  };

  it('accepts a minimal residential lease', () => {
    const r = createLeaseSchema.safeParse(rentBase);
    expect(r.success).toBe(true);
  });

  it('requires sale_price for sale type', () => {
    const r = createLeaseSchema.safeParse({
      ...rentBase,
      type: 'sale',
      monthly_rent: undefined,
    });
    expect(r.success).toBe(false);
  });

  it('requires monthly_rent for rental types', () => {
    const r = createLeaseSchema.safeParse({
      ...rentBase,
      monthly_rent: 0,
    });
    expect(r.success).toBe(false);
  });

  // P392.01 (TCK-4092) — « saisonnière » et « fin indéterminée » se contredisent sur la pièce signée.
  it('refuse une location saisonnière sans date de fin, sur le champ de la fin', () => {
    const saison = { ...rentBase, type: 'seasonal_rent' as const };
    expect(createLeaseSchema.safeParse(saison).error?.issues.map((i) => i.path)).toEqual([['end_date']]);
    expect(createLeaseSchema.safeParse({ ...saison, end_date: '2026-08-31' }).success).toBe(true);
  });
});

describe('guarantorSchema', () => {
  it('accepts minimal info (first + last name)', () => {
    const r = guarantorSchema.safeParse({
      first_name: 'Aminata',
      last_name: 'Diop',
    });
    expect(r.success).toBe(true);
  });

  // Les trois entrées « pas de téléphone » — la clé absente était acceptée
  // par accident jusqu'à zod 4.3.6 (l'optionalité d'un `pipe` était jugée
  // sur sa sortie), et `optionalPhoneSchema` n'était en réalité pas
  // optionnel. Cf. son docblock dans `schemas/common.ts`.
  it.each([
    ['key absent', {}],
    ['explicit undefined', { phone: undefined }],
    ['empty string', { phone: '' }],
    ['whitespace only', { phone: '   ' }],
  ])('treats an optional phone given as %s as absent', (_label, extra) => {
    const r = guarantorSchema.safeParse({
      first_name: 'Aminata',
      last_name: 'Diop',
      ...extra,
    });
    expect(r.success).toBe(true);
    expect(r.success && r.data.phone).toBeUndefined();
  });

  // P343.07 — les bornes de `BorneLesChampsDuGarant` (API).
  it.each(['first_name', 'last_name', 'occupation', 'employer', 'relationship_to_tenant'])('%s : 255 caractères passent, 256 non', (champ) => {
    const juger = (n: number) => guarantorSchema.safeParse({ first_name: 'Aminata', last_name: 'Diop', [champ]: 'a'.repeat(n) });
    expect(juger(255).success).toBe(true);
    expect(juger(256).error?.issues.map((i) => i.path[0])).toEqual([champ]);
  });

  it('still rejects a phone that is present and malformed', () => {
    const r = guarantorSchema.safeParse({
      first_name: 'Aminata',
      last_name: 'Diop',
      phone: 'pas-un-numéro',
    });
    expect(r.success).toBe(false);
  });

  it('keeps a well-formed phone', () => {
    const r = guarantorSchema.safeParse({
      first_name: 'Aminata',
      last_name: 'Diop',
      phone: '+221 77 123 45 67',
    });
    expect(r.success && r.data.phone).toBe('+221 77 123 45 67');
  });

  it('rejects invalid email format', () => {
    const r = guarantorSchema.safeParse({
      first_name: 'X',
      last_name: 'Y',
      email: 'not-an-email',
    });
    expect(r.success).toBe(false);
  });
});

describe('leasePaymentSchema', () => {
  // TCK-681 (P13.01) — le loyer reçu règle une échéance existante : on la choisit.
  it('accepts a settled instalment', () => {
    const r = leasePaymentSchema.safeParse({
      payment_id: '13',
      payment_method: 'mobile_money',
      paid_at: '2026-05-03',
    });
    expect(r.success).toBe(true);
  });

  it('rejects a missing instalment', () => {
    const r = leasePaymentSchema.safeParse({
      payment_id: '',
      payment_method: 'cash',
      paid_at: '2026-05-03',
    });
    expect(r.success).toBe(false);
  });

  it('exige la date de l’encaissement (P324.05)', () => {
    expect(leasePaymentSchema.safeParse({ payment_id: '13', payment_method: 'cash', paid_at: '' }).success).toBe(false);
  });
});

describe('sendMessageSchema', () => {
  // TCK-4105 — le champ d'écriture juge par `contenuAEnvoyer`, sans zod : les deux disent la même chose.
  it.each(['', '   ', ' Bonjour ! ', 'x'.repeat(4000), 'x'.repeat(4001)])('contenuAEnvoyer juge comme le schéma (%#)', (saisie) => {
    const lu = sendMessageSchema.safeParse({ content: saisie });
    expect(contenuAEnvoyer(saisie)).toEqual(lu.success ? { content: lu.data.content } : { refus: lu.error.issues[0]?.message });
  });

  it('requires non-empty content', () => {
    expect(sendMessageSchema.safeParse({ content: '' }).success).toBe(false);
    expect(sendMessageSchema.safeParse({ content: '   ' }).success).toBe(false);
    expect(sendMessageSchema.safeParse({ content: 'Bonjour !' }).success).toBe(true);
  });

  it('rejects content exceeding 4000 chars', () => {
    const huge = 'a'.repeat(4001);
    expect(sendMessageSchema.safeParse({ content: huge }).success).toBe(false);
  });
});

describe('isAllowedAttachment', () => {
  function makeFile(size: number, type: string): File {
    return new File(['x'], 'a.txt', { type });
    // Note: File size is controlled via the chunks in the first arg; we
    // patch it manually below for determinism.
  }

  it('rejects files > 10 MB', () => {
    const file = new File([new Uint8Array(11 * 1024 * 1024)], 'big.pdf', {
      type: 'application/pdf',
    });
    const r = isAllowedAttachment(file);
    expect(r.ok).toBe(false);
    // TCK-292 (2026-08-22) — `reason` porte une CLÉ, plus un libellé français.
    expect(r.reason).toBe('validation.message.attachmentTooLarge');
  });

  it('rejects disallowed mime types', () => {
    const f = makeFile(100, 'application/zip');
    expect(isAllowedAttachment(f).ok).toBe(false);
    expect(isAllowedAttachment(f).reason).toBe('validation.message.attachmentUnsupportedFormat');
  });

  it('accepts images and PDFs under the limit', () => {
    const png = new File([new Uint8Array(100)], 'a.png', { type: 'image/png' });
    const pdf = new File([new Uint8Array(100)], 'a.pdf', { type: 'application/pdf' });
    expect(isAllowedAttachment(png).ok).toBe(true);
    expect(isAllowedAttachment(pdf).ok).toBe(true);
  });
});
