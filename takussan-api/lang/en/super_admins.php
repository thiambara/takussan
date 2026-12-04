<?php

return [
    'cooptation' => [
        'errors' => [
            'not_super_admin' => 'Only a super-admin can coopt another super-admin.',
            'already_super_admin' => 'The user :email is already a super-admin.',
            'enroll_first' => 'You must call /super-admin/2fa/enroll before confirming a code.',
            'invalid_code' => 'Invalid TOTP code.',
            'not_pending' => 'No pending super-admin onboarding for this account.',
            'invitation_not_found' => 'This cooptation invitation could not be found.',
        ],
        'notifications' => [
            'invited' => [
                'subject' => 'A new super-admin has been invited (:email)',
                'body' => ':inviter just invited :email to become a super-admin.',
            ],
            'accepted' => [
                'subject' => ':name is now a super-admin',
                'body' => ':name (:email) has completed 2FA enrollment and is now a super-admin.',
            ],
        ],
    ],
    // TCK-3081 — le libellé d'une demande de droits dans le journal des alertes : jamais le nom ni le contact du
    // demandeur, son type et sa date de réception.
    'privacy_request_label' => [
        'label' => ':type request received on :date',
        'types' => [
            'access' => 'Access',
            'rectification' => 'Rectification',
            'opposition' => 'Objection',
            'erasure' => 'Erasure',
            'portability' => 'Portability',
        ],
    ],
];
