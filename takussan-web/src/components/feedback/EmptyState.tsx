import type { ComponentPropsWithoutRef, ReactNode } from 'react';

import { cn } from '@/lib/utils';

type EmptyStateProps = Omit<ComponentPropsWithoutRef<'div'>, 'title'> & {
  /** Icône lucide, en `size-8` — posée dans une pastille ronde. Optionnelle. */
  readonly icon?: ReactNode;
  /** Titre court. Déjà traduit : ce composant ne parle à personne (cf. plus bas). */
  readonly title: ReactNode;
  /** Une phrase d'encouragement, pas une constatation (`docs/design-guidelines.md`). */
  readonly description?: ReactNode;
  /** Le CTA — un `<Button>` ou un `<Link className={buttonVariants()}>`. */
  readonly action?: ReactNode;
  /**
   * TCK-2687 — `nue` : l'état vide des maquettes retenues de `/app` (`EtatVide`,
   * `chrome-app.tsx:666`) — ni carte ni pointillé, `px-6 py-12`, disque de 48 px en encre discrète,
   * titre DM Sans, texte `max-w-xs`, action à 20 px. `carte` : celui d'avant (site public,
   * `/super-admin`).
   */
  readonly variant?: 'carte' | 'nue';
};

/**
 * Lot fidélité 5 (ADR-0142) — sous la console, les deux variantes prennent les pièces du `Vide` de ses maquettes
 * (`f10-pieces`, `f11-pieces`, `f12-pieces` : 20 écrans au bureau, 5 au téléphone) : disque de 48 en `bg-muted`, à
 * l'encre discrète, autour d'une icône de 24 ; titre en DM Sans 16 / 600 ; phrase de 13 px, interligne 1,5, sur
 * `max-w-md` ; action à 20 px. Des variantes `portee-console:` sur les éléments INTERNES (aucun appelant ne les
 * fusionne) : hors de la console, `/app` et le site public gardent leurs classes, au pixel. L'icône est forcée à
 * `size-6` par le disque : les appelants de la console la posent en `size-5`, `size-6` ou `size-8`.
 */
const DISQUE_CONSOLE = 'portee-console:size-12 portee-console:text-muted-foreground portee-console:[&_svg]:size-6';
const TITRE_CONSOLE = 'portee-console:font-sans portee-console:text-action';
const TEXTE_CONSOLE = 'portee-console:max-w-md portee-console:text-ui portee-console:leading-normal';

/**
 * L'UNIQUE état vide du produit.
 *
 * `docs/design-guidelines.md:13` demande « une seule façon d'afficher un état vide ». Au
 * 2026-08-15, avant ce fichier, il y en avait **au moins 41, sur 32 fichiers, en 23 formes de
 * `className` distinctes** — et le nom `EmptyState` était déjà pris **huit fois**, chaque fois
 * comme fonction privée locale, jamais exportée. Une convention que rien ne mesure a été violée
 * huit fois ; c'est `scripts/check-feedback-states.mjs` qui la tient désormais.
 *
 * ## Pourquoi ce composant ne traduit PAS lui-même
 *
 * Il est **purement présentationnel** : ni `'use client'`, ni `useTranslations`. C'est délibéré et
 * c'est la contrainte qui commande sa forme.
 *
 * Deux des surfaces qu'il sert sont des server components `async` — `admin/agency/page.tsx` et
 * `app/inventories/new/page.tsx` — et un troisième groupe est rendu depuis des client components.
 * Un hook de traduction ici en ferait une frontière client : les pages serveur ne pourraient plus
 * l'importer sans embarquer un bundle dont elles n'ont pas besoin. L'appelant choisit donc son
 * canal — `useTranslations` côté client, `getTranslations` côté serveur — et passe des chaînes
 * déjà traduites.
 *
 * ## Ce qu'il faut lui laisser passer
 *
 * Les props résiduelles sont spread sur le conteneur, et ce n'est pas de la complaisance :
 * `ConsoleDeLEquipe` ancre un `data-testid` sur son état vide, et `PropertiesDiscoveryPage` rend le
 * sien **dans une grille** et a besoin de `className="col-span-full"`. Sans l'un la migration
 * perdait un point d'ancrage de test, sans l'autre elle cassait une mise en page.
 */
export function EmptyState({
  icon,
  title,
  description,
  action,
  variant = 'carte',
  className,
  ...props
}: EmptyStateProps) {
  if (variant === 'nue') {
    return (
      <div className={cn('flex flex-col items-center px-6 py-12 text-center', className)} {...props}>
        {icon ? (
          <div className={cn('mb-4 flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground', DISQUE_CONSOLE)}>
            {icon}
          </div>
        ) : null}
        <h2 className={cn('text-base font-semibold text-balance text-foreground', TITRE_CONSOLE)}>{title}</h2>
        {description ? (
          <p className={cn('mt-1 max-w-xs text-sm text-pretty text-muted-foreground', TEXTE_CONSOLE)}>{description}</p>
        ) : null}
        {action ? <div className="mt-5">{action}</div> : null}
      </div>
    );
  }

  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card p-10 text-center',
        // Lot fidélité 5 — la carte du `Vide` des maquettes de la console : filet plein, `px-6 py-14`.
        'portee-console:border-solid portee-console:px-6 portee-console:py-14',
        className,
      )}
      {...props}
    >
      {icon ? (
        <div
          className={cn(
            'mb-4 rounded-full bg-muted p-4 text-accent',
            'portee-console:flex portee-console:items-center portee-console:justify-center portee-console:p-0',
            DISQUE_CONSOLE,
          )}
        >
          {icon}
        </div>
      ) : null}
      <h2 className={cn('font-display text-base font-semibold text-balance text-foreground', TITRE_CONSOLE)}>{title}</h2>
      {description ? (
        <p className={cn('mt-1 max-w-md text-sm text-pretty text-muted-foreground', TEXTE_CONSOLE)}>{description}</p>
      ) : null}
      {action ? <div className="mt-4 portee-console:mt-5">{action}</div> : null}
    </div>
  );
}

export type { EmptyStateProps };
