<?php

namespace App\Http\Requests\Api\Admin;

use App\Http\Requests\BaseFormRequest;
use App\Models\Announcement;
use Illuminate\Validation\Rule;

/**
 * TCK-3054 — `POST /api/admin/announcements/audience` : combien de comptes un segment atteint.
 *
 * Le segment se juge par les règles de la création ({@see StoreAnnouncementRequest::reglesDuSegment()}).
 * `announcement_id` (facultatif) désigne l'annonce enregistrée : la part progressive se tire par
 * annonce et par compte, et sans elle le compte d'une part n'est qu'une estimation, DITE (`exact`).
 */
class AnnouncementAudienceRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->agitEnConsole() ?? false;
    }

    public function rules(): array
    {
        return [
            ...StoreAnnouncementRequest::reglesDuSegment(StoreAnnouncementRequest::agencesCiblees(
                is_numeric($this->input('announcement_id')) ? Announcement::query()->find((int) $this->input('announcement_id')) : null,
            )),
            'announcement_id' => ['nullable', 'integer', Rule::exists('announcements', 'id')],
        ];
    }
}
