'use client';

import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { EtatDeLecture } from '@/components/admin/super/briques/PageDeConsole';
import { Geste, usePeutAgir } from '@/components/admin/super/briques/Geste';
import { useGardeDoubleFacteur } from '@/components/auth/garde-double-facteur-contexte';
import { StatusBadge } from '@/components/console';
import { DataTable, type DataTableColumn } from '@/components/console/DataTable';
import { Button } from '@/components/ui/button';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { avecGardeDoubleFacteur } from '@/lib/double-facteur';
import { testAdminAiProvider } from '@/lib/queries/super-admin';
import { optionsDeLIa } from '@/lib/queries/super-admin-ia';
import type { AiProvider, AiProviderTestResponse } from '@/types/super-admin';
import { ERREURS_APPEL_IA } from './codes-erreur-appel';
import { useTelephoneIa } from './pieces';

/** Les refus de la passerelle qu'écrit `AiProviderController::test` dans `error_code` ; les échecs d'appel sont dans `ERREURS_APPEL_IA`. */
const ERREURS_CONNUES: Record<string, string> = {
  'ai.role_unassigned': 'roleUnassigned',
  'ai.providers_unavailable': 'providersUnavailable',
  'ai.refused.kill_switch': 'refusedKillSwitch',
  'ai.refused.budget': 'refusedBudget',
  'ai.refused.forbidden': 'refused',
  'ai.refused.sensitive_data': 'refused',
  'ai.refused.data_class': 'refused',
};

/**
 * TCK-2385 (ADR-0076 §3), TCK-2450 (ADR-0085 §4) — un fournisseur est prêt, sans clé, ou sur une adresse non acceptée, et
 * se teste s'il est prêt. Aucun champ pour la clé ni l'adresse ; l'hôte seul s'affiche, quand c'est lui le défaut.
 *
 * TCK-3078 — Fournisseur · Clé · Modèles · Rôles servis (lus sur les chaînes des rôles) · « Tester la connexion »
 * (`platform.ai.manage`, absent au téléphone). La ligne d'un fournisseur qui n'est pas prêt est en `warning`.
 */
export function AiProvidersPanel() {
  const t = useTranslations('superAdmin.pages.ai.providers');
  const tIa = useTranslations('superAdmin.ia.fournisseurs');
  const tNoms = useTranslations('superAdmin.pages.ai.roles.names');
  const tAppel = useTranslations('superAdmin.pages.ai.callErrors');
  const telephone = useTelephoneIa();
  const lecteur = usePeutAgir('platform.ai.view');
  const messageErreur = useMessageErreurApi();
  const garde = useGardeDoubleFacteur();
  const [results, setResults] = useState<Record<string, AiProviderTestResponse['data']>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const query = useQuery(optionsDeLIa.fournisseurs(lecteur));
  const roles = useQuery(optionsDeLIa.roles(lecteur));
  const rolesServis = (cle: string) =>
    (roles.data?.data.roles ?? []).filter((r) => r.chain.some((m) => m.provider === cle)).map((r) => tNoms(r.role));
  const test = useMutation({
    mutationFn: (key: string) => avecGardeDoubleFacteur(() => testAdminAiProvider(key), garde),
    onMutate: (key) => setErrors((current) => ({ ...current, [key]: '' })),
    onSuccess: (response, key) => setResults((current) => ({ ...current, [key]: response.data })),
    // Un refus de l'API (clé absente, modèle sans tarif) porte son message localisé : on l'affiche.
    onError: (error, key) => {
      setResults((current) => {
        const { [key]: _retire, ...reste } = current;
        return reste;
      });
      setErrors((current) => ({ ...current, [key]: messageErreur(error, t('testError')) }));
    },
  });

  const libelleEchec = (code: string | null) => {
    if (code && ERREURS_CONNUES[code]) return t(`testErrors.${ERREURS_CONNUES[code]}`);
    if (code && ERREURS_APPEL_IA[code]) return tAppel(ERREURS_APPEL_IA[code]);
    return t('testFailed');
  };

  const columns: DataTableColumn<AiProvider>[] = [
    { id: 'name', header: t('name'), cell: (row) => <span className="font-semibold">{row.legal_name}</span> },
    {
      id: 'status',
      header: tIa('cle'),
      cell: (row) => (
        <div className="space-y-1">
          <StatusBadge label={row.selectable ? t('statusReady') : row.reason === 'host_not_allowed' ? t('statusHostNotAllowed') : row.reason === 'training_opt_out_undeclared' ? t('statusTrainingOptOutUndeclared') : t('statusKeyMissing')} tone={row.selectable ? 'success' : 'attention'} />
          {row.reason === 'host_not_allowed' && row.host ? <p className="text-xs text-muted-foreground">{t('host', { host: row.host })}</p> : null}
        </div>
      ),
    },
    { id: 'models', header: t('models'), cell: (row) => (row.models.length > 0 ? row.models.join(', ') : '—') },
    {
      id: 'roles',
      header: tIa('rolesServis'),
      cell: (row) => {
        const servis = rolesServis(row.key);
        return servis.length > 0 ? servis.join(', ') : <span className="text-muted-foreground">{tIa('aucunRole')}</span>;
      },
    },
    ...(telephone ? [] : [{
      id: 'test',
      header: t('test'),
      headerSrOnly: true,
      align: 'end' as const,
      cell: (row: AiProvider) => {
        const result = results[row.key];
        const error = errors[row.key];
        return (
          <div className="flex flex-col items-end gap-1">
            <Geste geste="platform.ai.manage">
              <Button size="sm" variant="outline" className="h-[1.75rem] gap-1.5 px-2.5 text-detail leading-normal" disabled={!row.selectable || test.isPending} onClick={() => test.mutate(row.key)}>{t('test')}</Button>
            </Geste>
            {result ? (
              result.ok ? (
                <span className="text-sm text-muted-foreground">{t('testOk', { model: result.model, duration: result.duration_ms ?? 0 })}</span>
              ) : (
                <span className="flex flex-col items-end text-sm text-destructive">
                  <span>{libelleEchec(result.error_code)}</span>
                  {result.error_code && !ERREURS_CONNUES[result.error_code] && !ERREURS_APPEL_IA[result.error_code] ? <span className="text-xs text-muted-foreground">{t('testErrorCode', { code: result.error_code })}</span> : null}
                </span>
              )
            ) : null}
            {error ? <span className="text-sm text-destructive" role="alert">{error}</span> : null}
          </div>
        );
      },
    }]),
  ];

  return (
    <EtatDeLecture chargement={query.isPending && lecteur} erreur={query.error} onRetry={() => void query.refetch()} quoi="liste" panne="ia">
      <DataTable
        caption={t('caption')}
        columns={columns}
        rows={query.data?.data ?? []}
        rowKey={(row) => row.key}
        rowProps={(row) => (row.selectable ? {} : { 'data-pas-pret': '', className: 'bg-warning/[0.07]' })}
      />
    </EtatDeLecture>
  );
}
