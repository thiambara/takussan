<?php

namespace App\Ai\Usages;

use App\Ai\Agents\PlaceTextDraft;
use App\Models\Enums\AiDataClass;
use App\Models\Enums\AiModelRole;
use App\Models\Enums\Capability;
use App\Models\Enums\PlatformAbility;
use App\Services\Ai\AiUsage;
use App\Services\Places\BrouillonDeTexteDeLieu;

/**
 * TCK-3027 (ADR-0141 § 5) — le BROUILLON du texte d'un lieu (ville ou quartier), demandé depuis la console
 * super-admin ({@see BrouillonDeTexteDeLieu}). Il n'est jamais publié par cet usage : un texte n'est servi
 * qu'après la relecture signée d'une personne (`POST …/publish`).
 *
 * - Classe `publique` : l'entrée n'est faite que du référentiel (nom du lieu, ville, région, quartiers
 *   approuvés) et des compteurs d'annonces EN LIGNE — aucune personne, aucun compte, aucune agence.
 * - Aucun contenu externe : les noms viennent du référentiel MODÉRÉ (un quartier proposé n'y entre
 *   qu'approuvé par le super-admin).
 * - `super_admin` seul (`platform.settings.manage`), comme les routes de la console qui l'appellent.
 * - Aucun cache : redemander un brouillon, c'est en vouloir un autre.
 */
final class PlaceTextDraftUsage implements AiUsage
{
    public const KEY = 'places.texte';

    public function key(): string
    {
        return self::KEY;
    }

    public function role(): AiModelRole
    {
        return AiModelRole::Redaction;
    }

    public function agentClass(): string
    {
        return PlaceTextDraft::class;
    }

    public function promptVersion(): int
    {
        return 1;
    }

    public function maxDataClass(): AiDataClass
    {
        return AiDataClass::Publique;
    }

    public function authority(): Capability|PlatformAbility
    {
        return PlatformAbility::SettingsManage;
    }

    public function dailyBudgetUsd(): ?string
    {
        return '2.00';
    }

    public function cacheTtlSeconds(): int
    {
        return 0;
    }

    public function readsExternalContent(): bool
    {
        return false;
    }
}
