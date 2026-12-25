<?php

namespace App\Rules;

use App\Models\Customer;
use App\Models\User;
use App\Services\Lecture\ClientCite;
use Closure;
use Illuminate\Contracts\Validation\ValidationRule;

/**
 * TCK-590 (contrainte 3) — `customer_id` d'une visite désigne toujours une fiche de l'agence du
 * bien.
 *
 * `exists:customers,id` acceptait la fiche d'une AUTRE agence. La visite apparaissait alors dans
 * `index` chez l'utilisateur de cette fiche, et `PropertyVisitPolicy::view` lui en ouvrait la
 * lecture — et l'annulation, que `CancelPropertyVisitRequest` délègue à `view`. Un bien sans agence
 * n'a pas de fichier clients : aucune fiche n'y est rattachable.
 *
 * TCK-3472 (P290.01) — avec un `$lecteur`, la fiche doit aussi se lire par lui (`CustomerPolicy::view`), sauf
 * `$ficheDejaPortee`, celle de la demande qu'il traite, et celle de l'objet que cite `$source` (TCK-3697, {@see ClientCite}). Le refus est celui d'un identifiant inconnu : il ne dit
 * pas que la fiche existe.
 */
class ClientDeLAgence implements ValidationRule
{
    /** @param  array<string, mixed>  $source */
    public function __construct(
        private readonly ?int $agencyId,
        private readonly ?User $lecteur = null,
        private readonly ?int $ficheDejaPortee = null,
        private readonly array $source = [],
    ) {}

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if ($value === null) {
            return;
        }

        $customer = is_numeric($value) ? Customer::query()->find((int) $value) : null;

        if ($this->agencyId === null || $customer === null
            || $customer->agency_id === null || (int) $customer->agency_id !== $this->agencyId
            || ! $this->seLit($customer)) {
            $fail(__('visits.customer_unavailable'));
        }
    }

    private function seLit(Customer $customer): bool
    {
        return $this->lecteur === null
            || $customer->getKey() === $this->ficheDejaPortee
            || $this->lecteur->can('view', $customer)
            || ClientCite::dansLaSuiteDe($this->lecteur, $customer, $this->source);
    }
}
