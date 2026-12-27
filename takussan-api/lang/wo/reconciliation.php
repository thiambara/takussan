<?php

return [
    'notifications' => [
        'imported' => [
            'title' => 'Relevé importé',
            'body' => 'Sa relevé :bank (:lines_count lignes) dafa jëm ci rapprochement.',
        ],
        'finalized' => [
            'title' => 'Relevé clôturé',
            'body' => 'Relevé :period dañu ko tëj (:confirmed/:total lignes rapprochées).',
        ],
    ],

    'validation' => [
        'duplicate_file' => 'Bii relevé dañu ko wone nanu bii agence.',
        'currency_mismatch' => 'Devise bi ci ligne (:line) du benn ak devise bi ci paiement (:payment).',
        'cross_agency' => 'Bii paiement du ci bii agence.',
        'already_reconciled' => 'Bii paiement dañu ko rapprocher ak yeneen ligne.',
        'statement_closed' => 'Bii relevé dañu ko tëj, doo men soppi.',
        'direction_mismatch' => 'Crédit dañu koy rapprocher ak encaissement, débit ak reversement.',
        'csv_column' => 'Colonne dañu koy wone ak turu en-tête bi walla ak bérébam.',
        'payout_not_completed' => 'Reversement bu ñu yónnee rekk lañu mën rapprocher ak débit.',
        'invoice_not_reconcilable' => 'Seule une facture envoyée, en retard ou payée peut être rapprochée d\'un crédit.',
        'received_by_landlord' => 'Le bailleur a reçu ce paiement lui-même : il n\'arrive pas sur votre compte.',
        'settled_by_platform' => 'Ce paiement a été encaissé par la plateforme : il arrive sur votre compte avec son reversement, pas seul.',
        // TCK-2793 — la pénalité payée seule d'une échéance, sa seconde part.
        'late_fee_not_reconcilable' => 'Cette échéance n\'a pas de pénalité payée seule en ligne, encaissée par votre agence, à rapprocher.',
        'payment_ignored' => 'Ce paiement est sorti du reste à rapprocher : remettez-le avant de le confirmer.',
        'payment_cancelled' => 'Ce paiement est annulé : il n\'attend aucun crédit. Cherchez plutôt la somme payée en trop.',
        'duplicate_not_reconcilable' => 'Cette somme est arrivée avec le paiement qu\'elle accompagne : elle n\'a pas de crédit à part.',
        'platform_payout_not_paid' => 'Seul un reversement de la plateforme payé peut être rapproché d\'un crédit.',
        'file_not_utf8' => 'Fichier bi du UTF-8 : génnéel ko ci UTF-8 ci sa banque walla sa tableur.',
        // TCK-3655
        'file_unreadable_characters' => 'Ce fichier contient des caractères illisibles. Réexportez-le en CSV.',
    ],

    'status' => [
        'processing' => 'Yee ngi ci jëfandikoo',
        'ready_for_review' => 'Da ngay xool',
        'partially_reconciled' => 'Yiite yu bari rapproché nañu',
        'reconciled' => 'Rapproché na',
        'archived' => 'Archivé',
        'failed' => 'Analyse bi antuwul',
    ],

    'line_status' => [
        'unmatched' => 'Matchée ul',
        'suggested' => 'Suggérée',
        'confirmed' => 'Rapprochée',
        'ignored' => 'Ignorée',
    ],
];
