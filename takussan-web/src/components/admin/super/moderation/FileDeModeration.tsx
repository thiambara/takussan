'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { CircleCheckBig, Info, Layers, ShieldCheck, TriangleAlert } from 'lucide-react';

import { EtatDeLecture, PageDeConsole, SousNavigation, usePeutAgir } from '@/components/admin/super/briques';
import { EmptyState } from '@/components/feedback';
import { Skeleton } from '@/components/ui/skeleton';
import type { ApiError } from '@/lib/api';
import type { ModerationReasonCode } from '@/lib/moderation-reasons';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import {
  cleDeLaFile,
  fetchFileDeModeration,
  filtresDepuisUrl,
  PAR_PAGE_DE_MODERATION,
  type FileDeModerationResponse,
  type OngletDeModeration,
} from '@/lib/queries/moderation-dossiers';
import { cn } from '@/lib/utils';

import { CopierLeLien, DossierDeModeration, type DecisionRendue } from './DossierDeModeration';
import { FiltresDeModeration } from './FiltresDeModeration';
import { libelleDAge, toucheIgnoree } from './libelles';
import { ListeDeModeration } from './ListeDeModeration';
import { ONGLET_CONVERSATIONS } from './conversations/libelles'; // TCK-3059
import { useCompteDeLOnglet } from './conversations/compte-de-l-onglet'; // TCK-3059
import { BarreDuLot, BilanDuLotPanneau, IssueReussie, type BilanDuLot } from './LotDeModeration';

const ONGLET_BIENS = '/super-admin/moderation';
const ONGLET_AVIS = '/super-admin/moderation/avis';

/** Le téléphone (`< 48rem`), lu à l'instant du geste : la file ne se re-rend pas sur un changement de largeur. */
function auTelephone(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(width < 48rem)').matches;
}

/**
 * TCK-3052 (audit 11, chantier A, décision 1a) — **la page Modération** : onglets à compte (Biens · Avis, « un onglet =
 * une route »), filtres en une rangée et l'avertissement « N éléments attendent depuis plus de 7 jours »
 * (`meta.overdue` : la file, pas la page), puis la liste de 40 px et le dossier de 480 px côte à côte dès 1280.
 *
 * Le dossier ouvert vit dans l'URL (`?dossier=<clé>`) : partageable (« Copier le lien »), suivi par l'historique. Dès
 * `xl`, sans dossier nommé, le premier de la page est ouvert ; de 768 à 1279, le dossier s'ouvre en panneau
 * superposé à droite ; au téléphone, en plein écran (`?une=1` : le mode « une à la fois », décision puis suivant).
 *
 * Le clavier (super-admin seul) : ↑ ↓ changent de dossier ; `A`, `M`, `C` décident (dans le dossier).
 */
