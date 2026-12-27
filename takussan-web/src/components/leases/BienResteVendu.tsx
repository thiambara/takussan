import Link from 'next/link';
import { useTranslations } from 'next-intl';

import { buttonVariants } from '@/components/ui/button';

/** TCK-4061 (P361.02) — la vente est annulée et son bien est resté « Vendu », donc hors ligne : le lien mène à sa fiche. */
export function BienResteVendu({ propertyId }: { readonly propertyId: number }) {
  const t = useTranslations('bienLoue.venteAnnulee');
  return (
    <section
      aria-label={t('signalement')}
      className="flex flex-col gap-3 rounded-xl border border-warning/30 bg-warning/10 px-4 py-4 sm:flex-row sm:items-center sm:justify-between"
      data-testid="bien-reste-vendu"
    >
      <div>
        <p className="text-sm font-semibold text-foreground">{t('signalement')}</p>
        <p className="mt-0.5 text-sm text-muted-foreground">{t('explication')}</p>
      </div>
      <Link href={`/app/properties/${propertyId}`} className={buttonVariants({ size: 'sm', className: 'shrink-0' })}>
        {t('ouvrir')}
      </Link>
    </section>
  );
}
