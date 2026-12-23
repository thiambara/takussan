import { getTranslations } from 'next-intl/server';
import { ArrowRight, Download, TrendingUp } from 'lucide-react';

import { EmptyState, ErrorState } from '@/components/feedback';
import { Footer } from '@/components/home/Footer';
import { Navbar } from '@/components/home/Navbar';
import { NavbarSpacer } from '@/components/home/NavbarSpacer';
import { CONTENU_PRINCIPAL_ID } from '@/components/shared/contenu-principal';
import { LienLocalise } from '@/components/shared/LienLocalise';
import type { Locale } from '@/i18n/config';
import { urlApiPublique } from '@/lib/api';
import { type MaillonDuFil, jsonLdFilDAriane } from '@/lib/fil-d-ariane';
import {
  CHEMIN_API_DU_CSV,
  CHEMIN_DE_LA_METHODE,
  type CaseDeLIndice,
  type ColonneDeLIndice,
  type ContratDeLIndice,
  caseEnAvant,
  casesPubliees,
  colonnesDe,
  idDeCase,
  parVille,
} from '@/lib/indice/indice';
import { jsonLdDeLIndice } from '@/lib/indice/jsonld-indice';
import { type TraducteurDeLIndice, citationsDe, fourchette, libelleDeColonne, libelleDePeriode, montant } from '@/lib/indice/presentation';
import { DonneesStructurees } from '@/lib/jsonld';
import { lireIndice } from '@/lib/queries/indice';
import { cn } from '@/lib/utils';

import { FilDeLIndice } from './FilDeLIndice';
import { type EchelleDeLaJauge, JaugeDeLaCase, MarqueFourchette, MarqueMediane, echelleDeLaJauge } from './JaugeDeLaCase';
import { type CitationSituee, type PanneauDeLIndice, SelectionDeLIndice } from './SelectionDeLIndice';

const CONTRATS: readonly ContratDeLIndice[] = ['rent', 'sale'];

export function BoutonCsv({ libelle, className }: { readonly libelle: string; readonly className?: string }) {
  return (
    <a
      href={urlApiPublique(CHEMIN_API_DU_CSV)}
      download
      className={cn(
        'inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-card px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-muted lg:min-h-10',
        className,
      )}
    >
      <Download className="size-4" aria-hidden="true" />
      {libelle}
    </a>
  );
}

/** Une case du tableau : la médiane en grand, sa jauge, Q1–Q3 et l'échantillon dessous. Absente : un point, rien d'autre. */
function Cellule({
  c,
  t,
  locale,
  ville,
  echelle,
}: {
  readonly c: CaseDeLIndice | undefined;
  readonly t: TraducteurDeLIndice;
  readonly locale: Locale;
  readonly ville?: boolean;
  readonly echelle: EchelleDeLaJauge | null;
}) {
  if (!c) {
    return (
      <span className="text-sm text-muted-foreground">
        <span aria-hidden="true">·</span>
        <span className="sr-only">{t('table.notPublished')}</span>
      </span>
    );
  }
  return (
    <span className="block" data-case={idDeCase(c)}>
      <span className={cn('block whitespace-nowrap font-display font-semibold tabular-nums text-foreground', ville ? 'text-base' : 'text-lg')}>{montant(c.median, locale)}</span>
      {echelle ? <JaugeDeLaCase c={c} echelle={echelle} className="my-1 min-w-20" /> : null}
      <span className="block text-xs tabular-nums text-muted-foreground">
        {fourchette(c, locale)} · {t('table.listings', { count: c.sample_size })}
      </span>
    </span>
  );
}

function Legende({ t, seuil }: { readonly t: TraducteurDeLIndice; readonly seuil: number }) {
  return (
    <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {/* Les trois lignes d'une case, dans l'ordre ; l'écart sépare, sans « · » qui resterait orphelin au retour à la ligne. */}
      <span className="inline-flex items-center gap-1.5">
        <MarqueMediane />
        {t('legend.median')}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <MarqueFourchette />
        {t('legend.range')}
      </span>
      <span>{t('legend.count')}</span>
      <span>{t('legend.empty', { threshold: seuil })}</span>
    </p>
  );
}

