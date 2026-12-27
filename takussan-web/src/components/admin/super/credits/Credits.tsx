'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { ChevronRight, Coins } from 'lucide-react';

import { EtatDeLecture, Geste, PageDeConsole } from '@/components/admin/super/briques';
import { DataTable, type DataTableColumn } from '@/components/console/DataTable';
import { Pagination } from '@/components/console/Pagination';
import { EmptyState } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { LigneDeListe, MontantDeLigne } from '@/components/ui/ligne-de-liste';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { pageDeLUrl, useVueDansLUrl, valeurBornee } from '@/hooks/useVueDansLUrl';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import {
  clesDesCredits,
  fetchPortefeuillesDeCredits,
  TRIS_DES_PORTEFEUILLES,
  type PortefeuilleDeCredits,
  type TotauxDesCredits,
  type TriDesPortefeuilles,
} from '@/lib/queries/super-admin-credits';
import { REQUETE_SOUS_MD } from '@/lib/seuils-d-ecran';
import { cn } from '@/lib/utils';

import { Chiffre, CLASSES_DE_TABLE, useLigneDuMouvement } from './pieces';

/**
 * TCK-3049 (audit 10, chantier G, décision 3a) — **« Crédits »** : combien de crédits circulent et quand ils expirent
 * (trois chiffres lus sur `meta.totals`, jamais additionnés ici), puis les portefeuilles des agences, triables côté
 * serveur (`sort=name | -balance | next_expiry`, porté par `?tri=`), 25 par page, recherche libellée envoyée par bouton.
 *
 * Défaut : le solde décroissant (la maquette). Page réservée au `super_admin` (`admin/credit-wallets*` ne déclare aucun
 * geste) : la garde serveur rend « Réservé » avant toute lecture. Au téléphone : chiffres et lignes, aucun geste.
 */

const TRI_PAR_DEFAUT: TriDesPortefeuilles = '-balance';

/** Le sens unique de chaque colonne triable : l'API n'en accepte qu'un par clé. */
const TRI_DE_LA_COLONNE: Readonly<Record<string, TriDesPortefeuilles>> = { name: 'name', balance: '-balance', next_expiry: 'next_expiry' };

