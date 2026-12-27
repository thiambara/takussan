import { origineSite } from '@/lib/alternates';
import type { MaillonDuFil } from '@/lib/fil-d-ariane';
import { type NoeudJsonLd, urlAbsolue } from '@/lib/jsonld';

import type { EnTeteDeGuide } from './contenu';
import type { LangueDeGuide } from './langues';

/**
 * Le JSON-LD d'un guide — TCK-3029 (ADR-0141 § 5 : « `author`, `reviewedBy` en JSON-LD »).
 *
 * ⚠ **`reviewedBy` n'est pas une propriété d'`Article`** dans schema.org : son domaine est
 * `WebPage` (avec `lastReviewed`). L'écrire sur l'`Article` produirait un avertissement de chaque
 * validateur, et un moteur l'ignorerait. Le relecteur est donc porté par la page qui publie
 * l'article (`mainEntityOfPage`), et l'`Article` garde `author` et `dateModified`. Il n'y est que si la
 * relecture a eu lieu (`reviewedOn`, TCK-3466).
 *
 * `author` est la rédaction (une `Organization`) : le texte est rédigé par l'IA pour Takussan, et
 * c'est la RELECTURE qu'une personne signe. Aucune `datePublished` : le dépôt ne la connaît pas, et
 * une date inventée est pire qu'une date absente.
 */
export function jsonLdDuGuide(guide: EnTeteDeGuide, langue: LangueDeGuide): NoeudJsonLd {
  const url = urlAbsolue(`/guides/${guide.slug}`, langue);
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    '@id': `${url}#article`,
    headline: guide.title,
    description: guide.description,
    inLanguage: langue,
    url,
    dateModified: guide.updated,
    author: { '@type': 'Organization', name: guide.author },
    publisher: { '@id': `${origineSite()}/#organisation` },
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': url,
      ...(guide.reviewedOn !== null && {
        reviewedBy: { '@type': 'Person', name: guide.reviewedBy },
        lastReviewed: guide.reviewedOn,
      }),
    },
  };
}

/** Les maillons du fil d'un guide : accueil → guides → le guide (non cliquable, comme à l'écran). */
export function maillonsDuGuide(
  libelles: { readonly accueil: string; readonly guides: string },
  titre?: string,
): readonly MaillonDuFil[] {
  return [
    { libelle: libelles.accueil, href: '/' },
    titre ? { libelle: libelles.guides, href: '/guides' } : { libelle: libelles.guides },
    ...(titre ? [{ libelle: titre }] : []),
  ];
}
