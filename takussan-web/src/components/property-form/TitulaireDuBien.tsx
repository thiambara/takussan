'use client';

import { useEffect } from 'react';
import { useTranslations } from 'next-intl';

import { nomDuBailleur, useBailleursActifs, useBailleursInvites, type BailleurInvite } from './ChoixDuBailleur';
import { jugerLeTitulaire, type IssueDuTitulaire, type TitulaireDuBrouillon } from './titulaire-du-brouillon';

/**
 * TCK-3988 (P344.01) — rejuge le bailleur d'un brouillon repris sur les bailleurs actuels de l'agence. Un composant sans
 * rendu, monté seulement quand il y a un titulaire à juger : l'assistant ne lit aucune liste sans cela.
 *
 * Hors ligne (`paused`), la lecture attendrait sans fin : c'est « illisible », et la liste lue ensuite rejuge.
 */
export function JugeDuTitulaire({
  titulaire,
  onIssue,
}: {
  readonly titulaire: TitulaireDuBrouillon;
  /** Stable d'un rendu à l'autre (un `setState`). */
  readonly onIssue: (issue: IssueDuTitulaire) => void;
}) {
  const estInvite = titulaire.pending_owner_profile_id !== undefined;
  const actifs = useBailleursActifs(titulaire.agence);
  const invites = useBailleursInvites(titulaire.agence, estInvite);
  const listeDesActifs = actifs.data?.data;
  const listeDesInvites = estInvite ? invites.data?.data : AUCUN;
  const illisible = [actifs, ...(estInvite ? [invites] : [])].some(
    (lecture) => lecture.data === undefined && (lecture.isError || lecture.fetchStatus === 'paused'),
  );

  useEffect(() => {
    if (listeDesActifs && listeDesInvites) onIssue(jugerLeTitulaire(titulaire, listeDesActifs, listeDesInvites, nomDuBailleur));
    else if (illisible) onIssue({ sort: 'illisible' });
  }, [titulaire, listeDesActifs, listeDesInvites, illisible, onIssue]);

  return null;
}

const AUCUN: readonly never[] = [];

/** À la dernière étape : au nom de qui le bien sera publié. */
export function RappelDuTitulaire({
  agencyId,
  ownerId,
  invite,
}: {
  /** `null` : l'agence n'a pas pu être lue (P286.08), le nom du bailleur non plus. */
  readonly agencyId: number | null;
  readonly ownerId: number | null;
  readonly invite: BailleurInvite | null;
}) {
  const t = useTranslations('property.wizard.owner');
  return (
    <p className="rounded-md bg-muted/60 p-3 text-sm text-foreground" data-testid="rappel-du-titulaire">
      {invite !== null ? (
        invite.nom === null ? t('invitedUnnamed') : t('invited', { name: invite.nom })
      ) : ownerId === null ? (
        t('recap.agency')
      ) : agencyId === null ? (
        t('recap.unnamed')
      ) : (
        <AuNomDuBailleur agencyId={agencyId} ownerId={ownerId} />
      )}
    </p>
  );
}

function AuNomDuBailleur({ agencyId, ownerId }: { readonly agencyId: number; readonly ownerId: number }) {
  const t = useTranslations('property.wizard.owner');
  const bailleur = useBailleursActifs(agencyId).data?.data.find((b) => b.user_id === ownerId);
  return <>{bailleur ? t('recap.owner', { name: nomDuBailleur(bailleur) }) : t('recap.unnamed')}</>;
}
