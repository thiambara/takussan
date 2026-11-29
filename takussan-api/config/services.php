<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Mailgun, Postmark, AWS and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

    'google' => [
        'client_id' => env('GOOGLE_CLIENT_ID'),
        'client_secret' => env('GOOGLE_CLIENT_SECRET'),
        'redirect' => env('GOOGLE_REDIRECT_URI'),
    ],

    'facebook' => [
        'client_id' => env('FACEBOOK_CLIENT_ID'),
        'client_secret' => env('FACEBOOK_CLIENT_SECRET'),
        'redirect' => env('FACEBOOK_REDIRECT_URI'),
    ],

    /*
    | TCK-598 (ADR-0052 §2) — l'invalidation du cache de données de la fiche publique, côté front.
    | Les deux vides : `RevalidatePublicPropertyPage` ne fait rien, et seule la revalidation
    | temporelle du front (300 s) s'applique. Le secret est le MÊME que la clé homonyme du front.
    */
    'public_cache' => [
        'revalidate_url' => env('PUBLIC_CACHE_REVALIDATE_URL', ''),
        'revalidate_secret' => env('PUBLIC_CACHE_REVALIDATE_SECRET', ''),
    ],

    /*
    | TCK-3021 (ADR-0141 § 4) — IndexNow, notifié par le job de revalidation (`App\Services\Seo\IndexNow`).
    | Éteint par défaut ; même allumé, rien ne part si `app.frontend_url` n'est pas exactement
    | https://www.takussan.com. La clé est la MÊME que `INDEXNOW_KEY` du front, qui la sert à
    | `/indexnow-key.txt`.
    */
    'indexnow' => [
        'enabled' => (bool) env('INDEXNOW_ENABLED', false),
        'key' => env('INDEXNOW_KEY', ''),
    ],

    // TCK-2940 (ADR-0126 § 1) — l'appel qui dicte un code (LAfricaMobile, API TTS « Push A TTS Call »). L'URL de base
    // n'est pas publiée : LAM la donne à l'ouverture du compte voix. Une des trois premières clés vide : voie éteinte.
    'lafricamobile_voice' => [
        'base_url' => env('VOICE_LAM_BASE_URL'),
        'login' => env('VOICE_LAM_LOGIN'),
        'password' => env('VOICE_LAM_PASSWORD'),
        'lang' => env('VOICE_LAM_LANG', 'fr'),
    ],

    /*
    | TCK-2844 (ADR-0109 §2) — l'API publique de Wikimedia Commons, qui propose au super-admin des
    | photos de quartier libres de toute attribution. Sans clé ; Commons demande un User-Agent qui
    | identifie l'appelant, et il ne porte AUCUNE donnée d'utilisateur. Aucune clé d'environnement :
    | une clé vide de `.env.example` (l'environnement de test de la CI) écraserait ces défauts.
    | `timeout` borne une lecture de l'API (5 s, puis la console dit « indisponible ») ;
    | `download_timeout` le téléchargement d'une image de 10 Mo au plus.
    */
    'wikimedia' => [
        'endpoint' => 'https://commons.wikimedia.org/w/api.php',
        'user_agent' => 'TakussanGeoCovers/1.0 (+https://www.takussan.com)',
        'timeout' => 5,
        'download_timeout' => 20,
    ],

    'apple' => [
        'client_id' => env('APPLE_CLIENT_ID'),
        // Generated dynamically at runtime by AppleClientSecretGenerator from
        // the .p8 private key. Left null so that the service never reads a
        // stale value from env.
        'client_secret' => null,
        'team_id' => env('APPLE_TEAM_ID'),
        'key_id' => env('APPLE_KEY_ID'),
        'private_key_path' => env('APPLE_PRIVATE_KEY_PATH'),
        'redirect' => env('APPLE_REDIRECT_URI'),
    ],

];
