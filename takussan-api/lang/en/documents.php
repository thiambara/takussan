<?php

return [
    // TCK-3270 (P272.04, ADR-0099) — le fichier texte joint à l'archive d'un dossier du coffre dont une pièce a perdu son fichier.
    'archive_missing' => [
        'file_name' => 'Missing documents.txt',
        'intro' => 'These documents could not be included. Please upload them again:',
    ],
];
