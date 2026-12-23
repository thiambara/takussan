<?php

use App\Http\Controllers\Api\Me\AgentProfileController as MeAgentProfileController;
use App\Http\Controllers\Api\Me\DataExportController;
use App\Http\Controllers\Api\Me\EspaceDemarrageController;
use App\Http\Controllers\Api\Me\FormerPhoneContactController;
use App\Http\Controllers\Api\Me\InviteSummaryController;
use App\Http\Controllers\Api\Me\MeAgencyController;
use App\Http\Controllers\Api\Me\MeCapabilityController;
use App\Http\Controllers\Api\Me\MeController;
use App\Http\Controllers\Api\Me\MeLocateController;
use App\Http\Controllers\Api\Me\MePiecesController;
use App\Http\Controllers\Api\Me\MeProfilesController;
use App\Http\Controllers\Api\Me\OwnerProfileController as MeOwnerProfileController;
use App\Http\Controllers\Api\Me\PayoutMethodController as MePayoutMethodController;
use App\Http\Controllers\Api\Me\PlatformPayoutController as MePlatformPayoutController;
use App\Http\Controllers\Api\Me\ServiceProviderAgenciesController;
use App\Http\Controllers\Api\Me\ServiceProviderProfileController as MeServiceProviderProfileController;
use App\Http\Controllers\Api\Me\SubscriptionController;
use App\Http\Controllers\Api\Me\TenantOnboardingChecklistController;
use App\Http\Controllers\Api\Me\TenantRentSummaryController;
use App\Http\Controllers\Api\ReviewController;
use App\Http\Controllers\Api\ServiceProviderCollaborationController;
use App\Http\Controllers\WelcomeViewController;
use App\Http\Controllers\WizardDraftController;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| Me Routes (TCK-141 — Active profile context, TCK-250 — Wizard drafts,
| TCK-251 — Welcome modale tracking)
|--------------------------------------------------------------------------
*/

