'use client';

import { useCallback, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Loader2, ShieldCheck } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ErrorState } from '@/components/feedback';
import { Skeleton } from '@/components/ui/skeleton';
import { CapabilityMatrix } from './CapabilityMatrix';
import { useSyncRoleCapabilities, useUpdateAgencyRole } from '@/lib/queries/agency-roles';
import { useCapabilityCatalogue } from '@/lib/queries/capabilities';
import type { AgencyRole, CapabilityValue } from '@/types/agency-role';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { useNomDuRole } from './nomDuRole';

interface AgencyRoleEditorProps {
  readonly agencyId: number;
  readonly role: AgencyRole;
  /** `false` → matrice et champs en lecture seule (pas de `roles.edit_custom`). */
  readonly canEdit: boolean;
  /** P291.07 (TCK-3443) — capacités lues, et sans `roles.edit_custom` : la lecture seule s'explique. */
  readonly editionFermee?: boolean;
}

/** Deux listes de capacités portent-elles le même ensemble ? L'ordre ne compte pas. */
function sameSet(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((v) => set.has(v));
}

/**
 * TCK-279 (AC11) — panneau droit de `/app/agency/roles`.
 *
 * ## Deux requêtes, deux boutons, une seule intention — et pourquoi
 *
 * L'API sépare l'identité du rôle (`PATCH .../roles/{r}`) de ses capacités
 * (`PUT .../roles/{r}/capabilities`, un *remplacement en bloc*). Cet écran
 * les présente comme une seule action « Enregistrer », et n'envoie **que ce
 * qui a changé** : éditer un nom ne rejoue pas le sync des capacités.
 *
 * Ce n'est pas une optimisation. Le sync purge le cache de capacités du rôle
 * (`AgencyRoleCapabilityCache`) et réécrit le pivot pour tous les profils
 * attachés ; le déclencher sur une correction de faute de frappe ferait payer
 * à des utilisateurs tiers un geste qui ne les concerne pas.
 *
 * ## Un rôle système s'affiche entièrement, et ne s'enregistre pas
 *
 * `AgencyRolePolicy::update` refuse `is_system` **avant** de regarder la
 * capacité : il n'existe aucun utilisateur pour qui ce formulaire aboutirait.
 * Le montrer en lecture seule est donc l'état honnête — et c'est ce qu'on
 * veut voir pour décider quoi cloner.
 */
