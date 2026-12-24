// @vitest-environment jsdom
/** TCK-2814 — le point unique où le statut d'une lecture décide de la reprise. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { ApiError } from '@/lib/api';
import { RACINE_SRC } from '@/test/analyse-statique';
import { branchesDErreurQuiPerdentUneSaisie, branchesDuFichier } from '@/test/branches-d-erreur';
import { erreurAMontrer, erreurRemplaceLEcran, natureDeLErreur } from '../nature-de-l-erreur';

describe('natureDeLErreur (TCK-2814)', () => {
  it.each([
    [new ApiError(401, null), 'session'],
    [new ApiError(403, null), 'refus'],
    [new ApiError(404, null), 'introuvable'],
    [new ApiError(500, null), 'panne'],
    [new ApiError(503, null), 'panne'],
    [new ApiError(429, null), 'panne'],
    [new TypeError('Failed to fetch'), 'panne'],
    [new Error('Server Error'), 'panne'],
    [null, 'panne'],
  ])('%s → %s', (erreur, nature) => {
    expect(natureDeLErreur(erreur)).toBe(nature);
  });
});

describe('erreurAMontrer (TCK-2814)', () => {
  const refus = new ApiError(403, null);
  const panne = new ApiError(500, null);

  it('une panne l’emporte : la reprise relit tout', () => {
    expect(erreurAMontrer(refus, panne)).toBe(panne);
  });

  it('une session fermée passe avant la panne : aucune reprise n’aboutirait', () => {
    const session = new ApiError(401, null);
    expect(erreurAMontrer(refus, panne, session)).toBe(session);
  });

  it('sans panne, la première erreur', () => {
    const absent = new ApiError(404, null);
    expect(erreurAMontrer(null, refus, absent)).toBe(refus);
  });

  it('aucune erreur → null', () => {
    expect(erreurAMontrer(null, undefined)).toBeNull();
  });
});

describe('erreurRemplaceLEcran (TCK-3160)', () => {
  const DEJA_LU = { data: { id: 1 } };

  it.each([
    ['une panne garde la réponse déjà lue', new ApiError(503, null), DEJA_LU, false],
    ['un 429 aussi', new ApiError(429, null), DEJA_LU, false],
    ['le réseau aussi', new TypeError('Failed to fetch'), DEJA_LU, false],
    ['une session fermée aussi : l’écran entier la dit', new ApiError(401, null), DEJA_LU, false],
    ['un refus la remplace', new ApiError(403, null), DEJA_LU, true],
    ['une absence la remplace', new ApiError(404, null), DEJA_LU, true],
    ['un premier chargement en panne n’a rien à garder', new ApiError(503, null), undefined, true],
  ])('%s', (_nom, error, data, attendu) => {
    expect(erreurRemplaceLEcran({ isError: true, error, data })).toBe(attendu);
  });

  it('sans erreur, rien n’est remplacé', () => {
    expect(erreurRemplaceLEcran({ isError: false, error: null, data: undefined })).toBe(false);
  });
});

/**
 * P284.11 (TCK-3504) — les branches d'erreur qui remplacent encore un champ ou un dialogue, relevées le 2026-12-24
 * (`test/branches-d-erreur.ts`). Aucune n'a été jouée une à une : le champ peut être un filtre, ou le contenu remplacé ne
 * porter qu'un dialogue fermé. La liste ne fait que rétrécir : un écran neuf juge par `erreurRemplaceLEcran`, il ne
 * s'ajoute pas ici.
 */
const EXCEPTIONS: readonly string[] = [
  'components/accueil/locataire/CarteDuLoyer.tsx › CarteDuLoyer',
  'components/admin-agency/reglages-de-bail/ReglagesDeBail.tsx › ReglagesDeBail',
  'components/admin/PropertyModerationDetail.tsx › PropertyModerationDetail',
  'components/admin/equipe/CouvrirUneAbsence.tsx › Formulaire',
  'components/admin/reconciliation/StatementDetail.tsx › StatementDetail',
  'components/admin/reconciliation/reste/ResteARapprocher.tsx › ResteARapprocher',
  'components/admin/roles/AgencyRoleEditor.tsx › AgencyRoleEditor',
  'components/admin/super/agency-detail.tsx › AgencyDetailPage',
  'components/admin/super/radar/annonceur/RadarAdvertiserCard.tsx › FicheDeLAnnonceur',
  'components/admin/super/radar/annonceur/RelanceActivation.tsx › RelanceActivationAutorise',
  'components/admin/super/radar/publication/RadarPublication.tsx › RadarPublication',
  'components/bookings/detail/dossier.tsx › PiecesDuDossier',
  'components/bookings/liste/MesReservations.tsx › ListeDuGroupe',
  'components/contact/ContactsSurPlaceDuBien.tsx › ContactsSurPlaceDuBien',
  'components/crm/CustomerMatches.tsx › CustomerMatches',
  'components/crm/CustomerTasksPanel.tsx › CustomerTasksPanel',
  'components/crm/HandoverWizard.tsx › HandoverWizard',
  'components/favorites/SuiviDesFavoris.tsx › BiensDuCompte',
  'components/favorites/SuiviDesFavoris.tsx › FavorisDeLAppareil',
  'components/leases/liste/ListeDesBauxDeLAgence.tsx › CorpsDeLaListe',
  'components/maintenance/acteurs/DepuisJanvier.tsx › DepuisJanvier',
  'components/maintenance/acteurs/InterventionsDuBailleur.tsx › InterventionsDuBailleur',
  'components/maintenance/acteurs/InterventionsDuPrestataire.tsx › InterventionsDuPrestataire',
  'components/maintenance/files/InterventionsDeLAgence.tsx › InterventionsDeLAgence',
  'components/messages/ChatView.tsx › FilOuvert',
  'components/payments/CreatePayoutDialog.tsx › CreatePayoutDialog',
  'components/payments/CustomerPayments.tsx › ProchainPaiementHerite',
  'components/payments/InvoiceDetailDialog.tsx › InvoiceDetailDialog',
  'components/payments/PayoutDetailDialog.tsx › PayoutDetailDialog',
  'components/pieces/VosPieces.tsx › VosPieces',
  'components/profile/ProfileReviewsList.tsx › ReceivedReviewsInbox',
  'components/property/PropertiesDiscoveryPage.tsx › PropertiesDiscoveryPage',
];

