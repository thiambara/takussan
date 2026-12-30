import { useTranslations } from 'next-intl';
import type { PropertyDetail } from '@/types/property';
import { etageDuBien } from './etage-du-bien';

/** TCK-3850 — au téléphone : « 3 chambres · 2 SDB · 140 m² · étage 3 / 5 », au premier écran. */
export function PropertySpecsInline({ property }: { readonly property: PropertyDetail }) {
  const t = useTranslations('propertyDetail.specs.inline');
  const etage = etageDuBien(property);
  const atouts = [
    property.bedrooms ? t('bedrooms', { count: property.bedrooms }) : null,
    property.bathrooms ? t('bathrooms', { count: property.bathrooms }) : null,
    property.area ? `${property.area} m²` : null,
    etage ? (etage.cle === 'floor' ? t('floor', { value: etage.valeur }) : t('floors', { count: Number(etage.valeur) })) : null,
  ].filter(Boolean);

  if (atouts.length === 0) return null;
  return (
    <p data-slot="atouts-en-ligne" className="text-sm text-foreground tabular-nums md:hidden">
      {atouts.join(' · ')}
    </p>
  );
}
