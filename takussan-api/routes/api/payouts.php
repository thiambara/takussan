<?php

use App\Http\Controllers\Api\PayoutClawbackController;
use App\Http\Controllers\Api\PayoutController;
use App\Http\Controllers\Api\PayoutMethodController;
use App\Http\Controllers\Api\PayoutNoticePdfController;
use App\Http\Controllers\Api\PayoutPreparationController;
use Illuminate\Support\Facades\Route;

Route::middleware('auth:sanctum')->group(function () {
    Route::get('payouts', [PayoutController::class, 'index'])->name('payouts.index');
    Route::post('payouts', [PayoutController::class, 'store'])->name('payouts.store');
    // TCK-594 — littérale, donc AVANT `payouts/{payout}`.
    Route::get('payouts/preparation', [PayoutPreparationController::class, 'show'])->name('payouts.preparation');
    Route::get('payouts/{payout}', [PayoutController::class, 'show'])->name('payouts.show');
    // TCK-2909 — l'avis de versement d'un reversement au bailleur terminé (PDF).
    Route::get('payouts/{payout}/notice/pdf', PayoutNoticePdfController::class)->name('payouts.notice.pdf');
    // TCK-594 (ADR-0039 §4) × TCK-589 — `approve` et `mark-processed` sont sous step-up 2FA :
    // `ProtectedActions::STEP_UP`, lue par `RequireRecentTwoFactor` (middleware du groupe `api`).
    Route::post('payouts/{payout}/approve', [PayoutController::class, 'approve'])->name('payouts.approve');
    Route::post('payouts/{payout}/mark-processed', [PayoutController::class, 'markProcessed'])
        ->name('payouts.mark-processed');
    Route::post('payouts/{payout}/mark-failed', [PayoutController::class, 'markFailed'])
        ->name('payouts.mark-failed');
    Route::post('payouts/{payout}/cancel', [PayoutController::class, 'cancel'])->name('payouts.cancel');

    // TCK-4012 (ADR-0039, point 2.9) — les reprises en cours de l'agence, et leur solde à la main.
    Route::get('payout-clawbacks', [PayoutClawbackController::class, 'index'])->name('payout-clawbacks.index');
    Route::post('payout-clawbacks/{clawback}/settle', [PayoutClawbackController::class, 'settle'])
        ->where('clawback', '[0-9]{1,18}')->name('payout-clawbacks.settle');

    // TCK-594 (ADR-0039 §6) — les destinations d'un bénéficiaire, côté agence (masquées).
    Route::get('payout-methods', [PayoutMethodController::class, 'index'])->name('payout-methods.index');
    Route::post('payout-methods/{payoutMethod}/verify', [PayoutMethodController::class, 'verify'])->name('payout-methods.verify');
    // TCK-3583 (P293.07) — revenir sur la vérification de l'agence, par qui peut vérifier.
    Route::delete('payout-methods/{payoutMethod}/verification', [PayoutMethodController::class, 'unverify'])->name('payout-methods.unverify');
});
