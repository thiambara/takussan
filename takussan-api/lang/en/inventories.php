<?php

// TCK-596 — textes du PDF d'état des lieux portés par une clé.
return [
    'pdf' => [
        'signed_on_behalf_of' => 'Signed by :signer on behalf of :landlord',
        // TCK-2646 (ADR-0098 §5) — le locataire a signé sur l'appareil du personnel, avec le code reçu.
        'signed_onsite' => 'Signed on site, code sent to :destination',
        // TCK-3423 (P289.01) — intervalles explicites : Laravel n'a pas de règle de pluriel pour `wo`.
        'photos_missing' => '{1} One photo of this room could not be included in this document.|[2,*] :count photos of this room could not be included in this document.',
        // TCK-3812 — les photos d'une pièce retirée de l'état des lieux.
        'other_photos' => 'Other photos',
        'other_photos_missing' => '{1} One of these photos could not be included in this document.|[2,*] :count of these photos could not be included in this document.',
        // P192.04 — libellés des enums imprimés par l'acte, repris mot pour mot du front
        // (`inventory.conditions.*`, `inventory.status.*`).
        'conditions' => [
            'excellent' => 'Excellent',
            'good' => 'Good',
            'fair' => 'Fair',
            'poor' => 'Poor',
        ],
        'statuses' => [
            'draft' => 'Draft',
            'pending_signature' => 'Awaiting signature',
            'signed' => 'Signed',
            'disputed' => 'Disputed',
        ],
    ],
    // TCK-656 — messages de validation, rendus dans la langue de la requête.
    'signature' => [
        'invalid' => 'The signature is invalid.',
        'prefix' => 'The signature must be a base64 PNG (data:image/png;base64,...).',
        'base64' => 'The signature contains invalid base64 characters.',
        'too_small' => 'The signature is empty or too small.',
        'not_png' => 'The signature is not a valid PNG.',
    ],
];
