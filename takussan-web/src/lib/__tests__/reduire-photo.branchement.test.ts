import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * TCK-542 — QUI réduit, et qui ne réduit pas.
 *
 * Trois écrans ont un test de comportement (assistant, gestionnaire de médias, avatar). Les autres
 * n'ont pas de fichier de test où l'envoi se voie ; cette garde tient leur branchement : chaque
 * écran de PHOTOS importe la réduction ET l'appelle. Et dans l'autre sens, aucune pièce
 * justificative (KYC, documents, devis, justificatifs) ne la touche : elles partent telles qu'elles
 * ont été produites, même quand ce sont des images.
 */

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const lire = (chemin: string) => readFileSync(join(SRC, chemin), 'utf8');

const ECRANS_DE_PHOTOS = [
  'components/property-form/PropertyWizard.tsx',
  'components/media/MediaManager.tsx',
  'components/profile/ProfileHeader.tsx',
  'components/admin-agency/fiche/SectionIdentite.tsx', // le logo (TCK-2670 ; AgencyConfigForm avant)
  // TCK-4034 — l'envoi des deux formulaires de demande, que `DEMANDES_AVEC_PHOTOS` tient branchés.
  'components/maintenance/usePhotosDeLaDemande.ts',
  'components/maintenance/MaintenanceCompleteForm.tsx',
  // `components/messages/ChatView.tsx` n'en est plus : TCK-683 a retiré le trombone, qui postait
  // vers une route absente. La messagerie n'envoie plus aucune photo.
] as const;

/** Leurs photos partent par `usePhotosDeLaDemande`, qui les réduit : aucun autre envoi. */
const DEMANDES_AVEC_PHOTOS = [
  'components/maintenance/MaintenanceForm.tsx',
  'components/maintenance/acteurs/SignalementDuLocataire.tsx',
] as const;

const PIECES_JUSTIFICATIVES = [
  // TCK-2796 — les pièces du profil partent de « Vos pièces » (l'écran, puis l'envoi qu'il appelle) ; le téléverseur
  // des anciens assistants (`components/kyc/`) est retiré.
  'components/pieces/VosPieces.tsx',
  'lib/queries/pieces.ts',
  'components/documents/DocumentUploadDialog.tsx',
  'components/maintenance/QuoteSubmitForm.tsx',
  'components/leases/DepositRefundModal.tsx',
] as const;

describe('réduction des photos — branchement', () => {
  it.each(ECRANS_DE_PHOTOS)('%s importe la réduction et l’appelle', (chemin) => {
    const source = lire(chemin);
    expect(source).toMatch(/from '@\/lib\/reduire-photo'/);
    // TCK-1887 — la variante sous plafond (`reduirePhotoSousPlafond`, TCK-596) réduit aussi.
    expect(source).toMatch(/await reduirePhotos?(SousPlafond)?\(/);
  });

  it.each(DEMANDES_AVEC_PHOTOS)('%s envoie ses photos par `usePhotosDeLaDemande`, et par rien d’autre', (chemin) => {
    const source = lire(chemin);
    expect(source).toMatch(/usePhotosDeLaDemande\(\)/);
    expect(source).not.toMatch(/useUploadMaintenancePhotos|uploadMaintenancePhotos|new FormData\(/);
  });

  it.each(PIECES_JUSTIFICATIVES)('%s ne réduit RIEN : une pièce part telle quelle', (chemin) => {
    expect(lire(chemin)).not.toMatch(/reduire-photo/);
  });
});
