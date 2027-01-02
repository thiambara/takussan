'use client';

import { useQuery } from '@tanstack/react-query';

import { useAuth } from '@/context/AuthContext';
import { useCan } from '@/hooks/useCan';
import { aUneLigne, etatDeLaRequete, etatDuBloc, type EtatDeFile, type EtatDuBloc } from '@/lib/accueil/a-faire';
import { useAttendreLesLectures, useLecturesDuServeur } from '@/lib/lectures-du-serveur';
import { useAgingBalance } from '@/lib/queries/agency-reporting';
import { agencyKycQueryOptions, kycDemandeUnGeste, pendingInvitationsCountQueryOptions } from '@/lib/queries/agency-queues';
import {
  useAvisAModerer,
  useBienAValider,
  useDemandesAAttribuer,
  useEcheanceLaPlusEnRetard,
  useVisitesAConfirmer,
} from '@/lib/queries/accueil';

/**
 * TCK-3852 — ce qui presse d'abord : un délai dépassé, une date qui approche, une personne qui attend, une décision
 * interne, puis l'agence elle-même (KYC à compléter, invitations sans réponse).
 */
const ORDRE_DES_FILES = ['impayes', 'visites', 'demandes', 'bien', 'avis', 'kyc', 'invitations'] as const;
export type CleDeFile = (typeof ORDRE_DES_FILES)[number];

/**
 * La file qui porte le bouton plein de l'écran : la première qui a une ligne. `null` tant qu'une file qui passe
 * devant se lit encore — le bouton plein ne saute pas d'une file à l'autre.
 */
function teteDesFiles(etats: Readonly<Record<CleDeFile, EtatDeFile>>): CleDeFile | null {
  const cle = ORDRE_DES_FILES.find((c) => etats[c].etat === 'chargement' || aUneLigne(etats[c]));
  return cle && aUneLigne(etats[cle]) ? cle : null;
}

/**
 * TCK-2624 — les files de l'admin d'agence, lues une fois pour le téléphone et le bureau.
 *
 * ⚠ **Une file qui ne s'applique pas est une file vide** : `etatDeLaRequete` rendrait « chargement » pour
 * toujours d'une requête désactivée, et « Tout est à jour » ne se dirait jamais.
 */
export function useFilesDeLAdmin(agencyId: number) {
  useLecturesDuServeur();
  const { token } = useAuth();
  const attribution = useCan('crm.assign', agencyId);
  const peutAttribuer = attribution.can;

  const bien = useBienAValider(true);
  const demandes = useDemandesAAttribuer(peutAttribuer);
  const visites = useVisitesAConfirmer(true);
  const avis = useAvisAModerer(true);
  // AC2 — le dossier KYC n'a une ligne que s'il demande un geste (`pending`, `rejected`) : un dossier
  // vérifié n'en a jamais. Même clé que l'écran KYC (`select` étroitit sans toucher au cache).
  const kyc = useQuery(agencyKycQueryOptions(agencyId));
  const invitations = useQuery(pendingInvitationsCountQueryOptions(token ?? null, true));
  const impayes = useAgingBalance(agencyId, 'tenant');
  const echeance = useEcheanceLaPlusEnRetard(agencyId, true);
  useAttendreLesLectures();

  const etats = {
    bien: etatDeLaRequete(bien, (d) => d.meta.total),
    // Sans `crm.assign` (une fois la capacité lue), la file ne s'applique pas : elle est vide, pas « en chargement ».
    demandes: attribution.isLoading
      ? ({ etat: 'chargement' } as const)
      : peutAttribuer
        ? etatDeLaRequete(demandes, (d) => d.meta.total)
        : ({ etat: 'pret', total: 0 } as const),
    visites: etatDeLaRequete(visites, (d) => d.meta.total),
    avis: etatDeLaRequete(avis, (d) => d.meta.total),
    kyc: etatDeLaRequete(kyc, (statut) => (kycDemandeUnGeste(statut) ? 1 : 0)),
    invitations: etatDeLaRequete(invitations, (n) => n),
    impayes: etatDeLaRequete(impayes, (d) => d.data.total.count),
  } satisfies Record<CleDeFile, EtatDeFile>;

  const files: EtatDeFile[] = ORDRE_DES_FILES.map((cle) => etats[cle]);
  const bloc: EtatDuBloc = etatDuBloc(files);

  const requetes = [bien, demandes, visites, avis, kyc, invitations, impayes];
  return {
    bloc,
    etats,
    tete: teteDesFiles(etats),
    /** Une file en échec alors que d'autres ont des lignes : le bloc le dit sous ses lignes. */
    enEchec: files.some((f) => f.etat === 'echec'),
    reessayer: () => {
      for (const q of requetes) if (q.isError) void q.refetch();
    },
    bien: bien.data ?? null,
    demandes: demandes.data ?? null,
    visites: visites.data ?? null,
    avis: avis.data ?? null,
    kyc: kyc.data ?? null,
    invitations: invitations.data ?? 0,
    impayes: impayes.data?.data ?? null,
    echeance: echeance.data?.data.find((row) => row.source === 'lease') ?? null,
    echeanceEnLecture: echeance.isPending,
  };
}

export type FilesDeLAdmin = ReturnType<typeof useFilesDeLAdmin>;
