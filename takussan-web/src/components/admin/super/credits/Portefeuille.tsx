'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { ChevronDown, ChevronRight } from 'lucide-react';

import { Geste, PageDeConsole } from '@/components/admin/super/briques';
import { DataTable, type DataTableColumn } from '@/components/console/DataTable';
import { Pagination } from '@/components/console/Pagination';
import { StatusBadge } from '@/components/console/StatusBadge';
import { EmptyState } from '@/components/feedback';
import { DeclarerEnTete } from '@/components/layout/en-tete-de-la-coque';
import { LigneDeListe, MontantDeLigne } from '@/components/ui/ligne-de-liste';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import { clesDesCredits, fetchPortefeuilleDeCredits, type LotDeLaConsole, type MouvementDeLaConsole } from '@/lib/queries/super-admin-credits';
import { REQUETE_SOUS_MD } from '@/lib/seuils-d-ecran';
import { cn } from '@/lib/utils';

import { AjusterLeSolde } from './AjusterLeSolde';
import { classeDesCredits, CLASSES_DE_TABLE, creditsSignes, useDetailDuMouvement } from './pieces';

/** 36 rem au moins : en dessous, la table défile dans son conteneur plutôt que d'écraser « Motif » et « Détail » (P338.03). */
const CLASSES_DU_PORTEFEUILLE = `${CLASSES_DE_TABLE} [&_table]:min-w-[36rem]`;

/**
 * TCK-3049 (audit 10, chantier G) — **le portefeuille d'une agence**, à deux colonnes : à gauche les lots ACTIFS, puis
 * l'« Historique des lots » replié (consommés ou expirés, crédits perdus dits), puis le journal paginé avec le solde
 * après chaque ligne ; à droite le panneau « Ajuster le solde » (`AjusterLeSolde`, qui juge son geste).
 *
 * Fil « Crédits › <agence> », lien vers la fiche de l'agence et vers sa mise en avant. Le `<title>` nomme l'agence
 * (les métadonnées serveur restent statiques : la page serveur ne lit rien d'autre que la garde). Au téléphone : le
 * solde, les lots actifs en lignes, le journal ; ni historique ni ajustement (aucun geste d'argent au téléphone).
 */
/** Une ligne de la feuille de « ⋯ » (barre du téléphone) : celle de « Menu de la console » (`TelephoneDeConsole`). */
const LIGNE_DE_LA_FEUILLE = 'flex h-11 items-center rounded-lg px-2 text-corps text-foreground hover:bg-muted';

