<?php

use App\Http\Controllers\Api\Admin\TagCatalogAdminController;
use App\Http\Controllers\Api\Admin\TagModerationAdminController;
use App\Http\Controllers\Api\TagController;
use Illuminate\Support\Facades\Route;

Route::middleware('auth:sanctum')->group(function () {
    Route::get('tags', [TagController::class, 'index'])->name('tags.index');
    Route::get('tags/{tag}', [TagController::class, 'show'])->name('tags.show');
    // TCK-3090 (ADR-0144 § 5) — créer, modifier et retirer une étiquette du catalogue sont des gestes de la
    // console : ils vivent sous `admin/tags`, plus ici (où ils n'ouvraient qu'au super-admin).
});

// TCK-633 (ADR-0062 §7) — la file des équipements proposés : super-admin seulement.
Route::middleware(['auth:sanctum', 'super-admin'])->prefix('admin/tags')->name('admin.tags.')->group(function () {
    // TCK-3056 — la liste de la console : genre, usage, fusionnabilité et suppressibilité.
    Route::get('/', [TagCatalogAdminController::class, 'index'])->name('index');
    // TCK-3090 (ADR-0144 § 5) — les écritures du catalogue, venues de `/api/tags`. `PATCH {tag}` reste le
    // renommage ; la modification complète est `PUT`.
    Route::post('/', [TagController::class, 'store'])->name('store');
    Route::put('{tag}', [TagController::class, 'update'])->name('update');
    Route::delete('{tag}', [TagController::class, 'destroy'])->name('destroy');
    Route::get('proposals', [TagModerationAdminController::class, 'proposals'])->name('proposals');
    Route::post('{tag}/approve', [TagModerationAdminController::class, 'approve'])->name('approve');
    Route::post('{tag}/reject', [TagModerationAdminController::class, 'reject'])->name('reject');
    Route::patch('{tag}', [TagModerationAdminController::class, 'rename'])->name('rename');
    Route::post('{tag}/merge', [TagModerationAdminController::class, 'merge'])->name('merge');
});
