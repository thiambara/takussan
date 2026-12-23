<?php

namespace App\Services\Audit;

use App\Models\PrivacyRequest;

/**
 * TCK-3081 — le libellé d'une demande de droits là où le journal se lit plus largement que le registre (alertes,
 * journal d'une demande) : « Demande d'accès reçue le 2 nov. ». JAMAIS le nom ni le contact du demandeur.
 */
final class PrivacyRequestLabel
{
    public static function of(PrivacyRequest $request): string
    {
        $type = $request->type?->value ?? '';
        $date = $request->received_at?->copy()->timezone(PrivacyRequest::DEADLINE_TIMEZONE)->locale(app()->getLocale())->isoFormat('D MMM YYYY') ?? '';

        return __('super_admins.privacy_request_label.label', [
            'type' => __('super_admins.privacy_request_label.types.'.$type),
            'date' => $date,
        ]);
    }
}
