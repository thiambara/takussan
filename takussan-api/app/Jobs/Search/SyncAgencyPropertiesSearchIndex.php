<?php

namespace App\Jobs\Search;

use App\Jobs\Property\RevalidatePublicPropertyPage;
use App\Models\Agency;
use App\Models\Enums\AgencyStatus;
use App\Models\Property;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Foundation\Queue\Queueable;

/**
 * TCK-600 (ADR-0048 §2) — l'index de recherche suit le statut de l'agence.
 *
 * `shouldBeSearchable()` lit désormais le statut de l'agence, mais Scout ne réévalue un bien que
 * quand CE bien est enregistré : suspendre une agence ne touche aucune ligne de `properties`, et
 * ses biens resteraient trouvables dans Meilisearch. Ce job les retire (agence sortie d'`active`)
 * ou les remet (agence revenue à `active` — seulement ceux que `shouldBeSearchable()` accepte),
 * par lots.
 *
 * Il relit le statut au moment où il tourne, pas celui du déclenchement : une suspension levée
 * avant son passage ne retire rien.
 *
 * Même angle mort pour la fiche publique du front, en cache étiqueté par slug (TCK-598,
 * ADR-0052) : son observateur ne voit que les écritures d'un bien. Chaque lot en demande donc
 * l'expiration, dans les deux sens — sans quoi la fiche d'une agence suspendue resterait servie
 * jusqu'à la revalidation temporelle du front.
 */
class SyncAgencyPropertiesSearchIndex implements ShouldQueue
{
    use Queueable;

    public const LOT = 200;

    public int $tries = 3;

    public array $backoff = [30, 120];

    /**
     * TCK-3296 (P256.04) — l'agence était-elle active juste avant l'écriture ? Sinon ses biens
     * n'étaient pas en ligne, et leur sortie n'est pas à notifier. Faux par défaut, donc aussi pour
     * un job mis en file avant ce champ.
     */
    public bool $etaitPublique = false;

    public function __construct(
        public readonly int $agencyId,
        bool $etaitPublique = false,
    ) {
        $this->etaitPublique = $etaitPublique;
    }

    public function handle(): void
    {
        // P129.04 (TCK-1277) — `withTrashed()` : une agence supprimée se juge non publique, au
        // lieu d'être introuvable et de laisser ses biens dans l'index.
        $agence = Agency::withTrashed()->find($this->agencyId);
        if ($agence === null) {
            return;
        }
        $publique = ! $agence->trashed() && $agence->status === AgencyStatus::Active;

        Property::query()
            ->where('agency_id', $agence->id)
            ->with('address', 'tagsVisibles', 'agency')
            ->chunkById(self::LOT, function (Collection $biens) use ($publique): void {
                // `searchable()` d'une collection n'appelle PAS `shouldBeSearchable()` (seuls
                // l'observateur et `makeAllSearchable` le font) : sans ce filtre, la levée
                // indexerait les brouillons et les biens privés de l'agence.
                $publique ? $biens->filter->shouldBeSearchable()->searchable() : $biens->unsearchable();
                RevalidatePublicPropertyPage::dispatch(
                    $biens->pluck('slug')->filter()->values()->all(),
                    $this->slugsPublics($biens->modelKeys(), $publique),
                );
            });
    }

    /**
     * Les biens en ligne maintenant, ou qui l'étaient avant que l'agence quitte `active`.
     *
     * @param  list<int>  $ids
     * @return list<string>
     */
    private function slugsPublics(array $ids, bool $publique): array
    {
        if (! $publique && ! $this->etaitPublique) {
            return [];
        }

        return Property::query()->whereKey($ids)
            ->when($publique, fn ($q) => $q->public(), fn ($q) => $q->publicBarringAgency())
            ->pluck('slug')->filter()->map(fn ($s) => (string) $s)->values()->all();
    }
}
