import { ArrowRight, Info } from 'lucide-react';

import { LienLocalise } from '@/components/shared/LienLocalise';
import type { Locale } from '@/i18n/config';
import { CHEMIN_DE_L_INDICE, CHEMIN_DE_LA_METHODE, type ContratDeLIndice, caseEnAvant, casesPubliees, cleDeColonne, colonnesDe, idDeCase } from '@/lib/indice/indice';
import { type TraducteurDeLIndice, citationsDe, fourchette, libelleDeColonne, libelleDePeriode, montant } from '@/lib/indice/presentation';
import type { ResultatDeLIndice } from '@/lib/queries/indice';

import { CiterCeChiffre } from './CiterCeChiffre';

export interface BlocIndiceDuLieuProps {
  /** La lecture de `GET /api/public/market-index?place=…` (`lireIndice`), faite par la page. */
  readonly resultat: ResultatDeLIndice;
  /** Traducteur de l'espace `places`. */
  readonly t: TraducteurDeLIndice;
  /** Traducteur de l'espace `priceIndex`. */
  readonly ti: TraducteurDeLIndice;
  /** Le nom affiché du lieu (« Mermoz »). */
  readonly nom: string;
  readonly locale: Locale;
  /** Sur une déclinaison (`…/rent/apartment`), le bloc ne montre que son contrat et son type. */
  readonly contrat?: string;
  readonly type?: string;
}

/**
 * TCK-3032 — le bloc de l'indice d'une page de lieu (l'emplacement de TCK-3028, `data-emplacement="indice"`).
 * Synchrone : la page lit l'indice et les traducteurs, le bloc ne fait que rendre.
 *
 * - Les cases PUBLIÉES du lieu, dernière période (`casesPubliees`) : médiane en grand, Q1–Q3 et nombre
 *   d'annonces dessous ; puis « Citer ce chiffre ».
 * - Aucune case publiée (ou lieu inconnu de l'indice, ou API en panne) : le message de seuil et AUCUN chiffre
 *   (AC2) — ni période, ni montant, ni nombre d'annonces. La panne le dit, elle ne casse pas la page.
 */
export function BlocIndiceDuLieu({ resultat, t, ti, nom, locale, contrat, type }: BlocIndiceDuLieuProps) {
  const reponse = resultat.etat === 'trouve' ? resultat.reponse : null;
  const cases = casesPubliees(reponse).filter(
    (c) => (contrat === undefined || c.contract === (contrat as ContratDeLIndice)) && (type === undefined || c.type_group === type),
  );
  const periode = reponse?.meta.period ?? null;

  if (cases.length === 0 || !periode) {
    return (
      <section aria-labelledby="bloc-indice" data-emplacement="indice" className="rounded-xl border border-border bg-card p-4 sm:p-5">
        <p className="text-xs font-semibold uppercase tracking-widest text-primary-deep">{t('index.kicker')}</p>
        <h2 id="bloc-indice" className="mt-1 font-display text-lg font-semibold tracking-tight text-foreground">
          {contrat === 'sale' ? t('index.pricesTitle', { place: nom }) : t('index.title', { place: nom })}
        </h2>
        <div className="mt-4 rounded-lg bg-muted p-4">
          <p className="flex items-start gap-2 text-sm font-medium text-foreground">
            <Info className="mt-0.5 size-4 flex-none text-muted-foreground" aria-hidden="true" />
            {resultat.etat === 'indisponible' ? t('index.unavailable') : t('index.pending')}
          </p>
          {resultat.etat === 'indisponible' ? null : (
            <p className="mt-1.5 pl-6 text-sm leading-relaxed text-encre-douce">
              {contrat === 'sale' ? t('index.pendingBodySale') : t('index.pendingBody')}
            </p>
          )}
          <LienLocalise
            href={CHEMIN_DE_L_INDICE}
            prefetch={false}
            className="mt-2 ml-6 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary-deep underline-offset-4 hover:underline lg:min-h-9"
          >
            {t('index.seeIndex')}
            <ArrowRight className="size-4" aria-hidden="true" />
          </LienLocalise>
        </div>
      </section>
    );
  }

  const libellePeriode = libelleDePeriode(periode, locale);
  const contrats = [...new Set(cases.map((c) => c.contract))];
  const seulementLoyer = contrats.length === 1 && contrats[0] === 'rent';
  const seulementVente = contrats.length === 1 && contrats[0] === 'sale';
  const enAvant = caseEnAvant(cases);
  const ordre = new Map(colonnesDe(cases).map((col, i) => [col.cle, i]));
  const rang = (c: (typeof cases)[number]) => (c.contract === 'rent' ? 0 : 1000) + (ordre.get(cleDeColonne(c)) ?? 0);
  const triees = [...cases].sort((a, b) => rang(a) - rang(b));

  return (
    <section aria-labelledby="bloc-indice" data-emplacement="indice" className="rounded-xl border border-border bg-card p-4 sm:p-5">
      <p className="text-xs font-semibold uppercase tracking-widest text-primary-deep">{t('index.periodKicker', { period: libellePeriode })}</p>
      <h2 id="bloc-indice" className="mt-1 font-display text-lg font-semibold tracking-tight text-foreground">
        {seulementLoyer ? t('index.title', { place: nom }) : t('index.pricesTitle', { place: nom })}
      </h2>
      {seulementLoyer || seulementVente ? (
        <p className="text-sm text-muted-foreground">{seulementLoyer ? t('index.rentSubtitle') : t('index.saleSubtitle')}</p>
      ) : null}
      <ul className="mt-3 divide-y divide-border">
        {triees.map((c) => (
          <li key={idDeCase(c)} className="py-3" data-case={idDeCase(c)}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-sm text-encre-douce">
                {libelleDeColonne({ type: c.type_group, chambres: c.bedrooms }, ti)}
                {seulementLoyer || seulementVente ? null : <span className="text-muted-foreground"> · {ti(`contracts.${c.contract}`)}</span>}
              </span>
              <span className="whitespace-nowrap font-display text-lg font-semibold tabular-nums text-foreground">{montant(c.median, locale)}</span>
            </div>
            <p className="mt-0.5 text-right text-xs tabular-nums text-muted-foreground">
              {fourchette(c, locale)} · {ti('table.listings', { count: c.sample_size })}
            </p>
          </li>
        ))}
      </ul>
      {enAvant ? (
        <CiterCeChiffre
          className="mt-3"
          idTitre="citer-indice-du-lieu"
          citations={citationsDe(triees, ti, locale)}
          initiale={idDeCase(enAvant)}
          libelles={{ titre: ti('cite.title'), choisir: ti('cite.choose'), copier: ti('cite.copy'), copie: ti('cite.copied') }}
        />
      ) : null}
      <div className="mt-3 border-t border-border pt-3">
        <p className="text-xs leading-relaxed text-muted-foreground">
          {ti('mention', { period: libellePeriode })}{' '}
          <LienLocalise href={CHEMIN_DE_LA_METHODE} prefetch={false} className="underline underline-offset-2 hover:text-foreground">
            {ti('methodLink')}
          </LienLocalise>
        </p>
        <LienLocalise
          href={CHEMIN_DE_L_INDICE}
          prefetch={false}
          className="mt-1 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary-deep underline-offset-4 hover:underline lg:min-h-9"
        >
          {t('index.allIndex')}
          <ArrowRight className="size-4" aria-hidden="true" />
        </LienLocalise>
      </div>
    </section>
  );
}
