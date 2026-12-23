<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\MarkSavedSearchViewedRequest;
use App\Http\Requests\Api\StoreSavedSearchRequest;
use App\Http\Requests\Api\UpdateSavedSearchRequest;
use App\Http\Resources\SavedSearchResource;
use App\Models\AlertSubscriber;
use App\Models\SavedSearch;
use App\Services\Model\SearchService;
use App\Services\Notifications\Sms\PhoneNumber;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

use function Illuminate\Support\defer;

class SavedSearchController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $searches = SavedSearch::where('user_id', $request->user()->id)->latest()->get();

        return $this->json([
            'data' => SavedSearchResource::collection($searches)->toArray($request),
        ]);
    }

    public function store(StoreSavedSearchRequest $request, SearchService $searchService): JsonResponse
    {
        $data = $request->validated();

        $search = SavedSearch::create(array_merge($data, [
            'user_id' => $request->user()->id,
            'is_active' => true,
            // TCK-615 (ADR-0050, amendement du 2026-11-16, B) — la première alerte ne porte que ce qui
            // est publié après la création, jamais l'historique.
            'last_notified_at' => now(),
        ]));
        // TCK-2470 — compté tout de suite : à 0 jusqu'au passage des alertes, la recherche compterait comme une demande
        // sans résultat pour le Radar. Un moteur indisponible ne fait pas échouer la création. Revue de code du 2026-11-04 :
        // APRÈS la réponse (`defer`), hors de son chemin — la réponse porte le compte d'avant (`null` à la création : pas
        // encore compté), que le front n'affiche pas.
        defer(fn () => $searchService->refreshResultsCount($search));

        return $this->json([
            'data' => SavedSearchResource::make($search)->resolve($request),
        ], 201);
    }

    public function update(UpdateSavedSearchRequest $request, SavedSearch $savedSearch, SearchService $searchService): JsonResponse
    {

        $data = $request->validated();

        $savedSearch->fill($data)->save();
        // TCK-2470 — d'autres critères, un autre compte ; un nom ou une fréquence ne relancent rien. Après la réponse,
        // comme à la création (revue de code du 2026-11-04).
        if ($savedSearch->wasChanged('criteria')) {
            defer(fn () => $searchService->refreshResultsCount($savedSearch));
        }

        return $this->json([
            'data' => SavedSearchResource::make($savedSearch->refresh())->resolve($request),
        ]);
    }

    /**
     * TCK-599 (ADR-0050 §4, contrainte 7) — rattache au compte les alertes sans compte de SON
     * contact, et seulement s'il est VÉRIFIÉ : l'e-mail (`email_verified_at`, repli ADR-0025) ou le
     * téléphone (`phone_verified_at`, E.164). Jamais par déclaration. Les demandes rattachées
     * quittent `alert_subscribers` : le compte porte désormais le contact. TCK-2430 : sous toutes les clés
     * reconnues, une alerte écrite avant une rotation d'`APP_KEY` comprise. TCK-3313 : la recherche garde l'empreinte du jeton
     * de désinscription, pour que le lien des courriels déjà partis agisse encore.
     */
    public function claim(Request $request): JsonResponse
    {
        $user = $request->user();
        $hashes = [];
        if ($user->email && $user->email_verified_at) {
            $hashes = [...$hashes, ...AlertSubscriber::contactHashes(AlertSubscriber::CHANNEL_EMAIL, (string) $user->email)];
        }
        if ($user->phone && $user->phone_verified_at && PhoneNumber::isValid(preg_replace('/\s+/', '', (string) $user->phone) ?? '')) {
            $hashes = [...$hashes, ...AlertSubscriber::contactHashes(AlertSubscriber::CHANNEL_WHATSAPP, (string) $user->phone)];
        }
        if ($hashes === []) {
            return $this->json(['data' => ['claimed' => 0]]);
        }

        $claimed = DB::transaction(function () use ($user, $hashes): int {
            $subscribers = AlertSubscriber::query()
                ->whereIn('contact_hash', $hashes)
                ->whereNotNull('confirmed_at')
                ->lockForUpdate()
                ->get();
            $taken = SavedSearch::query()->where('user_id', $user->id)->pluck('name')->all();
            $claimed = 0;

            $empreintes = $subscribers->pluck('unsubscribe_token_hash', 'id');

            foreach (SavedSearch::query()->whereIn('alert_subscriber_id', $subscribers->modelKeys())->orderBy('id')->get() as $search) {
                // `(user_id, name)` est unique : un nom déjà pris reçoit le numéro de la recherche,
                // testé AVANT d'écrire (une violation abandonnerait la transaction, piège n° 1).
                $name = in_array($search->name, $taken, true) ? $search->name.' #'.$search->id : $search->name;
                $search->forceFill([
                    'unsubscribe_token_hash' => $empreintes[$search->alert_subscriber_id],
                    'user_id' => $user->id,
                    'alert_subscriber_id' => null,
                    'name' => $name,
                ])->save();
                $taken[] = $name;
                $claimed++;
            }
            AlertSubscriber::query()->whereKey($subscribers->modelKeys())->delete();

            return $claimed;
        });

        return $this->json(['data' => ['claimed' => $claimed]]);
    }

    /**
     * TCK-599 (ADR-0050, décision de session 4) — couper CETTE alerte depuis le lien de l'e-mail,
     * sans session : l'URL est signée (relative, 60 jours) et la route n'accepte que `POST` — un
     * scanneur de liens qui suit le lien ne désinscrit rien.
     */
    public function unsubscribe(SavedSearch $savedSearch): JsonResponse
    {
        $savedSearch->forceFill(['notification_frequency' => 'off'])->save();

        return $this->json(['data' => ['notification_frequency' => 'off']]);
    }

    /**
     * TCK-2507 — le titulaire a ouvert sa recherche ({@see MarkSavedSearchViewedRequest}, 404 pour un autre). Sans
     * toucher `updated_at` : une ouverture n'est pas une modification de la recherche.
     */
    public function viewed(MarkSavedSearchViewedRequest $request, SavedSearch $savedSearch): JsonResponse
    {
        $savedSearch->timestamps = false;
        $savedSearch->forceFill(['last_viewed_at' => now()])->save();

        return $this->json(null, 204);
    }

    public function destroy(Request $request, SavedSearch $savedSearch): JsonResponse
    {
        abort_unless($savedSearch->user_id === $request->user()->id, 403);
        $savedSearch->delete();

        return $this->json(['message' => 'deleted'], 204);
    }
}
