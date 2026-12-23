<?php

use App\Http\Controllers\Api\Admin\RadarActivationReminderController;
use App\Http\Controllers\Api\Admin\RadarAdvertiserAccountController;
use App\Http\Controllers\Api\Admin\RadarAdvertiserController;
use App\Http\Controllers\Api\Admin\RadarClaimReminderController; // TCK-3063
use App\Http\Controllers\Api\Admin\RadarCrawlController;
use App\Http\Controllers\Api\Admin\RadarDashboardController;
use App\Http\Controllers\Api\Admin\RadarDemandController;
use App\Http\Controllers\Api\Admin\RadarListingController;
use App\Http\Controllers\Api\Admin\RadarListingMatchController;
use App\Http\Controllers\Api\Admin\RadarListingPhotoController;
use App\Http\Controllers\Api\Admin\RadarListingReviewController;
use App\Http\Controllers\Api\Admin\RadarObservatoryController;
use App\Http\Controllers\Api\Admin\RadarOutreachController;
use App\Http\Controllers\Api\Admin\RadarPublicationController;
use App\Http\Controllers\Api\Admin\RadarRevocationController;
use App\Http\Controllers\Api\Admin\RadarTargetController;
use App\Models\Enums\PlatformAbility;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| Radar — TCK-2386 (ADR-0077)
|--------------------------------------------------------------------------
| Saisir une annonce collectée hors du catalogue, la relire, suivre ce que l'extraction coûte :
| `platform.radar.operate`, du `support` au `super_admin`. Aucun second facteur récent exigé de
| plus que la console : la saisie ne déplace ni argent ni pouvoir.
*/

Route::middleware(['auth:sanctum', 'super-admin', 'platform-can:'.PlatformAbility::RadarOperate->value])
    ->prefix('admin/radar')
    ->group(function () {
        Route::get('dashboard', RadarDashboardController::class)->name('admin.radar.dashboard');
        Route::post('listings', [RadarListingController::class, 'store'])->name('admin.radar.listings.store');
        Route::get('listings', [RadarListingController::class, 'index'])->name('admin.radar.listings.index');
        Route::get('listings/{listing}', [RadarListingController::class, 'show'])->name('admin.radar.listings.show');
        // TCK-3066 — la source ajoutée à une annonce en échec d'extraction (texte ou captures), sur la même fiche.
        Route::post('listings/{listing}/source', [RadarListingController::class, 'source'])->name('admin.radar.listings.source');
        // TCK-2387 — la relecture : corriger, valider, et les rapprochements (calculés à l'ouverture).
        Route::patch('listings/{listing}', [RadarListingReviewController::class, 'update'])->name('admin.radar.listings.update');
        Route::post('listings/{listing}/review', [RadarListingReviewController::class, 'review'])->name('admin.radar.listings.review');
        Route::post('listings/{listing}/duplicate', [RadarListingReviewController::class, 'duplicate'])->name('admin.radar.listings.duplicate');
        Route::post('listings/{listing}/discard', [RadarListingReviewController::class, 'discard'])->name('admin.radar.listings.discard');
        Route::put('listings/{listing}/advertiser', [RadarListingReviewController::class, 'advertiser'])->name('admin.radar.listings.advertiser');
        Route::get('listings/{listing}/matches', RadarListingMatchController::class)->name('admin.radar.listings.matches');
        // TCK-2389 — la réserve de photos d'une annonce `consented` : relancer la lecture, déposer, retirer.
        Route::post('listings/{listing}/photos/fetch', [RadarListingPhotoController::class, 'fetch'])->name('admin.radar.listings.photos.fetch');
        Route::post('listings/{listing}/photos', [RadarListingPhotoController::class, 'store'])->name('admin.radar.listings.photos.store');
        Route::delete('listings/{listing}/photos/{media}', [RadarListingPhotoController::class, 'destroy'])->name('admin.radar.listings.photos.destroy');
        // TCK-2388 — le démarchage : les files et la fiche annonceur (lecture libre), la prise en charge de 10 minutes.
        Route::get('advertisers', [RadarAdvertiserController::class, 'index'])->name('admin.radar.advertisers.index');
        // TCK-3060 — le compte par file (l'ordre des onglets) ; ⚠ littérale, donc AVANT `advertisers/{advertiser}`.
        Route::get('advertisers/queue-counts', [RadarAdvertiserController::class, 'queueCounts'])->name('admin.radar.advertisers.queue-counts');
        Route::get('advertisers/{advertiser}', [RadarAdvertiserController::class, 'show'])->name('admin.radar.advertisers.show');
        Route::post('advertisers/{advertiser}/claim', [RadarAdvertiserController::class, 'claim'])->name('admin.radar.advertisers.claim');
        Route::delete('advertisers/{advertiser}/claim', [RadarAdvertiserController::class, 'release'])->name('admin.radar.advertisers.release');
        // Le message d'accord : préparé (ou relance), retouché, marqué envoyé. Chacun exige la prise en charge.
        Route::post('advertisers/{advertiser}/outreaches', [RadarOutreachController::class, 'store'])->name('admin.radar.advertisers.outreaches.store');
        Route::patch('outreaches/{outreach}', [RadarOutreachController::class, 'update'])->name('admin.radar.outreaches.update');
        Route::post('outreaches/{outreach}/sent', [RadarOutreachController::class, 'sent'])->name('admin.radar.outreaches.sent');
        // La réponse de l'annonceur : des captures (multipart) ; la vérification par l'IA part en file.
        Route::post('outreaches/{outreach}/reply', [RadarOutreachController::class, 'reply'])->name('admin.radar.outreaches.reply');
        // L'issue : le seul geste qui confirme une réponse (accord), ou qui clôt l'échange (refus, STOP).
        Route::post('outreaches/{outreach}/outcome', [RadarOutreachController::class, 'outcome'])->name('admin.radar.outreaches.outcome');
        // TCK-3191 (ADR-0143 amendé) — trancher une réponse reçue après l'issue : « lue, sans suite » ou STOP.
        Route::post('consents/{consent}/settle', [RadarOutreachController::class, 'settle'])->name('admin.radar.consents.settle');
        // TCK-2395 (ADR-0077 §5) — envoyer le message préparé par l'API, depuis le numéro WhatsApp dédié au Radar.
        Route::post('outreaches/{outreach}/send', [RadarOutreachController::class, 'send'])->name('admin.radar.outreaches.send');
    });

