<?php

use App\Http\Controllers\Api\DocumentPdfController;
use App\Http\Controllers\Api\LeaseChainController;
use App\Http\Controllers\Api\LeaseController;
use App\Http\Controllers\Api\LeaseDefaultsController;
use App\Http\Controllers\Api\LeaseDepositRefundController;
use App\Http\Controllers\Api\LeaseEarlyTerminationController;
use App\Http\Controllers\Api\LeasePaymentAnnulmentController;
use App\Http\Controllers\Api\LeasePaymentController;
use App\Http\Controllers\Api\LeasePaymentDuplicateRefundController;
use App\Http\Controllers\Api\LeasePaymentWriteOffController;
use App\Http\Controllers\Api\LeaseRenewalController;
use App\Http\Controllers\Api\LeaseRentController;
use App\Http\Controllers\Api\LeaseSignatureController;
use App\Http\Controllers\Api\LeaseSummaryController;
use App\Http\Controllers\Api\LeaseTenantOptionsController;
use App\Http\Controllers\Api\PaymentReferenceController;
use Illuminate\Support\Facades\Route;

Route::middleware('auth:sanctum')->group(function () {
    Route::get('leases', [LeaseController::class, 'index'])->name('leases.index');
    Route::post('leases', [LeaseController::class, 'store'])->middleware('idempotent')->name('leases.store');
    // TCK-2642 — les comptes des onglets et des motifs de la file ; littérale, donc avant `leases/{lease}`.
    Route::get('leases/summary', LeaseSummaryController::class)->name('leases.summary');
    // TCK-2643 — le préremplissage d'un bail neuf depuis le bien et les réglages ; littérale, donc avant `leases/{lease}`.
    Route::get('leases/defaults', LeaseDefaultsController::class)->name('leases.defaults');
    // TCK-3699 — les locataires que le bailleur peut nommer au bail d'un bien ; littérale.
    Route::get('leases/tenant-options', LeaseTenantOptionsController::class)->name('leases.tenant-options');
    // TCK-2906 — l'aperçu du contrat d'un bail neuf, depuis le formulaire, sans rien écrire ; littérale.
    Route::post('leases/contract-preview', [DocumentPdfController::class, 'leaseContractPreview'])->name('leases.contract-preview');
    Route::get('leases/{lease}', [LeaseController::class, 'show'])->name('leases.show');
    Route::patch('leases/{lease}', [LeaseController::class, 'update'])->name('leases.update');
    // TCK-2764 — abandonner un brouillon jamais envoyé en signature (suppression douce).
    Route::delete('leases/{lease}', [LeaseController::class, 'destroy'])->name('leases.destroy');
    Route::post('leases/{lease}/activate', [LeaseController::class, 'activate'])->name('leases.activate');
    // TCK-596 §4B (ADR-0042) — signature par code : figer le contrat, recevoir son code, signer.
    Route::post('leases/{lease}/signature-request', [LeaseSignatureController::class, 'request'])->name('leases.signature.request');
    Route::post('leases/{lease}/signature/otp', [LeaseSignatureController::class, 'sendCode'])
        ->middleware('throttle:lease-signature-code')
        ->name('leases.signature.otp');
    Route::post('leases/{lease}/signature', [LeaseSignatureController::class, 'sign'])
        ->middleware('throttle:lease-signature')
        ->name('leases.signature.sign');
    // TCK-089 — replaces the legacy `LeaseController@renew` (TCK-027) which
    // did not enforce no-active-child / max-chain / tenant-immutable / event.
    Route::post('leases/{lease}/renew', [LeaseRenewalController::class, 'store'])->name('leases.renew');
    Route::get('leases/{lease}/chain', [LeaseChainController::class, 'index'])->name('leases.chain');
    Route::post('leases/{lease}/payments/generate-schedule', [LeaseController::class, 'generateSchedule'])->name('leases.payments.generate-schedule');
    // ADR-0152 § 5 (TCK-3758) — les loyers des mois signalés sans loyer, choisis par l'agence.
    Route::post('leases/{lease}/missing-rents', [LeaseController::class, 'issueMissingRents'])->name('leases.missing-rents.store');

    // TCK-088 — caution refund. Replaces the legacy `/refund-deposit`
    // endpoint (TCK-027) which only handled a single full refund without
    // amount/reason/attachments/payout/invoice.
    Route::post('leases/{lease}/deposit-refund', [LeaseDepositRefundController::class, 'store'])->name('leases.deposit-refund.store');
    Route::get('leases/{lease}/deposit-refund', [LeaseDepositRefundController::class, 'show'])->name('leases.deposit-refund.show');

    // TCK-090 — early termination workflow : request → cancel → confirm, with notice period and
    // penalty invoice. TCK-3698 (ADR-0042, amendement du 2026-12-25) — la seule voie de résiliation.
    Route::post('leases/{lease}/early-termination', [LeaseEarlyTerminationController::class, 'store'])->name('leases.early-termination.store');
    Route::delete('leases/{lease}/early-termination', [LeaseEarlyTerminationController::class, 'destroy'])->name('leases.early-termination.destroy');
    Route::post('leases/{lease}/early-termination/confirm', [LeaseEarlyTerminationController::class, 'confirm'])->name('leases.early-termination.confirm');
    Route::post('leases/{lease}/early-termination/waive-penalty', [LeaseEarlyTerminationController::class, 'waivePenalty'])->name('leases.early-termination.waive-penalty');

    // TCK-091 — Rent review on an active lease. The generic
    // `LeaseController@update` deliberately rejects `monthly_rent` so
    // that every rent change flows through this dedicated endpoint and
    // gets journaled in the activity log.
    Route::patch('leases/{lease}/rent', [LeaseRentController::class, 'update'])->name('leases.rent.update');
    Route::get('leases/{lease}/rent-history', [LeaseRentController::class, 'index'])->name('leases.rent-history.index');

    // Nested payments
    Route::get('leases/{lease}/payments', [LeasePaymentController::class, 'index'])->name('leases.payments.index');
    Route::post('leases/{lease}/payments', [LeasePaymentController::class, 'store'])->name('leases.payments.store');
    Route::post('leases/{lease}/sale-payments', [LeasePaymentController::class, 'storeSalePayment'])->name('leases.sale-payments.store');
    // P349.08 — la référence saisie a-t-elle déjà servi dans l'agence ? Un signe avant l'envoi, jamais un refus.
    Route::get('leases/{lease}/payment-reference', [PaymentReferenceController::class, 'lease'])->name('leases.payment-reference');
    Route::post('lease-payments/{payment}/mark-paid', [LeasePaymentController::class, 'markPaid'])
        ->name('lease-payments.mark-paid');
    // TCK-593 — la pénalité de retard réglée à l'agence (le loyer garde son statut).
    Route::post('lease-payments/{payment}/late-fee/mark-paid', [LeasePaymentController::class, 'markLateFeePaid'])
        ->name('lease-payments.late-fee.mark-paid');
    // TCK-608 — l'agence constate qu'elle a rendu un encaissement en double (sous 2FA, `ProtectedActions`).
    Route::post('lease-payments/{payment}/duplicate-refunded', [LeasePaymentDuplicateRefundController::class, 'store'])
        ->name('lease-payments.duplicate-refunded');
    // P345.04 — l'agence abandonne une échéance de loyer jamais encaissée (sous 2FA, `ProtectedActions`).
    Route::post('lease-payments/{payment}/write-off', [LeasePaymentWriteOffController::class, 'store'])
        ->name('lease-payments.write-off');
    // P349.01 (ADR-0158) — annuler un encaissement saisi à la main par erreur.
    Route::post('lease-payments/{payment}/annul', [LeasePaymentAnnulmentController::class, 'store'])
        ->name('lease-payments.annul');
    // P349.04 — de même pour le règlement d'une pénalité, seul.
    Route::post('lease-payments/{payment}/late-fee/annul', [LeasePaymentAnnulmentController::class, 'lateFee'])
        ->name('lease-payments.late-fee.annul');

    // Nested guarantors (many-to-many, max 3 per lease)
    Route::get('leases/{lease}/guarantors', [LeaseController::class, 'listGuarantors'])->name('leases.guarantors.index');
    Route::post('leases/{lease}/guarantors', [LeaseController::class, 'attachGuarantor'])->name('leases.guarantors.store');
    Route::delete('leases/{lease}/guarantors/{guarantor}', [LeaseController::class, 'detachGuarantor'])->name('leases.guarantors.destroy');

    // TCK-077 — PDF receipts & contract
    Route::get('leases/{lease}/receipts/{payment}/pdf', [DocumentPdfController::class, 'receipt'])
        ->name('leases.receipts.pdf');
    Route::get('leases/{lease}/contract/pdf', [DocumentPdfController::class, 'leaseContract'])
        ->name('leases.contract.pdf');
});
