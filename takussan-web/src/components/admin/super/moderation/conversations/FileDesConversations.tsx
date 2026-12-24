'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { ChevronLeft, ChevronRight, CircleCheckBig, MessageSquareWarning } from 'lucide-react';

import { AgencyCombobox } from '@/components/admin/super/AgencyCombobox';
import { EtatDeLecture, PageDeConsole, SousNavigation, usePeutAgir } from '@/components/admin/super/briques';
import { EmptyState } from '@/components/feedback';
import { Skeleton } from '@/components/ui/skeleton';
import { PuceDeFiltre } from '@/components/ui/puce-de-filtre';
import type { ApiError } from '@/lib/api';
import { appelBff } from '@/lib/bff';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import {
  clesDesConversationsSignalees,
  fetchFilsSignales,
  filtresDesFilsDepuisUrl,
  MOTIFS_DE_SIGNALEMENT,
  type FilSignale,
  type FilsSignalesResponse,
} from '@/lib/queries/conversation-reports';
import type { FileDeModerationResponse } from '@/lib/queries/moderation-dossiers';
import { cn } from '@/lib/utils';

import { ListeCompacte } from '../FiltresDeModeration';
import { libelleDAge } from '../libelles';
import { Pastille } from '../pieces';
import { useCompteDeLOnglet } from './compte-de-l-onglet';
import { DossierDuFil, EncadreDuContenu } from './DossierDuFil';
import {
  libelleDeLIssue,
  libelleDuMotif,
  minutesDepuis,
  motifDuFil,
  ONGLET_CONVERSATIONS,
  sujetDuFil,
  tonDuMotif,
} from './libelles';
import { MarquerTraite } from './MarquerTraite';

const ONGLET_BIENS = '/super-admin/moderation';
const ONGLET_AVIS = '/super-admin/moderation/avis';
const TOUS = '__tous__';

/** Les comptes des deux autres onglets (`meta.counts` de la file), une page d'un dossier. */
async function fetchComptesDeLaModeration() {
  const reponse = await appelBff<FileDeModerationResponse>('/api/super-admin/moderation/dossiers?filter[type]=property&sort=oldest&page=1&per_page=1');
  return reponse.meta?.counts ?? null;
}

/** Les colonnes de la maquette (fil, motif, agence, âge), partagées par l'en-tête et la ligne ; carte de 88 px au téléphone. */
// Sous 34rem de liste (1280 px, dossier ouvert), la colonne « Agence » se retire, comme dans la maquette.
const GRILLE =
  'grid min-w-0 flex-1 items-center gap-x-3 gap-y-1.5 text-left [grid-template-columns:auto_minmax(0,1fr)] md:[grid-template-columns:minmax(0,1.7fr)_6.75rem_3.25rem] md:@[34rem]:[grid-template-columns:minmax(0,1.7fr)_6.75rem_minmax(0,1fr)_3.25rem]';
const COLONNE_AGENCE = 'md:hidden md:@[34rem]:block';

type Annonce = { readonly ton: 'succes' | 'info'; readonly texte: string };

/**
 * TCK-3059 (audit 11 § 1, décision 2 ajustée, ADR-0142 § 5) — **l'onglet Conversations de la modération**, au
 * `super_admin` seul : les fils signalés, un par ligne (motif, fil, agence, signalements, âge), la bascule « à traiter
 * · traités », le filtre par motif et par agence, et le dossier du fil à côté (même gabarit que Biens et Avis,
 * TCK-3052) ; « Marquer traité » déclare l'issue.
 *
 * ⚠️ **Jamais le contenu des messages** : la page ne lit que `admin/conversation-reports` (et les comptes des onglets),
 * aucune route de messagerie — gardé par `moderation-conversations-non-fuite.test.tsx`.
 */