Route::middleware('auth:sanctum')->prefix('me')->group(function () {
    // TCK-253 — Partial profile update (phone, city, search_intent).
    // Differs from PUT /api/auth/profile which requires first/last name on
    // every call; this endpoint is purely opt-in personalisation.
    Route::patch('/', [MeController::class, 'update'])->name('me.update');

    // TCK-279 — ce que l'utilisateur peut faire dans l'agence courante. Sert
    // au hook `useCan()` du front pour ne pas proposer un bouton qui rendra
    // 403. ⚠️ C'est de l'AFFICHAGE, jamais une autorisation : la décision
    // reste entière dans les policies côté serveur.
    Route::get('capabilities', [MeCapabilityController::class, 'index'])->name('me.capabilities.index');
    // TCK-2479 (ADR-0089 §5) — les étapes du groupe « Démarrer » du menu, jugées sur le profil actif.
    Route::get('espace/demarrage', EspaceDemarrageController::class)->name('me.espace.demarrage');
    // TCK-3328 (P278.06) — les contacts sur place qui portent encore l'ancien numéro du compte : remplacer, ou garder.
    Route::get('former-phone-contacts', [FormerPhoneContactController::class, 'index'])->name('me.former-phone-contacts.index');
    Route::post('former-phone-contacts/replace', [FormerPhoneContactController::class, 'replace'])->name('me.former-phone-contacts.replace');
    Route::delete('former-phone-contacts', [FormerPhoneContactController::class, 'destroy'])->name('me.former-phone-contacts.destroy');
    // TCK-2612 — les pièces du profil actif (bailleur, agent, prestataire) et leur état, lues par l'étape « Pièces ».
    Route::get('pieces', MePiecesController::class)->name('me.pieces');
    // TCK-597 — ce que l'acteur peut noter (bien, agent, agence, prestataire), avec la preuve.
    Route::get('review-opportunities', [ReviewController::class, 'opportunities'])->name('me.review-opportunities.index');
    // TCK-2649 (ADR-0100) — ce que le locataire doit, pénalités et charges comprises, en un montant.
    Route::get('rent-summary', TenantRentSummaryController::class)->name('me.rent-summary');

    Route::get('profiles', [MeProfilesController::class, 'index'])->name('me.profiles.index');
    // TCK-2939 (ADR-0094, amendement du 2026-11-15 § 6) — le résumé chiffré de l'étape du numéro, au titulaire du profil.
    Route::get('profiles/{profile}/invite-summary', InviteSummaryController::class)
        ->where('profile', '[a-z_]{1,32}:[0-9]{1,18}')
        ->name('me.profiles.invite-summary');
    // TCK-2847 (ADR-0116) — l'espace de l'appelant sous lequel une fiche se lit, pour la page « introuvable ».
    Route::get('locate', MeLocateController::class)->middleware('throttle:30,1')->name('me.locate');
    Route::patch('active-profile', [MeProfilesController::class, 'updateActive'])->name('me.active-profile.update');
    Route::get('data-exports', [DataExportController::class, 'index'])->name('me.data-exports.index');
    Route::post('data-exports', [DataExportController::class, 'store'])->name('me.data-exports.store');
    Route::get('subscription', [SubscriptionController::class, 'show'])->name('me.subscription.show');
    Route::get('quota', [SubscriptionController::class, 'quota'])->name('me.quota.show');
    // TCK-2937 (ADR-0125) — « Créer mon espace pro » : l'agence `standard` ouverte tout de suite,
    // vérifiée ensuite (admin principal actif, dossier KYC ouvert). 409 si déjà admin d'une agence.
    Route::post('agencies', [MeAgencyController::class, 'store'])
        ->middleware('throttle:5,1')
        ->name('me.agencies.store');
    // TCK-2669 (ADR-0104 § 6) — le prix du passage en pro, lu du plan en base.
    Route::get('upgrade-offer', [SubscriptionController::class, 'upgradeOffer'])->name('me.upgrade-offer.show');
    Route::get('payouts', [MePlatformPayoutController::class, 'index'])->name('me.payouts.index');
    // TCK-1419 (P141.03) — ce qu'un reversement de la plateforme couvre.
    Route::get('payouts/{payout}', [MePlatformPayoutController::class, 'show'])->where('payout', '[0-9]{1,18}')->name('me.payouts.show');

    // TCK-594 (ADR-0039 §6) — les destinations de paiement du titulaire. `store`, `update` et
    // `destroy` sont sous step-up 2FA (TCK-589, `ProtectedActions::STEP_UP`).
    Route::get('payout-methods', [MePayoutMethodController::class, 'index'])->name('me.payout-methods.index');
    Route::post('payout-methods', [MePayoutMethodController::class, 'store'])->name('me.payout-methods.store');
    Route::patch('payout-methods/{payoutMethod}', [MePayoutMethodController::class, 'update'])->name('me.payout-methods.update');
    Route::delete('payout-methods/{payoutMethod}', [MePayoutMethodController::class, 'destroy'])->name('me.payout-methods.destroy');
    // TCK-2863 — le RIB d'un compte bancaire « à confirmer », sous step-up comme les écritures ci-dessus.
    Route::post('payout-methods/{payoutMethod}/bank-statement', [MePayoutMethodController::class, 'bankStatement'])->name('me.payout-methods.bank-statement');

    // TCK-250 — Resumable wizard drafts. `{key}` is a logical identifier owned
    // by the consumer wizard (e.g. `host-individual-wizard`,
    // `owner-onboarding-{invitation_id}`). Strictly user-scoped via the unique
    // `(user_id, key)` index on `wizard_drafts`. TCK-1809 — la clé est bornée à
    // 255 caractères, la taille de la colonne : au-delà, 404 au lieu d'une 500.
    Route::get('wizard-drafts', [WizardDraftController::class, 'index'])->name('me.wizard-drafts.index');
    Route::get('wizard-drafts/{key}', [WizardDraftController::class, 'show'])
        ->where('key', '[A-Za-z0-9._:-]{1,255}')
        ->name('me.wizard-drafts.show');
    Route::put('wizard-drafts/{key}', [WizardDraftController::class, 'upsert'])
        ->where('key', '[A-Za-z0-9._:-]{1,255}')
        ->name('me.wizard-drafts.upsert');
    Route::delete('wizard-drafts/{key}', [WizardDraftController::class, 'destroy'])
        ->where('key', '[A-Za-z0-9._:-]{1,255}')
        ->name('me.wizard-drafts.destroy');

    // TCK-251 — One-shot welcome modale tracking. `key` is owned by each
    // consumer modale (e.g. `customer-welcome`, `host-welcome`). Strictly
    // user-scoped via the unique `(user_id, key)` index on `welcome_views`.
    Route::get('welcome-seen', [WelcomeViewController::class, 'index'])->name('me.welcome-seen.index');
    Route::post('welcome-seen', [WelcomeViewController::class, 'store'])->name('me.welcome-seen.store');

    // TCK-266 — Espace résident : checklist d'onboarding par bail.
    // Lecture par le tenant lié à `Lease.tenant.user_id` ; complétion d'un
    // item (essentiellement `documents_acknowledged` côté front, les autres
    // sont posés par les listeners/observers ou WelcomeViewController).
    Route::get('leases/{lease}/onboarding-checklist', [TenantOnboardingChecklistController::class, 'show'])
        ->name('me.leases.onboarding-checklist.show');
    Route::post('leases/{lease}/onboarding-checklist/{item}/complete', [TenantOnboardingChecklistController::class, 'complete'])
        ->where('item', '[a-z_]+')
        ->name('me.leases.onboarding-checklist.complete');

    // TCK-261 — wizard-side write endpoints on the freshly-claimed
    // ServiceProviderProfile. Mounted under /api/me/profiles/{sp_profile}
    // so the route signature mirrors the wizard's mental model and
    // ownership checks stay simple (auth user must own the row).
    Route::post('profiles/{sp_profile}/kyc/upload', [MeServiceProviderProfileController::class, 'uploadKyc'])
        ->whereNumber('sp_profile')
        ->middleware('throttle:10,1')
        ->name('me.profiles.sp.kyc.upload');
    Route::get('profiles/{sp_profile}', [MeServiceProviderProfileController::class, 'show'])
        ->whereNumber('sp_profile')
        ->name('me.profiles.sp.show');
    // TCK-2613 — la demande jointe à l'invitation, à l'écran 2 de l'assistant (titulaire seul, lien pas encore consommé).
    Route::get('profiles/{sp_profile}/intervention-d-origine', [MeServiceProviderProfileController::class, 'originRequest'])
        ->whereNumber('sp_profile')
        ->name('me.profiles.sp.origin-request');
    Route::patch('profiles/{sp_profile}/trades', [MeServiceProviderProfileController::class, 'updateTrades'])
        ->whereNumber('sp_profile')
        ->name('me.profiles.sp.trades');
    Route::patch('profiles/{sp_profile}/availability', [MeServiceProviderProfileController::class, 'updateAvailability'])
        ->whereNumber('sp_profile')
        ->name('me.profiles.sp.availability');

    // TCK-257 — wizard-side write endpoints on the freshly-claimed
    // OwnerProfile. Mounted under /api/me/owner-profiles/{owner_profile}
    // (distinct prefix from the SP `profiles/{sp_profile}/...` endpoints
    // because Laravel can't disambiguate two routes that share the same
    // URL pattern but bind to different model classes).
    Route::post('owner-profiles/{owner_profile}/kyc/upload', [MeOwnerProfileController::class, 'uploadKyc'])
        ->whereNumber('owner_profile')
        ->middleware('throttle:10,1')
        ->name('me.owner-profiles.kyc.upload');
    Route::post('owner-profiles/{owner_profile}/kyc/submit', [MeOwnerProfileController::class, 'submitKyc'])
        ->whereNumber('owner_profile')
        ->middleware('throttle:10,1')
        ->name('me.owner-profiles.kyc.submit');
    // TCK-2612 — le NINEA tapé par le bailleur, au lieu d'une photo de la pièce (qui reste acceptée).
    Route::patch('owner-profiles/{owner_profile}/tax-id', [MeOwnerProfileController::class, 'updateTaxId'])
        ->whereNumber('owner_profile')
        ->middleware('throttle:10,1')
        ->name('me.owner-profiles.tax-id');
    Route::get('owner-profiles/{owner_profile}/properties', [MeOwnerProfileController::class, 'properties'])
        ->whereNumber('owner_profile')
        ->name('me.owner-profiles.properties');
    // TCK-2838 — l'interlocuteur de l'agence, à l'écran 2 de l'assistant du bailleur invité (titulaire seul).
    Route::get('owner-profiles/{owner_profile}/interlocuteur', [MeOwnerProfileController::class, 'interlocutor'])
        ->whereNumber('owner_profile')
        ->name('me.owner-profiles.interlocutor');

    // TCK-259 — wizard-side write endpoints on the freshly-claimed
    // AgentProfile. Mirror Owner / SP : mounted under
    // /api/me/agent-profiles/{agent_profile} so the route signature
    // matches the wizard's mental model and the ownership check stays
    // simple (auth user must own the row).
    Route::post('agent-profiles/{agent_profile}/kyc/upload', [MeAgentProfileController::class, 'uploadKyc'])
        ->whereNumber('agent_profile')
        ->middleware('throttle:10,1')
        ->name('me.agent-profiles.kyc.upload');
    Route::post('agent-profiles/{agent_profile}/kyc/submit', [MeAgentProfileController::class, 'submitKyc'])
        ->whereNumber('agent_profile')
        ->middleware('throttle:10,1')
        ->name('me.agent-profiles.kyc.submit');
    Route::patch('agent-profiles/{agent_profile}/specialization', [MeAgentProfileController::class, 'updateSpecialization'])
        ->whereNumber('agent_profile')
        ->name('me.agent-profiles.specialization');
    // TCK-2518 — langues et quartiers de l'annuaire public.
    Route::patch('agent-profiles/{agent_profile}/directory', [MeAgentProfileController::class, 'updateDirectory'])
        ->whereNumber('agent_profile')
        ->name('me.agent-profiles.directory');
    Route::get('agent-profiles/{agent_profile}/first-lead', [MeAgentProfileController::class, 'firstLead'])
        ->whereNumber('agent_profile')
        ->name('me.agent-profiles.first-lead');
    // TCK-589 (AC13) — la promesse du rôle, lue par le récap de l'onboarding agent.
    Route::get('agent-profiles/{agent_profile}/role-capabilities', [MeAgentProfileController::class, 'roleCapabilities'])
        ->whereNumber('agent_profile')
        ->name('me.agent-profiles.role-capabilities');

    // TCK-262 — Multi-rattachement Service Provider. Listing cross-agences
    // des collaborations du SP authentifié + projection plate "agences".
    // Le menu "switch agence" du SP consomme `agencies` parce que le
    // ProfileSwitcher (qui itère sur /api/me/profiles) ne montre qu'une
    // ligne SP agrégée — un SP profile n'a pas de FK agency directe.
    Route::get('service-provider/collaborations', [ServiceProviderAgenciesController::class, 'index'])
        ->name('me.service-provider.collaborations.index');
    Route::get('service-provider/agencies', [ServiceProviderAgenciesController::class, 'agencies'])
        ->name('me.service-provider.agencies.index');
    // TCK-592 — le prestataire met fin à sa collaboration avec une agence.
    Route::patch('service-provider/collaborations/{collaboration}', [ServiceProviderCollaborationController::class, 'endForProvider'])
        ->whereNumber('collaboration')
        ->name('me.service-provider.collaborations.end');
});