export function AgencyRoleEditor({ agencyId, role, canEdit, editionFermee = false }: AgencyRoleEditorProps) {
  const t = useTranslations('admin.roles');
  const tCommon = useTranslations('common.actions');
  const nomDuRole = useNomDuRole();
  const messageErreur = useMessageErreurApi();

  // TCK-3507 (P291.05) — on ne change pas le rôle qu'on porte soi-même : l'écran le dit au lieu d'offrir un refus.
  const sonPropreRole = !role.is_system && canEdit && role.own_role_locked === true;
  const readOnly = role.is_system || !canEdit || sonPropreRole;

  const [name, setName] = useState(role.name);
  const [description, setDescription] = useState(role.description ?? '');
  const [capabilities, setCapabilities] = useState<CapabilityValue[]>([
    ...(role.capabilities ?? []),
  ]);
  const [saved, setSaved] = useState(false);

  /**
   * Le rôle sélectionné peut changer sans que ce composant soit démonté (la
   * liste est à côté, pas au-dessus). Sans resynchronisation, l'éditeur
   * afficherait les brouillons du rôle PRÉCÉDENT sur le rôle courant — et un
   * « Enregistrer » les y écrirait.
   *
   * Ajusté PENDANT LE RENDU, pas dans un effet. C'est le patron que React
   * documente pour « un état dérivé d'une prop qui change » : le rendu est
   * rejoué immédiatement avec les bonnes valeurs, sans que le DOM ait
   * jamais porté les anciennes. Un `useEffect` peindrait d'abord l'écran
   * faux — et `react-hooks/set-state-in-effect` le refuse pour cette raison.
   */
  const [reference, setReference] = useState(role);
  if (reference !== role) {
    setReference(role);
    // TCK-3569 (P303.02) — le MÊME rôle relu : seuls les champs touchés gardent la saisie. Sans cela, une capacité
    // retirée par un autre admin resterait cochée, et repartirait avec un simple changement de nom.
    const autre = reference.id !== role.id;
    if (autre || name.trim() === reference.name) setName(role.name);
    if (autre || description.trim() === (reference.description ?? '')) setDescription(role.description ?? '');
    if (autre || sameSet(capabilities, reference.capabilities ?? [])) setCapabilities([...(role.capabilities ?? [])]);
    if (autre) setSaved(false);
  }

  const catalogueQuery = useCapabilityCatalogue();
  const updateRole = useUpdateAgencyRole(agencyId, role.id);
  const syncCapabilities = useSyncRoleCapabilities(agencyId, role.id);

  const identityDirty =
    name.trim() !== role.name || description.trim() !== (role.description ?? '');
  const capabilitiesDirty = !sameSet(capabilities, role.capabilities ?? []);
  const dirty = identityDirty || capabilitiesDirty;
  const isPending = updateRole.isPending || syncCapabilities.isPending;

  const reset = useCallback(() => {
    setName(role.name);
    setDescription(role.description ?? '');
    setCapabilities([...(role.capabilities ?? [])]);
    setSaved(false);
  }, [role]);

  const save = useCallback(async () => {
    setSaved(false);
    if (identityDirty) {
      await updateRole.mutateAsync({
        name: name.trim(),
        description: description.trim() === '' ? null : description.trim(),
      });
    }
    if (capabilitiesDirty) {
      await syncCapabilities.mutateAsync({ capabilities });
    }
    setSaved(true);
  }, [
    identityDirty,
    capabilitiesDirty,
    updateRole,
    syncCapabilities,
    name,
    description,
    capabilities,
  ]);

  const error = useMemo(
    () => updateRole.error ?? syncCapabilities.error ?? null,
    [updateRole.error, syncCapabilities.error],
  );

  return (
    <section className="space-y-6" data-testid="agency-role-editor">
      {role.is_system || editionFermee || sonPropreRole ? (
        <p
          className="flex items-start gap-2 rounded-xl border border-border bg-muted/50 px-4 py-3 text-sm text-muted-foreground"
          data-testid={role.is_system ? 'agency-role-system-notice' : 'agency-role-lecture-seule'}
        >
          <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {t(role.is_system ? 'editor.system_notice' : sonPropreRole ? 'editor.own_role' : 'editor.lecture_seule')}
        </p>
      ) : null}

      <div className="space-y-4 rounded-xl border border-border bg-card p-4">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          {t('editor.details_heading')}
        </h2>
        <div className="space-y-2">
          <Label htmlFor="agency-role-name">{t('editor.name_label')}</Label>
          <Input
            id="agency-role-name"
            profil="mots"
            // P164.04 (TCK-1808) — un rôle système n'est jamais éditable : son champ montre le
            // nom affiché ailleurs dans la console, pas le défaut français rangé.
            value={role.is_system ? nomDuRole(role) : name}
            disabled={readOnly || isPending}
            placeholder={t('editor.name_placeholder')}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="agency-role-description">{t('editor.description_label')}</Label>
          <Textarea
            id="agency-role-description"
            profil="texte-long"
            rows={2}
            value={description}
            disabled={readOnly || isPending}
            // TCK-2676 — un champ qu'on ne peut pas remplir n'invite pas à écrire (rôle système).
            placeholder={readOnly ? undefined : t('editor.description_placeholder')}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
      </div>

      <div className="space-y-3">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            {t('editor.capabilities_heading')}
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">{t('editor.capabilities_hint')}</p>
        </div>

        {catalogueQuery.isLoading ? (
          <Skeleton className="h-40 rounded-xl" aria-hidden="true" />
        ) : catalogueQuery.isError || !catalogueQuery.data ? (
          <ErrorState
            message={messageErreur(catalogueQuery.error, t('errors.load'))}
            onRetry={() => void catalogueQuery.refetch()}
            retryLabel={tCommon('retry')}
          />
        ) : (
          <CapabilityMatrix
            catalogue={catalogueQuery.data.data}
            value={capabilities}
            onChange={setCapabilities}
            readOnly={readOnly}
            baseProfileType={role.base_profile_type}
          />
        )}
      </div>

      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {messageErreur(error)}
        </p>
      ) : null}
      {saved && !dirty ? (
        <p className="text-sm text-accent" role="status">
          {t('editor.saved')}
        </p>
      ) : null}

      {readOnly ? null : (
        <div className="flex items-center gap-2">
          <Button disabled={!dirty || isPending || name.trim() === ''} onClick={() => void save().catch(() => undefined)}>
            {isPending ? (
              <Loader2 className="mr-1 size-4 animate-spin" aria-hidden="true" />
            ) : null}
            {isPending ? t('editor.saving') : t('editor.save')}
          </Button>
          {dirty ? (
            <Button variant="ghost" disabled={isPending} onClick={reset}>
              {t('editor.reset')}
            </Button>
          ) : null}
        </div>
      )}
    </section>
  );
}
