'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Plus, ShieldCheck } from 'lucide-react';

import { DialogueDeSortie } from '@/components/forms/DialogueDeSortie';
import { EchecDeLecture, EmptyState, ErrorState } from '@/components/feedback';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { AgencyRoleEditor } from './AgencyRoleEditor';
import { AgencyRolesList, LISTE_DES_ROLES } from './AgencyRolesList';
import { CreateRoleDialog } from './CreateRoleDialog';
import { DeleteRoleDialog } from './DeleteRoleDialog';
import { repliDeLaListe } from '@/lib/focus-de-ligne';
import { erreurRemplaceLEcran } from '@/lib/nature-de-l-erreur';
import { useAgencyRoles } from '@/lib/queries/agency-roles';
import { useCanAll, useMyCapabilities } from '@/hooks/useCan';
import { useDemanderAvant } from '@/hooks/useDemanderAvant';
import { useFocusFinal } from '@/hooks/useFocusFinal';
import type { AgencyRole } from '@/types/agency-role';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { useAttendreLesLectures, useLecturesDuServeur } from '@/lib/lectures-du-serveur';

/**
 * Références figées hors composant : `useCanAll` mémoïse sur la RÉFÉRENCE du
 * tableau, un littéral inline en recréerait une à chaque rendu.
 */
const CAP_CREATE = ['roles.create_custom'] as const;
const CAP_EDIT = ['roles.edit_custom'] as const;
const CAP_DELETE = ['roles.delete_custom'] as const;

interface AgencyRolesConsoleProps {
  readonly agencyId: number;
}

/**
 * TCK-279 (AC11) — écran `/app/agency/roles` : la liste à gauche, l'éditeur à
 * droite.
 *
 * ## Les gestes sont gardés par CAPACITÉ, pas par type de profil (AC12)
 *
 * `roles.create_custom`, `roles.edit_custom` et `roles.delete_custom` sont
 * trois cas distincts du catalogue, et un rôle personnalisé peut n'en porter
 * qu'un. Un `isAgencyAdmin(user.roles)` unique aurait affiché les trois
 * boutons à un administrateur qui n'a que le premier — trois 403 à découvrir
 * au clic.
 *
 * ⚠️ `useCan` **n'autorise rien** : les policies décident. Cacher un bouton
 * évite d'offrir un geste qui échouera, ce n'est pas une garde.
 *
 * Le `useCanAll` groupé fait UNE requête pour les trois verdicts, là où trois
 * `useCan` en feraient trois — même clé de cache, mais trois abonnements
 * distincts au montage.
 */