/*
| TCK-2389 (ADR-0077 §6, §11) — publier pour l'annonceur : `platform.radar.publish`, `super_admin` seul. Le `support`
| prépare (groupe ci-dessus), il ne publie pas : l'aperçu et le message sont aussi réservés, ils portent le compte à créer.
*/
Route::middleware(['auth:sanctum', 'super-admin', 'platform-can:'.PlatformAbility::RadarPublish->value])
    ->prefix('admin/radar')
    ->group(function () {
        Route::get('advertisers/{advertiser}/publication-preview', [RadarPublicationController::class, 'preview'])->name('admin.radar.advertisers.publication-preview');
        Route::post('advertisers/{advertiser}/publish', [RadarPublicationController::class, 'publish'])->middleware('idempotent')->name('admin.radar.advertisers.publish');
        Route::get('advertisers/{advertiser}/published-message', [RadarPublicationController::class, 'publishedMessage'])->name('admin.radar.advertisers.published-message');
    });

/*
| TCK-2391 (ADR-0077 §8) — révoquer un annonceur : ses biens quittent le public et l'index dans la requête, il ne se contacte plus.
| `platform.radar.publish`, `super_admin` seul : retirer du public est le pendant d'y avoir publié.
*/
Route::middleware(['auth:sanctum', 'super-admin', 'platform-can:'.PlatformAbility::RadarPublish->value])
    ->prefix('admin/radar')
    ->group(function () {
        Route::post('advertisers/{advertiser}/revoke', [RadarRevocationController::class, 'revoke'])->name('admin.radar.advertisers.revoke');
    });

