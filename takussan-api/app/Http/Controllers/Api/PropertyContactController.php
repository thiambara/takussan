<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\ReplacePropertyContactsRequest;
use App\Models\Enums\FormerAccountPhone;
use App\Models\Property;
use App\Models\PropertyContact;
use App\Support\CanonicalPhone;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection as BaseCollection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** TCK-633 (lot C) — lire et écrire les contacts sur place d'un bien. */
class PropertyContactController extends Controller
{
    public function index(Request $request, Property $property): JsonResponse
    {
        $this->authorize('update', $property);

        return $this->json(['data' => $this->lignes($property)]);
    }

    /** Remplace la liste, ou n'y écrit que la différence (P330.03) : voir {@see ReplacePropertyContactsRequest}. */
    public function replace(ReplacePropertyContactsRequest $request, Property $property): JsonResponse
    {
        DB::transaction(function () use ($request, $property): void {
            // Deux écritures simultanées se sérialisent sur la ligne du bien (piège n° 2) :
            // sans ce verrou, deux listes de 3 pouvaient en faire 6.
            Property::query()->whereKey($property->getKey())->lockForUpdate()->firstOrFail();
            // TCK-3328 — la marque suit le numéro : sans quoi le ressaisir remettrait en service l'ancien numéro de
            // l'annonceur.
            $actuels = $property->contacts()->lockForUpdate()->get();
            $marques = $actuels->whereNotNull('former_account_phone')
                ->mapWithKeys(fn (PropertyContact $c) => [CanonicalPhone::fold($c->phone) => $c->former_account_phone]);

            if ($request->parDifference()) {
                $this->appliquerLaDifference($property, $actuels, $marques, $request->validated());

                return;
            }

            $property->contacts()->delete();
            foreach (array_values((array) $request->validated('contacts')) as $position => $contact) {
                $property->contacts()->create(self::champs($contact, $marques) + ['position' => $position]);
            }
        });

        return $this->json(['data' => $this->lignes($property)]);
    }

    /**
     * P330.03 (ADR-0153) — le reste de la liste n'est pas touché, et un champ absent garde sa valeur du jour. Un contact
     * retiré ailleurs ne revient que si un numéro vient de lui être tapé.
     *
     * @param  Collection<int, PropertyContact>  $actuels
     * @param  BaseCollection<string, FormerAccountPhone>  $marques
     * @param  array<string, mixed>  $difference
     */
    private function appliquerLaDifference(Property $property, Collection $actuels, BaseCollection $marques, array $difference): void
    {
        $retires = array_map(intval(...), $difference['removed_contact_ids'] ?? []);
        $property->contacts()->whereKey($retires)->delete();
        $restants = $actuels->except($retires);

        foreach ($difference['touched_contacts'] ?? [] as $touche) {
            $champs = self::champs($touche, $marques);
            $contact = isset($touche['id']) ? $restants->find((int) $touche['id']) : null;
            if ($contact !== null) {
                $contact->update($champs);
            } elseif (isset($champs['phone']) && ! $restants->contains(fn (PropertyContact $c): bool => self::estDeja($c, $champs))) {
                $restants->push($property->contacts()->create($champs + ['position' => (int) $restants->max('position') + ($restants->isEmpty() ? 0 : 1)]));
            }
        }

        if ($restants->count() > ReplacePropertyContactsRequest::MAX_CONTACTS) {
            throw ValidationException::withMessages(['touched_contacts' => __('validation.max.array', ['attribute' => 'contacts', 'max' => ReplacePropertyContactsRequest::MAX_CONTACTS])]);
        }
    }

    /**
     * Les seuls champs reçus, à la forme de la base.
     *
     * @param  array<string, mixed>  $contact
     * @param  BaseCollection<string, FormerAccountPhone>  $marques
     * @return array<string, mixed>
     */
    private static function champs(array $contact, BaseCollection $marques): array
    {
        $champs = [];
        if (array_key_exists('label', $contact)) {
            $label = trim((string) $contact['label']);
            $champs['label'] = $label !== '' ? $label : null;
        }
        if (isset($contact['phone'])) {
            $champs['phone'] = (string) $contact['phone'];
            $champs['former_account_phone'] = $marques->get(CanonicalPhone::fold($champs['phone']));
        }
        if (array_key_exists('has_whatsapp', $contact)) {
            $champs['has_whatsapp'] = (bool) $contact['has_whatsapp'];
        }

        return $champs;
    }

    /**
     * L'ajout rejoué après une réponse perdue.
     *
     * @param  array<string, mixed>  $champs
     */
    private static function estDeja(PropertyContact $contact, array $champs): bool
    {
        return CanonicalPhone::fold($contact->phone) === CanonicalPhone::fold($champs['phone'])
            && $contact->label === ($champs['label'] ?? null)
            && $contact->has_whatsapp === ($champs['has_whatsapp'] ?? false);
    }

    /** @return list<array{id: int, label: ?string, phone: string, has_whatsapp: bool, position: int}> */
    private function lignes(Property $property): array
    {
        return $property->contacts()->get()
            ->map(fn (PropertyContact $c) => [
                'id' => $c->id,
                'label' => $c->label,
                'phone' => $c->phone,
                'has_whatsapp' => $c->has_whatsapp,
                'position' => $c->position,
            ])
            ->values()
            ->all();
    }
}
