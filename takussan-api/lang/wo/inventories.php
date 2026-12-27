<?php

// TCK-596 — textes du PDF d'état des lieux portés par une clé.
return [
    'pdf' => [
        'signed_on_behalf_of' => 'Xaatim na ko :signer ci turu :landlord',
        // TCK-2646 (ADR-0098 §5) — le locataire a signé sur l'appareil du personnel, avec le code reçu.
        'signed_onsite' => 'Signé sur place, code envoyé au :destination',
        // TCK-3423 (P289.01) — intervalles explicites : Laravel n'a pas de règle de pluriel pour `wo`.
        'photos_missing' => '{1} Une photo de cette pièce n\'a pas pu être jointe à ce document.|[2,*] :count photos de cette pièce n\'ont pas pu être jointes à ce document.',
        // TCK-3812 — les photos d'une pièce retirée de l'état des lieux. Texte français tel quel.
        'other_photos' => 'Autres photos',
        'other_photos_missing' => '{1} Une de ces photos n\'a pas pu être jointe à ce document.|[2,*] :count de ces photos n\'ont pas pu être jointes à ce document.',
        // P192.04 — libellés des enums imprimés par l'acte, repris mot pour mot du front
        // (`inventory.conditions.*`, `inventory.status.*`). Texte français tel quel :
        // le wolof est en pause depuis le 2026-10-16.
        'conditions' => [
            'excellent' => 'Excellent',
            'good' => 'Bon',
            'fair' => 'Correct',
            'poor' => 'Mauvais',
        ],
        'statuses' => [
            'draft' => 'Brouillon',
            'pending_signature' => 'En attente de signature',
            'signed' => 'Signé',
            'disputed' => 'En litige',
        ],
    ],
    // TCK-656 — messages de validation, rendus dans la langue de la requête.
    'signature' => [
        'invalid' => 'Xaatim bi baaxul.',
        'prefix' => 'Xaatim bi war na doon PNG base64 (data:image/png;base64,...).',
        'base64' => 'Xaatim bi am na araf base64 yu baaxul.',
        'too_small' => 'Xaatim bi amul dara walla dafa tuuti lool.',
        'not_png' => 'Xaatim bi du PNG bu baax.',
    ],
];
