'use client';
import { useApiQuery } from '@/hooks/useApiQuery';
import type { ApiError } from '@/lib/api';
import { cheminApi } from '@/lib/chemin-api';

/** Un créneau tel que `GET /api/property-visits/{id}/slots` le rend : rien sur la visite qui l'occupe. */
export interface Creneau {
  readonly start: string;
  readonly label: string;
  readonly available: boolean;
}

/**
 * La fenêtre des créneaux : `before_or_equal:+60 days` de `VisitSlotsPublicPropertyRequest` et de
 * `PropertyVisitSlotsRequest`, à partir du jour de l'API (`after_or_equal:today`). Hors
 * d'elle, la requête est refusée et le jour rend l'état `erreur` (P212.01, P230.01).
 */
export const JOURS_DE_VISITE_OUVERTS = 60;

export type EtatDesCreneaux =
  | { readonly etat: 'attente' }
  | { readonly etat: 'charge'; readonly creneaux: readonly Creneau[] }
  | { readonly etat: 'erreur'; readonly erreur: ApiError };

/**
 * Les créneaux d'un jour pour reporter SA visite, tirés de l'API. La grille, le délai de 30 minutes et les visites
 * confirmées qui occupent un créneau sont jugés par le SERVEUR.
 *
 * TCK-3855 (P327.06) — lus par la visite, et non par la page publique du bien : celle-ci rend 404 dès que le bien est
 * loué, indisponible ou en maintenance, et une visite prise s'y reporte encore.
 *
 * `relire` redemande le même jour (P287.05) : un créneau refusé n'est plus libre. La grille repasse par `attente`,
 * pour ne pas offrir l'ancienne pendant la lecture — d'où aucune relecture au retour de l'onglet, qui l'effacerait
 * sous les doigts.
 */
export function useCreneaux(visitId: number, jour: string | null): EtatDesCreneaux & { readonly relire: () => void } {
  const lue = useApiQuery<{ readonly data: { readonly slots: readonly Creneau[] } }>(
    ['visits', 'creneaux-du-demandeur', visitId, jour],
    cheminApi`/api/property-visits/${visitId}/slots`,
    { params: { extra: { date: jour } }, enabled: jour !== null, staleTime: 0, refetchOnWindowFocus: false },
  );
  const relire = () => void lue.refetch();

  if (jour === null || lue.isFetching || lue.isPending) return { etat: 'attente', relire };
  if (lue.isError) return { etat: 'erreur', erreur: lue.error, relire };
  return { etat: 'charge', creneaux: lue.data.data.slots, relire };
}
