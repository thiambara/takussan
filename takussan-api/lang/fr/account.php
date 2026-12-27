<?php

/**
 * TCK-080 — RGPD account deletion strings (FR).
 */
return [

    'deletion' => [
        'errors' => [
            'invalid_request' => 'Demande de suppression invalide.',
            'password_invalid' => 'Mot de passe incorrect.',
            'two_factor_required' => 'Code à deux facteurs requis ou invalide.',
            'has_obligations' => 'Vous avez des obligations en cours qui empêchent la suppression.',
            'no_pending_request' => 'Aucune demande de suppression en cours.',
            'already_executed' => 'La suppression a déjà été exécutée.',
            'grace_expired' => "Le délai d'annulation a expiré.",

            // TCK-272 — voie de step-up alternative (code e-mail).
            'password_not_applicable' => "Ce compte n'a pas de mot de passe : confirmez avec le code reçu.",
            'step_up_not_applicable' => 'Ce compte a un mot de passe : confirmez avec votre mot de passe.',
            'step_up_code_required' => 'Code de confirmation requis.',
            'step_up_code_invalid' => 'Code de confirmation invalide ou expiré.',
        ],
        // TCK-272 — le message est volontairement invariant : il ne dit
        // jamais si un code a effectivement été émis.
        'step_up' => [
            'code_sent' => "Si ce compte peut recevoir un code, il vient d'être envoyé à votre adresse e-mail.",
            'code_sent_sms' => "Si ce compte peut recevoir un code, il vient d'être envoyé par SMS au :destination.",
        ],

        'obligations' => [
            'lease_active' => 'Bail actif :reference à terminer.',
            'payment_pending' => 'Paiement en attente :reference.',
            'invoice_pending' => 'Facture en attente :reference.',
            'booking_open' => 'Réservation en cours :reference.',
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

    // TCK-575 — une demande d'export par 24 h (`Me\DataExportController::store`). Le front
    // affiche SON libellé à partir du code et de `available_at` ; cette prose sert les autres
    // clients de l'API, dans la langue négociée.
    'data_export' => [
        'errors' => [
            'throttled' => 'Un export a déjà été demandé ces dernières 24 heures. Vous pourrez en demander un nouveau à partir du :date (UTC).',
        ],
    ],
];
