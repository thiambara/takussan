import { titreTypographie } from '@/lib/guides/typographie';
import NextLink from 'next/link';
import { getTranslations } from 'next-intl/server';
import { ArrowRight, BadgeCheck, BookOpen, ChevronDown, List, MapPin } from 'lucide-react';

import { Footer } from '@/components/home/Footer';
import { Navbar } from '@/components/home/Navbar';
import { NavbarSpacer } from '@/components/home/NavbarSpacer';
import { SommaireJuridique } from '@/components/legal/SuiviDeLecture';
import { CONTENU_PRINCIPAL_ID } from '@/components/shared/contenu-principal';
import { cheminLocalise } from '@/i18n/routing';
import { jsonLdFilDAriane } from '@/lib/fil-d-ariane';
import type { Guide } from '@/lib/guides/contenu';
import { jsonLdDuGuide, maillonsDuGuide } from '@/lib/guides/jsonld-guide';
import { DonneesStructurees } from '@/lib/jsonld';

import { CarteDeGuide, dateDuGuide } from './CarteDeGuide';
import { CorpsDuGuide } from './CorpsDuGuide';
import { FilDuGuide } from './FilDuGuide';

/** Le nom d'un lieu lu dans son chemin (`/places/dakar/point-e` → « Point E ») : le guide ne cite que des slugs. */
function nomDuLieu(chemin: string): string {
  const dernier = chemin.split('/').filter(Boolean).pop() ?? '';
  return dernier
    .split('-')
    .map((m) => (m ? m[0]!.toUpperCase() + m.slice(1) : m))
    .join(' ');
}

