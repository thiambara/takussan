'use server';

import { revalidatePath } from 'next/cache';
import { getTranslations } from 'next-intl/server';
import { ApiError, refusDAction } from '@/lib/api';
import { espaceDEcriture } from '@/lib/espace-d-ecriture';
import type { EspaceDeLOnglet } from '@/lib/espace-de-l-onglet';
import { getToken } from '@/lib/session';
import {
  attachCustomerTags,
  createCustomer,
  createCustomerNote,
  detachCustomerTag,
  updateCustomer,
} from '@/lib/queries/customers';
import type { CustomerFormPayload } from '@/lib/schemas/customer';
import type { CustomerDetail, CustomerNote } from '@/types/customer';
import type { Tag } from '@/types/tag';
import { journaliserErreurInattendue } from '@/lib/journal-erreur-action';

/**
 * Dashboard Agent — CRM server actions (TCK-042).
 */

/** TCK-591 — une fiche de la même agence au même téléphone ou au même e-mail (409 `customer.duplicate`). */
export interface CustomerDuplicateMatch {
  /** `null` quand l'appelant ne peut pas lire cette fiche : on dit qu'elle existe, pas qui elle est. */
  readonly id: number | null;
  readonly name: string | null;
  readonly matched_on: 'phone' | 'email';
}

type ActionResult<T = void> =
  | { ok: true; data?: T }
  | {
      ok: false;
      status?: number;
      message: string;
      /** TCK-3008 — le code métier et les paramètres du refus, quand l'API en donne. */
      code?: string;
      params?: Readonly<Record<string, unknown>>;
      errors?: Record<string, string[]>;
      /** TCK-591 — présent sur un 409 `customer.duplicate` : le formulaire le présente comme une aide. */
      duplicates?: CustomerDuplicateMatch[];
    };

function duplicatesOf(e: ApiError): CustomerDuplicateMatch[] | undefined {
  if (e.status !== 409 || e.codeMetier !== 'customer.duplicate') return undefined;
  const existantes = (e.data as { existing?: unknown }).existing;
  return Array.isArray(existantes) ? (existantes as CustomerDuplicateMatch[]) : undefined;
}

async function mapError(e: unknown): Promise<{
  status?: number;
  message: string;
  errors?: Record<string, string[]>;
  duplicates?: CustomerDuplicateMatch[];
  code?: string;
  params?: Readonly<Record<string, unknown>>;
}> {
  journaliserErreurInattendue('dashboard-customers', e);
  // `refusDAction` (`messageErreurApi`) compose le CODE de l'erreur avec un traducteur que CE contexte sait
  // obtenir. Ce module est `'use server'` : `getTranslations` de `next-intl/server` est la seule
  // primitive correcte ici. Lire `e.displayMessage` seul rendait la clé i18n brute à l'écran.
  const [tRacine, t] = await Promise.all([
    getTranslations(),
    getTranslations('serverActions.shared'),
  ]);
  const repli = t('networkErrorRetry');
  if (e instanceof ApiError) {
    return {
      status: e.status,
      ...refusDAction(e, tRacine, repli),
      errors: e.validationErrors,
      duplicates: duplicatesOf(e),
    };
  }
  return { message: repli };
}

async function requireToken(): Promise<
  { ok: true; token: string } | { ok: false; result: ActionResult<never> }
> {
  const token = await getToken();
  if (!token) {
    const t = await getTranslations('serverActions.shared');
    return {
      ok: false,
      result: { ok: false, status: 401, message: t('authRequired') },
    };
  }
  return { ok: true, token };
}

export async function createCustomerAction(
  payload: CustomerFormPayload,
  espace: EspaceDeLOnglet,
  cleIdempotence?: string,
): Promise<ActionResult<CustomerDetail>> {
  const auth = await requireToken();
  if (!auth.ok) return auth.result;
  try {
    const data = await createCustomer(auth.token, payload, await espaceDEcriture(espace), cleIdempotence);
    revalidatePath('/app/customers');
    return { ok: true, data };
  } catch (e) {
    return { ok: false, ...(await mapError(e)) };
  }
}

export async function updateCustomerAction(
  customerId: number,
  payload: Partial<CustomerFormPayload>,
  espace: EspaceDeLOnglet,
): Promise<ActionResult<CustomerDetail>> {
  const auth = await requireToken();
  if (!auth.ok) return auth.result;
  try {
    const data = await updateCustomer(auth.token, customerId, payload, await espaceDEcriture(espace));
    revalidatePath('/app/customers');
    revalidatePath(`/app/customers/${customerId}`);
    return { ok: true, data };
  } catch (e) {
    return { ok: false, ...(await mapError(e)) };
  }
}

export async function createCustomerNoteAction(
  customerId: number,
  body: string,
  espace: EspaceDeLOnglet,
): Promise<ActionResult<CustomerNote>> {
  const auth = await requireToken();
  if (!auth.ok) return auth.result;
  const trimmed = body.trim();
  if (trimmed.length === 0) {
    const t = await getTranslations('serverActions.customers');
    return { ok: false, message: t('emptyNote') };
  }
  try {
    const data = await createCustomerNote(auth.token, customerId, trimmed, false, await espaceDEcriture(espace));
    revalidatePath(`/app/customers/${customerId}`);
    return { ok: true, data };
  } catch (e) {
    return { ok: false, ...(await mapError(e)) };
  }
}

export async function attachCustomerTagsAction(
  customerId: number,
  tags: string[],
  espace: EspaceDeLOnglet,
): Promise<ActionResult<Pick<Tag, 'id' | 'name' | 'slug' | 'color'>[]>> {
  const auth = await requireToken();
  if (!auth.ok) return auth.result;
  try {
    const data = await attachCustomerTags(auth.token, customerId, tags, await espaceDEcriture(espace));
    revalidatePath(`/app/customers/${customerId}`);
    revalidatePath('/app/customers');
    return { ok: true, data };
  } catch (e) {
    return { ok: false, ...(await mapError(e)) };
  }
}

export async function detachCustomerTagAction(
  customerId: number,
  tagId: number,
  espace: EspaceDeLOnglet,
): Promise<ActionResult> {
  const auth = await requireToken();
  if (!auth.ok) return auth.result;
  try {
    await detachCustomerTag(auth.token, customerId, tagId, await espaceDEcriture(espace));
    revalidatePath(`/app/customers/${customerId}`);
    revalidatePath('/app/customers');
    return { ok: true };
  } catch (e) {
    return { ok: false, ...(await mapError(e)) };
  }
}
