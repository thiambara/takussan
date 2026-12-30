'use client';

import { EquipeDuJour } from './EquipeDuJour';
import { useFilesDeLAdmin } from './useFilesDeLAdmin';

/**
 * TCK-3852 (maquette `nd-agence` e, état `vide`) — où « Équipe aujourd'hui » se pose au bureau large (`xl`) : sous
 * « Ce mois », à droite ; et sous « Tout est à jour », à gauche, quand rien n'attend. Sous `xl`, une colonne : l'équipe
 * garde sa place. Le motif de `PlaceDesLoyers` : deux emplacements, les mêmes lectures (mêmes clés de cache).
 */
export function PlaceDeLEquipe({ place, agencyId }: { readonly place: 'blocs' | 'colonne'; readonly agencyId: number }) {
  const aGauche = useFilesDeLAdmin(agencyId).bloc === 'aJour';
  if (place === 'blocs') return aGauche ? <EquipeDuJour agencyId={agencyId} className="mt-5 max-xl:hidden" /> : null;
  return <EquipeDuJour agencyId={agencyId} className={aGauche ? 'xl:hidden' : undefined} />;
}