export function Portefeuille({ agencyId }: { readonly agencyId: number }) {
  const t = useTranslations('superAdmin.credits.portefeuille');
  const tListe = useTranslations('superAdmin.credits');
  const tPage = useTranslations('superAdmin.pages.credits');
  const tConsole = useTranslations('console.pageHeader');
  const fmt = useFormatteurs();
  const telephone = useMatchesMedia(REQUETE_SOUS_MD);
  const [page, setPage] = useState(1);

  const lecture = useQuery({
    queryKey: clesDesCredits.portefeuille(agencyId, page),
    queryFn: () => fetchPortefeuilleDeCredits(agencyId, page),
    placeholderData: (precedent) => precedent,
  });
  const donnees = lecture.data;
  const agence = donnees?.data.agency;
  const titreDuDocument = agence ? tPage('metaTitlePortefeuille', { agence: agence.name }) : tPage('metaTitlePortefeuilleSansNom');
  useEffect(() => {
    document.title = titreDuDocument;
  }, [titreDuDocument]);

  const lots = donnees?.data.lots ?? [];
  const actifs = lots.filter((l) => l.state === 'active');
  const passes = lots.filter((l) => l.state !== 'active');
  // La prochaine échéance du solde : le lot actif qui expire le premier.
  const prochaine = actifs
    .map((l) => l.expires_at)
    .filter((d): d is string => d !== null)
    .sort()[0];

  const description = donnees ? (
    <span className="tabular-nums" data-testid="portefeuille-solde">
      {t.rich('solde', { count: donnees.data.balance, fort: (c) => <strong className="font-semibold text-foreground">{c}</strong> })}
      {prochaine ? ` · ${t('expirentLe', { date: fmt.jourMois(prochaine) })}` : null}
      {' · '}
      <Link href={`/super-admin/agencies/${agencyId}`} className="font-medium text-primary hover:underline">
        {t('fiche')} ›
      </Link>
    </span>
  ) : undefined;
  const actions =
    agence && !telephone ? (
      <Geste geste={GESTE_SUPER_ADMIN}>
        <Link
          href={`/super-admin/boosts?recherche=${encodeURIComponent(agence.name)}`}
          className="inline-flex items-center gap-1 rounded-sm pr-2 text-[0.8125rem] font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring"
          data-testid="portefeuille-mise-en-avant"
        >
          {t('miseEnAvant')}
          <ChevronRight className="size-3.5" aria-hidden="true" />
        </Link>
      </Geste>
    ) : undefined;
  // L'en-tête en objet : la garde `aucun-title-porteur-de-donnee` (TCK-361) lit tout attribut `title` du dossier.
  const entete = {
    title: agence?.name ?? tListe('title'),
    description: telephone ? undefined : description,
    actions,
    fil: { label: tConsole('breadcrumb'), etapes: [{ label: t('fil'), href: '/super-admin/credits' }, { label: agence?.name ?? '…' }] },
  };

  return (
    <PageDeConsole
      {...entete}
      lecture={{ chargement: lecture.isPending, erreur: lecture.error, donnee: lecture.data, onRetry: () => void lecture.refetch(), lignesDeSquelette: 6 }}
    >
      <title>{titreDuDocument}</title>
      {/* Clôture du 2026-12-04 — au téléphone, « ← Dakar Immo » dans la barre de la coque, onglets GARDÉS (maquette
          `f10-credits` : `EnTeteConsole retour` sans `sansOnglets`). */}
      {/* Coque gelée (2026-12-04) — et les deux sorties que le bureau porte dans sa tête (« Mise en avant », la fiche de
          l'agence) passent derrière « ⋯ » de la barre : aucune ne se perd au téléphone. */}
      {agence ? (
        <DeclarerEnTete
          forme="detail"
          titre={agence.name}
          repli="/super-admin/credits"
          gardeLesOnglets
          actions={
            telephone ? (
              <>
                <Geste geste={GESTE_SUPER_ADMIN}>
                  <Link href={`/super-admin/boosts?recherche=${encodeURIComponent(agence.name)}`} className={LIGNE_DE_LA_FEUILLE} data-testid="portefeuille-mise-en-avant">
                    {t('miseEnAvant')}
                  </Link>
                </Geste>
                <Link href={`/super-admin/agencies/${agencyId}`} className={LIGNE_DE_LA_FEUILLE}>
                  {t('fiche')}
                </Link>
              </>
            ) : undefined
          }
        />
      ) : null}
      {donnees && agence ? (
        // P338.03 — le panneau se pose à côté des tables dès `xl` seulement, comme aux reversements (ADR-0106 § 4) : à côté,
        // de 768 à 1024 px, « Motif » et « Détail » tombaient à 0 px.
        <div className={cn(!telephone && 'xl:flex xl:items-start xl:gap-6')} data-testid="portefeuille">
          <div className="min-w-0 flex-1 space-y-6 max-md:space-y-4">
            {/* Clôture 2026-12-04 — au téléphone, la maquette ouvre sur une carte « Solde » (le lot qui expire le premier
                dessous) à la place de l'en-tête et de la liste des lots. */}
            {telephone ? (
              <section className="rounded-xl border border-border bg-card p-4" data-testid="portefeuille-solde-telephone">
                <p className="text-ui text-muted-foreground">{t('soldeTel')}</p>
                <p className="font-display text-[1.625rem] font-semibold leading-normal tabular-nums">
                  {tListe('credits', { count: donnees.data.balance })}
                </p>
                {actifs[0] ? (
                  <p className="text-ui text-muted-foreground tabular-nums">
                    {t('lotActifTel', {
                      restant: actifs[0].remaining_amount,
                      initial: actifs[0].initial_amount,
                      date: actifs[0].expires_at ? fmt.jourMois(actifs[0].expires_at) : t('sansExpiration'),
                    })}
                  </p>
                ) : null}
              </section>
            ) : null}
            <section aria-labelledby="lots-actifs" className={cn('space-y-2', telephone && 'hidden')}>
              <h2 id="lots-actifs" className="text-[0.9375rem] font-semibold">{t('lotsActifs')}</h2>
              {actifs.length === 0 ? (
                <div className="rounded-xl bg-card ring-1 ring-border">
                  <EmptyState variant="nue" title={t('aucunLotActif')} />
                </div>
              ) : telephone ? (
                <LotsEnLignes lots={actifs} />
              ) : (
                <TableDesLots lots={actifs} caption={t('lotsActifsCaption')} testid="lots-actifs" />
              )}
              {telephone || passes.length === 0 ? null : <HistoriqueDesLots lots={passes} />}
            </section>

            <section aria-labelledby="journal" className="space-y-2">
              <h2 id="journal" className="flex items-baseline text-[0.9375rem] font-semibold max-md:text-ui max-md:font-medium max-md:text-muted-foreground">
                <span className="flex-1">{t('journal')}</span>
                {donnees.meta.last_page > 1 ? (
                  <span className="text-detail font-normal text-muted-foreground">{t('pageSur', { page: donnees.meta.current_page, total: donnees.meta.last_page })}</span>
                ) : null}
              </h2>
              {donnees.movements.length === 0 ? (
                <div className="rounded-xl bg-card ring-1 ring-border">
                  <EmptyState variant="nue" title={t('journalVide')} />
                </div>
              ) : telephone ? (
                <JournalEnLignes mouvements={donnees.movements} />
              ) : (
                <Journal mouvements={donnees.movements} />
              )}
              <Pagination page={donnees.meta.current_page} lastPage={donnees.meta.last_page} onChange={setPage} />
            </section>
            {telephone ? <p className="text-[0.8125rem] text-muted-foreground" data-testid="portefeuille-note-telephone">{t('noteTelephone')}</p> : null}
          </div>
          {/* Au téléphone, l'ajustement n'est pas RENDU : aucun geste d'argent au téléphone (AC6). */}
          {/* Le panneau juge lui-même le geste du `super_admin` (`usePeutAgir`) : sans lui, rien n'est rendu. */}
          {telephone ? null : <AjusterLeSolde key={agence.id} agence={agence} solde={donnees.data.balance} />}
        </div>
      ) : null}
    </PageDeConsole>
  );
}

