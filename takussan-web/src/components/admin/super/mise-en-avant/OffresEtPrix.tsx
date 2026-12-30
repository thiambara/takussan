'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { EtatDeLecture, Geste, RecapitulatifDuGeste, usePeutAgir } from '@/components/admin/super/briques';
import { createBoostProduct, fetchBoostProducts, updateBoostProduct, type BoostProductDuMois } from '@/components/boost/admin/api';
import type { BoostKind, BoostVariant } from '@/components/boost/types';
import { DataTable, type DataTableColumn } from '@/components/console/DataTable';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { TableCell, TableRow } from '@/components/ui/table';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import { REQUETE_SOUS_MD } from '@/lib/seuils-d-ecran';
import { cn } from '@/lib/utils';

import { CadreDeLaMiseEnAvant, CLASSES_DE_TABLE, useNomDeLOffre } from './pieces';

const GENRES: readonly BoostKind[] = ['featured', 'badge', 'bump'];
const VARIANTES: readonly BoostVariant[] = ['urgent', 'price_drop'];
const CLE = ['super-admin', 'boost-products'] as const;

/** Le changement en attente de confirmation : la vente d'une offre, ou son prix. */
type Changement =
  | { readonly type: 'vente'; readonly offre: BoostProductDuMois; readonly enVente: boolean }
  | { readonly type: 'prix'; readonly offre: BoostProductDuMois };

/**
 * TCK-3048 (audit 10, chantier F, AC4) — « Offres et prix » : le catalogue, ses ventes et ses crédits du mois (lus
 * sur l'API), le total en pied. Décocher « En vente » ou changer un prix n'écrit RIEN : une confirmation dit l'effet
 * (« pour toutes les agences ; les mises en avant en cours continuent »), puis le second facteur, puis le `PATCH`.
 * « Nouvelle offre… » (offre, variante d'un badge, durée sauf Remontée, prix) en geste de tête. Au téléphone, lecture.
 */
