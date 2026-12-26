'use client';

import { useRef, useState, type RefObject } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Building2, FileText, Search, Users, X, type LucideIcon } from 'lucide-react';

import { useAutorisation } from '@/components/admin/super/briques/Geste';
import { usePlatformAbilities } from '@/components/admin/super/PlatformAbilitiesProvider';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { correspond, pagesDeLaPalette } from '@/lib/navigation/coque-de-console';
import { GESTE_SUPER_ADMIN, consolePour, gesteDeLaRoute, type FamilleDeConsole } from '@/lib/navigation/inventaire-console';
import {
  fetchAgencesDeLaPalette,
  fetchGlobalSearch,
  type AgenceDeLaPalette,
  type GlobalSearchHit,
} from '@/lib/queries/super-admin-coque';
import { SUPER_ADMIN_QUEUES } from '@/lib/queries/super-admin-queues';
import { cn } from '@/lib/utils';
import { FOCUS_RING } from '../styles-de-la-barre';
import { focusFinalDeLaPalette, useListeDeLaPalette } from '../useListeDeLaPalette';

/**
 * TCK-3036 (K9, T3 ; ADR-0142 § 3) — « Aller à » de la console, sur le MOTEUR de la palette de `/app`
 * (`useListeDeLaPalette`, extrait de `PaletteDeCommandes`) et ses SOURCES à elle, toutes filtrées par niveau :
 *
 * - **Pages** — l'inventaire, réduit aux pages que l'opérateur peut ouvrir, et la page qui liste les données trouvées
 *   (une agence trouvée propose « Agences ») ;
 * - **À traiter** — les files dont l'opérateur porte la DÉCISION (aujourd'hui toutes au `super_admin` : KYC, passages
 *   en agence, modération), avec leur compte (celui de la coque, déjà lu) ;
 * - **Agences** — `GET /api/admin/agencies?filter[search]=` (`platform.agencies.view`), à tout niveau : nom, ville et
 *   état, JAMAIS le slug (que la recherche globale rend en sous-ligne : ses agences sont écartées) ;
 * - **Personnes, Biens, …** — `GET /api/admin/search` (`platform.search.global`, `support` et au-dessus). Sans le
 *   geste, aucune requête ne part.
 *
 * Elle remplace `GlobalSearch` (TCK-600) et reprend ses états : « au moins 3 caractères », « aucun résultat », erreur.
 */

/** Le minimum de l'API (`GlobalSearchRequest` : `q` 3..100) : en dessous, les données ne sont pas interrogées. */
const MIN = 3;

/** Un caractère replié (accents, casse) : la recherche de « dakar » trouve « Dakar », « DAKAR », « dâkar ». */
const replier = (c: string) => c.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * La requête marquée dans le libellé d'une donnée (maquette « Aller à » : `mark` sur `primary/15`), à sa première
 * occurrence, accents et casse repliés. Aucun repère si la requête n'y figure pas telle quelle (un mot de l'adresse).
 */
function Surligne({ texte, requete }: { readonly texte: string; readonly requete: string }) {
  const aiguille = [...requete.trim()].map(replier).join('');
  const caracteres = [...texte];
  const replie = caracteres.map(replier);
  if (aiguille === '' || replie.some((c) => c.length !== 1)) return <>{texte}</>;
  const debut = replie.join('').indexOf(aiguille);
  if (debut < 0) return <>{texte}</>;
  const fin = debut + [...aiguille].length;
  return (
    <>
      {caracteres.slice(0, debut).join('')}
      <mark className="rounded-[0.125rem] bg-primary/15 px-px text-inherit">{caracteres.slice(debut, fin).join('')}</mark>
      {caracteres.slice(fin).join('')}
    </>
  );
}

type Groupe = 'pages' | 'aTraiter' | 'agences' | 'personnes' | 'biens' | string;

interface OptionDeConsole {
  readonly cle: string;
  readonly groupe: Groupe;
  readonly libelle: string;
  readonly sous: string | null;
  readonly icone: LucideIcon;
  readonly href: string | null;
}

/** Les types de la recherche globale et leur groupe (les autres gardent leur type, titré par `globalSearch.types`). */
const GROUPE_DU_TYPE: Record<string, Groupe> = { user: 'personnes', property: 'biens' };
/** La page qui liste les données d'un groupe, par `id` d'entrée de l'inventaire. */
const PAGE_DU_GROUPE: Record<string, string> = { agences: 'agences', personnes: 'utilisateurs', biens: 'biens' };
const ORDRE: readonly Groupe[] = ['pages', 'aTraiter', 'agences', 'personnes', 'biens'];

