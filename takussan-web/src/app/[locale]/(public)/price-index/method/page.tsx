import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';

import { PageDeLaMethode } from '@/components/public/indice/PageDeLaMethode';
import type { Locale } from '@/i18n/config';
import { alternatesPubliques } from '@/lib/alternates';
import { LANGUES_DE_L_INDICE, estLangueDeLIndice } from '@/lib/indice/indice';
import { LOCALE_OPEN_GRAPH } from '@/lib/partage/locale-open-graph';

type Props = { readonly params: Promise<{ locale: string }> };

/** `/[locale]/price-index/method` — la méthode de l'indice (TCK-3032). `fr` et `en` ; `/wo/…` redirige. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!estLangueDeLIndice(locale)) notFound();
  const t = await getTranslations({ locale, namespace: 'priceIndex.meta' });
  return {
    title: t('methodTitle'),
    description: t('methodDescription'),
    alternates: alternatesPubliques('/price-index/method', locale as Locale, LANGUES_DE_L_INDICE),
    openGraph: {
      title: t('methodTitle'),
      description: t('methodDescription'),
      type: 'article',
      siteName: 'Takussan',
      locale: LOCALE_OPEN_GRAPH[locale as Locale],
    },
  };
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  if (!estLangueDeLIndice(locale)) notFound();
  return <PageDeLaMethode locale={locale as Locale} />;
}
