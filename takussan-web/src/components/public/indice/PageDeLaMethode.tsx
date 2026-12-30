import { getTranslations } from 'next-intl/server';

import { Footer } from '@/components/home/Footer';
import { Navbar } from '@/components/home/Navbar';
import { NavbarSpacer } from '@/components/home/NavbarSpacer';
import { CONTENU_PRINCIPAL_ID } from '@/components/shared/contenu-principal';
import type { Locale } from '@/i18n/config';
import { type MaillonDuFil, jsonLdFilDAriane } from '@/lib/fil-d-ariane';
import { CHEMIN_DE_L_INDICE } from '@/lib/indice/indice';
import type { TraducteurDeLIndice } from '@/lib/indice/presentation';
import { DonneesStructurees } from '@/lib/jsonld';

import { FilDeLIndice } from './FilDeLIndice';
import { BoutonCsv } from './PageDeLIndice';

/** Les sept points de la méthode, dans l'ordre de la maquette (« Méthode », proposition unique). */
const POINTS = ['measure', 'listings', 'cells', 'computation', 'threshold', 'publication', 'licence'] as const;

/**
 * Les colonnes du CSV, dans l'ordre exact de l'en-tête que rend `PublicMarketIndexController::csv()` (après
 * ses trois lignes `#`). Un test confronte cette liste au contrôleur.
 */
export const COLONNES_DU_CSV = [
  'period',
  'method_version',
  'place_type',
  'city_slug',
  'neighborhood_slug',
  'place_name',
  'contract',
  'type_group',
  'bedrooms',
  'metric',
  'currency',
  'median',
  'q1',
  'q3',
  'sample_size',
] as const;

/** Les versions de la méthode, la plus récente d'abord : la première est celle du calcul (`IndiceDesPrix::METHOD_VERSION`, gardé par un test). */
const VERSIONS_DE_LA_METHODE = [2, 1] as const;

/**
 * TCK-3032 — la page de méthode de l'indice : un texte court et précis, en sept points, la forme du CSV
 * (colonnes réelles, aucune valeur inventée) et les versions de la méthode. Rendue serveur, sans donnée de
 * l'API : elle se lit même quand l'indice ne publie rien.
 */
export async function PageDeLaMethode({ locale }: { readonly locale: Locale }) {
  const t: TraducteurDeLIndice = await getTranslations({ locale, namespace: 'priceIndex' });
  const maillons: MaillonDuFil[] = [
    { libelle: t('breadcrumb.home'), href: '/' },
    { libelle: t('breadcrumb.index'), href: CHEMIN_DE_L_INDICE },
    { libelle: t('breadcrumb.method') },
  ];

  return (
    <>
      <DonneesStructurees donnees={jsonLdFilDAriane(maillons, locale)} />
      <Navbar />
      <NavbarSpacer />
      <main id={CONTENU_PRINCIPAL_ID} tabIndex={-1} className="pb-16 focus:outline-none">
        <div className="mx-auto w-full max-w-3xl px-4 pt-4 sm:px-6 lg:px-8 lg:pt-8">
          <FilDeLIndice maillons={maillons} aria={t('breadcrumb.aria')} />
          <h1 className="mt-5 font-display text-3xl font-bold tracking-tight text-foreground sm:text-4xl">{t('method.title')}</h1>
          <p className="mt-3 text-lg leading-relaxed text-encre-douce">
            {t('method.lead')} {t('method.version', { version: VERSIONS_DE_LA_METHODE[0] })}
          </p>

          <ol data-points className="mt-8 space-y-8 border-t border-border pt-8">
            {POINTS.map((p, i) => (
              <li key={p} className="grid grid-cols-[calc(var(--spacing)*8)_1fr] gap-3">
                <span className="font-display text-lg font-semibold tabular-nums text-muted-foreground">{i + 1}</span>
                <div>
                  <h2 className="font-display text-lg font-semibold tracking-tight text-foreground">{t(`method.points.${p}.title`)}</h2>
                  <p className="mt-1.5 text-base leading-relaxed text-encre-douce">{t(`method.points.${p}.body`)}</p>
                </div>
              </li>
            ))}
          </ol>

          <section aria-labelledby="csv" className="mt-12">
            <h2 id="csv" className="font-display text-xl font-semibold tracking-tight text-foreground">
              {t('method.csv.title')}
            </h2>
            <p className="mt-2 text-base leading-relaxed text-encre-douce">{t('method.csv.body')}</p>
            <div className="mt-3 overflow-x-auto rounded-xl border border-border bg-card">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border">
                    <th scope="col" className="px-4 py-2 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      {t('method.csv.column')}
                    </th>
                    <th scope="col" className="px-4 py-2 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      {t('method.csv.meaning')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {COLONNES_DU_CSV.map((k) => (
                    <tr key={k}>
                      <th scope="row" className="w-44 px-4 py-2 text-left font-mono text-xs font-medium text-encre-douce">
                        {k}
                      </th>
                      <td className="px-4 py-2 text-sm text-foreground">{t(`method.csv.columns.${k}`)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <BoutonCsv libelle={t('csv')} className="mt-4" />
          </section>

          <section aria-labelledby="versions" className="mt-12">
            <h2 id="versions" className="font-display text-xl font-semibold tracking-tight text-foreground">
              {t('method.versions.title')}
            </h2>
            <ul className="mt-3 divide-y divide-border border-y border-border">
              {VERSIONS_DE_LA_METHODE.map((v) => (
                <li key={v} className="flex gap-4 py-3 text-sm">
                  <span className="w-12 flex-none font-semibold text-foreground">{`v${v}`}</span>
                  <span className="text-encre-douce">{t(`method.versions.v${v}`)}</span>
                </li>
              ))}
            </ul>
          </section>
          <p className="mt-10 text-sm text-muted-foreground">{t('method.privacy')}</p>
        </div>
      </main>
      <Footer />
    </>
  );
}
