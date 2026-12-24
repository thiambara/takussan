<?php

namespace App\Http\Controllers\Api\Me;

use App\Http\Controllers\Base\Controller;
use App\Models\PropertyContact;
use App\Models\User;
use App\Services\Property\FormerAccountPhoneContacts;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * TCK-3328 (P278.06) — les contacts sur place saisis à la main qui portent encore l'ancien numéro du compte : les lire,
 * les remplacer par le nouveau, ou les garder. Le compte ne lit et n'écrit que sur SES biens, ceux qu'il peut encore
 * modifier ({@see FormerAccountPhoneContacts::proposed()}).
 */
class FormerPhoneContactController extends Controller
{
    public function __construct(private readonly FormerAccountPhoneContacts $contacts) {}

    public function index(Request $request): JsonResponse
    {
        return $this->liste($request->user());
    }

    public function replace(Request $request): JsonResponse
    {
        $this->contacts->replace($request->user());

        return $this->liste($request->user());
    }

    public function destroy(Request $request): JsonResponse
    {
        $this->contacts->keep($request->user());

        return $this->liste($request->user());
    }

    private function liste(User $user): JsonResponse
    {
        return $this->json(['data' => $this->contacts->proposed($user)->map(fn (PropertyContact $contact): array => [
            'id' => $contact->id,
            'label' => $contact->label,
            'phone' => $contact->phone,
            'property' => ['id' => $contact->property->id, 'title' => $contact->property->title],
        ])->all()]);
    }
}
