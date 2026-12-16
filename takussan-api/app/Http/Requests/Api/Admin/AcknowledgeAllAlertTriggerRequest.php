<?php

namespace App\Http\Requests\Api\Admin;

use App\Http\Requests\BaseFormRequest;

/**
 * TCK-3034 — `POST /api/admin/alert-triggers/acknowledge-all` : marque vus les déclenchements ouverts que
 * désignent les filtres de l'index (query ou corps). `super_admin` seul — la route ne déclare aucun geste.
 */
class AcknowledgeAllAlertTriggerRequest extends BaseFormRequest
{
    /**
     * TCK-612 — exception motivée : `filter[…]` est un FILTRE, le même que l'index (`?filter[family]=exploitation`),
     * accepté dans la query comme dans le corps. Le pire qu'une URL réécrite puisse y mettre est une valeur des
     * listes blanches de l'index, sous la 2FA et au seul `super_admin`.
     *
     * @var list<string>
     */
    protected array $queryKeysAcceptedOnWrite = ['filter'];

    public function authorize(): bool
    {
        return $this->user()?->agitEnConsole() === true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return IndexAlertTriggerRequest::filterRules();
    }

    /** @return array{family?: string|null, state?: string|null, event?: string|null, since?: string|null} */
    public function filters(): array
    {
        return (array) ($this->validated()['filter'] ?? []);
    }
}
