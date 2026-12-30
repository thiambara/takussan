/**
 * TCK-3724 (P316.01, ADR-0004, amendement du 2026-12-25) — une action serveur écrit dans l'espace que
 * tient l'onglet, jamais dans celui du cookie, que tous les onglets partagent.
 *
 * Deux onglets, deux espaces : l'onglet tient `agent:1`, l'autre a posé `agent:2` dans le cookie. Chaque
 * action qui écrit est JOUÉE, et c'est l'en-tête reçu par l'API qui est jugé, pas la signature.
 *
 * Le recensement est fermé : une action exportée se range dans `ECRITURES`, ou dans `HORS_ESPACE` avec sa
 * raison. Une action neuve rougit ici tant qu'elle n'est pas rangée.
 */
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { estIgnoreParGit } from '@/test/ignores-git.mjs';
import { doublerLApi } from '@/test/api-simulee';

const cookiesPresents = vi.hoisted((): Record<string, string> => ({}));

vi.mock('next/headers', () => ({
  headers: vi.fn(async () => new Headers()),
  cookies: vi.fn(async () => ({
    get: (nom: string) => (nom in cookiesPresents ? { value: cookiesPresents[nom] } : undefined),
    set: vi.fn(),
  })),
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next-intl/server', async () => ({
  ...(await import('@/test/intl')).mockTraductionsServeur(),
  getLocale: vi.fn(async () => 'fr'),
}));

import * as agence from '../admin-agency';
import * as integrations from '../admin-settings';
import * as alertes from '../alerts';
import * as clients from '../dashboard-customers';
import * as biens from '../dashboard-properties';
import * as chiffres from '../kpis';
import * as avis from '../property';
import * as contacts from '../property-contacts';
import * as publication from '../publish-property';
import * as prestataire from '../service-provider-onboarding';
import type { EspaceDeLOnglet } from '@/lib/espace-de-l-onglet';

const api = doublerLApi();

const photo = (cle: string) => {
  const f = new FormData();
  f.append(cle, new File(['x'], 'photo.png', { type: 'image/png' }));
  return f;
};
const corps = {} as never;