export function AgencyRolesConsole({ agencyId }: AgencyRolesConsoleProps) {
  const t = useTranslations('admin.roles');
  const tCommon = useTranslations('common.actions');
  const messageErreur = useMessageErreurApi();
  useLecturesDuServeur();
  const rolesQuery = useAgencyRoles(agencyId);

  const { can: canCreate } = useCanAll(CAP_CREATE, { agencyId });
  const { can: canEdit } = useCanAll(CAP_EDIT, { agencyId });
  // P291.07 (TCK-3443) — `can` vaut aussi `false` avant la réponse, ou après un échec : la limite ne se
  // dit qu'une fois les capacités lues.
  const lectureDesCapacites = useMyCapabilities(agencyId);
  const capacitesLues = lectureDesCapacites.data !== undefined;
  const editionFermee = capacitesLues && !canEdit;
  const { can: canDelete } = useCanAll(CAP_DELETE, { agencyId });
  useAttendreLesLectures();

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [cloneSource, setCloneSource] = useState<AgencyRole | null>(null);
  const [pendingDelete, setPendingDelete] = useState<AgencyRole | null>(null);
  // TCK-3803 (P331.06, ADR-0154) — l'éditeur se remonte par rôle : en choisir un autre jetterait sa saisie.
  const [modifies, setModifies] = useState(0);
  const { demander, ...sortie } = useDemanderAvant(modifies > 0);
  const focus = useFocusFinal(LISTE_DES_ROLES, 'declencheur');

  const roles = useMemo(() => rolesQuery.data?.data ?? [], [rolesQuery.data]);

  /**
   * La sélection vit par ID, pas par objet : après une mutation la liste est
   * refetchée et l'ancien objet devient orphelin.
   *
   * Le repli sur le premier rôle est CALCULÉ, pas posé par un effet. Un
   * `useEffect(() => setSelectedId(roles[0].id))` peindrait d'abord un écran
   * sans sélection, puis le corrigerait — un scintillement à chaque
   * chargement, et un état à tenir synchronisé pour rien.
   */
  const selected = useMemo(
    () => roles.find((r) => r.id === selectedId) ?? roles[0] ?? null,
    [roles, selectedId],
  );

  if (rolesQuery.isLoading) {
    return (
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[320px_minmax(0,1fr)]" data-testid="agency-roles-loading">
        <Skeleton className="h-64 rounded-xl" aria-hidden="true" />
        <Skeleton className="h-96 rounded-xl" aria-hidden="true" />
      </div>
    );
  }

  // P284.11 (TCK-3504) — l'éditeur porte la saisie : une relecture en panne la garde.
  if (erreurRemplaceLEcran(rolesQuery)) {
    return (
      <ErrorState
        message={messageErreur(rolesQuery.error, t('errors.load'))}
        onRetry={() => void rolesQuery.refetch()}
        retryLabel={tCommon('retry')}
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Sans les capacités, aucun geste ne s'affiche : on dit la panne, pas une absence de droit. */}
      <EchecDeLecture lectures={[lectureDesCapacites]} />

      {canCreate ? (
        <div className="flex justify-end">
          <Button
            {...repliDeLaListe(LISTE_DES_ROLES)}
            size="sm"
            onClick={() => {
              setCloneSource(null);
              setCreateOpen(true);
            }}
          >
            <Plus className="size-4" aria-hidden="true" />
            {t('actions.create')}
          </Button>
        </div>
      ) : null}

      {roles.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck className="size-8" aria-hidden="true" />}
          title={t('editor.empty_title')}
          description={t('editor.empty_description')}
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
          <AgencyRolesList
            roles={roles}
            selectedId={selected?.id ?? null}
            canCreate={canCreate}
            canDelete={canDelete}
            onSelect={(role) => {
              if (role.id !== selected?.id) demander(() => setSelectedId(role.id));
            }}
            onClone={(role) => {
              setCloneSource(role);
              setCreateOpen(true);
            }}
            onDelete={(role) => {
              focus.retenir(role.id);
              setPendingDelete(role);
            }}
          />

          {selected ? (
            <AgencyRoleEditor
              key={selected.id}
              agencyId={agencyId}
              role={selected}
              canEdit={canEdit}
              editionFermee={editionFermee}
              onModifies={setModifies}
            />
          ) : (
            <EmptyState
              icon={<ShieldCheck className="size-8" aria-hidden="true" />}
              title={t('editor.empty_title')}
              description={t('editor.empty_description')}
            />
          )}
        </div>
      )}

      <DialogueDeSortie {...sortie} nombre={modifies} />

      <CreateRoleDialog
        agencyId={agencyId}
        open={createOpen}
        onOpenChange={setCreateOpen}
        roles={roles}
        cloneFrom={cloneSource}
        editionFermee={editionFermee}
        onCreated={(role) => setSelectedId(role.id)}
      />

      <DeleteRoleDialog
        agencyId={agencyId}
        role={pendingDelete}
        onCancel={() => setPendingDelete(null)}
        finalFocus={focus.finalFocus}
        onDeleted={(role) => {
          focus.marquerPartie();
          setPendingDelete(null);
          if (role.id === selectedId) setSelectedId(null);
        }}
      />
    </div>
  );
}
