import type { Locale } from '@/i18n/config';

import { type NoeudJsonLd, sansVides, urlAbsolue } from './jsonld';
import type { LieuDto } from './places/lieux';

/**
 * TCK-3028 (ADR-0141 § 1, § 5) — le `Place` d'une page de lieu, et le `WebPage` qui porte la signature de son
 * texte relu (`author`, `reviewedBy`, `dateModified`).
 *
 * ⚠ Pas de texte publié, pas de `WebPage` signé : on n'écrit jamais une relecture qui n'a pas eu lieu. La
 * langue du texte (`inLanguage`) est la SIENNE — sous `/wo`, le texte servi est le français (ADR-0141 § 5).
 */
export function jsonLdLieu(lieu: LieuDto, chemin: string, locale: Locale): NoeudJsonLd {
  const ville = lieu.type === 'city' ? lieu.name : lieu.city?.name;
  const url = urlAbsolue(chemin, locale);
  const place = sansVides({
    '@type': 'Place',
    name: lieu.name,
    url,
    image: lieu.photo ?? undefined,
    address: sansVides({
      '@type': 'PostalAddress',
      addressLocality: ville,
      addressRegion: lieu.region?.name,
      addressCountry: 'SN',
    }),
    geo:
      lieu.latitude !== null && lieu.longitude !== null
        ? { '@type': 'GeoCoordinates', latitude: lieu.latitude, longitude: lieu.longitude }
        : undefined,
    containedInPlace:
      lieu.type === 'neighborhood' && lieu.city
        ? { '@type': 'City', name: lieu.city.name, url: urlAbsolue(`/places/${encodeURIComponent(lieu.city.slug)}`, locale) }
        : undefined,
  });

  const texte = lieu.text;
  if (!texte) return { '@context': 'https://schema.org', ...place };

  return sansVides({
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    url,
    inLanguage: texte.locale,
    about: place,
    // TCK-3132 — la rédaction est une organisation, comme l'auteur d'un guide ; toute autre signature, une personne.
    author: texte.author_name
      ? { '@type': texte.signed_by_editorial_team ? 'Organization' : 'Person', name: texte.author_name }
      : undefined,
    reviewedBy: texte.reviewed_by ? { '@type': 'Person', name: texte.reviewed_by } : undefined,
    datePublished: texte.published_at ?? undefined,
    dateModified: texte.updated_at ?? undefined,
  });
}
