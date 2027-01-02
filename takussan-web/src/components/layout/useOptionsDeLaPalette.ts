'use client';

import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { profileTypeLabel } from '@/components/profile/ProfileBadge';
import { useMyProfiles } from '@/hooks/useProfiles';
import { espacesAProposer } from '@/lib/espaces';
import { lignesAujourdhui } from '@/lib/navigation/a-traiter';
import type { EntreeComposee } from '@/lib/navigation/composer-menu';
import { DISPOSITIONS } from '@/lib/navigation/dispositions';
import type { PageRecente } from '@/lib/navigation/pages-recentes';
import { decouperLesMots, optionsDeLaPalette, type OptionDeLaPalette } from '@/lib/navigation/palette';
import { useCompteursDuMenu } from './useCompteursDuMenu';
import { useMenuDeLEspace } from './useMenuDeLEspace';

/**
 * A17 — les arguments du crochet qui compose LE menu de la barre, transmis tels quels : un champ que le
 * crochet gagne (`modulesMasques`, TCK-2483) atteint la palette sans qu'on y touche.
 */
export type ContexteDuMenuDeLEspace = Parameters<typeof useMenuDeLEspace>[0];

/**
 * TCK-2619 — les options de la palette, sorties de son contenu pour que la page introuvable cherche dans
 * LE MÊME index (menu rendu, « Aujourd'hui », récents, espaces), sans en recomposer un second : la palette
 * ne juge aucun accès elle-même (S1, S2), la page introuvable non plus.
 */
export function useOptionsDeLaPalette(
  contexteDuMenu: ContexteDuMenuDeLEspace,
  { actif, recents }: { readonly actif: boolean; readonly recents: readonly PageRecente[] },
): OptionDeLaPalette[] {
  const t = useTranslations('nav.palette');
  const tMenu = useTranslations('nav.sidebar');
  const tAdmin = useTranslations('nav.admin');
  const tTypes = useTranslations('profile.types');
  const tRecents = useTranslations('nav.recents');
  const pathname = usePathname();
  // S1, S2 — LE menu de la barre et SES compteurs : la palette ne juge aucun accès elle-même, n'appelle
  // ni `composerMenu` ni `estOuverte` (gardes de TCK-2483, S8), et passe le contexte INTACT (A17).
  const { menu, groupes, entrees } = useMenuDeLEspace(contexteDuMenu);
  const compteurs = useCompteursDuMenu(entrees, { agencyIsStandard: contexteDuMenu.agencyIsStandard, actif });
  // TCK-2489 — les lignes « Aujourd'hui » de la barre, toutes (la palette n'a jamais coupé à quatre).
  const aTraiter = lignesAujourdhui(entrees, compteurs, menu.priorites);
  const profils = useMyProfiles();
  const actifId = profils.data?.meta.active_profile_id ?? null;

  const libelle = (e: EntreeComposee) => (e.labelSpace === 'nav.admin' ? tAdmin(e.labelKey) : tMenu(e.labelKey));
  return optionsDeLaPalette(
    {
      action: menu.action,
      carte: menu.carte,
      groupes,
      pastilles: aTraiter,
      espaces: espacesAProposer(profils.data?.data ?? [], actifId).filter((p) => p.id !== actifId),
      recents,
      pathname,
    },
    {
      entree: libelle,
      // Le libellé de la barre (`AppSidebar`) : la clé de la disposition (« Payer mon loyer »), sinon
      // celui de l'entrée.
      action: (e) => (DISPOSITIONS[menu.persona].libelleAction ? tMenu(`actions.${e.labelKey}`) : libelle(e)),
      carte: () => tMenu('carteLocation.titre'),
      // « Aussi … » sur le complément ; TCK-2845 — « Agence » sur une entrée du groupe Agence.
      precision: (g) =>
        (g.id === 'aussi' || g.titre === 'agence') && g.titre !== null ? tMenu(`groupes.${g.titre}`, g.titreValeurs) : null,
      epinglee: t('precisions.epinglee'),
      synonymes: (id) => (t.has(`synonymes.${id}`) ? decouperLesMots(t(`synonymes.${id}`)) : []),
      // TCK-2845 — le libellé sans le nombre (« Demandes non traitées ») : le nombre va en pastille.
      pastille: (p) => t(`aTraiterLignes.${p.cle}`),
      // TCK-2845 — « Basculer vers Agence Teranga », son rôle en précision (« Propriétaire ») ; sans
      // agence, le rôle EST le nom : il n'est pas répété.
      espace: (p) => t('basculerVers', { espace: p.agency?.name ?? profileTypeLabel(p.type, tTypes) }),
      roleDeLEspace: (p) => (p.agency?.name ? profileTypeLabel(p.type, tTypes) : null),
      motsEspace: decouperLesMots(t('synonymesEspace')),
      // TCK-2846 — « Bien », « Demande » : le type d'une fiche récente, en précision.
      typeDeFiche: (type) => tRecents(`types.${type}`),
    },
  );
}
