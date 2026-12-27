'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Loader2, ShieldCheck } from 'lucide-react';

import { ValeurChangeeAilleurs } from '@/components/forms/ValeurChangeeAilleurs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ErrorState } from '@/components/feedback';
import { Skeleton } from '@/components/ui/skeleton';
import { CapabilityMatrix } from './CapabilityMatrix';
import { ApiError } from '@/lib/api';
import { useChangeRoleCapabilities, useUpdateAgencyRole } from '@/lib/queries/agency-roles';
import { useCapabilityCatalogue } from '@/lib/queries/capabilities';
import { isCreatableBaseType } from '@/types/agency-role';
import type { AgencyRole, CapabilityValue } from '@/types/agency-role';
import { useSaisieRelue } from '@/hooks/useSaisieRelue';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { AUCUN_GESTE, capacitesAffichees, gestesRestants, gestesVers } from './gestes-sur-les-capacites';
import { useNomDuRole } from './nomDuRole';

interface AgencyRoleEditorProps {
  readonly agencyId: number;
  readonly role: AgencyRole;
  /** `false` → matrice et champs en lecture seule (pas de `roles.edit_custom`). */
  readonly canEdit: boolean;
  /** P291.07 (TCK-3443) — capacités lues, et sans `roles.edit_custom` : la lecture seule s'explique. */
  readonly editionFermee?: boolean;
  /** Combien de champs sont modifiés ; `0` au démontage. À passer stable. */
  readonly onModifies?: (nombre: number) => void;
}

/** Deux listes de capacités portent-elles le même ensemble ? L'ordre ne compte pas. */
function sameSet(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((v) => set.has(v));
}

interface SaisieDuRole {
  readonly name: string;
  readonly description: string;
}

const memeChampDuRole = (_: keyof SaisieDuRole, a: string, b: string): boolean => a.trim() === b.trim();
const AUCUNE: readonly CapabilityValue[] = [];

