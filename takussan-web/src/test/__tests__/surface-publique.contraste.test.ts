/**
 * LE CONTRASTE DE TOUTE LA SURFACE PUBLIQUE, SUR UN PÉRIMÈTRE DÉRIVÉ — TCK-458.
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * CE QUE CE FICHIER CORRIGE, ET QUI N'EST PAS UN COUPLE DE COULEURS
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 *
 * TCK-440 a livré une mesure de contraste JUSTE — `chrome-publique.contraste.test.tsx`, qui calcule
 * le ratio WCAG sur le fond réel remonté du DOM, dans les deux thèmes, sur `--card` comme sur
 * `--background`. Elle couvrait **deux composants** : la navbar et le pied de page.
 *
 * Pendant ce temps, la pastille de type de contrat rendait du texte à **4,22:1** sur TOUTES les
 * cartes de bien du site public. *Une mesure juste sur un périmètre étroit produit une fausse
 * assurance : on croit avoir mesuré « le contraste », on a mesuré deux fichiers.*
 *
 * Le défaut n'est donc pas dans la mesure, il est dans le **périmètre énuméré à la main**. Celui
 * de ce fichier est DÉRIVÉ : les pages de `app/[locale]/(public)` sont lues sur le système de
 * fichiers, et leur CLÔTURE D'IMPORT donne la surface. **Un composant neuf y entre sans que
 * personne l'y déclare**, du jour où une page publique l'importe — c'est l'AC2, et c'est le point
 * du ticket.
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * POURQUOI LE THÈME CLAIR SEUL EST UNE GARDE, ET LE SOMBRE UN RELEVÉ
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 *
 * Aucun composant de la surface publique n'est sous une portée `.dark` : la classe existe, elle
 * est posée en toutes lettres, mais seulement dans la console super-admin (TCK-459). Les mesures
 * « en sombre » ci-dessous gardent donc la COHÉRENCE des jetons, pas la lisibilité d'un écran
 * existant — la distinction est celle de `contraste-wcag.ts`, et elle est reprise ici plutôt que
 * supposée.
 *
 * ⚠ **La tolérance est CONDITIONNELLE et GARDÉE, pas affirmée** : `portees-sombres.test.ts`
 * échoue le jour où un composant de cette surface se retrouve sous une portée `.dark`. C'est ce
 * qui distingue « on sait que c'est inatteignable » de « on l'espère ».
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * LES TROIS ENSEMBLES QUE CE FICHIER TIENT, ET POURQUOI AUCUN N'EST UNE LISTE DE COMPOSANTS
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 *
 *  · {@link DETTES} — les couples SOUS LE SEUIL qui existaient avant ce ticket, chacun avec son
 *    ratio mesuré et son motif. Ce n'est pas un périmètre, c'est une ARDOISE : la garde échoue si
 *    un couple neuf apparaît (il n'y est pas), ET si un couple consigné disparaît ou change de
 *    valeur (il faut alors le retirer, pas le laisser couvrir autre chose).
 *  · {@link FICHIERS_HORS_JETONS} — le compte des fichiers de la surface qui portent encore une
 *    échelle Tailwind brute (`text-stone-600`…). Aucune valeur du design system ne leur
 *    correspond : les mesurer demanderait de recopier ici une seconde palette. Leur conversion est
 *    le sujet de la famille TCK-440. Le compte est un CLIQUET À DEUX SENS.
 *  · les encres inverses sans fond déclaré, comptées par {@link ENCRES_INVERSES} — le trou est
 *    décrit dans `couples-de-contraste.ts`.
 */
