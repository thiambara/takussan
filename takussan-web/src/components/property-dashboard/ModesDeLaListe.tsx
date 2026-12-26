'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { buttonVariants } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { PuceDeFiltre, RangeeDePuces } from '@/components/ui/puce-de-filtre';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  MODES_DE_LISTE,
  ONGLETS_ANNONCES,
  PASTILLES_ANNONCES,
  PASTILLES_GESTION,
  ecrireModeDeListe,
  pastilleAnnoncesActive,
  pastilleGestionActive,
  pastilleGestionProposee,
  requeteDeLaPastille,
  requeteDeLaPastilleAnnonces,
  requeteDesSuivants,
  requeteDuMode,
  suivantsProposes,
  type ModeDeListe,
  type PastilleAnnonces,
  type PastilleGestion,
} from '@/lib/biens/mode-de-liste';
import { direLeChiffre, montantsLus } from '@/lib/format/par-devise';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { cn } from '@/lib/utils';
import type { PaginationMeta } from '@/types/api';
import type { ResumeDuPortefeuille } from '@/types/property';

/**
 * TCK-2638 — le sélecteur « Gestion · Annonces » et les filtres comptés du mode Gestion : les
 * pastilles du téléphone et la bande du bureau. Tous écrivent l'URL (un lien garde la vue)
 * et lisent les comptes de `portfolio-summary`, reçus de la page en un seul appel (AC3).
 */

