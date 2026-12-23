import type { Locale } from '@/i18n/config';

import { type DomainesDeFacette, cheminCanoniqueDeLaListe, filtresCanoniques } from './canonique';
import { cheminCanoniqueDesProfils } from './canonique-profils';
import type { MaillonDuFil } from './fil-d-ariane';
import { type NoeudJsonLd, sansVides, urlAbsolue } from './jsonld';

/**
 * Les données structurées des LISTES publiques et des fils d'Ariane des pages qui n'en avaient pas
 * — TCK-3020, ADR-0141 § 4.
 *
 * ════════════════════════════════════════════════════════════════════════════════════════════════
 * `ItemList` : LES BIENS OU LES PROFILS QUE LA PAGE AFFICHE, PAS UN DE PLUS
 * ════════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Le patron « page de résumé » de Google : chaque `ListItem` porte sa `position` et l'URL ABSOLUE et
 * PRÉFIXÉE de sa fiche. La liste est construite depuis le résultat que la page rend déjà (aucune
 * requête de plus) ; une liste vide ou en panne n'émet RIEN — un `ItemList` vide affirmerait une
 * page sans contenu que l'écran, lui, signale comme une erreur.
 *
 * `position` est le RANG dans la liste entière (`décalage + i + 1`) : la page 3 commence à 37, pas
 * à 1 — c'est ce que la pagination affiche.
 *
 * ════════════════════════════════════════════════════════════════════════════════════════════════
 * LES FILS D'ARIANE : DES LIBELLÉS QUE LA PAGE PORTE DÉJÀ, DES `item` CANONIQUES D'EUX-MÊMES
 * ════════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Ces pages n'AFFICHENT pas de fil (seule la fiche de bien en a un, `PropertyBreadcrumb`). Le
 * balisage décrit donc leur place dans la hiérarchie que la navigation montre — onglets de
 * l'annuaire « Agences » / « Agents », filtres de la liste — avec des libellés déjà présents à
 * l'écran. Même invariant que `maillonsDeFiche` : **tout `item` est une URL canonique d'elle-même**
 * ; un maillon dont la canonique ne retient pas la clé reste un libellé, sans `item`.
 */

/** Un élément de liste : ce que la page affiche de lui et le chemin public (sans langue) de sa fiche. */
export type ElementDeListe = {
  readonly nom: string;
  readonly chemin: string;
};

export function jsonLdListe(
  elements: readonly ElementDeListe[],
  locale: Locale,
  decalage = 0,
): NoeudJsonLd | null {
  const retenus = elements.filter((e) => e.chemin !== '' && e.nom !== '');
  if (retenus.length === 0) return null;
  const depart = Number.isFinite(decalage) && decalage > 0 ? Math.floor(decalage) : 0;

  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    numberOfItems: retenus.length,
    itemListElement: retenus.map((e, i) =>
      sansVides({
        '@type': 'ListItem',
        position: depart + i + 1,
        name: e.nom,
        url: urlAbsolue(e.chemin, locale),
      }),
    ),
  };
}

/** Les biens d'une page de `/properties` — un slug vide n'a pas de fiche et n'est pas listé. */
export function elementsDeBiens(
  biens: readonly { readonly slug: string; readonly title: string }[],
): ElementDeListe[] {
  return biens
    .filter((b) => typeof b.slug === 'string' && b.slug !== '')
    .map((b) => ({ nom: b.title, chemin: `/properties/${encodeURIComponent(b.slug)}` }));
}

/** Les profils d'une page d'annuaire (`base` = `/agencies` ou `/agents`). */
export function elementsDeProfils(
  base: string,
  profils: readonly { readonly slug: string; readonly nom: string }[],
): ElementDeListe[] {
  return profils
    .filter((p) => typeof p.slug === 'string' && p.slug !== '')
    .map((p) => ({ nom: p.nom, chemin: `${base}/${encodeURIComponent(p.slug)}` }));
}

/** Les libellés d'un fil, pris aux dictionnaires par l'appelant (serveur). */
export type LibellesDuFilDeListe = {
  readonly accueil: string;
  readonly louer: string;
  readonly acheter: string;
};

/**
 * Le fil de la liste FILTRÉE : accueil → contrat → ville → quartier, d'après les SEULES facettes
 * que la canonique retient. Chaque maillon pointe vers la canonique du préfixe de la chaîne, et
 * seulement si elle retient la clé qu'il ajoute (même règle que `hrefDuQuartier` / `hrefDeLaVille`).
 *
 * `null` quand la chaîne se réduit à l'accueil : la liste nue n'a pas de fil à déclarer.
 */
export function maillonsDeLaListe(
  params: URLSearchParams,
  domaines: DomainesDeFacette,
  libelles: LibellesDuFilDeListe,
): MaillonDuFil[] | null {
  const retenus = filtresCanoniques(params, domaines);
  const maillons: MaillonDuFil[] = [{ libelle: libelles.accueil, href: '/' }];
  const prefixe = new URLSearchParams();

  const ajouter = (parametre: string, valeur: string, libelle: string) => {
    prefixe.set(parametre, valeur);
    const chemin = cheminCanoniqueDeLaListe(prefixe, domaines);
    const [, requete = ''] = chemin.split('?');
    maillons.push(new URLSearchParams(requete).has(parametre) ? { libelle, href: chemin } : { libelle });
  };

  const contrat = retenus.get('contract_type');
  if (contrat === 'rent' || contrat === 'sale') {
    ajouter('contract_type', contrat, contrat === 'rent' ? libelles.louer : libelles.acheter);
  }
  const ville = retenus.get('city');
  if (ville) ajouter('city', ville, ville);
  const quartier = retenus.get('location');
  if (ville && quartier) ajouter('location', quartier, quartier);

  return maillons.length > 1 ? maillons : null;
}

/**
 * Le fil d'un onglet de l'annuaire : accueil → « Agences » (ou « Agents ») → ville certifiée.
 *
 * La ville n'entre que CERTIFIÉE par l'API (`verdictDeFacette`), comme dans la canonique de la page.
 */
export function maillonsDeLAnnuaire(
  base: string,
  libelles: { readonly accueil: string; readonly onglet: string },
  villeCertifiee: string | null,
): MaillonDuFil[] {
  const maillons: MaillonDuFil[] = [
    { libelle: libelles.accueil, href: '/' },
    { libelle: libelles.onglet, href: base },
  ];
  if (villeCertifiee) {
    maillons.push({
      libelle: villeCertifiee,
      href: cheminCanoniqueDesProfils(base, new URLSearchParams(), villeCertifiee),
    });
  }
  return maillons;
}

/** Le fil d'une fiche de profil : accueil → « Agences » (ou « Agents ») → le nom affiché. */
export function maillonsDuProfil(
  base: string,
  slug: string,
  libelles: { readonly accueil: string; readonly onglet: string; readonly nom: string },
): MaillonDuFil[] {
  return [
    { libelle: libelles.accueil, href: '/' },
    { libelle: libelles.onglet, href: base },
    { libelle: libelles.nom, href: `${base}/${encodeURIComponent(slug)}` },
  ];
}
