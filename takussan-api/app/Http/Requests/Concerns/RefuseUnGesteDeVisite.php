<?php

namespace App\Http\Requests\Concerns;

use App\Policies\PropertyVisitPolicy;

/** TCK-3325 — un geste de visite refusé avant la validation rend le même code que le module des gestes. */
trait RefuseUnGesteDeVisite
{
    protected function failedAuthorization(): void
    {
        if ($this->user() !== null) {
            abort_code(403, PropertyVisitPolicy::codeDuRefus($this->user(), $this->route('visit')));
        }

        parent::failedAuthorization();
    }
}
