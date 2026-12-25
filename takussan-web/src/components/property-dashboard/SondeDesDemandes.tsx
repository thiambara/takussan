'use client';

import { useEffect, useEffectEvent } from 'react';

import { useDemandesOuvertesDuBien } from '@/lib/queries/demandes-ouvertes';

interface SondeDesDemandesProps {
  readonly propertyId: number;
  /** `true` : il reste quelque chose d'ouvert, ou la lecture a échoué et le dialogue la dira. */
  readonly onLu: (aMontrer: boolean) => void;
}

/**
 * TCK-3775 (P327.04) — montée au clic sur « Indisponible » ou « En maintenance » : ces deux gestes restent directs quand rien
 * n'est ouvert sur le bien, et passent par `PasserLeBienDialog` sinon. L'appelant la démonte dès la réponse.
 */
export function SondeDesDemandes({ propertyId, onLu }: SondeDesDemandesProps) {
  const { data, isFetching, isError } = useDemandesOuvertesDuBien(propertyId);
  const repondre = useEffectEvent(onLu);
  const aMontrer = isError || (data?.data.bookings.length ?? 0) + (data?.data.visits.length ?? 0) > 0;
  useEffect(() => {
    if (!isFetching) repondre(aMontrer);
  }, [isFetching, aMontrer]);
  return null;
}
