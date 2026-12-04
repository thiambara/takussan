<?php

namespace App\Http\Requests\Api\Admin;

use App\Http\Requests\BaseFormRequest;

/** TCK-3064 — la synthèse de la collecte : `days`, la période, de 1 à 30 jours (7 par défaut). */
class RadarCrawlSummaryRequest extends BaseFormRequest
{
    public const DEFAULT_DAYS = 7;

    /** Gardée par `super-admin` + `platform-can:platform.radar.operate` sur la route. */
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return ['days' => ['nullable', 'integer', 'between:1,30']];
    }

    public function days(): int
    {
        return (int) ($this->validated('days') ?? self::DEFAULT_DAYS);
    }
}
