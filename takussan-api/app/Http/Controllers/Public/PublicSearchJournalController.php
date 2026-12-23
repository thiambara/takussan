<?php

namespace App\Http\Controllers\Public;

use App\Http\Controllers\Base\Controller;
use App\Services\Search\SearchJournal;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * TCK-3019 (ADR-0088 § 8, amendement du 2026-11-29) — le NAVIGATEUR déclare la recherche qu'il a affichée.
 * `POST /api/public/properties/search-journal` (corps de formulaire `jeton=…`, le `meta.journal` de la recherche) → 204,
 * toujours. Sur le patron des impressions sponsorisées (TCK-2569, {@see PublicSponsoredImpressionController}).
 *
 * L'API ne journalise plus au service : la liste est rendue par le serveur du front, depuis un cache partagé, et ni son
 * IP ni son agent ne sont ceux du visiteur. La déclaration arrive avec les siens.
 *
 * - **Aucune fuite** : un jeton absent, faux, altéré, d'une autre clé ou trop vieux, et une déclaration d'un robot,
 *   rendent le même 204 sans corps et ne comptent rien ({@see SearchJournal::recordDeclared()}).
 * - **Bornée** : un visiteur par IP, par jour et par recherche (§ 2) ; le limiteur `public-search-journal`.
 */
final class PublicSearchJournalController extends Controller
{
    public function __invoke(Request $request, SearchJournal $journal): JsonResponse
    {
        $journal->recordDeclared($request, $request->input('jeton'));

        return $this->json(null, 204);
    }
}
