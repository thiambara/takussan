<?php

use App\Http\Controllers\Api\ContactGestureController;
use App\Http\Controllers\Api\CustomerController;
use App\Http\Controllers\Api\CustomerDuplicateProbeController;
use App\Http\Controllers\Api\CustomerInvitationController;
use App\Http\Controllers\Api\CustomerNoteController;
use App\Http\Controllers\Api\CustomerTagController;
use Illuminate\Support\Facades\Route;

Route::middleware('auth:sanctum')->group(function () {
    Route::get('customers', [CustomerController::class, 'index'])->name('customers.index');
    Route::get('customers/pipeline-stats', [CustomerController::class, 'pipelineStats'])->name('customers.pipeline-stats');
    // TCK-2588 — la sonde de doublon pendant la saisie. Littérale : avant `customers/{customer}`.
    Route::get('customers/duplicates', CustomerDuplicateProbeController::class)
        // TCK-2590 (décision 8 du porteur) — et vingt sondes au numéro COMPLET par heure et par personne.
        ->middleware(['throttle:20,1,customer_duplicate_probe', 'throttle:customer-duplicate-probe-full-number'])
        ->name('customers.duplicates');
    Route::post('customers', [CustomerController::class, 'store'])->middleware('idempotent')->name('customers.store');
    Route::get('customers/{customer}', [CustomerController::class, 'show'])->name('customers.show');
    // TCK-955 (ADR-0070 § 5) — le numéro de pièce en clair : admin de l'agence du client, sous
    // step-up, consultation journalisée.
    Route::get('customers/{customer}/sensitive', [CustomerController::class, 'sensitive'])
        ->whereNumber('customer')
        ->name('customers.sensitive');
    Route::put('customers/{customer}', [CustomerController::class, 'update'])->name('customers.update');
    Route::patch('customers/{customer}', [CustomerController::class, 'update']);
    Route::delete('customers/{customer}', [CustomerController::class, 'destroy'])->name('customers.destroy');
    Route::get('customers/{customer}/relationships', [CustomerController::class, 'relationships'])->name('customers.relationships.index');
    Route::post('customers/{customer}/primary-contact', [CustomerController::class, 'setPrimaryContact'])->name('customers.primary-contact');
    Route::patch('customers/{customer}/pipeline-stage', [CustomerController::class, 'updatePipelineStage'])->name('customers.pipeline-stage');
    // TCK-2874 (ADR-0110 § 8) — défaire le passage en Négociation fait par l'acceptation, dans les 24 h.
    Route::post('customers/{customer}/pipeline-stage/undo', [CustomerController::class, 'undoPipelineStage'])->name('customers.pipeline-stage.undo');
    // TCK-2591 — « Plus tard » sur l'étape proposée : 204, journalisé ; l'étape ne bouge pas.
    Route::post('customers/{customer}/suggested-stage/dismiss', [CustomerController::class, 'dismissSuggestedStage'])->name('customers.suggested-stage.dismiss');
    // P15.01 (TCK-2351) — inviter le client de la fiche à créer son compte (lien à usage unique).
    Route::post('customers/{customer}/invite', CustomerInvitationController::class)
        ->middleware('throttle:invitations-send')
        ->name('customers.invite');
    // TCK-591 — le journal de la fiche (client, notes, tâches), autorisé par la lecture du client.
    Route::get('customers/{customer}/activity', [CustomerController::class, 'activity'])->name('customers.activity');
    // TCK-2589 — le fil de la fiche (notes, visites, contacts, étapes), autorisé comme la lecture du client.
    Route::get('customers/{customer}/timeline', [CustomerController::class, 'timeline'])->name('customers.timeline');
    // TCK-2583 — un geste de contact sur la fiche (WhatsApp, appel, e-mail, SMS) : 204.
    Route::post('customers/{customer}/contacts', [ContactGestureController::class, 'forCustomer'])->name('customers.contacts.store');

    // Customer notes
    Route::get('customers/{customer}/notes', [CustomerNoteController::class, 'index'])->name('customer-notes.index');
    Route::post('customers/{customer}/notes', [CustomerNoteController::class, 'store'])->middleware('idempotent')->name('customer-notes.store');
    Route::delete('customers/{customer}/notes/{note}', [CustomerNoteController::class, 'destroy'])->name('customer-notes.destroy');

    // Customer tags (TCK-093)
    Route::post('customers/{customer}/tags', [CustomerTagController::class, 'store'])->name('customers.tags.store');
    Route::delete('customers/{customer}/tags/{tag}', [CustomerTagController::class, 'destroy'])->name('customers.tags.destroy');
});
