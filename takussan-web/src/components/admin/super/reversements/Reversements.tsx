'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { ChevronRight, Landmark } from 'lucide-react';

import { AgencyCombobox } from '@/components/admin/super/AgencyCombobox';
import { EtatDeLecture, Geste, PageDeConsole } from '@/components/admin/super/briques';
import { DataTable, type DataTableColumn } from '@/components/console/DataTable';
import { ONGLETS_DE_PAGE } from '@/components/console/PageHeader';
import { Pagination } from '@/components/console/Pagination';
import { StatusBadge } from '@/components/console/StatusBadge';
import { EmptyState } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { LigneDeListe, MontantDeLigne } from '@/components/ui/ligne-de-liste';
import { TableCell, TableRow } from '@/components/ui/table';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { pageDeLUrl, requeteAvec, useVueDansLUrl, valeurBornee } from '@/hooks/useVueDansLUrl';
import { useFormatteurs, VALEUR_ABSENTE } from '@/lib/format/useFormatteurs';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import { fetchAdminPlatformPayouts, fetchAdminPlatformPayoutsSummary } from '@/lib/queries/super-admin';
import { REQUETE_SOUS_MD } from '@/lib/seuils-d-ecran';
import { cn } from '@/lib/utils';
import type { PlatformPayout } from '@/types/super-admin';

import { ClotureDePeriode } from './ClotureDePeriode';
import { COMPTE_DE_L_ETAPE, ETAPES, etapeParDefaut, periodeCourte, STATUT_DE_L_ETAPE, totalNet, type Etape } from './etapes';
import { nomDeLAgence, PanneauDuReversement, PastilleDEtape } from './PanneauDuReversement';

/**
 * TCK-3044 (audit 10, chantier B, décision 4a ; ADR-0039 § 4) — **« Reversements » par étapes** : l'argent qui part
 * vers les agences, lu dans l'ordre de la chaîne — clôturer, faire approuver par une autre personne, payer.
 *
 *  · onglets À approuver · À payer · Payés · Annulés · Tous, chacun avec son compte et son total net (lus sur
 *    `payouts/summary`, jamais additionnés ici) ; sans `?etape=`, le premier qui attend MON geste (`actionable_by_me`) ;
 *  · une ligne ouvre le panneau latéral (`?reversement=<id>`) : la table ne garde alors qu'Agence, Période, Net et
 *    l'auteur de l'étape ; le panneau porte la chaîne nommée et le seul geste de l'étape ;
 *  · « Clôturer une période… » : deux temps, aperçu avant d'écrire (`ClotureDePeriode`) ;
 *  · l'agence est toujours nommée ; le filtre par agence (`?agence=`) reste, 30 par page (TCK-1751).
 *
 * Page réservée au `super_admin` (`admin/payouts*` ne déclare aucun geste) : la garde serveur rend « Réservé » avant
 * toute lecture. Au téléphone : onglets, liste et détail en lecture, aucun geste RENDU.
 */

const PAR_PAGE = 30;

