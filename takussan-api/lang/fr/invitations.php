<?php

return [
    'roles' => [
        'owner' => 'propriétaire',
        'agent' => 'agent',
        'agency_admin' => 'administrateur d\'agence',
        'service_provider' => 'prestataire de services',
        'super_admin' => 'super administrateur',
        // TCK-3081 — les niveaux d'opérateur, rendus par `PARAM_ROLE` (changement de niveau).
        'support' => 'opérateur de support',
        'viewer' => 'opérateur en lecture seule',
        // P155.01 (TCK-1437) — rôles d'`AgentInvitationService::ALLOWED_ROLES`.
        'agent_senior' => 'agent senior',
        'agent_manager' => 'agent manager',
        // P15.01 (TCK-2351) — inviter le locataire à créer son compte.
        'tenant' => 'locataire',
    ],
    'errors' => [
        // TCK-455 — une invitation qui ne sait pas à quoi elle rattache le
        // compte crée un compte accepté membre de rien. Refus à l'émission.
        'invitable_required' => 'Cette invitation doit préciser le profil auquel elle rattache le compte.',
        'invitable_unknown' => "Ce type de profil ne peut pas recevoir d'invitation.",
        'invitable_mismatch' => 'Le profil visé ne correspond pas au rôle :role (attendu : :expected).',
        'role_has_no_invitable' => 'Le rôle :role ne peut pas être invité par ce chemin : aucun profil ne lui serait rattaché.',
        'duplicate_pending' => 'Une invitation est déjà en attente pour cet email (#:id).',
        'requires_login' => 'Cet email correspond à un compte existant. Veuillez vous connecter pour accepter l\'invitation.',
        'email_mismatch' => 'L\'email du compte connecté ne correspond pas à celui de l\'invitation.',
        'phone_mismatch' => 'Le numéro du compte connecté ne correspond pas à celui de l\'invitation.',
        'token_not_found' => 'Cette invitation est introuvable.',
        'token_expired' => 'Cette invitation a expiré.',
        'token_accepted' => 'Cette invitation a déjà été acceptée.',
        'token_revoked' => 'Cette invitation a été révoquée.',
        'token_sent' => 'Cette invitation est encore en attente d\'acceptation.',
        'cannot_create' => 'Vous n\'avez pas la permission d\'envoyer une invitation.',
        'cannot_view' => 'Vous n\'avez pas la permission de consulter cette invitation.',
        'cannot_revoke' => 'Vous n\'avez pas la permission de révoquer cette invitation.',
        // TCK-2927 (ADR-0123 § 2)
        'cannot_share' => 'Seule une invitation d\'équipe adressée à un numéro, sans e-mail, peut se partager par lien.',
        'cannot_resend' => 'Cette invitation ne peut plus être renvoyée.',
        'already_accepted' => 'Cette invitation a déjà été acceptée et ne peut être révoquée.',
        'invalid_role' => 'Le rôle demandé n\'est pas autorisé pour les invitations.',
        'cross_agency' => 'Vous ne pouvez pas inviter une personne dans une autre agence.',
    ],
];
