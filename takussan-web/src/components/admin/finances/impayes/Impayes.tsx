'use client';

import { useEffect, useId, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { CircleCheckBig, Phone, Search, X } from 'lucide-react';

import { isReachable, telHref } from '@/components/crm/contact';
import { BoutonTelechargement } from '@/components/documents/BoutonTelechargement';
import { IconeWhatsApp } from '@/components/crm/IconeWhatsApp';
import { EmptyState } from '@/components/feedback';
import { DeclarerEnTete } from '@/components/layout/en-tete-de-la-coque';
import { LeasePaymentDialog } from '@/components/dialogues-a-la-demande/LeasePaymentDialog';
import { QueryBoundary } from '@/components/shared/QueryBoundary';
import { Button, buttonVariants } from '@/components/ui/button';
import { FeuilleDuBas } from '@/components/ui/feuille-du-bas';
import { Input } from '@/components/ui/input';
import { PanneauDroit } from '@/components/ui/panneau-droit';
import { PuceDeFiltre, RangeeDePuces } from '@/components/ui/puce-de-filtre';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useFermeAuRetour } from '@/hooks/useFermeAuRetour';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { direLesMontants, montantsDe, sommerParDevise, type MontantEnDevise } from '@/lib/format/par-devise';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { cheminApi } from '@/lib/chemin-api';
import { cautionsDetenues, useAgingBalance } from '@/lib/queries/agency-reporting';
import { paymentsQueryKeys, usePaymentsHistory, type UsePaymentsHistoryParams } from '@/lib/queries/payments';
import { cn } from '@/lib/utils';
import type { PaymentHistoryRow } from '@/types/invoice';

import { OverduePaymentsTable } from '../OverduePaymentsTable';
import { useNoterLaRelance } from './useNoterLaRelance';
import { CarteDImpaye } from './CarteDImpaye';
import { DossierDImpaye } from './DossierDImpaye';
import { FileDeRelance, useFileDeRelance } from './FileDeRelance';
import { useLectureDImpaye } from './lecture';
import { ComposerLaRelance, OuvrirWhatsApp } from './RelanceDUnImpaye';
import { ordreDeLaFile, useEcheancesAffichees, useSelectionDesImpayes, type SelectionDesImpayes } from './selection';
import { BarreDeSelection, TeteDeSelection } from './SelectionDesImpayes';
import { TableDesImpayes } from './TableDesImpayes';
import { IMPAYES_PAR_PAGE, JEUX_DE_TRANCHES, tranche, type CleDeTranche, type JeuDeTranches } from './tranches';
import { BalanceAgee } from './BalanceAgee';
import { useOuvrirLaRelanceDemandee, type DemandeDeRelance } from './relance-de-l-adresse';
import { JamaisRelanceEnAlerte } from './ton-de-la-relance';
import { useRelanceDUnImpaye, type RelanceDePenalite } from './useRelanceDUnImpaye';
import { useAttendreLesLectures, useLecturesDuServeur } from '@/lib/lectures-du-serveur';

/** `md` n'est pas le bureau : le tableau et le panneau commencent à `lg` (ticket, Direction UX). */
const REQUETE_DU_BUREAU = '(width >= 64rem)';

const INCLUDES = ['payer', 'property', 'landlord', 'reminders'] as const;

/** TCK-2868 — l'ordre de la liste : le retard (par défaut), ou le montant dû (« Tri : montant dû », Rapports au bureau). */
const TRIS = ['-days_late', '-remaining_amount'] as const;
type Tri = (typeof TRIS)[number];

interface Filtres {
  readonly tranche: CleDeTranche;
  readonly bailleur: { readonly id: number; readonly nom: string } | null;
  readonly recherche: string;
  readonly tri: Tri;
}

function parametres(agencyId: number | undefined, filtres: Filtres, page: number, perPage: number = IMPAYES_PAR_PAGE): UsePaymentsHistoryParams {
  const { min, max } = tranche(filtres.tranche);
  return {
    agency_id: agencyId,
    days_late_min: min,
    ...(max !== undefined ? { days_late_max: max } : {}),
    sort: filtres.tri,
    include: INCLUDES,
    ...(filtres.bailleur ? { landlord_id: filtres.bailleur.id } : {}),
    ...(filtres.recherche.trim() ? { search: filtres.recherche.trim() } : {}),
    page,
    per_page: perPage,
  };
}

