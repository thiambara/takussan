<?php

namespace App\Http\Requests\Api\Admin;

use App\Http\Requests\BaseFormRequest;
use App\Http\Requests\Concerns\ConvertitLesInstantsRecus;
use App\Models\Announcement;
use App\Models\Enums\AnnouncementAudience;
use App\Rules\InstantIso;
use Illuminate\Database\Query\Builder;
use Illuminate\Validation\Rule;

class StoreAnnouncementRequest extends BaseFormRequest
{
    use ConvertitLesInstantsRecus;

    public function authorize(): bool
    {
        return $this->user()?->agitEnConsole() ?? false;
    }

    public function rules(): array
    {
        return [
            'title' => ['required', 'array'],
            'title.fr' => ['required', 'string', 'max:160'],
            'title.en' => ['required', 'string', 'max:160'],
            // TCK-3054 (décision 7a, wolof en pause) — le wolof est facultatif ; au rendu, le français le remplace.
            'title.wo' => ['nullable', 'string', 'max:160'],
            'body' => ['required', 'array'],
            'body.fr' => ['required', 'string', 'max:4000'],
            'body.en' => ['required', 'string', 'max:4000'],
            'body.wo' => ['nullable', 'string', 'max:4000'],
            'severity' => ['required', Rule::in(['info', 'success', 'warning', 'critical'])],
            // TCK-3054 — les règles du segment, partagées avec le compte d'audience.
            ...self::reglesDuSegment(),
            'starts_at' => ['required', 'date', new InstantIso],
            'ends_at' => ['nullable', 'date', new InstantIso, 'after:starts_at'],
            'is_active' => ['sometimes', 'boolean'],
        ];
    }

    /**
     * TCK-3054 — les règles du segment, une fois : la création, la modification et le compte
     * d'audience (`AnnouncementAudienceRequest`) jugent le même segment.
     *
     * P387.03 (TCK-4087) — `$dejaCiblees` : les agences que l'annonce enregistrée vise déjà. Supprimée depuis, l'une d'elles
     * n'empêche ni de corriger l'annonce ni d'en compter le public ; elle ne se choisit pas pour autant.
     *
     * @param  list<int>  $dejaCiblees
     * @return array<string,mixed>
     */
    public static function reglesDuSegment(array $dejaCiblees = []): array
    {
        return [
            'segment' => ['nullable', 'array'],
            // TCK-2488 — borne technique : 5 cases dans `announcements.tsx`, et `profileTypes()` rend au plus 7 slugs.
            'segment.roles' => ['nullable', 'array', 'max:100'],
            'segment.roles.*' => ['string', 'max:80'],
            // TCK-2488 — borne technique : sélection multiple sans limite dans `announcements.tsx` (une requête SQL par élément).
            'segment.agency_ids' => ['nullable', 'array', 'max:1000'],
            'segment.agency_ids.*' => ['integer', Rule::exists('agencies', 'id')->where(
                fn (Builder $q) => $q->whereNull('deleted_at')->orWhereIn('id', $dejaCiblees),
            )],
            // TCK-3054 (décision 8a) — les critères de public, liste fermée (`AnnouncementAudience`).
            'segment.audiences' => ['nullable', 'array', 'max:'.count(AnnouncementAudience::cases())],
            'segment.audiences.*' => ['string', 'distinct', Rule::enum(AnnouncementAudience::class)],
            'segment.rollout_percentage' => ['nullable', 'integer', 'min:0', 'max:100'],
        ];
    }

    /** @return list<int> */
    public static function agencesCiblees(mixed $annonce): array
    {
        return $annonce instanceof Announcement
            ? array_values(array_map('intval', (array) ($annonce->segment['agency_ids'] ?? [])))
            : [];
    }

    /** TCK-2743 — {@see ConvertitLesInstantsRecus}. */
    protected function instantsRecus(): array
    {
        return ['starts_at', 'ends_at'];
    }
}