describe('aucune branche d’erreur neuve ne remplace une saisie (P284.11, TCK-3504)', () => {
  it('le relevé tient dans la liste d’exceptions, et chaque exception est encore vraie', { timeout: 60_000 }, () => {
    expect(branchesDErreurQuiPerdentUneSaisie()).toEqual([...EXCEPTIONS].sort());
  });

  /** Sans ces cas, un relevé qui ne voit plus rien serait vert. */
  it.each([
    ['admin/roles/AgencyRolesConsole', 'AgencyRolesConsole'],
    ['leases/fiche/FeuilleDesGarants', 'Modification'],
    ['leases/LeaseDetail', 'LeaseDetail'],
    ['documents/DocumentDetailClient', 'DocumentDetailClient'],
    ['maintenance/acteurs/MesDemandesDuLocataire', 'MesDemandesDuLocataire'],
    ['admin/super/TextesDuLieu', 'TexteDUneLangue'],
  ])('%s, rendu à `isError` seul, est relevé', (chemin, composant) => {
    const fichier = join(RACINE_SRC, 'components', `${chemin}.tsx`);
    const corrige = readFileSync(fichier, 'utf8');
    const davant = corrige.replace(/erreurRemplaceLEcran\((\w+)\)/g, '$1.isError');
    expect(davant).not.toBe(corrige);
    expect(branchesDuFichier(fichier)).toEqual([]);
    expect(branchesDuFichier(fichier.replace(/\.tsx$/, '.essai.tsx'), davant)).toEqual([composant]);
  });

  const releve = (corps: string, n = 0) =>
    branchesDuFichier(
      join(RACINE_SRC, 'components', `essai-${n}-${corps.length}.tsx`),
      `import { Input } from '@/components/ui/input';\nexport function Essai() {\n  const q = useLecture();\n${corps}\n}`,
    );

  it.each([
    ['un retour anticipé', 'if (q.isError) return <p />;\nreturn <Input />;'],
    ['un `||`', 'if (q.isError || !q.data) return <p />;\nreturn <Input />;'],
    ['un alias tiré du hook', 'const { isError } = useLecture();\nreturn isError ? <p /> : <Input />;'],
    ['l’erreur elle-même', 'return q.error ? <p /> : <Input />;'],
    ['une négation', 'return <div>{!q.isError && <Input />}</div>;'],
    ['un `else`', 'let corps;\nif (q.isError) corps = <p />;\nelse corps = <Input />;\nreturn corps;'],
    ['`DataState`', 'return <DataState error={q.isError ? "x" : null}><Input /></DataState>;'],
    ['un contenu rangé dans une variable', 'const corps = <Input />;\nreturn q.isError ? <p /> : <div>{corps}</div>;'],
  ])('relevé : %s', (_nom, corps) => {
    expect(releve(corps)).toEqual(['Essai']);
  });

  it.each([
    ['la règle du module', 'if (erreurRemplaceLEcran(q)) return <p />;\nreturn <Input />;'],
    ['un premier chargement seul', 'if (q.isError && !q.data) return <p />;\nreturn <Input />;'],
    ['un message posé à côté du champ', 'return <div>{q.isError ? <p /> : null}<Input /></div>;'],
    ['un contenu sans champ', 'return q.isError ? <p /> : <ul />;'],
    ['l’erreur d’une écriture', 'q.mutate();\nreturn q.isError ? <p /> : <Input />;'],
  ])('laissé : %s', (_nom, corps) => {
    expect(releve(corps, 1)).toEqual([]);
  });
});