export function FileDeModeration({ onglet }: { readonly onglet: OngletDeModeration }) {
  const t = useTranslations('superAdmin.moderation');
  const tPage = useTranslations('superAdmin.pages.moderation');
  const router = useRouter();
  const chemin = usePathname();
  const searchParams = useSearchParams();
  const peutDecider = usePeutAgir(GESTE_SUPER_ADMIN);
  // TCK-3059 — le compte de l'onglet « Conversations » : lu seulement si le niveau porte son geste (inventaire).
  const filsATraiter = useCompteDeLOnglet(ONGLET_CONVERSATIONS);

  const filtres = filtresDepuisUrl(onglet, searchParams ?? new URLSearchParams());
  // TCK-3674 — sous « Masqué », chaque avis se republie avec SON motif : pas de lot.
  const masques = filtres.etat === 'hidden';
  const cleOuverte = searchParams?.get('dossier') ?? null;
  const uneALaFois = searchParams?.get('une') === '1';

  const [code, setCode] = useState<ModerationReasonCode | ''>('');
  // TCK-3811 (P331.10) — la précision, par dossier : elle ne voyage pas, mais se retrouve au retour. Décidé, il l'oublie.
  const [precisions, setPrecisions] = useState<Readonly<Record<string, string>>>({});
  const oublierLesPrecisions = (cles: readonly string[]) =>
    setPrecisions((avant) => Object.fromEntries(Object.entries(avant).filter(([cle]) => !cles.includes(cle))));
  const [cochees, setCochees] = useState<ReadonlySet<string>>(new Set());
  const [bilan, setBilan] = useState<BilanDuLot | null>(null);
  const [rendue, setRendue] = useState<DecisionRendue | null>(null);

  const file = useQuery<FileDeModerationResponse, ApiError>({
    queryKey: cleDeLaFile(filtres),
    queryFn: () => fetchFileDeModeration(filtres),
    staleTime: 15_000,
  });

  const dossiers = file.data?.data ?? [];
  const meta = file.data?.meta;
  const indexOuvert = cleOuverte !== null ? dossiers.findIndex((d) => d.key === cleOuverte) : -1;
  // Dès `xl`, sans dossier nommé, le premier de la page est ouvert ; un dossier nommé ne retombe jamais sur un autre.
  const indexAffiche = cleOuverte !== null ? indexOuvert : dossiers.length > 0 ? 0 : -1;
  const affiche = indexAffiche >= 0 ? dossiers[indexAffiche] : null;
  const cocheesDeLaPage = dossiers.filter((d) => cochees.has(d.key));

  const versUrl = (changer: (p: URLSearchParams) => void) => {
    const suite = new URLSearchParams(searchParams?.toString() ?? '');
    changer(suite);
    const qs = suite.toString();
    return qs ? `?${qs}` : '?';
  };
  // Changer de dossier ne relit rien sur le serveur : l'historique natif, que Next accorde à `useSearchParams`.
  // `router.replace` refaisait le rendu serveur de la page à chaque ↓ (plusieurs secondes sous `next dev`).
  const remplacer = (requete: string) => window.history.replaceState(null, '', `${chemin}${requete === '?' ? '' : requete}`);
  // Clôture du 2026-12-04 — au téléphone, le dossier ouvert DEPUIS LA FILE est une entrée d'historique : la flèche de la
  // barre (`DeclarerEnTete forme="detail"`, qui revient par l'historique) et le retour du système rendent la file.
  // Précédent / suivant et ↑ ↓ remplacent cette entrée (une seule à dépiler) ; au bureau, tout remplace.
  const empile = useRef(false);
  useEffect(() => {
    if (cleOuverte === null) empile.current = false;
  }, [cleOuverte]);
  const ouvrir = (cle: string, une = uneALaFois, empiler = false) => {
    const requete = versUrl((p) => {
      p.set('dossier', cle);
      if (une) p.set('une', '1');
      else p.delete('une');
    });
    if (empiler && cleOuverte === null && auTelephone()) {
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
    remplacer(
      versUrl((p) => {
        p.delete('dossier');
        p.delete('une');
      }),
    );
  };
  const changerDePage = (page: number) =>
    router.replace(
      versUrl((p) => {
        p.set('page', String(page));
        p.delete('dossier');
      }),
    );

  const deplacer = (pas: 1 | -1) => {
    const suivant = dossiers[indexAffiche + pas];
    if (suivant) ouvrir(suivant.key);
  };

  // ↑ ↓ : le dossier suivant ou précédent (super-admin seul, aucun raccourci quand le focus est dans un champ).
  useEffect(() => {
    if (!peutDecider) return undefined;
    const ecouter = (evenement: KeyboardEvent) => {
      if (evenement.key !== 'ArrowDown' && evenement.key !== 'ArrowUp') return;
      if (toucheIgnoree(evenement)) return;
      const suivant = dossiers[indexAffiche + (evenement.key === 'ArrowDown' ? 1 : -1)];
      if (!suivant) return;
      evenement.preventDefault();
      ouvrir(suivant.key);
    };
    window.addEventListener('keydown', ecouter);
    return () => window.removeEventListener('keydown', ecouter);
  });

  const apresDecision = (cle: string, decision: DecisionRendue) => {
    oublierLesPrecisions([cle]);
    setRendue(decision);
    // Le suivant de la file s'ouvre (bureau, « une à la fois ») ; au téléphone hors de ce mode, retour à la liste.
    const suivant = dossiers[indexAffiche + 1] ?? null;
    if (suivant && (uneALaFois || !auTelephone())) ouvrir(suivant.key);
    else fermer();
  };

  const cocher = (cles: readonly string[], valeur: boolean) =>
    setCochees((avant) => {
      const suite = new Set(avant);
      for (const cle of cles) {
        if (valeur) suite.add(cle);
        else suite.delete(cle);
      }
      return suite;
    });

  const total = meta?.total ?? 0;
  const position = { n: (filtres.page - 1) * PAR_PAGE_DE_MODERATION + indexAffiche + 1, total };
  const lien = `${chemin}${versUrl((p) => {
    if (affiche) p.set('dossier', affiche.key);
  })}`;

  const pastille = (n: number | undefined, actif: boolean) =>
    n === undefined ? null : (
      <span
        className={cn(
          'inline-flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full px-1.5 text-[0.6875rem] font-semibold tabular-nums leading-none',
          actif ? 'bg-primary text-primary-foreground' : 'bg-primary/12 text-primary-deep',
        )}
      >
        {n}
      </span>
    );
  // Le nombre d'un onglet est celui qu'on trouve en l'ouvrant : l'onglet courant porte le total de ses filtres ; l'autre,
  // dont le lien est nu, son compte sans filtre — tu quand une agence filtre la file (son lien la perdrait).
  const autre = onglet === 'property' ? meta?.counts.review : meta?.counts.property;
  const pastilles = {
    [ONGLET_BIENS]: pastille(onglet === 'property' ? meta?.total : filtres.agence ? undefined : autre, onglet === 'property'),
    [ONGLET_AVIS]: pastille(onglet === 'review' ? meta?.total : filtres.agence ? undefined : autre, onglet === 'review'),
    // TCK-3059 — les fils à traiter (`meta.counts.open`), sans pastille à zéro (maquette « Conversations vide »).
    [ONGLET_CONVERSATIONS]: filsATraiter ? pastille(filsATraiter, false) : null,
  };

  const avertir = (testId?: string) => (meta?.overdue ?? 0) > 0 ? (
    <span className="inline-flex items-center gap-1.5 text-[0.8125rem] font-medium text-warning md:text-xs" data-testid={testId}>
      <TriangleAlert className="size-3.5 flex-none stroke-2" aria-hidden="true" />
      {t('retard', { count: meta?.overdue ?? 0 })}
    </span>
  ) : null;
  const retard = avertir('moderation-retard');
  const retardDuTelephone = avertir();

  const derniere = meta?.last_decision;
  const minutesDepuis = derniere?.at ? Math.max(0, Math.round((file.dataUpdatedAt - new Date(derniere.at).getTime()) / 60_000)) : null;
  const etatVide = (
    <EmptyState
      icon={
        // CONF-3 (a-15) — la maquette a deux vides : le bureau (`FileVide`) dessine `ShieldCheck` 24 px, le téléphone `CircleCheckBig` 36 px.
        <>
          <ShieldCheck className="size-6 text-success max-md:hidden" strokeWidth={1.75} aria-hidden="true" />
          <CircleCheckBig className="size-9 text-success md:hidden" strokeWidth={1.5} aria-hidden="true" />
        </>
      }
      title={t(masques ? 'vide.avisMasques' : 'vide.titre')}
      description={
        masques ? undefined : derniere?.by && minutesDepuis !== null
          ? t('vide.derniere', { name: derniere.by.name, age: libelleDAge(minutesDepuis, t, 'long') })
          : t('vide.sansDerniere')
      }
      data-testid="moderation-vide"
    />
  );

  const ecranDuDossier = cleOuverte !== null;
  const requeteDeLaFile = versUrl((p) => {
    p.delete('dossier');
    p.delete('une');
  });
  const hrefDeLaFile = requeteDeLaFile === '?' ? chemin : `${chemin}${requeteDeLaFile}`;
  const panneau = bilan ? (
    <BilanDuLotPanneau
      bilan={bilan}
      onRevenir={() => {
        setBilan(null);
        setCochees(new Set());
      }}
    />
  ) : affiche ? (
    <DossierDeModeration
      key={affiche.key}
      dossier={affiche}
      code={code}
      onCode={setCode}
      precision={precisions[affiche.key] ?? ''}
      onPrecision={(precision) => setPrecisions((avant) => ({ ...avant, [affiche.key]: precision }))}
      position={position}
      onPrecedent={indexAffiche > 0 ? () => deplacer(-1) : undefined}
      onSuivant={indexAffiche < dossiers.length - 1 ? () => deplacer(1) : undefined}
      onFermer={fermer}
      onDecide={(decision) => apresDecision(affiche.key, decision)}
      clavier={peutDecider}
      lien={lien}
      titreDuTelephone={uneALaFois ? t('une.titre') : undefined}
      repliDuTelephone={ecranDuDossier ? hrefDeLaFile : undefined}
    />
  ) : cleOuverte !== null ? (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center" data-testid="moderation-introuvable">
      <p className="text-ui text-muted-foreground">{t('dossier.introuvable')}</p>
      <button type="button" onClick={fermer} className="inline-flex h-11 items-center text-ui font-medium text-primary hover:underline">
        {t('dossier.retourALaFile')}
      </button>
    </div>
  ) : null;

  return (
    <PageDeConsole
      title={tPage('title')}
      description={peutDecider ? tPage('subtitle') : tPage('subtitleLecture')}
      sousNavigation={<SousNavigation pastilles={pastilles} />}
      className="space-y-4"
    >
      {/* Téléphone : la lecture seule, l'avertissement et « Une à la fois », au-dessus des filtres qui défilent. */}
      <div className="space-y-2.5 md:hidden">
        {peutDecider ? null : (
          <p className="flex items-center gap-2 rounded-lg bg-muted/70 px-3 py-2 text-[0.8125rem] text-foreground">
            <Info className="size-4 flex-none text-muted-foreground stroke-2" aria-hidden="true" />
            {t('lectureSeule')}
          </p>
        )}
        {retardDuTelephone || (peutDecider && dossiers.length > 0) ? (
          <div className="flex items-center gap-2">
            <div className="flex-1">{retardDuTelephone}</div>
            {peutDecider && dossiers.length > 0 ? (
              <button
                type="button"
                onClick={() => ouvrir(dossiers[0].key, true, true)}
                className="inline-flex h-9 flex-none items-center gap-1.5 rounded-full border border-border bg-card px-3 text-[0.8125rem] font-medium"
              >
                <Layers className="size-3.5 stroke-2" aria-hidden="true" />
                {t('une.bouton')}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {cocheesDeLaPage.length > 0 && peutDecider ? (
        <BarreDuLot
          dossiers={cocheesDeLaPage}
          code={code}
          onCode={setCode}
          onToutDeselectionner={() => setCochees(new Set())}
          onBilan={(b) => {
            setBilan(b);
            oublierLesPrecisions(b.issues.filter((i) => i.ok).map((i) => i.cle));
            setCochees(new Set());
          }}
        />
      ) : (
        <FiltresDeModeration
          filtres={filtres}
          aDroite={
            <span className="flex items-center gap-2 max-md:hidden">
              {retard}
              {peutDecider ? null : <CopierLeLien lien={lien} />}
            </span>
          }
        />
      )}

      {rendue ? (
        <p role="status" className="flex items-center gap-2 text-[0.8125rem] text-foreground" data-testid="moderation-rendue">
          <CircleCheckBig className="size-4 flex-none text-success stroke-2" aria-hidden="true" />
          <span>
            {t('resultat.annonce', { titre: rendue.titre })} <IssueReussie decision={rendue.decision} fermes={rendue.fermes} />
          </span>
        </p>
      ) : null}

      {file.isPending ? (
        <div className="flex gap-4" data-testid="moderation-chargement">
          <div className="min-w-0 flex-1 space-y-2 max-md:space-y-2.5">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-10 max-md:h-[5.5rem] max-md:rounded-xl" aria-hidden="true" />
            ))}
          </div>
          <Skeleton className="h-[26rem] w-[30rem] flex-none rounded-xl max-xl:hidden" aria-hidden="true" />
        </div>
      ) : (
        <EtatDeLecture
          chargement={false}
          erreur={file.error}
          donnee={file.data}
          onRetry={() => void file.refetch()}
          quoi="liste"
          panne="moderation"
          vide={dossiers.length === 0 && meta?.current_page === 1}
          etatVide={etatVide}
        >
          <div className="md:flex md:min-h-0 md:overflow-clip md:rounded-xl md:border md:border-border md:bg-card max-md:-mx-4">
            <div className="min-w-0 flex-1">
              <ListeDeModeration
                onglet={onglet}
                dossiers={dossiers}
                choisi={affiche?.key ?? null}
                onOuvrir={(cle) => ouvrir(cle, uneALaFois, true)}
                cases={peutDecider && !masques ? { cochees, onCocher: cocher } : null}
                page={meta?.current_page ?? filtres.page}
                dernierePage={meta?.last_page ?? 1}
                total={total}
                parPage={PAR_PAGE_DE_MODERATION}
                onPage={changerDePage}
              />
            </div>
            {panneau ? (
              <aside
                aria-label={t('dossier.aria')}
                className={cn(
                  'flex-col bg-card',
                  // Dès 1280 : à côté de la liste, 480 px (densité ×0,9 comprise : `rem`).
                  'xl:sticky xl:top-0 xl:flex xl:max-h-dvh xl:w-[30rem] xl:flex-none xl:self-start xl:border-l xl:border-border xl:z-auto xl:shadow-none',
                  // De 768 à 1279 : panneau superposé à droite ; au téléphone : plein écran.
                  ecranDuDossier || bilan ? 'fixed inset-0 z-50 flex md:left-auto md:w-[30rem] md:border-l md:border-border md:shadow-panneau' : 'hidden',
                  // Clôture du 2026-12-04 — au téléphone, un dossier ouvert laisse la barre de la coque (liseré de 4 px et
                  // en-tête de 56 px) : elle porte « ← » et la nature du dossier (maquette `DossierTel`, `EnTeteConsole retour`).
                  ecranDuDossier && !bilan && 'max-md:top-15',
                )}
              >
                {panneau}
              </aside>
            ) : null}
          </div>
        </EtatDeLecture>
      )}
    </PageDeConsole>
  );
}