/**
 * TCK-2660 — LE composant Impayés (décision du porteur du 2026-11-10, point 14 a) : l'écran Impayés
 * d'« Argent » et, demain, l'onglet Impayés de Rapports (TCK-2629) le montent tel quel. Rien ici ne
 * lit l'onglet, la période ou le contexte d'« Argent » : ce qui diffère passe par les propriétés.
 *
 * Les données : `GET /api/payments/history` par ÉCHÉANCE, sous la règle *Impayé* partagée
 * (`filter[days_late_min]=1`, cf. `tranches.ts`), triées par retard, nommées
 * (`include=payer,property,landlord,reminders`). Le total et les cautions viennent de la balance
 * âgée (la même règle).
 *
 * « Par locataire » : une carte (téléphone) ou une ligne (bureau) par échéance. « Par bailleur » : la
 * balance âgée par bailleur — ses quatre tranches et son total — et un bailleur ouvre ses impayés.
 *
 * TCK-2682 — la relance EN LOT : au bureau, une case par rangée et la barre de sélection ; sous `lg`,
 * un mode sélection (« Sélectionner » dans l'en-tête, « Annuler », Échap ou le geste retour pour en
 * sortir) qui pose une case de 44 px sur chaque carte. « Relancer la sélection » ouvre la file guidée
 * (`FileDeRelance`). La sélection vit par échéance, à travers pages et filtres ; ce qui n'est pas
 * affiché est dit, et la file le reprend.
 *
 * TCK-2775 — `relanceDemandee` : la relance que l'adresse de la page demande (`?relance=…`, lue et
 * retirée par la page, `relance-de-l-adresse.ts`) ; l'écran l'ouvre une fois, puis la rend (`onRelancePrise`).
 *
 * TCK-2868 — trois options que Rapports active (décision du porteur : groupes, tri et PDF repris) :
 * `groupes` (téléphone : la liste groupée par tranche, chaque groupe sous « > 90 j · 2 échéances · montant »),
 * `triEtPdf` (bureau : « Tri : montant dû » → `sort=-remaining_amount`, et « Balance âgée en PDF »,
 * `finance/aging.pdf` sous le même filtre de bailleur). « Argent » ne les active pas.
 */
