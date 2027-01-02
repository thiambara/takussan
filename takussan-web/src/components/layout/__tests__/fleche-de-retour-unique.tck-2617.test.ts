import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * TCK-2617 (demande du porteur, README de l'audit § Maquettes) — LA FLÈCHE DE RETOUR EST UNIQUE. Elle
 * vit dans `navigation-publique/FlecheDeRetour.tsx` (`LienFlecheDeRetour`, un lien ; `BoutonFlecheDeRetour`,
 * un bouton ; sa variante sur photo), et le lien texte « ← Retour à … » dans `shared/BoutonRetour.tsx`.
 *
 * Tout autre fichier qui nomme une flèche ou un chevron vers la gauche doit figurer ci-dessous, avec la
 * raison pour laquelle ce N'EST PAS un retour. La liste est FERMÉE : un fichier neuf qui en importe une
 * fait rougir — on l'y ajoute avec sa catégorie, ou on passe par la flèche unique.
 *
 * Catégories : les quatre du ticket (période, pagination, carrousel, calendrier), plus deux relevées en
 * le faisant (prémisse qui différait) : `etape` (l'étape précédente d'un assistant : un pas dans un
 * formulaire, pas une page quittée) et `hors-app` (le site public, l'authentification, l'onboarding et
 * `/super-admin`, hors du périmètre de la coque — leurs retours suivent leurs propres tickets).
 */
type Categorie = 'flèche unique' | 'periode' | 'pagination' | 'carrousel' | 'calendrier' | 'etape' | 'repli' | 'registre' | 'hors-app' | 'annuler';

const PERMIS: Readonly<Record<string, Categorie>> = {
  'src/components/navigation-publique/FlecheDeRetour.tsx': 'flèche unique',
  'src/components/shared/BoutonRetour.tsx': 'flèche unique',
  // Le registre d'icônes réexporte lucide sans rien rendre.
  'src/components/icons.tsx': 'registre',
  // TCK-2880 — « Annuler » du toast de « Passer » (Undo2, comme la vitrine) : défaire un geste, pas un retour.
  'src/components/visits/compte-rendu/SuiteDeLaVisite.tsx': 'annuler',
  // TCK-2885 — « Annuler » du toast de « Marquer traitée » (Undo2) : défaire un geste, pas un retour.
  'src/components/leads/boite/traiter.tsx': 'annuler',
  // TCK-2933 — « Annuler » du toast d'« Ignorer » un paiement sans ligne (Undo2) : défaire un geste, pas un retour.
  'src/components/admin/reconciliation/reste/Ignorer.tsx': 'annuler',
  // TCK-4050 — l'icône (Undo2) de la file des remboursements de doublons : un argent rendu, pas un retour.
  'src/components/admin/super/accueil/ATraiter.tsx': 'annuler',
  // TCK-2597 — « Précédent » de la barre de période de l'agenda : une période plus tôt, pas un retour.
  'src/components/agenda/pieces.tsx': 'periode',
  // TCK-2641 — le sélecteur de mois du relevé du bailleur : « mois précédent », pas un retour.
  'src/components/owners/fiche/FicheDuBailleur.tsx': 'periode',
  // TCK-2651 — mois précédent / suivant d'un sélecteur de période, pas un retour ; même cas que FicheDuBailleur (TCK-2641).
  'src/components/payments/bailleur/SelecteurDuReleve.tsx': 'periode',
  // TCK-2596 — « Jour précédent » de « Ma journée » (bureau) : un jour plus tôt, pas un retour.
  'src/components/journee/pieces.tsx': 'periode',
  'src/components/ui/calendar.tsx': 'calendrier',
  'src/components/bookings/CalendrierDesNuits.tsx': 'calendrier',
  'src/components/console/Pagination.tsx': 'pagination',
  // TCK-3028 — « Page précédente » de la liste des annonces d'une page de lieu : une page de résultats plus tôt, pas un retour.
  'src/components/public/lieu/PageDuLieu.tsx': 'pagination',
  'src/components/inventory/InventoryList.tsx': 'pagination',
  'src/components/maintenance/MaintenanceList.tsx': 'pagination',
  'src/components/maintenance/MaintenanceHistoryByProperty.tsx': 'pagination',
  // TCK-2660 — le pied de la table des impayés (bureau) : « page précédente », pas un retour.
  'src/components/admin/finances/impayes/TableDesImpayes.tsx': 'pagination',
  // TCK-2662 — le pied paginé des lignes de commission : « page précédente », pas un retour.
  'src/components/commissions/listes.tsx': 'pagination',
  // TCK-2664 — le pied paginé des mises en avant et de l'historique des crédits : « page précédente ».
  'src/components/credits/sections.tsx': 'pagination',
  // TCK-2659 — le pied du registre des encaissements (bureau) : « page précédente », pas un retour. Le
  // retour de l'écran de détail du téléphone est celui de la coque (`DeclarerEnTete forme="detail"`).
  'src/components/admin/finances/argent/EncaissementsAgence.tsx': 'pagination',
  'src/components/public/index/ProfilePagination.tsx': 'pagination',
  // TCK-2618 — la pagination des favoris a suivi le contenu de la page, sorti de `PublicFavoritesPage`.
  'src/components/favorites/SuiviDesFavoris.tsx': 'pagination',
  'src/components/property/cards/PropertyRow.tsx': 'carrousel',
  // TCK-2673 — le carrousel des photos du bien à valider : « photo précédente », pas un retour.
  'src/components/admin/PropertyModerationDetail.tsx': 'carrousel',
  'src/components/public/profile/TeamStrip.tsx': 'carrousel',
  'src/app/[locale]/(public)/properties/[slug]/components/PropertyLightbox.tsx': 'carrousel',
  'src/app/[locale]/(public)/properties/[slug]/components/PropertyMobileGallery.tsx': 'carrousel',
  'src/app/[locale]/(public)/properties/[slug]/components/PropertySimilar.tsx': 'carrousel',
  'src/components/wizard/WizardReprenable.tsx': 'etape',
  // TCK-2988 — « Précédent » du pied de l'assistant de publication au téléphone : l'étape d'avant, pas un retour.
  'src/components/property-form/wizard/WizardShell.tsx': 'etape',
  // TCK-2601 — « Revenir à l'annonce » du panneau de compte (bureau) : referme le panneau sur l'étape
  // de l'assistant qu'il remplace, dans la même page — un pas dans le formulaire, pas une page quittée.
  'src/components/publication/CadreDeLaFeuille.tsx': 'etape',
  // TCK-2611 — l'écran du code de l'invitation : la flèche de sa barre (téléphone) et « Retour »
  // (bureau) ramènent à l'étape du numéro, dans la même page — un pas dans l'entrée, pas une
  // page quittée (la page entière est hors de /app).
  'src/app/invitations/accept/EntreeDInvitation.tsx': 'etape',
  // TCK-2608 — « ← Retour » de l'orientation (bureau) : l'écran des trois portes, un état de la page.
  'src/components/onboarding/orientation/BarreDOrientation.tsx': 'etape',
  // TCK-2592 — le chevron qui replie la colonne Gagné / Perdu du kanban en bandeau : un repli, pas un retour.
  'src/components/pipeline/etapes/ColonneDuPipeline.tsx': 'repli',
  'src/components/bookings/BookingTunnel.tsx': 'hors-app',
  // TCK-2598 — la pastille « ← Retour au site » de la barre de bureau des écrans d'entrée ; au
  // téléphone, la flèche unique (`LienFlecheDeRetour`). `OnboardingShell` est sorti de la liste : la
  // coque d'entrée (`entree/CoqueDEntree.tsx`) n'a plus de flèche propre.
  'src/components/auth/RetourAuth.tsx': 'hors-app',
  // TCK-2606 — la pastille « ← Retour à la connexion » de l'oubli au bureau (vers `/auth/login`, pas
  // vers le site : ni `RetourAuth` ni `BoutonRetour`, dont l'historique ramènerait ailleurs) ; au
  // téléphone, la flèche unique (`BoutonFlecheDeRetour`).
  'src/components/auth/RetourDEntree.tsx': 'hors-app',
  'src/components/home/RechercheAuTelephone.tsx': 'hors-app',
  // TCK-3086, TCK-3087 — « ← Passages en agence », « ← Retour aux utilisateurs » : la console `/super-admin` (la page
  // `agency-upgrade-requests/[id]` ne rend plus que `DemandeDePassage`, qui porte la flèche).
  'src/components/admin/super/passages/DemandeDePassage.tsx': 'hors-app',
  'src/components/admin/super/user-detail.tsx': 'hors-app',
  'src/components/admin/super/agency-detail.tsx': 'hors-app',
  // TCK-3085 — pièce précédente / suivante de la visionneuse KYC plein écran : un carrousel, pas un retour.
  'src/components/admin/super/kyc/PiecesDuDossier.tsx': 'carrousel',
  'src/components/admin/super/radar/annonceur/RadarAdvertiserCard.tsx': 'hors-app',
  'src/components/admin/super/radar/cibles/RevisionsDemande.tsx': 'hors-app',
  'src/components/admin/super/radar/fiche/RadarListingFiche.tsx': 'hors-app',
  'src/components/admin/super/radar/publication/RadarPublication.tsx': 'hors-app',
  // TCK-3052, TCK-3051 — la modération de la console : « ‹ » de retour à la file au téléphone et élément précédent du
  // dossier (hors de la coque), pages de la file (pagination).
  'src/components/admin/super/moderation/DossierDeModeration.tsx': 'hors-app',
  'src/components/admin/super/moderation/conversations/DossierDuFil.tsx': 'hors-app',
  'src/components/admin/super/moderation/ListeDeModeration.tsx': 'pagination',
  'src/components/admin/super/moderation/conversations/FileDesConversations.tsx': 'pagination',
  // TCK-3710 — « Remettre à payer » une commission notée payée par erreur (Undo2) : défaire un geste, pas un retour.
  'src/components/commissions/gestes.tsx': 'annuler',
  // TCK-3075 — « Revenir à la valeur par défaut » d'un paramètre (Undo2) : défaire une saisie, pas un retour.
  'src/components/admin/super/platform-settings.tsx': 'annuler',
  // TCK-3062 — « ← Annonceurs » de la tête d'état de la fiche annonceur : la console, hors de la coque.
  'src/components/admin/super/radar/annonceur/TeteDEtat.tsx': 'hors-app',
  // Clôture du 2026-12-04 — « ← Retour à la fiche » de l'état « Réservé » d'une sous-page de fiche (`CarteReservee`) :
  // la console, hors de la coque, au bureau seul (au téléphone, la flèche de la barre).
  'src/components/admin/super/briques/PageReservee.tsx': 'hors-app',
};

/**
 * Une flèche vers la gauche, NOMMÉE dans le code (import, JSX, alias) — pas une chaîne : la touche
 * `'ArrowLeft'` d'un gestionnaire clavier n'est pas un glyphe.
 */
export const FLECHE_A_GAUCHE = /(?<![\w'"`])(ArrowLeft|ChevronLeft|ArrowLeftIcon|ChevronLeftIcon|MoveLeft|ChevronsLeft|CornerUpLeft|Undo2)\b/;

const RACINE = process.cwd();

function fichiers(dossier: string): string[] {
  const sortie: string[] = [];
  for (const nom of readdirSync(dossier)) {
    const chemin = join(dossier, nom);
    if (statSync(chemin).isDirectory()) {
      if (nom === '__tests__' || nom === 'playground' || nom === 'node_modules') continue;
      sortie.push(...fichiers(chemin));
    } else if (/\.tsx?$/.test(nom)) {
      sortie.push(chemin);
    }
  }
  return sortie;
}

const AVEC_FLECHE = fichiers(join(RACINE, 'src'))
  .filter((f) => FLECHE_A_GAUCHE.test(readFileSync(f, 'utf8')))
  .map((f) => relative(RACINE, f).split(sep).join('/'))
  .sort();

describe('TCK-2617 — une seule flèche de retour', () => {
  it('aucun fichier ne nomme une flèche à gauche hors de la liste fermée', () => {
    expect(AVEC_FLECHE.filter((f) => !(f in PERMIS))).toEqual([]);
  });

  it('la liste n’a pas d’entrée morte (un fichier qui n’en nomme plus sort de la liste)', () => {
    expect(Object.keys(PERMIS).filter((f) => !AVEC_FLECHE.includes(f))).toEqual([]);
  });

  it('la flèche unique : ArrowLeft de 20 px au trait 2 (réf. a-2, au-dessus du 1,75 de la portée) dans une cible de 44 px', () => {
    const source = readFileSync(join(RACINE, 'src/components/navigation-publique/FlecheDeRetour.tsx'), 'utf8');
    expect(source).toMatch(/inline-flex size-11 shrink-0 items-center justify-center rounded-full text-foreground/);
    expect(source.match(/<ArrowLeft className="size-5 stroke-2" aria-hidden="true" \/>/g)).toHaveLength(2);
  });

  it('la touche « ArrowLeft » d’un gestionnaire clavier n’est pas une flèche', () => {
    expect(FLECHE_A_GAUCHE.test("case 'ArrowLeft':")).toBe(false);
    expect(FLECHE_A_GAUCHE.test("import { ArrowLeft } from 'lucide-react';")).toBe(true);
    expect(FLECHE_A_GAUCHE.test('<ChevronLeft className="size-4" />')).toBe(true);
  });
});
