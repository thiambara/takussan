"use client"

import * as React from "react"
import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { Menu as MenuPrimitive } from "@base-ui/react/menu"

import { cn } from "@/lib/utils"

function DropdownMenu({ ...props }: MenuPrimitive.Root.Props) {
  return <MenuPrimitive.Root data-slot="dropdown-menu" {...props} />
}

/**
 * `enAttente` (P306.01) — le geste choisi est en cours d'envoi. Avec `disabled`, le menu qui se ferme ne peut pas
 * rendre le focus à son bouton, et le clavier repart du haut de la page. `Menu.Trigger` ne connaît pas
 * `focusableWhenDisabled` : c'est le bouton rendu qui le porte et qui arrête la souris comme le clavier. Un
 * déclencheur qui rend un `Button` écrit donc `enAttente` sur ce `Button`.
 */
function DropdownMenuTrigger({
  enAttente,
  render,
  ...props
}: MenuPrimitive.Trigger.Props &
  ({ readonly enAttente?: undefined } | { readonly enAttente: boolean; readonly render?: undefined })) {
  return (
    <MenuPrimitive.Trigger
      data-slot="dropdown-menu-trigger"
      // Le même élément avant, pendant et après l'attente : un bouton remonté perdrait le focus.
      render={enAttente === undefined ? render : <ButtonPrimitive disabled={enAttente} focusableWhenDisabled={enAttente} />}
      {...props}
    />
  )
}

function DropdownMenuPortal({ ...props }: MenuPrimitive.Portal.Props) {
  return <MenuPrimitive.Portal data-slot="dropdown-menu-portal" {...props} />
}

/**
 * ⚠ **Le popup était rempli d'un blanc LITTÉRAL, avec `text-foreground` par-dessus** — donc,
 * sous `.dark`, de l'encre #fcf9f3 sur un fond #ffffff : 1,07:1. Le blanc ne basculait pas,
 * l'encre si. Porté sur `--popover` / `--popover-foreground` par TCK-384, la paire que ce
 * composant aurait dû lire depuis l'origine (17,53:1 en clair, 15,16:1 en sombre).
 *
 * L'anneau était un noir littéral à 5 % ; il passe à `ring-border`. `--border` EST la valeur que
 * ce noir approchait en clair, et il devient un filet CLAIR sous `.dark` (`oklch(1 0 0 / 10%)`) —
 * un hairline sombre sur une surface sombre ne dessine rien.
 *
 * ⚠ L'ombre ne pouvait pas devenir un `shadow-*` standard sans changer la géométrie (0 0 40px 0,
 * une lueur ambiante, pas une ombre portée). Elle garde sa géométrie et lit le jeton :
 * `color-mix` sur `var(--foreground)` à 4 % rend en clair très exactement le noir-brun à 4 %
 * qu'elle écrivait en dur (`--foreground` vaut #1f1812), et devient sous `.dark` une lueur
 * claire — ce qui est la forme d'élévation qui fonctionne sur une surface sombre.
 *
 * `voile` (revue adverse de TCK-2491, I2 — le patron de `PopoverContent`, TCK-572) — un voile
 * TRANSPARENT sous le menu, qui reçoit l'appui « à côté » : le menu se ferme et RIEN d'autre ne se
 * passe. ⚠ Le voile interne de Base UI ne suffit pas : ouvert DANS un dialogue modal (le tiroir de
 * `/app`), il n'est pas posé, et l'appui qui fermait le menu du compte activait aussi la ligne
 * dessous (« Publier un bien » → `/app/properties/new`, mesuré au toucher et à la souris). Juste sous
 * le positionneur (`z-[1099]` contre `z-[1100]`), donc au-dessus du tiroir (`z-50`). Opt-in : les
 * autres menus sont inchangés.
 */
function DropdownMenuContent({
  className,
  sideOffset = 8,
  align = "end",
  voile = false,
  ...props
}: MenuPrimitive.Popup.Props & {
  sideOffset?: number
  align?: MenuPrimitive.Positioner.Props["align"]
  readonly voile?: boolean
}) {
  return (
    <DropdownMenuPortal>
      {voile ? (
        <MenuPrimitive.Backdrop data-slot="dropdown-menu-voile" className="fixed inset-0 z-[1099]" />
      ) : null}
      {/*
        The Positioner is the element that gets portaled to <body>; the Popup
        sits inside it. The z-index MUST live on the Positioner — otherwise
        the menu lands inside a `position: fixed` ancestor's stacking context
        (e.g. the home navbar at `z-50`) and renders behind it. Mirrors the
        Popover and Select primitives.
      */}
      <MenuPrimitive.Positioner
        sideOffset={sideOffset}
        align={align}
        className="isolate z-[1100]"
      >
        <MenuPrimitive.Popup
          data-slot="dropdown-menu-content"
          className={cn(
            "z-[1100] min-w-48 overflow-hidden rounded-xl bg-popover p-1 text-sm text-popover-foreground shadow-[0_0_40px_0_color-mix(in_srgb,var(--foreground)_4%,transparent)] outline-none ring-1 ring-border data-open:animate-in motion-reduce:data-open:animate-none data-open:fade-in-0 data-closed:animate-out motion-reduce:data-closed:animate-none data-closed:fade-out-0",
            className
          )}
          {...props}
        />
      </MenuPrimitive.Positioner>
    </DropdownMenuPortal>
  )
}

function DropdownMenuItem({
  className,
  ...props
}: MenuPrimitive.Item.Props) {
  return (
    <MenuPrimitive.Item
      data-slot="dropdown-menu-item"
      className={cn(
        "relative flex cursor-pointer select-none items-center gap-2 rounded-md px-3 py-2 text-sm outline-none data-highlighted:bg-muted data-highlighted:text-foreground data-disabled:pointer-events-none data-disabled:opacity-50",
        // Coque gelée (2026-12-04, ADR-0142) — sous la console, l'élément de ses maquettes (`MenuGestes`, `MenuSite`) :
        // 13 px sur un interligne de 1,5 (19,5), et l'élément survolé sur `primary/6` au lieu de `muted`. Hors de la
        // console, rien ne change (la variante ne s'y applique pas).
        "portee-console:text-ui portee-console:leading-normal portee-console:data-highlighted:bg-primary/6",
        className
      )}
      {...props}
    />
  )
}

function DropdownMenuSeparator({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dropdown-menu-separator"
      className={cn("my-1 h-px bg-muted", className)}
      {...props}
    />
  )
}

function DropdownMenuLabel({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dropdown-menu-label"
      className={cn("px-3 py-2 text-xs font-semibold text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuLabel,
  DropdownMenuPortal,
}