export function Impayes({
  agencyId,
  resume = 'telephone',
  tranches: jeu = 'argent',
  jamaisRelanceEnAlerte = false,
  relanceDemandee = null,
  onRelancePrise,
  groupes = false,
  triEtPdf = false,
}: {
  readonly agencyId: number | undefined;
  /** Le grand total et les cautions en tête : au téléphone seulement (le bureau les dit dans l'en-tête de page), ou toujours. */
  readonly resume?: 'telephone' | 'toujours';
  /**
   * TCK-2629 — les pastilles de retard : celles d'« Argent » (> 30 · 8–30 · < 8 j), ou l'ANCIENNETÉ de la
   * balance âgée (1–30 · 31–60 · 61–90 · > 90 j), que l'onglet de Rapports pose en tête, chaque tranche
   * filtrant la liste. Mêmes filtres serveur, même liste.
   */
  readonly tranches?: JeuDeTranches;
  /** TCK-2629 — « jamais relancé » en ton d'alerte (maquette de Rapports) ; gris par défaut (« Argent »). */
  readonly jamaisRelanceEnAlerte?: boolean;
  /** TCK-2775 — la relance demandée par l'adresse de la page : une échéance, ou la file. */
  readonly relanceDemandee?: DemandeDeRelance | null;
  readonly onRelancePrise?: () => void;
  /** TCK-2868 — au téléphone, la liste groupée par tranche du jeu (en-tête : compte et montant de la tranche). */
  readonly groupes?: boolean;
  /** TCK-2868 — au bureau, « Tri : montant dû » et « Balance âgée en PDF » au-dessus du tableau. */
  readonly triEtPdf?: boolean;
}) {
  const t = useTranslations('admin.finances.impayes');
  const bureau = useMatchesMedia(REQUETE_DU_BUREAU);
  const [vue, setVue] = useState<'locataire' | 'bailleur'>('locataire');
  const [filtres, setFiltres] = useState<Filtres>({ tranche: 'tous', bailleur: null, recherche: '', tri: '-days_late' });
  const [frappe, setFrappe] = useState('');
  const recherche = useDebouncedValue(frappe, 300);
  // TCK-2868 — le tri n'existe qu'au bureau : le téléphone reste par retard (ses groupes en dépendent).
  const actifs: Filtres = { ...filtres, recherche: bureau ? recherche : '', tri: bureau && triEtPdf ? filtres.tri : '-days_late' };
  const [pageBureau, setPageBureau] = useState(1);
  const [pagesTelephone, setPagesTelephone] = useState(1);
  const [aRelancer, setARelancer] = useState<{ readonly row: PaymentHistoryRow; readonly ouverte: boolean } | null>(null);
  const [dossier, setDossier] = useState<{ readonly row: PaymentHistoryRow; readonly relancer: boolean; readonly ouvert: boolean } | null>(null);
  // TCK-2922 — « Encaisser un paiement » du menu ⋯ d'une rangée (bureau), sans passer par le dossier.
  const [aEncaisser, setAEncaisser] = useState<PaymentHistoryRow | null>(null);

  const f = useFormatteurs();
  const l = useLectureDImpaye();
  const selection = useSelectionDesImpayes();
  const fileApi = useFileDeRelance();
  const [modeSelection, setModeSelection] = useState(false);
  // Sous `lg`, une sélection non vide se montre toujours : jamais d'échéance cochée sans sa case.
  const modeEffectif = !bureau && vue === 'locataire' && (modeSelection || selection.n > 0);
  const quitterLeMode = () => {
    setModeSelection(false);
    selection.vider();
  };
  // Le geste retour : arrête la file si elle tourne, sinon quitte le mode sélection.
  useFermeAuRetour(modeEffectif || fileApi.file !== null, () => {
    if (fileApi.file) fileApi.arreter();
    else quitterLeMode();
  });
  // TCK-2775 — la relance que l'adresse demande : le geste même de l'écran (feuille au téléphone,
  // dossier en mode relance au bureau), ou la file guidée.
  useOuvrirLaRelanceDemandee(relanceDemandee, onRelancePrise, agencyId, {
    ouvrir: (row) => {
      if (bureau) setDossier({ row, relancer: true, ouvert: true });
      else setARelancer({ row, ouverte: true });
    },
    demarrerLaFile: (rows) => fileApi.demarrer(rows),
  });
  const surcoucheOuverte = fileApi.file !== null || Boolean(aRelancer?.ouverte) || Boolean(dossier?.ouvert);
  useEffect(() => {
    if (!modeEffectif || surcoucheOuverte) return;
    const surTouche = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      setModeSelection(false);
      selection.vider();
    };
    document.addEventListener('keydown', surTouche);
    return () => document.removeEventListener('keydown', surTouche);
  }, [modeEffectif, surcoucheOuverte, selection]);

  const changerDeFiltres = (suivant: Partial<Filtres>) => {
    setFiltres((avant) => ({ ...avant, ...suivant }));
    setPageBureau(1);
    setPagesTelephone(1);
  };

  useLecturesDuServeur();
  const premiere = usePaymentsHistory(parametres(agencyId, actifs, bureau ? pageBureau : 1));
  // Les comptes ne dépendent pas de l'ordre : un changement de tri ne les relit pas.
  const comptes = useComptesDesTranches(agencyId, { ...actifs, tri: '-days_late' }, jeu);
  useAttendreLesLectures();

  // Les échéances affichées : la page du tableau, ou les pages 1 à n des cartes.
  const pagesAffichees = vue !== 'locataire' ? [] : bureau ? [pageBureau] : Array.from({ length: pagesTelephone }, (_, i) => i + 1);
  const affichees = useEcheancesAffichees(pagesAffichees.map((p) => paymentsQueryKeys.history(parametres(agencyId, actifs, p))));
  const nonAffiches = [...selection.lignes.keys()].filter((id) => !affichees.ids.has(id)).length;
  const montantDeLaSelection = direLesMontants(
    sommerParDevise([...selection.lignes.values()].map((row) => ({ currency: row.currency, montant: Number(l.du(row) ?? 0) })), premiere.data?.meta.totals?.currency),
    f.montantCourt,
  );
  const toutesCochees = affichees.ids.size > 0 && [...affichees.ids].every((id) => selection.coche(id));
  const relancerLaSelection = () => {
    // La ligne la plus fraîche quand elle est affichée (dernière relance, numéro) ; la file la fige.
    // Une échéance payée entre-temps reste dans la file, sautée et dite (« déjà payée ») : la barre dit
    // N, la file dit « sur N ».
    const fraiches = new Map(affichees.lignes().map((row) => [row.id, row]));
    fileApi.demarrer(ordreDeLaFile([...selection.lignes.values()].map((row) => fraiches.get(row.id) ?? row)));
  };
  const avecDesLignes = (premiere.data?.data.length ?? 0) > 0;
  const boutonDeMode =
    vue === 'locataire' && !bureau && (avecDesLignes || modeEffectif) ? (
      <button
        type="button"
        onClick={() => (modeEffectif ? quitterLeMode() : setModeSelection(true))}
        aria-label={modeEffectif ? undefined : t('lot.selectionnerAria')}
        className="inline-flex h-11 flex-none items-center rounded-full px-3 text-corps font-medium text-primary outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring"
      >
        {modeEffectif ? t('lot.annuler') : t('lot.selectionner')}
      </button>
    ) : undefined;

  return (
    <JamaisRelanceEnAlerte.Provider value={jamaisRelanceEnAlerte}>
      <div data-slot="impayes" className="space-y-0">
        {/* Au téléphone, « Sélectionner » / « Annuler » à droite de l'en-tête (à la place du « ⋯ » de la maquette). */}
        <DeclarerEnTete droite={boutonDeMode} />
        <ResumeDesImpayes agencyId={agencyId} className={resume === 'telephone' ? 'lg:hidden' : undefined} />
        {jeu === 'anciennete' ? (
          <BalanceAgee
            agencyId={agencyId}
            active={filtres.tranche}
            onChoisir={(cle) => {
              changerDeFiltres({ tranche: cle });
              setVue('locataire');
            }}
          />
        ) : null}

        <Tabs value={vue} onValueChange={(v) => setVue(v as 'locataire' | 'bailleur')}>
          <div className={cn('flex flex-col lg:flex-row lg:items-center lg:gap-2 lg:max-xl:flex-wrap', resume === 'telephone' ? 'max-lg:mt-4' : 'mt-4')}>
            <TabsList aria-label={t('vues.label')} size={bureau ? 'sm' : 'default'} className={bureau ? undefined : 'w-full'}>
              <TabsTrigger value="locataire">{t('vues.locataire')}</TabsTrigger>
              <TabsTrigger value="bailleur">{t('vues.bailleur')}</TabsTrigger>
            </TabsList>
            {vue === 'locataire' ? (
              <>
                <span className="mx-1 hidden h-5 w-px bg-border lg:block" aria-hidden="true" />
                <RangeeDePuces aria-label={t('tranches.label')} className="-mx-4 pt-3 pb-1.5 lg:mx-0 lg:p-0">
                  {JEUX_DE_TRANCHES[jeu].map((tr) => (
                    <PuceDeFiltre
                      key={tr.cle}
                      taille={bureau ? 'sm' : 'default'}
                      active={filtres.tranche === tr.cle}
                      compte={comptes.texte(tr.cle, bureau)}
                      onClick={() => changerDeFiltres({ tranche: tr.cle })}
                    >
                      {t(`tranches.${tr.cle}`)}
                    </PuceDeFiltre>
                  ))}
                </RangeeDePuces>
                {!bureau && boutonDeMode ? <span className="ml-auto max-md:hidden">{boutonDeMode}</span> : null}
                {bureau ? (
                  <div className="relative ml-auto w-[17.5rem] min-w-0">
                    <Search className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                    <Input
                      profil="recherche"
                      value={frappe}
                      onChange={(e) => {
                        setFrappe(e.target.value);
                        setPageBureau(1);
                      }}
                      placeholder={t('recherche')}
                      aria-label={t('recherche')}
                      className="pl-10.5"
                    />
                  </div>
                ) : null}
              </>
            ) : null}
          </div>

          <TabsContent value="locataire">
            {/* TCK-2868 — au bureau de Rapports, le sélecteur « Tous les bailleurs » dit déjà le filtre : pas de puce en double. */}
            {filtres.bailleur && !(bureau && triEtPdf) ? (
              <div className="mt-3 flex">
                <PuceDeFiltre active onClick={() => changerDeFiltres({ bailleur: null })} aria-label={t('bailleur.retirer', { nom: filtres.bailleur.nom })}>
                  {t('bailleur.filtre', { nom: filtres.bailleur.nom })}
                  <X className="size-3.5" aria-hidden="true" />
                </PuceDeFiltre>
              </div>
            ) : null}
            {bureau && triEtPdf ? (
              <BarreDuRapport
                agencyId={agencyId}
                total={premiere.data?.meta.total ?? null}
                tri={filtres.tri}
                onTri={(tri) => changerDeFiltres({ tri })}
                bailleur={filtres.bailleur}
                onBailleur={(bailleur) => changerDeFiltres({ bailleur })}
              />
            ) : null}
            {bureau && selection.n > 0 ? (
              <BarreDeSelection
                n={selection.n}
                montant={montantDeLaSelection}
                nonAffiches={nonAffiches}
                onRelancer={relancerLaSelection}
                onToutDeselectionner={selection.vider}
              />
            ) : null}
            {modeEffectif ? (
              <div className="mt-1">
                <TeteDeSelection
                  n={selection.n}
                  montant={montantDeLaSelection}
                  nonAffiches={nonAffiches}
                  toutesCochees={toutesCochees}
                  onToutSelectionner={() => selection.changer(affichees.lignes(), true)}
                  onRelancer={relancerLaSelection}
                />
              </div>
            ) : null}
            <QueryBoundary
              query={premiere}
              // Au téléphone : 6 px sous la rangée de puces (le halo de focus, 3 px, tient dans son `overflow-x-auto`) + le `gap-2` de `Tabs` = 14 px jusqu’à la 1re carte, comme la maquette.
              className={bureau ? 'mt-4' : undefined}
              loadingFallback={
                <div className="space-y-3" data-testid="impayes-chargement">
                  {[0, 1, 2].map((i) => (
                    <Skeleton key={i} className={bureau ? 'h-14 rounded-lg' : 'h-40 rounded-xl'} />
                  ))}
                </div>
              }
            >
              {(reponse) =>
                reponse.data.length === 0 ? (
                  <EmptyState
                    className="mt-4"
                    data-testid="impayes-vide"
                    icon={<CircleCheckBig className="size-8" aria-hidden="true" />}
                    title={filtres.tranche === 'tous' && !filtres.bailleur && !actifs.recherche ? t('vide.titre') : t('vide.titreFiltre')}
                    description={t('vide.description')}
                  />
                ) : bureau ? (
                  <div className="mt-4">
                    <TableDesImpayes
                      rows={reponse.data}
                      meta={reponse.meta}
                      totalDu={comptes.montantDe(filtres.tranche)}
                      onPage={setPageBureau}
                      onOuvrir={(row, relancer) => {
                        if (fileApi.file) return;
                        setDossier({ row, relancer, ouvert: true });
                      }}
                      selection={{ coche: selection.coche, changer: selection.changer, figee: fileApi.file !== null }}
                      enCours={fileApi.enCours?.id ?? null}
                      // TCK-2922 — le menu ⋯ de la rangée.
                      onEncaisser={fileApi.file ? undefined : setAEncaisser}
                    />
                  </div>
                ) : (
                  <ListeDeCartes
                    agencyId={agencyId}
                    premiere={reponse.data}
                    total={reponse.meta.total}
                    pages={pagesTelephone}
                    filtres={actifs}
                    onVoirPlus={() => setPagesTelephone((n) => n + 1)}
                    onRelancer={(row) => setARelancer({ row, ouverte: true })}
                    selection={modeEffectif ? selection : undefined}
                    groupes={groupes ? { jeu, de: comptes.de } : undefined}
                  />
                )
              }
            </QueryBoundary>
          </TabsContent>
          <TabsContent value="bailleur" className="pt-4">
            <OverduePaymentsTable
              regroupement="landlord"
              surBailleur={(bailleur) => {
                changerDeFiltres({ bailleur, tranche: 'tous' });
                setVue('locataire');
              }}
            />
          </TabsContent>
        </Tabs>

        {aRelancer ? (
          <FeuilleDeRelance
            row={aRelancer.row}
            ouverte={aRelancer.ouverte}
            onFermer={() => setARelancer((a) => (a ? { ...a, ouverte: false } : a))}
          />
        ) : null}
        {/* TCK-2922 — l'encaissement ouvert depuis le menu ⋯ : le même dialogue que le pied du dossier. */}
        {aEncaisser?.lease_id ? (
          <LeasePaymentDialog
            leaseId={aEncaisser.lease_id}
            open
            onOpenChange={(ouvert) => {
              if (!ouvert) setAEncaisser(null);
            }}
            paiementInitial={aEncaisser.id}
            personne={aEncaisser.payer?.name}
            bien={aEncaisser.property?.title}
            onEncaisse={(paymentId) => selection.retirer([paymentId])}
          />
        ) : null}
        {dossier ? (
          <PanneauDuDossier
            agencyId={agencyId}
            etat={dossier}
            onChanger={(suivant) => setDossier((d) => (d ? { ...d, ...suivant } : d))}
            // Une échéance encaissée quitte la sélection.
            onEncaisse={(paymentId) => selection.retirer([paymentId])}
          />
        ) : null}
        <FileDeRelance
          api={fileApi}
          onTerminer={(aGarder) => {
            selection.garder(aGarder);
            if (aGarder.length === 0) setModeSelection(false);
          }}
        />
      </div>
    </JamaisRelanceEnAlerte.Provider>
  );
}

