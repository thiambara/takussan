'use client';

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { cn } from '@/lib/utils';
import { direLesMontants, montantsDe, unMontantPositif, type AvecAutresDevises } from '@/lib/format/par-devise';

/** Les chiffres de l'ancien accueil de l'agent (`AgentMeMetrics`). */
export interface ChiffresDeLAgent {
  readonly properties_managed?: unknown;
  readonly pipeline_total?: unknown;
  readonly tasks_open?: unknown;
  readonly tasks_overdue?: unknown;
  readonly commissions_month?: unknown;
  /** TCK-2855 — mes biens gérés sans aucune photo. */
  readonly properties_without_photo?: unknown;
  /** TCK-2855 — mes commissions dues, pas encore versées (un décimal, parfois servi en chaîne). */
  readonly commissions_upcoming?: unknown;
  /** P268.07 — la devise de ces deux montants ; une autre devise suit dans `other_currencies`. */
  readonly currency?: string | null;
  readonly other_currencies?: AvecAutresDevises<'commissions_month' | 'commissions_upcoming'>['other_currencies'];
}

const nombre = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null);

/** Les cibles des cases : la liste que chaque chiffre compte. */
export const CIBLES_DES_CHIFFRES = {
  biens: '/app/properties?only_mine=1',
  // TCK-2596 AC2 — « Mes clients » aux étapes vivantes (`filter[stage_group]=active`, serveur).
  prospects: '/app/customers?vue=mes-clients&stage_group=active',
  taches: '/app/tasks?filter[due]=overdue,today,upcoming,none&filter[assigned_to]=me',
  commissions: '/app/commissions',
  rapport: '/app/reports',
} as const;

interface MesChiffresProps {
  readonly chiffres: ChiffresDeLAgent;
  /** Le compte de mes clients à relancer (`filter[follow_up]=1&filter[referent]=me`), s'il est lu. */
  readonly aRelancer: number | null;
  readonly mois: string;
  /** Au bureau, « Voir le rapport du mois » est porté par l'intertitre du bloc. */
  readonly sansPied?: boolean;
  readonly className?: string;
}

/**
 * « Mes chiffres » (maquette `ChiffresAgent`) : les quatre chiffres de l'ancien accueil, en petit, chacun
 * un lien vers sa liste ; le pied mène au rapport du mois.
 */
export function MesChiffres({ chiffres, aRelancer, mois, sansPied, className }: MesChiffresProps) {
  const t = useTranslations('journee.chiffres');
  const f = useFormatteurs();
  const enRetard = nombre(chiffres.tasks_overdue) ?? 0;
  const valeur = (v: unknown) => {
    const n = nombre(v);
    return n === null ? '—' : f.nombre(n);
  };
  // TCK-2856 — « 3 sans photo », « 310 000 F à venir » : une sous-ligne à zéro (ou absente) se tait.
  const sansPhoto = nombre(chiffres.properties_without_photo) ?? 0;
  // P268.07 — un montant par devise, celle de l'agence d'abord.
  const enDevises = (cle: 'commissions_month' | 'commissions_upcoming') =>
    montantsDe({ [cle]: nombre(chiffres[cle]) ?? 0, other_currencies: chiffres.other_currencies }, cle, chiffres.currency);
  const commissions = (cle: 'commissions_month' | 'commissions_upcoming') => direLesMontants(enDevises(cle), f.montantCourt);
  const cases: readonly { readonly cle: keyof typeof CIBLES_DES_CHIFFRES; readonly libelle: string; readonly valeur: string; readonly contexte: string | null; readonly alerte?: boolean }[] = [
    { cle: 'biens', libelle: t('biens'), valeur: valeur(chiffres.properties_managed), contexte: sansPhoto > 0 ? t('sansPhoto', { n: sansPhoto }) : null },
    { cle: 'prospects', libelle: t('prospects'), valeur: valeur(chiffres.pipeline_total), contexte: aRelancer !== null && aRelancer > 0 ? t('aRelancer', { n: aRelancer }) : null },
    { cle: 'taches', libelle: t('taches'), valeur: valeur(chiffres.tasks_open), contexte: enRetard > 0 ? t('dontEnRetard', { n: enRetard }) : t('aucuneEnRetard'), alerte: enRetard > 0 },
    { cle: 'commissions', libelle: t('commissions', { mois }), valeur: nombre(chiffres.commissions_month) === null ? '—' : commissions('commissions_month'), contexte: unMontantPositif(enDevises('commissions_upcoming')) ? t('aVenir', { montant: commissions('commissions_upcoming') }) : null },
  ];
  return (
    <div data-slot="mes-chiffres" className={cn('overflow-hidden rounded-xl border border-border bg-card', className)}>
      <div className="grid grid-cols-2 gap-px bg-border/70">
        {cases.map((c) => (
          <Link
            key={c.cle}
            href={CIBLES_DES_CHIFFRES[c.cle]}
            aria-label={t('ouvrir', { libelle: c.libelle, valeur: c.valeur, vers: t(`vers.${c.cle}`) })}
            className="block min-h-21 bg-card px-3.5 py-3 outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <span className="flex items-center gap-1 text-ui text-muted-foreground">
              <span className="min-w-0 flex-1 text-pretty">{c.libelle}</span>
              <ChevronRight className="size-4 flex-none" aria-hidden="true" />
            </span>
            <span className="mt-0.5 block font-display text-xl font-semibold tabular-nums tracking-titre">{c.valeur}</span>
            {c.contexte ? <span className={cn('block text-xs tabular-nums', c.alerte ? 'text-destructive' : 'text-muted-foreground')}>{c.contexte}</span> : null}
          </Link>
        ))}
      </div>
      {sansPied ? null : (
        <Link
          href={CIBLES_DES_CHIFFRES.rapport}
          className="flex h-11 items-center gap-1 border-t border-border/70 px-3.5 text-sm font-medium text-primary outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <span className="flex-1">{t('rapport')}</span>
          <ChevronRight className="size-4 flex-none" aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}