export function OffresEtPrix() {
  const t = useTranslations('superAdmin.miseEnAvant.offresEtPrix');
  const fmt = useFormatteurs();
  const telephone = useMatchesMedia(REQUETE_SOUS_MD);
  const peut = usePeutAgir(GESTE_SUPER_ADMIN);
  const nomDeLOffre = useNomDeLOffre();
  const [changement, setChangement] = useState<Changement | null>(null);
  const [nouvelleOuverte, setNouvelleOuverte] = useState(false);
  const produits = useQuery({ queryKey: CLE, queryFn: fetchBoostProducts });
  const lignes = produits.data?.data ?? [];
  const gestes = peut && !telephone;

  const duree = (p: BoostProductDuMois) => (p.kind === 'bump' ? t('instantanee') : t('jours', { count: p.duration_days }));
  const colonnes: DataTableColumn<BoostProductDuMois>[] = [
    { id: 'offre', header: t('colonnes.offre'), className: 'truncate font-semibold text-foreground', cell: (p) => nomDeLOffre(p.kind, p.variant) },
    { id: 'duree', header: t('colonnes.duree'), className: 'w-[7.5rem] truncate text-muted-foreground', cell: duree },
    { id: 'prix', header: t('colonnes.prix'), align: 'end', className: 'w-[6.875rem] tabular-nums', cell: (p) => t('credits', { count: p.price_credits }) },
    { id: 'vendues', header: t('colonnes.vendues'), align: 'end', className: 'w-[8.75rem] tabular-nums', cell: (p) => fmt.nombre(p.sold_this_month ?? 0) },
    { id: 'creditsMois', header: t('colonnes.creditsMois'), align: 'end', className: 'w-[8.125rem] tabular-nums text-muted-foreground', cell: (p) => fmt.nombre(p.credits_this_month ?? 0) },
    {
      id: 'enVente',
      header: t('colonnes.enVente'),
      className: 'w-[5.625rem]',
      cell: (p) =>
        gestes ? (
          <Switch
            checked={p.is_active}
            onCheckedChange={(v) => setChangement({ type: 'vente', offre: p, enVente: v })}
            aria-label={t('enVenteDe', { offre: `${nomDeLOffre(p.kind, p.variant)} ${duree(p)}` })}
            data-testid={`offre-en-vente-${p.id}`}
          />
        ) : (
          <span className="text-[0.8125rem]">{p.is_active ? t('oui') : t('non')}</span>
        ),
    },
    // TCK-3048 — la colonne des gestes n'existe que là où un geste se rend : au téléphone (et sans le geste), pas de
    // colonne « Actions » vide.
    ...(gestes
      ? [
          {
            id: 'actions',
            header: t('colonnes.actions'),
            headerSrOnly: true,
            align: 'end',
            className: 'w-[8.75rem]',
            cell: (p) => (
              <Button size="sm" variant="ghost" className="h-[1.75rem] text-detail text-encre-douce" onClick={() => setChangement({ type: 'prix', offre: p })} data-testid={`offre-prix-${p.id}`}>
                {t('changerLePrix')}
              </Button>
            ),
          } satisfies DataTableColumn<BoostProductDuMois>,
        ]
      : []),
  ];
  const ventes = lignes.reduce((s, p) => s + (p.sold_this_month ?? 0), 0);
  const credits = lignes.reduce((s, p) => s + (p.credits_this_month ?? 0), 0);
  const pied = (
    <TableRow className="h-[2.75rem] bg-muted/40 hover:bg-muted/40">
      <TableCell colSpan={3} className="px-3 text-right text-[0.8125rem] text-muted-foreground">
        {t('totalDuMois')}
      </TableCell>
      <TableCell className="px-3 text-right text-[0.8125rem] font-semibold tabular-nums" data-testid="offres-total-ventes">
        {fmt.nombre(ventes)}
      </TableCell>
      <TableCell className="px-3 text-right text-[0.8125rem] font-semibold tabular-nums" data-testid="offres-total-credits">
        {fmt.nombre(credits)}
      </TableCell>
      <TableCell colSpan={gestes ? 2 : 1} />
    </TableRow>
  );

  const nouvelle = (
    <Button type="button" onClick={() => setNouvelleOuverte(true)} data-testid="mise-en-avant-nouvelle-offre">
      {t('nouvelle')}
    </Button>
  );

  return (
    <CadreDeLaMiseEnAvant action={nouvelle}>
      <div className="space-y-3" data-testid="mise-en-avant-offres">
        <EtatDeLecture chargement={produits.isPending} erreur={produits.error} donnee={produits.data} onRetry={() => void produits.refetch()} quoi="liste" lignesDeSquelette={6} classeDeLigne="h-10">
          {/* TCK-3048 — un seul défilement : celui que `DataTable` porte autour de la table (jamais un second autour
              du cadre). La largeur minimale va à la TABLE, le cadre reste à la largeur de la page. */}
          <DataTable
            caption={t('caption')}
            columns={colonnes}
            rows={lignes}
            rowKey={(p) => p.id}
            rowProps={(p) => ({
              'data-testid': `offre-${p.id}`,
              className: cn('h-[2.5rem] [&>td]:align-middle [&>td]:whitespace-nowrap', changement?.offre.id === p.id && 'bg-primary/[0.06]'),
            })}
            density="compact"
            pied={pied}
            colonneLibre={10}
            className={CLASSES_DE_TABLE}
            data-testid="offres-table"
          />
          <p className="text-detail text-muted-foreground">{telephone ? t('noteTelephone') : t('note')}</p>
        </EtatDeLecture>
      </div>

      {gestes ? (
        <Geste geste={GESTE_SUPER_ADMIN}>
          {changement?.type === 'vente' ? <ConfirmerLaVente changement={changement} surFermer={() => setChangement(null)} /> : null}
          {changement?.type === 'prix' ? <ChangerLePrix offre={changement.offre} surFermer={() => setChangement(null)} /> : null}
          <NouvelleOffre ouvert={nouvelleOuverte} surChangementOuvert={setNouvelleOuverte} />
        </Geste>
      ) : null}
    </CadreDeLaMiseEnAvant>
  );
}