/*
| TCK-2392 (ADR-0077 §10) — la collecte automatique. Lire les sites et leurs passages, séparer une fusion automatique :
| `platform.radar.operate`. Allumer un site, régler sa fréquence, lancer un passage : `platform.radar.publish`, `super_admin`
| seul — c'est engager le budget d'IA et la lecture d'un site tiers, un geste du porteur.
*/
Route::middleware(['auth:sanctum', 'super-admin', 'platform-can:'.PlatformAbility::RadarOperate->value])
    ->prefix('admin/radar')
    ->group(function () {
        Route::get('crawl/sources', [RadarCrawlController::class, 'sources'])->name('admin.radar.crawl.sources.index');
        Route::get('crawl/runs', [RadarCrawlController::class, 'runs'])->name('admin.radar.crawl.runs.index');
        // TCK-3064 — la synthèse de la collecte sur `days` jours (1 à 30), au total et par site : lecture seule.
        Route::get('crawl/summary', [RadarCrawlController::class, 'summary'])->name('admin.radar.crawl.summary');
        Route::post('listings/{listing}/unmerge', [RadarListingReviewController::class, 'unmerge'])->name('admin.radar.listings.unmerge');
    });
Route::middleware(['auth:sanctum', 'super-admin', 'platform-can:'.PlatformAbility::RadarPublish->value])
    ->prefix('admin/radar')
    ->group(function () {
        Route::patch('crawl/sources/{site}', [RadarCrawlController::class, 'update'])->name('admin.radar.crawl.sources.update');
        Route::post('crawl/sources/{site}/run', [RadarCrawlController::class, 'run'])->name('admin.radar.crawl.sources.run');
    });

/*
|--------------------------------------------------------------------------
| TCK-2393 (ADR-0083) — l'observatoire du marché et le classement des annonceurs
|--------------------------------------------------------------------------
| Lecture seule : `platform.radar.operate`, du `support` au `super_admin`, comme la liste de travail.
*/

Route::middleware(['auth:sanctum', 'super-admin', 'platform-can:'.PlatformAbility::RadarOperate->value])
    ->prefix('admin/radar')
    ->group(function () {
        Route::get('observatory', [RadarObservatoryController::class, 'market'])->name('admin.radar.observatory');
        Route::get('observatory/advertisers', [RadarObservatoryController::class, 'advertisers'])->name('admin.radar.observatory.advertisers');
    });

/*
| TCK-2413 (ADR-0077 §3, §11) — délier l'annonceur du compte supprimé que le Radar avait créé : la réclamation reprend.
| `platform.radar.publish`, `super_admin` seul : le compte délié est celui que « Publier pour lui » avait créé. Refusé sur un
| annonceur révoqué (STOP, accord retiré, numéro purgé).
*/
Route::middleware(['auth:sanctum', 'super-admin', 'platform-can:'.PlatformAbility::RadarPublish->value])
    ->prefix('admin/radar')
    ->group(function () {
        Route::post('advertisers/{advertiser}/release-account', [RadarAdvertiserAccountController::class, 'release'])->name('admin.radar.advertisers.release-account');
    });

/*
| TCK-2394 (ADR-0077, lot 4) — la relance d'activation d'un compte créé pour l'annonceur : `platform.radar.operate`, du
| `support` au `super_admin` (relancer est du démarchage, ADR-0077 §11). L'envoi exige la prise en charge.
*/
Route::middleware(['auth:sanctum', 'super-admin', 'platform-can:'.PlatformAbility::RadarOperate->value])
    ->prefix('admin/radar')
    ->group(function () {
        Route::get('advertisers/{advertiser}/activation-reminder', [RadarActivationReminderController::class, 'show'])->name('admin.radar.advertisers.activation-reminder');
        Route::post('advertisers/{advertiser}/activation-reminder/sent', [RadarActivationReminderController::class, 'sent'])->name('admin.radar.advertisers.activation-reminder.sent');
    });