export function Credits() {
  const t = useTranslations('superAdmin.credits');
  const tPage = useTranslations('superAdmin.pages.credits');
  const { params, remplacer } = useVueDansLUrl();
  const telephone = useMatchesMedia(REQUETE_SOUS_MD);
  const recherche = params.get('q') ?? '';
  const [saisie, setSaisie] = useState(recherche);
  const page = pageDeLUrl(params);
  const tri = valeurBornee(params, 'tri', TRIS_DES_PORTEFEUILLES) ?? TRI_PAR_DEFAUT;

  const liste = useQuery({
    queryKey: clesDesCredits.liste({ search: recherche, page, sort: tri }),
    queryFn: () => fetchPortefeuillesDeCredits({ search: recherche, page, sort: tri }),
  });

  const actions = (
    <Geste geste={GESTE_SUPER_ADMIN}>
      <Link
        href="/super-admin/boosts"
        className="inline-flex items-center gap-1 rounded-sm pr-2 text-[0.8125rem] font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring"
        data-testid="credits-lien-mise-en-avant"
      >
        {t('lienMiseEnAvant')}
        <ChevronRight className="size-3.5" aria-hidden="true" />
      </Link>
    </Geste>
  );
  // L'en-tête en objet : la garde `aucun-title-porteur-de-donnee` (TCK-361) lit tout attribut `title` du dossier.
  // Clôture 2026-12-04 — au téléphone, ni sous-titre ni actions (aucune maquette n'en dessine) : l'en-tête sort du flux.
  const entete = { title: tPage('title'), description: telephone ? undefined : t('subtitle'), actions: telephone ? undefined : actions };
  const lignes = liste.data?.data ?? [];

  return (
    <PageDeConsole {...entete}>
      <div className="space-y-4" data-testid="credits">
        {liste.data ? <ChiffresDeTete totaux={liste.data.meta.totals} telephone={telephone} /> : null}

        <div className="flex flex-wrap items-end gap-3">
          <form
            role="search"
            className="flex min-w-0 flex-1 items-end gap-2 sm:flex-none"
            onSubmit={(event) => {
              event.preventDefault();
              remplacer({ q: saisie.trim() || null, page: null });
            }}
          >
            <div className="min-w-0 flex-1 space-y-1 sm:w-[20rem] sm:flex-none">
              <Label htmlFor="credits-recherche">{t('recherche')}</Label>
              <Input
                profil="recherche"
                id="credits-recherche"
                placeholder={t('recherchePlaceholder')}
                value={saisie}
                onChange={(e) => setSaisie(e.target.value)}
              />
            </div>
            <Button type="submit" variant="outline">{t('rechercher')}</Button>
          </form>
          {telephone ? null : (
            <p className="ml-auto pb-2 text-[0.8125rem] text-muted-foreground" data-testid="credits-tri">{t(`tri.${tri}`)}</p>
          )}
        </div>

        <EtatDeLecture
          chargement={liste.isPending}
          erreur={liste.error}
          donnee={liste.data}
          onRetry={() => void liste.refetch()}
          quoi="liste"
          lignesDeSquelette={4}
          classeDeLigne="h-10"
          vide={liste.data !== undefined && lignes.length === 0}
          etatVide={
            <div className="rounded-xl bg-card ring-1 ring-border" data-testid="credits-vide">
              <EmptyState
                variant="nue"
                icon={<Coins className="size-6" aria-hidden="true" />}
                title={recherche ? t('videRecherche', { q: recherche }) : t('vide')}
                description={recherche ? undefined : t('videDetail')}
              />
            </div>
          }
        >
          {liste.data ? (
            <>
              {telephone ? (
                <ListeTelephone lignes={lignes} />
              ) : (
                <TableDesPortefeuilles lignes={lignes} tri={tri} trier={(suivant) => remplacer({ tri: suivant === TRI_PAR_DEFAUT ? null : suivant, page: null })} />
              )}
              <Pagination page={liste.data.meta.current_page} lastPage={liste.data.meta.last_page} onChange={(p) => remplacer({ page: p })} />
            </>
          ) : null}
        </EtatDeLecture>
        {telephone ? <p className="text-[0.8125rem] text-muted-foreground" data-testid="credits-note-telephone">{t('noteTelephone')}</p> : null}
      </div>
    </PageDeConsole>
  );
}

