'use client';

import { useTranslations } from 'next-intl';
import { useApiQuery } from '@/hooks/useApiQuery';
import { direLesMontants, type MontantEnDevise } from '@/lib/format/par-devise';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { debutDeLaMinute } from '@/components/visits/onglet-des-visites';
import { aujourdHuiADakar } from '@/components/payments/locataire/resume';
import { carteDuLoyer } from '@/lib/accueil/carte-du-loyer';
import { useResumeDuLoyer } from '@/lib/queries/payments';
import type { ResumeDuLoyer } from '@/types/invoice';
import type { Persona } from '@/lib/navigation/personas';
import type { PaginatedResponse } from '@/types/api';
import type { PropertyVisit } from '@/types/visit';

interface VisiteDuLocataire {
  readonly scheduled_at: string | null;
  readonly property: { readonly title: string } | null;
}

interface VueDuLocataire {
  readonly data: {
    readonly role: string;
    readonly metrics: {
      readonly visits_upcoming?: readonly VisiteDuLocataire[];
    };
  };
}

export interface Rappel {
  /** Ce qui est à payer sans retard : le prochain loyer, ou un dû du jour ; sans échéance, des pénalités seules. */
  readonly loyer: { readonly montants: readonly MontantEnDevise[]; readonly echeance: string | null } | null;
  /** Des échéances passées : tout ce qui est dû, pénalités comprises. */
  readonly retard: { readonly nombre: number; readonly montants: readonly MontantEnDevise[] } | null;
  /** La prochaine visite (confirmée pour le personnel, à venir pour le client). */
  readonly visite: { readonly date: string; readonly bien: string | null } | null;
}

const AUCUN: Rappel = { loyer: null, retard: null, visite: null };

/** Les personas qui lisent leur vue de locataire (`/api/dashboard/me`, rôle `tenant`). */
const LECTEURS_DE_LA_VUE_LOCATAIRE: ReadonlySet<Persona> = new Set(['locataire', 'client']);
/** Les personas qui ont des visites à mener (`/api/property-visits`, portée du personnel ou du bailleur). */
const MENEURS_DE_VISITES: ReadonlySet<Persona> = new Set(['agent', 'admin-agence', 'bailleur', 'hote']);

/**
 * TCK-2493 — ce qui attend le persona, pour la carte de rappel de l'accueil et le détail de la ligne
 * « Loyer » du menu « Mon espace » (TCK-2494). Deux lectures existantes, jamais un endpoint neuf :
 *
 * - locataire et client : le dû par `GET /api/me/rent-summary`, le total de sa page « Paiements » (TCK-4073 : l'impayé du
 *   tableau de bord taisait les pénalités et comptait la caution), et ses visites par la vue `tenant` de `/api/dashboard/me` ;
 * - bailleur, agent, admin, hôte : la prochaine visite CONFIRMÉE de `/api/property-visits`, une ligne
 *   (`per_page=1`, `fields[…]` minimal) — les compteurs, eux, sont ceux du menu.
 *
 * `actif: false` : aucune lecture (l'accueil d'un anonyme, un menu fermé).
 */
export function useRappelDuPersona(persona: Persona | null, { actif = true }: { readonly actif?: boolean } = {}): Rappel {
  const lireLaVue = actif && persona !== null && LECTEURS_DE_LA_VUE_LOCATAIRE.has(persona);
  const lireLesVisites = actif && persona !== null && MENEURS_DE_VISITES.has(persona);
  const { data: vue } = useApiQuery<VueDuLocataire>(['navigation-publique', 'rappel', 'dashboard-me'], '/api/dashboard/me', {
    enabled: lireLaVue,
    staleTime: 60_000,
  });
  const { data: resume } = useResumeDuLoyer({ enabled: lireLaVue });
  const { data: visites } = useApiQuery<PaginatedResponse<PropertyVisit>>(
    ['navigation-publique', 'rappel', 'prochaine-visite'],
    '/api/property-visits',
    {
      enabled: lireLesVisites,
      staleTime: 60_000,
      params: {
        fields: { property_visits: ['id', 'property_id', 'scheduled_at', 'status'], properties: ['id', 'title'] },
        filter: { status: 'confirmed', scheduled_at_min: debutDeLaMinute(new Date()) },
        include: ['property'],
        sort: ['scheduled_at'],
        page: 1,
        per_page: 1,
      },
    },
  );

  if (lireLaVue) {
    const visite = vue?.data.role === 'tenant' ? (vue.data.metrics.visits_upcoming?.find((v) => v.scheduled_at) ?? null) : null;
    return {
      ...duDuLocataire(resume?.data),
      visite: visite?.scheduled_at ? { date: visite.scheduled_at, bien: visite.property?.title ?? null } : null,
    };
  }
  if (lireLesVisites) {
    const v = visites?.data[0];
    return { ...AUCUN, visite: v?.scheduled_at ? { date: v.scheduled_at, bien: v.property?.title ?? null } : null };
  }
  return AUCUN;
}

/** Le dû du locataire : la règle de la carte « Loyer » de son accueil (`carteDuLoyer`), le même total. */
function duDuLocataire(resume: ResumeDuLoyer | undefined): Pick<Rappel, 'loyer' | 'retard'> {
  const carte = carteDuLoyer(resume, aujourdHuiADakar());
  if (carte?.genre === 'du') {
    const items = resume?.items ?? [];
    return carte.joursDeRetard !== null
      ? { loyer: null, retard: { nombre: new Set(items.map((i) => i.lease_payment_id)).size, montants: carte.total } }
      : { loyer: { montants: carte.total, echeance: items.find((i) => i.kind !== 'late_fee')?.due_date ?? null }, retard: null };
  }
  const prochain = carte?.genre === 'aJour' ? carte.prochain : null;
  return { loyer: prochain ? { montants: [{ currency: prochain.currency ?? resume?.currency, montant: prochain.amount }], echeance: prochain.due_date } : null, retard: null };
}

/**
 * Ce que la ligne « Loyer » de « Moi » et de « Mon espace » dit du dû (TCK-2494 AC2), dans l'ordre
 * de la carte de rappel : un retard avant l'échéance à venir — le montant en retard EST ce qui est dû.
 */
export function useDetailDuLoyer(rappel: Rappel): string | null {
  const t = useTranslations('navigationPublique.rappel.loyer');
  const f = useFormatteurs();
  if (rappel.retard) return t('retardLigne', { montant: direLesMontants(rappel.retard.montants, f.montant) });
  if (rappel.loyer) {
    const montant = direLesMontants(rappel.loyer.montants, f.montant);
    return rappel.loyer.echeance ? t('detail', { montant, date: f.date(rappel.loyer.echeance, { day: 'numeric', month: 'short' }) }) : t('detailSansDate', { montant });
  }
  return null;
}