export function FileDesConversations() {
  const t = useTranslations('superAdmin.moderation.conversations');
  const tModeration = useTranslations('superAdmin.moderation');
  const tPage = useTranslations('superAdmin.pages.moderation');
  const router = useRouter();
  const chemin = usePathname();
  const searchParams = useSearchParams();
  const peutDecider = usePeutAgir(GESTE_SUPER_ADMIN);

  const filtres = filtresDesFilsDepuisUrl(searchParams ?? new URLSearchParams());
  const filOuvert = Number.parseInt(searchParams?.get('fil') ?? '', 10);
  const nomme = Number.isFinite(filOuvert) ? filOuvert : null;

  const [aMarquer, setAMarquer] = useState<FilSignale | null>(null);
  const [annonce, setAnnonce] = useState<Annonce | null>(null);

  const lecture = useQuery<FilsSignalesResponse, ApiError>({
    queryKey: clesDesConversationsSignalees.liste(filtres),
    queryFn: () => fetchFilsSignales(filtres),
    staleTime: 15_000,
    enabled: peutDecider,
  });
  const comptesDeLaModeration = useQuery({
    queryKey: ['super-admin', 'moderation', 'comptes-des-onglets'] as const,
    queryFn: fetchComptesDeLaModeration,
    staleTime: 30_000,
    enabled: peutDecider,
  });
  const filsATraiter = useCompteDeLOnglet(ONGLET_CONVERSATIONS);

  const fils = lecture.data?.data ?? [];
  const meta = lecture.data?.meta;
  const lueA = lecture.dataUpdatedAt;
  const indexNomme = nomme !== null ? fils.findIndex((f) => f.conversation.id === nomme) : -1;
  // Dès `xl`, sans fil nommé, le premier est ouvert ; un fil nommé ne retombe jamais sur un autre.
  const indexAffiche = nomme !== null ? indexNomme : fils.length > 0 ? 0 : -1;
  const affiche = indexAffiche >= 0 ? fils[indexAffiche] : null;

  const versUrl = (changer: (p: URLSearchParams) => void) => {
    const suite = new URLSearchParams(searchParams?.toString() ?? '');
    changer(suite);
    const qs = suite.toString();
    return qs ? `?${qs}` : '';
  };
  // Changer de fil ne relit rien sur le serveur : l'historique natif (comme TCK-3052).
  const remplacer = (requete: string) => window.history.replaceState(null, '', `${chemin}${requete}`);
  // CONF-3 (a-10, a-11) — au téléphone, le fil ouvert DEPUIS LA LISTE est une entrée d'historique, comme le dossier de
  // TCK-3052 : la flèche de la barre de la coque (`DeclarerEnTete forme="detail"`) et le retour du système rendent la liste.
  const empile = useRef(false);
  useEffect(() => {
    if (nomme === null) empile.current = false;
  }, [nomme]);
  const ouvrir = (id: number, empiler = false) => {
    const requete = versUrl((p) => p.set('fil', String(id)));
    if (empiler && nomme === null && typeof window !== 'undefined' && window.matchMedia('(width < 48rem)').matches) {
      empile.current = true;
      window.history.pushState(null, '', `${chemin}${requete}`);
    } else remplacer(requete);
  };
  const fermer = () => {
    if (empile.current) {
      empile.current = false;
      window.history.back();
      return;
    }
    remplacer(versUrl((p) => p.delete('fil')));
  };
  const poser = (cle: string, valeur: string | null) =>
    router.replace(
      versUrl((p) => {
        if (valeur === null || valeur === TOUS) p.delete(cle);
        else p.set(cle, valeur);
        p.delete('page');
        p.delete('fil');
      }) || '?',
    );
  const changerDePage = (page: number) =>
    router.replace(
      versUrl((p) => {
        p.set('page', String(page));
        p.delete('fil');
      }),
    );

  const pastille = (n: number | undefined, actif: boolean) =>
    n === undefined || n === 0 ? null : (
      <span
        className={cn(
          'inline-flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full px-1.5 text-[0.6875rem] font-semibold tabular-nums leading-none',
          actif ? 'bg-primary text-primary-foreground' : 'bg-primary/12 text-primary-deep',
        )}
      >
        {n}
      </span>
    );
  const comptes = comptesDeLaModeration.data;
  const ouverts = meta?.counts?.open ?? filsATraiter;
  const traites = meta?.counts?.handled;
  const pastilles = {
    [ONGLET_BIENS]: pastille(comptes?.property, false),
    [ONGLET_AVIS]: pastille(comptes?.review, false),
    [ONGLET_CONVERSATIONS]: pastille(ouverts, true),
  };

  const apresDecision = (fil: FilSignale) => {
    setAMarquer(null);
    setAnnonce({
      ton: 'succes',
      texte: t('resultat', { sujet: sujetDuFil(t, fil), issue: libelleDeLIssue(t, fil.handled?.outcome ?? null) }),
    });
    const suivant = fils[indexAffiche + 1] ?? null;
    if (suivant && nomme !== null) ouvrir(suivant.conversation.id);
    else fermer();
  };
  const dejaTraite = () => {
    setAMarquer(null);
    setAnnonce({ ton: 'info', texte: t('dejaTraite') });
  };

  const total = meta?.total ?? 0;
  const debut = filtres.etat === 'open';
  const ecranDuDossier = nomme !== null;
  const titreDeLaListe = debut ? t('filsATraiter', { n: total }) : t('filsTraites', { n: total });

  const bascule = (
    <>
      <PuceDeFiltre taille="sm" active={debut} onClick={() => poser('filter[status]', null)}>
        {t('bascule.open')} <span className="tabular-nums opacity-70">{ouverts ?? ''}</span>
      </PuceDeFiltre>
      <PuceDeFiltre taille="sm" active={!debut} onClick={() => poser('filter[status]', 'handled')}>
        {t('bascule.handled')} <span className="tabular-nums opacity-70">{traites ?? ''}</span>
      </PuceDeFiltre>
    </>
  );

  const etatVide = (
    <div className="space-y-4">
      <EncadreDuContenu />
      <EmptyState
        icon={<MessageSquareWarning className="size-6 text-muted-foreground" aria-hidden="true" />}
        title={debut ? t('vide.titre') : t('vide.titreTraites')}
        description={debut ? t('vide.detail') : undefined}
        data-testid="conversations-vide"
      />
    </div>
  );

  return (
    <PageDeConsole
      title={tPage('title')}
      description={tPage('subtitle')}
      sousNavigation={<SousNavigation pastilles={pastilles} />}
      className="space-y-4"
    >
      {/* Téléphone : l'encadré au-dessus de la file ; vide, il est dans l'état vide (maquette « Conversations vide »). */}
      {fils.length > 0 ? (
        <div className="space-y-2.5 md:hidden">
          <EncadreDuContenu compact />
        </div>
      ) : null}

      <div
        className="flex items-center gap-2 max-md:-mx-4 max-md:overflow-x-auto max-md:px-4 max-md:[scrollbar-width:none] md:flex-wrap"
        data-testid="conversations-filtres"
      >
        {bascule}
        <span className="contents max-md:hidden">
          <ListeCompacte
            libelle={t('filtres.motif')}
            valeur={filtres.motif ?? TOUS}
            options={[{ value: TOUS, label: t('filtres.tous') }, ...MOTIFS_DE_SIGNALEMENT.map((m) => ({ value: m, label: libelleDuMotif(t, m) }))]}
            onChange={(v) => poser('filter[reason]', v)}
          />
          <AgencyCombobox
            compacte
            value={filtres.agence ? String(filtres.agence) : ''}
            onChange={(suite) => poser('filter[agency_id]', suite || null)}
            label={t('filtres.agence')}
          />
        </span>
      </div>

      {annonce ? (
        <p role="status" className="flex items-center gap-2 text-[0.8125rem] text-foreground" data-testid="conversations-annonce">
          <CircleCheckBig className={cn('size-4 flex-none', annonce.ton === 'succes' ? 'text-success' : 'text-muted-foreground')} aria-hidden="true" />
          {annonce.texte}
        </p>
      ) : null}

      {lecture.isPending ? (
        <div className="flex gap-4" data-testid="conversations-chargement">
          <div className="min-w-0 flex-1 space-y-2 max-md:space-y-2.5">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-10 max-md:h-[5.5rem] max-md:rounded-xl" aria-hidden="true" />
            ))}
          </div>
          <Skeleton className="h-[26rem] w-[30rem] flex-none rounded-xl max-xl:hidden" aria-hidden="true" />
        </div>
      ) : (
        <EtatDeLecture
          chargement={false}
          erreur={lecture.error}
          donnee={lecture.data}
          onRetry={() => void lecture.refetch()}
          quoi="liste"
          vide={fils.length === 0 && (meta?.current_page ?? 1) === 1}
          etatVide={etatVide}
        >
          <div className="md:flex md:min-h-0 md:overflow-clip md:rounded-xl md:border md:border-border md:bg-card max-md:-mx-4">
            <div className="@container flex min-w-0 flex-1 flex-col" data-testid="conversations-liste">
              <div className="flex h-10 flex-none items-center gap-3 border-b border-border px-4 text-detail font-medium text-muted-foreground max-md:hidden">
                <div className={GRILLE} aria-hidden="true">
                  <span className="col-span-2 md:col-span-1">{t('colonnes.fil')}</span>
                  <span>{t('colonnes.motif')}</span>
                  <span className={COLONNE_AGENCE}>{t('colonnes.agence')}</span>
                  <span className="col-span-2 text-right md:col-span-1">{t('colonnes.age')}</span>
                </div>
              </div>
              <ul aria-label={t('aria')} className="max-md:space-y-2.5 max-md:px-4 max-md:pb-4">
                {fils.map((fil, i) => {
                  const estChoisi = i === indexAffiche;
                  const motif = motifDuFil(fil);
                  const sujet = sujetDuFil(t, fil);
                  const agence = fil.conversation.agency?.name ?? t('sansAgence');
                  const signalant = fil.reports[0]?.reporter?.name;
                  return (
                    <li
                      key={fil.conversation.id}
                      data-testid={`fil-${fil.conversation.id}`}
                      data-choisi={estChoisi || undefined}
                      className={cn(
                        'relative flex items-center gap-3 px-4 text-ui',
                        'md:h-10 md:border-b md:border-border',
                        'max-md:h-[5.5rem] max-md:rounded-xl max-md:border max-md:border-border max-md:bg-card',
                        estChoisi && 'md:bg-primary/[0.07] md:font-semibold md:before:absolute md:before:inset-y-0 md:before:left-0 md:before:w-[3px] md:before:bg-primary',
                        fil.status === 'handled' && 'text-muted-foreground max-md:opacity-65',
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => ouvrir(fil.conversation.id, true)}
                        aria-current={estChoisi ? 'true' : undefined}
                        className={cn(GRILLE, 'h-full rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:content-center')}
                      >
                        <span className="col-span-2 flex min-w-0 items-center gap-2 max-md:text-[0.9375rem] max-md:font-semibold md:col-span-1">
                          <span className="min-w-0 truncate">{sujet}</span>
                          {fil.reports_count > 1 ? (
                            <span className="flex-none text-[0.6875rem] font-semibold text-destructive max-md:hidden">×{fil.reports_count}</span>
                          ) : null}
                        </span>
                        <span>
                          {fil.status === 'handled' ? (
                            <Pastille ton="succes">
                              {t('traite', { issue: libelleDeLIssue(t, fil.handled?.outcome ?? null) })}
                            </Pastille>
                          ) : (
                            <Pastille ton={tonDuMotif(motif)}>{libelleDuMotif(t, motif)}</Pastille>
                          )}
                        </span>
                        <span className={cn('min-w-0 truncate text-muted-foreground max-md:text-[0.8125rem]', 'max-md:block', COLONNE_AGENCE)}>
                          <span className="md:hidden">
                            {[agence, fil.reports_count > 1 ? t('nSignalements', { n: fil.reports_count }) : signalant ? t('signalePar', { name: signalant }) : null]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                          <span className="max-md:hidden">{agence}</span>
                        </span>
                        <span className="col-span-2 tabular-nums text-muted-foreground max-md:text-xs md:col-span-1 md:text-right">
                          <span className="md:hidden">{t('ilYA', { age: libelleDAge(minutesDepuis(fil.latest_at, lueA), tModeration, 'long') })}</span>
                          <span className="max-md:hidden">{libelleDAge(minutesDepuis(fil.latest_at, lueA), tModeration)}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <div className="flex h-10 flex-none items-center gap-2 px-4 text-detail text-muted-foreground">
                <span className="flex-1 tabular-nums" data-testid="conversations-pagination">{titreDeLaListe}</span>
                {debut && (traites ?? 0) > 0 ? (
                  <button type="button" className="font-medium text-primary hover:underline md:hidden" onClick={() => poser('filter[status]', 'handled')}>
                    {t('voirLesTraites', { n: traites ?? 0 })}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="inline-flex size-8 items-center justify-center rounded-md hover:bg-muted disabled:opacity-40 max-md:size-11"
                  aria-label={tModeration('liste.pagePrecedente')}
                  disabled={(meta?.current_page ?? 1) <= 1}
                  onClick={() => changerDePage((meta?.current_page ?? 1) - 1)}
                >
                  <ChevronLeft className="size-4 stroke-2" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="inline-flex size-8 items-center justify-center rounded-md hover:bg-muted disabled:opacity-40 max-md:size-11"
                  aria-label={tModeration('liste.pageSuivante')}
                  disabled={(meta?.current_page ?? 1) >= (meta?.last_page ?? 1)}
                  onClick={() => changerDePage((meta?.current_page ?? 1) + 1)}
                >
                  <ChevronRight className="size-4 stroke-2" aria-hidden="true" />
                </button>
              </div>
            </div>
            {affiche ? (
              <aside
                aria-label={t('dossierAria')}
                className={cn(
                  'flex-col bg-card',
                  // Dès 1280 : à côté de la liste, 480 px (densité ×0,9 comprise : `rem`) — le gabarit de TCK-3052.
                  'xl:sticky xl:top-0 xl:z-auto xl:flex xl:max-h-dvh xl:w-[30rem] xl:flex-none xl:self-start xl:border-l xl:border-border xl:shadow-none',
                  // De 768 à 1279 : panneau superposé à droite ; au téléphone : plein écran.
                  ecranDuDossier ? 'fixed inset-0 z-50 flex md:left-auto md:w-[30rem] md:border-l md:border-border md:shadow-panneau' : 'hidden',
                  // Au téléphone, le fil laisse la barre de la coque (liseré et en-tête) : elle porte « ← » et « Fil signalé ».
                  ecranDuDossier && 'max-md:top-15',
                )}
              >
                <DossierDuFil
                  key={affiche.conversation.id}
                  fil={affiche}
                  lueA={lueA}
                  position={{ n: indexAffiche + 1, total }}
                  onPrecedent={indexAffiche > 0 ? () => ouvrir(fils[indexAffiche - 1].conversation.id) : undefined}
                  onSuivant={indexAffiche < fils.length - 1 ? () => ouvrir(fils[indexAffiche + 1].conversation.id) : undefined}
                  onFermer={fermer}
                  repliDuTelephone={ecranDuDossier ? `${chemin}${versUrl((p) => p.delete('fil'))}` : undefined}
                  onMarquer={() => setAMarquer(affiche)}
                />
              </aside>
            ) : nomme !== null ? (
              <aside className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-card p-6 text-center md:left-auto md:w-[30rem] xl:static xl:w-[30rem] xl:border-l xl:border-border" data-testid="conversations-introuvable">
                <p className="text-sm text-muted-foreground">{t('introuvable')}</p>
                <button type="button" onClick={fermer} className="inline-flex h-11 items-center text-sm font-medium text-primary hover:underline">
                  {tModeration('dossier.retourALaFile')}
                </button>
              </aside>
            ) : null}
          </div>
        </EtatDeLecture>
      )}

      {aMarquer ? <MarquerTraite fil={aMarquer} onFermer={() => setAMarquer(null)} onTraite={apresDecision} onDejaTraite={dejaTraite} /> : null}
    </PageDeConsole>
  );
}
