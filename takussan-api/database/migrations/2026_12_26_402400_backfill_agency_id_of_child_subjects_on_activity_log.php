<?php

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * TCK-4024 (P348.04 ; ADR-0044, amendement du 2026-12-26, point 4) — les lignes déjà écrites sur une tâche, un état des
 * lieux, la liste d'entrée d'un locataire ou un document prennent l'agence de leur parent, supprimé compris : la règle
 * de `auditAgencyId()` sur ces quatre modèles, écrite ici en SQL. Une pièce de profil reste sans agence.
 *
 * Ni une ligne déjà rattachée ni une ligne dont le parent ne se retrouve pas ne sont touchées. Les types de parent sont
 * LUS dans les tables, et leur agence dérivée du schéma, comme en TCK-601.
 */
return new class extends Migration
{
    /** Les profils et les natures de `Document::isProfilePiece()`, au jour de cette migration. */
    private const PROFILS = [
        'App\\Models\\Profiles\\OwnerProfile', 'App\\Models\\Profiles\\AgentProfile', 'App\\Models\\Profiles\\AgencyAdminProfile',
        'App\\Models\\Profiles\\ServiceProviderProfile', 'App\\Models\\Profiles\\PlatformProfile',
    ];

    private const PIECES = ['id_card', 'rib', 'ninea'];

    private const ETATS_DES_LIEUX = 'SELECT i.id, COALESCE(l.agency_id, p.agency_id) AS agency_id FROM inventories i
        LEFT JOIN leases l ON l.id = i.lease_id LEFT JOIN properties p ON p.id = i.property_id';

    public function up(): void
    {
        $this->rattacher('App\\Models\\Inventory', self::ETATS_DES_LIEUX);
        $this->rattacher('App\\Models\\TenantOnboardingChecklist', 'SELECT c.id, l.agency_id FROM tenant_onboarding_checklists c JOIN leases l ON l.id = c.lease_id');

        foreach ($this->parents('tasks', 'taskable_type') as $type => $agences) {
            $this->rattacher('App\\Models\\Task', "SELECT t.id, a.agency_id FROM tasks t JOIN ({$agences}) a ON a.id = t.taskable_id WHERE t.taskable_type = ?", [$type]);
        }
        foreach ($this->parents('documents', 'documentable_type') as $type => $agences) {
            $sauf = in_array($type, self::PROFILS, true) ? " AND (d.type IS NULL OR d.type NOT IN ('".implode("', '", self::PIECES)."'))" : '';
            $this->rattacher('App\\Models\\Document', "SELECT d.id, a.agency_id FROM documents d JOIN ({$agences}) a ON a.id = d.documentable_id WHERE d.documentable_type = ?{$sauf}", [$type]);
        }
    }

    /** Rien à défaire : le code d'avant n'écrivait pas l'agence de ces lignes et n'en dépend pas ; la vider perdrait un fait juste. */
    public function down(): void {}

    /** @param  list<string>  $valeurs */
    private function rattacher(string $sujet, string $agences, array $valeurs = []): void
    {
        DB::update(
            "UPDATE activity_log a SET agency_id = s.agency_id FROM ({$agences}) s JOIN agencies g ON g.id = s.agency_id
             WHERE a.agency_id IS NULL AND a.subject_type = ? AND a.subject_id = s.id",
            [...$valeurs, $sujet],
        );
    }

    /** @return array<string, string> type de parent → la requête qui rend son identifiant et son agence */
    private function parents(string $table, string $colonne): array
    {
        $requetes = [];
        foreach (DB::table($table)->whereNotNull($colonne)->distinct()->pluck($colonne) as $classe) {
            $requete = $this->agencesDe($classe);
            if ($requete !== null) {
                $requetes[$classe] = $requete;
            }
        }

        return $requetes;
    }

    private function agencesDe(string $classe): ?string
    {
        if (! class_exists($classe) || ! is_subclass_of($classe, Model::class)) {
            return null;
        }
        $table = (new $classe)->getTable();

        return match (true) {
            $classe === 'App\\Models\\Agency' => 'SELECT id, id AS agency_id FROM agencies',
            $classe === 'App\\Models\\Inventory' => self::ETATS_DES_LIEUX,
            Schema::hasColumn($table, 'agency_id') => "SELECT id, agency_id FROM {$table}",
            Schema::hasColumn($table, 'property_id') => "SELECT x.id, p.agency_id FROM {$table} x JOIN properties p ON p.id = x.property_id",
            default => null,
        };
    }
};
