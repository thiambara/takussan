import type { ComponentProps, ReactNode } from 'react';
import type { MDXComponents } from 'mdx/types';
import NextLink from 'next/link';
import { Check, ShieldCheck } from 'lucide-react';

import { cheminLocalise } from '@/i18n/routing';
import type { LangueDeGuide } from '@/lib/guides/langues';
import type { COMPOSANTS_AUTORISES } from '@/lib/guides/contenu';

/**
 * Le rendu du corps d'un guide (TCK-3029) : les balises Markdown et les DEUX composants de la liste
 * fermée (`COMPOSANTS_AUTORISES`, `src/lib/guides/contenu.ts`). Un composant qui manquerait ici
 * ferait lever MDX au rendu ; un composant de plus ici ne servirait à rien : la garde l'a déjà
 * refusé sur l'arbre. Le type ci-dessous exige la correspondance.
 */

interface Libelles {
  readonly essentiel: string;
  readonly aVerifier: string;
}

/** « L'essentiel » — la liste qui ouvre le guide, sur l'aplat sable. */
function Essentiel({ titre, children }: { readonly titre: string; readonly children?: ReactNode }) {
  return (
    <section aria-label={titre} className="mt-8 rounded-xl bg-secondary p-5 [&_li]:flex [&_li]:gap-2.5 [&_ul]:mt-3 [&_ul]:list-none [&_ul]:space-y-2.5 [&_ul]:pl-0">
      <p className="flex items-center gap-2 font-display text-lg font-semibold text-foreground">
        <Check className="size-5 text-primary-deep" aria-hidden="true" />
        {titre}
      </p>
      {children}
    </section>
  );
}

/**
 * « À vérifier » — l'encadré d'avertissement de la maquette C, au fil du texte : une liste de
 * CASES purement visuelles (un pseudo-élément, absent de l'arbre d'accessibilité), sans état.
 */
function AVerifier({ titre, children }: { readonly titre: string; readonly children?: ReactNode }) {
  return (
    <aside
      aria-label={titre}
      className="my-6 rounded-xl border border-warning/30 bg-warning/10 p-4 [&_li]:flex [&_li]:gap-2.5 [&_li]:text-sm [&_li]:leading-relaxed [&_li]:text-foreground [&_li]:before:mt-0.5 [&_li]:before:size-4 [&_li]:before:flex-none [&_li]:before:rounded [&_li]:before:border-2 [&_li]:before:border-warning [&_li]:before:bg-card [&_li]:before:content-[''] [&_ul]:mt-2 [&_ul]:list-none [&_ul]:space-y-2 [&_ul]:pl-0"
    >
      <p className="flex items-center gap-2 font-display text-sm font-semibold text-foreground">
        <ShieldCheck className="size-4 text-warning" aria-hidden="true" />
        {titre}
      </p>
      {children}
    </aside>
  );
}

/** Un lien du corps : interne → la langue du guide ajoutée ; externe (`https://`) → nouvel onglet. */
function Lien({ href = '', langue, children }: { readonly href?: string; readonly langue: LangueDeGuide; readonly children?: ReactNode }) {
  const classes = 'font-medium text-primary-deep underline underline-offset-4 hover:text-primary';
  if (href.startsWith('https://')) {
    return (
      <a href={href} rel="noopener noreferrer" target="_blank" className={classes}>
        {children}
      </a>
    );
  }
  if (href.startsWith('#')) return <a href={href} className={classes}>{children}</a>;
  return (
    <NextLink href={cheminLocalise(href, langue)} className={classes}>
      {children}
    </NextLink>
  );
}

export function composantsDuGuide(langue: LangueDeGuide, libelles: Libelles): MDXComponents {
  return {
    Essentiel: ({ children }: { readonly children?: ReactNode }) => <Essentiel titre={libelles.essentiel}>{children}</Essentiel>,
    AVerifier: ({ children }: { readonly children?: ReactNode }) => <AVerifier titre={libelles.aVerifier}>{children}</AVerifier>,
    h2: ({ id, children }: ComponentProps<'h2'>) => (
      <h2 id={id} className="mt-12 scroll-mt-28 font-display text-2xl font-semibold tracking-tight text-foreground text-balance">
        {children}
      </h2>
    ),
    h3: ({ children }: ComponentProps<'h3'>) => (
      <h3 className="mt-8 font-display text-xl font-semibold tracking-tight text-foreground">{children}</h3>
    ),
    p: ({ children }: ComponentProps<'p'>) => (
      <p className="mt-4 text-base leading-relaxed text-encre-douce sm:text-lg sm:leading-relaxed">{children}</p>
    ),
    ul: ({ children }: ComponentProps<'ul'>) => (
      <ul className="mt-4 list-disc space-y-2 pl-5 text-base leading-relaxed text-encre-douce marker:text-muted-foreground sm:text-lg">{children}</ul>
    ),
    ol: ({ children }: ComponentProps<'ol'>) => (
      <ol className="mt-4 list-decimal space-y-2 pl-5 text-base leading-relaxed text-encre-douce sm:text-lg">{children}</ol>
    ),
    strong: ({ children }: ComponentProps<'strong'>) => <strong className="font-semibold text-foreground">{children}</strong>,
    blockquote: ({ children }: ComponentProps<'blockquote'>) => (
      <blockquote className="my-6 border-l-4 border-primary pl-5 text-foreground">{children}</blockquote>
    ),
    a: ({ href, children }: ComponentProps<'a'>) => (
      <Lien href={href} langue={langue}>
        {children}
      </Lien>
    ),
  } satisfies MDXComponents & Record<(typeof COMPOSANTS_AUTORISES)[number], unknown>;
}
