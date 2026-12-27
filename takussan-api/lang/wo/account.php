<?php

/**
 * TCK-080 — RGPD account deletion strings (WO).
 */
return [

    'deletion' => [
        'errors' => [
            'invalid_request' => 'Ñakk-na nu defar ndogalu suufeel bi.',
            'password_invalid' => 'Baatu jubaale baaxul.',
            'two_factor_required' => 'Code 2FA bi laaj na walla baaxul.',
            'has_obligations' => 'Am nga warug bën yu ñu suufeelul ba pare.',
            'no_pending_request' => 'Amul ndogalu suufeel bi gën a yàgg.',
            'already_executed' => 'Suufeel bi ëpp na, jaarewul.',
            'grace_expired' => 'Waxtu wu nga manon a baña la, jeexna.',

            // TCK-272 — voie de step-up alternative (code e-mail).
            'password_not_applicable' => 'Kont bii amul baatu jubaale : jëfandikool kod bi ñu la yónnee ci e-mail.',
            'step_up_not_applicable' => 'Kont bii am na baatu jubaale : jëfandikool sa baatu jubaale.',
            'step_up_code_required' => 'Kod bu dëggal bi laaj na.',
            'step_up_code_invalid' => 'Kod bu dëggal bi baaxul walla jeex na.',
        ],
        // TCK-272 — le message est volontairement invariant : il ne dit
        // jamais si un code a effectivement été émis.
        'step_up' => [
            'code_sent' => 'Su kont bii mënee jot kod, yónnee nañu ko léegi ci sa adrees e-mail.',
            'code_sent_sms' => "Si ce compte peut recevoir un code, il vient d'être envoyé par SMS au :destination.",
        ],

        'obligations' => [
            'lease_active' => 'Bail bi cay jaay :reference dafa war a paree.',
            'payment_pending' => 'Paye :reference duggul ba pare.',
            'invoice_pending' => 'Facture :reference dem ba pare.',
            'booking_open' => 'Réservation :reference daanu na.',
            // TCK-2015 (P175.03)
            'payout_upcoming' => 'Reversement en cours :reference.',
            'payout_due' => 'Reversement dû par :agency.',
            // TCK-3728 (P318.02)
            'third_party_payout_due' => 'Reversement dû par :agency à :name.',
            'third_party_payout' => 'Reversement :reference à verser à :name.',
            'duplicate_refund_due' => 'Trop-payé de :amount à rembourser à :name (:agency).',
            'agency_admin_succession' => 'Seul administrateur de :agency : nommez un autre administrateur.',
        ],
    ],

    // TCK-575 — benn ñaanu génne ci 24 waxtu (xoolal fichier fr bi).
    'data_export' => [
        'errors' => [
            'throttled' => 'Ñaan nañu ab génne ci 24 waxtu yii weesu. Mën nga ñaan beneen bu jóge :date (UTC).',
        ],
    ],
];
