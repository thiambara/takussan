'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { PageDeConsole } from '@/components/admin/super/briques';
import { ONGLETS_DE_PAGE } from '@/components/console/PageHeader';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { requeteAvec, useVueDansLUrl } from '@/hooks/useVueDansLUrl';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { aSuivreDuResume, CLE_RESUME_DES_PAIEMENTS, fetchResumeDesPaiements } from '@/lib/queries/super-admin-coque';
import { QUEUE_STALE_TIME_MS } from '@/lib/queries/super-admin-queues';
import { REQUETE_SOUS_MD } from '@/lib/seuils-d-ecran';
import { cn } from '@/lib/utils';
import type { PaymentWindow } from '@/types/super-admin';

import { FileASuivre } from './paiements/FileASuivre';
import { NotificationsDesFournisseurs } from './paiements/NotificationsDesFournisseurs';

/**
 * TCK-3042 (audit 10, chantier A ; décisions 1a, 6a, 7a) — **« Paiements » : l'argent qui n'arrive pas**, en une
 * lecture : combien, chez qui (agence, bien, locataire), depuis combien de jours, sur les 30 derniers jours par défaut.
 *
 *  · onglet « À suivre » : quatre chiffres-filtres (En retard · En échec · Restitutions échues · Non appariés), puis
 *    la file nommée, triée par retard puis par montant, totalisée en pied ; chaque ligne mène à la fiche de l'agence
 *    (la relance reste à l'agence, décision 6a) ;
 *  · onglet « Notifications des fournisseurs » : le journal des webhooks de PAIEMENT (décision 1a), rejouable sous
 *    phrase puis second facteur. Les SMS et WhatsApp restent lisibles, repliés sous « Autres canaux », tant que Santé
 *    ne les lit pas (exception de TCK-3042).
 *
 * « En échec », « en retard » et « sans fournisseur » ne sont pas recalculés ici : ce sont les définitions uniques de
 * `PaymentSupervisionService`, côté API. Le résumé est lu sous la clé de la colonne (`CLE_RESUME_DES_PAIEMENTS`) : la
 * pastille de l'entrée vaut le compte « À suivre » de cette page.
 *
 * Tout l'état est dans l'URL (`onglet`, `jours`, `motif`, `fournisseur`, `page`…), borné avant d'être envoyé. Au
 * téléphone : la file seule, aucun rejeu (les notifications se lisent depuis un ordinateur).
 */

export type Jours = 7 | 30;

export const FENETRE_DE: Readonly<Record<Jours, PaymentWindow>> = { 7: 'last_7_days', 30: 'last_30_days' };

type Onglet = 'a-suivre' | 'notifications';

export function PaymentsConsole() {
  const t = useTranslations('superAdmin.paiements');
  const tPage = useTranslations('superAdmin.pages.payments');
  const fmt = useFormatteurs();
  const { params, remplacer } = useVueDansLUrl();
  // Au téléphone, la file seule : les notifications (et leur rejeu) ne sont pas RENDUES, pas seulement cachées.
  const telephone = useMatchesMedia(REQUETE_SOUS_MD);
  const jours: Jours = params.get('jours') === '7' ? 7 : 30;
  const onglet: Onglet = !telephone && params.get('onglet') === 'notifications' ? 'notifications' : 'a-suivre';

  const resume = useQuery({ queryKey: CLE_RESUME_DES_PAIEMENTS, queryFn: fetchResumeDesPaiements, staleTime: QUEUE_STALE_TIME_MS });
  const totaux = resume.data?.data.totals?.[FENETRE_DE[jours]];
  const aSuivre = aSuivreDuResume(resume.data, FENETRE_DE[jours]);

  const fenetres = ([30, 7] as const).map((j) => ({ value: String(j), label: t(`fenetre.${j}`) }));
  const actions = (
    <>
      {resume.dataUpdatedAt ? (
        <span className="text-detail tabular-nums text-muted-foreground max-md:hidden" data-testid="paiements-a-jour">
          {t('aJourA', { heure: fmt.heure(resume.dataUpdatedAt) })}
        </span>
      ) : null}
      <Select
        value={String(jours)}
        onValueChange={(v) => remplacer({ jours: v === '7' ? '7' : null, page: null })}
        items={fenetres}
      >
        <SelectTrigger aria-label={t('fenetre.aria')} className="max-md:hidden">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {fenetres.map((f) => (
            <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  );

  const onglets = telephone ? null : (
    <nav aria-label={t('onglets.aria')} data-testid="paiements-onglets" {...ONGLETS_DE_PAGE} className="flex gap-6 overflow-x-auto border-b border-border [scrollbar-width:none]">
      {(
        [
          ['a-suivre', t('onglets.aSuivre'), aSuivre],
          ['notifications', t('onglets.notifications'), totaux?.unmatched.count],
        ] as const
      ).map(([id, libelle, compte]) => {
        const actif = id === onglet;
        return (
          <Link
            key={id}
            href={requeteAvec(params, { onglet: id === 'notifications' ? 'notifications' : null, page: null, motif: null, fournisseur: null })}
            aria-current={actif ? 'page' : undefined}
            data-onglet={id}
            className={cn(
              'relative inline-flex flex-none items-center gap-1.5 rounded-sm pb-3 text-onglet font-medium whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring',
              actif
                ? 'text-foreground after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:bg-primary'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {libelle}
            {compte ? (
              <span
                data-testid={`paiements-compte-${id}`}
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

  // L'en-tête en objet : la garde `aucun-title-porteur-de-donnee` (TCK-361) lit tout attribut `title` de ce dossier.
  // Au téléphone, la maquette n'a ni sous-titre ni actions (la fenêtre et l'heure passent sur la ligne « à jour ») :
  // sans eux, l'en-tête sort du flux (`PageHeader`, `enTeteVide`) et le contenu part sous la barre.
  const entete = { title: tPage('title'), description: telephone ? undefined : tPage('subtitle', { jours }), actions: telephone ? undefined : actions };

  return (
    <PageDeConsole {...entete} sousNavigation={onglets}>
      {onglet === 'notifications' ? (
        <NotificationsDesFournisseurs nonAppariees={totaux?.unmatched.count} />
      ) : (
        <FileASuivre
          jours={jours}
          telephone={telephone}
          resume={resume.data?.data}
          resumeEtat={{ chargement: resume.isPending, erreur: resume.error, donnee: resume.data, onRetry: () => void resume.refetch() }}
          aJourA={resume.dataUpdatedAt ? fmt.heure(resume.dataUpdatedAt) : null}
        />
      )}
    </PageDeConsole>
  );
}
