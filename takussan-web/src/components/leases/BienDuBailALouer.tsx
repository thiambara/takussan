'use client';

import { useQueryClient } from '@tanstack/react-query';

import { EncartLoueEncoreEnLigne } from '@/components/property-dashboard/LoueEncoreEnLigne';
import { PasserLeBienDialog } from '@/components/property-dashboard/PasserLeBienDialog';
import type { LeaseWithRelations } from '@/lib/queries/leases';

interface BienDuBailALouerProps {
  readonly leaseId: number;
  readonly property: NonNullable<LeaseWithRelations['property']>;
  readonly ouvert: boolean;
  readonly onOuvrir: (ouvert: boolean) => void;
}

/** TCK-3536 (P300.01) — le bail court et l'annonce est encore en ligne : le geste, et son dialogue. */
export function BienDuBailALouer({ leaseId, property, ouvert, onOuvrir }: BienDuBailALouerProps) {
  const queryClient = useQueryClient();
  return (
    <EncartLoueEncoreEnLigne onPasser={() => onOuvrir(true)}>
      <PasserLeBienDialog
        propertyId={property.id}
        title={property.title}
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
