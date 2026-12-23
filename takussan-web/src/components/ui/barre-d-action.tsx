"use client"

import type * as React from "react"
import { useRef, useSyncExternalStore } from "react"
import { createPortal } from "react-dom"

import { usePublierLaHauteurDeLaBarre } from "@/hooks/usePublierLaHauteurDeLaBarre"
import { cn } from "@/lib/utils"

/**
 * L'`id` de l'emplacement que la coque `/app` (`AppShell`) réserve à la barre, ENTRE la rangée du
 * contenu et la barre d'onglets. Emplacement provisoire de TCK-2689 : TCK-2617 (en-tête du
 * téléphone) le reprend tel quel.
 */
export const EMPLACEMENT_BARRE_D_ACTION = "emplacement-barre-d-action"

const abonner = () => () => {}

/**
 * TCK-2689 (ADR-0106, annexe B § 3.2 et § 6 n° 10, annexe C § 2.3 et § 4) — LA BARRE D'ACTION
 * COLLANTE du bas de l'écran, au téléphone : `EcranApp` `bas` des maquettes retenues
 * (`chrome-app.tsx:433`), 20 pages.
 *
 *  · 69 px = filet 1 + `py-3` (12 + 12) + des boutons de la taille par défaut (`<Button>`, 44 px au
 *    pouce) — la « Page de détail » gelée (`app-coque` a-2), retenue au point porteur n° 1 (TCK-2712,
 *    4) contre les 73 px d'une action `size="xl"` (C § 2.3). La hauteur suit le contenu :
 *    la barre publie la sienne (`usePublierLaHauteurDeLaBarre`, TCK-3141) ; la valeur de globals.css,
 *    qui suppose des boutons par défaut, n'est que le repli d'avant la mesure. `border-t border-border
 *    bg-card px-4 py-3`, ombre nommée `shadow-barre-collante` (TCK-2685).
 *  · Contenu : une action pleine largeur, ou deux à 50/50 (`gap-2`, chaque enfant `flex-1`) — le
 *    défaut. `secondaire` (TCK-2587, fiche d'une visite) resserre le geste secondaire à la largeur de
 *    son libellé, le principal prend le reste (`Commencer` / `Absent` des maquettes, `px-4` contre
 *    `flex-1`) : `"premier"` ou `"dernier"`, selon sa place. Sans effet sur un enfant seul.
 *    `taille="action"` (même fiche) : des boutons de 48 px, comme ses maquettes — 73 px de barre.
 *  · PLACE : en flux, ENTRE le contenu et la barre d'onglets (`flex-none`) — rien ne passe dessous,
 *    et le `<main>` rétrécit de sa hauteur (TCK-503). Dans la coque, la barre est rendue EN PORTAIL
 *    dans l'emplacement `#emplacement-barre-d-action` ; hors de la coque (la vitrine), en flux là où
 *    elle est écrite. Elle n'est rendue qu'une fois le document hydraté : au rendu serveur, l'emplacement
 *    n'est pas encore lisible.
 *  · ZONE SÛRE (exception (2) d'ADR-0106) : aucune au-dessus de la barre d'onglets (elle porte la
 *    sienne) ; `env(safe-area-inset-bottom)` en plus quand la barre est le BAS de l'écran — la coque
 *    le dit à son emplacement (`data-bas-de-l-ecran`, sans barre d'onglets), l'appelant hors coque
 *    par `zoneSure`.
 *  · BUREAU : aucune barre collante dans les maquettes bureau retenues — rendue sous `md` seulement.
 *    ⚠ `md:hidden` CACHE, il ne démonte pas : les boutons restent dans le DOM dès `md`. La page pose
 *    son action de bureau ailleurs (en-tête, pied de carte), et un test jsdom voit les deux.
 *  · Le TOAST et le DOCK FLOTTANT se posent au-dessus d'elle : `--barre-d-action-hauteur`
 *    (globals.css) s'ajoute à `--toast-bas` et à `--floating-dock-base` quand la barre occupe
 *    l'emplacement (TCK-2712, 5 : relevé par la coque, plus vérifié page par page).
 *
 * ⚠ FORMULAIRE : rendue en portail, la barre est HORS du `<form>` de la page dans le DOM. Son bouton
 * d'envoi le nomme : `<Button type="submit" form="<id du formulaire>">`. Sans `form`, il n'envoie rien.
 */
interface BarreDActionProps extends React.ComponentPropsWithoutRef<"div"> {
  /** La barre est le bas de l'écran hors de la coque (aucune barre d'onglets sous elle). */
  readonly zoneSure?: boolean
  /** Le geste secondaire, à la largeur de son libellé : le premier ou le dernier enfant. Défaut : 50/50. */
  readonly secondaire?: "premier" | "dernier"
  /**
   * `"action"` : des boutons de 48 px (`--spacing-controle-action`, celle de `size="xl"`) au lieu de
   * 44 — la barre redéfinit `--spacing-controle` pour ses enfants, et sa hauteur (`--barre-d-action-hauteur`)
   * suit (globals.css). Défaut : la taille par défaut des boutons.
   */
  readonly taille?: "action"
}

function BarreDAction({ zoneSure = false, secondaire, taille, className, children, ...props }: BarreDActionProps) {
  const hydrate = useSyncExternalStore(abonner, () => true, () => false)
  const emplacement = useSyncExternalStore(
    abonner,
    () => document.getElementById(EMPLACEMENT_BARRE_D_ACTION),
    () => null
  )
  const ref = useRef<HTMLDivElement>(null)
  usePublierLaHauteurDeLaBarre(ref, hydrate && emplacement !== null)
  if (!hydrate) return null

  const barre = (
    <div
      ref={ref}
      data-slot="barre-d-action"
      data-zone-sure={zoneSure ? "" : undefined}
      data-secondaire={secondaire}
      data-taille={taille}
      className={cn(
        "flex flex-none gap-2 border-t border-border bg-card px-4 py-3 shadow-barre-collante md:hidden *:min-w-0 *:flex-1",
        secondaire === "premier" && "*:first:not-last:flex-none",
        secondaire === "dernier" && "*:last:not-first:flex-none",
        "data-zone-sure:pb-[calc(var(--spacing)*3+env(safe-area-inset-bottom))] in-data-bas-de-l-ecran:pb-[calc(var(--spacing)*3+env(safe-area-inset-bottom))]",
        className
      )}
      {...props}
    >
      {children}
    </div>
  )

  return emplacement ? createPortal(barre, emplacement) : barre
}

export { BarreDAction }
export type { BarreDActionProps }
