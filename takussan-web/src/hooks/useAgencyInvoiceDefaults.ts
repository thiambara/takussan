'use client';

import { useAuth } from '@/context/AuthContext';
import type { LectureRelancable } from '@/components/feedback';
import { useApiQuery } from '@/hooks/useApiQuery';
import { cheminApi } from '@/lib/chemin-api';
import { CURRENCY_METADATA, type CurrencyCode } from '@/lib/format/currency';

/**
 * P133.01 (TCK-1413) — les réglages de facturation de l'agence de l'émetteur, que le dialogue de
 * facture pré-remplit : l'API applique les mêmes quand la clé manque (`InvoiceService::create`,
 * `agencies.default_tax_rate`), et le dialogue envoie désormais toujours la valeur affichée.
 *
 * `GET /api/agencies/{id}` rend la ressource entière (un `show` ignore `fields`, P60.03). Sans
 * agence (opérateur de la plateforme), ou tant que la requête n'a pas répondu, `ready` vaut
 * `false` ; `aLire` distingue les deux.
 */
export interface AgencyInvoiceDefaults {
  /** `agencies.default_tax_rate` ; `null` quand l'agence n'en a pas (l'API compte alors 0). */
  readonly taxRate: number | null;
  /**
   * P133.03 (TCK-1379) — `agencies.currency`, celle que l'API prend sans devise envoyée
   * (P04.09) ; `null` si elle n'est pas une devise de facture connue.
   */
  readonly currency: CurrencyCode | null;
  readonly ready: boolean;
  /**
   * TCK-3489 (P285.02) — l'agence a des réglages, et ils ne sont pas lus (en cours, ou en échec) : ni taux ni devise ne
   * s'envoient. `false` sans agence : il n'y a rien à lire, et l'API ne prendrait que ses propres replis.
   */
  readonly aLire: boolean;
  /** La lecture, pour dire son échec et la relancer (`EchecDeLecture`). */
  readonly lecture: LectureRelancable;
}

interface AgencyInvoiceEnvelope {
  data: {
    id: number;
    default_tax_rate?: number | null;
    currency?: string | null;
  };
}

/** Les clés de ce réglage en cache, toutes agences confondues : la fiche d'agence les périme en s'enregistrant. */
export const CLE_REGLAGES_DE_FACTURE = 'agency-invoice-defaults';

/** `agence` : celle d'une facture déjà créée ; sans elle, celle de l'émetteur. */
export function useAgencyInvoiceDefaults(agence?: number | null): AgencyInvoiceDefaults {
  const { user } = useAuth();
  const agencyId = agence ?? user?.agency_id ?? null;
  const enabled = typeof agencyId === 'number' && agencyId > 0;

  const query = useApiQuery<AgencyInvoiceEnvelope>(
    [CLE_REGLAGES_DE_FACTURE, agencyId ?? 'none'],
    cheminApi`/api/agencies/${agencyId ?? 0}`,
    { enabled, staleTime: 5 * 60 * 1000, retry: false },
  );

  const data = query.data?.data;
  const rate = data?.default_tax_rate;

  const devise = data?.currency?.toUpperCase();

  return {
    currency: devise && devise in CURRENCY_METADATA ? (devise as CurrencyCode) : null,
    taxRate: typeof rate === 'number' && Number.isFinite(rate) ? rate : null,
    ready: enabled && data !== undefined,
    aLire: enabled && data === undefined,
    lecture: query,
  };
}