function EtatDuLot({ lot }: { readonly lot: LotDeLaConsole }) {
  const t = useTranslations('superAdmin.credits.portefeuille');
  const ton = lot.state === 'active' ? 'success' : lot.state === 'expired' ? 'attention' : 'neutral';
  return (
    <span className="inline-flex min-w-0 flex-wrap items-center gap-x-1">
      <StatusBadge label={t(`etat.${lot.state}`)} tone={ton} />
      {lot.state === 'expired' && lot.expired_credits > 0 ? (
        <span className="text-detail text-muted-foreground">{` · ${t('perdus', { count: lot.expired_credits })}`}</span>
      ) : null}
    </span>
  );
}

function useColonnesDesLots(): DataTableColumn<LotDeLaConsole>[] {
  const t = useTranslations('superAdmin.credits.portefeuille');
  const tCredits = useTranslations('credits');
  const fmt = useFormatteurs();
  return [
    { id: 'origine', header: t('colOrigine'), className: 'w-[9rem] font-semibold', cell: (l) => <span className="block truncate" title={tCredits(`origins.${l.origin}`)}>{tCredits(`origins.${l.origin}`)}</span> },
    { id: 'motif', header: t('colMotif'), className: 'text-muted-foreground', cell: (l) => <span className="block truncate" title={l.reason ?? undefined}>{l.reason ?? '—'}</span> },
    {
      id: 'restant',
      header: t('colRestant'),
      align: 'end',
      className: 'w-[6rem] whitespace-nowrap tabular-nums',
      cell: (l) => (
        <>
          {l.remaining_amount} <span className="text-muted-foreground">/ {l.initial_amount}</span>
        </>
      ),
    },
    { id: 'etat', header: t('colEtat'), className: 'w-[10rem]', cell: (l) => <EtatDuLot lot={l} /> },
    {
      id: 'fin',
      header: t('colFin'),
      className: 'w-[6.5rem] whitespace-nowrap tabular-nums text-muted-foreground',
      cell: (l) => (l.expires_at ? fmt.jourMois(l.expires_at) : t('sansExpiration')),
    },
  ];
}

