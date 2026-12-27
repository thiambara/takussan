import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

/**
 * Revue design 2026-09-16 — trois écarts de la primitive, corrigés ici pour les 117 pages à la fois :
 *
 *  - `transition-all` → la liste exacte des propriétés qui changent (couleurs, anneau, échelle) :
 *    `all` anime aussi `padding`/`width` quand un appelant les fait varier.
 *  - la pression passe de `translate-y-px` à `scale-[0.96]` — un retour tactile qui ne décale
 *    aucune ligne de base ; neutralisé sous `prefers-reduced-motion`.
 *  - le bouton PLEIN n'avait d'état de survol que rendu en `<a>` (`[a]:hover:bg-primary/80`) :
 *    un `<button>` principal ne réagissait pas au pointeur. Le survol prend `--primary-deep`, le
 *    « terracotta profond (hover) » de la charte — plus sombre, donc l'encre claire y GAGNE du
 *    contraste là où `/80` en perdait.
 *  - sous `sm`, les tailles `default`/`lg`/`icon` tiennent au moins 40 px et `sm`/`icon-sm` 36 px
 *    (28-32 px avant, relevé par trois groupes de la revue). C'est un PLANCHER, et il vit dans
 *    `@layer components` (`.plancher-tactile-*`, `globals.css`) — PAS dans les utilitaires :
 *    - une hauteur (`max-sm:h-10`) aurait ramené à 40 px un appelant en `h-11` ;
 *    - un utilitaire (`max-sm:min-h-10`) BATTAIT le `min-h-14` d'un appelant sous 640 px — même
 *      spécificité, variante émise plus tard, et `twMerge` ne voit aucun conflit entre les deux.
 *      Mesuré en relecture : `ContactSheet` rabotée de 56 à 40 px, `StepLieu` de 44 à 36.
 *    Une couche inférieure perd contre TOUT utilitaire d'appelant, quelle que soit sa spécificité :
 *    le plancher ne peut plus que relever, jamais raboter. Le bureau (≥ `sm`) ne bouge pas.
 *    `xs`/`icon-xs` restent délibérément compacts.
 *  - le survol `--primary-deep` est redéfini sous `.dark`, où l'encre devient sombre : plus
 *    CLAIR que `--primary` là-bas (6,78:1), sinon 2,18:1.
 */
