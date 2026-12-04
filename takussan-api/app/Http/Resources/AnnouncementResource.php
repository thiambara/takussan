<?php

namespace App\Http\Resources;

use App\Http\Resources\Bases\BaseResource;
use Illuminate\Http\Request;

class AnnouncementResource extends BaseResource
{
    /** TCK-3054 — les langues tenues par un texte d'annonce ; le français est la langue de repli. */
    public const LOCALES = ['fr', 'en', 'wo'];

    private bool $repliFrancais = false;

    /**
     * TCK-3054 (décision 7a, wolof en pause) — pour le BANDEAU (`GET /api/announcements/active`) :
     * une langue absente, nulle ou vide reprend le français, la règle du dictionnaire du front.
     * Jamais dans la console : le formulaire réenregistrerait le français comme du wolof.
     */
    public function avecRepliFrancais(): static
    {
        $this->repliFrancais = true;

        return $this;
    }

    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'title' => $this->textes($this->title),
            'body' => $this->textes($this->body),
            'severity' => $this->enumValue($this->severity),
            'segment' => $this->segment ?? [],
            'starts_at' => $this->iso($this->starts_at),
            'ends_at' => $this->iso($this->ends_at),
            'is_active' => $this->is_active,
            // TCK-3054 — l'état dérivé (`Announcement::state()`), l'arrêt, et « fermée par N ».
            'state' => $this->enumValue($this->resource->state()),
            'stopped_at' => $this->iso($this->stopped_at),
            'stopped_by_id' => $this->stopped_by_id,
            'dismissals_count' => $this->whenCounted('dismissals'),
            'created_by' => $this->created_by,
            'creator' => $this->whenLoaded('creator', fn () => [
                'id' => $this->creator?->id,
                'full_name' => $this->creator?->full_name,
                'email' => $this->creator?->email,
            ]),
            'created_at' => $this->iso($this->created_at),
            'updated_at' => $this->iso($this->updated_at),
        ];
    }

    /**
     * @param  array<string,?string>|null  $textes
     * @return array<string,?string>|null
     */
    private function textes(?array $textes): ?array
    {
        if (! $this->repliFrancais || $textes === null) {
            return $textes;
        }
        $francais = $textes['fr'] ?? null;
        foreach (self::LOCALES as $langue) {
            if (($textes[$langue] ?? '') === '') {
                $textes[$langue] = $francais;
            }
        }

        return $textes;
    }
}
