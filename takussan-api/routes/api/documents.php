<?php

use App\Http\Controllers\Api\DocumentController;
use App\Http\Controllers\Api\DocumentShareLinkController;
use App\Http\Controllers\Api\DocumentVaultArchiveController;
use App\Http\Controllers\Api\DocumentVaultController;
use App\Http\Controllers\Api\DocumentVersionController;
use Illuminate\Support\Facades\Route;

Route::middleware('auth:sanctum')->group(function () {
    Route::get('documents', [DocumentController::class, 'index'])->name('documents.index');
    Route::post('documents', [DocumentController::class, 'store'])->middleware('idempotent')->name('documents.store');
    // TCK-2655 (ADR-0099) — le coffre, et les documents générés d'une cible ; `generated` est déclarée
    // AVANT `documents/{document}`.
    Route::get('me/document-vault', [DocumentVaultController::class, 'show'])->name('me.document-vault');
    // TCK-2770 — l'archive .zip d'un dossier du coffre (`?folder=`).
    Route::get('me/document-vault/archive', [DocumentVaultController::class, 'archive'])->name('me.document-vault.archive');
    // TCK-2812 (ADR-0099, amendement du 2026-11-14) — l'archive PRÉPARÉE au-delà du seuil synchrone : la
    // demande, l'état, et le lien signé réservé au demandeur (`signed` vérifié relatif dans le contrôleur).
    Route::post('me/document-vault/archives', [DocumentVaultArchiveController::class, 'store'])->name('me.document-vault.archives.store');
    Route::get('me/document-vault/archives', [DocumentVaultArchiveController::class, 'index'])->name('me.document-vault.archives.index');
    Route::get('me/document-vault/archives/{archive}/download', [DocumentVaultArchiveController::class, 'download'])
        ->whereUuid('archive')
        ->name('me.document-vault.archives.download');
    // TCK-2895 (ADR-0099, amendement du 2026-11-15) — le coffre de l'agence : l'arbre compté, pour son
    // personnel actif.
    Route::get('agency/document-vault', [DocumentVaultController::class, 'agency'])->name('agency.document-vault');
    Route::get('documents/generated', [DocumentVaultController::class, 'generated'])->name('documents.generated');
    Route::get('documents/{document}', [DocumentController::class, 'show'])->name('documents.show');
    Route::post('documents/{document}/verify', [DocumentController::class, 'verify'])->name('documents.verify');
    Route::delete('documents/{document}', [DocumentController::class, 'destroy'])->name('documents.destroy');
    // TCK-2759 (ADR-0099, amendement du 2026-11-12) — garder pour l'agence, ou montrer au client, un
    // document de fiche client.
    Route::patch('documents/{document}/visibility', [DocumentController::class, 'visibility'])->name('documents.visibility');

    // Document share links
    // TCK-078 — index lists active (non-revoked, non-expired) links for a document
    Route::get('documents/{document}/share-links', [DocumentShareLinkController::class, 'index'])->name('document-share-links.index');
    Route::post('documents/{document}/share', [DocumentShareLinkController::class, 'store'])->name('document-share-links.store');
    Route::delete('documents/{document}/share/{link}', [DocumentShareLinkController::class, 'destroy'])->name('document-share-links.destroy');
    // Document versions — TCK-097
    Route::get('documents/{document}/versions', [DocumentVersionController::class, 'index'])->name('document-versions.index');
    Route::post('documents/{document}/versions', [DocumentVersionController::class, 'store'])->name('document-versions.store');
    Route::get('documents/{document}/versions/{versionId}/download', [DocumentVersionController::class, 'download'])->where('versionId', '[0-9]{1,18}')->name('document-versions.download');
    Route::post('documents/{document}/versions/{versionId}/restore', [DocumentVersionController::class, 'restore'])->where('versionId', '[0-9]{1,18}')->name('document-versions.restore');
});

// Public share link routes (no auth required)
// TCK-602 (ADR-0051 §7) — débit par IP, GET comme POST, chaque geste sous son propre compteur (le
// préfixe : sans lui, toutes les routes `throttle:N,1` d'une IP partagent le même).
Route::get('share/{token}', [DocumentShareLinkController::class, 'show'])->middleware('throttle:30,1,share_show')->name('share.show');
Route::get('share/{token}/download', [DocumentShareLinkController::class, 'download'])->middleware('throttle:10,1,share_download')->name('share.download');
// TCK-587 §8 — le mot de passe d'un lien protégé voyage dans le CORPS d'un POST, jamais dans l'URL.
Route::post('share/{token}', [DocumentShareLinkController::class, 'show'])->middleware('throttle:30,1,share_show')->name('share.show.post');
Route::post('share/{token}/download', [DocumentShareLinkController::class, 'download'])->middleware('throttle:10,1,share_download')->name('share.download.post');
