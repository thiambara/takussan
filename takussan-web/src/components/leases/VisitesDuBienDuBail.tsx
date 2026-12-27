'use client';

import { VisitesAvantSignature } from '@/components/demandes/VisitesAvantSignature';
import { EchecDeLecture } from '@/components/feedback/EchecDeLecture';
import { ApiError } from '@/lib/api';
import { useLeaseDefaults } from '@/lib/queries/leases';

import { SejoursSousLeBail } from './SejoursSousLeBail';

/**
 * TCK-3540 (P300.07) — les visites à venir du bien, lues pour CE bail : l'API rend une liste vide à un renouvellement et à
 * une vente. TCK-3606 (P300.03) — et les séjours confirmés que ses dates recouvrent.
 */
export function VisitesDuBienDuBail({ propertyId, leaseId }: { readonly propertyId: number; readonly leaseId: number }) {
  const lecture = useLeaseDefaults(propertyId, leaseId);
  // Qui signe sans pouvoir créer un bail sur ce bien n'y lit pas les visites : rien à lui dire.
  if (lecture.error instanceof ApiError && lecture.error.status === 403) return null;
  return (
    <>
      <EchecDeLecture lectures={[lecture]} />
      <SejoursSousLeBail sejours={lecture.data?.data.confirmed_stays ?? []} />
      <VisitesAvantSignature visites={lecture.data?.data.upcoming_visits ?? []} />
    </>
  );
}