interface PaletteDeConsoleProps {
  readonly ouverte: boolean;
  readonly onOuverteChange: (ouverte: boolean) => void;
  readonly comptes: ReadonlyMap<string, number>;
  readonly retourDuFocus?: RefObject<HTMLElement | null>;
  /** Une page est choisie : la coque lui donnera le focus (ADR-0156 § 2). */
  readonly onChoisirUnePage?: () => void;
}

export function PaletteDeConsole({ ouverte, onOuverteChange, comptes, retourDuFocus, onChoisirUnePage }: PaletteDeConsoleProps) {
  const t = useTranslations('nav.superAdmin.coque.palette');
  const champ = useRef<HTMLInputElement>(null);
  const fermeeParUnChoix = useRef(false);
  return (
    <Dialog open={ouverte} onOpenChange={(o) => onOuverteChange(o)}>
      <DialogContent
        data-slot="aller-a-de-la-console"
        initialFocus={champ}
        finalFocus={() => focusFinalDeLaPalette(fermeeParUnChoix, retourDuFocus)}
        showCloseButton={false}
        // T3 : sous `md`, plein écran ; K9 : dès `md`, 640 px à 96 px du haut, sur le voile.
        className={cn(
          'inset-0 flex h-dvh max-h-none w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none bg-card p-0 ring-0 sm:max-w-none',
          'max-md:saisie:top-[var(--vue-top,0px)] max-md:saisie:bottom-auto max-md:saisie:translate-y-0 max-md:saisie:h-[var(--vue-h,100dvh)]',
          'md:inset-auto md:top-[6rem] md:left-1/2 md:h-auto md:max-h-[calc(100dvh-8rem)] md:w-[40rem] md:max-w-[calc(100%-2rem)] md:-translate-x-1/2 md:rounded-xl md:border md:border-border md:shadow-2xl',
        )}
      >
        <DialogTitle className="sr-only">{t('titre')}</DialogTitle>
        <DialogDescription className="sr-only">{t('description')}</DialogDescription>
        {ouverte ? (
          <ContenuDeLaPalette
            champ={champ}
            comptes={comptes}
            onChoisirUnePage={onChoisirUnePage}
            fermer={() => {
              fermeeParUnChoix.current = true;
              onOuverteChange(false);
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function ContenuDeLaPalette({
  champ,
  comptes,
  onChoisirUnePage,
  fermer,
}: {
  readonly champ: RefObject<HTMLInputElement | null>;
  readonly comptes: ReadonlyMap<string, number>;
  readonly onChoisirUnePage?: () => void;
  readonly fermer: () => void;
}) {
  const t = useTranslations('nav.superAdmin.coque.palette');
  const tItems = useTranslations('nav.superAdmin.items');
  const tFamilles = useTranslations('nav.superAdmin.familles');
  // TCK-3073 — les phrases de l'ancien index système : la sous-ligne de leur page, à la place de la famille.
  const tDescriptions = useTranslations('nav.superAdmin.descriptions');
  const tTypes = useTranslations('superAdmin.globalSearch.types');
  const tCommun = useTranslations('common.actions');
  const router = useRouter();
  const messageErreur = useMessageErreurApi();
  const peut = useAutorisation();
  const { level } = usePlatformAbilities();
  const [saisie, setSaisie] = useState('');
  const q = useDebouncedValue(saisie.trim(), 250);
  const pret = q.length >= MIN;
  const chercheGlobal = peut('platform.search.global');
  const chercheAgences = peut('platform.agencies.view');

  const global = useQuery({
    queryKey: ['super-admin', 'search', q],
    queryFn: ({ signal }) => fetchGlobalSearch(q, signal),
    enabled: pret && chercheGlobal,
    staleTime: 30_000,
  });
  const agences = useQuery({
    queryKey: ['super-admin', 'coque', 'agences', q],
    queryFn: ({ signal }) => fetchAgencesDeLaPalette(q, signal),
    enabled: pret && chercheAgences,
    staleTime: 30_000,
  });

  const familles = consolePour(peut);
  const familleDe = (id: string): FamilleDeConsole | undefined => familles.find((f) => f.entrees.some((e) => e.id === id));
  const entreeDe = (id: string) => familles.flatMap((f) => f.entrees).find((e) => e.id === id);

  const etatDe = (a: AgenceDeLaPalette) =>
    a.status === 'suspended'
      ? t('etatsDAgence.suspendue')
      : a.status === 'inactive'
        ? t('etatsDAgence.inactive')
        : a.is_verified
          ? t('etatsDAgence.verifiee')
          : t('etatsDAgence.nonVerifiee');

  // Les données (≥ 3 caractères).
  const donnees: OptionDeConsole[] = [];
  if (pret) {
    for (const a of agences.data?.data ?? []) {
      donnees.push({
        cle: `agence:${a.id}`,
        groupe: 'agences',
        libelle: a.name,
        sous: [a.city, etatDe(a)].filter(Boolean).join(' · '),
        icone: Building2,
        href: `/super-admin/agencies/${a.id}`,
      });
    }
    for (const hit of (global.data?.data ?? []) as GlobalSearchHit[]) {
      if (hit.type === 'agency') continue;
      const groupe = GROUPE_DU_TYPE[hit.type] ?? hit.type;
      // Une donnée que le niveau ne peut pas ouvrir n'est pas proposée : sa page de liste (les biens, réservés au
      // `super_admin`), ou la page où elle s'ouvre, doit être ouverte à l'opérateur. L'API rend les mêmes résultats à
      // tout porteur de la recherche globale.
      if (PAGE_DU_GROUPE[groupe] && !entreeDe(PAGE_DU_GROUPE[groupe])) continue;
      const gesteDuLien = hit.url ? gesteDeLaRoute(hit.url.split('?')[0]!) : null;
      if (gesteDuLien !== null && !peut(gesteDuLien)) continue;
      donnees.push({
        cle: `${hit.type}:${hit.id}`,
        groupe,
        libelle: hit.label,
        sous: [hit.sublabel, hit.agency?.name].filter(Boolean).join(' · ') || null,
        icone: hit.type === 'user' ? Users : hit.type === 'property' ? Building2 : FileText,
        href: hit.url,
      });
    }
  }

  // Les pages : celles dont le libellé (ou la famille) répond, puis celles qui listent les données trouvées.
  const groupesTrouves = new Set(donnees.map((o) => o.groupe));
  const pagesDesDonnees = new Set(
    [...groupesTrouves].flatMap((g) => (PAGE_DU_GROUPE[g] ? [entreeDe(PAGE_DU_GROUPE[g])?.href] : [])).filter(Boolean),
  );
  const pages: OptionDeConsole[] = pagesDeLaPalette(peut)
    .filter((p) => {
      const libelle = tItems(p.cleLibelle);
      const famille = tFamilles(p.famille.cleLibelle);
      return (saisie.trim() !== '' && correspond(saisie, libelle, famille)) || pagesDesDonnees.has(p.href);
    })
    .map((p) => ({
      cle: p.cle,
      groupe: 'pages',
      libelle: tItems(p.cleLibelle),
      sous: tDescriptions.has(p.cleLibelle) ? tDescriptions(p.cleLibelle) : tFamilles(p.famille.cleLibelle),
      icone: p.icone,
      href: p.href,
    }));

  // À traiter : les files que l'opérateur DÉCIDE (toutes au `super_admin` aujourd'hui), non vides.
  const aTraiter: OptionDeConsole[] = peut(GESTE_SUPER_ADMIN)
    ? familles
        .flatMap((f) => f.entrees)
        // Les FILES seulement (`SUPER_ADMIN_QUEUES`) : un compteur de colonne qui n'en est pas une (les alertes « à
        // voir », TCK-3039) se lit dans sa page, pas ici.
        .filter((e) => e.compteur !== undefined && e.compteur in SUPER_ADMIN_QUEUES && (comptes.get(e.id) ?? 0) > 0)
        .map((e) => ({
          cle: `file:${e.id}`,
          groupe: 'aTraiter',
          libelle: t('fileEnAttente', { libelle: tItems(e.cleLibelle), count: comptes.get(e.id) ?? 0 }),
          sous: familleDe(e.id) ? tFamilles(familleDe(e.id)!.cleLibelle) : null,
          icone: e.icone,
          href: SUPER_ADMIN_QUEUES[e.compteur as keyof typeof SUPER_ADMIN_QUEUES].href,
        }))
    : [];

  const toutes = [...pages, ...aTraiter, ...donnees];
  const groupes = [...ORDRE, ...[...groupesTrouves].filter((g) => !ORDRE.includes(g))]
    .map((g) => [g, toutes.filter((o) => o.groupe === g)] as const)
    .filter(([, liste]) => liste.length > 0);
  // L'ordre de navigation au clavier est celui de l'AFFICHAGE, par groupe.
  const resultats = groupes.flatMap(([, liste]) => liste);

  const choisir = (option: OptionDeConsole | undefined) => {
    if (!option?.href) return;
    onChoisirUnePage?.();
    router.push(option.href);
    fermer();
  };
  const { idListe, idOption, indexActif, setCleActive, proprietesDuChamp } = useListeDeLaPalette(resultats, choisir);

  const requete = saisie.trim();
  const enCours = (chercheGlobal && global.isFetching) || (chercheAgences && agences.isFetching);
  const erreur = global.error ?? agences.error;
  const titreDuGroupe = (g: Groupe) =>
    (ORDRE as readonly string[]).includes(g) ? t(`groupes.${g}`) : tTypes.has(g) ? tTypes(g) : g;

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex h-14 shrink-0 items-center gap-2 border-b border-border pr-1 pl-4 md:h-[3.25rem] md:gap-3 md:pr-4">
        <Search className="size-5 shrink-0 text-muted-foreground md:size-[1.125rem]" strokeWidth={1.75} aria-hidden="true" />
        <Input
          profil="recherche"
          ref={champ}
          {...proprietesDuChamp}
          aria-label={t('champ')}
          placeholder={t('placeholder')}
          value={saisie}
          maxLength={100}
          onChange={(event) => {
            setSaisie(event.target.value);
            setCleActive(null);
          }}
          className="min-w-0 flex-1 rounded-none border-0 bg-transparent px-0 text-[1rem] text-foreground focus-visible:ring-0 md:text-[0.9375rem] [&::-webkit-search-cancel-button]:hidden"
        />
        <DialogClose aria-label={tCommun('close')} className={cn('inline-flex size-11 shrink-0 items-center justify-center rounded-full md:hidden', FOCUS_RING)}>
          <X className="size-5 stroke-2" aria-hidden="true" />
        </DialogClose>
        <kbd className="hidden shrink-0 rounded bg-muted px-1.5 font-mono text-legende leading-normal text-muted-foreground md:inline-block">{t('echap')}</kbd>
      </div>
      <p role="status" className="sr-only">
        {t('resultats', { count: resultats.length })}
      </p>
      <div className="min-h-0 flex-1 overflow-y-auto pb-4 md:max-h-[min(60dvh,32rem)] md:flex-initial md:pb-2">
        {requete.length > 0 && requete.length < MIN ? <p className="px-4 pt-3 text-ui text-muted-foreground">{t('minimum')}</p> : null}
        {pret && erreur ? (
          <p role="alert" className="px-4 pt-3 text-ui text-destructive">
            {messageErreur(erreur)}
          </p>
        ) : null}
        {pret && !erreur && !enCours && q === requete && resultats.length === 0 ? (
          <p className="px-4 pt-3 text-ui text-muted-foreground">{t('aucun', { q: requete })}</p>
        ) : null}
        {resultats.length > 0 ? (
          <div id={idListe} role="listbox" aria-label={t('titre')}>
            {groupes.map(([groupe, liste]) => (
              <div key={groupe} role="group" aria-labelledby={`${idListe}-${groupe}`} className="pb-1">
                <div
                  id={`${idListe}-${groupe}`}
                  role="presentation"
                  className="px-3 pt-3 pb-1 text-legende leading-normal font-semibold tracking-[0.06em] text-muted-foreground uppercase"
                >
                  {titreDuGroupe(groupe)}
                </div>
                {liste.map((option) => {
                  const index = resultats.indexOf(option);
                  const active = index === indexActif;
                  const Icone = option.icone;
                  return (
                    <div
                      key={option.cle}
                      id={idOption(index)}
                      role="option"
                      tabIndex={-1}
                      aria-selected={active}
                      aria-disabled={option.href ? undefined : true}
                      data-groupe={option.groupe}
                      onMouseDown={(event) => {
                        event.preventDefault();
                        choisir(option);
                      }}
                      onMouseMove={() => setCleActive(option.cle)}
                      className={cn(
                        'mx-1.5 flex h-[3.25rem] cursor-pointer items-center gap-3 rounded-md px-2 md:h-[2.5rem]',
                        active && 'bg-primary/8',
                        !option.href && 'cursor-default opacity-70',
                      )}
                    >
                      <Icone className="size-[1rem] shrink-0 text-muted-foreground" strokeWidth={1.6} aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate text-corps leading-normal text-foreground md:text-[0.875rem]">
                        {option.groupe === 'pages' || option.groupe === 'aTraiter' ? option.libelle : <Surligne texte={option.libelle} requete={q} />}
                      </span>
                      {option.sous ? <span className="max-w-[45%] shrink-0 truncate text-detail leading-normal text-muted-foreground">{option.sous}</span> : null}
                      {active ? (
                        <kbd aria-hidden="true" className="hidden shrink-0 rounded bg-muted px-1.5 font-mono text-legende leading-normal text-muted-foreground md:inline-block">
                          ↵
                        </kbd>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        ) : null}
      </div>
      <p
        data-slot="pied-de-la-palette"
        className="hidden h-[2.25rem] shrink-0 items-center gap-4 border-t border-border bg-muted/40 px-4 text-detail leading-normal text-muted-foreground md:flex"
      >
        <span>↑ ↓ {t('piedChoisir')}</span>
        <span>↵ {t('piedOuvrir')}</span>
        {level ? <span className="ml-auto">{t(`cherche.${level}`)}</span> : null}
      </p>
    </div>
  );
}
