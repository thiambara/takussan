'use client';

import { resolveurDesRecents } from '@/lib/navigation/palette';
import { useMenuDeLEspace } from './useMenuDeLEspace';
import type { ContexteDuMenuDeLEspace } from './useOptionsDeLaPalette';
import { useRetenirLaPageRecente } from './usePaletteDeCommandes';

interface RetenirLaPageRecenteProps {
  readonly contexteDuMenu: ContexteDuMenuDeLEspace;
  readonly chemin: string | null;
}

/**
 * TCK-2482 (A8, revue I3) — retient la page visitée pour « Récents », dédoublonnée par entrée du MENU
 * RENDU : monté par la coque DANS `PreferencesDuMenuProvider`, il compose le menu comme la palette
 * (épingles comprises) et résout par la même fonction (`resolveurDesRecents`). Ne rend rien.
 */
export function RetenirLaPageRecente({ contexteDuMenu, chemin }: RetenirLaPageRecenteProps) {
  const { groupes } = useMenuDeLEspace(contexteDuMenu);
  useRetenirLaPageRecente(contexteDuMenu.user.id, contexteDuMenu.espaceActif, chemin, resolveurDesRecents(groupes));
  return null;
}