/** Le tableau d'une ville pour un contrat (bureau) et ses cartes par lieu (téléphone). */
function TableauDeLaVille({
  ville,
  colonnes,
  contrat,
  periode,
  t,
  locale,
}: {
  readonly ville: ReturnType<typeof parVille>[number];
  readonly colonnes: readonly ColonneDeLIndice[];
  readonly contrat: ContratDeLIndice;
  readonly periode: string;
  readonly t: TraducteurDeLIndice;
  readonly locale: Locale;
}) {
  const lignes = [
    ...(ville.ville.size > 0 ? [{ nom: t('table.wholeCity', { city: ville.nom }), chemin: `/places/${encodeURIComponent(ville.slug)}`, cases: ville.ville, estVille: true }] : []),
    ...ville.quartiers.map((q) => ({
      nom: q.nom,
      chemin: `/places/${encodeURIComponent(ville.slug)}/${encodeURIComponent(q.slug)}`,
      cases: q.cases,
      estVille: false,
    })),
  ];
  // Une échelle par tableau (ville × contrat), sur ses seules cases — toutes déjà passées par `casesPubliees`.
  const echelle = echelleDeLaJauge(lignes.flatMap((l) => [...l.cases.values()]));
  return (
    <>
      <div className="mt-3 hidden overflow-x-auto rounded-xl border border-border bg-card md:block">
        <table className="w-full text-left">
          <caption className="sr-only">{t('table.caption', { contract: t(`contracts.${contrat}`), city: ville.nom, period: periode })}</caption>
          <thead>
            <tr className="border-b border-border">
              <th scope="col" className="px-5 py-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                {t('table.place')}
              </th>
              {colonnes.map((col) => (
                <th key={col.cle} scope="col" className="px-3 py-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  {libelleDeColonne(col, t)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {lignes.map((l) => (
              <tr key={l.chemin} className={l.estVille ? 'bg-muted/50' : 'hover:bg-muted/30'}>
                <th scope="row" className={cn('min-w-36 px-5 py-3 text-sm', l.estVille ? 'font-semibold' : 'font-medium')}>
                  <LienLocalise href={l.chemin} prefetch={false} className="underline-offset-4 hover:underline">
                    {l.nom}
                  </LienLocalise>
                </th>
                {colonnes.map((col) => (
                  <td key={col.cle} className="px-3 py-3 align-top">
                    <Cellule c={l.cases.get(col.cle)} t={t} locale={locale} ville={l.estVille} echelle={echelle} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 space-y-3 md:hidden">
        {lignes.map((l) => (
          <section key={l.chemin} className="rounded-xl border border-border bg-card p-4">
            <h4 className="font-display text-base font-semibold text-foreground">
              <LienLocalise href={l.chemin} prefetch={false} className="underline-offset-4 hover:underline">
                {l.nom}
              </LienLocalise>
            </h4>
            <dl className="mt-2 divide-y divide-border">
              {colonnes
                .filter((col) => l.cases.has(col.cle))
                .map((col) => {
                  const c = l.cases.get(col.cle)!;
                  return (
                    <div key={col.cle} className="flex items-start justify-between gap-4 py-2">
                      {/* La jauge vit dans le `dt` : un `div` de `dl` ne contient que des `dt` et des `dd`. Le `dd` a une
                          largeur FIXE : sinon la largeur du `dt`, donc l'axe de la jauge, changerait d'une ligne à l'autre. */}
                      <dt className="min-w-0 flex-1 text-sm text-encre-douce">
                        {libelleDeColonne(col, t)}
                        {echelle ? <JaugeDeLaCase c={c} echelle={echelle} className="mt-2" /> : null}
                      </dt>
                      <dd className="w-40 flex-none text-right" data-case={idDeCase(c)}>
                        <span className="block whitespace-nowrap font-display text-base font-semibold tabular-nums text-foreground">{montant(c.median, locale)}</span>
                        <span className="block whitespace-nowrap text-xs tabular-nums text-muted-foreground">
                          {fourchette(c, locale)} · {t('table.listings', { count: c.sample_size })}
                        </span>
                      </dd>
                    </div>
                  );
                })}
            </dl>
          </section>
        ))}
      </div>
    </>
  );
}

/** La ville d'une case : la sienne, ou celle de son quartier. */
const villeDeLaCase = (c: CaseDeLIndice) => (c.place.type === 'city' ? c.place.slug : (c.place.city?.slug ?? ''));

/**
 * Ce que la sélection reçoit du serveur : un tableau rendu par ville × contrat, les citations situées, et la
 * case citée d'emblée de chaque sélection. Tout part des cases PUBLIÉES que l'appelant lui passe.
 */
function panneauxDeLIndice(cases: readonly CaseDeLIndice[], t: TraducteurDeLIndice, locale: Locale, periode: string) {
  const panneaux: PanneauDeLIndice[] = [];
  const initiales: Record<string, string> = {};
  for (const contrat of CONTRATS) {
    const duContrat = cases.filter((c) => c.contract === contrat);
    if (duContrat.length === 0) continue;
    const colonnes = colonnesDe(duContrat);
    for (const ville of parVille(duContrat, locale)) {
      const enAvant = caseEnAvant(duContrat.filter((c) => villeDeLaCase(c) === ville.slug));
      if (enAvant) initiales[`${ville.slug}|${contrat}`] = idDeCase(enAvant);
      panneaux.push({
        ville: ville.slug,
        contrat,
        contenu: (
          <section aria-labelledby={`tableau-${ville.slug}-${contrat}`}>
            <h2 id={`tableau-${ville.slug}-${contrat}`} className="sr-only">
              {t('table.caption', { contract: t(`contracts.${contrat}`), city: ville.nom, period: periode })}
            </h2>
            <TableauDeLaVille
              ville={ville}
              colonnes={colonnes.filter((col) => ville.ville.has(col.cle) || ville.quartiers.some((q) => q.cases.has(col.cle)))}
              contrat={contrat}
              periode={periode}
              t={t}
              locale={locale}
            />
          </section>
        ),
      });
    }
  }
  const villes = parVille(cases, locale).map((v) => ({ slug: v.slug, nom: v.nom }));
  const enAvant = caseEnAvant(cases);
  if (!enAvant || panneaux.length === 0) return null;
  const citations: CitationSituee[] = citationsDe(cases, t, locale).map((c, i) => ({ ...c, ville: villeDeLaCase(cases[i]!), contrat: cases[i]!.contract }));
  // La sélection d'emblée : la ville de la case au plus grand échantillon, en location si elle en a.
  const villeInitiale = villeDeLaCase(enAvant);
  const contratInitial = panneaux.some((p) => p.ville === villeInitiale && p.contrat === 'rent') ? 'rent' : enAvant.contract;
  return { villes, panneaux, citations, initiales, initiale: { ville: villeInitiale, contrat: contratInitial } as const };
}

function IndiceVide({ t, seuil }: { readonly t: TraducteurDeLIndice; readonly seuil: number }) {
  return (
    <div className="mt-8 grid gap-8 lg:grid-cols-12" data-indice-vide>
      <div className="lg:col-span-7">
        <EmptyState
          icon={<TrendingUp className="size-6" aria-hidden="true" />}
          title={t('empty.title', { threshold: seuil })}
          description={t('empty.body')}
        />
      </div>
      <div className="space-y-4 lg:col-span-5">
        <div className="rounded-xl border border-border bg-card p-5">
          <h2 className="font-display text-base font-semibold text-foreground">{t('empty.willPublish')}</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-encre-douce">
            <li>{t('empty.rent')}</li>
            <li>{t('empty.sale')}</li>
            <li>{t('empty.each')}</li>
          </ul>
        </div>
        <LienLocalise href={CHEMIN_DE_LA_METHODE} prefetch={false} className="block rounded-xl border border-border bg-card p-5 hover:border-primary/40">
          <span className="block font-display text-base font-semibold text-foreground">{t('empty.methodLink')}</span>
          <span className="mt-1 block text-sm text-muted-foreground">{t('empty.methodLinkBody', { threshold: seuil })}</span>
        </LienLocalise>
      </div>
    </div>
  );
}

/**
 * TCK-3032 (ADR-0141 § 3) — la page de l'indice, maquette retenue **A, « le tableau »**, avec le bloc
 * « Citer ce chiffre » de D. Un tableau par ville et par contrat (location, vente au m²), colonnes DÉRIVÉES
 * des cases publiées, chaque case avec sa jauge Q1–médiane–Q3 ; au téléphone, une carte par lieu. Les tableaux
 * sont rendus serveur ; l'îlot `SelectionDeLIndice` (ville, Location / Vente) ne fait que masquer ceux qui ne
 * sont pas choisis — tous restent dans le HTML, et aucun état n'entre dans l'URL (une seule canonique).
 *
 * ⚠ Rien n'est rendu qui ne soit passé par `casesPubliees` : ni chiffre, ni taille d'échantillon, ni citation.
 */
export async function PageDeLIndice({ locale }: { readonly locale: Locale }) {
  const t: TraducteurDeLIndice = await getTranslations({ locale, namespace: 'priceIndex' });
  const resultat = await lireIndice(null);
  const reponse = resultat.etat === 'trouve' ? resultat.reponse : null;
  const cases = casesPubliees(reponse);
  const meta = reponse?.meta ?? null;
  const periode = meta?.period ? libelleDePeriode(meta.period, locale) : null;
  const seuil = meta?.threshold ?? 10;
  // TCK-3224 — le dernier mois figé n'a rien publié : la page garde le mois servi, et le dit. `AAAA-MM` se compare tel quel.
  const dernierFige = meta?.latest_snapshot_period ?? null;
  const dernierSansChiffre = meta?.period && dernierFige && dernierFige > meta.period ? libelleDePeriode(dernierFige, locale) : null;

  const maillons: MaillonDuFil[] = [{ libelle: t('breadcrumb.home'), href: '/' }, { libelle: t('breadcrumb.index') }];
  const selection = periode ? panneauxDeLIndice(cases, t, locale, periode) : null;

  return (
    <>
      <DonneesStructurees
        donnees={jsonLdDeLIndice(
          {
            meta,
            cases,
            nom: t('dataset.name'),
            description: t('dataset.description'),
            libelles: {
              pays: t('dataset.country'),
              lieu: (ville) => t('dataset.place', { city: ville }),
              variables: [t('dataset.variableRent'), t('dataset.variableSale')],
            },
          },
          locale,
        )}
      />
      <DonneesStructurees donnees={jsonLdFilDAriane(maillons, locale)} />
      <Navbar />
      <NavbarSpacer />
      <main id={CONTENU_PRINCIPAL_ID} tabIndex={-1} className="pb-16 focus:outline-none">
        <div className="mx-auto w-full max-w-7xl px-4 pt-4 sm:px-6 lg:px-8 lg:pt-6">
          <FilDeLIndice maillons={maillons} aria={t('breadcrumb.aria')} />
          <header className="mt-4 flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-widest text-primary-deep">{t('kicker')}</p>
              <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-foreground sm:text-4xl">{t('title')}</h1>
              <p className="mt-3 text-base leading-relaxed text-encre-douce">
                {t('lead')}
                {periode && cases.length > 0 ? (
                  <>
                    {' '}
                    {t('snapshot', { period: periode, days: meta?.window_days ?? 90 })}
                    {dernierSansChiffre ? <> {t('snapshotEmpty', { latest: dernierSansChiffre, period: periode })}</> : null}
                  </>
                ) : null}
              </p>
            </div>
            {cases.length > 0 ? <BoutonCsv libelle={t('csv')} /> : null}
          </header>

          {resultat.etat === 'indisponible' ? (
            <div className="mt-8 max-w-2xl">
              <ErrorState message={t('unavailable')} />
            </div>
          ) : cases.length === 0 || !periode || !selection ? (
            <IndiceVide t={t} seuil={seuil} />
          ) : (
            <>
              <SelectionDeLIndice
                villes={selection.villes}
                panneaux={selection.panneaux}
                citations={selection.citations}
                initiales={selection.initiales}
                initiale={selection.initiale}
                legende={<Legende t={t} seuil={seuil} />}
                libelles={{
                  ville: t('select.city'),
                  contrat: t('select.contract'),
                  contrats: { rent: t('select.rent'), sale: t('select.sale') },
                  citer: { titre: t('cite.title'), choisir: t('cite.choose'), copier: t('cite.copy'), copie: t('cite.copied') },
                }}
              />
              <p className="mt-6 text-xs leading-relaxed text-muted-foreground">
                {t('mention', { period: periode })}{' '}
                <LienLocalise href={CHEMIN_DE_LA_METHODE} prefetch={false} className="underline underline-offset-2 hover:text-foreground">
                  {t('methodLink')}
                </LienLocalise>
              </p>
              <div className="mt-8 rounded-xl border border-border bg-muted p-4 text-sm leading-relaxed text-encre-douce sm:p-5">
                <p>
                  <span className="font-medium text-foreground">{t('licence.title')}</span> {t('licence.body', { period: periode })}
                </p>
                <p className="mt-2 text-muted-foreground">{t('licence.note', { version: meta?.method_version ?? 1 })}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <BoutonCsv libelle={t('csv')} />
                  <LienLocalise
                    href={CHEMIN_DE_LA_METHODE}
                    prefetch={false}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3.5 text-sm font-medium text-primary-deep hover:bg-muted lg:min-h-10"
                  >
                    {t('methodLink')}
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </LienLocalise>
                </div>
              </div>
            </>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}

