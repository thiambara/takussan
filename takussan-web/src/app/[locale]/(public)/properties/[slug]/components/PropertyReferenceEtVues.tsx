'use client';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import type { PropertyDetail } from '@/types/property';

/**
 * TCK-3850 — « Réf. TK-48213 · 214 vues » : dans l'en-tête à partir de `md`, au pied des
 * caractéristiques sous `md`, où ces deux renseignements occupaient une ligne du premier écran.
 */
export function PropertyReferenceEtVues({
  property,
  className,
}: {
  readonly property: Pick<PropertyDetail, 'reference_number' | 'views_count'>;
  readonly className?: string;
}) {
  const t = useTranslations('propertyDetail');
  return (
    <span className={cn('tabular-nums', className)}>
      {[
        property.reference_number ? t('reference', { value: property.reference_number }) : null,
        t('viewsCount', { count: property.views_count }),
      ]
        .filter(Boolean)
        .join(' · ')}
    </span>
  );
}
