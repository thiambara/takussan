import type { ReactNode } from 'react';
import { BadgeCheck } from 'lucide-react';

import { LienLocalise } from '@/components/shared/LienLocalise';
import { cn } from '@/lib/utils';
import { lireMarkdownRestreint, type Enligne } from '@/lib/places/markdown-restreint';
import type { TexteDuLieu as Texte } from '@/lib/places/lieux';

function enligne(contenu: readonly Enligne[]): ReactNode[] {
  return contenu.map((n, i) => {
    if (n.type === 'gras') return <strong key={i}>{n.texte}</strong>;
    if (n.type === 'lien') {
      return (
        <LienLocalise key={i} href={n.href} prefetch={false} className="text-primary-deep underline underline-offset-4 hover:text-foreground">
          {n.texte}
        </LienLocalise>
      );
    }
    return <span key={i}>{n.texte}</span>;
  });
}

function dateLisible(iso: string | null, locale: string): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat(locale === 'en' ? 'en' : 'fr', { dateStyle: 'long', timeZone: 'Africa/Dakar' }).format(d);
}

/** Le traducteur de l'espace `places`, passé par la page (composants SYNCHRONES : rendus en un passage). */
export type Traducteur = (cle: string, valeurs?: Record<string, string | number>) => string;

interface TexteDuLieuProps {
  readonly texte: Texte;
  /** La langue de la PAGE (pour la date) ; celle du texte est la sienne (`lang`). */
  readonly locale: string;
  /** Au téléphone, replié sous « Lire la suite » (maquette quartier A) ; entier au bureau. */
  readonly replie: boolean;
  readonly t: Traducteur;
  readonly className?: string;
}

/**
 * TCK-3028 (ADR-0141 § 5) — le texte relu et PUBLIÉ d'un lieu, tel que l'API le sert, et sa signature.
 *
 * - Jamais de HTML injecté : le Markdown restreint (`lireMarkdownRestreint`, TCK-3027) devient des éléments.
 * - « Lire la suite » est une case à cocher et du CSS : le texte ENTIER est dans le HTML servi, sans
 *   JavaScript (AC3) ; seul l'affichage le replie, au téléphone.
 * - `lang` est la langue DU TEXTE : sous `/wo`, l'API sert le français, et le bloc le dit.
 * - Ce composant n'est rendu qu'avec un texte : sans texte publié, la page n'en invente aucun.
 */
export function TexteDuLieu({ texte, locale, replie, t, className }: TexteDuLieuProps) {
  const blocs = lireMarkdownRestreint(texte.body);
  const date = dateLisible(texte.updated_at ?? texte.published_at, locale);

  const corps = (
    <div className="space-y-4 text-base leading-relaxed text-encre-douce">
      {blocs.map((b, i) => {
        if (b.type === 'titre') {
          return b.niveau === 2 ? (
            <h2 key={i} className="pt-2 font-display text-lg font-semibold tracking-tight text-foreground">{enligne(b.contenu)}</h2>
          ) : (
            <h3 key={i} className="pt-1 font-display text-base font-semibold tracking-tight text-foreground">{enligne(b.contenu)}</h3>
          );
        }
        if (b.type === 'liste') {
          const Liste = b.ordonnee ? 'ol' : 'ul';
          return (
            <Liste key={i} className={cn('space-y-1 pl-5', b.ordonnee ? 'list-decimal' : 'list-disc')}>
              {b.items.map((item, j) => <li key={j}>{enligne(item)}</li>)}
            </Liste>
          );
        }
        return <p key={i}>{enligne(b.contenu)}</p>;
      })}
    </div>
  );

  return (
    <article lang={texte.locale} aria-label={t('text.label')} className={className}>
      {texte.intro ? <p className="mb-5 text-lg leading-relaxed text-foreground">{texte.intro}</p> : null}
      {replie ? (
        <div>
          <input type="checkbox" id="lire-la-suite" className="peer sr-only" aria-label={t('text.readMore')} />
          <div className="relative max-h-56 overflow-hidden after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-24 after:bg-linear-to-t after:from-background after:to-transparent peer-checked:max-h-none peer-checked:after:hidden lg:max-h-none lg:after:hidden">
            {corps}
          </div>
          <label htmlFor="lire-la-suite" className="mt-2 inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-primary-deep underline underline-offset-4 peer-checked:hidden peer-focus-visible:ring-2 peer-focus-visible:ring-ring lg:hidden">
            {t('text.readMore')}
          </label>
          <label htmlFor="lire-la-suite" className="mt-2 hidden min-h-11 cursor-pointer items-center text-sm font-medium text-primary-deep underline underline-offset-4 peer-checked:inline-flex lg:hidden lg:peer-checked:hidden">
            {t('text.readLess')}
          </label>
        </div>
      ) : (
        corps
      )}
      <footer className="mt-6 flex items-start gap-3 border-t border-border pt-5 text-sm leading-snug text-muted-foreground">
        <BadgeCheck className="mt-0.5 size-5 flex-none text-success" aria-hidden="true" />
        <p className="min-w-0">
          {texte.reviewed_by ? (
            <>
              {t('text.reviewedBy')} <span className="font-medium text-foreground">{texte.reviewed_by}</span>
              <br />
            </>
          ) : null}
          {texte.author_name ? t('text.writtenBy', { author: texte.author_name }) : null}
          {texte.author_name && date ? ' · ' : null}
          {date ? t('text.updatedOn', { date }) : null}
        </p>
      </footer>
    </article>
  );
}