/** « 33 715 000 F dus sur 16 échéances · cautions détenues : 235 035 000 F » — la balance âgée. */
export function useResumeDesImpayes(
  agencyId: number | undefined,
): { readonly total: string; readonly phrase: string; readonly sousTitre: string } | null {
  const t = useTranslations('admin.finances.impayes');
  const f = useFormatteurs();
  const aging = useAgingBalance(agencyId, 'tenant');
  const data = aging.data?.data;
  if (!data) return null;
  const total = direLesMontants(montantsDe(data.total, 'amount', data.currency), f.montantCourt);
  const valeurs = { count: data.total.count, cautions: direLesMontants(montantsDe(cautionsDetenues(data), 'amount', data.currency), f.montantCourt) };
  return {
    total,
    phrase: t('resume', valeurs),
    /** Le sous-titre de la page au bureau : le montant, puis la même phrase. */
    sousTitre: t('sousTitre', { ...valeurs, montant: total }),
  };
}

function ResumeDesImpayes({ agencyId, className }: { readonly agencyId: number | undefined; readonly className?: string }) {
  useLecturesDuServeur();
  const resume = useResumeDesImpayes(agencyId);
  useAttendreLesLectures();
  return (
    <div data-slot="resume-impayes" className={cn('pt-2', className)}>
      {resume ? (
        <>
          <p className="font-display text-affiche-28 leading-none font-semibold tracking-titre tabular-nums">{resume.total}</p>
          <p className="mt-2 text-sm text-muted-foreground">{resume.phrase}</p>
        </>
      ) : (
        <>
          <Skeleton className="h-[1.875rem] w-48" aria-hidden="true" />
          <Skeleton className="mt-2 h-4 w-64" aria-hidden="true" />
        </>
      )}
    </div>
  );
}

