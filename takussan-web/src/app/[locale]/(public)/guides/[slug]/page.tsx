import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { GabaritDuGuide } from '@/components/guides/GabaritDuGuide';
import { alternatesPubliques } from '@/lib/alternates';
import { chargerLesGuides, guideDe, guidesDeLaLangue } from '@/lib/guides/contenu';
import { LANGUES_DES_GUIDES, estLangueDeGuide } from '@/lib/guides/langues';
import { LOCALE_OPEN_GRAPH } from '@/lib/partage/locale-open-graph';

type Props = { readonly params: Promise<{ locale: string; slug: string }> };

/**
 * `/[locale]/guides/[slug]` — un guide (TCK-3029, ADR-0141 § 5), rendu serveur, signé et daté.
 *
 * ⚠ `generateStaticParams` est la GARDE DU BUILD : il lit TOUS les guides par le chargeur, qui lève
 * en nommant le fichier au premier défaut (`reviewedBy` absent, langue manquante, composant hors
 * liste, lien vers une langue…). `next build` échoue donc sur un guide non relu.
 *
 * Le slug de l'URL est CHERCHÉ dans l'index des guides, jamais joint à un chemin de fichier.
 */
export async function generateStaticParams(): Promise<{ locale: string; slug: string }[]> {
  const guides = await chargerLesGuides();
  return [...guides.keys()].flatMap((slug) => LANGUES_DES_GUIDES.map((locale) => ({ locale, slug })));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!estLangueDeGuide(locale)) notFound();
  const guide = await guideDe(slug, locale);
  if (!guide) notFound();
  return {
    title: guide.title,
    description: guide.description,
    // `hreflang` `fr`, `en` et `x-default` seulement : le wolof redirige (ADR-0141 § 5).
    alternates: alternatesPubliques(`/guides/${guide.slug}`, locale, LANGUES_DES_GUIDES),
    // Remplace celui du layout EN ENTIER (Next fusionne par clé de premier niveau) : tout est redit.
    openGraph: {
      title: guide.title,
      description: guide.description,
      type: 'article',
      modifiedTime: guide.updated,
      siteName: 'Takussan',
      locale: LOCALE_OPEN_GRAPH[locale],
    },
  };
}

export default async function Page({ params }: Props) {
  const { locale, slug } = await params;
  if (!estLangueDeGuide(locale)) notFound();
  const guide = await guideDe(slug, locale);
  if (!guide) notFound();
  const autres = (await guidesDeLaLangue(locale)).filter((g) => g.slug !== guide.slug);
  return <GabaritDuGuide guide={guide} autres={autres} />;
}