import { readdirSync, statSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { estIgnoreParGit } from '../ignores-git.mjs';

import { describe, expect, it } from 'vitest';

import { RACINE_SRC, clotureDImport } from '../analyse-statique';
import {
  JETONS_CLAIR,
  JETONS_SOMBRE,
  SEUIL_AA_TEXTE,
  contraste,
  fmt,
  pireFondSurMedia,
} from '../contraste-wcag';
import { type CoupleMesure, cleDuCouple, couplesDesFichiers, couplesDuFichier } from '../couples-de-contraste';

/** Les fichiers que Next monte pour une route — la racine de la dérivation. */
const FICHIERS_DE_ROUTE = /^(page|layout|template|default|error|loading|not-found)\.tsx$/;

function pointsDEntree(racine: string): string[] {
  const out: string[] = [];
  const descendre = (dir: string) => {
    for (const entree of readdirSync(dir)) {
      const chemin = join(dir, entree);
      if (estIgnoreParGit(chemin)) continue; // TCK-3093 : ce qu'ignore git n'est pas du dépôt
      if (statSync(chemin).isDirectory()) descendre(chemin);
      else if (FICHIERS_DE_ROUTE.test(entree)) out.push(chemin);
    }
  };
  descendre(racine);
  return out.sort();
}

const ENTREES = pointsDEntree(join(RACINE_SRC, 'app', '[locale]', '(public)'));
const SURFACE = clotureDImport(ENTREES).filter((f) => f.endsWith('.tsx'));

/**
 * L'ARDOISE — les couples sous le seuil ANTÉRIEURS à TCK-458, mesurés le 2026-08-29.
 *
 * Chaque entrée porte sa clé exacte (`fichier · encre sur fond`), son ratio et son motif. Ce sont
 * des dettes CONSIGNÉES, pas des exemptions : elles sont mesurées à chaque exécution, et la garde
 * échoue si l'une bouge — dans un sens comme dans l'autre.
 *
 * ⚠ Elles se répartissent en quatre familles, et il faut les distinguer avant d'en corriger une :
 *
 *  1. **Sous-jacent inconnu** (`pire` = vrai) — une plaque translucide dont le fichier ne dit pas
 *     sur quoi elle se pose. La mesure est le PIRE CAS des 256 gris, donc pessimiste par
 *     construction : le lightbox pose son texte blanc sur un `bg-scrim/90` que le lecteur statique
 *     ne voit pas (c'est un FRÈRE de portail, pas un ancêtre). Ne pas « corriger » ces couples
 *     sans avoir regardé où le composant est réellement posé.
 *  2. **Boutons primaires au survol** — `hover:bg-primary/80` sous `text-primary-foreground`
 *     tombe à 3,45:1 : l'alpha du survol mange la marge. Défaut réel, hors de ce ticket.
 *     *(Fermée le 2026-11-16 par TCK-487 : survol opaque `hover:bg-primary-deep`.)*
 *  3. **`text-border` en séparateur ou en étoile vide** — 1,20 à 1,26:1, au seuil non textuel de
 *     3:1. Défaut réel et de faible gravité.
 *  4. **Aplats de `--primary` sous de l'encre `--primary`** — le même motif que TCK-444 relève sur
 *     `ProfileBadge` : du texte sur un aplat de sa propre couleur. Défaut réel.
 */
/**
 * La clé d'une entrée SANS son « pire pixel » : le pixel du sous-jacent inconnu est un résultat du balayage, qui
 * dépend des valeurs de la palette — une nouvelle palette (ADR-0145) le déplace sans que le couple change. Il
 * reste écrit dans l'entrée, pour le lecteur ; il ne sert plus à la retrouver.
 */
const sansPixel = (cle: string) => cle.replace(/ \(pire pixel \d+\)/, '');

const DETTES: readonly (readonly [string, number, string])[] = [
  // ── 1. Sous-jacent inconnu ────────────────────────────────────────────────────────────────────
  ['app/[locale]/(public)/properties/[slug]/components/PropertyLightbox.tsx · text-white sur bg-white/10 sur un sous-jacent inconnu (pire pixel 255)', 1.00, 'le fond réel est le `bg-scrim/90` du Backdrop, frère de portail — invisible au lecteur statique'],
  ['app/[locale]/(public)/properties/[slug]/components/PropertyLightbox.tsx · text-white sur hover:bg-white/20 sur un sous-jacent inconnu (pire pixel 255)', 1.00, 'idem, état survolé'],
  ['components/search/SearchAutocomplete.tsx · text-primary-foreground/80 sur bg-card/10 sur un sous-jacent inconnu (pire pixel 249)', 1.00, 'variante `navbar`, posée sur la barre `bg-foreground` de `AppTopbar` — un ancêtre d’un autre fichier'],
  ['components/search/SearchAutocomplete.tsx · text-primary-foreground/80 sur hover:bg-card/20 sur un sous-jacent inconnu (pire pixel 248)', 1.00, 'idem, état survolé'],
  // ── 2. Boutons primaires au survol ────────────────────────────────────────────────────────────
  // VIDE depuis le 2026-11-16 (TCK-487, option b) : les six entrées (`PropertyReservationDialog`
  // `hover:bg-primary/80` à 3,45:1, les trois `not-found` et `CompareFloatingBar` en
  // `hover:bg-primary/90` à 4,18-4,21:1) survolent désormais en `hover:bg-primary-deep` OPAQUE,
  // comme `ui/button.tsx` depuis TCK-2597 : 7,64:1 en clair, 6,78:1 en sombre. Le jeton `--primary`
  // n'a pas changé ; seuls les sites qui échouaient ont bougé.
  // ── 3. `text-border` non textuel ──────────────────────────────────────────────────────────────
  // Les six entrées des cartes (`PropertyCard{Compact,Standard,Listing}`) sont sorties le
  // 2026-09-16 : leur séparateur « • » est désormais posé par `cards/CardMeta.tsx`, en
  // `text-muted-foreground/50` (revue design).
  ['components/public/profile/ReviewsSection.tsx · text-border sur #ffffff (ancêtre) sur --card', 1.26, 'étoile VIDE d’une note ; seuil non textuel 3:1'],
  ['components/public/profile/ReviewsSection.tsx · text-border sur #ffffff (ancêtre) sur --background', 1.26, 'idem'],
  // ── 4. Aplats de --primary sous encre --primary ───────────────────────────────────────────────
  // Laissée le 2026-11-16 (TCK-487, option b) : le pire cas statique est un artefact du lecteur ;
  // sur son fond réel (`--background` de la page de recherche) le couple rend 4,55:1, conforme.
  ['components/search/SearchToolbar.tsx · text-primary sur bg-primary/8 sur un sous-jacent inconnu (pire pixel 108)', 1.00, 'texte sur un aplat de sa propre couleur — motif de TCK-444'],
  // `SearchAutocomplete.tsx · text-primary sur bg-primary/15` est sortie le 2026-10-15 (TCK-657) :
  // le `<mark>` porte `text-[var(--primary-deep)]` sur `bg-primary/10`. La valeur arbitraire échappe
  // à ce lecteur ; `search/__tests__/pastille-et-surlignage.contraste.test.ts` la mesure sur le
  // menu `bg-card`, ses lignes active et survolée comprises, dans les deux thèmes.
  // `FilterSidebar.tsx · text-primary sur bg-primary/5` est sortie le 2026-10-12 (TCK-633, lot E) :
  // c'était la bascule « Meublé uniquement », remplacée par trois puces (indifférent, oui, non).
  // `FormSuccess.tsx · text-success sur bg-success/5` est sortie le 2026-11-09 (TCK-2510) sans que
  // le fichier change : `bookings/BookingTunnel.tsx` importe `FormGlobalError` depuis
  // `forms/FormError` et non plus le barrel `@/components/forms` (react-hook-form hors des pages
  // publiques). C'était le seul chemin des pages publiques vers `FormSuccess` : le fichier quitte
  // la clôture d'import, avec `FormInput`, `FormCheckbox`, `FormTextarea`, `FormAmountInput` et
  // `FormDatePicker`. C'est le périmètre qui rétrécit, pas un couple corrigé.
  /*
   * ⚠ LES QUATRE SUIVANTES SONT APPARUES LE 2026-08-30 SANS QU'AUCUN DE CES FICHIERS NE CHANGE.
   *
   * Elles ne sont pas une régression : `--destructive` était déclaré en `oklch(…)` et donc
   * IRRÉSOLVABLE pour ce harnais, qui le rangeait en `horsJetons` — compté, jamais mesuré.
   * TCK-480 l'a converti en hexadécimal à la source ; les couples qui l'emploient sont devenus
   * mesurables, et le pire cas des 256 gris leur donne 1,00:1 comme à toute la famille 4.
   *
   * *Un jeton irrésolvable ne produit pas un rouge, il produit un silence* — et c'est ce
   * silence-là qui a laissé le ton `danger` sous AA pendant des mois (TCK-471, TCK-472).
   *
   * Le fond RÉEL de ces quatre-là est `--card` ou `--background`, jamais un gris arbitraire :
   * `scripts/check-destructive-contrast.mjs` les mesure sur les trois surfaces réelles et rend
   * 4,93:1 au pire en clair. Ne pas les « corriger » ici : il n'y a rien à corriger, il y a un
   * sous-jacent que le lecteur statique ne voit pas.
   */
  ['components/forms/FormError.tsx · text-destructive sur bg-destructive/5 sur un sous-jacent inconnu (pire pixel 92)', 1.00, 'aplat de sa propre couleur, sous-jacent invisible au lecteur statique — mesuré 6,05:1 sur `--background` réel'],
  ['components/search/SearchToolbar.tsx · hover:text-destructive sur hover:bg-destructive/10 sur un sous-jacent inconnu (pire pixel 95)', 1.01, 'idem, état survolé'],
  ['components/favorites/PanneauDesFavoris.tsx · hover:text-destructive sur hover:bg-destructive/10 sur un sous-jacent inconnu (pire pixel 95)', 1.01, 'idem, état survolé de la croix « retirer » (2026-09-16, conversion `red` → `destructive`) — le fond réel est le `--card` du popover, que `check-destructive-contrast.mjs` mesure ≥ 4,55:1'],
  ['components/ui/destructive-banner.tsx · text-destructive sur bg-destructive/10 sur un sous-jacent inconnu (pire pixel 95)', 1.01, 'idem'],
  // TCK-2390 — `ui/warning-banner.tsx` entre dans la surface par `auth/CodeDePreproduction.tsx`, que la page de
  // réclamation du Radar (`/claim/[token]`) affiche HORS PRODUCTION seulement (ADR-0060). Même motif que la bannière
  // destructive : l'aplat de sa propre encre sur un fond que le fichier ne pose pas. Mesuré sur les fonds réels :
  // `--warning` sur 10 % de lui-même au-dessus de `--background` 5,17:1, de `--card` 5,42:1.
  ['components/ui/warning-banner.tsx · text-warning sur bg-warning/10 sur un sous-jacent inconnu (pire pixel 97)', 1.00, 'aplat de sa propre couleur, sous-jacent invisible au lecteur statique — 5,17:1 sur `--background` réel'],
  // Vague 2 de l'audit UX (2026-11-09) — quatre pastilles du même motif, aplat de sa propre encre
  // sur un fond que le fichier ne pose pas. Le fond réel a été relevé chez l'appelant, puis
  // mesuré avec `composer` et `contraste` de `contraste-wcag.ts` (l'aplat composé sur le fond
  // réel, puis l'encre sur l'aplat) :
  //  · `PayLinkReception` (TCK-2505) : la page `/pay/[token]` le monte dans `CoqueDeLien`, dont
  //    le panneau intérieur est `bg-background` au téléphone comme en bureau (le `lg:bg-muted` est
  //    l'extérieur du panneau) ;
  //  · `CarteDeLien` (TCK-2514) : même coque, pour toutes les pages par lien (alertes,
  //    désinscriptions, réclamation, partage), sans fond ajouté par les appelants du ton `succes` ;
  //  · `CompareColonnes` (TCK-2509) : la cellule repose sur la page du comparateur, `bg-surface`
  //    de `CompareClient`, #fcf9f3 comme `--background`.
  ['components/pay/PayLinkReception.tsx · text-warning sur bg-warning/10 sur un sous-jacent inconnu (pire pixel 97)', 1.00, 'pastille « en retard » — 5,17:1 sur `--background` réel, 5,42:1 sur `--card`'],
  ['components/pay/PayLinkReception.tsx · text-success sur bg-success/12 sur un sous-jacent inconnu (pire pixel 97)', 1.01, 'pastille de la coche d’un lien réglé (non textuel, 3:1) — 4,98:1 sur `--background` réel, 5,22:1 sur `--card`'],
  ['components/lien-public/CarteDeLien.tsx · text-success sur bg-success/12 sur un sous-jacent inconnu (pire pixel 97)', 1.01, 'pictogramme du ton `succes` — 4,98:1 sur `--background` réel, 5,22:1 sur `--card`'],
  ['components/compare/CompareColonnes.tsx · text-success sur bg-success/10 sur un sous-jacent inconnu (pire pixel 97)', 1.01, 'valeur « meilleure » d’une ligne — 5,12:1 sur `--background` réel (`bg-surface`), 5,37:1 sur `--card`'],
];

/**
 * Le nombre de fichiers de la surface publique dont un couple n'a PAS PU être résolu.
 *
 * ⚠ **Cliquet à DEUX sens.** Il descend quand la famille TCK-440 convertit un fichier : c'est le
 * geste attendu, et corriger ce chiffre en fait partie. Il ne doit jamais monter. *Un cliquet à
 * sens unique est une tolérance, pas une garde.*
 *
 * ⚠⚠ **54 → 43 le 2026-08-30, et PAS par une conversion de fichier.** Ce compte s'appelait « les
 * fichiers qui portent une échelle Tailwind brute », et c'était une description trop étroite de
 * ce qu'il mesure : il compte les couples IRRÉSOLVABLES, quelle qu'en soit la cause. Onze
 * fichiers y figuraient parce que `--destructive` était déclaré en `oklch(…)`, forme que ce
 * harnais ne lit pas. TCK-480 l'a converti en hexadécimal — les onze en sont sortis d'un coup,
 * sans qu'une ligne n'y soit touchée.
 *
 * *Un cliquet dit « ce chiffre a bougé » ; il ne dit jamais POURQUOI, et le nom qu'on lui donne
 * oriente la réponse.* Celui-ci a failli faire chercher onze conversions qui n'ont pas eu lieu.
 *
 * ⚠ **43 → 42 le 2026-08-30, et CETTE fois par une conversion de fichier** — la seule cause que
 * le nom du compteur laissait attendre, et la première à se produire depuis qu'il existe.
 * `components/compare/CompareFloatingBar.tsx` a été redessiné : il portait `bg-white/95`,
 * `border-stone-200`, `text-stone-900`, `text-stone-500` et `bg-stone-100` — cinq couples
 * qu'aucune valeur du design system ne décrivait, donc irrésolvables. Il n'écrit plus que des
 * jetons (`bg-card`, `border-border`, `text-foreground`, `text-muted-foreground`, `bg-muted`),
 * et ses couples sont désormais MESURÉS au lieu d'être comptés.
 */
/*
 * ⚠ **42 → 5 le 2026-09-16, par conversion de fichiers (revue design des interfaces).** Le groupe
 * du site public a passé aux jetons l'échelle `stone` et les teintes brutes (`red`, `emerald`,
 * `amber`, `sky`, `bg-white`) de la fiche du bien, des cartes, du comparateur, des favoris, de la
 * carte et de la réservation : leurs couples sont désormais MESURÉS au lieu d'être comptés.
 */
/*
 * ⚠ **5 → 1 le 2026-12-16, par un JETON devenu lisible (TCK-3092, ADR-0145).** Les tables de contraste
 * sont désormais dérivées du module engendré de la palette, qui porte TOUS les jetons de `:root` :
 * `--popover-foreground`, qu'aucune recopie à la main n'avait pris, y est. `ui/dialog`, `ui/dropdown-menu`,
 * `ui/popover` et `ui/select` (`text-popover-foreground`) sont MESURÉS au lieu d'être comptés ; reste
 * `ui/avatar`.
 */
const FICHIERS_HORS_JETONS = 1;

/**
 * Idem pour les encres inverses laissées de côté (cf. `couples-de-contraste.ts`).
 *
 * **150 → 151 le 2026-08-30 (TCK-491).** Cause : le rappel sous le filtre « Statut foncier » de
 * `FilterSidebar.tsx`, `text-[11px] text-muted-foreground` — les MÊMES classes que les onze autres
 * rappels du même fichier, déjà comptés ici. Le groupe ne déclare pas de fond parce qu'aucun de
 * ces rappels ne le fait : le fond est celui du panneau, posé par un ancêtre.
 *
 * *Écrire ce couple autrement pour ne pas faire monter le compteur aurait rendu ce rappel
 * différent de ses onze voisins* — le cliquet dirait vrai, et l'écran serait moins cohérent.
 *
 * **151 → 154 le 2026-08-30**, et les trois viennent du même fichier : `CompareFloatingBar.tsx`
 * redessiné, qui écrit désormais `text-muted-foreground` là où il écrivait `text-stone-500`.
 * Le compteur monte donc parce qu'un fichier est PASSÉ AUX JETONS — c'est le même geste qui fait
 * descendre {@link FICHIERS_HORS_JETONS} de 43 à 42, vu par l'autre trou.
 *
 * *Les deux compteurs bougent en sens opposés sur un seul changement, et aucun des deux n'est
 * une régression* : une encre en échelle brute était comptée comme irrésolvable ; la même encre
 * en jeton inverse est comptée comme non mesurée faute de fond DÉCLARÉ. Le fond réel est celui
 * du panneau (`bg-card/95`, posé par l'ancêtre), et `--muted-foreground` #6e655a y tient
 * largement AA — mais le déclarer sur chacun des trois éléments serait écrire un fond pour
 * satisfaire un compteur, sur des enfants qui n'en ont aucun besoin à l'écran.
 *
 * **154 → 155 le 2026-09-03 (TCK-507).** Cause : `FilterSidebar.tsx` n'a plus de champ
 * « Recherche avancée » — il affiche le `q` de l'URL dans une pastille, et l'icône `Search` de
 * cette pastille porte `text-muted-foreground` sans fond sur l'élément lui-même. Le fond est
 * celui de la pastille (`bg-muted/40`, posé par le parent, sur le panneau). L'icône est
 * `aria-hidden` : c'est un ornement, pas un texte, et le seuil de 4,5:1 ne la concerne pas.
 * Prouvé par ablation : l'ancien fichier remis en place, le compte retombe à 154.
 *
 * **155 → 156 le 2026-09-11 (TCK-508).** Cause : les pastilles « État du bien » de
 * `FilterSidebar.tsx`, dont l'état inactif écrit `border-border text-muted-foreground` — les MÊMES
 * classes que les pastilles de type de bien du même panneau, déjà comptées. Même raisonnement que
 * TCK-491 : le fond est celui du panneau, posé par un ancêtre. Mesuré en listant les encres
 * inverses des neuf fichiers touchés : la seule entrée située dans les lignes AJOUTÉES est
 * `FilterSidebar.tsx:536` ; le badge `NewBuildChip` (plaque `bg-card` déclarée), l'en-tête et les
 * caractéristiques de la fiche n'en ajoutent aucune.
 *
 * **156 → 154 le 2026-09-11.** Cause : la section « Mots-clés » de `FilterSidebar.tsx` est
 * supprimée — `q` se lit et se modifie désormais dans le champ de recherche de la `Navbar`, qui le
 * relit dans l'URL. Les deux encres qui partent sont celles de sa pastille : l'icône `Search`
 * (l'entrée TCK-507 ci-dessus) et le bouton d'effacement, tous deux `text-muted-foreground` sans
 * fond sur l'élément. Mesuré : l'arbre sans la modification compte 156 et passe.
 *
 * **154 → 155 le 2026-09-16 (retours d'administration).** Cause : `BoutonRetour.tsx`, le lien
 * « Retour » ajouté aux fiches d'agent et d'agence, écrit `text-muted-foreground` au repos et ne
 * pose un fond (`hover:bg-muted`) qu'au survol. Au repos, le fond est celui de la fiche (la carte
 * du héros, posée par un ancêtre). Mesuré en relevant les encres inverses de la surface avec et
 * sans la modification : l'unique entrée ajoutée est `components/shared/BoutonRetour.tsx`.
 *
 * **155 → 235 le 2026-09-16 (revue design des interfaces), par conversion aux jetons.**
 * Le mécanisme est celui de 151 → 154 (`CompareFloatingBar`), à l'échelle de la surface : une
 * encre `text-stone-*` était irrésolvable et donc comptée dans {@link FICHIERS_HORS_JETONS}, qui
 * passe de 42 à 5. Devenue `text-foreground` ou `text-muted-foreground` sans fond sur l'élément
 * même (le fond est celui de la carte ou de la page, posé par un ancêtre), elle est comptée ici.
 * Relevé fichier par fichier, en comparant chaque fichier de la surface à sa version de `HEAD`
 * (somme 155 → 235, exacte) :
 *  · +62 du site public (groupe B) : fiche du bien (`PropertyReviews` +13, `PropertyAgentCard` et
 *    `PropertyHeader` +4 chacun, …), `compare/*` +12, `FavoritesPopover` +5, `bookings/page` +1,
 *    `PropertiesDiscoveryPage` +2, `cards/CardMeta` +1 (le séparateur des cartes) ; à l'inverse
 *    `PropertyCard` −2, `IndexDeProfils` −2, `PortfolioTabs` −1, `WhatsAppButton` −1 ;
 *  · +18 de `components/bookings/` (`BookingSummary` +9, `BookingTunnel` +8, `BookingStepper` +1),
 *    convertis par un autre groupe de la même revue et entrés dans la surface par `/bookings`.
 *
 * **235 → 242 le 2026-09-17 (vague 65).** Sept `text-muted-foreground` sans fond sur l'élément,
 * posés sur la page ou la carte par un ancêtre. Relevé en listant les encres inverses de la surface
 * et en comparant chaque fichier touché à `origin/dev` :
 *  · +4 des pages légales (TCK-531), entrées dans la surface par `/legal/*` : `PageLegale` +3
 *    (chapeau, mention de traduction, état « en cours de rédaction »), `TexteJuridique` +1
 *    (`marker:` des listes) ;
 *  · +1 de `Footer` (TCK-531) : les liens légaux de la barre du bas, comme le copyright voisin ;
 *  · +2 de `PropertyReservationDialog` (TCK-535) : les lignes « loyer » et « acompte » du
 *    récapitulatif, comme la ligne de nuits qui y était déjà.
 *  `BookingTunnel` et `BookingSummary`, aussi touchés, restent à 8 et 9.
 *
 * **242 → 243 le 2026-09-23 (TCK-557).** `search/Pagination.tsx` passe de 3 à 4 entrées, relevé
 * par `couplesDuFichier` sur la version de `HEAD` puis sur la nouvelle : la ligne « Page X sur Y »
 * ajoutée (`text-muted-foreground` sur la page), et la flèche désactivée qui n'est plus le même
 * élément que la flèche active (un `<span>` sans lien au lieu d'un `<button disabled>`). L'ellipse
 * et la flèche active étaient déjà comptées. Le fond est celui de la page, posé par un ancêtre.
 *
 * **243 → 244 le 2026-09-23 (TCK-550).** `shared/ChoixDeLangue.tsx`, entré dans la surface par
 * `Navbar` et `Footer`, porte 1 entrée : les choix de langue NON courants
 * (`text-muted-foreground`), sans fond propre — le fond est le panneau du menu ou le pied de page.
 * Relevé par `couplesDuFichier` fichier par fichier : `Footer` reste à 4, `Navbar` à 14,
 * `LanguageSwitcher` à 1. Le choix courant (`bg-primary text-primary-foreground`) déclare son
 * fond et est donc MESURÉ, pas compté ici.
 *
 * **244 → 245 le 2026-09-23 (TCK-551).** `home/Navbar.tsx` passe de 14 à 15 entrées, relevé par
 * `couplesDesFichiers` sur la version de `HEAD` puis sur la nouvelle : la CROIX de l'en-tête du
 * menu mobile, devenu modale (`text-muted-foreground`, comme le bouton menu dont elle prend la
 * place exacte), sans fond propre — le fond est le `bg-popover` du panneau. Les puces de
 * catégorie retirées du menu n'étaient pas comptées (classes dans un gabarit conditionnel).
 * `FavoritesPopover` reste à 6, `ui/sheet` à 2.
 *
 * **245 → 246 le 2026-09-23 (TCK-561).** `compare/CompareFloatingBar.tsx` passe de 5 à 6 entrées,
 * relevé par `couplesDesFichiers` sur la version de `HEAD` puis sur la nouvelle : le CHEVRON de la
 * pastille du comparateur réduit (`text-muted-foreground`, `aria-hidden`), sans fond propre — le
 * fond est le `bg-card/95` de la pastille, son parent direct. Les autres fichiers modifiés du lot
 * qui gagnent des entrées (`RetourAuth`, messagerie, confidentialité, `ui/phone-input`) sont hors
 * de la surface publique : ce compte ne les voit pas.
 *
 * **246 → 247 le 2026-09-24 (TCK-580).** `search/SearchToolbar.tsx` passe de 0 à 1 entrée, relevé
 * par `couplesDuFichier` sur la version de `HEAD` puis sur la nouvelle : la puce active EN RETRAIT
 * (`text-muted-foreground`, barrée, le temps que les biens arrivent), qui quitte le fond teinté
 * `bg-primary/8` des puces stables — le fond est alors celui de la page ou de l'état vide, sur
 * lesquels l'encre tient 5,44:1 et 5,72:1. Les autres fichiers du lot restent à leur compte :
 * `FilterSidebar` 14, `Navbar` 15, `Footer` 4, `PropertiesDiscoveryPage` 2, et les deux fichiers
 * neufs (`AttenteDePuce`, `ActualisationDesResultats`) 0. ⚠ Une première version rangeait les
 * classes des puces du panneau dans des CONSTANTES : le compte y descendait de 3 — non parce que
 * les encres avaient changé, mais parce que ce relevé ne lit que les littéraux de `className`.
 * Elles y sont revenues : *une garde qui cesse de voir une encre rend le même chiffre qu'une
 * encre corrigée.*
 *
 * **247 → 248 le 2026-09-29 (TCK-584).** `search/SelecteurDeTransaction.tsx`, fichier neuf entré
 * dans la surface par la `Navbar`, apporte 1 entrée : ses boutons portent `text-muted-foreground` /
 * `text-foreground` sans fond sur le même élément — le fond est celui du groupe (`bg-muted`) ou de
 * la pastille qui glisse dessous (`bg-card`). Mesuré : 4,85:1 et 5,72:1 pour l'encre atténuée,
 * 14,87 et 17,53 pour l'encre pleine — tous au-dessus de 4,5. Relevé en isolant les fichiers
 * touchés, `HEAD` contre la branche : aucune autre entrée n'a bougé (`PropertyPhoto` a failli en
 * ajouter une, par un fond en `color-mix` que ce relevé ne lit pas ; il passe par un jeton).
 *
 * **248 → 256 le 2026-10-07 (TCK-590).** La boîte de visite s'ouvre au visiteur sans compte : ses
 * champs nom / téléphone / e-mail, la légende « heure de Dakar », les états des créneaux et la
 * mention de confidentialité (`public/MentionDeConfidentialite.tsx`) portent `text-muted-foreground`
 * sans fond sur le même élément — le fond est celui du `DialogContent` (`bg-popover`). Et
 * `ui/phone-input.tsx` entre dans la surface par les deux formulaires sans compte. Même encre,
 * même fond que les libellés existants de ces boîtes : au-dessus de 4,5:1 (4,85:1 au pire, sur
 * `bg-muted`, relevé plus haut).
 *
 * **256 → 257 le 2026-10-08 (TCK-597, compté 248 → 249 avant la fusion de TCK-590).**
 * `reports/ReviewReportButton.tsx`, fichier neuf entré dans la surface par les avis publics (fiche
 * bien, `ReviewsSection`), apporte 1 entrée : le lien
 * « Signaler » porte `text-muted-foreground` sans fond — celui de la carte d'avis (`bg-card`) ou
 * de la page (`--background`), le même que le « Signaler cette annonce » voisin, déjà compté.
 * Relevé en vidant la liste des encres inverses : c'est la seule entrée neuve. Recompté après la
 * fusion de TCK-598 (qui garde 256 sur `dev` et y déclare des fonds) : 257 sur
 * l'arbre fusionné, 256 en retirant l'encre de ce seul lien.
 *
 * **257 → 258 le 2026-10-10 (TCK-628).** `home/RaccourcisDeLAccueil.tsx`, fichier neuf entré dans
 * la surface par l'accueil, apporte 2 entrées : les comptes des tuiles et des pastilles de
 * quartier (`text-muted-foreground` sans fond propre — celui de la tuile, `bg-card`, est sur le
 * lien parent). `cards/PropertyCardCompact.tsx` en rend 1 : sa ligne de quartier a rejoint la
 * ligne de détails (`CardMeta`). Relevé en comparant la liste des encres inverses avant et après,
 * numéros de ligne retirés : ce sont les trois seules différences.
 *
 * **258 → 256 le 2026-10-10 (retour du porteur sur TCK-628).** `home/RaccourcisDeLAccueil.tsx`
 * est supprimé avec les tuiles par ville, par type et par quartier : ses deux entrées partent avec
 * lui. C'est la seule différence.
 *
 * **256 → 263 le 2026-10-12 (TCK-633).** Relevé en comparant la liste des encres inverses de
 * `HEAD` (extrait par `git archive`) à celle de l'arbre, numéros de ligne retirés — sept
 * différences, et rien d'autre :
 * - lot E, `search/FilterSidebar.tsx` −2 : la bascule « Meublé uniquement » (son état inactif) et
 *   l'icône du champ libre des équipements partent avec eux ;
 * - lot E, `search/ChoixDuReferentiel.tsx` +1, fichier neuf : le bouton de retrait de la ville ou
 *   du quartier (`text-muted-foreground`, fond du panneau) ;
 * - `ui/combobox.tsx` +7, primitive neuve du lot D, entrée dans la surface par
 *   `ChoixDuReferentiel` : message « aucun résultat », indices d'option (×2), icônes du champ,
 *   retrait de puce, placeholder et indicateur de chargement — sur le fond du champ ou du `Popup`
 *   (`bg-popover`), jamais sur le même élément ;
 * - lot C, `contact/ListeDeNumeros.tsx` +1, fichier neuf : déjà compté 257 avant le lot E.
 *
 * **263 → 264 le 2026-10-12 (TCK-635).** Même relevé (`HEAD` contre l'arbre, fichier par fichier,
 * numéros de ligne retirés) : la seule différence est `search/SearchToolbar.tsx` +1. Le nombre de
 * biens trouvés passe en `text-muted-foreground` à côté du titre, sur le fond de la page posé par
 * un ancêtre (`--muted-foreground` sur `--background` : 5,6:1). Les sept autres fichiers touchés
 * (`PropertyCard`, `PropertyCardCover`, `FilterSidebar`…) gardent exactement leurs entrées.
 *
 * **264 → 265 le 2026-10-18 (TCK-916).** `property/QuartiersDeLaVille.tsx`, fichier neuf entré
 * dans la surface par la page de liste, apporte 1 entrée : ses liens de quartier
 * (`text-muted-foreground` sans fond propre, sur le fond de la page posé par un ancêtre —
 * `--muted-foreground` sur `--background` : 5,6:1). Relevé en filtrant la liste des encres
 * inverses sur ce fichier ; son titre (`text-foreground`) n’en ajoute pas. C’est la seule
 * différence avec `origin/pre-dev`, où le test est vert à 264.
 *
 * **265 → 266 le 2026-10-22 (TCK-1243, P97.06).** La page neuve `/notifications/unsubscribe`
 * entre dans la surface avec `notifications/DigestUnsubscribeAction.tsx`, qui apporte 1 entrée :
 * le texte d'explication (`text-muted-foreground`, ligne 78) sur la carte `bg-card` posée par son
 * parent. Relevé en filtrant la liste des encres inverses sur les deux fichiers neufs ; c'est la
 * seule différence avec `origin/pre-dev`, où le test est vert à 265.
 *
 * **266 → 263 le 2026-10-22 (TCK-1461, P137.03).** L'index de `components/forms` ne réexporte
 * plus `FormDateTimePicker` : `forms/FormDateTimePicker.tsx` et `ui/date-time-picker.tsx` sortent
 * de la clôture d'import des pages publiques, et avec eux les 3 entrées du second (lignes 171,
 * 199 et 219, `text-muted-foreground`). Aucun couple n'a changé : c'est le périmètre qui rétrécit.
 * Relevé en comparant la liste des encres inverses et la surface avec et sans les fichiers du lot ;
 * ce sont les seules différences avec `origin/pre-dev`, où le test est vert à 266.
 *
 * **263 → 264 le 2026-10-23 (TCK-1730, P168.02).** `public/profile/PortfolioTabs.tsx` charge
 * désormais l'onglet « À louer » / « À vendre » à la demande, et gagne un message de chargement
 * (`<p role="status">`, `text-muted-foreground`, sans fond propre, sur le fond que posent les pages
 * de profil public). C'est sa seule entrée neuve : retirer `text-muted-foreground` de cette ligne
 * ramène le compte à 263, la valeur d'`origin/pre-dev`.
 *
 * **264 → 270 le 2026-11-04 (TCK-2475).** La barre de recherche suggère au fil de la frappe :
 * `search/SearchAutocomplete.tsx` passe de 12 à 18 entrées, toutes `text-muted-foreground` sur le
 * fond du panneau (`bg-card`), que pose le conteneur de la liste et non chaque ligne — icônes des
 * lignes (récente, populaire, raccourci, lieu, texte libre, effacer), comptes, lieu d'un aperçu.
 * Relevé en comparant les encres inverses du fichier de `HEAD` (12) et de l'arbre (18) ; aucun
 * autre fichier de la surface ne change.
 *
 * **270 → 276 le 2026-11-09 (TCK-2493, TCK-2494).** La navigation du site public suit le profil
 * (ADR-0091) : quatre fichiers neufs entrent dans la surface — `navigation-publique/EcranDuCompte`
 * (7), `MenuMonEspace` (5), `CarteDeRappel` (1), `BarreDOngletsPublique` (1), toutes
 * `text-muted-foreground` sur le fond que pose leur conteneur (carte, menu, barre) ; et deux en
 * sortent ou maigrissent avec le menu burger : `home/Navbar` passe de 15 à 8, `shared/LanguageSwitcher`
 * (1) quitte la surface. Net +6. Relevé en comparant, fichier par fichier, les encres inverses de
 * `HEAD` (270) et de l'arbre (276) — le dossier local des maquettes exclu des deux côtés ; les
 * fichiers de la fiche (TCK-2501) changent de répartition sans changer le total.
 *
 * **276 → 372 le 2026-11-09 (vague 2 de l'audit UX, TCK-2495 → TCK-2516).** Relevé en comparant,
 * fichier par fichier, les encres inverses de la base (`5ab4362e1`, extraite par `git archive`)
 * et de l'arbre, numéros de ligne retirés. Les deux côtés sont relevés sans le dossier local des
 * maquettes. Bilan : 132 entrées neuves, 36 parties, net +96. Les 132 entrées neuves sont TOUTES
 * `text-muted-foreground` (127 sans variante, 3 `disabled:`, 1 `md:`, 1 `/80`), et toutes reposent
 * sur le fond que pose leur conteneur. Le pire fond relevé est `bg-secondary` (4,79:1), puis
 * `bg-muted` (4,85:1). La seule exception est signalée plus bas.
 *  · coque et pages par lien (TCK-2505, TCK-2512, TCK-2514) +47 : `pay/PayLinkReception` 0 → 15,
 *    `radar-claim/RadarClaimReception` 0 → 19, `share/ShareReception` +5, `SearchAlertLinkAction`
 *    +2, `DigestUnsubscribeAction` 1 → 0. La coque `lien-public/*` entre dans la surface :
 *    `FeuilleDeLien` 2, `PiedDeLien` 2, `CarteDeLien` 1, `EnTeteDeLien` 1, et
 *    `shared/LanguageSwitcher` (1) y revient par `PiedDeLien` ;
 *  · favoris (TCK-2508) +24 : `favorites/suivi/*` entre (`CarteDeSuivi` 5, `OngletRecherches` 5,
 *    `PartageDeSelection` 4, `PrevenirDeLaSelection` 3, `CarteDeCompte` 1), ainsi que
 *    `FavoriteNote` 2 et `SelectionPartagee` 1 ; `PublicFavoritesPage` passe de 1 à 4 ;
 *  · écran de recherche (TCK-2497) +8 : `search/SearchAutocomplete` 18 → 26 ;
 *  · réservation (TCK-2510) +5 : `BookingTunnel` 9 → 24 et `CalendrierDesNuits` 3, qui entre.
 *    `BookingSummary` (9) et `BookingStepper` (1) sortent, ainsi que `forms/FormInput` (1) et
 *    `forms/FormCheckbox` (1) avec le barrel `@/components/forms` ; `bookings/page` passe de 1 à 0 ;
 *  · accueil (TCK-2495) +3 : `home/accueil/BlocProprietaire`, `ChangerDeVille`,
 *    `TuilesDeQuartiers`, 1 chacun ;
 *  · erreurs (TCK-2515) +3 : `(public)/error.tsx`, qui entre ;
 *  · légal (TCK-2516) +3 : `PageLegale` 3 → 5, `TexteJuridique` 1 → 2 ;
 *  · liste (TCK-2499) +2 : `PropertyCard` 3 → 6, plus `liste/BasculeDeDensite`, `liste/VoirPlus` et
 *    `search/HistogrammeDesPrix`, qui entrent avec 1 chacun. `search/Pagination` (4) sort,
 *    remplacée par « Voir plus » ;
 *  · comparateur (TCK-2509) +1 : `CompareColonnes` 12, qui entre ; `CompareCarousel` (6) et
 *    `CompareTable` (5) sortent ;
 *  · visite (TCK-2503) 0 : `PropertyVisitDialog` 15 → 8, contre les fichiers neufs de `visite/`
 *    (`EtapeEnvoyee` 5, `EtapeQuand` 1, `RecapDuBien` 1).
 *
 * **372 → 371 le même jour** : une de ces encres était un DÉFAUT RÉEL, comptée parce qu'elle
 * existait, pas parce qu'elle passait — `compare/CompareColonnes.tsx`, l'en-tête des lignes
 * identiques en mode « tout voir » (`text-muted-foreground/80`, 13-14 px) sur la page `bg-surface` :
 * 3,58:1, et 3,70:1 sur `--card`, sous le seuil de 4,5:1. L'atténuation passe désormais par la
 * graisse (`font-normal`), l'encre reste `text-muted-foreground` plein, et l'entrée de
 * `text-muted-foreground/80` sort du compte (mesuré : 372 avant, 371 après). *Une encre translucide sans fond déclaré traverse ce compteur sans y
 * laisser de trace* : ce relevé ne mesure pas les encres inverses, il les compte.
 *
 * **371 → 398 le 2026-11-09 (vague 3 de l'audit UX, TCK-2521 → TCK-2524).** Même relevé :
 * fichier par fichier, la base (`15bfcfcfe`, fin de vague 2, extraite par `git archive`) contre
 * l'arbre, numéros de ligne retirés, et le dossier local des maquettes exclu des deux côtés.
 * Bilan : 32 entrées neuves, 5 parties, net +27. Sur les 32 neuves, 31 sont
 * `text-muted-foreground`. Leur fond est celui de la page ou de la carte (5,44:1 et 5,72:1), le
 * `bg-background` de la fiche ou le `bg-card` d'une carte. Aucune n'est translucide. La 32e est
 * `text-background`, le monogramme de `LogoDeFiche` : son conteneur direct pose
 * `bg-foreground`, et le couple tient 16,69:1. Aucun défaut réel.
 *  · fiches d'agence et d'agent (TCK-2522, TCK-2523) +20. Les composants partagés
 *    `public/fiche/*` entrent : `RechercheDuPortefeuille` 12, `OngletsDeFiche` 2, `ContactDeFiche`
 *    1, `LogoDeFiche` 1. `property/liste/LigneDeResultat` (4) entre aussi, par
 *    `RechercheDuPortefeuille`. Les pages elles-mêmes gagnent : `agencies/[slug]/page` 7 → 10,
 *    `agents/[slug]/page` 8 → 10. À l'inverse, `public/profile/TeamStrip` (4) et `StatsBar` (1)
 *    sortent de la surface, car les pages ne les importent plus. Les fichiers restent dans le
 *    dépôt, et `ContactSheet` sort de même, sans encre comptée ;
 *  · annuaire (TCK-2521) +7. `public/index/OngletsDeLAnnuaire` (2) et `CarteMiseEnAvant` (2)
 *    entrent. `ProfileCard` passe de 5 à 7, et `ProfileFilters` de 2 à 3 ;
 *  · console (TCK-2524) 0 : ses écrans sont sous `/app`, hors de la surface publique.
 *
 * 398 → 401 (2026-11-11, TCK-2686) : la vitrine de la partie connectée (`/playground/vitrine`,
 * page publique de mesure, 404 en production) rend désormais chaque champ, `DateTimePicker`
 * compris — `ui/date-time-picker.tsx` entre dans la surface avec ses trois encres
 * `text-muted-foreground` sans fond propre (l. 171, 200, 220), déjà là, rien de neuf.
 *
 * 401 → 411 (2026-11-11, TCK-2687) : la vitrine rend désormais les primitives existantes de `/app`.
 * Relevé fichier par fichier, `HEAD` (`a7a78aa4b`, extrait par `git archive`) contre l'arbre, les
 * maquettes exclues des deux côtés : `console/PageHeader` 0 → 3 (description, fil d'Ariane neuf),
 * `console/StatCard` 0 → 4, `ui/card` 0 → 1 (`CardDescription`), `ui/tabs` 0 → 1 (`TabsCount` neuf),
 * `feedback/EmptyState` 1 → 2 (la variante `nue`). Les onze sont `text-muted-foreground` OPAQUE,
 * posé sur la page ou la carte (5,44:1 et 5,72:1) ; aucune n'est translucide, aucun défaut réel.
 *
 * 411 → 415 (2026-11-11, TCK-2690) : la vitrine rend les quatre primitives neuves (feuille du bas,
 * case, interrupteur, jauge). Relevé `HEAD` (`ba8ba7e83`, `git archive`) contre l'arbre, maquettes
 * exclues : seul `playground/vitrine/VitrineClient` bouge, 0 → 4 — la légende des feuilles, les
 * libellés des lignes désactivées (case, interrupteur) et la valeur affichée d'une jauge, tous
 * `text-muted-foreground` OPAQUE sur la page ou la carte. Les primitives elles-mêmes n'en posent
 * aucune ; aucun défaut réel.
 *
 * 415 → 430 (2026-11-11, TCK-2688, TCK-2689, TCK-2691) : les primitives de `/app` dans la vitrine,
 * et le toast sombre. Relevé `d7e9cecb7^` contre `3c6180e8c`, tous deux extraits par `git archive`
 * (sans maquettes), numéros de ligne retirés. Les quinze entrées sont `text-muted-foreground`
 * OPAQUE, sans fond propre :
 *  · TCK-2688 +9 : `console/DataTable` 1 (en-tête de colonne), `console/DebouncedSearchInput` 3
 *    (loupe, attente, effacer), `ui/table` 1 (`TableCaption`), `ui/choice-card` 2 (icône et
 *    description), qui entrent par la vitrine. Ils sont posés sur la carte, la page ou `--muted`
 *    (5,72, 5,44 et 4,85:1). `ui/toast` 2 (description et croix) : le toast ne déclare plus
 *    d'aplat teinté, et son fond est celui de sa racine `.dark`, #1f1812, avec l'encre sombre
 *    #b8aa97 (7,71:1) ;
 *  · TCK-2689 +4 : `ui/ligne-de-liste` 2 (détail, chevron), `ui/puce-de-filtre` 1 (le compte, sur
 *    `bg-card` au repos ; sur la puce active, il prend l'encre douce inverse, 8,69:1), et
 *    `VitrineClient` 1 (légende de la barre d'action) ;
 *  · TCK-2691 +2 : `VitrineClient`, les légendes de la section « pleine largeur ».
 * Aucun défaut réel. Les deux défauts que le même relevé a trouvés sont CORRIGÉS dans le code, pas
 * comptés : l'action du toast passe de l'encre principale à 80 % à l'encre douce opaque (cf.
 * `encre-sans-alpha.contraste.test.ts`), et la puce active survolée déclare sa propre encre.
 *
 * 430 → 433 (2026-11-11, TCK-2618) : la page des favoris (publique ET `/app`) rend le réglage d'alerte
 * et la suppression de chaque recherche (`GestionDeLaRecherche`). `ReglageDAlerte`, sorti de
 * `SavedSearchesList` (hors surface publique), y entre : 2 (fréquence au repos, ligne des canaux) ;
 * `OngletRecherches` 1 (le bouton « Supprimer », ghost). Les trois sont `text-muted-foreground`
 * OPAQUE sur la carte de la recherche (`bg-card`). Le contenu de `PublicFavoritesPage` passé dans
 * `SuiviDesFavoris` ne change rien au compte (4 entrées déplacées). Relevé en listant les encres
 * inverses de `components/favorites/` dans un arbre sans maquettes. Aucun défaut réel.
 *
 * 433 → 435 (2026-11-13, TCK-2778) : la page `/pay/{jeton}` d'un lien de la pénalité seule
 * (`PenaliteSeule` de `PayLinkReception`) : 2 (l'échéance sous le titre « Pénalité de retard », le
 * libellé « Pénalité à payer » du montant), `text-muted-foreground` OPAQUE sur le fond de la coque de
 * lien. La suite commune du paiement en ligne (« ou » à l'agence, validité, émetteur) est factorisée
 * avec l'échéance (`SuiteDuPaiementEnLigne`) plutôt que recopiée : 5 → 2. Relevé en listant les
 * encres inverses de la surface sur une extraction de HEAD et de HEAD + TCK-2778, sans maquettes.
 * Aucun défaut réel.
 *
 * 435 → 436 (2026-11-15, TCK-2844) : la tuile de quartier AVEC photo de l'accueil, sortie de
 * `TuilesDeQuartiers` dans `home/accueil/TuileDeQuartier.tsx` (avec l'encre du compte sans photo, déjà
 * comptée) : 1, `text-background` du nom et du compte, posé sur la photo sous le
 * dégradé `from-foreground/85` de la maquette — un fond que la mesure statique ne voit pas (une photo).
 * Le dégradé ne porte pas l'encre (il serait compté « hors jetons »), et le compte reste à 85 % par
 * `opacity-85` plutôt que par une seconde encre. Relevé par `couplesDesFichiers` sur la version de
 * HEAD (1 encre) puis sur la nouvelle (2). Aucun défaut réel.
 *
 * 436 → 437 (2026-11-16, TCK-2575) : sa propre fiche publique (`VotreFiche` de
 * `public/fiche/ContactDeFiche.tsx`) : 1, l'aide « votreFicheAide » sous le titre,
 * `text-muted-foreground` OPAQUE sur la carte (`bg-card`), comme le sous-titre du contact déjà compté.
 * Relevé en listant les encres inverses de la surface sur une extraction d'`origin/dev` et sur
 * l'arbre de la branche, sans maquettes. Aucun défaut réel.
 *
 * 437 → 479 (2026-12-01, TCK-3028, TCK-3029, TCK-3032) : trois sections publiques neuves entrent dans la
 * surface — les guides (`components/guides/`, 14), l'indice des prix et sa méthode
 * (`components/public/indice/`, 20) et les pages de lieu (`components/public/lieu/`, 8). Les 42 sont TOUTES
 * `text-muted-foreground` OPAQUE (dates, signatures, légendes, compteurs, mentions) sur le fond de la page,
 * la carte ou `bg-muted`. Relevé par `couplesDesFichiers`, sur l'arbre de la branche sans maquettes, fichier
 * par fichier : les 42 sont dans ces trois dossiers, tous neufs. Les trois couples NEUFS sous le seuil que la
 * même mesure a trouvés sont CORRIGÉS dans le code, pas comptés : le compteur de la puce « Tous » de l'index
 * des guides (fond choisi par `cn`, invisible à la mesure → deux branches aux classes littérales) et l'encart
 * de licence de l'indice (`bg-muted/50` sur un fond inconnu → `bg-muted` opaque).
 *
 * 479 → 477 (2026-12-23, TCK-3206) : la fiche publique d'un bien perd sa section de documents, et son composant
 * `PropertyDocuments.tsx` est supprimé : −2, l'icône et la taille du fichier (`text-muted-foreground` OPAQUE sur la
 * page). Une vraie disparition, pas un couple devenu lisible. Relevé par `couplesDesFichiers` sur le fichier de
 * `origin/pre-dev` : ces deux entrées, et elles seules.
 *
 * 477 → 476 (2026-12-26, TCK-3850) : l'en-tête de la fiche d'un bien perd deux encres `text-muted-foreground`
 * (les vues et la référence, réunies dans `PropertyReferenceEtVues`), et `PropertyDetailContent` en gagne une, la
 * même rangée au pied des caractéristiques au téléphone, sur le fond de la page. Relevé par `couplesDesFichiers`
 * sur l'arbre de HEAD puis sur le nouveau : les autres entrées ne changent que de numéro de ligne.
 *
 * 476 → 478 (2026-12-26, TCK-3994) : le tunnel de réservation demande les conditions du compte et le second facteur
 * sur place, chacun avec sa phrase d'explication : +2, `text-muted-foreground` OPAQUE sur le fond de la page, comme
 * les autres textes du même écran. Relevé par `couplesDesFichiers` sur `origin/pre-dev` puis sur le nouvel arbre :
 * ces deux entrées de `BookingTunnel.tsx`, et elles seules.
 */
const ENCRES_INVERSES = 478;

function sousLeSeuil(couples: readonly CoupleMesure[]): CoupleMesure[] {
  return couples.filter((c) => c.ratio < c.seuil);
}

function decrire(c: CoupleMesure): string {
  return `${cleDuCouple(c)} = ${fmt(c.ratio)} (seuil ${c.seuil}, ${c.texte ? 'texte' : 'non textuel'}) — ${c.fichier}:${c.ligne} <${c.balise}>`;
}

describe('surface publique — contraste sur un périmètre dérivé (TCK-458)', () => {
  it('AC2 — le périmètre est DÉRIVÉ des pages publiques, pas énuméré', () => {
    // Les points d'entrée viennent du système de fichiers : une page ajoutée y entre seule.
    expect(ENTREES.length).toBeGreaterThan(10);
    expect(SURFACE.length).toBeGreaterThan(100);

    // Il couvre ce que la garde de TCK-440 couvrait…
    expect(SURFACE.map((f) => f.replace(/.*\/src\//, ''))).toContain('components/home/Navbar.tsx');
    expect(SURFACE.map((f) => f.replace(/.*\/src\//, ''))).toContain('components/home/Footer.tsx');
    // …ET le composant qu'elle ne couvrait pas, celui qui portait le défaut de ce ticket.
    expect(SURFACE.map((f) => f.replace(/.*\/src\//, '')))
      .toContain('components/property/cards/ContractTypeChip.tsx');

    // Une garde de périmètre doit aussi savoir s'ARRÊTER : la console super-admin n'est pas la
    // surface publique, et un périmètre qui avale tout ne mesure plus rien de précis.
    expect(SURFACE.filter((f) => f.includes('/super-admin/'))).toEqual([]);
  });

  it('AC1/AC5 — thème clair : aucun couple sous son seuil, hors dettes consignées', () => {
    const { couples } = couplesDesFichiers(SURFACE, JETONS_CLAIR, false);
    // Une garde qui n'a plus rien à mesurer rend le même vert qu'une garde satisfaite.
    expect(couples.length).toBeGreaterThan(150);

    const consignees = new Set(DETTES.map(([cle]) => sansPixel(cle)));
    const neufs = sousLeSeuil(couples).filter((c) => !consignees.has(sansPixel(cleDuCouple(c))));
    expect(neufs.map(decrire), 'couple(s) NEUFS sous le seuil sur la surface publique').toEqual([]);
  });

  it('AC1 — la pastille de contrat tient sur son PIRE fond, dans les deux thèmes', () => {
    const chip = SURFACE.find((f) => f.endsWith('cards/ContractTypeChip.tsx'))!;
    for (const [nom, jetons, sombre] of [
      ['clair', JETONS_CLAIR, false],
      ['sombre', JETONS_SOMBRE, true],
    ] as const) {
      const { couples } = couplesDuFichier(chip, jetons, sombre);
      expect(couples.length, `${nom} — aucun couple relevé sur la pastille`).toBeGreaterThan(0);
      expect(
        sousLeSeuil(couples).map(decrire),
        `pastille de contrat, thème ${nom}`,
      ).toEqual([]);
      // TCK-628 — les deux variantes partagent UNE plaque claire et OPAQUE (la transaction est
      // dans le point) : la valeur consignée est celle de cette plaque, et aucun fond translucide
      // ne doit y revenir — c'est ce qui rendait la variante location dépendante de la photo.
      const plaque = couples.find((c) => c.fond === 'bg-card');
      expect(plaque, `${nom} — la plaque de la pastille n'est plus mesurée`).toBeDefined();
      expect(plaque!.ratio).toBeGreaterThanOrEqual(SEUIL_AA_TEXTE);
      expect(couples.filter((c) => c.fond.includes('/')).map(decrire)).toEqual([]);
    }
  });

  it("l'ardoise correspond couple pour couple à la réalité (deux sens)", () => {
    const { couples } = couplesDesFichiers(SURFACE, JETONS_CLAIR, false);
    const parCle = new Map(couples.map((c) => [sansPixel(cleDuCouple(c)), c]));
    // Sans le pixel, deux clés ne doivent pas se confondre : la Map en perdrait une en silence.
    expect(parCle.size, 'deux couples mesurés partagent une clé sans pixel').toBe(new Set(couples.map(cleDuCouple)).size);
    expect(new Set(DETTES.map(([cle]) => sansPixel(cle))).size, "deux entrées d'ardoise partagent une clé sans pixel").toBe(DETTES.length);
    const mortes: string[] = [];
    for (const [cle, ratio, motif] of DETTES) {
      const couple = parCle.get(sansPixel(cle));
      if (!couple) {
        mortes.push(`« ${cle} » n'existe plus — RETIRER l'entrée (${motif})`);
        continue;
      }
      if (Math.abs(couple.ratio - ratio) > 0.01) {
        mortes.push(`« ${cle} » vaut ${fmt(couple.ratio)} et non ${fmt(ratio)} — re-consigner`);
      }
      if (couple.ratio >= couple.seuil) {
        mortes.push(`« ${cle} » est passé au-dessus du seuil (${fmt(couple.ratio)}) — RETIRER`);
      }
    }
    expect(mortes, "entrée(s) d'ardoise qui ne correspondent plus à rien").toEqual([]);
  });

  it('AC4 — le pire fond sur média se DÉRIVE par balayage, jamais par une extrémité', () => {
    // Le contre-exemple qui interdit la règle « blanc si l'encre est claire, noir sinon ».
    const gris: [number, number, number] = [128, 128, 128];
    const balaye = pireFondSurMedia(gris, gris, 0.9);
    expect(balaye.pixel, 'le minimum est au CROISEMENT, pas à un bord').toBe(128);
    expect(balaye.ratio).toBeCloseTo(1.0, 4);
    const extremites = [0, 255].map((g) =>
      contraste(gris, [128 * 0.9 + g * 0.1, 128 * 0.9 + g * 0.1, 128 * 0.9 + g * 0.1]));
    // Une règle par extrémité rendrait 1,19 (pixel 0) ou 1,19 (pixel 255) — jamais 1,00.
    expect(Math.min(...extremites)).toBeGreaterThan(1.18);
    expect(Math.min(...extremites) / balaye.ratio).toBeGreaterThan(1.18);

    // Et le pire pixel dépend de l'ENCRE, pas du fond : 255 sous une encre quasi blanche, 0 sous une encre quasi
    // noire, sur le même aplat (le motif de la pastille avant correction, d'un thème à l'autre). Entrées LITTÉRALES
    // hors palette : c'est le balayage qui est jugé ici, pas la palette (ADR-0145) ; le ratio est confronté à une
    // recherche exhaustive au lieu d'être figé.
    const aplat: [number, number, number] = [190, 120, 70];
    const exhaustif = (encre: [number, number, number]) => Math.min(...Array.from({ length: 256 }, (_, g) =>
      contraste(encre, aplat.map((c) => c * 0.9 + g * 0.1) as [number, number, number])));
    const claire: [number, number, number] = [250, 246, 240];
    const sombre: [number, number, number] = [30, 25, 20];
    const sousClaire = pireFondSurMedia(claire, aplat, 0.9);
    expect(sousClaire.pixel).toBe(255);
    expect(sousClaire.ratio).toBeCloseTo(exhaustif(claire), 4);
    const sousSombre = pireFondSurMedia(sombre, aplat, 0.9);
    expect(sousSombre.pixel).toBe(0);
    expect(sousSombre.ratio).toBeCloseTo(exhaustif(sombre), 4);
  });

  it('AC3 — un couple INVENTÉ, dans un composant neuf, est attrapé par le périmètre', () => {
    // L'ablation ne porte pas sur le défaut connu : un test qui n'attraperait que celui-ci serait
    // déjà passé avant le ticket. On fabrique donc une page et un composant que personne n'a
    // déclarés, et on vérifie que la CLÔTURE les ramasse et que la MESURE les refuse.
    const racine = mkdtempSync(join(tmpdir(), 'contraste-ablation-'));
    writeFileSync(join(racine, 'Invente.tsx'), `
      export function Invente() {
        return <span className="bg-muted text-border">un libellé quelconque</span>;
      }
    `);
    writeFileSync(join(racine, 'page.tsx'), `
      import { Invente } from './Invente';
      export default function Page() { return <Invente />; }
    `);

    const cloture = clotureDImport([join(racine, 'page.tsx')]);
    expect(cloture, 'la clôture ne ramasse pas le composant neuf').toHaveLength(2);

    const { couples } = couplesDesFichiers(cloture, JETONS_CLAIR, false);
    const refuses = sousLeSeuil(couples);
    expect(refuses.length, 'le couple inventé traverse la mesure').toBeGreaterThan(0);
    expect(refuses[0]!.ratio).toBeLessThan(SEUIL_AA_TEXTE);
    expect(refuses[0]!.texte, "l'élément porte du texte : c'est le seuil de 4,5:1 qui s'applique").toBe(true);

    // Et le sens inverse : le même composant avec un couple CONFORME passe. Une garde qui refuse
    // tout ne garde rien.
    writeFileSync(join(racine, 'Invente.tsx'), `
      export function Invente() {
        return <span className="bg-muted text-foreground">un libellé quelconque</span>;
      }
    `);
    const { couples: conformes } = couplesDesFichiers(clotureDImport([join(racine, 'page.tsx')]), JETONS_CLAIR, false);
    expect(sousLeSeuil(conformes)).toEqual([]);
  });

  it('la clôture suit un composant DIFFÉRÉ par next/dynamic (TCK-850)', () => {
    const racine = mkdtempSync(join(tmpdir(), 'contraste-differe-'));
    writeFileSync(join(racine, 'Differe.tsx'), `
      export function Differe() {
        return <span className="bg-muted text-border">un libellé quelconque</span>;
      }
    `);
    writeFileSync(join(racine, 'page.tsx'), `
      import dynamic from 'next/dynamic';
      const Differe = dynamic(() => import('./Differe').then((m) => m.Differe));
      export default function Page() { return <Differe />; }
    `);
    const cloture = clotureDImport([join(racine, 'page.tsx')]);
    expect(cloture, 'la clôture perd le composant différé').toHaveLength(2);
  });

  it('les deux trous déclarés sont COMPTÉS, et le compte est un cliquet à deux sens', () => {
    const { horsJetons, encresInverses } = couplesDesFichiers(SURFACE, JETONS_CLAIR, false);
    const fichiers = new Set(horsJetons.map((h) => h.split(':')[0]));
    expect(
      fichiers.size,
      `fichiers de la surface publique dont un couple reste IRRÉSOLVABLE. `
      + `Ce compte ne doit JAMAIS monter ; s'il descend, deux causes possibles et il faut `
      + `savoir laquelle : un fichier converti (famille TCK-440), ou un JETON devenu `
      + `lisible (TCK-480 en a sorti onze d'un coup). Corriger FICHIERS_HORS_JETONS ici, `
      + `avec sa date ET sa cause.`,
    ).toBe(FICHIERS_HORS_JETONS);
    expect(
      encresInverses.length,
      'encres inverses sans fond déclaré (trou décrit dans couples-de-contraste.ts)',
    ).toBe(ENCRES_INVERSES);
  });
});
