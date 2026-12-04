<?php

use App\Http\Controllers\Api\Admin\ReferentialProposalController;
use Illuminate\Support\Facades\Route;

// TCK-3056 (ADR-0142) — la file unique des propositions des Référentiels : super-admin seulement. Préfixe
// propre : elle n'appartient ni aux tags ni à la géographie ; les décisions restent sur leurs routes.
Route::middleware(['auth:sanctum', 'super-admin'])->prefix('admin/referentials')->name('admin.referentials.')->group(function () {
    Route::get('proposals', [ReferentialProposalController::class, 'index'])->name('proposals');
});