function useNomComplet() {
  const t = useTranslations('superAdmin.miseEnAvant.offresEtPrix');
  const nomDeLOffre = useNomDeLOffre();
  return (p: BoostProductDuMois) => (p.kind === 'bump' ? nomDeLOffre(p.kind, p.variant) : `${nomDeLOffre(p.kind, p.variant)} ${t('jours', { count: p.duration_days })}`);
}

function ConfirmerLaVente({ changement, surFermer }: { readonly changement: Extract<Changement, { type: 'vente' }>; readonly surFermer: () => void }) {
  const t = useTranslations('superAdmin.miseEnAvant.offresEtPrix');
  const queryClient = useQueryClient();
  const nom = useNomComplet()(changement.offre);
  const vendues = changement.offre.sold_this_month ?? 0;
  const retirer = !changement.enVente;
  return (
    <RecapitulatifDuGeste
      ouvert
      surChangementOuvert={(o) => (o ? null : surFermer())}
      titre={retirer ? t('retirer.titre', { offre: nom }) : t('remettre.titre', { offre: nom })}
      sousTitre={t('sousTitre', { prix: changement.offre.price_credits, count: vendues })}
      effet={<p>{retirer ? t('retirer.effet') : t('remettre.effet')}</p>}
      ton="primary"
      libelleConfirmer={retirer ? t('retirer.confirmer') : t('remettre.confirmer')}
      libelleRenoncer={retirer ? t('retirer.renoncer') : t('remettre.renoncer')}
      repliDErreur={t('echec')}
      surConfirmer={() => updateBoostProduct(changement.offre.id, { is_active: changement.enVente })}
      surSucces={() => queryClient.invalidateQueries({ queryKey: CLE })}
    />
  );
}

function ChangerLePrix({ offre, surFermer }: { readonly offre: BoostProductDuMois; readonly surFermer: () => void }) {
  const t = useTranslations('superAdmin.miseEnAvant.offresEtPrix');
  const queryClient = useQueryClient();
  const nom = useNomComplet()(offre);
  const [prix, setPrix] = useState(String(offre.price_credits));
  const valide = /^\d+$/.test(prix) && Number(prix) !== offre.price_credits;
  return (
    <RecapitulatifDuGeste
      ouvert
      surChangementOuvert={(o) => (o ? null : surFermer())}
      titre={t('prix.titre', { offre: nom })}
      sousTitre={t('sousTitre', { prix: offre.price_credits, count: offre.sold_this_month ?? 0 })}
      choix={
        <label className="block space-y-1.5">
          <span className="text-[0.8125rem] font-medium">{t('prix.nouveau')}</span>
          <Input profil="entier" className="w-32" placeholder={String(offre.price_credits)} value={prix} onChange={(e) => setPrix(e.target.value)} data-testid="offre-nouveau-prix" />
        </label>
      }
      effet={<p>{valide ? t('prix.effet', { avant: offre.price_credits, apres: Number(prix) }) : t('prix.effetSansPrix')}</p>}
      ton="primary"
      libelleConfirmer={t('prix.confirmer')}
      libelleRenoncer={t('prix.renoncer')}
      confirmerInactif={!valide}
      repliDErreur={t('echec')}
      surConfirmer={() => updateBoostProduct(offre.id, { price_credits: Number(prix) })}
      surSucces={() => queryClient.invalidateQueries({ queryKey: CLE })}
    />
  );
}

