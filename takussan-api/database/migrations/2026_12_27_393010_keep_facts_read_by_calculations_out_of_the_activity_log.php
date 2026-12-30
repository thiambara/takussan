<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * TCK-4093 (P393.01 à P393.05, ADR-0175) — le journal d'activité est purgé (12 mois, 5 ans pour les adhésions) : les faits
 * qu'un calcul relit ont leur propre place. Ce que le journal porte encore est repris ici.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('lease_rent_reviews', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('lease_id')->constrained()->cascadeOnDelete();
            $table->foreignId('reviewed_by_id')->nullable()->constrained('users')->nullOnDelete();
            $table->decimal('old_rent', 15, 2);
            $table->decimal('new_rent', 15, 2);
            $table->date('effective_date');
            $table->text('reason')->nullable();
            $table->decimal('variation_pct', 10, 2)->nullable();
            $table->boolean('forced')->default(false);
            $table->timestamps();
            $table->index(['lease_id', 'id']);
        });

        Schema::create('agency_suspensions', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('agency_id')->constrained()->cascadeOnDelete();
            $table->timestamp('started_at');
            $table->timestamp('ended_at')->nullable();
            $table->text('reason')->nullable();
            $table->timestamps();
            $table->index(['agency_id', 'started_at']);
        });
        // Une seule suspension en cours par agence.
        DB::statement('CREATE UNIQUE INDEX agency_suspensions_open_unique ON agency_suspensions (agency_id) WHERE ended_at IS NULL');

        Schema::table('leases', fn (Blueprint $table) => $table->jsonb('unbilled_months')->nullable());
        Schema::table('owner_profiles', fn (Blueprint $table) => $table->timestamp('departed_at')->nullable());

        $this->reprendreLesRevisions();
        $this->reprendreLesSuspensions();
        $this->reprendreLesMoisSignales();
        $this->reprendreLesDeparts();
    }

    public function down(): void
    {
        Schema::table('owner_profiles', fn (Blueprint $table) => $table->dropColumn('departed_at'));
        Schema::table('leases', fn (Blueprint $table) => $table->dropColumn('unbilled_months'));
        Schema::dropIfExists('agency_suspensions');
        Schema::dropIfExists('lease_rent_reviews');
    }

    private function reprendreLesRevisions(): void
    {
        DB::insert(<<<'SQL'
            INSERT INTO lease_rent_reviews (lease_id, reviewed_by_id, old_rent, new_rent, effective_date, reason, variation_pct, forced, created_at, updated_at)
            SELECT a.subject_id, u.id, (a.properties->>'old_rent')::numeric, (a.properties->>'new_rent')::numeric,
                   (a.properties->>'effective_date')::date, a.properties->>'reason', (a.properties->>'variation_pct')::numeric,
                   COALESCE((a.properties->>'forced')::boolean, false), a.created_at, a.created_at
            FROM activity_log a
            JOIN leases l ON l.id = a.subject_id
            LEFT JOIN users u ON u.id = a.causer_id AND a.causer_type = 'App\Models\User'
            WHERE a.subject_type = 'App\Models\Lease' AND a.event = 'lease_rent_reviewed'
              AND a.properties->>'old_rent' IS NOT NULL AND a.properties->>'new_rent' IS NOT NULL
              AND a.properties->>'effective_date' IS NOT NULL
            ORDER BY a.id
            SQL);
    }

    private function reprendreLesSuspensions(): void
    {
        $bornes = DB::table('activity_log')
            ->join('agencies', 'agencies.id', '=', 'activity_log.subject_id')
            ->where('subject_type', 'App\\Models\\Agency')
            ->whereIn('event', ['super_admin_agency_suspended', 'super_admin_agency_reinstated'])
            ->orderBy('activity_log.created_at')->orderBy('activity_log.id')
            ->get(['activity_log.subject_id', 'event', 'activity_log.created_at', 'activity_log.properties', 'agencies.status']);

        foreach ($bornes->groupBy('subject_id') as $agence => $lignes) {
            $ouverte = null;
            foreach ($lignes as $ligne) {
                if ($ligne->event === 'super_admin_agency_suspended') {
                    $motif = json_decode((string) $ligne->properties, true)['reason'] ?? null;
                    $ouverte = ['started_at' => $ouverte['started_at'] ?? $ligne->created_at, 'reason' => $motif];
                } elseif ($ouverte !== null) {
                    $this->suspension((int) $agence, $ouverte, $ligne->created_at);
                    $ouverte = null;
                }
            }
            // Sortie de `suspended` par un autre chemin : la suspension n'est pas en cours, et sa fin n'est pas connue.
            if ($ouverte !== null && $lignes->last()->status === 'suspended') {
                $this->suspension((int) $agence, $ouverte, null);
            }
        }
    }

    /** @param  array{started_at: string, reason: ?string}  $ouverte */
    private function suspension(int $agence, array $ouverte, ?string $fin): void
    {
        DB::table('agency_suspensions')->insert($ouverte + [
            'agency_id' => $agence, 'ended_at' => $fin, 'created_at' => $ouverte['started_at'], 'updated_at' => $fin ?? $ouverte['started_at'],
        ]);
    }

    private function reprendreLesMoisSignales(): void
    {
        DB::update(<<<'SQL'
            UPDATE leases SET unbilled_months = s.mois FROM (
                SELECT a.subject_id, jsonb_agg(DISTINCT m.mois ORDER BY m.mois) AS mois
                FROM activity_log a CROSS JOIN LATERAL jsonb_array_elements_text((a.properties->'months')::jsonb) AS m(mois)
                WHERE a.subject_type = 'App\Models\Lease' AND a.event = 'lease_schedule_gap'
                GROUP BY a.subject_id
            ) s WHERE s.subject_id = leases.id
            SQL);
    }

    private function reprendreLesDeparts(): void
    {
        DB::update(<<<'SQL'
            UPDATE owner_profiles SET departed_at = s.le FROM (
                SELECT subject_id, MAX(created_at) AS le FROM activity_log
                WHERE subject_type = 'App\Models\Profiles\OwnerProfile' AND event = 'owner_departed' GROUP BY subject_id
            ) s WHERE s.subject_id = owner_profiles.id
            SQL);
    }
};
