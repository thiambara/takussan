<?php

namespace App\Services\Webhooks;

use App\Exceptions\ApiError;

/** TCK-3649 — {@see CorpsDeWebhook::exigerLisible()} : signé, annoncé en JSON, et indéchiffrable. */
final class CorpsDeWebhookIllisible extends ApiError
{
    public function __construct()
    {
        parent::__construct(500, 'webhook.body_unreadable');
    }
}