function NouvelleOffre({ ouvert, surChangementOuvert }: { readonly ouvert: boolean; readonly surChangementOuvert: (o: boolean) => void }) {
  const t = useTranslations('superAdmin.miseEnAvant.offresEtPrix.nouvelleOffre');
  const nomDeLOffre = useNomDeLOffre();
  const queryClient = useQueryClient();
  const [kind, setKind] = useState<BoostKind>('featured');
  const [variant, setVariant] = useState<BoostVariant>('urgent');
  const [duree, setDuree] = useState('');
  const [prix, setPrix] = useState('');
  const valide = /^\d+$/.test(prix) && (kind === 'bump' || /^[1-9]\d*$/.test(duree));
  const reinitialiser = () => {
    setKind('featured');
    setVariant('urgent');
    setDuree('');
    setPrix('');
  };
  const nom = nomDeLOffre(kind, kind === 'badge' ? variant : null);
  const bouton = (actif: boolean) =>
    cn(
      'inline-flex h-controle cursor-pointer items-center gap-2 rounded-lg border px-3 text-[0.8125rem] font-medium has-focus-visible:ring-3 has-focus-visible:ring-ring',
      actif ? 'border-primary bg-primary/[0.05]' : 'border-border',
    );
  return (
    <RecapitulatifDuGeste
      ouvert={ouvert}
      surChangementOuvert={(o) => {
        if (!o) reinitialiser();
        surChangementOuvert(o);
      }}
      titre={t('titre')}
      choix={
        <div className="space-y-4">
          <fieldset>
            <legend className="mb-1.5 text-[0.8125rem] font-medium">{t('offre')}</legend>
            <div className="flex flex-wrap gap-2">
              {GENRES.map((g) => (
                <label key={g} className={bouton(kind === g)}>
                  <input type="radio" name="nouvelle-offre" className="size-4 accent-primary" checked={kind === g} onChange={() => setKind(g)} />
                  {nomDeLOffre(g, null)}
                </label>
              ))}
            </div>
          </fieldset>
          {kind === 'badge' ? (
            <fieldset>
              <legend className="mb-1.5 text-[0.8125rem] font-medium">{t('variante')}</legend>
              <div className="flex flex-wrap gap-2">
                {VARIANTES.map((v) => (
                  <label key={v} className={bouton(variant === v)}>
                    <input type="radio" name="nouvelle-variante" className="size-4 accent-primary" checked={variant === v} onChange={() => setVariant(v)} />
                    {nomDeLOffre('badge', v)}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}
          <div className="flex flex-wrap gap-3">
            {kind !== 'bump' ? (
              <label className="block space-y-1.5">
                <span className="text-[0.8125rem] font-medium">{t('duree')}</span>
                <Input profil="entier" className="w-32" placeholder={t('dureeExemple')} value={duree} onChange={(e) => setDuree(e.target.value)} data-testid="nouvelle-offre-duree" />
              </label>
            ) : null}
            <label className="block space-y-1.5">
              <span className="text-[0.8125rem] font-medium">{t('prix')}</span>
              <Input profil="entier" enterKeyHint="done" className="w-32" placeholder={t('prixExemple')} value={prix} onChange={(e) => setPrix(e.target.value)} data-testid="nouvelle-offre-prix" />
            </label>
          </div>
        </div>
      }
      effet={<p>{valide ? t('effet', { offre: nom, count: kind === 'bump' ? 0 : Number(duree), prix: Number(prix), kind }) : t('effetIncomplet')}</p>}
      ton="primary"
      libelleConfirmer={t('confirmer')}
      confirmerInactif={!valide}
      repliDErreur={t('echec')}
      surConfirmer={() =>
        createBoostProduct({ kind, variant: kind === 'badge' ? variant : null, duration_days: kind === 'bump' ? 0 : Number(duree), price_credits: Number(prix) })
      }
      surSucces={async () => {
        reinitialiser();
        await queryClient.invalidateQueries({ queryKey: CLE });
      }}
    />
  );
}
