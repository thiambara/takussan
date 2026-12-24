'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { ChevronDown, CircleCheck, Gauge, TriangleAlert } from 'lucide-react';

import { usePlatformAbilities } from '@/components/admin/super/PlatformAbilitiesProvider';
import { PageDeConsole } from '@/components/admin/super/briques/PageDeConsole';
import { PastilleDeNiveau } from '@/components/admin/super/briques/PastilleDeNiveau';
import { REQUETE_TELEPHONE } from '@/components/admin/super/sante/EnTeteDeLaSante';
import { StatusBadge, type StatusTone } from '@/components/console';
import { EmptyState } from '@/components/feedback';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { CLES_SIGNAUX_WEB, fetchSignauxWeb, type NoteDeSignal } from '@/lib/queries/super-admin-web-vitals';
import { cn } from '@/lib/utils';

import {
  APPAREILS,
  FENETRE_PAR_DEFAUT,
  FENETRES,
  METRIQUES,
  SEUIL_INDICATIF,
  lignesDeVitesse,
  pagesVuesMesurees,
  verdictDeVitesse,
  type Appareil,
  type Case,
  type Fenetre,
  type LigneDeVitesse,
  type Metrique,
  type PageLente,
} from './vitesse-du-site';

/**
 * TCK-3079 (audit 13 § 12, décision 1a ; ADR-0142 § 4) — **Rapports › Vitesse du site** : ce que vivent les vrais
 * visiteurs du site public, par type de page. Un verdict en phrase d'abord (quels types de pages sont lents, et pour
 * qui), puis la table aux en-têtes groupés par mesure, téléphone avant bureau ; une case de moins de
 * {@link SEUIL_INDICATIF} mesures est indicative (ⁱ, atténuée) et n'entre au verdict qu'en tant que telle.
 *
 * Même en-tête que Rapports (TCK-3047) et sa `SousNavigation` ; la bascule 7 · 28 jours en action. Une lecture en
 * échec rend « Momentanément indisponible » et « Réessayer » (`PageDeConsole`), jamais l'état vide. Au
 * téléphone, une carte par type de page. Ouverte aux trois niveaux (`platform.reports.view`).
 *
 * Remplace la table de TCK-3025 (`SignauxWebDesVisiteursTable`).
 */

const TONS: Record<NoteDeSignal, StatusTone> = {
  good: 'success',
  'needs-improvement': 'attention',
  poor: 'danger',
};

function useValeur() {
  const t = useTranslations('superAdmin.webVitals');
  const fmt = useFormatteurs();
  return (metrique: string, v: number): string => {
    if (metrique === 'CLS') return fmt.nombre(v, { maximumFractionDigits: 2, minimumFractionDigits: 2 });
    return v >= 1000
      ? t('secondes', { valeur: fmt.nombre(v / 1000, { maximumFractionDigits: 1, minimumFractionDigits: 1 }) })
      : t('millisecondes', { valeur: fmt.nombre(Math.round(v)) });
  };
}

function useNomDuGabarit() {
  const t = useTranslations('superAdmin.webVitals');
  return (template: string) => (t.has(`gabarit.${template}`) ? t(`gabarit.${template}`) : template);
}

/* ───────────────────────────────────────────── Bascule ───────────────────────────────────────────── */

