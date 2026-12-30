'use client';

import { useQueryClient } from '@tanstack/react-query';

import { EncartLoueEncoreEnLigne } from '@/components/property-dashboard/LoueEncoreEnLigne';
import { PasserLeBienDialog, type StatutPris } from '@/components/property-dashboard/PasserLeBienDialog';
import type { LeaseWithRelations } from '@/lib/queries/leases';

interface BienDuBailALouerProps {
  readonly leaseId: number;
  readonly property: NonNullable<LeaseWithRelations['property']>;
  /** « Loué » pour une location, « Vendu » pour une vente signée (TCK-3610). */
  readonly statut: StatutPris;
  readonly ouvert: boolean;
  readonly onOuvrir: (ouvert: boolean) => void;
}

/** TCK-3536 (P300.01) — le contrat court et son bien n'a pas le statut qui va avec : le geste, et son dialogue. */
export function BienDuBailALouer({ leaseId, property, statut, ouvert, onOuvrir }: BienDuBailALouerProps) {
  const queryClient = useQueryClient();
  return (
    <EncartLoueEncoreEnLigne statut={statut} onPasser={() => onOuvrir(true)}>
      <PasserLeBienDialog
        propertyId={property.id}
        title={property.title}
        statut={statut}
        open={ouvert}
        onOpenChange={onOuvrir}
        onFait={() => {
          void queryClient.invalidateQueries({ queryKey: ['leases', 'detail', leaseId] });
          void queryClient.invalidateQueries({ queryKey: ['leases', 'list'] });
        }}
      />
    </EncartLoueEncoreEnLigne>
  );
}
