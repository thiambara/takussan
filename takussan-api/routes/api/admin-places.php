<?php

use App\Http\Controllers\Api\Admin\AdminPlaceTextController;
use App\Models\PlaceText;
use Illuminate\Support\Facades\Route;

/*
| TCK-3027 (ADR-0141 § 5) — les textes d'un lieu (ville, quartier) dans la console super-admin. Aucun
| `platform-can` : `super_admin` seul, par le refus par défaut d'`EnsureSuperAdmin`, comme la photo du
| quartier (ADR-0109, `routes/api/geo.php`). `{locale}` n'admet que les langues écrites (`PlaceText::LOCALES`) :
| pas de `wo` tant que le wolof est en pause. Le brouillon appelle un modèle : limiteur serré.
*/
Route::middleware(['auth:sanctum', 'super-admin'])
    ->prefix('admin/places/{type}/{id}/texts/{locale}')
    ->name('admin.places.texts.')
    ->where([
        'type' => 'city|neighborhood',
        'id' => '[0-9]{1,18}',
        'locale' => implode('|', PlaceText::LOCALES),
    ])
    ->group(function () {
        Route::get('/', [AdminPlaceTextController::class, 'show'])->name('show');
        Route::put('/', [AdminPlaceTextController::class, 'update'])->name('update');
        Route::post('draft', [AdminPlaceTextController::class, 'draft'])->middleware('throttle:10,1')->name('draft');
        Route::post('publish', [AdminPlaceTextController::class, 'publish'])->name('publish');
        Route::post('unpublish', [AdminPlaceTextController::class, 'unpublish'])->name('unpublish');
    });
