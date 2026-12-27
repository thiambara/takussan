"use client"

import * as React from "react"
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog"
import { XIcon } from "lucide-react"
import { useTranslations } from "next-intl"

import { PiedDeSurface } from "@/components/ui/pied-de-surface"
import { Button } from "@/components/ui/button"
import { Sheet, SheetClose, SheetOverlay, SheetPortal, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { useMatchesMedia } from "@/hooks/useMatchesMedia"
import { useVerrouDeDefilement } from "@/hooks/useVerrouDeDefilement"
import { SuiviDeLaFenetre } from "@/lib/fenetre"
import { cn } from "@/lib/utils"

/**
 * TCK-2690 (ADR-0106) — LA FEUILLE DU BAS de la partie connectée : celle de la maquette retenue
 * (`chrome-app.tsx`, `FeuilleBas`, 31 occurrences), posée sur `Sheet`.
 *
 * Voile `foreground/35` ; panneau `rounded-t-2xl bg-card`, 90 % de la hauteur au plus, ombre
 * `shadow-feuille` (la valeur de `shadow-2xl`, que la charte refuse en classe) ; poignée 32 × 4 ;
 * en-tête `py-1 pl-4 pr-1`, titre de 17 px tronqué sur une ligne, fermer de 44 px — `max-md:size-11`,
 * et non le seul `size="icon"`, qui ne vaut 44 que SOUS la portée `/app` (`--spacing-controle`) : hors
 * d'elle (`/publish`, le fil de messagerie du site public) il rendait 40, et l'en-tête 48 au lieu des 52
 * de la maquette (mesuré à 390 sur `/publish` et sur la vitrine sans la portée) ; corps `px-4 pb-4`
 * qui défile ; pied facultatif `border-t px-4 py-3`. La zone sûre
 * du bas (`env(safe-area-inset-bottom)`, absente de la maquette) s'ajoute au pied s'il existe, au
 * corps sinon — jamais aux deux.
 *
 * **Dès `md`, ce n'est plus une feuille : c'est le panneau latéral droit** (décision du porteur du
 * 2026-11-11, TCK-2688 — « sur grand écran, la feuille du bas en panneau latéral », au lieu du
 * dialogue centré de TCK-2690). Il prend la géométrie et l'habit de `PanneauDroit` : 480 px fixes
 * (`w-panneau`, bornés à la fenêtre), pleine hauteur à droite, `border-l`, ombre `panneau`, en-tête
 * `h-14 border-b pl-5 pr-2`, corps `p-5`, pied `flex justify-end gap-2 border-t px-5 py-3`, sans
 * poignée ni coins. Il RESTE MODAL, voile compris : la décision nomme la place, pas la modalité, et
 * une feuille porte une tâche à finir (`aria-modal`, focus piégé, `Échap` et le voile ferment). Le
 * panneau NON modal de fiche est `PanneauDroit`.
 *
 * ⚠ **`SheetContent side="bottom"` n'est PAS touché** : les huit feuilles du bas existantes (sept
 * sur le site public) le complètent chacune à sa façon et gardent leur rendu. Cette primitive
 * monte son propre panneau dans le portail de `Sheet`.
 *
 * ⚠ **Hors du régime du bureau, le verrou de défilement est `useVerrouDeDefilement`, pas celui de
 * base-ui** (TCK-551) : sur un écran tactile, base-ui ne pose qu'un `overflow: hidden` que `scrollBy`
 * et iOS traversent — mesuré au téléphone ET sur une tablette de 1024 px à pointeur grossier (803 →
 * 1103). D'où `modal="trap-focus"` (piège du focus et `aria-hidden` du reste, SANS le verrou de la
 * primitive), pour ne pas empiler les deux verrous — cf. le docblock du crochet.
 * **Au régime du bureau** (`md` ET pointeur non grossier, celui de la densité dans `globals.css`),
 * c'est celui de base-ui (`modal`) : il compense une barre de défilement CLASSIQUE, que le crochet
 * ferait disparaître en sortant `body` du flux — saut DÉDUIT, non mesuré (le Chrome de mesure a des
 * barres superposées).
 *
 * **ADR-0133, amendement du 2026-11-22 (TCK-2995) — au-dessus du clavier.** Ouverte, la feuille s'abonne à la
 * mesure de la fenêtre (`SuiviDeLaFenetre`). Sous `md`, pendant la saisie, elle se pose sur le haut du clavier
 * (`bottom: --clavier`) et ne dépasse jamais la fenêtre visible moins 8 px : son pied (l'action) reste au-dessus
 * du clavier, son corps défile, et le champ focalisé y est ramené en vue. La zone sûre du bas tombe (le clavier
 * la couvre). Dès `md` (§ 15, TCK-3252), le panneau latéral se cale sur la fenêtre visible, à sa place et à sa largeur,
 * et le dialogue s'y centre. Clavier fermé, rien ne change. Le motif est celui de `CadreDeLaFeuille` (TCK-2601), qui garde son
 * réglage en ligne, plus fin, et l'emporte.
 */
interface FeuilleDuBasProps
  extends Omit<DialogPrimitive.Popup.Props, "children" | "className" | "title"> {
  /** Ouverture contrôlée. Sans elle, la feuille gère la sienne (`defaultOpen`, déclencheur). */
  readonly open?: boolean
  readonly defaultOpen?: boolean
  readonly onOpenChange?: DialogPrimitive.Root.Props["onOpenChange"]
  /** Le titre : 17 px, une ligne, tronqué. Il nomme le dialogue. */
  readonly titre: React.ReactNode
  /** L'élément qui ouvre la feuille (un `Button`) : rendu par `SheetTrigger`. */
  readonly declencheur?: React.ReactElement
  /** L'action collante du bas (bouton `xl` plein largeur, en général). */
  readonly pied?: React.ReactNode
  readonly className?: string
  readonly children: React.ReactNode
  /**
   * TCK-2912 — la forme dès `md`. `panneau` (défaut) : le panneau latéral droit de TCK-2688.
   * `dialogue` : le dialogue centré de 520 px de la maquette (`app-baux` a-4, « Réviser le loyer »),
   * demandé par le ticket pour cette seule feuille — il renverse, pour elle, la décision du porteur du
   * 2026-11-11 ; la modalité et le régime du verrou restent ceux du panneau.
   */
  readonly bureau?: "panneau" | "dialogue"
}

function FeuilleDuBas({
  open,
  defaultOpen = false,
  onOpenChange,
  titre,
  declencheur,
  pied,
  className,
  children,
  bureau: formeDuBureau = "panneau",
  ...props
}: FeuilleDuBasProps) {
  const dialogue = formeDuBureau === "dialogue"
  const t = useTranslations("common.actions")
  const [ouverteSeule, setOuverteSeule] = React.useState(defaultOpen)
  const ouverte = open ?? ouverteSeule
  const bureau = useMatchesMedia("(width >= 48rem) and (not (pointer: coarse))")
  useVerrouDeDefilement(ouverte && !bureau)

  const changer: NonNullable<DialogPrimitive.Root.Props["onOpenChange"]> = (suivante, details) => {
    if (open === undefined) setOuverteSeule(suivante)
    onOpenChange?.(suivante, details)
  }

  return (
    <Sheet open={ouverte} onOpenChange={changer} modal={bureau ? true : "trap-focus"}>
      {declencheur ? <SheetTrigger render={declencheur} /> : null}
      <SheetPortal>
        <SheetOverlay className="bg-foreground/35" />
        <DialogPrimitive.Popup
          data-slot="feuille-du-bas"
          // base-ui ne pose pas `aria-modal` : sans lui, un lecteur d'écran peut sortir du dialogue
          // en navigation de lecture (point porteur n° 1, TCK-2688).
          aria-modal="true"
          className={cn(
            "fixed z-50 flex flex-col bg-card text-card-foreground shadow-feuille outline-none duration-200",
            "inset-x-0 bottom-0 max-h-[90dvh] rounded-t-2xl",
            // TCK-3250 — sans transition en saisie : le champ est ramené en vue dans la géométrie finale.
            "saisie:transition-none",
            // ADR-0133 (TCK-2995) — en saisie, posée sur le clavier, bornée par la fenêtre visible.
            "saisie:bottom-[var(--clavier,0px)] saisie:max-h-[min(90dvh,calc(var(--vue-h,90dvh)-var(--spacing)*2))]",
            "data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 motion-reduce:data-open:animate-none motion-reduce:data-closed:animate-none",
            "max-md:data-open:slide-in-from-bottom max-md:data-closed:slide-out-to-bottom",
            // TCK-2688 — dès md, le panneau latéral droit (cf. `PanneauDroit`), modal.
            dialogue
              ? // TCK-2912 — ou le dialogue centré de la maquette (`app-baux` a-4) : 520 px, coins de 16 px.
                "md:inset-auto md:top-1/2 md:left-1/2 md:w-130 md:max-w-[calc(100%-var(--spacing)*8)] md:max-h-[calc(100dvh-var(--spacing)*8)] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-2xl md:data-open:zoom-in-95 md:data-closed:zoom-out-95 md:saisie:top-[calc(var(--vue-top,0px)+var(--vue-h,100dvh)/2)] md:saisie:bottom-auto md:saisie:max-h-[var(--vue-h,100dvh)]"
              : "md:inset-x-auto md:inset-y-0 md:right-0 md:max-h-none md:w-panneau md:max-w-full md:rounded-none md:border-l md:border-border md:shadow-panneau md:data-open:slide-in-from-right md:data-closed:slide-out-to-right md:saisie:top-[var(--vue-top,0px)] md:saisie:bottom-auto md:saisie:h-[var(--vue-h,100dvh)] md:saisie:max-h-none",
            className
          )}
          {...props}
        >
          <SuiviDeLaFenetre corps="feuille-du-bas-corps" />
          <div
            data-slot="feuille-du-bas-poignee"
            aria-hidden="true"
            className="mx-auto mt-2 h-1 w-8 flex-none rounded-full bg-border md:hidden"
          />
          <div
            data-slot="feuille-du-bas-en-tete"
            className={cn(
              "flex flex-none items-center gap-2 py-1 pr-1 pl-4 md:h-14 md:border-b md:border-border md:py-0 md:pr-2 md:pl-5",
              dialogue && "md:pr-3 md:pl-6"
            )}
          >
            <SheetTitle className="min-w-0 flex-1 truncate text-titre-court font-semibold">{titre}</SheetTitle>
            <SheetClose
              data-slot="feuille-du-bas-fermer"
              render={<Button variant="ghost" size="icon" className="text-foreground max-md:size-11" aria-label={t("close")} />}
            >
              <XIcon className="size-5" aria-hidden="true" />
            </SheetClose>
          </div>
          <div
            data-slot="feuille-du-bas-corps"
            className={cn(
              "min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 md:p-5",
              dialogue && "md:p-6",
              pied ? "pb-4" : "pb-[calc(var(--spacing)*4+env(safe-area-inset-bottom))] max-md:saisie:pb-4"
            )}
          >
            {children}
          </div>
          {pied ? (
            <PiedDeSurface
              centreDesMd={dialogue}
              data-slot="feuille-du-bas-pied"
              className={cn(
                "flex-none border-t border-border px-4 pt-3 pb-[calc(var(--spacing)*3+env(safe-area-inset-bottom))] max-md:saisie:pb-3 md:flex md:justify-end md:gap-2 md:px-5 md:py-3",
                dialogue && "md:px-6 md:py-4"
              )}
            >
              {pied}
            </PiedDeSurface>
          ) : null}
        </DialogPrimitive.Popup>
      </SheetPortal>
    </Sheet>
  )
}

export { FeuilleDuBas }
export type { FeuilleDuBasProps }
