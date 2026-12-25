<?php

namespace App\Http\Requests\Concerns;

use App\Models\Lease;
use App\Services\Lease\RepriseDuBail;
use Closure;
use Illuminate\Validation\Rule;

/** ADR-0152 (TCK-3756) — la déclaration d'un bail déjà commencé, par l'envoi en signature comme par la voie papier. */
trait DeclareLaRepriseDuBail
{
    /** @return array<string, array<int, mixed>> */
    protected function reglesDeLaReprise(Lease $bail): array
    {
        $attendue = RepriseDuBail::demandee($bail) && ! RepriseDuBail::dejaDeclaree($bail);

        return [
            'rent_settled_until' => [
                Rule::requiredIf($attendue), 'nullable', 'string',
                function (string $attribut, mixed $valeur, Closure $refuser) use ($bail): void {
                    if (RepriseDuBail::demandee($bail) && $valeur !== RepriseDuBail::AUCUN && ! RepriseDuBail::moisPossible($bail, (string) $valeur)) {
                        $refuser(__('errors.lease.settled_month_out_of_range', RepriseDuBail::moisPossibles($bail)));
                    }
                },
            ],
            'deposit_settled' => [Rule::requiredIf(RepriseDuBail::cautionDemandee($bail) && ($attendue || $this->filled('rent_settled_until'))), 'nullable', 'boolean'],
            'arrears_rent' => ['nullable', 'numeric', 'gt:0', 'max:999999999999'],
        ];
    }

    /** @return array{rent_settled_until?: ?string, deposit_settled?: mixed, arrears_rent?: mixed} */
    public function reprise(): array
    {
        return $this->safe()->only(['rent_settled_until', 'deposit_settled', 'arrears_rent']);
    }
}
