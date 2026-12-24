import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';

import { IndexDesGuides } from '@/components/guides/IndexDesGuides';
import { alternatesPubliques } from '@/lib/alternates';
import { guidesDeLaLangue, tousRelus } from '@/lib/guides/contenu';
import { LANGUES_DES_GUIDES, estLangueDeGuide } from '@/lib/guides/langues';

type Props = { readonly params: Promise<{ locale: string }> };

/**
 * `/[locale]/guides` — l'index des guides (TCK-3029, ADR-0141 § 5). `fr` et `en` seulement :
 * `/wo/guides` répond 302 vers `/fr/guides` dans `src/proxy.ts` ; si une requête y arrivait quand
 * même, la page rend 404 plutôt que du français sous une URL wolof.
 */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!estLangueDeGuide(locale)) notFound();
  const t = await getTranslations({ locale, namespace: 'guides.meta' });
  return {
    title: t('indexTitle'),
    description: t(tousRelus(await guidesDeLaLangue(locale)) ? 'indexDescriptionReviewed' : 'indexDescription'),
    alternates: alternatesPubliques('/guides', locale, LANGUES_DES_GUIDES),
  };
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  if (!estLangueDeGuide(locale)) notFound();
  return <IndexDesGuides langue={locale} guides={await guidesDeLaLangue(locale)} />;
}
