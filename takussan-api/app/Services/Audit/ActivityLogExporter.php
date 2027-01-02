<?php

namespace App\Services\Audit;

use App\Models\Activity;
use App\Models\Agency;
use App\Models\User;
use App\Support\Audit\PropertyRedactor;
use App\Support\CaseInsensitive;
use App\Support\Export\CsvCell;
use Carbon\Carbon;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\MorphTo;

class ActivityLogExporter
{
    /**
     * Columns emitted in every export. TCK-1703 (P108.02) — plus d'`ip_address` : aucun chemin
     * n'écrit l'IP au journal, la colonne sortait vide dans tout fichier.
     *
     * TCK-613 (ADR-0044 §2) — plus de `causer_email` : l'auteur se dit par son identifiant et son
     * nom, comme l'historique d'un objet (TCK-2763), jamais par son adresse. Le fichier en portait
     * une par acteur, jusqu'à 50 000 lignes.
     */
    private const COLUMNS = [
        'id',
        'logged_at',
        'causer_id',
        'causer_name',
        'causer_role',
        'event',
        'subject_type',
        'subject_id',
        'description',
        'properties_diff',
    ];

    /** TCK-4018 — l'opérateur sans nom, lu par l'agence. */
    private const PLATEFORME = 'Takussan';

    /**
     * TCK-601 — `$agencyId` est l'agence du profil ACTIF, résolue par l'appelant HTTP et transmise
     * au job : l'exporteur ne lit jamais `request()`, qui est nul dans un worker (le fichier
     * asynchrone d'un admin multi-agences sortait vide).
     */
    public function count(User $user, array $filters, ?int $agencyId): int
    {
        return $this->baseQuery($user, $filters, $agencyId)->count();
    }

    /**
     * @return array{columns: list<string>, rows: list<array<string,mixed>>, filename: string}
     */
    public function buildPayload(User $user, array $filters, ?int $agencyId): array
    {
        $lignes = $this->baseQuery($user, $filters, $agencyId)
            ->with(self::auteurEtSonRole())
            ->orderByDesc('created_at')
            ->get();
        // TCK-4018 (ADR-0044) — l'agence ne lit pas le motif interne d'un geste de la plateforme ; la console, si.
        $lecture = $user->agitEnConsole() ? null : new LectureDeLAgence($lignes);
        $rows = $lignes->map(fn (Activity $log) => $this->mapRow($log, $lecture))->all();

        $from = $filters['date_from'] ?? now()->subDays(30)->toDateString();
        $to = $filters['date_to'] ?? now()->toDateString();
        $agencyName = $agencyId !== null && ! $user->agitEnConsole() ? Agency::query()->whereKey($agencyId)->value('name') : null;
        $agency = $agencyName
            ? preg_replace('/[^a-z0-9]+/i', '-', strtolower($agencyName))
            : 'platform';
        $filename = "audit-trail-{$agency}-{$from}-{$to}";

        return [
            'columns' => self::COLUMNS,
            'rows' => $rows,
            'filename' => $filename,
        ];
    }

    /**
     * TCK-601 (F) — les lignes d'une requête déjà filtrée et déjà bornée par l'appelant (l'audit de
     * la console filtre par le QueryBuilder de son index), mises en forme comme l'export d'agence :
     * mêmes colonnes, même expurgation.
     *
     * @return array{columns: list<string>, rows: list<array<string,mixed>>, filename: string}
     */
    public function payloadForQuery(Builder $query, string $filename): array
    {
        return [
            'columns' => self::COLUMNS,
            // TCK-1416 (P78.02) — le même préchargement que l'export d'agence : avec le seul
            // `causer`, `profileTypes()` émettait six requêtes par ligne.
            'rows' => $query
                ->with(self::auteurEtSonRole())
                ->get()->map(fn (Activity $log) => $this->mapRow($log))->all(),
            'filename' => $filename,
        ];
    }

    /** Le CSV d'un export, BOM UTF-8 compris (Excel sous Windows), en mémoire. */
    public function csvContent(array $payload): string
    {
        $handle = fopen('php://temp', 'w+b');
        fwrite($handle, "\xEF\xBB\xBF");
        fputcsv($handle, $payload['columns']);
        foreach ($payload['rows'] as $row) {
            fputcsv($handle, CsvCell::line(array_map(fn (string $col) => $row[$col] ?? '', $payload['columns'])));
        }
        rewind($handle);
        $content = (string) stream_get_contents($handle);
        fclose($handle);

        return $content;
    }

    private function baseQuery(User $user, array $filters, ?int $agencyId): Builder
    {
        $query = AuditScope::apply(Activity::query(), $user, $agencyId);
        $this->applyFilters($query, $filters);

        return $query;
    }

    private function applyFilters(Builder $query, array $filters): void
    {
        if (! empty($filters['causer_id'])) {
            $query->where('causer_id', $filters['causer_id']);
        }

        $from = $filters['date_from'] ?? now()->subDays(30)->toDateString();
        $to = $filters['date_to'] ?? now()->toDateString();

        $query->where('created_at', '>=', Carbon::parse($from)->startOfDay());
        $query->where('created_at', '<=', Carbon::parse($to)->endOfDay());

        if (! empty($filters['event'])) {
            $query->where('event', $filters['event']);
        }

        if (! empty($filters['subject_type'])) {
            $query->where('subject_type', $filters['subject_type']);
        }

        if (! empty($filters['search'])) {
            // TCK-4102 — la même recherche que la liste à l'écran (`AuditLogController`) : un export ne perd pas de lignes.
            $query->whereRaw(CaseInsensitive::sql('description').' like ?', [CaseInsensitive::contient((string) $filters['search'])]);
        }
    }

