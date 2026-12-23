"use client"

import * as React from "react"
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog"
import { useTranslations } from "next-intl"

import { SuiviDeLaFenetre } from "@/lib/fenetre"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { XIcon } from "lucide-react"

function Dialog({ ...props }: DialogPrimitive.Root.Props) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />
}

function DialogTrigger({ ...props }: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({ ...props }: DialogPrimitive.Portal.Props) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({ ...props }: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({
  className,
  ...props
}: DialogPrimitive.Backdrop.Props) {
  return (
    <DialogPrimitive.Backdrop
      data-slot="dialog-overlay"
      className={cn(
        // Clôture du 2026-12-04 (ADR-0142, amendement) — couleur et flou du voile par jetons : `scrim/10` et 4 px
        // hors de la console (la classe d'avant) ; sous elle, `foreground/30` sans flou (ses maquettes).
        "fixed inset-0 isolate z-50 bg-voile-dialogue duration-100 supports-backdrop-filter:backdrop-blur-voile-dialogue data-open:animate-in motion-reduce:data-open:animate-none data-open:fade-in-0 data-closed:animate-out motion-reduce:data-closed:animate-none data-closed:fade-out-0",
        className
      )}
      {...props}
    />
  )
}

/**
 * ADR-0133 § 11 et 15 (TCK-3149, TCK-3252) — au-dessus du clavier. Ouvert, le dialogue s'abonne à la mesure de la
 * fenêtre ; pendant la saisie, à toute largeur (téléphone couché, tablette), il se centre dans la fenêtre VISIBLE et ne la dépasse pas : son contenu défile, et le champ
 * focalisé y est ramené en vue. Un dialogue plein écran la remplit donc exactement. Un appelant qui pose son propre
 * `saisie:top-*` pose aussi `saisie:translate-y-0`, sous la même borne, et un appelant qui défait le centrage le défait par axe
 * (`translate-x-0 translate-y-0`) : `translate-none` serait rétabli sur les deux par le `-translate-y-1/2` de la saisie.
 */
function DialogContent({
  className,
  children,
  showCloseButton = true,
  ...props
}: DialogPrimitive.Popup.Props & {
  showCloseButton?: boolean
}) {
  const t = useTranslations("common.actions")
  // Un appelant peut renommer le `data-slot` : le suivi vise celui qui est rendu.
  const slot = (props as { "data-slot"?: string })["data-slot"] ?? "dialog-content"
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Popup
        data-slot="dialog-content"
        className={cn(
          // Lot fidélité 5 (ADR-0142) — la place par jetons : `top-1/2 -translate-y-1/2` et la hauteur bornée à
          // `100dvh − 8 × --spacing` hors de la console ; au bureau de la console, haut à 64 px, borné à 64 px du bas
          // (le `Dialogue` des maquettes). La classe d'un appelant (`top-*`, `inset-*`, `translate-y-*`) garde la main.
          "fixed top-haut-dialogue left-1/2 z-50 grid w-full max-w-[calc(100%-var(--spacing)*8)] -translate-x-1/2 translate-y-decalage-dialogue max-h-hauteur-max-dialogue overflow-y-auto gap-4 rounded-xl bg-popover p-4 text-sm text-popover-foreground ring-1 ring-foreground/10 duration-100 outline-none sm:max-w-sm data-open:animate-in motion-reduce:data-open:animate-none data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out motion-reduce:data-closed:animate-none data-closed:fade-out-0 data-closed:zoom-out-95",
          // TCK-3250 — sans transition en saisie : `duration-100` (l'ouverture) animait aussi la hauteur et la place, et le
          // champ était ramené en vue avant que la surface ait fini de rétrécir.
          "saisie:transition-none",
          "saisie:top-[calc(var(--vue-top,0px)+var(--vue-h,100dvh)/2)] saisie:-translate-y-1/2 saisie:max-h-[var(--vue-h,100dvh)]",
          className
        )}
        {...props}
      >
        <SuiviDeLaFenetre corps={slot} />
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            render={
              <Button
                variant="ghost"
                className="absolute top-2 right-2"
                size="icon-sm"
              />
            }
          >
            <XIcon
            />
            <span className="sr-only">{t("close")}</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Popup>
    </DialogPortal>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-2", className)}
      {...props}
    />
  )
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean
}) {
  const t = useTranslations("common.actions")
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "-mx-4 -mb-4 flex flex-col-reverse gap-2 rounded-b-xl border-t bg-muted/50 p-4 sm:flex-row sm:justify-end",
        className
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close render={<Button variant="outline" />}>
          {t("close")}
        </DialogPrimitive.Close>
      )}
    </div>
  )
}

function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn(
        // ADR-0142 (amendement du 2026-12-03) — `text-titre-dialogue` et `font-titre-dialogue` valent
        // `text-base` et 500 hors de la console ; sous elle, 17 px et 600 (sa maquette).
        "font-heading text-titre-dialogue leading-snug font-titre-dialogue text-balance",
        className
      )}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn(
        "text-sm text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
        className
      )}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
