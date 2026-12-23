import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';

import { PageDeLIndice } from '@/components/public/indice/PageDeLIndice';
import type { Locale } from '@/i18n/config';
import { alternatesPubliques } from '@/lib/alternates';
import { LANGUES_DE_L_INDICE, estLangueDeLIndice } from '@/lib/indice/indice';
import { LOCALE_OPEN_GRAPH } from '@/lib/partage/locale-open-graph';

type Props = { readonly params: Promise<{ locale: string }> };

/**
 * `/[locale]/price-index` — l'indice Takussan des prix demandés (TCK-3032, ADR-0141 § 3). `fr` et `en`
 * seulement, comme les guides : `/wo/price-index` répond 302 vers `/fr/price-index` dans `src/proxy.ts` ;
 * une requête qui arriverait quand même rend 404 plutôt que du français sous une URL wolof.
 *
 * Indexable même sans case publiée : la page dit alors le seuil et ce qui sera publié (ADR-0141, risque).
 */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!estLangueDeLIndice(locale)) notFound();
  const t = await getTranslations({ locale, namespace: 'priceIndex.meta' });
  return {
    title: t('title'),
    description: t('description'),
    // `hreflang` `fr`, `en` et `x-default` seulement : le wolof redirige (ADR-0141 § 5).
    alternates: alternatesPubliques('/price-index', locale as Locale, LANGUES_DE_L_INDICE),
    // Remplace celui du layout EN ENTIER (Next fusionne par clé de premier niveau) : tout est redit.
    openGraph: {
      title: t('title'),
      description: t('description'),
      type: 'website',
      siteName: 'Takussan',
      locale: LOCALE_OPEN_GRAPH[locale as Locale],
    },
  };
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  if (!estLangueDeLIndice(locale)) notFound();
  return <PageDeLIndice locale={locale as Locale} />;
}
