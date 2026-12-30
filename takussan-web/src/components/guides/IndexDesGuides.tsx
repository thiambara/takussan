import NextLink from 'next/link';
import { getTranslations } from 'next-intl/server';
import { ArrowRight, BadgeCheck, BookOpen, Clock } from 'lucide-react';

import { Footer } from '@/components/home/Footer';
import { Navbar } from '@/components/home/Navbar';
import { NavbarSpacer } from '@/components/home/NavbarSpacer';
import { CONTENU_PRINCIPAL_ID } from '@/components/shared/contenu-principal';
import { cheminLocalise } from '@/i18n/routing';
import { jsonLdFilDAriane } from '@/lib/fil-d-ariane';
import { type Guide, THEMES_DES_GUIDES, tousRelus } from '@/lib/guides/contenu';
import { maillonsDuGuide } from '@/lib/guides/jsonld-guide';
import type { LangueDeGuide } from '@/lib/guides/langues';
import { CHEMIN_DE_L_INDICE } from '@/lib/indice/indice';
import { DonneesStructurees } from '@/lib/jsonld';

import { CarteDeGuide, dateDuGuide } from './CarteDeGuide';
import { FilDuGuide } from './FilDuGuide';

export interface IndexDesGuidesProps {
  readonly langue: LangueDeGuide;
  /** Les guides de la langue, le plus récent d'abord : le premier est « à la une ». */
  readonly guides: readonly Guide[];
}

/**
 * L'index des guides — TCK-3029, la proposition unique (`IndexGuides`) : un guide à la une, les
 * thèmes en puces avec leur compte, la grille des autres.
 *
 * Le « pont vers l'indice » de la maquette est posé depuis TCK-3032, sans son chiffre. Les puces de thème sont des repères (leur
 * compte), pas des filtres : un filtre ferait une URL par thème, une facette de plus à canoniser
 * pour une douzaine de pages.
 */
export async function IndexDesGuides({ langue, guides }: IndexDesGuidesProps) {
  const t = await getTranslations({ locale: langue, namespace: 'guides' });
  const maillons = maillonsDuGuide({ accueil: t('breadcrumb.home'), guides: t('breadcrumb.guides') });
  const [une, ...reste] = guides;
  const themes = THEMES_DES_GUIDES.map((theme) => ({ theme, n: guides.filter((g) => g.theme === theme).length })).filter((x) => x.n > 0);

  return (
    <div className="min-h-screen bg-background">
      <DonneesStructurees donnees={jsonLdFilDAriane(maillons, langue)} />
      <Navbar />
      <NavbarSpacer />
      <main id={CONTENU_PRINCIPAL_ID} tabIndex={-1} className="pb-16 focus:outline-none">
        <div className="mx-auto w-full max-w-7xl px-4 pt-4 sm:px-6 lg:px-8 lg:pt-8">
          <FilDuGuide maillons={maillons} langue={langue} libelle={t('breadcrumb.label')} />
          <header className="mt-4 max-w-2xl">
            <h1 className="font-display text-3xl font-bold tracking-tight text-foreground sm:text-4xl">{t('index.title')}</h1>
            <p className="mt-3 text-lg leading-relaxed text-encre-douce text-pretty">{t(tousRelus(guides) ? 'index.leadReviewed' : 'index.lead')}</p>
          </header>

          {themes.length > 0 ? (
            <ul aria-label={t('index.themes')} className="-mx-4 mt-6 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
              {[{ theme: null, n: guides.length }, ...themes].map(({ theme, n }) => (
                // Deux branches aux classes littérales : le fond de chaque puce est DÉCLARÉ sur l'élément qui
                // porte l'encre, et la mesure de contraste le lit (une classe choisie par `cn` lui échappe).
                theme === null ? (
                  <li key="tous" className="inline-flex h-10 flex-none items-center rounded-full bg-foreground px-4 text-sm font-medium text-background">
                    {t('index.all')}
                    <span className="ml-2 tabular-nums text-encre-douce-inverse">{n}</span>
                  </li>
                ) : (
                  <li key={theme} className="inline-flex h-10 flex-none items-center rounded-full border border-border bg-card px-4 text-sm font-medium text-foreground">
                    {t(`themes.${theme}`)}
                    <span className="ml-2 tabular-nums text-muted-foreground">{n}</span>
                  </li>
                )
              ))}
            </ul>
          ) : null}

          {une ? (
            <NextLink
              href={cheminLocalise(`/guides/${une.slug}`, langue)}
              className="mt-8 block rounded-2xl border border-border bg-card p-5 transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring sm:p-8"
            >
              <span className="block text-xs font-semibold uppercase tracking-widest text-primary-deep">
                {t('index.featured')} · {t(`themes.${une.theme}`)}
              </span>
              <span className="mt-2 block max-w-3xl font-display text-2xl font-semibold leading-snug tracking-tight text-foreground text-balance sm:text-3xl">
                {une.title}
              </span>
              <span className="mt-3 block max-w-3xl text-base leading-relaxed text-encre-douce">{une.description}</span>
              <span className="mt-5 flex flex-col gap-1">
                {une.reviewedOn !== null ? (
                  <span className="flex items-center gap-2 text-sm text-muted-foreground">
                    <BadgeCheck className="size-4 text-success" aria-hidden="true" />
                    {t('signature.reviewedBy', { nom: une.reviewedBy })}
                  </span>
                ) : null}
                <span className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Clock className="size-4" aria-hidden="true" />
                  {t('signature.minutes', { count: une.minutes })} · {await dateDuGuide(une)}
                </span>
              </span>
            </NextLink>
          ) : (
            <p className="mt-8 rounded-2xl border border-border bg-card p-8 text-center text-muted-foreground">{t('index.empty')}</p>
          )}

          {reste.length > 0 ? (
            <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {reste.map((g) => (
                <CarteDeGuide key={g.slug} guide={g} />
              ))}
            </div>
          ) : null}

          {/* Le pont vers l'indice (maquette A) — sans le chiffre de la maquette : il demanderait de lire l'indice et
              d'en filtrer les cases publiées, et un chiffre faux coûte plus qu'aucun chiffre. */}
          <section aria-labelledby="guides-pont-indice" className="mt-14 grid items-center gap-6 rounded-2xl bg-secondary p-6 sm:p-8 lg:grid-cols-[1fr_auto]">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-primary-deep">{t('index.pont.kicker')}</p>
              <h2 id="guides-pont-indice" className="mt-1 font-display text-2xl font-semibold tracking-tight text-foreground text-balance">
                {t('index.pont.title')}
              </h2>
              <p className="mt-2 text-base leading-relaxed text-encre-douce text-pretty">{t('index.pont.lead')}</p>
            </div>
            <NextLink
              href={cheminLocalise(CHEMIN_DE_L_INDICE, langue)}
              prefetch={false}
              className="inline-flex min-h-11 items-center gap-2 justify-self-start font-medium text-primary-deep underline-offset-4 hover:underline lg:justify-self-end"
            >
              {t('index.pont.link')}
              <ArrowRight className="size-4" aria-hidden="true" />
            </NextLink>
          </section>

          <p className="mt-10 flex items-center gap-2 text-sm text-muted-foreground">
            <BookOpen className="size-4" aria-hidden="true" />
            {t('index.languages')}
          </p>
        </div>
      </main>
      <Footer />
    </div>
  );
}
