<?php

namespace App\Http\Requests\Api;

use App\Http\Requests\BaseFormRequest;
use App\Http\Requests\Concerns\CiteUnObjet;
use App\Http\Requests\Concerns\ConvertitLesInstantsRecus;
use App\Models\Customer;
use App\Models\Enums\TaskPriority;
use App\Models\Enums\TaskStatus;
use App\Models\Property;
use App\Rules\InstantIso;
use Illuminate\Validation\Rule;

/**
 * TCK-305 — extrait de TaskController::store(), où les règles étaient écrites en ligne.
 *
 * Deux conventions coexistaient pour le même geste : 120 `$request->validate()` inline contre
 * 65 FormRequest. Une contrainte métier ne pouvait pas être revue sans d'abord chercher laquelle
 * des deux l'endpoint avait retenue. `scripts/check-inline-validation.mjs` (Repo CI) casse
 * désormais sur tout `validate()` rouvert dans un contrôleur.
 */
class StoreTaskRequest extends BaseFormRequest
{
    use CiteUnObjet;
    use ConvertitLesInstantsRecus;

    /**
     * L'autorisation NE migre PAS ici : elle appartient au contrôleur puis aux policies
     * (principes non négociables 1 et 2, et TCK-306). `BaseFormRequest` refuse par défaut —
     * *fail-closed* — donc sans cette surcharge l'endpoint rendrait 403 pour tout le monde.
     */
    public function authorize(): bool
    {
        return true;
    }

    /**
     * TCK-305 — les deux modèles auxquels une tâche peut se rattacher ; ils vivaient en
     * `private const` sur le contrôleur, donc hors de portée des règles une fois déplacées.
     *
     * @var list<class-string>
     */
    public const TASKABLE_TYPES = [
        Property::class,
        Customer::class,
    ];

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'title' => ['required', 'string', 'max:255'],
            'description' => ['nullable', 'string'],
            'taskable_id' => ['required', 'integer'],
            'taskable_type' => ['required', 'string', Rule::in(self::TASKABLE_TYPES)],
            ...self::reglesDeLObjetCite(),
            // TCK-1069 (P62.03) — plus de `exists:users,id` : jugé avant la résolution du parent, il
            // rendait 422 pour un compte absent et laissait tout compte connecté énumérer `users`.
            // `TaskController::authorizeAssignee()` rend déjà `task.assignee_not_staff` à un absent.
            'assigned_to_id' => ['nullable', 'integer'],
            'due_at' => ['nullable', 'date', new InstantIso],
            'status' => ['nullable', Rule::enum(TaskStatus::class)],
            'priority' => ['nullable', Rule::enum(TaskPriority::class)],
        ];
    }

    /** TCK-2743 — {@see ConvertitLesInstantsRecus}. */
    protected function instantsRecus(): array
    {
        return ['due_at'];
    }
}