/** Les écritures dans un espace d'agence, chacune avec des arguments qui la mènent jusqu'à l'API. */
const ECRITURES: Record<string, (espace: EspaceDeLOnglet) => Promise<unknown>> = {
  updateAgencyAction: (e) => agence.updateAgencyAction(7, corps, e),
  updateAgencyVitrineAction: (e) => agence.updateAgencyVitrineAction(7, corps, e),
  confirmPayoutThresholdAction: (e) => agence.confirmPayoutThresholdAction(7, null, e),
  uploadAgencyLogoAction: (e) => agence.uploadAgencyLogoAction(7, photo('file'), e),
  regenerateAgencyWatermarksAction: (e) => agence.regenerateAgencyWatermarksAction(7, e),
  createIntegrationAction: (e) => integrations.createIntegrationAction(corps, e),
  updateIntegrationAction: (e) => integrations.updateIntegrationAction(3, {}, e),
  testIntegrationAction: (e) => integrations.testIntegrationAction(3, e),
  deleteIntegrationAction: (e) => integrations.deleteIntegrationAction(3, e),
  rotateIntegrationWebhookEndpointAction: (e) => integrations.rotateIntegrationWebhookEndpointAction(3, e),
  createThresholdAlertAction: (e) => alertes.createThresholdAlertAction(corps, e),
  updateThresholdAlertAction: (e) => alertes.updateThresholdAlertAction(3, {}, e),
  deleteThresholdAlertAction: (e) => alertes.deleteThresholdAlertAction(3, e),
  createCustomerAction: (e) => clients.createCustomerAction(corps, e),
  updateCustomerAction: (e) => clients.updateCustomerAction(5, {}, e),
  createCustomerNoteAction: (e) => clients.createCustomerNoteAction(5, 'Rappeler jeudi', e),
  attachCustomerTagsAction: (e) => clients.attachCustomerTagsAction(5, ['vip'], e),
  detachCustomerTagAction: (e) => clients.detachCustomerTagAction(5, 2, e),
  createPropertyAction: (e) => biens.createPropertyAction(corps, e),
  updatePropertyAction: (e) => biens.updatePropertyAction(9, corps, e),
  deletePropertyAction: (e) => biens.deletePropertyAction(9, e),
  duplicatePropertyAction: (e) => biens.duplicatePropertyAction(9, e),
  updatePropertyStatusAction: (e) => biens.updatePropertyStatusAction(9, 'archived', e),
  updatePropertyVisibilityAction: (e) => biens.updatePropertyVisibilityAction(9, 'private', e),
  bulkArchivePropertiesAction: (e) => biens.bulkArchivePropertiesAction([9], e),
  bulkUnpublishPropertiesAction: (e) => biens.bulkUnpublishPropertiesAction([9], e),
  bulkAssignPropertiesAction: (e) => biens.bulkAssignPropertiesAction([9], 4, e),
  uploadPropertyPhotosAction: (e) => biens.uploadPropertyPhotosAction(9, photo('photos'), e),
  setPropertyTagsAction: (e) => biens.setPropertyTagsAction(9, [1], [], e),
  changePropertyTagsAction: (e) => biens.changePropertyTagsAction(9, { ajoutes: [1], retires: [], noms: [] }, e),
  deletePropertyMediaAction: (e) => biens.deletePropertyMediaAction(9, 1, e),
  reorderPropertyMediaAction: (e) => biens.reorderPropertyMediaAction(9, { mediaId: 1, position: 2 }, e),
  createKpiConfigAction: (e) => chiffres.createKpiConfigAction(corps, e),
  updateKpiConfigAction: (e) => chiffres.updateKpiConfigAction(3, {}, e),
  deleteKpiConfigAction: (e) => chiffres.deleteKpiConfigAction(3, e),
  replacePropertyContactsAction: (e) => contacts.replacePropertyContactsAction(9, [], e),
  changePropertyContactsAction: (e) => contacts.changePropertyContactsAction(9, { touches: [], retires: [1] }, e),
  publishPropertyAction: (e) => publication.publishPropertyAction(9, { acceptTerms: true }, e),
  changePropertyStatusAction: (e) => publication.changePropertyStatusAction(9, 'available', { acceptTerms: true }, e),
  spAccepterInterventionAction: (e) => prestataire.spAccepterInterventionAction(8, null, e),
  submitReview: (e) => avis.submitReview(9, { rating: 5 }, e),
  submitReviewReply: (e) => avis.submitReviewReply(6, 'Merci', e),
};

/** Ce qui n'écrit pas dans l'espace de l'onglet, et pourquoi (les rangs de `GestesDeLaPersonne`, côté API). */
const HORS_ESPACE: Record<string, readonly string[]> = {
  'ne fait que lire': [
    'fetchAgencyAction', 'fetchIntegrationsAction', 'fetchPaymentProviderSchemasAction', 'fetchIntegrationWebhookEndpointAction',
    'fetchTagsAction', 'recipientCandidatesAction', 'lireThresholdAlertAction', 'fetchListingQuotaAction', 'fetchPropertyMediaAction', 'fetchBienDuBrouillonAction', 'getReviewEligibility',
    'getAccountDeletionRequestAction', 'getVoieDuCodeDeSuppressionAction', 'getSommesDuesAuCompteAction', 'getAgencesQuiFermentAction', 'getAgentFirstLeadAction', 'getOwnerPropertiesAction',
    'getSpAgenciesAction', 'getMyProfilesAction', 'getMeAction', 'getMeOperateurAction', 'getNotificationsAction',
    'getNotificationPreferencesAction', 'comptesLiesAction', 'listActiveSessionsAction',
  ],
  "n'appelle pas l'API": ['composerLaRelanceAction'],
  'écrit sur le compte de la personne (`api/auth/*`, `api/me*`, `api/notifications*`)': [
    'requestAccountDeletionAction', 'sendAccountDeletionStepUpCodeAction', 'cancelAccountDeletionAction',
    'resendVerificationEmailAction', 'updateProfileAction', 'updateContactPreferencesAction', 'setLocaleAction',
    'envoyerLeCodeDeLiaisonAction', 'partirLierAction', 'finirDeLierAction', 'detacherLeCompteAction',
    'updateNotificationPreferencesAction', 'markNotificationReadAction', 'markNotificationUnreadAction',
    'markNotificationsReadAction', 'markAllNotificationsReadAction',
    'secondaryPhoneSendOtpAction', 'secondaryPhoneVerifyAction', 'secondaryPhoneRemoveAction',
    'twoFactorEnableAction', 'twoFactorConfirmAction', 'twoFactorDisableAction', 'twoFactorRegenerateAction',
    'phoneSendOtpAction', 'phoneChangeCodeAction', 'phoneVerifyOtpAction', 'revokeSessionAction',
  ],
  "nomme son profil dans l'adresse (`api/me/…-profiles/{id}/…`)": [
    'agentSubmitKycAction', 'agentUpdateSpecializationAction', 'ownerSubmitKycAction', 'spPatchTradesAction', 'spPatchAvailabilityAction',
  ],
  'ouvre un AUTRE espace, et pose son cookie': [
    'autoOnboardAction', 'hostIndividualOnboardAction', 'ouvrirMonAgenceAction', 'accepterInvitationAction',
    'agentOnboardCompleteAction', 'ownerOnboardCompleteAction', 'spOnboardCompleteAction',
  ],
  'écrit depuis le site public (`api/public/*`)': [
    'submitPropertyReport', 'submitReviewReport', 'submitVisitRequest', 'submitBookingRequest', 'submitPurchaseOffer',
    'submitContactMessage', 'submitContactLead', 'submitAgentContactLead',
  ],
  "écrit depuis la console, au jeton de l'opérateur": [
    'createConsoleTagAction', 'updateConsoleTagAction', 'deleteConsoleTagAction', 'fetchConsoleTagsAction',
    'superAdminTwoFactorEnrollAction', 'superAdminTwoFactorConfirmAction',
  ],
};

