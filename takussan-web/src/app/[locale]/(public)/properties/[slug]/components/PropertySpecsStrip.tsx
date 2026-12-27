import { useTranslations } from 'next-intl';
import { BedDouble, Bath, Ruler, Layers, Calendar, Car } from 'lucide-react';
import type { PropertyDetail } from '@/types/property';
import { etageDuBien } from './etage-du-bien';

interface Spec {
  icon: React.ComponentType<{ className?: string }>;
  value: string | number;
  label: string;
}

/**
 * Le bandeau des caractéristiques, à partir de `md`. TCK-3850 — au téléphone, `PropertySpecsInline`
 * les dit en une ligne sous le titre ; l'année et le parking restent dans les caractéristiques.
 */
export function PropertySpecsStrip({ property }: { property: PropertyDetail }) {
  const t = useTranslations('propertyDetail');
  const etage = etageDuBien(property);
  const specs: Spec[] = [];
  if (property.bedrooms) specs.push({ icon: BedDouble, value: property.bedrooms, label: t('specs.bedrooms') });
  if (property.bathrooms) specs.push({ icon: Bath, value: property.bathrooms, label: t('specs.bathrooms') });
  if (property.area) specs.push({ icon: Ruler, value: `${property.area} m²`, label: t('specs.area') });
  if (etage) specs.push({ icon: Layers, value: etage.valeur, label: etage.cle === 'floor' ? t('rows.floor') : t('specs.floors') });
  if (property.year_built)
    specs.push({ icon: Calendar, value: property.year_built, label: t('specs.year') });
  if (property.parking_spaces)
    specs.push({ icon: Car, value: property.parking_spaces, label: t('specs.parking') });

  if (specs.length === 0) return null;

  return (
    <div className="hidden flex-wrap gap-x-10 gap-y-4 border-y border-border py-4 md:flex">
      {specs.map(({ icon: Icon, value, label }) => (
        <div key={label} className="flex items-center gap-3 text-sm">
          <Icon className="size-5 text-muted-foreground shrink-0" aria-hidden />
          <div className="min-w-0">
            <div className="font-semibold whitespace-nowrap text-foreground tabular-nums">{value}</div>
            <div className="text-muted-foreground text-xs">{label}</div>
          </div>
        </div>
      ))}
    </div>
  );
}