function TableDesLots({ lots, caption, testid }: { readonly lots: readonly LotDeLaConsole[]; readonly caption: string; readonly testid: string }) {
  const colonnes = useColonnesDesLots();
  return (
    <DataTable
      caption={caption}
      columns={colonnes}
      rows={lots}
      rowKey={(l) => l.id}
      rowProps={(l) => ({ 'data-testid': `lot-${l.id}`, className: 'h-[2.5rem] [&>td]:align-middle' })}
      density="compact"
      className={CLASSES_DU_PORTEFEUILLE}
      data-testid={testid}
    />
  );
}

/** Replié à l'ouverture : les lots vivants seuls sont visibles (AC3). Le résumé dit ce qu'il cache. */
function HistoriqueDesLots({ lots }: { readonly lots: readonly LotDeLaConsole[] }) {
  const t = useTranslations('superAdmin.credits.portefeuille');
  const fmt = useFormatteurs();
  const [ouvert, setOuvert] = useState(false);
  const consommes = lots.filter((l) => l.state === 'consumed').length;
  const expires = lots.filter((l) => l.state === 'expired');
  const perdus = expires.reduce((s, l) => s + l.expired_credits, 0);
  const dernierePerte = expires
    .filter((l) => l.expired_credits > 0)
    .map((l) => l.expires_at)
    .filter((d): d is string => d !== null)
    .sort()
    .at(-1);
  return (
    <div className="mt-3 overflow-hidden rounded-xl border border-border bg-card" data-testid="historique-des-lots">
      <button
        type="button"
        aria-expanded={ouvert}
        aria-controls="historique-des-lots-contenu"
        onClick={() => setOuvert((o) => !o)}
        className="flex min-h-11 w-full flex-wrap items-center gap-x-2 gap-y-0.5 px-4 py-2 text-left text-[0.8125rem] outline-none hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <ChevronDown className={cn('size-4 shrink-0 text-muted-foreground transition-transform', !ouvert && '-rotate-90')} aria-hidden="true" />
        <span className="font-semibold">{t('historique')}</span>
        <span className="text-muted-foreground">· {t('historiqueResume', { consommes, expires: expires.length })}</span>
        {perdus > 0 ? (
          <span className="ml-auto text-detail text-muted-foreground">
            {dernierePerte ? t('perdusLe', { count: perdus, date: fmt.jourMois(dernierePerte) }) : t('perdus', { count: perdus })}
          </span>
        ) : null}
      </button>
      {ouvert ? (
        <div id="historique-des-lots-contenu" className="border-t border-border">
          <TableDesLots lots={lots} caption={t('historiqueCaption')} testid="historique-des-lots-table" />
        </div>
      ) : null}
    </div>
  );
}

