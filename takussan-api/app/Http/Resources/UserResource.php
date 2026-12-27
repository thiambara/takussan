<?php

namespace App\Http\Resources;

use App\Http\Resources\Bases\BaseResource;
use App\Models\User;
use App\Services\Auth\PhoneVerificationService;
use App\Services\Profiles\ActiveProfileResolver;
use App\Support\Security\TwoFactorRequirement;
use Illuminate\Http\Request;

class UserResource extends BaseResource
{
    /** Le compte servi est celui qui ouvre la session, même sans `$request->user()`. */
    private bool $pourSoi = false;

    /**
     * TCK-2004 (P176.04 ; ADR-0005, amendement du 2026-10-23, point 4) — l'agence de la route d'une
     * liste de membres : `roles` s'y rapporte, tous statuts, avec `role_statuses` à côté.
     */
    private ?int $agenceDeLaListe = null;

    /**
     * TCK-633 (lot C, tour 2) — pour un ouvreur de session (inscription, entrée par téléphone,
     * OAuth) : `$request->user()` y est nul, et les clés « pour soi » manquaient alors à la
     * réponse que le front pose telle quelle (`openSession`), contrairement à `/api/auth/me`.
     */
    public static function pourSoi(User $user): self
    {
        $resource = new self($user);
        $resource->pourSoi = true;

        return $resource;
    }