const buttonVariants = cva(
  // TCK-2712 (7) — `text-bouton` (jeton de `densite-de-l-app`) : `text-sm` partout, sauf au pointeur
  // grossier dès `lg` dans `/app`, où un bouton de 44 px reçoit le texte du téléphone (14 px).
  "inline-flex shrink-0 items-center justify-center border-transparent bg-clip-padding text-bouton font-medium whitespace-nowrap transition-[color,background-color,border-color,box-shadow,scale] outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring active:not-aria-[haspopup]:scale-[0.96] motion-reduce:active:not-aria-[haspopup]:scale-100 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        // Lot fidélité 5 (ADR-0142) — l'épaisseur du bord est dans CHAQUE variante, plus dans la base (un
        // `buttonVariants()` posé sans `cn()` aurait porté deux épaisseurs) : `border` (1 px) pour le contour et le
        // danger, que la maquette borde ; `--epaisseur-bord-bouton` pour les autres, 1 px hors de la console (la
        // classe d'avant) et 0 sous elle (`BoutonConsole` plein, discret : l'aplat couvre ses 32 px).
        default: "border-(length:--epaisseur-bord-bouton) bg-primary text-primary-foreground hover:bg-[var(--primary-deep)]",
        // TCK-2686 — sous la portée `/app`, quatre variantes prennent l'aspect de la maquette par des
        // JETONS (`globals.css`, bloc `densite-de-l-app`), qu'une classe d'appelant remplace :
        // contour sur `bg-card`, doux à l'encre `primary-deep` en 600, discret à l'encre douce,
        // danger bordé de `destructive/30`. Hors portée, chaque jeton vaut la classe d'avant.
        outline:
          "border border-border bg-fond-contour hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50",
        secondary:
          "border-(length:--epaisseur-bord-bouton) bg-secondary text-encre-bouton-doux font-bouton-doux hover:bg-secondary/80 aria-expanded:bg-secondary aria-expanded:text-encre-bouton-doux",
        ghost:
          "border-(length:--epaisseur-bord-bouton) text-encre-discrete hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50",
        // TCK-480 — PLAFOND DES APLATS : aucun fond qui porte `text-destructive` au-delà de
        // `/15`. Les trois valeurs corrigées ici (hover `/20`, sombre `/20`, sombre hover
        // `/30`) sont celles qui écrasaient l'encre : mesuré avant correctif, 3,17:1 en
        // clair au survol et 3,39:1 en sombre au survol, encre et fond issus du MÊME jeton.
        // L'anneau et la bordure gardent leurs poids : ils ne portent pas de texte.
        destructive:
          "border border-bord-danger bg-destructive/10 text-destructive hover:bg-destructive/10 focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:bg-destructive/10 dark:hover:bg-destructive/10 dark:focus-visible:ring-destructive/40",
        link: "border-(length:--epaisseur-bord-bouton) text-primary underline-offset-4 hover:underline",
        // TCK-2686 — le bouton SOMBRE des maquettes (« Faire », « Réessayer » : 16 pages au bureau,
        // 7 au téléphone), décidé par le porteur le 2026-11-10 (décision 2 a, ADR-0106 § 2) contre
        // la ligne « un seul style de bouton principal » de la charte, amendée. 17,9:1 en clair.
        sombre: "border-(length:--epaisseur-bord-bouton) bg-foreground text-background hover:bg-foreground/90 aria-expanded:bg-foreground/90",
      },
      size: {
        // TCK-2686 (amende TCK-2460) — les hauteurs viennent des jetons de l'échelle de densité :
        // `h-controle` vaut `h-10` hors portée, 44 px sous le pouce et `h-9` au bureau dans `/app`.
        // ADR-0142 (amendement du 2026-12-03) — `h-bouton` et `rounded-bouton` valent `h-controle` et
        // `rounded-lg` hors de la console ; sous elle, au bureau, 32 px et `rounded-md` (sa maquette).
        // Le rayon vit dans CHAQUE taille, plus dans la base : un `buttonVariants()` posé sans `cn()`
        // aurait porté `rounded-lg` ET `rounded-bouton`, et l'ordre de la feuille aurait départagé.
        // Passe des briques (2026-12-04) — `px-bouton-x` : le `px-3.5` d'avant hors de la console, `px-3` sous elle au bureau.
        default:
          "h-bouton rounded-bouton gap-1.5 px-bouton-x plancher-tactile-10 has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3",
        xs: "h-6 gap-1 rounded-[min(var(--radius-md),10px)] px-2 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-controle-petit gap-petit-bouton-espace plancher-tactile-9 rounded-petit-bouton px-petit-bouton-x text-petit-bouton in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-11 rounded-lg gap-1.5 px-4 plancher-tactile-10 has-data-[icon=inline-end]:pr-3.5 has-data-[icon=inline-start]:pl-3.5",
        // TCK-2686 — l'action principale (barre collante, pied de formulaire) : 48 px, px-5, 15 px.
        xl: "h-controle-action rounded-lg gap-1.5 px-5 text-corps plancher-tactile-10 has-data-[icon=inline-end]:pr-4 has-data-[icon=inline-start]:pl-4",
        // L'ordre compte pour `scripts/i18n-scan.mjs` : « controle plancher » se lirait comme une phrase.
        icon: "plancher-tactile-carre-10 size-controle rounded-lg",
        "icon-xs":
          "size-6 rounded-[min(var(--radius-md),10px)] in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3",
        "icon-sm":
          "size-8 plancher-tactile-carre-9 rounded-[min(var(--radius-md),12px)] in-data-[slot=button-group]:rounded-lg",
        "icon-lg": "size-11 rounded-lg",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  disabled: desactive,
  focusableWhenDisabled,
  enAttente = false,
  ...props
}: ButtonPrimitive.Props &
  VariantProps<typeof buttonVariants> & {
    /** P306.01 — l'envoi est en cours : le bouton est inerte et d'aspect désactivé, mais garde le focus. */
    readonly enAttente?: boolean
  }) {
  const disabled = desactive || enAttente
  const focalisable = focusableWhenDisabled || enAttente
  return (
    <ButtonPrimitive
      data-slot="button"
      disabled={disabled}
      focusableWhenDisabled={focalisable}
      // P287.09 — base-ui pose alors `aria-disabled` à la place de `disabled` : les `disabled:` de la base ne jouent plus.
      className={cn(buttonVariants({ variant, size, className }), disabled && focalisable && "pointer-events-none opacity-50")}
      {...props}
    />
  )
}

export { Button, buttonVariants }