const ecrituresRecues = () => api.appels().filter((a) => a.methode !== 'GET');
const espacesRecus = () => ecrituresRecues().map((a) => a.entetes['x-active-profile-hint'] ?? null);

beforeEach(() => {
  for (const nom of Object.keys(cookiesPresents)) delete cookiesPresents[nom];
  cookiesPresents.auth_token = 'jeton';
  cookiesPresents.active_profile_id = 'agent:2';
  api.parDefaut({ data: { id: 1 } });
});

describe("une action serveur écrit dans l'espace de l'onglet", () => {
  it.each(Object.entries(ECRITURES))('%s : l’onglet tient agent:1, le cookie dit agent:2', async (_nom, jouer) => {
    await jouer('agent:1');

    expect(ecrituresRecues()).not.toHaveLength(0);
    expect(new Set(espacesRecus())).toEqual(new Set(['agent:1']));
  });

  it.each(Object.entries(ECRITURES))('%s : un onglet sans espace ne prend pas celui du cookie', async (_nom, jouer) => {
    await jouer(null);

    expect(ecrituresRecues()).not.toHaveLength(0);
    expect(new Set(espacesRecus())).toEqual(new Set([null]));
  });

  it("sous impersonation, l'espace reçu est ignoré", async () => {
    cookiesPresents.impersonation_token = 'jeton-de-la-cible';
    await clients.createCustomerAction(corps, 'agent:1');

    expect(espacesRecus()).toEqual([null]);
  });

  it.each(['agent:1\r\nX-Profile-Id: agent:9', 'agent', '', { toString: () => 'agent:1' }, undefined])(
    'une valeur qui n’est pas un espace (%j) ne part pas',
    async (valeur) => {
      await clients.createCustomerAction(corps, valeur as never);

      expect(espacesRecus()).toEqual([null]);
    },
  );
});

describe('le recensement des actions serveur', () => {
  it('range chaque action exportée, une seule fois', async () => {
    const dossier = join(process.cwd(), 'src/app/actions');
    const modules = readdirSync(dossier).filter((f) => f.endsWith('.ts') && !estIgnoreParGit(join(dossier, f)));
    const exportees = (
      await Promise.all(modules.map(async (f) => Object.entries((await import(`../${f.slice(0, -3)}.ts`)) as Record<string, unknown>)))
    )
      .flat()
      .filter(([, valeur]) => typeof valeur === 'function')
      .map(([nom]) => nom);

    expect(modules.length).toBeGreaterThan(20);
    expect([...Object.keys(ECRITURES), ...Object.values(HORS_ESPACE).flat()].sort()).toEqual(exportees.sort());
  });
});