/** Au téléphone : un lot par ligne, rien de coupé (AC6). */
function LotsEnLignes({ lots }: { readonly lots: readonly LotDeLaConsole[] }) {
  const t = useTranslations('superAdmin.credits.portefeuille');
  const tCredits = useTranslations('credits');
  const fmt = useFormatteurs();
  return (
    <ul className="-mx-4 border-y border-border bg-card" aria-label={t('lotsActifsCaption')} data-testid="lots-actifs-telephone">
      {lots.map((l) => (
        <li key={l.id}>
          <LigneDeListe
            titre={tCredits(`origins.${l.origin}`)}
            detail={[l.reason, l.expires_at ? fmt.jourMois(l.expires_at) : t('sansExpiration')].filter(Boolean).join(' · ')}
            fin={<MontantDeLigne>{`${l.remaining_amount} / ${l.initial_amount}`}</MontantDeLigne>}
          />
        </li>
      ))}
    </ul>
  );
}

function Journal({ mouvements }: { readonly mouvements: readonly MouvementDeLaConsole[] }) {
  const t = useTranslations('superAdmin.credits.portefeuille');
  const tCredits = useTranslations('credits');
  const fmt = useFormatteurs();
  const detail = useDetailDuMouvement();
  const colonnes: DataTableColumn<MouvementDeLaConsole>[] = [
    {
      id: 'date',
      header: t('colDate'),
      className: 'w-[7.5rem] whitespace-nowrap tabular-nums text-muted-foreground',
      cell: (m) => `${fmt.jourMois(m.created_at)} ${fmt.heure(m.created_at)}`,
    },
    { id: 'operation', header: t('colOperation'), className: 'w-[9.5rem] truncate', cell: (m) => tCredits(`types.${m.type}`) },
    {
      id: 'detail',
      header: t('colDetail'),
      className: 'text-muted-foreground',
      // Une ligne par mouvement, comme la maquette : le détail entier reste dans `title`.
      cell: (m) => (
        <span className="block truncate" title={detail(m)}>
          {detail(m)}
        </span>
      ),
    },
    { id: 'credits', header: t('colCredits'), align: 'end', className: 'w-[5.5rem] whitespace-nowrap', cell: (m) => <span className={classeDesCredits(m.amount)}>{creditsSignes(m.amount)}</span> },
    { id: 'solde', header: t('colSolde'), align: 'end', className: 'w-[5rem] whitespace-nowrap tabular-nums text-muted-foreground', cell: (m) => m.balance_after },
  ];
  return (
    <DataTable
      caption={t('journalCaption')}
      columns={colonnes}
      rows={mouvements}
      rowKey={(m) => m.id}
      rowProps={(m) => ({ 'data-testid': `mouvement-${m.id}`, className: 'h-[2.5rem] [&>td]:align-middle' })}
      density="compact"
      className={CLASSES_DU_PORTEFEUILLE}
      data-testid="journal"
    />
  );
}

function JournalEnLignes({ mouvements }: { readonly mouvements: readonly MouvementDeLaConsole[] }) {
  const t = useTranslations('superAdmin.credits.portefeuille');
  const tCredits = useTranslations('credits');
  const fmt = useFormatteurs();
  const detail = useDetailDuMouvement();
  return (
    <ul className="-mx-4 border-y border-border bg-card" aria-label={t('journalCaption')} data-testid="journal-telephone">
      {mouvements.map((m) => (
        <li key={m.id}>
          <LigneDeListe
            titre={tCredits(`types.${m.type}`)}
            detail={`${fmt.jourMois(m.created_at)} ${fmt.heure(m.created_at)} · ${detail(m)}`}
            fin={<MontantDeLigne>{creditsSignes(m.amount)}</MontantDeLigne>}
          />
        </li>
      ))}
    </ul>
  );
}
