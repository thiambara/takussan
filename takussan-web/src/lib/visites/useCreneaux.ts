'use client';
import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { cheminApi } from '@/lib/chemin-api';

/** Un créneau tel que `GET …/visit-slots` le rend : rien sur la visite qui l'occupe. */
export interface Creneau {
  readonly start: string;
  readonly label: string;
  readonly available: boolean;
}

/**
 * La fenêtre de `GET …/visit-slots` : `before_or_equal:+60 days` de
 * `VisitSlotsPublicPropertyRequest`, à partir du jour de l'API (`after_or_equal:today`). Hors
 * d'elle, la requête est refusée et le jour rend l'état `erreur` (P212.01, P230.01).
 */
export const JOURS_DE_VISITE_OUVERTS = 60;

export type EtatDesCreneaux =
  | { readonly etat: 'attente' }
  | { readonly etat: 'charge'; readonly creneaux: readonly Creneau[] }
  | { readonly etat: 'erreur' };

/**
 * Les créneaux d'un jour, tirés de l'API. La grille, le délai de 30 minutes et les visites
 * confirmées qui occupent un créneau sont jugés par le SERVEUR : la boîte les recalculait seule,
 * dans le fuseau du navigateur, et proposait des heures que l'agent avait déjà prises.
 *
 * `relire` redemande le même jour (P287.05) : un créneau refusé n'est plus libre. La grille repasse par `attente`,
 * pour ne pas offrir l'ancienne pendant la lecture.
 */
export function useCreneaux(slug: string, jour: string | null): EtatDesCreneaux & { readonly relire: () => void } {
  const [lecture, setLecture] = useState(0);
  const [etat, setEtat] = useState<{ jour: string; lecture: number; valeur: EtatDesCreneaux } | null>(null);

  useEffect(() => {
    if (!jour) return;
    let actif = true;
    apiFetch<{ data: { slots: Creneau[] } }>(
      cheminApi`/public/properties/${slug}/visit-slots?date=${jour}`,
    )
      .then((res) => {
        if (actif) setEtat({ jour, lecture, valeur: { etat: 'charge', creneaux: res.data.slots } });
      })
      .catch(() => {
        if (actif) setEtat({ jour, lecture, valeur: { etat: 'erreur' } });
      });
    return () => {
      actif = false;
    };
  }, [slug, jour, lecture]);

  const valeur: EtatDesCreneaux = etat && etat.jour === jour && etat.lecture === lecture ? etat.valeur : { etat: 'attente' };
  return { ...valeur, relire: () => setLecture((n) => n + 1) };
}