/*
| TCK-3063 (ADR-0143) — « Relancer la réclamation » : le texte fixe `reclamation.v1` qui renvoie le lien du message d'accord,
| sans le renouveler. `platform.radar.operate`, du `support` au `super_admin` : relancer n'est pas publier (ADR-0047).
| L'envoi exige la prise en charge.
*/
Route::middleware(['auth:sanctum', 'super-admin', 'platform-can:'.PlatformAbility::RadarOperate->value])
    ->prefix('admin/radar')
    ->group(function () {
        Route::get('advertisers/{advertiser}/claim-reminder', [RadarClaimReminderController::class, 'show'])->name('admin.radar.advertisers.claim-reminder');
        Route::post('advertisers/{advertiser}/claim-reminder', [RadarClaimReminderController::class, 'store'])->name('admin.radar.advertisers.claim-reminder.store');
    });

/*
| TCK-2394 (ADR-0079, proposé) — publier sous mandat : `platform.radar.publish`, `super_admin` seul, comme « publier pour lui ».
| Refusé tant que le drapeau `radar_mandate` est éteint.
*/
Route::middleware(['auth:sanctum', 'super-admin', 'platform-can:'.PlatformAbility::RadarPublish->value])
    ->prefix('admin/radar')
    ->group(function () {
        Route::post('advertisers/{advertiser}/publish-mandate', [RadarPublicationController::class, 'publishUnderMandate'])->middleware('idempotent')->name('admin.radar.advertisers.publish-mandate');
    });

/*
| TCK-2470 (ADR-0087 §6) — les cibles de la demande : le réglage (`/demand`) et l'historique des révisions par l'IA
| (`/targets/revisions`). Lire : `platform.radar.operate` ; allumer, rafraîchir, défaire : `platform.radar.publish`
| (`super_admin` seul). ⚠ DÉCLARÉES AVANT `targets/{target}` (TCK-2468, plus bas) : la route littérale d'abord, sinon
| `GET targets/revisions` serait lu comme la cible « revisions » (`RadarDemandApiTest` le garde).
*/
Route::middleware(['auth:sanctum', 'super-admin', 'platform-can:'.PlatformAbility::RadarOperate->value])
    ->prefix('admin/radar')
    ->group(function () {
        Route::get('demand', [RadarDemandController::class, 'show'])->name('admin.radar.demand.show');
        Route::get('targets/revisions', [RadarDemandController::class, 'revisions'])->name('admin.radar.targets.revisions.index');
    });
Route::middleware(['auth:sanctum', 'super-admin', 'platform-can:'.PlatformAbility::RadarPublish->value])
    ->prefix('admin/radar')
    ->group(function () {
        Route::patch('demand', [RadarDemandController::class, 'update'])->name('admin.radar.demand.update');
        Route::post('demand/refresh', [RadarDemandController::class, 'refresh'])->name('admin.radar.demand.refresh');
        Route::post('targets/revisions/{revision}/revert', [RadarDemandController::class, 'revert'])->name('admin.radar.targets.revisions.revert');
    });

/*
| TCK-2468 (ADR-0087 §5) — les cibles : ce que la collecte cherche. Les lire, avec leurs annonces : `platform.radar.operate`.
| Les créer, modifier, retirer : `platform.radar.publish`, `super_admin` seul — même partage que les sources (ADR-0080) :
| une cible engage ce que la collecte lit et ce que l'extraction paie.
*/
Route::middleware(['auth:sanctum', 'super-admin', 'platform-can:'.PlatformAbility::RadarOperate->value])
    ->prefix('admin/radar')
    ->group(function () {
        Route::get('targets', [RadarTargetController::class, 'index'])->name('admin.radar.targets.index');
        Route::get('targets/{target}', [RadarTargetController::class, 'show'])->name('admin.radar.targets.show');
        Route::get('targets/{target}/listings', [RadarTargetController::class, 'listings'])->name('admin.radar.targets.listings');
    });
Route::middleware(['auth:sanctum', 'super-admin', 'platform-can:'.PlatformAbility::RadarPublish->value])
    ->prefix('admin/radar')
    ->group(function () {
        Route::post('targets', [RadarTargetController::class, 'store'])->name('admin.radar.targets.store');
        Route::patch('targets/{target}', [RadarTargetController::class, 'update'])->name('admin.radar.targets.update');
        Route::delete('targets/{target}', [RadarTargetController::class, 'destroy'])->name('admin.radar.targets.destroy');
    });