/**
 * Les comptes des pastilles : une requête `per_page=1` EN PARALLÈLE par tranche bornée du jeu (trois pour
 * « Argent », quatre pour l'ancienneté), qui lisent `meta.total` et `meta.totals.remaining_amount`. « Tous »
 * est leur somme : les tranches bornées partitionnent la règle. Une requête en échec : sa pastille n'a pas
 * de compte, rien d'autre ne casse.
 *
 * Quatre emplacements fixes (l'ordre des hooks ne change pas) ; celui qu'un jeu n'occupe pas ne lit rien.
 */

interface CompteDeTranche {
  readonly n: number;
  readonly montants: readonly MontantEnDevise[] | null;
}

function useComptesDesTranches(agencyId: number | undefined, filtres: Filtres, jeu: JeuDeTranches) {
  const f = useFormatteurs();
  const bornees = JEUX_DE_TRANCHES[jeu].filter((tr) => tr.cle !== 'tous');
  const lecture = (i: 0 | 1 | 2 | 3) => {
    const tr = bornees[i];
    return { ...parametres(agencyId, { ...filtres, tranche: tr?.cle ?? 'tous' }, 1, 1), include: undefined, enabled: tr !== undefined };
  };
  const q0 = usePaymentsHistory(lecture(0));
  const q1 = usePaymentsHistory(lecture(1));
  const q2 = usePaymentsHistory(lecture(2));
  const q3 = usePaymentsHistory(lecture(3));
  // TCK-3192 (P258.03) — le montant d'une tranche, devise par devise.
  const lu = (q: typeof q0): CompteDeTranche | null => {
    if (!q.data) return null;
    const { total, totals } = q.data.meta;
    return { n: total, montants: totals ? montantsDe(totals, 'remaining_amount', totals.currency) : null };
  };
  const devise = q0.data?.meta.totals?.currency;
  const parTranche: Partial<Record<CleDeTranche, CompteDeTranche | null>> = {};
  const lus = [q0, q1, q2, q3].slice(0, bornees.length).map(lu);
  bornees.forEach((tr, i) => {
    parTranche[tr.cle] = lus[i] ?? null;
  });
  if (lus.every((b) => b !== null)) {
    const montants = lus.map((b) => b!.montants);
    parTranche.tous = {
      n: lus.reduce((s, b) => s + b!.n, 0),
      montants: montants.every((m) => m !== null) ? sommerParDevise(montants.flat(), devise) : null,
    };
  }
  return {
    /** Le compte d'une pastille : « 4 » au téléphone, « 4 · 11,8 M F » au bureau (maquette). */
    texte: (cle: CleDeTranche, avecMontant: boolean) => {
      const c = parTranche[cle];
      if (!c) return undefined;
      // « Tous » ne porte que son compte (maquette) : son montant est déjà le titre de la page.
      return avecMontant && cle !== 'tous' && c.montants !== null && c.n > 0 ? `${f.nombre(c.n)} · ${direLesMontants(c.montants, f.montantAbrege)}` : f.nombre(c.n);
    },
    montantDe: (cle: CleDeTranche) => {
      const c = parTranche[cle];
      return c && c.montants !== null ? direLesMontants(c.montants, f.montantCourt) : null;
    },
    /** TCK-2868 — le compte et le montant d'une tranche (sous les filtres de l'écran), pour l'en-tête de son groupe. */
    de: (cle: CleDeTranche) => parTranche[cle] ?? null,
  };
}

