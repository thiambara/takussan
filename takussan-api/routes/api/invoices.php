<?php

use App\Http\Controllers\Api\DocumentPdfController;
use App\Http\Controllers\Api\InvoiceController;
use App\Http\Controllers\Api\InvoiceDuplicateRefundController;
use Illuminate\Support\Facades\Route;

Route::middleware('auth:sanctum')->group(function () {
    Route::get('invoices', [InvoiceController::class, 'index'])->name('invoices.index');
    // TCK-1402 (ADR-0072) — une facture rejouée sous la même clé n'est créée qu'une fois.
    Route::post('invoices', [InvoiceController::class, 'store'])->middleware('idempotent')->name('invoices.store');
    Route::get('invoices/{invoice}', [InvoiceController::class, 'show'])->name('invoices.show');
    Route::post('invoices/{invoice}/send', [InvoiceController::class, 'send'])->name('invoices.send');
    Route::post('invoices/{invoice}/mark-paid', [InvoiceController::class, 'markPaid'])->name('invoices.mark-paid');
    // P349.05 (ADR-0158) — une facture notée payée par erreur redevient due.
    Route::post('invoices/{invoice}/reopen', [InvoiceController::class, 'reopen'])->name('invoices.reopen');
    Route::post('invoices/{invoice}/cancel', [InvoiceController::class, 'cancel'])->name('invoices.cancel');
    // TCK-3748 (P320.04) — l'avoir d'une facture payée puis entièrement remboursée.
    Route::post('invoices/{invoice}/credit-note', [InvoiceController::class, 'credit'])->name('invoices.credit-note');
    // TCK-3742 (P320.02) — un encaissement en double rendu (sous 2FA, `ProtectedActions`).
    Route::post('invoices/{invoice}/duplicate-refunded', [InvoiceDuplicateRefundController::class, 'store'])
        ->name('invoices.duplicate-refunded');

    // TCK-077 — PDF
    Route::get('invoices/{invoice}/pdf', [DocumentPdfController::class, 'invoice'])
        ->name('invoices.pdf');
});
