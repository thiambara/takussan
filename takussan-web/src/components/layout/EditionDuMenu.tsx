'use client';

import type { ReactNode } from 'react';
import {
  DndContext,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { cn } from '@/lib/utils';

/**
 * TCK-4105 — le glisser du mode « Modifier le menu », hors du JavaScript de départ de tout `/app` :
 * `AppSidebar` charge ce module au premier geste vers ce mode.
 */
export function ZoneDEdition({
  onDeposer,
  children,
}: {
  readonly onDeposer: (depot: DragEndEvent) => void;
  readonly children: ReactNode;
}) {
  const capteurs = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 6 } }),
  );
  return (
    <DndContext sensors={capteurs} collisionDetection={closestCenter} onDragEnd={onDeposer}>
      {children}
    </DndContext>
  );
}

/**
 * TCK-2619 — une épingle ordonnable, en mode « Modifier le menu » : la ligne entière se glisse (souris,
 * doigt) depuis sa poignée, et se dépose sur une autre épingle. `@dnd-kit/core` (déjà au dépôt, pipeline
 * CRM) : déplaçable ET cible de dépôt, la ligne suit le doigt en vertical seulement.
 */
export function LigneOrdonnable({
  id,
  cible: estUneCible = true,
  children,
}: {
  readonly id: string;
  /**
   * TCK-2848 — seule une ÉPINGLE reçoit un dépôt : une ligne non épinglée se glisse, mais ne capte rien
   * (sinon `closestCenter` lui rendait un glisser d'épingle, ignoré, au lieu de l'épingle la plus proche).
   */
  readonly cible?: boolean;
  readonly children: (poignee: PoigneeOrdonnable) => ReactNode;
}) {
  const deplacable = useDraggable({ id });
  const cible = useDroppable({ id, disabled: !estUneCible });
  const decalage = deplacable.transform?.y ?? 0;
  return (
    <div
      ref={(noeud) => {
        deplacable.setNodeRef(noeud);
        cible.setNodeRef(noeud);
      }}
      data-ordonnable={id}
      style={decalage ? { transform: `translate3d(0, ${decalage}px, 0)` } : undefined}
      className={cn(deplacable.isDragging && 'relative z-10 rounded-lg bg-card shadow-sm')}
    >
      {children({ ecouteurs: deplacable.listeners, attributs: deplacable.attributes })}
    </div>
  );
}

export interface PoigneeOrdonnable {
  readonly ecouteurs: ReturnType<typeof useDraggable>['listeners'];
  readonly attributs: ReturnType<typeof useDraggable>['attributes'];
}