/** Le contrôle segmenté : pleine largeur au téléphone, à côté du titre dès `md` (TCK-3851). */
export function SelecteurDeMode({ mode, className }: { readonly mode: ModeDeListe; readonly className?: string }) {
  const t = useTranslations('propertyDashboard.gestion.modes');
  const router = useRouter();
  const searchParams = useSearchParams();
  const choisir = (valeur: unknown) => {
    const suivant = MODES_DE_LISTE.find((m) => m === valeur);
    if (!suivant || suivant === mode) return;
    // La mémoire de l'appareil d'abord : la page serveur la relit si l'URL perd le mode.
    ecrireModeDeListe(suivant);
    router.replace(`?${requeteDuMode(new URLSearchParams(searchParams.toString()), suivant)}`);
  };
  return (
    <Tabs value={mode} onValueChange={choisir} className={className}>
      {/* `before:` — la cible de 44 px au doigt, autour du rendu de 32 à 36. */}
      <TabsList aria-label={t('aria')} className="w-full">
        {MODES_DE_LISTE.map((m) => (
          <TabsTrigger
            key={m}
            value={m}
            className="before:absolute before:inset-x-0 before:top-1/2 before:h-controle before:-translate-y-1/2 before:content-['']"
          >
            {t(m)}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}

/** Les comptes du résumé : ni un montant, ni sa devise. */
type CompteDuPortefeuille = Exclude<keyof ResumeDuPortefeuille, 'rent_late_amount' | 'currency' | 'other_currencies'>;

const COMPTE_DE: Record<PastilleGestion, CompteDuPortefeuille> = Object.fromEntries(
  PASTILLES_GESTION.map((p) => [p.cle, p.compte]),
) as Record<PastilleGestion, CompteDuPortefeuille>;

/**
 * Les pastilles défilantes du téléphone (sous `lg`) : Tous, Occupés, Vacants, Loyer en retard, Préavis,
 * et « À vendre » quand le portefeuille en compte (TCK-2638).
 */
export function PastillesGestion({ resume, className }: { readonly resume: ResumeDuPortefeuille; readonly className?: string }) {
  const t = useTranslations('propertyDashboard.gestion.pastilles');
  const fmt = useFormatteurs();
  const router = useRouter();
  const searchParams = useSearchParams();
  const params = new URLSearchParams(searchParams.toString());
  const active = pastilleGestionActive(params);
  return (
    <RangeeDePuces aria-label={t('aria')} className={className}>
      {PASTILLES_GESTION.filter((p) => pastilleGestionProposee(p.cle, resume.for_sale, active)).map((p) => (
        <PuceDeFiltre
          key={p.cle}
          active={p.cle === active}
          compte={fmt.nombre(resume[COMPTE_DE[p.cle]])}
          onClick={() => router.replace(`?${requeteDeLaPastille(params, p.cle)}`)}
        >
          {t(p.cle)}
        </PuceDeFiltre>
      ))}
    </RangeeDePuces>
  );
}

/**
 * TCK-3851 (maquette « Assemblée ») — les tuiles d'occupation en une bande, en tête de la carte de la liste (dès `lg`) :
 * « Tous », puis chaque état avec son compte et ce qui presse. Chaque entrée est le lien de son filtre ; l'active
 * ramène à « Tous ». Le compte est celui de la liste qu'elle ouvre (TCK-2637, AC3).
 * TCK-2638 — « À vendre » seulement quand le portefeuille a des biens hors location : ils ne sont ni occupés ni
 * vacants, et leur liste est `filter[occupancy]=not_rental`.
 */
export function BandeOccupation({ resume, className }: { readonly resume: ResumeDuPortefeuille; readonly className?: string }) {
  const t = useTranslations('propertyDashboard.gestion.tuiles');
  const fmt = useFormatteurs();
  const searchParams = useSearchParams();
  const params = new URLSearchParams(searchParams.toString());
  const active = pastilleGestionActive(params);
  // TCK-2638 — le taux d'occupation se lit sur les biens À LOUER (occupés + vacants) : une vente n'est ni
  // occupée ni vacante, et la compter au dénominateur ferait baisser le taux sans qu'aucun bien se vide.
  const aLouer = resume.occupied + resume.vacant;
  const contexte: Record<PastilleGestion, string> = {
    tous: t('auPortefeuille'),
    occupes: t('partALouer', { part: fmt.pourcentage(aLouer > 0 ? resume.occupied / aLouer : 0) }),
    vacants: t('vacantsLongs', { count: resume.vacant_over_60_days }),
    retard:
      resume.rent_late > 0
        ? t('aEncaisser', { montant: direLeChiffre(resume.rent_late_amount, montantsLus(resume, 'rent_late_amount'), fmt.montantCourt) })
        : t('aJour'),
    preavis: t('sorties', { count: resume.notice }),
    aVendre: t('horsLocation'),
  };
  const alerte: Partial<Record<PastilleGestion, boolean>> = {
    vacants: resume.vacant_over_60_days > 0,
    retard: resume.rent_late > 0,
  };
  return (
    <nav
      aria-label={t('aria')}
      className={cn('flex overflow-x-auto overflow-y-hidden border-b border-border px-1.5 [scrollbar-width:none]', className)}
    >
      {PASTILLES_GESTION.filter((p) => pastilleGestionProposee(p.cle, resume.for_sale, active)).map(({ cle, compte }) => {
        const actif = cle === active;
        return (
          <Link
            key={cle}
            href={`?${requeteDeLaPastille(params, actif ? 'tous' : cle)}`}
            replace
            aria-current={actif ? 'true' : undefined}
            className={cn(
              'relative flex-auto rounded-md px-2.5 py-2 whitespace-nowrap outline-none transition-colors hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset',
              actif && 'after:absolute after:inset-x-2.5 after:bottom-0 after:h-0.5 after:bg-primary',
            )}
          >
            <span className={cn('flex items-baseline gap-1.5 text-sm', actif ? 'font-medium' : 'text-muted-foreground')}>
              {t(cle)}
              <span className="font-display text-lg/tight font-semibold tracking-titre text-foreground tabular-nums">
                {fmt.nombre(resume[compte])}
              </span>{cle === 'occupes' ? ' ' : null}
              {cle === 'occupes' ? (
                <span className="text-ui text-muted-foreground tabular-nums">{t('surTotal', { total: fmt.nombre(aLouer) })}</span>
              ) : null}
            </span>
            <span className={cn('block text-detail tabular-nums', alerte[cle] ? 'text-destructive' : 'text-muted-foreground')}>
              {contexte[cle]}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

const COMPTE_ANNONCES: Record<PastilleAnnonces, CompteDuPortefeuille> = Object.fromEntries(
  ONGLETS_ANNONCES.map((o) => [o.cle, o.compte]),
) as Record<PastilleAnnonces, CompteDuPortefeuille>;

/**
 * TCK-2638 (lot B) — les pastilles défilantes du mode Annonces, sous `lg` : « Toutes » (décision 1 a),
 * « En ligne », « À valider », « Brouillons », « Hors ligne », comptées par `portfolio-summary`.
 */
export function PastillesAnnonces({ resume, className }: { readonly resume: ResumeDuPortefeuille; readonly className?: string }) {
  const t = useTranslations('propertyDashboard.annonces.pastilles');
  const fmt = useFormatteurs();
  const router = useRouter();
  const searchParams = useSearchParams();
  const params = new URLSearchParams(searchParams.toString());
  const active = pastilleAnnoncesActive(params);
  return (
    <RangeeDePuces aria-label={t('aria')} className={className}>
      {PASTILLES_ANNONCES.map((p) => (
        <PuceDeFiltre
          key={p.cle}
          active={p.cle === active}
          compte={fmt.nombre(resume[COMPTE_ANNONCES[p.cle]])}
          onClick={() => router.replace(`?${requeteDeLaPastilleAnnonces(params, p.cle)}`)}
        >
          {t(p.cle)}
        </PuceDeFiltre>
      ))}
    </RangeeDePuces>
  );
}

/**
 * Les onglets soulignés du bureau (dès `lg`, maquette a-1) : les pastilles, puis « Vendus, loués » et
 * « Archivés » — les deux tuiles d'avant, gardées. Chacun est le lien de son filtre ; l'actif ramène à
 * « Toutes ». La rangée défile dans son cadre si elle manque de place, jamais la page.
 */
export function OngletsAnnonces({ resume, className }: { readonly resume: ResumeDuPortefeuille; readonly className?: string }) {
  const t = useTranslations('propertyDashboard.annonces.pastilles');
  const fmt = useFormatteurs();
  const searchParams = useSearchParams();
  const params = new URLSearchParams(searchParams.toString());
  const active = pastilleAnnoncesActive(params);
  return (
    <nav aria-label={t('aria')} className={cn('min-w-0 overflow-x-auto [scrollbar-width:none]', className)}>
      <ul className="flex gap-5 border-b border-border">
        {ONGLETS_ANNONCES.map((o) => {
          const actif = o.cle === active;
          return (
            <li key={o.cle} className="flex-none">
              <Link
                href={`?${requeteDeLaPastilleAnnonces(params, actif && o.cle !== 'toutes' ? 'toutes' : o.cle)}`}
                replace
                aria-current={actif ? 'true' : undefined}
                className={cn(
                  'relative flex items-center gap-1.5 whitespace-nowrap pb-2.5 pointer-coarse:min-h-controle text-sm font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring',
                  actif
                    ? 'text-foreground after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:bg-primary'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {t(o.cle)}
                <span className="text-xs tabular-nums text-muted-foreground">{fmt.nombre(resume[COMPTE_ANNONCES[o.cle]])}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/**
 * La jauge du quota d'annonces (`GET /api/me/quota`) : discrète en bas de liste au téléphone, fine à
 * côté des onglets au bureau. Elle dit ce qu'elle compte — les annonces ACTIVES (ADR-0097 § 6 : le
 * quota ne regarde pas la visibilité), pas les annonces en ligne que montre la maquette.
 */
export function JaugeDuQuota({
  used,
  limit,
  offre = null,
  presentation,
  className,
}: {
  readonly used: number;
  readonly limit: number;
  /** TCK-2908 — le nom de l'offre de l'agence (« Pro ») : « Offre Pro » à droite du texte ; rien sans lui. */
  readonly offre?: string | null;
  readonly presentation: 'telephone' | 'bureau';
  readonly className?: string;
}) {
  const t = useTranslations('propertyDashboard.annonces.quota');
  const texte = t('texte', { used, limit });
  const definition = t('definition');
  const nomDeLOffre = offre ? (
    <span data-testid="offre-du-quota" className="flex-none text-ui text-muted-foreground">
      {t('offre', { nom: offre })}
    </span>
  ) : null;
  const jauge = (
    <Progress
      aria-label={t('aria')}
      value={Math.min(used, limit)}
      max={Math.max(limit, 1)}
      ton={used >= limit ? 'warning' : 'primary'}
      className={presentation === 'telephone' ? 'mt-2.5' : 'mt-1'}
    />
  );
  if (presentation === 'telephone') {
    return (
      <section aria-label={t('aria')} data-testid="jauge-du-quota" className={cn('rounded-xl bg-muted/60 p-4', className)}>
        <p className="flex items-baseline gap-2 text-sm tabular-nums">
          <span className="min-w-0 flex-1">{texte}</span>
          {nomDeLOffre}
        </p>
        <p className="text-ui text-muted-foreground">{definition}</p>
        {jauge}
      </section>
    );
  }
  return (
    <section aria-label={t('aria')} data-testid="jauge-du-quota" title={definition} className={cn('w-[calc(var(--spacing)*65.56)] flex-none pb-1', className)}>
      <p className="flex items-baseline gap-2 text-ui tabular-nums">
        <span className="min-w-0 flex-1">{texte}</span>
        {nomDeLOffre}
      </p>
      {jauge}
    </section>
  );
}

/**
 * TCK-2638 — au téléphone (sous `lg`), « Afficher les 20 suivants » : la liste s'allonge (`voir`), la
 * page reste la première. Au-delà de 100 biens montrés (la borne de l'API), la pagination reprend.
 */
export function AfficherLesSuivants({ meta, className }: { readonly meta: PaginationMeta; readonly className?: string }) {
  const t = useTranslations('propertyDashboard.pagination');
  const fmt = useFormatteurs();
  const searchParams = useSearchParams();
  if (!suivantsProposes(meta)) return null;
  const affiches = meta.per_page;
  return (
    <div className={cn('text-center', className)}>
      <p className="text-ui tabular-nums text-muted-foreground">
        {t('affiches', { shown: fmt.nombre(affiches), total: fmt.nombre(meta.total) })}
      </p>
      <Link
        href={`?${requeteDesSuivants(new URLSearchParams(searchParams.toString()), meta.per_page)}`}
        replace
        scroll={false}
        className={cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'mt-3 h-12 w-full')}
      >
        {t('suivants', { count: Math.min(20, meta.total - affiches) })}
      </Link>
    </div>
  );
}