function ChiffresDeTete({ totaux, telephone }: { readonly totaux: TotauxDesCredits; readonly telephone: boolean }) {
  const t = useTranslations('superAdmin.credits');
  const fmt = useFormatteurs();
  const prochaine = totaux.next_expiry;
  const jours = prochaine ? Math.max(0, Math.round((Date.parse(`${prochaine.date}T00:00:00Z`) - Date.parse(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`)) / 86_400_000)) : 0;
  return (
    <div className="grid grid-cols-2 gap-2 md:gap-3 lg:grid-cols-3" data-testid="credits-chiffres">
      <Chiffre
        testid="credits-en-circulation"
        libelle={t('chiffres.enCirculation')}
        valeur={t('credits', { count: totaux.in_circulation })}
        detail={t('chiffres.chezAgences', { count: totaux.agencies_with_balance })}
      />
      {prochaine ? (
        <Chiffre
          testid="credits-prochaine-expiration"
          alerte
          libelle={t('chiffres.expirentLe', { date: fmt.jourMois(prochaine.date) })}
          valeur={t('credits', { count: prochaine.credits })}
          detail={t('chiffres.dans', { count: jours })}
        />
      ) : (
        <Chiffre
          testid="credits-prochaine-expiration"
          libelle={t('chiffres.aucuneEcheance')}
          valeur={t('chiffres.aucuneEcheanceValeur')}
          detail={t('chiffres.aucuneEcheanceDetail')}
        />
      )}
      {telephone ? null : (
        <Chiffre
          testid="credits-agences-avec-solde"
          libelle={t('chiffres.agencesAvecSolde')}
          valeur={fmt.nombre(totaux.agencies_with_balance)}
          detail={t('chiffres.agencesAvecSoldeDetail')}
        />
      )}
    </div>
  );
}

function TableDesPortefeuilles({
  lignes,
  tri,
  trier,
}: {
  readonly lignes: readonly PortefeuilleDeCredits[];
  readonly tri: TriDesPortefeuilles;
  readonly trier: (tri: TriDesPortefeuilles) => void;
}) {
  const t = useTranslations('superAdmin.credits');
  const fmt = useFormatteurs();
  const router = useRouter();
  const mouvement = useLigneDuMouvement();
  const lien = (w: PortefeuilleDeCredits) => `/super-admin/credits/${w.id}`;

  const colonnes: DataTableColumn<PortefeuilleDeCredits>[] = [
    {
      id: 'agence',
      header: t('colonnes.agence'),
      sortKey: 'name',
      sortLabel: t('colonnes.trierAgence'),
      className: 'truncate',
      cell: (w) => (
        <Link
          href={lien(w)}
          onClick={(e) => e.stopPropagation()}
          className="block min-w-0 truncate rounded-sm font-semibold text-foreground outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring"
        >
          {w.name}
        </Link>
      ),
    },
    {
      id: 'solde',
      header: t('colonnes.solde'),
      sortKey: 'balance',
      sortLabel: t('colonnes.trierSolde'),
      align: 'end',
      className: 'w-[8rem] whitespace-nowrap',
      cell: (w) => <span className="font-semibold tabular-nums">{t('credits', { count: w.balance })}</span>,
    },
    {
      id: 'expiration',
      header: t('colonnes.expiration'),
      sortKey: 'next_expiry',
      sortLabel: t('colonnes.trierExpiration'),
      className: 'w-[11rem] whitespace-nowrap tabular-nums',
      cell: (w) => fmt.jourMois(w.next_expiry_at),
    },
    {
      id: 'mouvement',
      header: t('colonnes.mouvement'),
      className: 'w-[14rem] truncate tabular-nums text-muted-foreground xl:w-[19rem]',
      cell: (w) => mouvement(w.last_movement),
    },
    {
      id: 'ouvrir',
      header: t('colonnes.ouvrir'),
      headerSrOnly: true,
      align: 'end',
      className: 'w-[2.5rem]',
      cell: () => <ChevronRight className="ml-auto size-4 text-muted-foreground" aria-hidden="true" />,
    },
  ];

  return (
    <DataTable
      caption={t('caption')}
      columns={colonnes}
      rows={lignes}
      rowKey={(w) => w.id}
      sort={{
        // La colonne « Solde » se lit `-balance` : DataTable compose `-clé` / `clé` sur `sortKey`.
        value: tri,
        onChange: (suivant) => trier(TRI_DE_LA_COLONNE[suivant.replace(/^-/, '')] ?? TRI_PAR_DEFAUT),
      }}
      rowProps={(w) => ({
        'data-testid': `portefeuille-${w.id}`,
        onClick: () => router.push(lien(w)),
        className: cn('h-[2.5rem] cursor-pointer [&>td]:align-middle [&>td]:whitespace-nowrap'),
      })}
      density="compact"
      // Sous 48rem la table défile dans son conteneur : le nom de l'agence n'est jamais réduit à rien (768, 1024).
      className={cn(CLASSES_DE_TABLE, '[&_table]:min-w-[48rem]')}
      data-testid="credits-table"
    />
  );
}

function ListeTelephone({ lignes }: { readonly lignes: readonly PortefeuilleDeCredits[] }) {
  const t = useTranslations('superAdmin.credits');
  const mouvement = useLigneDuMouvement();
  return (
    <ul className="-mx-4 border-y border-border bg-card" aria-label={t('caption')} data-testid="credits-telephone">
      {lignes.map((w) => (
        <li key={w.id}>
          <LigneDeListe
            href={`/super-admin/credits/${w.id}`}
            chevron
            titre={w.name}
            detail={w.last_movement ? mouvement(w.last_movement) : undefined}
            fin={<MontantDeLigne>{t('credits', { count: w.balance })}</MontantDeLigne>}
          />
        </li>
      ))}
    </ul>
  );
}
