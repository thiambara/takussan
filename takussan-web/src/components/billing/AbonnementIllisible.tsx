'use client';

import { useTranslations } from 'next-intl';

/** L'abonnement n'a pas pu être lu : l'écran « Offre » et la page Abonnement le disent à la place du bloc du prix. */
export function AbonnementIllisible() {
  const tAbo = useTranslations('billing.subscription');
  const tOffre = useTranslations('billing.offre');
  return (
    <section role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-4">
      <p className="text-sm font-medium text-foreground">{tAbo('loadFailed')}</p>
      <p className="mt-1 text-sm text-muted-foreground">{tOffre('rechargez')}</p>
    </section>
  );
}