/**
 * TCK-2868 — la barre de Rapports au bureau, au-dessus du tableau (maquette `app-rapports`, « Impayés (balance
 * âgée) ») : « N échéances en retard », « Tous les bailleurs » (les bailleurs de la balance âgée par bailleur,
 * le même filtre que la puce posée depuis « Par bailleur »), « Tri : montant dû » (`sort=-remaining_amount` ; le
 * retard par défaut) et « Balance âgée en PDF » (`GET /api/agencies/{agence}/finance/aging.pdf`, la lecture de l'écran, sous le
 * filtre de bailleur quand il est posé).
 */
function BarreDuRapport({
  agencyId,
  total,
  tri,
  onTri,
  bailleur,
  onBailleur,
}: {
  readonly agencyId: number | undefined;
  readonly total: number | null;
  readonly tri: Tri;
  readonly onTri: (tri: Tri) => void;
  readonly bailleur: Filtres['bailleur'];
  readonly onBailleur: (bailleur: Filtres['bailleur']) => void;
}) {
  const t = useTranslations('admin.finances.impayes');
  const items = TRIS.map((v) => ({ value: v, label: t(`tri.${v === '-remaining_amount' ? 'montant' : 'retard'}`) }));
  // Les bailleurs qui ont des impayés : la balance âgée par bailleur (lue aussi par l'onglet « Par bailleur »).
  useLecturesDuServeur();
  const parBailleur = useAgingBalance(agencyId, 'landlord');
  useAttendreLesLectures();
  const bailleurs = (parBailleur.data?.data.rows ?? []).flatMap((r) => (r.id !== null ? [{ id: r.id, nom: r.name ?? t('bailleur.sansNom') }] : []));
  const itemsBailleurs = [{ value: 'tous', label: t('bailleur.tous') }, ...bailleurs.map((b) => ({ value: String(b.id), label: b.nom }))];
  const bailleurId = bailleur?.id ?? null;
  const filtre = bailleurId !== null ? `?${new URLSearchParams({ 'filter[landlord_id]': String(bailleurId) }).toString()}` : '';
  return (
    <div className="mt-4 flex flex-wrap items-center gap-2" data-slot="barre-du-rapport">
      <h2 className="min-w-0 flex-1 text-corps font-semibold tabular-nums">{total !== null ? t('enRetard', { count: total }) : null}</h2>
      <Select
        value={bailleur ? String(bailleur.id) : 'tous'}
        onValueChange={(v) => {
          const choisi = bailleurs.find((b) => String(b.id) === v);
          onBailleur(choisi ?? (bailleur && String(bailleur.id) === v ? bailleur : null));
        }}
        items={bailleur && !bailleurs.some((b) => b.id === bailleur.id) ? [...itemsBailleurs, { value: String(bailleur.id), label: bailleur.nom }] : itemsBailleurs}
      >
        <SelectTrigger aria-label={t('bailleur.label')} className="w-auto min-w-44">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {itemsBailleurs.map((i) => (
            <SelectItem key={i.value} value={i.value}>
              {i.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={tri} onValueChange={(v) => onTri((v ?? tri) as Tri)} items={items}>
        <SelectTrigger aria-label={t('tri.label')} className="w-auto min-w-44">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((i) => (
            <SelectItem key={i.value} value={i.value}>
              {i.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {agencyId !== undefined ? (
        <BoutonTelechargement
          chemin={`${cheminApi`/api/agencies/${agencyId}/finance/aging.pdf`}${filtre}`}
          nomFichier={`balance-agee${bailleurId !== null ? `-${bailleurId}` : ''}.pdf`}
          variant="outline"
        >
          {t('balancePdf')}
        </BoutonTelechargement>
      ) : null}
    </div>
  );
}

/** TCK-2868 — la tranche bornée du jeu où tombe une échéance (par son retard). */
function trancheDeLaLigne(row: PaymentHistoryRow, jeu: JeuDeTranches): CleDeTranche | null {
  const jours = row.days_late ?? 0;
  return JEUX_DE_TRANCHES[jeu].find((tr) => tr.cle !== 'tous' && jours >= tr.min && (tr.max === undefined || jours <= tr.max))?.cle ?? null;
}

interface Groupes {
  readonly jeu: JeuDeTranches;
  readonly de: (cle: CleDeTranche) => CompteDeTranche | null;
}

/** TCK-2868 — l'en-tête d'un groupe au téléphone : « > 90 j · 2 échéances », et le montant de la tranche à droite. */
function EnTeteDeTranche({ cle, groupes }: { readonly cle: CleDeTranche; readonly groupes: Groupes }) {
  const t = useTranslations('admin.finances.impayes');
  const f = useFormatteurs();
  const c = groupes.de(cle);
  // Une bande à fond perdu (la gouttière de 16 px, comme la rangée de pastilles), comme la maquette.
  return (
    <h3 className="-mx-4 flex items-baseline justify-between gap-3 bg-muted/50 px-4 py-2 text-ui" data-slot="en-tete-de-tranche" data-tranche={cle}>
      <span className="min-w-0 truncate font-semibold">
        {t(`tranches.${cle}`)}
        {c ? ` · ${t('anciennete.echeances', { count: c.n })}` : null}
      </span>
      {c && c.montants !== null ? <span className="flex-none tabular-nums text-muted-foreground">{direLesMontants(c.montants, f.montantCourt)}</span> : null}
    </h3>
  );
}

/** Les cartes d'une page, chacune précédée de l'en-tête de sa tranche quand elle en ouvre une (`precedente` : la tranche d'avant). */
function cartesGroupees(
  rows: readonly PaymentHistoryRow[],
  rendre: (row: PaymentHistoryRow) => ReactNode,
  groupes: Groupes | undefined,
  precedente: CleDeTranche | null,
): ReactNode[] {
  let avant = precedente;
  return rows.flatMap((row) => {
    const carte = rendre(row);
    if (!groupes) return [carte];
    const cle = trancheDeLaLigne(row, groupes.jeu);
    if (cle === null || cle === avant) return [carte];
    avant = cle;
    return [<EnTeteDeTranche key={`tranche-${cle}`} cle={cle} groupes={groupes} />, carte];
  });
}

/** Le téléphone : la première page, puis une page de plus à chaque « Voir plus ». */
function ListeDeCartes({
  agencyId,
  premiere,
  total,
  pages,
  filtres,
  onVoirPlus,
  onRelancer,
  selection,
  groupes,
}: {
  readonly agencyId: number | undefined;
  readonly premiere: readonly PaymentHistoryRow[];
  readonly total: number;
  readonly pages: number;
  readonly filtres: Filtres;
  readonly onVoirPlus: () => void;
  readonly onRelancer: (row: PaymentHistoryRow) => void;
  readonly selection?: SelectionDesImpayes;
  readonly groupes?: Groupes;
}) {
  const t = useTranslations('admin.finances.impayes');
  const affichees = Math.min(total, pages * IMPAYES_PAR_PAGE);
  return (
    <div className="space-y-3 pb-8" data-slot="liste-impayes">
      {cartesGroupees(
        premiere,
        (row) => <CarteDImpaye key={`${row.source}-${row.id}`} row={row} onRelancer={onRelancer} selection={caseDe(selection, row)} />,
        groupes,
        null,
      )}
      {Array.from({ length: pages - 1 }, (_, i) => (
        <PageDeCartes key={i + 2} agencyId={agencyId} page={i + 2} filtres={filtres} onRelancer={onRelancer} selection={selection} groupes={groupes} />
      ))}
      {affichees < total ? (
        <button
          type="button"
          onClick={onVoirPlus}
          className="flex h-11 w-full items-center justify-center rounded-md text-sm font-medium text-primary outline-none focus-visible:ring-3 focus-visible:ring-ring"
        >
          {t('voirPlus', { count: total - affichees })}
        </button>
      ) : null}
    </div>
  );
}

function PageDeCartes({
  agencyId,
  page,
  filtres,
  onRelancer,
  selection,
  groupes,
}: {
  readonly agencyId: number | undefined;
  readonly page: number;
  readonly filtres: Filtres;
  readonly onRelancer: (row: PaymentHistoryRow) => void;
  readonly selection?: SelectionDesImpayes;
  readonly groupes?: Groupes;
}) {
  const requete = usePaymentsHistory(parametres(agencyId, filtres, page));
  // TCK-2868 — la page d'avant (déjà en cache) dit la tranche de sa dernière échéance : pas de second en-tête au raccord.
  const avant = usePaymentsHistory({ ...parametres(agencyId, filtres, page - 1), enabled: groupes !== undefined });
  if (requete.isPending) return <Skeleton className="h-40 rounded-xl" aria-hidden="true" />;
  const derniere = avant.data?.data.at(-1);
  return (
    <>
      {cartesGroupees(
        requete.data?.data ?? [],
        (row) => <CarteDImpaye key={`${row.source}-${row.id}`} row={row} onRelancer={onRelancer} selection={caseDe(selection, row)} />,
        groupes,
        groupes && derniere ? trancheDeLaLigne(derniere, groupes.jeu) : null,
      )}
    </>
  );
}

/** La case d'une carte en mode sélection. */
function caseDe(selection: SelectionDesImpayes | undefined, row: PaymentHistoryRow) {
  return selection ? { cochee: selection.coche(row.id), onCocher: (cochee: boolean) => selection.changer([row], cochee) } : undefined;
}

/**
 * Téléphone : la feuille « Relancer {nom} » — montant, période et retard, message, lien, « Ouvrir WhatsApp ».
 *
 * TCK-2778 — `penalite` : la pénalité de retard SEULE d'un loyer payé (« Baux à traiter »). La feuille
 * dit son montant et « Pénalité de retard » au lieu du retard du loyer ; le lien n'existe que si
 * `lienPermis` (`late_fee_link_allowed`).
 */
export function FeuilleDeRelance({
  row,
  ouverte,
  onFermer,
  penalite = null,
}: {
  readonly row: PaymentHistoryRow;
  readonly ouverte: boolean;
  readonly onFermer: () => void;
  readonly penalite?: RelanceDePenalite | null;
}) {
  const t = useTranslations('admin.finances.impayes');
  const l = useLectureDImpaye();
  const f = useFormatteurs();
  const relance = useRelanceDUnImpaye(row, ouverte, { penalite });
  const raisonId = useId();
  return (
    <FeuilleDuBas
      open={ouverte}
      onOpenChange={(suivant) => {
        if (!suivant) onFermer();
      }}
      titre={t('relancer.titre', { nom: l.nom(row) })}
      pied={<OuvrirWhatsApp relance={relance} raisonId={relance.etatDuLien === 'refuse' ? raisonId : undefined} onOuvert={onFermer} className="w-full" />}
    >
      {penalite ? (
        <p className="text-sm text-muted-foreground" data-slot="en-tete-penalite">
          <span className="font-semibold text-foreground tabular-nums">{f.montantCourt(row.late_fee_outstanding ?? 0, row.currency)}</span> ·{' '}
          {t('relancer.enTetePenalite')} · {l.periode(row)}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">
          <span className="font-semibold text-foreground tabular-nums">{l.montantDu(row)}</span> · {l.periode(row)} ·{' '}
          {t('relancer.retard', { count: row.days_late ?? 0 })}
        </p>
      )}
      <div className="mt-4">
        <ComposerLaRelance row={row} relance={relance} />
      </div>
      {relance.etatDuLien === 'refuse' ? (
        <span id={raisonId} className="sr-only">
          {t('relancer.lienRefuse')}
        </span>
      ) : null}
    </FeuilleDuBas>
  );
}

/**
 * Bureau : le panneau « dossier de l'impayé ». Pied : « Appeler », « Encaisser un paiement »,
 * « Relancer » — qui fait place à « Ouvrir WhatsApp » et compose la relance dans le dossier.
 * Une échéance payée n'a ni « Relancer » ni relance (AC2).
 */
function PanneauDuDossier({
  agencyId,
  etat,
  onChanger,
  onEncaisse,
}: {
  readonly agencyId: number | undefined;
  readonly etat: { readonly row: PaymentHistoryRow; readonly relancer: boolean; readonly ouvert: boolean };
  readonly onChanger: (suivant: Partial<{ row: PaymentHistoryRow; relancer: boolean; ouvert: boolean }>) => void;
  readonly onEncaisse?: (paymentId: number) => void;
}) {
  const t = useTranslations('admin.finances.impayes');
  const l = useLectureDImpaye();
  const noter = useNoterLaRelance();
  const { row } = etat;
  const payee = row.status === 'paid';
  const relance = useRelanceDUnImpaye(row, etat.ouvert && !payee);
  const [encaisser, setEncaisser] = useState(false);
  const telephone = row.payer?.phone ?? null;
  const raisonId = useId();

  const pied = (
    <>
      {isReachable(telephone) ? (
        <a
          href={telHref(telephone)}
          onClick={() => {
            if (!payee) noter.mutate({ paymentId: row.id, channel: 'call' });
          }}
          className={cn(buttonVariants({ variant: 'outline' }), 'gap-1.5')}
        >
          <Phone className="size-4" aria-hidden="true" />
          {t('gestes.appeler')}
        </a>
      ) : null}
      {payee || !row.lease_id ? null : (
        <Button type="button" variant="outline" onClick={() => setEncaisser(true)}>
          {t('gestes.encaisser')}
        </Button>
      )}
      {payee ? null : etat.relancer ? (
        <OuvrirWhatsApp
          relance={relance}
          raisonId={!relance.joignable || relance.etatDuLien === 'refuse' ? raisonId : undefined}
          onOuvert={() => onChanger({ relancer: false })}
          className="h-controle px-3.5 text-sm"
        />
      ) : (
        <Button
          type="button"
          disabled={!relance.joignable}
          aria-describedby={relance.joignable ? undefined : raisonId}
          onClick={() => onChanger({ relancer: true })}
          className="gap-1.5 border-transparent bg-success font-semibold text-success-foreground hover:bg-success/90"
        >
          <IconeWhatsApp className="size-4 lg:size-4" />
          {t('gestes.relancer')}
        </Button>
      )}
    </>
  );

  return (
    <>
      <PanneauDroit
        open={etat.ouvert}
        onOpenChange={(suivant) => onChanger({ ouvert: suivant, ...(suivant ? {} : { relancer: false }) })}
        titre={l.nom(row)}
        pied={pied}
      >
        <DossierDImpaye
          agencyId={agencyId}
          row={row}
          url={relance.url}
          creerLeLien={relance.creerLeLien}
          milieu={
            etat.relancer && !payee ? (
              <div className="mt-5">
                <ComposerLaRelance row={row} relance={relance} />
              </div>
            ) : null
          }
        />
        {!relance.joignable || relance.etatDuLien === 'refuse' ? (
          <p id={raisonId} className="mt-4 text-ui text-muted-foreground">
            {relance.joignable ? t('relancer.lienRefuse') : t('sansTelephone')}
          </p>
        ) : null}
      </PanneauDroit>
      {encaisser && row.lease_id ? (
        <LeasePaymentDialog
          leaseId={row.lease_id}
          open={encaisser}
          onOpenChange={setEncaisser}
          paiementInitial={row.id}
          personne={row.payer?.name}
          bien={row.property?.title}
          onEncaisse={(paymentId) => {
            onEncaisse?.(paymentId);
            if (paymentId === row.id) onChanger({ row: { ...row, status: 'paid' }, relancer: false });
          }}
        />
      ) : null}
    </>
  );
}
