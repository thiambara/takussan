<?php

return [
    // TCK-3742 (P320.02) — titre de la tâche ouverte par InvoiceRefundTaskService.
    'refund_task' => [
        'title' => 'Refund to process — invoice :reference',
    ],
    // TCK-3750 (P320.05) — ce que le PDF d'une facture dit de son statut et de son règlement.
    'pdf' => [
        'status' => [
            'draft' => 'Draft',
            'sent' => 'Sent',
            'paid' => 'Paid',
            'overdue' => 'Overdue',
            'cancelled' => 'Cancelled',
            'void' => 'Cancelled',
        ],
        'credit_note_issued' => 'Issued',
        'no_due_date' => 'No due date',
        'paid_on' => 'Paid on :date',
        'paid_on_by' => 'Paid on :date by :method',
        'online_methods' => [
            'wave' => 'Wave',
            'orange_money' => 'Orange Money',
            'card' => 'card',
        ],
    ],
];