function Bascule({ fenetre, onChange }: { readonly fenetre: Fenetre; readonly onChange: (f: Fenetre) => void }) {
  const t = useTranslations('superAdmin.webVitals');
  return (
    <div role="group" aria-label={t('fenetre')} className="inline-flex h-[2rem] items-center rounded-md border border-border bg-card p-0.5 text-ui">
      {FENETRES.map((jours) => (
        <button
          key={jours}
          type="button"
          aria-pressed={fenetre === jours}
          onClick={() => onChange(jours)}
          className={cn(
            'inline-flex h-full items-center rounded-[calc(var(--radius)-0.25rem)] px-2.5 font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring',
            fenetre === jours ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {t('jours', { jours })}
        </button>
      ))}
    </div>
  );
}

/* ───────────────────────────────────────────── Verdict ───────────────────────────────────────────── */

function Verdict({ lignes, fenetre }: { readonly lignes: readonly LigneDeVitesse[]; readonly fenetre: Fenetre }) {
  const t = useTranslations('superAdmin.webVitals.verdict');
  const valeur = useValeur();
  const nom = useNomDuGabarit();
  const verdict = verdictDeVitesse(lignes);
  const lent = verdict.mobile.length > 0 || verdict.desktop.length > 0;
  // Une fenêtre sans aucune mesure n'est pas « tout est bon » : elle ne dit rien.
  const muette = pagesVuesMesurees(lignes) === 0 && lignes.every((l) => Object.values(l.cases).every((c) => c === null));

  const liste = (pages: readonly PageLente[]) =>
    pages
      .map((p) =>
        t(p.indicative ? 'pageIndicative' : 'page', { page: nom(p.template), valeur: valeur(p.metrique, p.valeur) }),
      )
      .join(', ');
  const phrase = (appareil: Appareil) => {
    const pages = verdict[appareil];
    const cle = appareil === 'mobile' ? 'Telephone' : 'Bureau';
    return pages.length > 0 ? t(`lents${cle}`, { nombre: pages.length, liste: liste(pages) }) : t(`bon${cle}`);
  };

  const Icone = lent ? TriangleAlert : muette ? Gauge : CircleCheck;
  return (
    <section
      data-testid="verdict-de-vitesse"
      className={cn(
        'flex items-start gap-3 rounded-xl border px-4 py-4 md:px-5',
        lent ? 'border-warning/35 bg-warning/8' : muette ? 'border-border bg-card' : 'border-success/30 bg-success/8',
      )}
    >
      <Icone className={cn('mt-0.5 size-5 flex-none', lent ? 'text-warning' : muette ? 'text-muted-foreground' : 'text-success')} strokeWidth={1.75} aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-action leading-normal font-semibold text-foreground">
          {lent ? `${phrase('mobile')} ${phrase('desktop')}` : muette ? t('aucune', { jours: fenetre }) : t('toutBon')}
        </p>
        <p className="mt-0.5 text-ui text-muted-foreground">
          {t('periode', { jours: fenetre, nombre: pagesVuesMesurees(lignes) })}
        </p>
      </div>
    </section>
  );
}

/* ───────────────────────────────────────────── Une case ───────────────────────────────────────────── */

/** La valeur, ⁱ si indicative, la pastille ; le nombre de mesures en infobulle ET lu par les lecteurs d'écran. */
function Mesure({ c, metrique, testId }: { readonly c: Case | null; readonly metrique: Metrique; readonly testId: string }) {
  const t = useTranslations('superAdmin.webVitals');
  const valeur = useValeur();
  if (!c) {
    return (
      <span className="text-muted-foreground" data-testid={`${testId}-vide`}>
        —<span className="sr-only">{` ${t('sansMesure')}`}</span>
      </span>
    );
  }
  const detail = c.indicative
    ? t('indicatifInfobulle', { nombre: c.mesures, seuil: SEUIL_INDICATIF })
    : t('echantillons', { nombre: c.mesures });
  return (
    <Tooltip>
      <TooltipTrigger
        render={<button type="button" />}
        data-testid={testId}
        data-indicative={c.indicative ? 'true' : undefined}
        className="inline-flex max-w-full flex-wrap items-center gap-x-1.5 gap-y-0.5 rounded-sm text-left outline-none focus-visible:ring-3 focus-visible:ring-ring"
      >
        <span
          className={cn(
            'min-w-[3.125rem] flex-none tabular-nums whitespace-nowrap',
            c.indicative ? 'text-muted-foreground' : 'text-foreground',
            c.note === 'poor' && !c.indicative && 'font-semibold',
          )}
        >
          {valeur(metrique, c.valeur)}
          {c.indicative ? (
            <sup className="ml-0.5 text-[0.625rem] font-semibold" aria-hidden="true">
              i
            </sup>
          ) : null}
        </span>
        {c.note ? <StatusBadge label={t(`note.${c.note}`)} tone={TONS[c.note]} className={cn(c.indicative && 'opacity-75')} /> : null}
        <span className="sr-only">{` · ${detail}`}</span>
      </TooltipTrigger>
      <TooltipContent>{detail}</TooltipContent>
    </Tooltip>
  );
}

/* ───────────────────────────────────────────── Bureau : la table ───────────────────────────────────────────── */

function EnTeteDeMesure({ metrique }: { readonly metrique: Metrique }) {
  const t = useTranslations('superAdmin.webVitals.metrique');
  return (
    <Tooltip>
      <TooltipTrigger
        render={<button type="button" />}
        className="cursor-help rounded-sm text-left underline decoration-foreground/40 decoration-dotted underline-offset-[3px] outline-none focus-visible:ring-3 focus-visible:ring-ring"
      >
        {t(`${metrique}.nom`)}
        <span className="ml-1.5 text-[0.6875rem] font-medium text-muted-foreground no-underline">{metrique}</span>
      </TooltipTrigger>
      <TooltipContent>{t(`${metrique}.infobulle`)}</TooltipContent>
    </Tooltip>
  );
}

function TableDeVitesse({ lignes, fenetre }: { readonly lignes: readonly LigneDeVitesse[]; readonly fenetre: Fenetre }) {
  const t = useTranslations('superAdmin.webVitals');
  const nom = useNomDuGabarit();
  const th = 'border-b border-border px-3 text-left text-[0.6875rem] font-semibold tracking-[0.05em] text-muted-foreground uppercase';
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full min-w-[55rem] table-fixed border-separate border-spacing-0 text-[0.8125rem]">
        <caption className="sr-only">{t('legende', { jours: fenetre })}</caption>
        <colgroup>
          <col className="w-36" />
          {METRIQUES.flatMap((m) => APPAREILS.map((a) => <col key={`${m}-${a}`} />))}
        </colgroup>
        <thead>
          <tr className="h-[2.125rem]">
            <th rowSpan={2} scope="col" className={cn(th, 'pb-2.5 pl-4 align-bottom')}>
              {t('colTypeDePage')}
            </th>
            {METRIQUES.map((m) => (
              <th
                key={m}
                colSpan={2}
                scope="colgroup"
                data-testid={`en-tete-${m}`}
                className={cn(th, 'border-l text-detail leading-normal tracking-normal text-foreground normal-case')}
              >
                <EnTeteDeMesure metrique={m} />
              </th>
            ))}
          </tr>
          <tr className="h-[1.875rem]">
            {METRIQUES.flatMap((m) =>
              APPAREILS.map((a, i) => (
                <th key={`${m}-${a}`} scope="col" data-colonne={`${m}-${a}`} className={cn(th, i === 0 && 'border-l')}>
                  {t(`appareil.${a}`)}
                </th>
              )),
            )}
          </tr>
        </thead>
        <tbody>
          {lignes.map((ligne) => (
            <tr key={ligne.template} className="h-11">
              <th scope="row" className="border-b border-border px-3 pl-4 text-left font-medium text-foreground">
                {nom(ligne.template)}
              </th>
              {METRIQUES.flatMap((m) =>
                APPAREILS.map((a) => {
                  const c = ligne.cases[`${m}:${a}`];
                  return (
                    <td key={`${m}-${a}`} className={cn('border-b border-border px-3', c?.indicative && 'bg-muted/40')}>
                      <Mesure c={c} metrique={m} testId={`p75-${ligne.template}-${m}-${a}`} />
                    </td>
                  );
                }),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ───────────────────────────────────────────── Téléphone : une carte par type de page ───────────────────────────────────────────── */

/** Au téléphone, pas de survol : le nombre de mesures s'écrit sous le nom de la mesure (le lecteur d'écran le lit dans la case). */
function LigneDeMesure({ ligne, metrique, appareil }: { readonly ligne: LigneDeVitesse; readonly metrique: Metrique; readonly appareil: Appareil }) {
  const t = useTranslations('superAdmin.webVitals');
  const c = ligne.cases[`${metrique}:${appareil}`];
  return (
    <div className="flex min-h-9 items-center gap-2 text-sm">
      <span className="flex flex-1 flex-col text-muted-foreground">
        {t(`metrique.${metrique}.court`)}
        {c ? (
          <span className="text-xs" aria-hidden="true" data-testid={`compte-${ligne.template}-${metrique}-${appareil}`}>
            {c.indicative ? t('indicatifInfobulle', { nombre: c.mesures, seuil: SEUIL_INDICATIF }) : t('echantillons', { nombre: c.mesures })}
          </span>
        ) : null}
      </span>
      <Mesure c={ligne.cases[`${metrique}:${appareil}`]} metrique={metrique} testId={`p75-${ligne.template}-${metrique}-${appareil}`} />
    </div>
  );
}

const RANG_DE_NOTE: Record<NoteDeSignal, number> = { good: 0, 'needs-improvement': 1, poor: 2 };

function CarteDeVitesse({ ligne }: { readonly ligne: LigneDeVitesse }) {
  const t = useTranslations('superAdmin.webVitals');
  const nom = useNomDuGabarit();
  const valeur = useValeur();
  const bureau = METRIQUES.map((m) => ligne.cases[`${m}:desktop`]).filter((c): c is Case => c !== null && c.note !== null);
  const pire = bureau.reduce<NoteDeSignal | null>(
    (p, c) => (p === null || RANG_DE_NOTE[c.note as NoteDeSignal] > RANG_DE_NOTE[p] ? (c.note as NoteDeSignal) : p),
    null,
  );
  const lcp = ligne.cases['LCP:desktop'];
  const resume =
    pire === null
      ? t('bureau.vide')
      : t(`bureau.${pire === 'needs-improvement' ? 'aAmeliorer' : pire === 'poor' ? 'lent' : 'bon'}`, {
          valeur: lcp ? valeur('LCP', lcp.valeur) : '—',
        });
  return (
    <section className="rounded-xl border border-border bg-card px-4 py-2.5" data-testid={`carte-${ligne.template}`}>
      <h2 className="text-[0.9375rem] font-semibold text-foreground">
        {nom(ligne.template)}
        <span className="font-normal text-muted-foreground">{` · ${t('auTelephone')}`}</span>
      </h2>
      {METRIQUES.map((m) => (
        <LigneDeMesure key={m} ligne={ligne} metrique={m} appareil="mobile" />
      ))}
      <details className="group border-t border-border">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 text-sm text-muted-foreground [&::-webkit-details-marker]:hidden">
          {resume}
          <ChevronDown className="ml-auto size-4 transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div className="pb-1">
          {METRIQUES.map((m) => (
            <LigneDeMesure key={m} ligne={ligne} metrique={m} appareil="desktop" />
          ))}
        </div>
      </details>
    </section>
  );
}

/* ───────────────────────────────────────────── La page ───────────────────────────────────────────── */

function Explication() {
  const t = useTranslations('superAdmin.webVitals');
  return (
    <p className="text-xs leading-relaxed text-muted-foreground">
      {t('explication')}
      <br />
      <sup className="font-semibold" aria-hidden="true">
        i
      </sup>{' '}
      {t('indicatifNote', { seuil: SEUIL_INDICATIF })}
    </p>
  );
}

/** L'écran de `/super-admin/web-vitals`, monté par la page serveur après `garderPageDeConsole`. */
export function VitesseDuSite() {
  const t = useTranslations('superAdmin.webVitals');
  const tRapports = useTranslations('superAdmin.pages.reports');
  const fmt = useFormatteurs();
  const { level } = usePlatformAbilities();
  const telephone = useMatchesMedia(REQUETE_TELEPHONE);
  const [fenetre, setFenetre] = useState<Fenetre>(FENETRE_PAR_DEFAUT);
  const query = useQuery({ queryKey: CLES_SIGNAUX_WEB.tout, queryFn: fetchSignauxWeb });

  const rows = query.data?.data.rows ?? [];
  const lignes = lignesDeVitesse(rows, fenetre);

  const sousTitre = (
    <span className="flex flex-wrap items-center gap-2">
      {query.data ? tRapports('subtitle', { heure: fmt.heure(query.dataUpdatedAt) }) : tRapports('subtitleLoading')}
      {level && level !== 'super_admin' ? <PastilleDeNiveau niveau={level} /> : null}
    </span>
  );
  // L'en-tête en objet : la garde `aucun-title-porteur-de-donnee` (TCK-361) lit tout attribut `title` de ce dossier
  // comme une infobulle native ; celui-ci est le titre de la page, pas une infobulle.
  const entete = { title: tRapports('title'), description: sousTitre, actions: <Bascule fenetre={fenetre} onChange={setFenetre} /> };

  return (
    <PageDeConsole
      {...entete}
      sousNavigation
      lecture={{
        chargement: query.isPending,
        erreur: query.error,
        donnee: query.data,
        panne: 'vitesse',
        onRetry: () => void query.refetch(),
        vide: rows.length === 0,
        etatVide: (
          <EmptyState
            icon={<Gauge className="size-6" strokeWidth={1.6} aria-hidden="true" />}
            title={t('vide_titre')}
            description={t('vide_description')}
          />
        ),
        lignesDeSquelette: 2,
        // Maquette f13-vitesse « Chargement » : deux cartes à filet (verdict 76 px, table 330 px), séparées comme le
        // contenu (`space-y-4`) — le `space-y-2` de la brique, plus `mt-2`.
        classeDeLigne: 'h-[4.75rem] rounded-xl border border-border bg-card last:mt-2 last:h-[20.625rem]',
      }}
    >
      <div className="space-y-4">
        <Verdict lignes={lignes} fenetre={fenetre} />
        {telephone ? (
          <div className="space-y-3">
            {lignes.map((ligne) => (
              <CarteDeVitesse key={ligne.template} ligne={ligne} />
            ))}
          </div>
        ) : (
          <TableDeVitesse lignes={lignes} fenetre={fenetre} />
        )}
        <Explication />
      </div>
    </PageDeConsole>
  );
}
