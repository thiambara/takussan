<?php

namespace App\Observers;

use App\Models\Customer;
use App\Models\Lease;
use App\Models\Property;
use App\Services\Model\DocumentShareLinkService;
use Illuminate\Database\Eloquent\Model;

/**
 * TCK-3202 (P260.04, décision du porteur du 2026-12-23) — supprimer un bien, un bail ou une fiche client révoque
 * les liens publics de ses documents, et la restauration ne les rouvre pas.
 *
 * La restauration révoque elle aussi : un porteur supprimé avant cette règle a gardé des liens ouverts, que
 * `DocumentShareLinkService::validate()` ne refuse que tant qu'il est supprimé.
 */
class RevoqueLesLiensDeSesDocuments
{
    /** @var list<class-string<Model>> */
    public const PORTEURS = [Property::class, Lease::class, Customer::class];

    public function __construct(private readonly DocumentShareLinkService $shareLinks) {}

    public function deleted(Model $porteur): void
    {
        $this->shareLinks->revokeOfCarrier($porteur);
    }

    public function restored(Model $porteur): void
    {
        $this->shareLinks->revokeOfCarrier($porteur);
    }
}
