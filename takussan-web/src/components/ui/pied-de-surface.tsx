"use client"

import * as React from "react"

import { useMatchesMedia } from "@/hooks/useMatchesMedia"

const VARIABLE = "--pied-de-surface-hauteur"

/** Les pieds montés, dans l'ordre d'ouverture : le dernier est celui de la surface du dessus. */
const pieds: { hauteur: number }[] = []

function publier() {
  const dessus = pieds.at(-1)
  const { style } = document.documentElement
  if (dessus) style.setProperty(VARIABLE, `${dessus.hauteur}px`)
  else style.removeProperty(VARIABLE)
}

interface PiedDeSurfaceProps extends React.ComponentProps<"div"> {
  /** La surface est un dialogue CENTRÉ dès `md` : son pied n'y est plus au bas de l'écran, et ne relève rien. */
  readonly centreDesMd?: boolean
}

/**
 * TCK-3493 (P287.02 ; porteur, 2026-12-24) — LE PIED FIXE D'UNE FEUILLE OU D'UN PANNEAU : ses boutons sont au bas de
 * l'écran, là où le toast se pose, et le toast passe devant. Tant qu'il est monté, il publie sa hauteur MESURÉE dans
 * `--pied-de-surface-hauteur`, sur `<html>`, et `--toast-bas` (`globals.css`) l'ajoute, comme `--barre-d-action-hauteur`.
 *
 * Une surface ouverte sur une autre : c'est le pied du dessus qui compte, et la fermer rend la place au premier.
 * Des boutons qui défilent avec le contenu ne sont pas un pied : ils ne passent pas par ici.
 */
function PiedDeSurface({ centreDesMd = false, ...props }: PiedDeSurfaceProps) {
  const ref = React.useRef<HTMLDivElement>(null)
  const bureau = useMatchesMedia("(width >= 48rem)")
  const enBas = !(centreDesMd && bureau)

  React.useEffect(() => {
    const element = ref.current
    if (!element || !enBas) return
    const pied = { hauteur: 0 }
    pieds.push(pied)
    const mesurer = () => {
      pied.hauteur = element.getBoundingClientRect().height
      publier()
    }
    mesurer()
    const observateur = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(mesurer)
    // La boîte ENTIÈRE : la zone sûre s'ajoute au rembourrage, que la boîte de contenu (le défaut) ne voit pas.
    observateur?.observe(element, { box: "border-box" })
    return () => {
      observateur?.disconnect()
      pieds.splice(pieds.indexOf(pied), 1)
      publier()
    }
  }, [enBas])

  return <div ref={ref} {...props} />
}

export { PiedDeSurface }