const initiales = (nom: string) =>
  nom
    .split(/\s+/)
    .map((m) => m[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();

export interface GabaritDuGuideProps {
  readonly guide: Guide;
  /** Les autres guides de la même langue — « À lire aussi ». */
  readonly autres: readonly Guide[];
}

/**
 * Un guide — TCK-3029, maquette retenue le 2026-11-29 : **A, « la colonne de lecture »**, avec les
 * encadrés « À vérifier » de C. Une colonne longue ; au bureau, le sommaire collant à gauche (il
 * suit la lecture : `SommaireJuridique`, le même que les pages légales) ; au téléphone, un
 * sommaire repliable (`<details>`, sans JavaScript). La signature et la date en tête ; les lieux,
 * les annonces et les autres guides en fin d'article.
 *
 * Rendu SERVEUR de bout en bout : seul le suivi du sommaire est un îlot client, sans traduction.
 */
export async function GabaritDuGuide({ guide, autres }: GabaritDuGuideProps) {
  const langue = guide.langue;
  const t = await getTranslations({ locale: langue, namespace: 'guides' });
  const date = await dateDuGuide(guide);

  const maillons = maillonsDuGuide({ accueil: t('breadcrumb.home'), guides: t('breadcrumb.guides') }, guide.title);
  const lier = (chemin: string) => cheminLocalise(chemin, langue);
  const aLire = [
    ...guide.related.guides.flatMap((s) => autres.filter((a) => a.slug === s)),
    ...autres.filter((a) => !guide.related.guides.includes(a.slug)),
  ].slice(0, 3);

  return (
    <div className="min-h-screen bg-background">
      <DonneesStructurees donnees={jsonLdDuGuide(guide, langue)} />
      <DonneesStructurees donnees={jsonLdFilDAriane(maillons, langue)} />
      <Navbar />
      <NavbarSpacer />
      <main id={CONTENU_PRINCIPAL_ID} tabIndex={-1} className="pb-16 focus:outline-none">
        <div className="mx-auto w-full max-w-7xl px-4 pt-4 sm:px-6 lg:px-8 lg:pt-8">
          <div className="lg:grid lg:grid-cols-12 lg:gap-10">
            {/* La colonne de lecture d'abord dans le document ; le sommaire du bureau est posé à gauche par la grille. */}
            <article lang={langue} className="max-w-2xl lg:col-span-7 lg:col-start-4 lg:row-start-1">
              <FilDuGuide maillons={maillons} langue={langue} libelle={t('breadcrumb.label')} />
              <p className="mt-5 text-xs font-semibold uppercase tracking-widest text-primary-deep">
                {t('share.kicker')} · {t(`themes.${guide.theme}`)}
              </p>
              <h1 className="mt-2 font-display text-3xl font-bold leading-tight tracking-tight text-foreground text-balance sm:text-4xl">
                {titreTypographie(guide.title, langue)}
              </h1>
              <p className="mt-4 text-lg leading-relaxed text-encre-douce text-pretty">{guide.description}</p>

              {/* La signature : rédaction, relecture si elle a eu lieu, date — en tête, avant le texte. */}
              <div className="mt-6 flex items-start gap-3 border-y border-border py-4">
                <span
                  className="inline-flex size-10 flex-none items-center justify-center rounded-full bg-secondary font-display text-sm font-semibold text-primary-deep"
                  aria-hidden="true"
                >
                  {initiales(guide.reviewedOn === null ? guide.author : guide.reviewedBy)}
                </span>
                <p className="min-w-0 text-sm leading-snug text-muted-foreground">
                  {t('signature.writtenBy', { nom: guide.author })}
                  <br />
                  {/* TCK-3466 (ADR-0141 § 5) — la relecture ne se dit que datée. */}
                  {guide.reviewedOn !== null ? (
                    <>
                      <span className="font-medium text-foreground">{t('signature.reviewedBy', { nom: guide.reviewedBy })}</span>
                      <BadgeCheck className="ml-1 inline size-4 -translate-y-px text-success" aria-label={t('signature.reviewedMark')} role="img" />
                      <br />
                    </>
                  ) : null}
                  <time dateTime={guide.updated}>{t('signature.updated', { date })}</time> · {t('signature.minutes', { count: guide.minutes })}
                </p>
              </div>

              <details className="group mt-6 rounded-xl border border-border bg-card lg:hidden">
                <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 text-sm font-medium text-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                  <List className="size-4 text-muted-foreground" aria-hidden="true" />
                  <span className="flex-1">{t('toc.summary', { count: guide.sommaire.length })}</span>
                  <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
                </summary>
                <nav aria-label={t('toc.title')} className="border-t border-border px-4 pb-2">
                  <SommaireJuridique entrees={guide.sommaire} />
                </nav>
              </details>

              <CorpsDuGuide guide={guide} libelles={{ essentiel: t('boxes.essential'), aVerifier: t('boxes.check') }} />
            </article>

            <aside className="hidden lg:col-span-3 lg:col-start-1 lg:row-start-1 lg:block">
              <nav aria-labelledby="sommaire-du-guide" className="sticky top-28 max-h-[calc(100dvh-var(--spacing)*32)] overflow-y-auto overscroll-contain pb-8 pt-24">
                <h2 id="sommaire-du-guide" className="px-3 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                  {t('toc.title')}
                </h2>
                <div className="mt-3">
                  <SommaireJuridique entrees={guide.sommaire} compacte />
                </div>
              </nav>
            </aside>
          </div>

          {/* Fin d'article : les lieux et les annonces, puis les autres guides. */}
          <div className="mt-16 space-y-12 border-t border-border pt-12">
            {guide.related.places.length > 0 ? (
              <section aria-labelledby="guide-lieux">
                <h2 id="guide-lieux" className="font-display text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
                  {t('next.places')}
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">{t('next.placesLead')}</p>
                <ul className="mt-4 grid gap-2 sm:grid-cols-2">
                  {guide.related.places.map((lieu) => (
                    <li key={lieu}>
                      <NextLink
                        href={lier(lieu)}
                        className="flex min-h-14 items-center gap-3 rounded-xl border border-border bg-card px-4 transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring"
                      >
                        <MapPin className="size-5 flex-none text-primary" aria-hidden="true" />
                        <span className="flex-1 text-sm font-medium text-foreground">{nomDuLieu(lieu)}</span>
                        <ArrowRight className="size-4 text-muted-foreground" aria-hidden="true" />
                      </NextLink>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            <NextLink
              href={lier('/properties')}
              className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary-deep underline-offset-4 hover:underline"
            >
              {t('next.listings')}
              <ArrowRight className="size-4" aria-hidden="true" />
            </NextLink>

            {aLire.length > 0 ? (
              <section aria-labelledby="guide-autres">
                <h2 id="guide-autres" className="flex items-center gap-2 font-display text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
                  <BookOpen className="size-5 text-primary" aria-hidden="true" />
                  {t('next.others')}
                </h2>
                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  {aLire.map((g) => (
                    <CarteDeGuide key={g.slug} guide={g} />
                  ))}
                </div>
              </section>
            ) : null}
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
