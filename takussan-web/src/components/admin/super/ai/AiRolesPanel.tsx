'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { EtatDeLecture } from '@/components/admin/super/briques/PageDeConsole';
import { Geste, usePeutAgir } from '@/components/admin/super/briques/Geste';
import { RecapitulatifDuGeste } from '@/components/admin/super/briques/RecapitulatifDuGeste';
import { StatusBadge } from '@/components/console';
import { DataTable, type DataTableColumn } from '@/components/console/DataTable';
import { Button } from '@/components/ui/button';
import { deleteAdminAiRole } from '@/lib/queries/super-admin';
import { clesDeLIa, optionsDeLIa } from '@/lib/queries/super-admin-ia';
import { cn } from '@/lib/utils';
import type { AdminAiRolesResponse, AiModelLink, AiProvider, AiRoleRow } from '@/types/super-admin';

import { AiChainDialog } from './AiChainDialog';
import { DerniereEvaluationComplete, LancerLEvaluationComplete } from './AiEvaluationSuitePanel';
import { chaineSansFournisseurPret, rolesEnIncoherence } from './incoherences';
import { MarqueSansTarif, useEtatDuFournisseur, useTelephoneIa } from './pieces';

const GESTE_DE_REGLAGE = 'platform.ai.manage' as const;

/**
 * TCK-3078 — l'onglet Rôles : une phrase d'aide et l'évaluation complète en tête (déplacée de Coûts), puis la table
 * Rôle · Fournisseur · Modèle · État · actions. La ligne d'un rôle par qui un usage actif échoue (aucun fournisseur
 * « Prêt » dans sa chaîne) est en `warning`, et son action devient « Choisir un autre modèle… ».
 *
 * À garder (audit 13 § 10) : la chaîne de bascule entière se règle dans `AiChainDialog` (maillons, monter, descendre,
 * retirer, ajouter, évaluation du candidat) ; les maillons de repli et la source (« Configuration par défaut » /
 * « Réglé ici ») restent lisibles sous le modèle et le rôle. « Réinitialiser… » passe par le récapitulatif (TCK-3070).
 * Au téléphone : en lecture, sans aucun geste.
 */
/** Le petit bouton d'une ligne (« Changer… », « Réinitialiser… ») : 28 px, 12 px — maquette `console-f13-ia` a-0. */
const BOUTON_DE_LIGNE = 'h-[1.75rem] gap-1.5 px-2.5 text-detail leading-normal';

/**
 * L'ordre de lecture des rôles, celui de la maquette `console-f13-ia` a-0 : le travail visible d'abord (rédaction,
 * extraction), puis le reste. L'API rend l'ordre de `config/ai.php` ; un rôle inconnu de cette liste vient à la fin,
 * dans l'ordre de l'API.
 */
const ORDRE_DES_ROLES: readonly string[] = ['redaction', 'extraction', 'raisonnement', 'embedding', 'vision', 'transcription'];
const rangDu = (role: string) => {
  const i = ORDRE_DES_ROLES.indexOf(role);
  return i === -1 ? ORDRE_DES_ROLES.length : i;
};

