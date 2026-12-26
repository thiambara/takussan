'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Plus } from 'lucide-react';

import { DialogueDeSortie } from '@/components/forms/DialogueDeSortie';
import { Geste, PageDeConsole } from '@/components/admin/super/briques';
import { ONGLETS_DE_PAGE } from '@/components/console/PageHeader';
import { Button } from '@/components/ui/button';
import { useDemanderAvant } from '@/hooks/useDemanderAvant';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { requeteAvec, useVueDansLUrl, valeurBornee } from '@/hooks/useVueDansLUrl';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import { fetchAdminPlans } from '@/lib/queries/super-admin';
import { REQUETE_SOUS_MD } from '@/lib/seuils-d-ecran';
import { cn } from '@/lib/utils';

import { AbonnementsDesAgences, requeteDesAbonnements } from './AbonnementsDesAgences';
import { PlansDeLaPlateforme } from './PlansDeLaPlateforme';
import { CLE_DES_PLANS } from './plans';

/**
 * TCK-3046 (audit 10, chantier C, décisions 2a et 8a) — **« Abonnements »** : qui paie quoi, et les plans que la
 * plateforme propose.
 *
 *  · deux onglets en URL (`?onglet=`) : « Abonnements des agences » (défaut : agence, plan, essai, impayé, prochaine
 *    échéance — `GET admin/subscriptions`, TCK-3045) et « Plans » (table lisible : prix, commission, essai, quotas,
 *    agences, revenu) ;
 *  · un plan s'édite dans un panneau (`?plan=<id>` ou `?plan=nouveau`) qui dit l'impact ; « Enregistrer… » ouvre
 *    l'avant / après (`RecapitulatifDuGeste`), puis le second facteur ;
 *  · au téléphone : tout se lit, rien ne s'édite — ni panneau, ni « Nouveau plan… ».
 *
 * Page réservée au `super_admin` : la garde serveur rend « Réservé » avant toute lecture (`plans/page.tsx`).
 */

export const ONGLETS = ['agences', 'plans'] as const;
export type OngletDesAbonnements = (typeof ONGLETS)[number];

export function Abonnements() {
  const t = useTranslations('superAdmin.abonnements');
  const tPage = useTranslations('superAdmin.pages.plans');
  const fmt = useFormatteurs();
  const { params, remplacer } = useVueDansLUrl();
  const telephone = useMatchesMedia(REQUETE_SOUS_MD);
  // TCK-3807 (P331.08, ADR-0154) — l'en-tête (« Nouveau plan… ») et la table remplacent tous deux le plan ouvert.
  const [modifies, setModifies] = useState(0);
  const { demander, ...sortie } = useDemanderAvant(modifies > 0);
  const onglet: OngletDesAbonnements = valeurBornee(params, 'onglet', ONGLETS) ?? 'agences';

  // Le compte de l'onglet « Plans » : la même requête que la table (une seule lecture, partagée par le cache).
  const plans = useQuery({ queryKey: CLE_DES_PLANS, queryFn: fetchAdminPlans });
  const comptePlans = plans.data?.data.length;
  // Le compte de l'onglet « Abonnements des agences » (maquette) : le total de la vue par défaut, même clé que la table.
  const abonnements = useQuery(requeteDesAbonnements(new URLSearchParams()));
  const comptes: Record<OngletDesAbonnements, number | undefined> = { agences: abonnements.data?.meta.total, plans: comptePlans };

  const onglets = (
    <nav aria-label={t('onglets.aria')} data-testid="abonnements-onglets" {...ONGLETS_DE_PAGE} className="flex gap-6 overflow-x-auto border-b border-border [scrollbar-width:none]">
      {ONGLETS.map((id) => {
        const actif = id === onglet;
        const compte = comptes[id];
        return (
          <Link
            key={id}
            href={requeteAvec(params, { onglet: id === 'agences' ? null : id, page: null, plan: null, etat: null, recherche: null })}
            aria-current={actif ? 'page' : undefined}
            data-onglet={id}
            className={cn(
              'relative inline-flex flex-none items-center gap-1.5 rounded-sm pb-3 text-onglet font-medium whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring',
              actif
                ? 'text-foreground after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:bg-primary'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {t(`onglets.${id}`)}
            {compte !== undefined && compte > 0 ? (
              <span
                data-testid={`abonnements-compte-${id}`}
                className={cn(
                  'inline-flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full px-1.5 text-[0.6875rem] font-semibold tabular-nums leading-none',
                  actif ? 'bg-primary text-primary-foreground' : 'bg-foreground/[0.07] text-encre-douce',
                )}
              >
                {fmt.nombre(compte)}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );

  // « Nouveau plan… » : onglet Plans, au bureau, sous le geste du `super_admin` (AC1, AC6).
  const actions =
    onglet === 'plans' && !telephone ? (
      <Geste geste={GESTE_SUPER_ADMIN}>
        <Button type="button" onClick={() => { if (params.get('plan') !== 'nouveau') demander(() => remplacer({ plan: 'nouveau' })); }} data-testid="abonnements-nouveau-plan">
          <Plus className="size-4" aria-hidden="true" />
          {t('nouveauPlan')}
        </Button>
      </Geste>
    ) : undefined;

  // L'en-tête en objet : la garde `aucun-title-porteur-de-donnee` (TCK-361) lit tout attribut `title` de ce dossier.
  // Clôture 2026-12-04 — au téléphone, ni sous-titre ni actions (aucune maquette n'en dessine) : l'en-tête sort du flux.
  const entete = { title: tPage('title'), description: telephone ? undefined : tPage('subtitle'), actions };

  return (
    <PageDeConsole {...entete} sousNavigation={onglets}>
      {onglet === 'plans' ? <PlansDeLaPlateforme telephone={telephone} demander={demander} onModifies={setModifies} /> : <AbonnementsDesAgences telephone={telephone} />}
      <DialogueDeSortie {...sortie} nombre={modifies} />
    </PageDeConsole>
  );
}