    /**
     * TCK-2004 — un membre lu dans la liste d'une agence (`GET|POST /api/agencies/{agency}/members`) :
     * `roles` ne dit que ce qu'il tient dans CETTE agence, et un admin n'y apprend rien d'une autre.
     */
    public static function dansLAgence(User $user, int $agencyId): self
    {
        $resource = new self($user);
        $resource->agenceDeLaListe = $agencyId;

        return $resource;
    }

    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'first_name' => $this->first_name,
            'last_name' => $this->last_name,
            'full_name' => $this->full_name,
            'email' => $this->email,
            'phone' => $this->phone,
            'bio' => $this->bio,
            'avatar_url' => $this->avatarUrl(),
            // TCK-1019 (P58.04) — `whenHas`, comme `has_usable_password` ci-dessous : ces colonnes
            // sont hors `User::$queryFields`, et sous un sparse fieldset un appel nu affirmait
            // `null` ou `false` sur des comptes dont rien n'avait été lu.
            'email_verified_at' => $this->whenHas('email_verified_at', fn () => $this->iso($this->email_verified_at)),
            'phone_verified_at' => $this->whenHas('phone_verified_at', fn () => $this->iso($this->phone_verified_at)),
            'two_factor_enabled' => $this->whenHas('two_factor_enabled', fn () => (bool) $this->two_factor_enabled),
            // TCK-272 — le front ne DEVINE pas le mode de step-up : le
            // backend le dit. `false` = le hash en base est une valeur
            // machine (OAuth / invitation / provisioning), donc la
            // suppression de compte passe par un code e-mail.
            //
            // ⚠ `whenHas`, et surtout PAS un appel nu. `hasUsablePassword()` se
            // réduit à `password_set_at !== null`, et cette colonne n'est
            // sélectionnée que quand la requête ramène le modèle entier.
            // `AgencyController::listMembers` passe un sparse fieldset
            // (`fields[users]=id,first_name,…`) : l'attribut est alors ABSENT,
            // Eloquent rend `null`, et un appel nu émettrait `false` pour
            // chaque membre — c'est-à-dire « ce compte n'a pas de mot de passe »
            // affirmé sur des comptes dont on n'a rien lu.
            //
            // `whenHas` omet la clé au lieu d'inventer sa valeur. Le typage
            // front la déclare optionnelle (`has_usable_password?: boolean`), et
            // le seul consommateur — `/api/auth/me` — ramène le modèle complet,
            // donc la reçoit toujours. *Un champ absent se remarque ; un champ
            // faux se croit.*
            'has_usable_password' => $this->whenHas(
                'password_set_at',
                fn () => $this->resource->hasUsablePassword(),
            ),
            // TCK-263 / TCK-264 — surfaced so the frontend can detect a
            // pending super-admin onboarding state and redirect to
            // /onboarding/super-admin before serving any super-admin route.
            'force_2fa_at_first_login' => $this->whenHas('force_2fa_at_first_login', fn () => (bool) $this->force_2fa_at_first_login),
            // TCK-589 — la 2FA a été réinitialisée par le support : toute route hors
            // `auth/*` rend 403 `two_factor_required` jusqu'au ré-enrôlement, et le
            // front y conduit (`/onboarding/securite`).
            'force_2fa_reconfigure' => $this->whenHas('metadata', fn () => ($this->metadata['force_2fa_reconfigure'] ?? false) === true),
            // TCK-633 (lot C) — les préférences de contact ne sortent que pour SOI : `UserResource`
            // sert aussi les membres d'une agence (`AgencyController`), et le second numéro d'un
            // collègue n'a rien à faire dans cette liste.
            // Étalé, pas `mergeWhen()` (même raison que `CustomerResource`) : `AgencyController` et
            // `OAuthSessionOpener` appellent `toArray()` directement, où un `MergeValue` n'est pas
            // résolu — il sortait sous une clé `0`.
            ...($this->pourSoi || $request->user()?->getKey() === $this->resource->getKey() ? [
                // `null` = jamais répondu (l'écran de publication pose la question), `false` = non.
                'phone_whatsapp' => $this->phone_whatsapp === null ? null : (bool) $this->phone_whatsapp,
                // P366.03 (TCK-4066) — faux : aucun code ne part vers l'indicatif de ce numéro, « à vérifier » ne se règle pas.
                'phone_code_available' => (string) $this->phone === '' ? null : PhoneVerificationService::countryAllowed((string) $this->phone),
                'secondary_phone' => $this->secondary_phone,
                'secondary_phone_verified_at' => $this->iso($this->secondary_phone_verified_at),
                'secondary_phone_whatsapp' => (bool) $this->secondary_phone_whatsapp,
                'secondary_phone_on_listings' => (bool) $this->secondary_phone_on_listings,
                'terms_accepted_at' => $this->iso($this->terms_accepted_at),
                // TCK-1497 (P107.03) — le fuseau du compte, réglé au profil (`PATCH /api/me`).
                'timezone' => $this->timezone,
                // TCK-2506 — paraître dans l'annuaire public des propriétaires (`PATCH /api/me`).
                'listed_in_public_directory' => (bool) $this->listed_in_public_directory,
                // TCK-2620 (ADR-0004, amendement du 2026-11-10, point 5) — le profil que
                // `ResolveActiveProfile` a RÉELLEMENT lié à cette requête (`type:id`), ou `null` : le
                // front aligne la persona sur lui au lieu de la deviner (`TYPE_DOMINANT`). Hors requête
                // authentifiée (réponse d'un ouvreur de session), rien n'est lié : `null`.
                'active_profile_id' => $this->profilLie(),
                // TCK-3677 (P317.05) — la règle même du refus de `TwoFactorController::disable` : le
                // profil n'offre pas de couper un second facteur imposé.
                'two_factor_mandatory' => TwoFactorRequirement::isMandatory($this->resource),
            ] : []),
            'agency_id' => $this->agency_id,
            // TCK-2002 (P176.02, P176.03 ; ADR-0005, amendement du 2026-10-23) — les profils ACTIFS de
            // l'agence que rend `agency_id` juste au-dessus (celle du profil actif, auto-bascule
            // comprise), plus les types globaux. Avant : tous les profils, de toutes les agences,
            // suspendus compris, et le front ouvrait la section d'agence que l'API refuse ensuite.
            // TCK-2004 — dans une liste de membres, `roles` se rapporte à l'agence de la route.
            ...($this->agenceDeLaListe === null ? [
                'roles' => $this->resource->activeProfileTypesAt($this->agency_id)->all(),
            ] : [
                'roles' => $this->resource->memberProfileTypesAt($this->agenceDeLaListe)->all(),
                'role_statuses' => (object) $this->resource->profileStatusesAt($this->agenceDeLaListe),
            ]),
            'status' => $this->status?->value,
            // TCK-253 — opt-in personalisation hints set via PATCH /api/me.
            // Returned as an object (possibly empty) whenever the column was read, so clients can
            // assume the shape without null-checks; omitted under a sparse fieldset (TCK-1019).
            'preferences' => $this->whenHas('preferences', fn () => is_array($this->preferences) ? $this->preferences : (object) []),
            'created_at' => $this->iso($this->created_at),
        ];
    }

    private function profilLie(): ?string
    {
        $profil = $this->resource->activeProfile();

        return $profil !== null ? app(ActiveProfileResolver::class)->compositeId($profil) : null;
    }
}