export function AiRolesPanel() {
  const t = useTranslations('superAdmin.ia.roles');
  const tNoms = useTranslations('superAdmin.pages.ai.roles.names');
  const etatDu = useEtatDuFournisseur();
  const queryClient = useQueryClient();
  const telephone = useTelephoneIa();
  const lecteur = usePeutAgir('platform.ai.view');
  const [modifie, setModifie] = useState<AiRoleRow | null>(null);
  const [aReinitialiser, setAReinitialiser] = useState<AiRoleRow | null>(null);
  const roles = useQuery(optionsDeLIa.roles(lecteur));
  const usages = useQuery(optionsDeLIa.usages(lecteur));

  const fournisseurs: AiProvider[] = roles.data?.data.providers ?? [];
  const lignes = [...(roles.data?.data.roles ?? [])].sort((x, y) => rangDu(x.role) - rangDu(y.role));
  const reglerLaChaine = (row: AiRoleRow) => {
    setModifie(row);
    // TCK-3635 (P303.10) — la liste a pu vieillir : le dialogue part d'elle, et dit ce que la relecture y change.
    void roles.refetch();
  };
  const panne = !roles.data && roles.isError;
  const enIncoherence = rolesEnIncoherence(lignes, usages.data?.data ?? [], fournisseurs);
  const nomDu = (cle: string) => fournisseurs.find((f) => f.key === cle)?.legal_name ?? cle;
  const chaineLue = (chaine: readonly AiModelLink[]) => chaine.map((m) => `${nomDu(m.provider)} · ${m.model}`).join(' → ');

  const colonnes: DataTableColumn<AiRoleRow>[] = [
    {
      id: 'role',
      header: t('colonnes.role'),
      cell: (row) => (
        <span className="flex flex-col">
          <span className={cn(enIncoherence.has(row.role) && 'font-semibold')}>{tNoms(row.role)}</span>
          <span className="text-detail text-muted-foreground">{row.source === 'database' ? t('sourceConsole') : t('sourceConfig')}</span>
        </span>
      ),
    },
    {
      id: 'fournisseur',
      header: t('colonnes.fournisseur'),
      className: 'w-[9.375rem]',
      cell: (row) => (row.chain[0] ? nomDu(row.chain[0].provider) : <span className="text-muted-foreground">—</span>),
    },
    {
      id: 'modele',
      header: t('colonnes.modele'),
      className: 'w-[10.625rem]',
      cell: (row) =>
        row.chain[0] ? (
          <span className="flex flex-col">
            <span className="break-all">{row.chain[0].model}</span>
            {row.chain.length > 1 ? (
              <span className="text-detail whitespace-normal text-muted-foreground" title={chaineLue(row.chain.slice(1))}>
                {row.role === 'embedding' ? t('premierSeul') : t('repli', { count: row.chain.length - 1 })}
              </span>
            ) : null}
          </span>
        ) : (
          <span className="text-muted-foreground">{t('aucunModele')}</span>
        ),
    },
    {
      id: 'etat',
      header: t('colonnes.etat'),
      className: 'w-[12.5rem]',
      cell: (row) => (
        <>
          {row.chain.length === 0 ? (
            <StatusBadge label={t('etatAucun')} tone="neutral" />
          ) : chaineSansFournisseurPret(row.chain, fournisseurs) ? (
            <StatusBadge label={etatDu(fournisseurs.find((f) => f.key === row.chain[0].provider))} tone="attention" />
          ) : (
            <StatusBadge label={t('etatPret')} tone="success" />
          )}
          <MarqueSansTarif modeles={row.unpriced} />
        </>
      ),
    },
    ...(telephone
      ? []
      : [
          {
            id: 'actions',
            header: t('colonnes.actions'),
            headerSrOnly: true,
            align: 'end' as const,
            className: 'w-[11.875rem]',
            cell: (row: AiRoleRow) => (
              <Geste geste={GESTE_DE_REGLAGE}>
                <div className="flex justify-end gap-2">
                  {row.source === 'database' ? (
                    <Button size="sm" variant="ghost" className={BOUTON_DE_LIGNE} onClick={() => setAReinitialiser(row)}>
                      {t('reinitialiser')}
                    </Button>
                  ) : null}
                  <Button size="sm" variant={enIncoherence.has(row.role) ? 'default' : 'outline'} className={BOUTON_DE_LIGNE} onClick={() => reglerLaChaine(row)}>
                    {enIncoherence.has(row.role) ? t('choisirUnAutreModele') : t('modifier')}
                  </Button>
                </div>
              </Geste>
            ),
          },
        ]),
  ];

  return (
    <div className="space-y-4 max-md:pt-5" data-testid="onglet-roles">
      {/* Lecture des rôles en échec : la panne seule (maquette a-5) — ni l'aide, ni l'évaluation complète d'une
          configuration qu'on n'a pas pu lire. */}
      {panne ? null : (
        <div className="flex flex-wrap items-center gap-3">
          <p className="min-w-0 flex-1 text-[0.8125rem] text-muted-foreground">{t('aide')}</p>
          {telephone ? null : <LancerLEvaluationComplete />}
        </div>
      )}
      <EtatDeLecture chargement={roles.isPending && lecteur} erreur={roles.error} donnee={roles.data} onRetry={() => void roles.refetch()} quoi="liste" panne="ia">
        <DataTable
          caption={t('legende')}
          columns={colonnes}
          rows={lignes}
          rowKey={(row) => row.role}
          rowProps={(row) =>
            enIncoherence.has(row.role)
              ? { id: `role-${row.role}`, 'data-incoherent': '', className: 'bg-warning/[0.07] [&>td:first-child]:shadow-[inset_2px_0_0_var(--warning)]' }
              : { id: `role-${row.role}` }
          }
        />
      </EtatDeLecture>
      {panne ? null : <DerniereEvaluationComplete />}

      {modifie ? (
        <AiChainDialog open onOpenChange={(o) => { if (!o) setModifie(null); }} row={lignes.find((r) => r.role === modifie.role) ?? modifie} providers={fournisseurs} />
      ) : null}

      <RecapitulatifDuGeste<AdminAiRolesResponse>
        ouvert={aReinitialiser !== null}
        surChangementOuvert={(o) => { if (!o) setAReinitialiser(null); }}
        titre={aReinitialiser ? t('recapReinitialiser.titre', { role: tNoms(aReinitialiser.role) }) : ''}
        effet={aReinitialiser ? <p>{t('recapReinitialiser.effet', { role: tNoms(aReinitialiser.role) })}</p> : null}
        changements={
          aReinitialiser
            ? [{ cle: 'chaine', libelle: t('recapReinitialiser.chaine'), avant: chaineLue(aReinitialiser.chain) || '—', apres: t('recapReinitialiser.parDefaut') }]
            : undefined
        }
        libelleConfirmer={t('recapReinitialiser.verbe')}
        ton="primary"
        repliDErreur={t('recapReinitialiser.echec')}
        surConfirmer={() => deleteAdminAiRole((aReinitialiser as AiRoleRow).role)}
        surSucces={(donnees) => {
          queryClient.setQueryData(clesDeLIa.roles(), donnees);
          // La chaîne d'un usage dérive de celle de son rôle : la lecture des usages est périmée.
          return queryClient.invalidateQueries({ queryKey: clesDeLIa.usages() });
        }}
      />
    </div>
  );
}
