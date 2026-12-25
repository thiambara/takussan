<?php

use App\Http\Controllers\Api\Media\PrivateMediaController;
use App\Http\Controllers\Api\MediaController;
use Illuminate\Support\Facades\Route;

// TCK-3696 (P310.06) — un média ne se retire que par la route de son objet (`properties/{p}/media/{m}`,
// `inventories/{i}/room-photos/{m}`), qui porte ses gardes.
Route::middleware('auth:sanctum')->group(function () {
    Route::post('media', [MediaController::class, 'store'])
        ->middleware('throttle:30,1')
        ->name('media.store');
});

// TCK-539 — un fichier privé, derrière une URL signée émise par une réponse déjà autorisée
// (`PrivateMediaAccess::signedUrl()`). TCK-2115 (P215.01) — `{media}` se lie au modèle de Spatie, que
// `RefusesImpossibleRouteKeys` ne couvre pas : la contrainte de TCK-1851 rend 404 à un identifiant hors de
// `bigint` ou non numérique. Hors `auth:sanctum` : voir l'en-tête du contrôleur.
Route::get('media/{media}/file', PrivateMediaController::class)
    ->where('media', '[0-9]{1,18}')
    ->middleware(['signed:relative', 'throttle:60,1,media-file'])
    ->name('media.private.show');
