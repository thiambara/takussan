<?php

/*
 * TCK-592 — mbind yu domaine maintenance. Ci TCK-588 ci kanam, yégle code la
 * (`notifications.php` → `codes.maintenance*`) te tegglu code njuumte la (`errors.php` →
 * `maintenance.*`) ; li des fii : turu statut yi, tegglu validation yi, bataaxali sistem yu
 * waxtaan wi ak devis PDF bi.
 */
return [

    'errors' => [
        'not_assignable' => 'Compte bii mënul jot liggéey bii : war na doon prestataire bu dox te am collaboration bu dox ak agence bi moom kër gi, walla ku bokk ci équipe bi.',
        // TCK-2715 — la borne haute du passage (`MaintenanceRequest::SCHEDULING_HORIZON_MONTHS`).
        'beyond_scheduling_horizon' => 'Le passage ne peut pas être fixé à plus d\'un an d\'ici.',
        'invitation_request_invalid' => 'Laaj liggéey bi ñu boole ci war na bokk ci agence bii te bañ a doon lu ñu tëj walla neenal.',
    ],

    'quote_pdf' => [
        'title' => 'Devis liggéey',
        'request' => 'Liggéey',
        'property' => 'Kër',
        'provider' => 'Prestataire',
        'submitted_at' => 'Yónnee nañu ko ci',
        'valid_until' => 'Am na solo ba',
        'duration' => 'Diir bu ñu xaar',
        'duration_days' => ':days fan',
        'label' => 'Lu ñu def',
        'kind' => 'Xeet',
        'quantity' => 'Limu',
        'unit_price' => 'Njëg benn',
        'line_total' => 'Mboole',
        'total' => 'Mbooleem devis bi',
        'kinds' => [
            'labour' => 'Liggéey loxo',
            'supply' => 'Jumtukaay',
        ],
    ],

    // TCK-2911 (ADR-0120 § 2) — wolof en pause : texte français.
    'bill_statement_pdf' => [
        'title' => 'Relevé de mes factures',
        'provider' => 'Prestataire',
        'period' => 'Période',
        'reference' => 'Référence',
        'date' => 'Date',
        'request' => 'Intervention',
        'property' => 'Bien',
        'status' => 'Statut',
        'amount' => 'Montant',
        'empty' => 'Aucune facture sur cette période.',
        'billed_total' => 'Total facturé (hors rejetées et annulées)',
        'paid_total' => 'Dont payé',
        'statuses' => [
            'draft' => 'À facturer',
            'pending_validation' => 'En attente de validation',
            'validated' => 'Validée',
            'rejected' => 'Rejetée',
            'paid' => 'Payée',
            'cancelled' => 'Annulée',
        ],
    ],

    // TCK-2897 (ADR-0099, amendement du 2026-11-15) — le PDF d'une facture d'intervention.
    'bill_pdf' => [
        'title' => 'Facture d\'intervention',
        'reference' => 'Référence',
        'provider_reference' => 'Référence du prestataire',
        'date' => 'Date',
        'request' => 'Intervention',
        'property' => 'Bien',
        'provider' => 'Prestataire',
        'status' => 'Statut',
        'amount' => 'Montant',
    ],

    // TCK-2897 (ADR-0099, amendement du 2026-11-15) — le rapport de fin d'intervention.
    'completion_report_pdf' => [
        'title' => 'Rapport de fin d\'intervention',
        'request' => 'Intervention',
        'property' => 'Bien',
        'provider' => 'Prestataire',
        'reported_at' => 'Signalée le',
        'started_at' => 'Commencée le',
        'completed_at' => 'Terminée le',
        'cost' => 'Coût réel',
        'description' => 'Travaux demandés',
        'resolution' => 'Travaux réalisés',
        'no_notes' => 'Aucune note.',
        'photos_before' => 'Photos avant',
        'photos_after' => 'Photos après',
        'no_photos' => 'Aucune photo.',
        // TCK-3435 (P289.08) — intervalles explicites : Laravel n'a pas de règle de pluriel pour `wo`.
        'photos_missing' => '{1} Une photo n\'a pas pu être jointe à ce document.|[2,*] :count photos n\'ont pas pu être jointes à ce document.',
    ],
];
