<?php

use App\Http\Controllers\Api\Admin\GeoNeighborhoodAdminController;
use App\Http\Controllers\Api\Admin\GeoNeighborhoodCoverController;
use App\Http\Controllers\Api\GeoLinkController;
use App\Http\Controllers\Public\GeoReferentialController;
use Illuminate\Support\Facades\Route;

/*
| TCK-633 (ADR-0062) — le référentiel géographique. Fichier propre au lot D : `routes/api/public.php`
| est tenu par un autre lot. Même groupe que les lectures publiques : préfixe `public`, nom
| `public.`, limiteur `public-read`.
*/
Route::prefix('public/geo')->name('public.geo.')->middleware('throttle:public-read')->group(function () {
    // TCK-1207 (P103.03) — listes fermées, sans appelant ni langue dans le corps : cache public de
    // cinq minutes et `ETag`, comme les énumérations (`enums.php`).
    Route::get('regions', [GeoReferentialController::class, 'regions'])->middleware('cache.headers:public;max_age=300;etag')->name('regions');
    Route::get('cities', [GeoReferentialController::class, 'cities'])->middleware('cache.headers:public;max_age=300;etag')->name('cities');
    // P187.05 (TCK-1851) — 18 chiffres au plus, et non `whereNumber()` : une suite plus longue
    // sortait de `bigint` et rendait 500 à la liaison ; elle rend désormais le 404 d'un `/abc`.
    Route::get('cities/{city}', [GeoReferentialController::class, 'city'])->where('city', '[0-9]{1,18}')->name('cities.show');
    Route::get('neighborhoods', [GeoReferentialController::class, 'neighborhoods'])->name('neighborhoods');
});

// TCK-633 (addendum du plan maître, interface D → E) — le catalogue approuvé des équipements, lu
// sans compte par les filtres de la recherche publique (`/api/tags` exige un compte).
// TCK-1207 (P103.03) — même cache public que les énumérations.
Route::middleware(['throttle:public-read', 'cache.headers:public;max_age=300;etag'])->get('public/amenities', [GeoReferentialController::class, 'amenities'])->name('public.amenities');

// TCK-633 (AC9) — un lien court collé : requête SORTANTE, d'où le compte exigé et le limiteur serré.
Route::middleware(['auth:sanctum', 'throttle:20,1'])->post('geo/resolve-link', GeoLinkController::class)->name('geo.resolve-link');

// TCK-2599 (ADR-0093) — la même résolution SANS compte, pour l'annonce commencée avant l'inscription :
// même contrôleur, même FormRequest, même liste d'hôtes. Hors du groupe `public/geo` ci-dessus pour
// ne porter QUE son limiteur par IP (10/min) : `public-read` (90/min) n'a rien à y ajouter.
Route::middleware('throttle:public-geo-link')->post('public/geo/resolve-link', GeoLinkController::class)->name('public.geo.resolve-link');

// TCK-633 (AC5) — la file des quartiers proposés : super-admin seulement.
Route::middleware(['auth:sanctum', 'super-admin'])->prefix('admin/geo')->name('admin.geo.')->group(function () {
    Route::get('neighborhoods', [GeoNeighborhoodAdminController::class, 'index'])->name('neighborhoods.index');
    Route::post('neighborhoods/{neighborhood}/approve', [GeoNeighborhoodAdminController::class, 'approve'])->name('neighborhoods.approve');
    Route::post('neighborhoods/{neighborhood}/reject', [GeoNeighborhoodAdminController::class, 'reject'])->name('neighborhoods.reject');
    Route::patch('neighborhoods/{neighborhood}', [GeoNeighborhoodAdminController::class, 'rename'])->name('neighborhoods.rename');
    Route::post('neighborhoods/{neighborhood}/merge', [GeoNeighborhoodAdminController::class, 'merge'])->name('neighborhoods.merge');

    // TCK-3056 — la fiche d'un quartier (photo, textes, dernières annonces, page publique).
    Route::get('neighborhoods/{neighborhood}', [GeoNeighborhoodAdminController::class, 'show'])->where('neighborhood', '[0-9]+')->name('neighborhoods.show');

    // TCK-2844 (ADR-0109) — la photo d'un quartier, sur les tuiles de l'accueil. L'import nomme un
    // fichier de Commons par son TITRE ; le limiteur borne les requêtes sortantes.
    Route::get('neighborhoods/{neighborhood}/cover/suggestions', [GeoNeighborhoodCoverController::class, 'suggestions'])->middleware('throttle:30,1')->name('neighborhoods.cover.suggestions');
    Route::post('neighborhoods/{neighborhood}/cover/import', [GeoNeighborhoodCoverController::class, 'import'])->middleware('throttle:30,1')->name('neighborhoods.cover.import');
    Route::post('neighborhoods/{neighborhood}/cover', [GeoNeighborhoodCoverController::class, 'store'])->name('neighborhoods.cover.store');
    Route::delete('neighborhoods/{neighborhood}/cover', [GeoNeighborhoodCoverController::class, 'destroy'])->name('neighborhoods.cover.destroy');
});