    /**
     * @return array<string,mixed>
     */
    private function mapRow(Activity $log, ?LectureDeLAgence $lecture = null): array
    {
        $causer = $log->causer;
        // TCK-1395 (P139.01) — un `causer_id` dont le causeur ne se charge plus est un compte
        // supprimé (portée `SoftDeletes` sur le `morphTo()`), pas le système : l'export le dit
        // comme l'écran du journal (`AuditTrail.tsx`), et `system` reste aux lignes sans causeur.
        $deletedCauser = $causer === null && $log->causer_id !== null;
        $absentCauser = $deletedCauser ? "deleted#{$log->causer_id}" : 'system';
        // TCK-601 (AC13b) — expurgé avant toute mise en forme : la colonne est un JSON libre.
        $props = collect(($lecture !== null ? $lecture->properties($log) : PropertyRedactor::redact($log->properties, $log->subject_type)) ?? []);
        // TCK-692 — activitylog v5 range l'avant/après d'un modèle dans `attribute_changes`, et
        // `properties` reste vide : il se lit là d'abord, expurgé de même. `properties` garde les
        // lignes écrites à la main (`withProperties`) et celles d'avant la v5.
        $attributeChanges = collect(($lecture !== null ? $lecture->attributeChanges($log) : PropertyRedactor::redact($log->attribute_changes, $log->subject_type)) ?? []);
        $diff = $attributeChanges->has('attributes') || $attributeChanges->has('old') ? $attributeChanges : $props;

        $hasAttributeDiff = $diff->has('attributes') || $diff->has('old');
        $changes = $hasAttributeDiff
            ? json_encode(['attributes' => $diff->get('attributes'), 'old' => $diff->get('old')])
            : ($props->isNotEmpty() ? $props->toJson() : null);

        return [
            'id' => $log->id,
            'logged_at' => $log->created_at?->toIso8601String(),
            // TCK-613 — l'identifiant et le nom, jamais l'adresse. TCK-1997 (P193.03) — un causeur
            // présent sans nom se nomme `user#<id>`, jamais par son numéro ni par le repli `system`.
            'causer_id' => $causer?->getKey() ?? $log->causer_id,
            'causer_name' => $causer === null
                ? $absentCauser
                : ((($causer instanceof User ? $causer->full_name : ($causer->name ?? null)) ?: null)
                    ?? ($lecture?->estUnGesteDeLaPlateforme($log) ? self::PLATEFORME : "user#{$causer->getKey()}")),
            'causer_role' => ($causer instanceof User ? self::roleDansLAgence($causer, $log->agency_id) : $causer?->profileTypes()->first())
                ?? ($deletedCauser ? 'deleted' : 'system'),
            'event' => $log->event,
            'subject_type' => $log->subject_type ? class_basename($log->subject_type) : null,
            'subject_id' => $log->subject_id,
            'description' => $log->description,
            'properties_diff' => $changes,
        ];
    }

    /**
     * TCK-1717 (P139.02) — le rôle du causeur se juge dans l'agence de la LIGNE, pas sur tous ses
     * profils : `profileTypes()` empile ceux de toutes ses agences, et l'agent de A qui administre
     * B sortait `agency_admin` dans l'export de A — un rôle faux, et tenu chez un autre. Les trois
     * profils d'agence ne comptent que dans l'agence de la ligne (aucun sur une ligne sans agence) ;
     * les autres types (plateforme, prestataire, rôles dérivés) restent dans l'ordre de
     * `profileTypes()`. Les relations lues sont celles qu'`auteurEtSonRole()` précharge.
     */
    private static function roleDansLAgence(User $causer, ?int $agencyId): ?string
    {
        $profilsDAgence = [
            'agency_admin' => 'agencyAdminProfiles',
            'agent' => 'agentProfiles',
            'owner' => 'ownerProfiles',
        ];

        return $causer->profileTypes()->first(
            fn (string $type) => ! isset($profilsDAgence[$type])
                || ($agencyId !== null && $causer->{$profilsDAgence[$type]}->contains('agency_id', $agencyId)),
        );
    }

    /**
     * TCK-1414 (P78.01), TCK-1416 (P78.02) — tout ce que lit `profileTypes()` pour `causer_role`,
     * préchargé sur l'auteur quand c'est un `User` (`morphWith` : un auteur d'un autre type n'a pas
     * ces relations). Sans `serviceProviderProfile` ni `tenantLeases`, chaque ligne émettait deux
     * `exists()` (six avec le seul `causer`). `tenantLeases` est restreinte aux baux en cours,
     * comme dans `AgencyController::listMembers` (`hasActiveTenantLease` refiltre en mémoire).
     *
     * @return array<string, \Closure>
     */
    private static function auteurEtSonRole(): array
    {
        return ['causer' => fn (MorphTo $causer) => $causer->morphWith([User::class => [
            'platformProfile',
            'agencyAdminProfiles',
            'agentProfiles',
            'ownerProfiles',
            'serviceProviderProfile',
            'tenantLeases' => fn ($q) => $q->locationsEnCours(),
        ]])];
    }
}
