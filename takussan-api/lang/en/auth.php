<?php

declare(strict_types=1);

/*
|--------------------------------------------------------------------------
| Authentication Language Lines (EN)
|--------------------------------------------------------------------------
*/

return [
    'failed' => 'These credentials do not match our records.',
    'password' => 'The provided password is incorrect.',
    'throttle' => 'Too many attempts. Please try again in :seconds seconds.',
    'registration_successful' => 'Registration successful. Please verify your email.',
    'logout_successful' => 'Logged out successfully.',
    'two_factor_required' => 'Two-factor authentication required.',
    'two_factor_invalid' => 'Invalid two-factor or recovery code.',
    'terms_required' => 'Accept the terms of use to activate your account.',
    // TCK-589 — phone sign-in, lockout, sessions, required 2FA (additions only).
    'phone' => [
        'sms_code' => 'Takussan: your code is :code. It expires in :minutes min. Do not share it.',
        // TCK-2940 (ADR-0126) — le texte que l'appel dicte.
        'voice_code' => 'Hello. Your Takussan code is: :digits. I repeat: :digits. It expires in :minutes minutes. Do not share it.',
        'taken' => 'This number is already verified on another account.',
        'code_invalid' => 'Invalid or expired code.',
        'already_verified' => 'This number is already verified.',
        'missing' => 'No phone number on file.',
        'resend_wait' => 'Please wait before requesting another code.',
        'code_sent' => 'If this number can receive a text message, a code has just been sent to it.',
        'deletion_code' => 'Takussan: your account deletion confirmation code is :code. It expires in :minutes min.',
        // TCK-3602 — lier ou détacher Google ou Facebook.
        'linked_account_code' => 'Takussan: code :code to change your connected accounts. It expires in :minutes min.',
        'country_not_allowed' => 'Codes are not sent by SMS to this country code.',
        // P366.02 — le compte connecté : la sortie est un autre numéro.
        'country_not_allowed_account' => 'Codes are not sent by SMS to this country code. Enter a number starting with :indicatifs where you can be reached.',
        'capacity_reached' => 'The code delivery service is temporarily saturated. Please try again later.',
    ],
    'oauth' => [
        'challenge_invalid' => 'This sign-in challenge has expired or was already used. Please sign in again.',
    ],
    'account' => [
        'blocked' => 'This account is blocked.',
        'locked' => 'Too many failed attempts. The account is locked for a few minutes.',
    ],
    'two_factor' => [
        'required' => 'Turn on two-factor authentication to continue: this is a sensitive operation.',
        'step_up_required' => 'Confirm with your two-factor code to continue.',
        'step_up_invalid' => 'Invalid two-factor code.',
        'step_up_revoked' => 'Too many invalid codes: this session has been closed. Please sign in again.',
        'mandatory' => 'Two-factor authentication is mandatory for your account: it can be renewed, not turned off.',
        'not_enabled' => 'Two-factor authentication is not enabled.',
        'renewal_missing' => 'Start by generating a new secret (device renewal).',
    ],
];
