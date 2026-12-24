'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Loader2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useCreateAgencyRole } from '@/lib/queries/agency-roles';
import { ASSIGNABLE_BASE_TYPES } from '@/types/agency-role';
import type { AgencyRole, AgencyRoleBaseType } from '@/types/agency-role';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';

import { useNomDuRole } from './nomDuRole';

/** Valeur repère de « ne cloner aucun rôle » : une valeur vide n'est pas une option du Select. */
const AUCUNE_SOURCE = '__none__';

interface CreateRoleDialogProps {
  readonly agencyId: number;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** Rôles de l'agence — source des options de clonage. */
  readonly roles: readonly AgencyRole[];
  /** Rôle pré-sélectionné comme source, quand on arrive par « Cloner ». */
  readonly cloneFrom: AgencyRole | null;
  /**
   * P291.07 (TCK-3443) — capacités lues, et sans `roles.edit_custom` : le rôle créé ne se modifiera
   * plus, le dialogue ne promet donc pas de cocher ensuite ses capacités.
   */
  readonly editionFermee?: boolean;
  readonly onCreated: (role: AgencyRole) => void;
}

/**
 * TCK-279 (AC3 / AC11) — création d'un rôle, éventuellement par clonage.
 *
 * ## La primitive `Select`, et la dépendance entre les deux listes
 *
 * Le choix du type de profil pilote la liste des sources de clonage : l'API
 * refuse un `clone_from` d'un autre `base_profile_type`. Changer le type
 * remet donc la source à « aucune ». La charte interdit le sélecteur natif
 * visible : les deux listes passent par `Select`. « Aucune source » est une
 * valeur repère (`AUCUNE_SOURCE`), car une valeur vide n'est pas une option.
 *
 * ## `service_provider` n'est pas proposé
 *
 * `ASSIGNABLE_BASE_TYPES` l'exclut : `service_provider_profiles` ne porte
 * pas de `agency_role_id` (le profil est user-scopé et collabore avec N
 * agences). Un rôle qu'on ne peut assigner à personne serait une promesse
 * vide — la question est ouverte et ticketée à part (TCK-315).
 */
export function CreateRoleDialog({
  agencyId,
  open,
  onOpenChange,
  roles,
  cloneFrom,
  editionFermee = false,
  onCreated,
}: CreateRoleDialogProps) {
  const t = useTranslations('admin.roles');
  const tCommon = useTranslations('common.actions');
  const nomDuRole = useNomDuRole();
  const messageErreur = useMessageErreurApi();
  const create = useCreateAgencyRole(agencyId);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [baseType, setBaseType] = useState<AgencyRoleBaseType>(
    cloneFrom?.base_profile_type ?? 'agent',
  );
  const [cloneId, setCloneId] = useState<number | null>(cloneFrom?.id ?? null);

  /**
   * Le dialogue n'est pas démonté entre deux ouvertures : sans cette
   * réinitialisation, « Cloner » sur un second rôle rouvrirait le formulaire
   * rempli avec le premier.
   *
   * Ajusté pendant le rendu et non dans un effet : le formulaire ne doit
   * JAMAIS être peint avec les valeurs de l'ouverture précédente, fût-ce une
   * image. Le jeton compare la source, pas seulement `open` — deux clics
   * « Cloner » d'affilée sans fermeture intermédiaire changent `cloneFrom`
   * sans changer `open`.
   */
  const token = open ? `${cloneFrom?.id ?? 'new'}` : 'closed';
  // Initialisé à `'closed'` et NON à `token` : monté déjà ouvert, le
  // dialogue doit aussi se préremplir. Initialiser au jeton courant rendait
  // le premier rendu « déjà synchronisé » et laissait le formulaire vide —
  // invisible tant que le dialogue naît fermé, ce qui est le cas de
  // `AgencyRolesConsole`, mais faux pour tout autre appelant.
  const [syncedToken, setSyncedToken] = useState('closed');
  if (syncedToken !== token) {
    setSyncedToken(token);
    if (open) {
      // Le suffixe passe par next-intl : un gabarit interpolé est
      // précisément ce que `scripts/check-i18n.mjs` ne sait PAS voir (limite
      // documentée dans son en-tête), donc rien ne l'aurait signalé.
      setName(cloneFrom ? t('create.clone_name', { name: nomDuRole(cloneFrom) }) : '');
      setDescription('');
      setBaseType(cloneFrom?.base_profile_type ?? 'agent');
      setCloneId(cloneFrom?.id ?? null);
      create.reset();
    }
  }

  const clonableSources = roles.filter(
    (r) => r.base_profile_type === baseType && r.is_clonable,
  );

  const submit = async () => {
    const created = await create.mutateAsync({
      name: name.trim(),
      base_profile_type: baseType,
      description: description.trim() === '' ? null : description.trim(),
      clone_from: cloneId,
    });
    onOpenChange(false);
    onCreated(created.data);
  };

  const typeLabel = (type: AgencyRoleBaseType): string => {
    const key = `list.groups.${type}`;
    return t.has(key) ? t(key) : type;
  };

  const optionsType = ASSIGNABLE_BASE_TYPES.map((type) => ({ value: type, label: typeLabel(type) }));
  const optionsSource = [
    { value: AUCUNE_SOURCE, label: t('create.clone_from_none') },
    ...clonableSources.map((r) => ({ value: String(r.id), label: nomDuRole(r) })),
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('create.title')}</DialogTitle>
          <DialogDescription>{t(editionFermee ? 'create.description_sans_modification' : 'create.description')}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="create-role-name">{t('editor.name_label')}</Label>
            <Input
              id="create-role-name"
              profil="mots"
              value={name}
              placeholder={t('editor.name_placeholder')}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="create-role-base-type">{t('create.base_type_label')}</Label>
            <Select
              value={baseType}
              disabled={cloneFrom !== null}
              onValueChange={(next) => {
                if (next === null) return;
                setBaseType(next as AgencyRoleBaseType);
                setCloneId(null);
              }}
              items={optionsType}
            >
              <SelectTrigger id="create-role-base-type" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {optionsType.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="create-role-clone-from">{t('create.clone_from_label')}</Label>
            <Select
              value={cloneId === null ? AUCUNE_SOURCE : String(cloneId)}
              onValueChange={(next) => {
                if (next === null) return;
                setCloneId(next === AUCUNE_SOURCE ? null : Number(next));
              }}
              items={optionsSource}
            >
              <SelectTrigger id="create-role-clone-from" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {optionsSource.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="create-role-description">{t('editor.description_label')}</Label>
            <Textarea
              id="create-role-description"
              profil="texte-long"
              rows={2}
              value={description}
              placeholder={t('editor.description_placeholder')}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          {create.error ? (
            <p className="text-sm text-destructive" role="alert">
              {messageErreur(create.error)}
            </p>
          ) : null}
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={create.isPending}
          >
            {tCommon('cancel')}
          </Button>
          <Button disabled={create.isPending || name.trim() === ''} onClick={() => void submit().catch(() => undefined)}>
            {create.isPending ? (
              <Loader2 className="mr-1 size-4 animate-spin" aria-hidden="true" />
            ) : null}
            {create.isPending ? t('create.submitting') : t('create.submit')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
