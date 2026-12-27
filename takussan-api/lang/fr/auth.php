<?php

declare(strict_types=1);

/*
|--------------------------------------------------------------------------
| Authentication Language Lines (FR)
|--------------------------------------------------------------------------
|
| TCK-175 — l'app doit rester en français pour l'utilisateur connecté.
| Sans ce fichier, Laravel servait la version EN par défaut (notamment
| la clé `throttle` ressortait sous `Too Many Attempts.` côté toast UI).
|
*/

return [
    'failed' => 'Ces identifiants ne correspondent pas.',
    'password' => 'Le mot de passe fourni est incorrect.',
    'throttle' => 'Trop de tentatives. Réessayez dans :seconds secondes.',
    'registration_successful' => 'Inscription réussie. Veuillez vérifier votre adresse e-mail.',
    'logout_successful' => 'Déconnexion réussie.',
    'two_factor_required' => 'Authentification à deux facteurs requise.',
    'two_factor_invalid' => 'Code à deux facteurs ou code de récupération invalide.',
    'terms_required' => 'Acceptez les conditions d\'utilisation pour activer votre compte.',
    // TCK-589 — entrée par téléphone, verrou, sessions, 2FA exigée (ajouts seulement).
    'phone' => [
        'sms_code' => 'Takussan : votre code est :code. Il expire dans :minutes min. Ne le communiquez à personne.',
        // TCK-2940 (ADR-0126) — le texte que l'appel dicte.
        'voice_code' => 'Bonjour. Votre code Takussan est : :digits. Je répète : :digits. Il expire dans :minutes minutes. Ne le communiquez à personne.',
        'taken' => 'Ce numéro est déjà vérifié sur un autre compte.',
        'code_invalid' => 'Code invalide ou expiré.',
        'already_verified' => 'Ce numéro est déjà vérifié.',
        'missing' => 'Aucun numéro de téléphone enregistré.',
        'resend_wait' => 'Patientez avant de demander un nouveau code.',
        'code_sent' => 'Si ce numéro peut recevoir un SMS, un code vient d\'y être envoyé.',
        'deletion_code' => 'Takussan : code de confirmation de suppression de compte :code. Il expire dans :minutes min.',
        // TCK-3602 — lier ou détacher Google ou Facebook.
        'linked_account_code' => 'Takussan : code :code pour modifier vos comptes connectés. Il expire dans :minutes min.',
        'country_not_allowed' => 'Les codes par SMS ne sont pas envoyés vers cet indicatif.',
        // P366.02 — le compte connecté : la sortie est un autre numéro.
        'country_not_allowed_account' => 'Les codes par SMS ne partent pas vers cet indicatif. Mettez un numéro en :indicatifs où vous êtes joignable.',
        'capacity_reached' => 'Le service d\'envoi de codes est momentanément saturé. Réessayez plus tard.',
    ],
    'oauth' => [
        'challenge_invalid' => 'Ce défi de connexion a expiré ou a déjà servi. Reconnectez-vous.',
    ],
    'account' => [
        'blocked' => 'Ce compte est bloqué.',
        'locked' => 'Trop de tentatives échouées. Le compte est verrouillé pour quelques minutes.',
    ],
    'two_factor' => [
        'required' => 'Activez la double authentification pour continuer : vous touchez à une opération sensible.',
        'step_up_required' => 'Confirmez avec votre code de double authentification pour continuer.',
        'step_up_invalid' => 'Code de double authentification invalide.',
        'step_up_revoked' => 'Trop de codes invalides : cette session est fermée. Reconnectez-vous.',
        'mandatory' => 'La double authentification est obligatoire pour votre compte : elle se renouvelle, elle ne se désactive pas.',
        'not_enabled' => 'La double authentification n\'est pas activée.',
        'renewal_missing' => 'Commencez par générer un nouveau secret (renouvellement de l\'appareil).',
    ],
];
