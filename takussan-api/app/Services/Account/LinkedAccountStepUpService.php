<?php

namespace App\Services\Account;

use App\Notifications\LinkedAccountCodeNotification;
use Illuminate\Notifications\Notification;

/** P296.06 (TCK-3602) — le code qui confirme qu'on lie ou détache un compte Google ou Facebook. */
class LinkedAccountStepUpService extends CodeDeConfirmation
{
    protected function geste(): string
    {
        return 'linked-account-step-up';
    }

    protected function texteSms(): string
    {
        return 'auth.phone.linked_account_code';
    }

    protected function evenementSms(): string
    {
        return 'linked_account_step_up';
    }

    protected function courriel(string $code, int $minutes): Notification
    {
        return new LinkedAccountCodeNotification($code, $minutes);
    }
}