/**
 * TCK-279 (AC11) — panneau droit de `/app/agency/roles`.
 *
 * ## Deux requêtes, deux boutons, une seule intention — et pourquoi
 *
 * L'API sépare l'identité du rôle (`PATCH .../roles/{r}`) de ses capacités
 * (`PUT .../roles/{r}/capabilities`, ce qui est ajouté et retiré, P330.07). Cet écran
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
export function AgencyRoleEditor({ agencyId, role, canEdit, editionFermee = false, onModifies }: AgencyRoleEditorProps) {
  const t = useTranslations('admin.roles');
  const tCommon = useTranslations('common.actions');
  const nomDuRole = useNomDuRole();
  const messageErreur = useMessageErreurApi();

  // TCK-3507 (P291.05) — on ne change pas le rôle qu'on porte soi-même : l'écran le dit au lieu d'offrir un refus.
  const sonPropreRole = !role.is_system && canEdit && role.own_role_locked === true;
  const avisDuSysteme = isCreatableBaseType(role.base_profile_type) ? 'editor.system_notice' : 'editor.system_notice_not_clonable';
  const readOnly = role.is_system || !canEdit || sonPropreRole;

  // TCK-3569 (P303.02), TCK-3579 (P303.09) — le MÊME rôle relu : seuls les champs touchés gardent la saisie.
  const saisie = useSaisieRelue<SaisieDuRole>(
    { name: role.name, description: role.description ?? '' },
    memeChampDuRole,
  );
  const { name, description } = saisie.valeurs;
  // P330.07 — les capacités, elles, suivent toujours la relecture : seuls les gestes de la personne s'y ajoutent.
  const lues = role.capabilities ?? AUCUNE;
  const [gestes, setGestes] = useState(AUCUN_GESTE);
  const [luesSuivies, setLuesSuivies] = useState(lues);
  if (!sameSet(luesSuivies, lues)) {
    setLuesSuivies(lues);
    setGestes(gestesRestants(lues, gestes));
  }
  const capabilities = capacitesAffichees(lues, gestes);
  const aEcrire = gestesVers(lues, capabilities);
  const [saved, setSaved] = useState(false);
  // P350.08 (TCK-4042) — le dernier geste a enregistré l'identité, puis s'est vu refuser les capacités.
  const [identiteSeule, setIdentiteSeule] = useState(false);

  /**
   * Le rôle sélectionné peut changer sans que ce composant soit démonté (la
   * liste est à côté, pas au-dessus). Sans remise à zéro, l'éditeur afficherait
   * les brouillons du rôle PRÉCÉDENT sur le rôle courant — et un « Enregistrer »
   * les y écrirait. Ajusté PENDANT LE RENDU : un effet peindrait d'abord l'écran faux.
   */
  const [roleAffiche, setRoleAffiche] = useState(role.id);
  if (roleAffiche !== role.id) {
    setRoleAffiche(role.id);
    saisie.annuler();
    setGestes(AUCUN_GESTE);
    setSaved(false);
    setIdentiteSeule(false);
  }

  const catalogueQuery = useCapabilityCatalogue();
  const updateRole = useUpdateAgencyRole(agencyId, role.id);
  const changeCapabilities = useChangeRoleCapabilities(agencyId, role.id);

  const identityDirty = saisie.modifies.has('name') || saisie.modifies.has('description');
  const capabilitiesDirty = aEcrire.cochees.length > 0 || aEcrire.decochees.length > 0;
  const dirty = identityDirty || capabilitiesDirty;
  const nombreDeModifies = saisie.modifies.size + (capabilitiesDirty ? 1 : 0);
  useEffect(() => {
    onModifies?.(nombreDeModifies);
    return () => onModifies?.(0);
  }, [onModifies, nombreDeModifies]);
  const isPending = updateRole.isPending || changeCapabilities.isPending;

  function reset() {
    saisie.annuler();
    setGestes(AUCUN_GESTE);
    setSaved(false);
    setIdentiteSeule(false);
  }

  async function save() {
    setSaved(false);
    setIdentiteSeule(false);
    if (identityDirty) {
      await updateRole.mutateAsync({
        name: name.trim(),
        description: description.trim() === '' ? null : description.trim(),
      });
    }
    if (capabilitiesDirty) {
      try {
        await changeCapabilities.mutateAsync({ add_capabilities: aEcrire.cochees, remove_capabilities: aEcrire.decochees });
      } catch (err) {
        // Une coupure ne dit pas si les capacités sont passées : seul un refus de l'API le dit.
        setIdentiteSeule(identityDirty && err instanceof ApiError);
        throw err;
      }
    }
    setSaved(true);
  }

  const error = updateRole.error ?? changeCapabilities.error ?? null;

  /** La ligne d'un champ touché dont la valeur enregistrée a changé entre-temps. */
  const changee = (champ: keyof SaisieDuRole, champId: string, valeur: string) =>
    saisie.changees.has(champ) && !readOnly ? (
      <ValeurChangeeAilleurs valeur={valeur} champId={champId} onReprendre={() => saisie.reprendre(champ)} />
    ) : null;

  return (
    <section className="space-y-6" data-testid="agency-role-editor">
      {role.is_system || editionFermee || sonPropreRole ? (
        <p
          className="flex items-start gap-2 rounded-xl border border-border bg-muted/50 px-4 py-3 text-sm text-muted-foreground"
          data-testid={role.is_system ? 'agency-role-system-notice' : 'agency-role-lecture-seule'}
        >
          <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {t(role.is_system ? avisDuSysteme : sonPropreRole ? 'editor.own_role' : 'editor.lecture_seule')}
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
            onChange={(e) => saisie.saisir('name', e.target.value)}
          />
          {changee('name', 'agency-role-name', role.name)}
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
            onChange={(e) => saisie.saisir('description', e.target.value)}
          />
          {changee('description', 'agency-role-description', role.description ?? '')}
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
            onChange={(liste) => setGestes(gestesVers(lues, liste))}
            readOnly={readOnly}
            baseProfileType={role.base_profile_type}
          />
        )}
      </div>

      {error ? (
        <div className="space-y-1 text-sm text-destructive" role="alert">
          <p>{messageErreur(error)}</p>
          {identiteSeule ? <p>{t('editor.identite_seule')}</p> : null}
        </div>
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
