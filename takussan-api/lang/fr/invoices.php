<?php

return [
    // TCK-3742 (P320.02) — titre de la tâche ouverte par InvoiceRefundTaskService.
    'refund_task' => [
        'title' => 'Remboursement à traiter — facture :reference',
    ],
    // TCK-3750 (P320.05) — ce que le PDF d'une facture dit de son statut et de son règlement.
    'pdf' => [
        'status' => [
            'draft' => 'Brouillon',
            'sent' => 'Envoyée',
            'paid' => 'Payée',
            'overdue' => 'En retard',
            'cancelled' => 'Annulée',
            'void' => 'Annulée',
        ],
        'credit_note_issued' => 'Émis',
        'no_due_date' => 'Sans échéance',
        'paid_on' => 'Payée le :date',
        'paid_on_by' => 'Payée le :date par :method',
        'online_methods' => [
            'wave' => 'Wave',
            'orange_money' => 'Orange Money',
            'card' => 'carte bancaire',
        ],
    ],
];
