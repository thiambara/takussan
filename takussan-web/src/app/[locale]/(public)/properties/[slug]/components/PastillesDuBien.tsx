'use client';
import { useTranslations } from 'next-intl';
import { MarquesDeBoost } from '@/components/boost/MarquesDeBoost';
import { ContractTypeChip } from '@/components/property/cards/ContractTypeChip';
import { NewBuildChip, porteUnBadgeNeuf } from '@/components/property/cards/NewBuildChip';
import { PROPERTY_ENUM_NAMESPACES } from '@/components/property-form/options';
import { Badge } from '@/components/ui/badge';
import { ESPACES_DES_LIBELLES_DE_BIEN, libelleLongDuContrat } from '@/lib/biens/libelles-de-bien';
import { statutPourLeVisiteur } from '@/lib/biens/statut-au-visiteur';
import type { PropertyDetail } from '@/types/property';

interface PastillesDuBienProps {
  readonly property: PropertyDetail;
  /** Posées sur la photo (téléphone) : les plaques opaques des cartes de bien, lisibles sur toute image. */
  readonly surPhoto?: boolean;
}

/**
 * TCK-3850 — les pastilles de la fiche : contrat, statut qui informe, « En vedette » et badge acheté,
 * « Neuf » / « Sur plan ». Sous `md` elles sont posées sur la photo ; à partir de `md`, en rangée sous
 * le titre (`PropertyHeader`) — le contrat n'y paraît que sous `lg`, la carte de réservation l'écrit
 * ensuite sous le prix. Deux surfaces, une seule règle : elles ne peuvent pas diverger.
 */
export function PastillesDuBien({ property, surPhoto = false }: PastillesDuBienProps) {
  // TCK-351 — statut et contrat par le dictionnaire du front, jamais par un `*_label` de l'API.
  const tStatut = useTranslations(ESPACES_DES_LIBELLES_DE_BIEN.status);
  const tContrat = useTranslations(ESPACES_DES_LIBELLES_DE_BIEN.contract_type);
  const tCondition = useTranslations(PROPERTY_ENUM_NAMESPACES.condition);
  const statutDuBien = statutPourLeVisiteur(property, tStatut);
  const contrat = libelleLongDuContrat(tContrat, property.contract_type);
  const boost = (
    // TCK-633 lot F — « En vedette » et le badge acheté (« Urgent », « Baisse de prix »).
    <MarquesDeBoost featured={Boolean(property.featured)} badge={(property as { badge?: unknown }).badge} className="contents" />
  );

  if (surPhoto) {
    return (
      <>
        {property.contract_type ? <ContractTypeChip type={property.contract_type} /> : null}
        {statutDuBien ? <Badge className="h-6 bg-card px-2.5 font-semibold text-foreground shadow-sm">{statutDuBien}</Badge> : null}
        {boost}
        <NewBuildChip condition={property.condition} />
      </>
    );
  }

  return (
    <>
      {contrat && <Badge variant="outline" data-contrat="" className="lg:hidden">{contrat}</Badge>}
      {/* TCK-2638 — ni « Validé » ni « Disponible » au visiteur : seulement un statut qui l'informe. */}
      {statutDuBien ? <Badge variant="outline">{statutDuBien}</Badge> : null}
      {boost}
      {/* TCK-508 — « Neuf » / « Sur plan » seulement ; l'état complet est dans les caractéristiques. */}
      {porteUnBadgeNeuf(property.condition) && <Badge variant="secondary">{tCondition(property.condition)}</Badge>}
    </>
  );
}