export function Reversements() {
  const t = useTranslations('superAdmin.reversements');
  const tPage = useTranslations('superAdmin.pages.payouts');
  const fmt = useFormatteurs();
  const { params, remplacer } = useVueDansLUrl();
  const telephone = useMatchesMedia(REQUETE_SOUS_MD);
  const [clotureOuverte, setClotureOuverte] = useState(false);
  // Le mois que la prochaine clôture concernera : le mois en cours (maquette `console-f10-reversements`, « Rien à approuver »).
  const [moisEnCours] = useState(() => new Date());

  const agence = /^[1-9]\d*$/.test(params.get('agence') ?? '') ? (params.get('agence') as string) : '';
  const page = pageDeLUrl(params);
  const choisie = valeurBornee(params, 'etape', ETAPES);
  const selection = /^[1-9]\d*$/.test(params.get('reversement') ?? '') ? Number(params.get('reversement')) : null;

  const resume = useQuery({
    queryKey: ['super-admin', 'payouts', 'summary'],
    queryFn: fetchAdminPlatformPayoutsSummary,
  });
  // Sans `?etape=`, l'onglet attend le résumé : sinon « À approuver » partirait d'abord, pour rien (AC7).
  const etapeConnue = choisie !== null || !resume.isPending;
  const etape: Etape = choisie ?? etapeParDefaut(resume.data?.data.actionable_by_me);
  const statut = STATUT_DE_L_ETAPE[etape];

  const liste = useQuery({
    queryKey: ['super-admin', 'payouts', 'liste', { etape, agence, page }],
    queryFn: () =>
      fetchAdminPlatformPayouts({
        agencyId: agence ? Number(agence) : null,
        status: statut ?? undefined,
        page,
        perPage: PAR_PAGE,
      }),
    enabled: etapeConnue,
  });

  const stages = resume.data?.data.stages;
  const panneauOuvert = selection !== null && !telephone;

  const ouvrir = (id: number) => remplacer({ reversement: id });
  const fermer = () => {
    const id = selection;
    remplacer({ reversement: null });
    // Le focus revient à la ligne qui avait ouvert le panneau (AC6).
    if (id !== null) {
      requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-reversement-ligne="${id}"]`)?.focus());
    }
  };

  const onglets = (
    <nav aria-label={t('onglets.aria')} data-testid="reversements-onglets" {...ONGLETS_DE_PAGE} className="flex gap-6 overflow-x-auto border-b border-border [scrollbar-width:none]">
      {ETAPES.map((id) => {
        const actif = id === etape && etapeConnue;
        const cle = COMPTE_DE_L_ETAPE[id];
        const stage = cle && stages ? stages[cle] : undefined;
        // Filtré par agence, les comptes de l'étape (toutes agences) ne disent plus la liste : ils se taisent.
        const avecCompte = !agence && (id === 'a-approuver' || id === 'a-payer');
        const net = !agence && id !== 'annules' ? totalNet(stage?.net_total, fmt) : null;
        return (
          <Link
            key={id}
            href={requeteAvec(params, { etape: id, page: null, reversement: null })}
            aria-current={actif ? 'page' : undefined}
            data-onglet={id}
            className={cn(
              'relative inline-flex flex-none items-center gap-1.5 rounded-sm pb-3 text-onglet font-medium whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring',
              actif
                ? 'text-foreground after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:bg-primary'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {t(`onglets.${id}`)}
            {avecCompte && stage ? (
              <span
                data-testid={`reversements-compte-${id}`}
                className={cn(
                  'inline-flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full px-1.5 text-[0.6875rem] font-semibold tabular-nums leading-none',
                  actif ? 'bg-primary text-primary-foreground' : 'bg-foreground/[0.07] text-encre-douce',
                )}
              >
                {fmt.nombre(stage.count)}
              </span>
            ) : null}
            {!telephone && net && stage && stage.count > 0 ? (
              <span className="text-detail font-normal tabular-nums text-muted-foreground" data-testid={`reversements-net-${id}`}>{net}</span>
            ) : null}
            {!telephone && id === 'annules' && !agence && stage && stage.count > 0 ? (
              <span className="text-detail font-normal tabular-nums text-muted-foreground">{fmt.nombre(stage.count)}</span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );

  // Au téléphone, « Clôturer une période… » n'est pas rendu : aucun geste de reversement (AC8).
  const actions = telephone ? undefined : (
    <Geste geste={GESTE_SUPER_ADMIN}>
      <Button type="button" onClick={() => setClotureOuverte(true)} data-testid="reversements-cloturer">
        {t('cloturer')}
      </Button>
    </Geste>
  );

  // L'en-tête en objet : la garde `aucun-title-porteur-de-donnee` (TCK-361) lit tout attribut `title` de ce dossier.
  // Fidélité TCK-3044 — au téléphone, le détail ouvert est un écran à part : ni le sous-titre de la page, ni les onglets
  // d'étape au-dessus (maquette `DetailTelephone`) ; la barre de la coque porte son titre et son retour.
  const detailAuTelephone = selection !== null && telephone;
  // Clôture 2026-12-04 — au téléphone, jamais de sous-titre (aucune maquette n'en dessine) : l'en-tête sort du flux et les
  // onglets d'étape se collent sous la barre (y 68 de la maquette).
  const entete = { title: tPage('title'), description: telephone ? undefined : tPage('subtitle'), actions };
  const lignes = liste.data?.data ?? [];

  return (
    <PageDeConsole {...entete} sousNavigation={detailAuTelephone ? undefined : onglets}>
      <div className="space-y-4" data-testid="reversements">
        {/* Fidélité TCK-3044 — au téléphone, le détail est un écran à part : la liste n'est pas rendue, et la flèche de
            retour est celle de la barre de la coque, que le détail déclare (repli : la liste quittée). */}
        {detailAuTelephone ? (
          <PanneauDuReversement
            key={selection}
            payoutId={selection}
            lecture
            retour={`/super-admin/payouts${requeteAvec(params, { reversement: null })}`}
            surFermer={fermer}
          />
        ) : (
          // AC-F6 — dès `xl`, le panneau se pose à côté de la table ; en dessous, il prend la ligne (comme les plans,
          // ADR-0106 § 4) : à côté, à 1024 et 768, la table tombait à 306 et 282 px et la colonne « Agence » à 0 px.
          <div className={cn(panneauOuvert && 'xl:flex xl:items-start xl:gap-5')} data-testid="reversements-disposition">
            <div className="min-w-0 flex-1 space-y-3">
              {/* Clôture 2026-12-04 — dans la colonne de la table, pour que le panneau commence en haut, à la hauteur de la table
                  de la maquette (il était 53,5 px plus bas, sous la rangée du filtre). Maquette « Rien à approuver » : pas de filtre
                  d'agence sur une étape vide (rien à filtrer) ;
                  il reste dès qu'une agence est choisie, pour pouvoir la retirer. */}
              {telephone || (!agence && liste.data !== undefined && lignes.length === 0) ? null : (
                <div className="flex flex-wrap items-center justify-end gap-3">
                  <AgencyCombobox
                    value={agence}
                    onChange={(v) => remplacer({ agence: v || null, page: null, reversement: null })}
                    label={t('filtreAgence')}
                    className="w-[16.25rem]"
                  />
                </div>
              )}
              <EtatDeLecture
                chargement={!etapeConnue || liste.isPending}
                erreur={liste.error}
                donnee={liste.data}
                onRetry={() => void liste.refetch()}
                quoi="liste"
                lignesDeSquelette={5}
                classeDeLigne="h-10"
                vide={liste.data !== undefined && lignes.length === 0}
                etatVide={
                  <div className="rounded-xl bg-card ring-1 ring-border" data-testid="reversements-vide">
                    <EmptyState
                      variant="nue"
                      icon={<Landmark className="size-6" aria-hidden="true" />}
                      title={agence ? t('vide.agence') : t(`vide.${etape}`)}
                      description={etape === 'a-approuver' && !agence ? t('vide.prochaineCloture', { mois: fmt.date(moisEnCours, { month: 'long' }) }) : undefined}
                    />
                  </div>
                }
              >
                {liste.data ? (
                  <>
                    {telephone ? (
                      <ListeTelephone lignes={lignes} etape={etape} total={agence ? null : totalNet(stages?.[COMPTE_DE_L_ETAPE[etape] ?? 'to_approve']?.net_total, fmt)} ouvrir={ouvrir} />
                    ) : (
                      <TableDesReversements
                        lignes={lignes}
                        etape={etape}
                        etroite={panneauOuvert}
                        selection={selection}
                        ouvrir={ouvrir}
                        total={agence || etape === 'tous' || etape === 'annules' ? null : totalNet(stages?.[COMPTE_DE_L_ETAPE[etape] ?? 'to_approve']?.net_total, fmt)}
                      />
                    )}
                    {telephone || panneauOuvert ? null : <p className="text-detail text-muted-foreground">{t('note')}</p>}
                    <Pagination page={liste.data.meta.current_page} lastPage={liste.data.meta.last_page} onChange={(p) => remplacer({ page: p })} />
                  </>
                ) : null}
              </EtatDeLecture>
              {/* Au téléphone, la phrase qui dit où sont les gestes, quel que soit l'état de la liste. */}
              {telephone ? (
                <p className="text-[0.8125rem] text-muted-foreground" data-testid="reversements-note-telephone">{t('noteTelephone')}</p>
              ) : null}
            </div>
            {panneauOuvert ? <PanneauDuReversement key={selection} payoutId={selection} surFermer={fermer} /> : null}
          </div>
        )}
      </div>

      {telephone ? null : (
        <ClotureDePeriode
          ouvert={clotureOuverte}
          surFermer={() => setClotureOuverte(false)}
          agenceParDefaut={agence}
          surCree={() => remplacer({ etape: 'a-approuver', page: null, reversement: null })}
        />
      )}
    </PageDeConsole>
  );
}

interface TableProps {
  readonly lignes: readonly PlatformPayout[];
  readonly etape: Etape;
  readonly etroite: boolean;
  readonly selection: number | null;
  readonly ouvrir: (id: number) => void;
  readonly total: string | null;
}

function TableDesReversements({ lignes, etape, etroite, selection, ouvrir, total }: TableProps) {
  const t = useTranslations('superAdmin.reversements');
  const fmt = useFormatteurs();
  const nom = (r: PlatformPayout) => nomDeLAgence(r, t('agenceSansNom'));
  const personne = (p: PlatformPayout['closed_by']) => p?.name ?? VALEUR_ABSENTE;

  const agenceCol: DataTableColumn<PlatformPayout> = {
    id: 'agence',
    header: t('colonnes.agence'),
    className: 'truncate',
    cell: (r) => (
      <span className="flex min-w-0 items-center gap-1.5">
        <button
          type="button"
          data-reversement-ligne={r.id}
          onClick={(e) => {
            e.stopPropagation();
            ouvrir(r.id);
          }}
          className="min-w-0 truncate rounded-sm text-left font-semibold text-foreground outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring"
        >
          {nom(r)}
        </button>
        {/* TCK-2320 (P39.07) — une ligne remboursée depuis le versement : un signal, sans montant. */}
        {(r.refunded_since_paid?.length ?? 0) > 0 ? <StatusBadge label={t('rembourseDepuis')} tone="attention" /> : null}
      </span>
    ),
  };
  const periode: DataTableColumn<PlatformPayout> = {
    id: 'periode',
    header: t('colonnes.periode'),
    className: 'w-[6rem] truncate tabular-nums',
    cell: (r) => periodeCourte(r, fmt),
  };
  const net: DataTableColumn<PlatformPayout> = {
    id: 'net',
    header: t('colonnes.net'),
    kind: 'montant',
    className: 'w-[7.5rem] font-semibold',
    valeur: (r) => r.net_amount,
    devise: (r) => r.currency,
  };
  const auteur: DataTableColumn<PlatformPayout> =
    etape === 'a-payer'
      ? { id: 'approuvePar', header: t('colonnes.approuvePar'), className: 'w-[8.25rem] truncate text-muted-foreground', cell: (r) => personne(r.approver) }
      : { id: 'cloturePar', header: t('colonnes.cloturePar'), className: 'w-[8.25rem] truncate text-muted-foreground', cell: (r) => personne(r.closed_by) };

  let colonnes: DataTableColumn<PlatformPayout>[];
  if (etroite) {
    colonnes = [agenceCol, periode, net, auteur];
  } else if (etape === 'payes') {
    colonnes = [
      agenceCol,
      periode,
      net,
      { id: 'reference', header: t('colonnes.reference'), className: 'w-[11.25rem] truncate', cell: (r) => <span className="font-mono text-detail">{r.payment_reference ?? VALEUR_ABSENTE}</span> },
      { id: 'approuvePar', header: t('colonnes.approuvePar'), className: 'w-[8.125rem] truncate text-muted-foreground', cell: (r) => personne(r.approver) },
      { id: 'payePar', header: t('colonnes.payePar'), className: 'w-[8.125rem] truncate text-muted-foreground', cell: (r) => personne(r.paid_by) },
      { id: 'payeLe', header: t('colonnes.payeLe'), className: 'w-[5rem] truncate tabular-nums text-muted-foreground', cell: (r) => fmt.jourMois(r.processed_at) },
    ];
  } else {
    colonnes = [
      agenceCol,
      periode,
      { id: 'brut', header: t('colonnes.brut'), kind: 'montant', className: 'w-[7.25rem]', valeur: (r) => r.gross_amount, devise: (r) => r.currency },
      {
        id: 'commission',
        header: t('colonnes.commission'),
        align: 'end',
        className: 'w-[6.5rem] whitespace-nowrap tabular-nums text-muted-foreground',
        cell: (r) => `−${fmt.montantCourt(r.platform_fee_amount, r.currency)}`,
      },
      net,
      etape === 'annules'
        ? { id: 'motif', header: t('colonnes.motif'), className: 'w-[12rem] truncate text-muted-foreground', cell: (r) => r.failure_reason ?? VALEUR_ABSENTE }
        : etape === 'tous'
          ? { id: 'statut', header: t('colonnes.statut'), className: 'w-[8rem]', cell: (r) => <PastilleDEtape payout={r} /> }
          : auteur,
      ...(etape === 'tous' ? [auteur] : []),
      {
        id: 'ouvrir',
        header: t('colonnes.ouvrir'),
        headerSrOnly: true,
        align: 'end',
        className: 'w-[2.5rem]',
        cell: () => <ChevronRight className="ml-auto size-4 text-muted-foreground" aria-hidden="true" />,
      },
    ];
  }

  const avant = colonnes.findIndex((c) => c.id === 'net');
  const pied = total ? (
    <TableRow className="h-[2.75rem] bg-muted/40 hover:bg-muted/40">
      <TableCell colSpan={avant} className="px-3 text-right text-[0.8125rem] text-muted-foreground">
        {t(`total.${etape}`)}
      </TableCell>
      <TableCell className="px-3 text-right text-onglet font-semibold whitespace-nowrap tabular-nums" data-testid="reversements-total">
        {total}
      </TableCell>
      {colonnes.length - avant - 1 > 0 ? <TableCell colSpan={colonnes.length - avant - 1} /> : null}
    </TableRow>
  ) : undefined;

  return (
    <DataTable
      caption={t('caption')}
      columns={colonnes}
      rows={lignes}
      rowKey={(r) => r.id}
      rowProps={(r) => ({
        'data-testid': `reversement-${r.id}`,
        onClick: () => ouvrir(r.id),
        className: cn(
          'h-[2.5rem] cursor-pointer [&>td]:align-middle [&>td]:whitespace-nowrap',
          r.id === selection && 'bg-primary/[0.06] [&>td:first-child]:shadow-[inset_2px_0_0_var(--primary)]',
        ),
      })}
      density="compact"
      pied={pied}
      colonneLibre={11}
      className="[&_table]:table-fixed [&_thead_tr]:h-[2.25rem] [&_thead]:bg-transparent [&_th]:text-[0.6875rem] [&_th]:font-semibold [&_th]:tracking-[0.05em] [&_th]:uppercase [&_th]:leading-normal [&_tbody_td]:text-ui [&_td]:leading-normal [&_td:first-child]:pl-4 [&_th:first-child]:pl-4 [&_td:last-child]:pr-4 [&_th:last-child]:pr-4"
      data-testid="reversements-table"
    />
  );
}

function ListeTelephone({
  lignes,
  etape,
  total,
  ouvrir,
}: {
  readonly lignes: readonly PlatformPayout[];
  readonly etape: Etape;
  readonly total: string | null;
  readonly ouvrir: (id: number) => void;
}) {
  const t = useTranslations('superAdmin.reversements');
  const tStatut = useTranslations('superAdmin.reversements.statut');
  const fmt = useFormatteurs();
  return (
    <div data-testid="reversements-telephone">
      <ul className="-mx-4 border-y border-border bg-card" aria-label={t('caption')}>
        {lignes.map((r) => (
          <li key={r.id}>
            <LigneDeListe
              chevron
              onClick={() => ouvrir(r.id)}
              className="min-h-16"
              titre={nomDeLAgence(r, t('agenceSansNom'))}
              detail={`${periodeCourte(r, fmt)} · ${tStatut(r.status).toLocaleLowerCase(fmt.locale)}`}
              fin={<MontantDeLigne>{fmt.montantCourt(r.net_amount, r.currency)}</MontantDeLigne>}
            />
          </li>
        ))}
      </ul>
      {total && etape !== 'tous' && etape !== 'annules' ? (
        <p className="flex items-baseline pt-3 text-[0.8125rem]">
          <span className="flex-1 text-muted-foreground">{t('totalNet')}</span>
          <span className="font-semibold tabular-nums">{total}</span>
        </p>
      ) : null}
    </div>
  );
}
