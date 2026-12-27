<?php

use App\Http\Controllers\Api\PropertyVisitController;
use Illuminate\Support\Facades\Route;

Route::middleware('auth:sanctum')->group(function () {
    Route::get('property-visits', [PropertyVisitController::class, 'index'])->name('property-visits.index');
    // TCK-2585 — routes littérales AVANT `{visit}` : les compteurs des onglets, les créneaux libres
    // de la console, la confirmation et l'attribution en lot (bornées comme la planification).
    Route::get('property-visits/counts', [PropertyVisitController::class, 'counts'])->name('property-visits.counts');
    Route::get('property-visits/slots', [PropertyVisitController::class, 'slots'])->name('property-visits.slots');
    Route::post('property-visits/bulk-confirm', [PropertyVisitController::class, 'bulkConfirm'])
        ->middleware('throttle:visit-planning')
        ->name('property-visits.bulk-confirm');
    Route::post('property-visits/bulk-assign', [PropertyVisitController::class, 'bulkAssign'])
        ->middleware('throttle:visit-planning')
        ->name('property-visits.bulk-assign');
    Route::get('property-visits/{visit}', [PropertyVisitController::class, 'show'])->name('property-visits.show');
    // TCK-590 — la planification confirmée fait partir un SMS : bornée par émetteur et par
    // destinataire (`visit-planning`, vérification adverse B2).
    Route::post('property-visits', [PropertyVisitController::class, 'store'])
        ->middleware(['throttle:visit-planning', 'idempotent'])
        ->name('property-visits.store');
    Route::put('property-visits/{visit}', [PropertyVisitController::class, 'update'])->name('property-visits.update');
    Route::patch('property-visits/{visit}', [PropertyVisitController::class, 'update']);
    Route::post('property-visits/{visit}/confirm', [PropertyVisitController::class, 'confirm'])->name('property-visits.confirm');
    Route::post('property-visits/{visit}/complete', [PropertyVisitController::class, 'complete'])->name('property-visits.complete');
    // TCK-1375 (P115.05) — le visiteur n'est pas venu : la visite passée est marquée absente.
    Route::post('property-visits/{visit}/no-show', [PropertyVisitController::class, 'noShow'])->name('property-visits.no-show');
    Route::post('property-visits/{visit}/cancel', [PropertyVisitController::class, 'cancel'])->name('property-visits.cancel');
    // TCK-590 — prise en charge par le personnel, et nouveau créneau proposé par le visiteur.
    Route::post('property-visits/{visit}/claim', [PropertyVisitController::class, 'claim'])->name('property-visits.claim');
    Route::get('property-visits/{visit}/slots', [PropertyVisitController::class, 'visitSlots'])->name('property-visits.visit-slots');
    Route::post('property-visits/{visit}/reschedule', [PropertyVisitController::class, 'reschedule'])->name('property-visits.reschedule');
    Route::post('property-visits/{visit}/feedback', [PropertyVisitController::class, 'feedback'])->name('property-visits.feedback');
    // TCK-2578 (ADR-0101) — le compte rendu de l'agence : créé en POST, modifié en PATCH.
    Route::post('property-visits/{visit}/report', [PropertyVisitController::class, 'report'])->name('property-visits.report');
    Route::patch('property-visits/{visit}/report', [PropertyVisitController::class, 'report'])->name('property-visits.report.update');
    Route::delete('property-visits/{visit}', [PropertyVisitController::class, 'destroy'])->name('property-visits.destroy');
});
