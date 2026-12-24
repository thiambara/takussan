<?php

use App\Http\Controllers\Api\Admin\PropertyModerationController;
use App\Http\Controllers\Api\FavoriteController;
use App\Http\Controllers\Api\PropertyAncestorsController;
use App\Http\Controllers\Api\PropertyAvailabilityCheckController;
use App\Http\Controllers\Api\PropertyChildrenController;
use App\Http\Controllers\Api\PropertyCollaboratorController;
use App\Http\Controllers\Api\PropertyContactController;
use App\Http\Controllers\Api\PropertyController;
use App\Http\Controllers\Api\PropertyMediaController;
use App\Http\Controllers\Api\PropertyOpenRequestsController;
use App\Http\Controllers\Api\PropertyOwnerController;
use App\Http\Controllers\Api\PropertyPortfolioController;
use App\Http\Controllers\Api\PropertyPriceHistoryController;
use App\Http\Controllers\Api\PropertyTagController;
use App\Http\Controllers\Api\ReviewController;
use App\Http\Controllers\Api\ReviewSubjectSummaryController;
use Illuminate\Support\Facades\Route;

Route::middleware('auth:sanctum')->group(function () {
    Route::get('properties', [PropertyController::class, 'index'])->name('properties.index');
    // TCK-2637 — littérale, AVANT `properties/{property}` : les comptes des tuiles de la liste.
    Route::get('properties/portfolio-summary', [PropertyPortfolioController::class, 'summary'])->name('properties.portfolio-summary');
    Route::post('properties', [PropertyController::class, 'store'])->name('properties.store');
    // TCK-074 — bulk actions (must be declared before the `{property}` route).
    Route::post('properties/bulk-archive', [PropertyController::class, 'bulkArchive'])->name('properties.bulk-archive');
    // TCK-591 — dépublier en lot (jamais publier : la modération est unitaire).
    Route::post('properties/bulk-visibility', [PropertyController::class, 'bulkVisibility'])->name('properties.bulk-visibility');
    // TCK-603 — changer l'agent responsable en lot (jamais le propriétaire, ADR-0036).
    Route::post('properties/bulk-assign', [PropertyController::class, 'bulkAssign'])->name('properties.bulk-assign');

    // TCK-098 — moderation queue (admin-scoped: agency_admin sees own queue,
    // super_admin sees all). Lives outside /api/admin/* (which is super-admin
    // only since TCK-144) — gating stays in the controller.
    Route::get('properties/moderation', [PropertyModerationController::class, 'index'])
        ->name('properties.moderation.index');
    // TCK-2672 — le bien à valider vu en entier, avec sa liste de contrôle.
    Route::get('properties/moderation/{property}', [PropertyModerationController::class, 'show'])
        ->name('properties.moderation.show');
    Route::post('properties/{property}/approve', [PropertyModerationController::class, 'approve'])
        ->name('properties.moderation.approve');
    Route::post('properties/{property}/reject', [PropertyModerationController::class, 'reject'])
        ->name('properties.moderation.reject');
    Route::post('properties/{property}/resubmit', [PropertyModerationController::class, 'resubmit'])
        ->name('properties.moderation.resubmit');
    Route::post('properties/{property}/duplicate', [PropertyController::class, 'duplicate'])->name('properties.duplicate');
    Route::get('properties/{property}', [PropertyController::class, 'show'])->name('properties.show');
    Route::put('properties/{property}', [PropertyController::class, 'update'])->name('properties.update');
    Route::patch('properties/{property}', [PropertyController::class, 'update']);
    Route::delete('properties/{property}', [PropertyController::class, 'destroy'])->name('properties.destroy');
    Route::put('properties/{property}/status', [PropertyController::class, 'updateStatus'])->name('properties.status.update');
    Route::put('properties/{property}/visibility', [PropertyController::class, 'updateVisibility'])->name('properties.visibility.update');
    Route::put('properties/{property}/assigned-agent', [PropertyController::class, 'assignAgent'])->name('properties.assigned-agent.update');
    // TCK-999 (ADR-0036, amendement du 2026-10-19, voie 3) — « changer le titulaire » : l'aperçu, puis le geste.
    Route::get('properties/{property}/owner-transfer', [PropertyOwnerController::class, 'preview'])->name('properties.owner-transfer.preview');
    Route::put('properties/{property}/owner', [PropertyOwnerController::class, 'update'])->name('properties.owner.update');
    Route::post('properties/{property}/publish', [PropertyController::class, 'publish'])->name('properties.publish');
    Route::post('properties/{property}/unpublish', [PropertyController::class, 'unpublish'])->name('properties.unpublish');
    Route::post('properties/{property}/view', [PropertyController::class, 'recordView'])->name('properties.view');
    // TCK-3542 — ce qui reste ouvert au moment de passer le bien « Loué » ou « Vendu ».
    Route::get('properties/{property}/open-requests', PropertyOpenRequestsController::class)->name('properties.open-requests');
    Route::get('properties/{property}/children', [PropertyChildrenController::class, 'index'])->name('properties.children');
    Route::get('properties/{property}/ancestors', [PropertyAncestorsController::class, 'index'])->name('properties.ancestors');

    // Media
    Route::get('properties/{property}/media', [PropertyMediaController::class, 'index'])->name('properties.media.index');
    Route::post('properties/{property}/media', [PropertyMediaController::class, 'store'])->name('properties.media.store');
    Route::delete('properties/{property}/media/{mediaId}', [PropertyMediaController::class, 'destroy'])->where('mediaId', '[0-9]{1,18}')->name('properties.media.destroy');
    Route::put('properties/{property}/media/reorder', [PropertyMediaController::class, 'reorder'])->name('properties.media.reorder');

    // Collaborators
    Route::get('properties/{property}/collaborators', [PropertyCollaboratorController::class, 'index'])->name('properties.collaborators.index');
    Route::post('properties/{property}/collaborators', [PropertyCollaboratorController::class, 'store'])->name('properties.collaborators.store');
    // TCK-504 — littérale après `{collaborator}` : aucun conflit d'ordre avec `update`.
    Route::put('properties/{property}/collaborators/{collaborator}/primary', [PropertyCollaboratorController::class, 'designatePrimary'])->name('properties.collaborators.primary');
    Route::put('properties/{property}/collaborators/{collaborator}', [PropertyCollaboratorController::class, 'update'])->name('properties.collaborators.update');
    Route::delete('properties/{property}/collaborators/{collaborator}', [PropertyCollaboratorController::class, 'destroy'])->name('properties.collaborators.destroy');

    // TCK-633 (lot C) — les contacts sur place (3 au plus), lus et REMPLACÉS d'un bloc.
    Route::get('properties/{property}/contacts', [PropertyContactController::class, 'index'])->name('properties.contacts.index');
    Route::put('properties/{property}/contacts', [PropertyContactController::class, 'replace'])->name('properties.contacts.replace');

    // Tags (polymorphic attach/detach)
    Route::post('properties/{property}/tags', [PropertyTagController::class, 'sync'])->name('properties.tags.sync');
    Route::delete('properties/{property}/tags/{tag}', [PropertyTagController::class, 'destroy'])->name('properties.tags.destroy');

    // Price history
    Route::get('properties/{property}/price-history', [PropertyPriceHistoryController::class, 'index'])->name('properties.price-history.index');

    // Favorites
    Route::get('favorites', [FavoriteController::class, 'index'])->name('favorites.index');
    Route::post('favorites', [FavoriteController::class, 'store'])->name('favorites.store');
    // TCK-599 — liés `withTrashed()` : le favori d'un bien supprimé se retire et s'annote encore.
    Route::patch('favorites/{property}', [FavoriteController::class, 'update'])->withTrashed()->name('favorites.update');
    Route::delete('favorites/{property}', [FavoriteController::class, 'destroy'])->withTrashed()->name('favorites.destroy');

    // Reviews (nested under property)
    Route::get('properties/{property}/reviews', [ReviewController::class, 'indexForProperty'])->name('properties.reviews.index');
    Route::post('properties/{property}/reviews', [ReviewController::class, 'storeForProperty'])->name('properties.reviews.store');
    // TCK-597 — noter un agent, un prestataire (sur une intervention).
    Route::post('agents/{user}/reviews', [ReviewController::class, 'storeForAgent'])->name('agents.reviews.store');
    Route::post('service-providers/{serviceProviderProfile}/reviews', [ReviewController::class, 'storeForServiceProvider'])->name('service-providers.reviews.store');
    Route::post('reviews/{review}/reply', [ReviewController::class, 'reply'])->name('reviews.reply');
    // TCK-078 — owner/agency can retract their reply (or admin can moderate it away)
    Route::delete('reviews/{review}/reply', [ReviewController::class, 'deleteReply'])->name('reviews.reply.destroy');
    Route::post('reviews/{review}/approve', [ReviewController::class, 'approve'])->name('reviews.approve');
    Route::post('reviews/{review}/reject', [ReviewController::class, 'reject'])->name('reviews.reject');
    Route::post('reviews/{review}/report', [ReviewController::class, 'report'])->name('reviews.report');

    // Global reviews (admin moderation queue)
    Route::get('reviews', [ReviewController::class, 'index'])->name('reviews.index');
    // TCK-597 — la boîte des avis reçus (agent, bailleur, prestataire, admin d'agence).
    Route::get('reviews/received', [ReviewController::class, 'received'])->name('reviews.received');
    // TCK-2672 — publier un lot d'avis sans risque (au plus 100, tout ou rien).
    Route::post('reviews/moderate-batch', [ReviewController::class, 'moderateBatch'])->name('reviews.moderate-batch');
    Route::patch('reviews/{review}/moderate', [ReviewController::class, 'moderate'])->name('reviews.moderate');
    Route::get('reviews/{review}/reports', [ReviewController::class, 'reports'])->name('reviews.reports');
    // TCK-2930 — à côté d'un avis de la file : la note du sujet, ses autres avis publiés, « locataire depuis ».
    Route::get('reviews/{review}/subject-summary', [ReviewSubjectSummaryController::class, 'show'])->name('reviews.subject-summary.show');

    // TCK-2432 — la source d'un bien publié par le Radar a disparu : la question au titulaire, et sa réponse.
    Route::get('properties/{property}/availability-check', [PropertyAvailabilityCheckController::class, 'show'])->name('properties.availability-check.show');
    Route::post('properties/{property}/availability-check', [PropertyAvailabilityCheckController::class, 'answer'])->name('properties.availability-check.answer');
});
