'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, PhoneOff, Star } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { ErrorState } from '@/components/feedback';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/context/AuthContext';
import { usePerimer } from '@/hooks/useEcriture';
import { ApiError, messageErreurApi } from '@/lib/api';
import { erreurRemplaceLEcran } from '@/lib/nature-de-l-erreur';
import {
  PROPERTY_COLLABORATORS_QUERY_KEY,
  collaboratorName,
  designatePrimaryCollaborator,
  fetchPropertyCollaborators,
  type CollaboratorRole,
  type PropertyCollaboratorsPayload,
} from '@/lib/queries/property-collaborators';

import { PartDeCommission } from './PartDeCommission';

interface PropertyCollaboratorsPanelProps {
  readonly propertyId: number;
}

const ROLES: readonly CollaboratorRole[] = ['agent', 'manager', 'co_owner', 'viewer'];

/**
 * TCK-504 — **qui répond pour ce bien, et le choisir.**
 *
 * La fiche de l'espace pro n'avait aucun écran de collaborateurs (relevé du ticket) : ce panneau
 * les liste, distingue celui qui répond, et permet d'en désigner un autre en un geste. Il dit en
 * clair ce que le choix change — la personne que la fiche publique nomme, qui reçoit les messages
 * et les demandes, et dont le numéro s'affiche.
 *
 * Le badge suit qui répond RÉELLEMENT (`collaborator_id`) : une marque posée sur un agent devenu
 * inactif est dite « Choisi, indisponible », et la phrase nomme le repli qui répond à sa place.
 *
 * Un bien sans choix n'a pas l'air mal configuré : le repli (l'agent invité le premier, sinon le
 * propriétaire) est énoncé sobrement, sans alerte. Seul un `agent` porte le bouton, et seulement
 * pour qui peut désigner (`can_designate`, la règle de l'endpoint dite par le serveur) ; le serveur
 * refuse le reste de toute façon, et son refus s'affiche tel quel.
 *
 * TCK-3308 (P278.07) — quand l'annonce ne sert aucun numéro (`has_phone`), le panneau le signale : la
 * désignation reste permise et le bien en ligne, mais aucun visiteur ne peut appeler.
 */
export function PropertyCollaboratorsPanel({ propertyId }: PropertyCollaboratorsPanelProps) {
  const t = useTranslations('propertyDashboard.collaborators');
  const tRacine = useTranslations();
  const { token } = useAuth();
  const queryClient = useQueryClient();
  const perimer = usePerimer();
  const router = useRouter();
  const queryKey = PROPERTY_COLLABORATORS_QUERY_KEY.list(propertyId);

  const query = useQuery<PropertyCollaboratorsPayload, ApiError>({
    queryKey,
    queryFn: () => fetchPropertyCollaborators(token ?? '', propertyId),
    enabled: !!token,
    retry: false,
  });

  const designation = useMutation<PropertyCollaboratorsPayload, unknown, number>({
    mutationFn: (collaboratorId) => designatePrimaryCollaborator(token ?? '', propertyId, collaboratorId),
    onSuccess: (payload) => {
      void perimer('bien', [propertyId]);
      queryClient.setQueryData(queryKey, payload);
      // TCK-3512 — l'en-tête et la carte du responsable lisent le contact principal servi par la page.
      router.refresh();
    },
  });

  if (erreurRemplaceLEcran(query)) {
    // Un refus de lecture (le bien n'est pas de ceux que l'appelant voit) ne s'affiche pas : la
    // page elle-même l'aurait déjà refusé.
    if (query.error?.status === 401 || query.error?.status === 403) return null;
    // TCK-2639 — toute autre panne LE DIT (le bloc rendait `null` : « qui répond » disparaissait sans
    // trace), avec de quoi réessayer.
    return (
      <section className="rounded-xl bg-card p-6" data-testid="property-collaborators" aria-labelledby="property-collaborators-title">
        <h2 id="property-collaborators-title" className="text-base font-semibold text-foreground">
          {t('title')}
        </h2>
        <ErrorState
          className="mt-4"
          message={t('lectureEnEchec')}
          onRetry={() => void query.refetch()}
          retryLabel={tRacine('common.actions.retry')}
        />
      </section>
    );
  }

  const rows = query.data?.data ?? [];
  const contact = query.data?.primary_contact;
  const source = contact?.source ?? null;
  const peutDesigner = query.data?.can_designate === true;

  return (
    <section className="rounded-xl bg-card p-6" data-testid="property-collaborators" aria-labelledby="property-collaborators-title">
      <header>
        <h2 id="property-collaborators-title" className="text-base font-semibold text-foreground">
          {t('title')}
        </h2>
        <p className="mt-1 text-xs text-pretty text-muted-foreground">{t('explanation')}</p>
      </header>

      {query.isPending ? (
        <div className="mt-4 space-y-2" aria-hidden="true">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : (
        <>
          {source ? (
            <p className="mt-4 text-sm text-pretty text-foreground" data-testid="primary-contact-source">
              {source === 'designated_unavailable'
                ? t('source.designated_unavailable', { repli: contact?.collaborator_id != null ? 'agent' : 'owner' })
                : t(`source.${source}`)}
            </p>
          ) : null}

          {contact?.has_phone === false ? (
            <p role="status" className="mt-2 flex items-start gap-2 text-sm text-foreground">
              <PhoneOff className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
              <span className="min-w-0 text-pretty">{t('sansNumero')}</span>
            </p>
          ) : null}

          {rows.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">{t('empty')}</p>
          ) : (
            <ul className="mt-4 divide-y divide-border">
              {rows.map((row) => {
                const repond = contact?.collaborator_id === row.id;
                const role = ROLES.includes(row.role) ? t(`roles.${row.role}`) : row.role;
                const designable = peutDesigner && row.role === 'agent' && !row.is_primary;
                const enCours = designation.isPending && designation.variables === row.id;

                return (
                  <li
                    key={row.id}
                    className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-3"
                    data-testid={`collaborator-${row.id}`}
                  >
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-foreground">
                        <span className="truncate">{collaboratorName(row)}</span>
                        {repond && source === 'designated' ? (
                          <Badge>
                            <Star aria-hidden="true" />
                            {t('badge.designated')}
                          </Badge>
                        ) : repond ? (
                          <Badge variant="outline">{t('badge.default')}</Badge>
                        ) : row.is_primary ? (
                          <Badge variant="secondary">{t('badge.unavailable')}</Badge>
                        ) : null}
                      </p>
                      <p className="text-xs text-muted-foreground">{role}</p>
                    </div>
                    {designable ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="min-h-11 shrink-0 sm:min-h-0"
                        disabled={designation.isPending}
                        onClick={() => designation.mutate(row.id)}
                        aria-label={t('designateFor', { name: collaboratorName(row) })}
                      >
                        {enCours ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
                        {t('designate')}
                      </Button>
                    ) : null}
                    {row.role === 'agent' && row.commission_share !== undefined ? <PartDeCommission propertyId={propertyId} row={row} /> : null}
                  </li>
                );
              })}
            </ul>
          )}

          {designation.isError ? (
            <p role="alert" className="mt-3 text-sm text-destructive">
              {messageErreurApi(designation.error, tRacine, t('error'))}
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
