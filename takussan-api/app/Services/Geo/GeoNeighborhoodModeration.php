<?php

namespace App\Services\Geo;

use App\Jobs\Places\NotifierLaPageDuLieu;
use App\Models\Address;
use App\Models\Enums\ReferentialStatus;
use App\Models\GeoCity;
use App\Models\GeoNeighborhood;
use App\Models\PlaceText;
use App\Models\Property;
use App\Models\User;
use App\Services\Places\SlugPublicDeLieu;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\DB;

/**
 * TCK-633 (AC5) — les quatre décisions de la file des quartiers.
 *
 * Chaque décision verrouille la ligne (`lockForUpdate`) : deux super-admins qui tranchent la même
 * proposition ne doivent pas l'approuver et la refuser à la fois. Une fusion verrouille les deux
 * lignes dans l'ordre des identifiants, pour ne jamais s'interbloquer avec la fusion inverse.
 *
 * Les adresses se réécrivent par `save()` : c'est le crochet d'`Address` qui aligne leur texte.
 * La réindexation suit la transaction — jamais dedans, où un rollback laisserait l'index en avance.
 * Le journal la précède (TCK-1098, P90.03) : un moteur injoignable la fait lever, et le geste,
 * déjà validé, doit rester tracé.
 */
final class GeoNeighborhoodModeration
{
    public function __construct(
        private readonly GeoReindexation $reindexation,
        private readonly SlugPublicDeLieu $slugs,
    ) {}

    /**
     * TCK-3676 (P314.06, ADR-0062 § 5 amendé le 2026-12-25) — un quartier REFUSÉ s'approuve aussi, sauf si un quartier
     * actif de la ville porte déjà son nom. Les adresses que le refus a détachées ne se rattachent pas.
     */
    public function approuver(GeoNeighborhood $quartier, User $par): GeoNeighborhood
    {
        $avant = DB::transaction(function () use ($quartier): ReferentialStatus {
            $ligne = $this->verrouiller($quartier);
            $avant = $ligne->status;
            if ($avant !== ReferentialStatus::Rejected || $ligne->merged_into_id !== null) {
                $this->exigerEnAttente($ligne);
            } else {
                // Deux refus du même nom approuvés à la fois se sérialisent sur la ville, comme deux propositions.
                GeoCity::query()->whereKey($ligne->geo_city_id)->lockForUpdate()->first();
                abort_code_if($this->nomPris($ligne, $ligne->name), 409, 'geo.name_taken');
            }
            $ligne->forceFill(['status' => ReferentialStatus::Approved])->save();

            return $avant;
        });
        $this->journaliser($quartier, $par, 'super_admin_geo_neighborhood_approved', ['status_before' => $avant->value], 'Quartier approuvé');

        return $quartier->refresh();
    }

    public function rejeter(GeoNeighborhood $quartier, User $par): GeoNeighborhood
    {
        DB::transaction(function () use ($quartier) {
            $ligne = $this->verrouiller($quartier);
            $this->exigerEnAttente($ligne);
            $ligne->forceFill(['status' => ReferentialStatus::Rejected])->save();
            // Le texte reste : c'est ce que la personne a écrit, et la fiche continue de l'afficher.
            $this->reecrireAdresses($ligne, null);
        });
        $this->journaliser($quartier, $par, 'super_admin_geo_neighborhood_rejected', [], 'Quartier refusé');

        return $quartier->refresh();
    }

    public function renommer(GeoNeighborhood $quartier, string $nom, User $par): GeoNeighborhood
    {
        $nom = trim((string) preg_replace('/\s+/u', ' ', $nom));
        $ancien = $quartier->name;

        $biens = DB::transaction(function () use ($quartier, $nom) {
            $ligne = $this->verrouiller($quartier);
            abort_code_if($this->nomPris($ligne, $nom), 409, 'geo.name_taken');
            // TCK-1080 (P67.02) — l'ancien nom reste un nom du quartier : une recherche
            // sauvegardée qui le porte continue de le trouver (décision du porteur).
            $anciens = array_values(array_unique([...($ligne->former_names ?? []), $ligne->name]));
            $ligne->forceFill(['name' => $nom, 'renamed_at' => now(), 'former_names' => $anciens])->save();

            return $this->reecrireAdresses($ligne, $ligne);
        });
        $this->journaliser($quartier, $par, 'super_admin_geo_neighborhood_renamed', ['from' => $ancien, 'to' => $nom], 'Quartier renommé');
        $this->reindexation->biens($biens);

        return $quartier->refresh();
    }

    public function fusionner(GeoNeighborhood $source, GeoNeighborhood $cible, User $par): GeoNeighborhood
    {
        abort_code_if($source->is($cible), 422, 'geo.merge_into_self');
        abort_code_if((int) $source->geo_city_id !== (int) $cible->geo_city_id, 422, 'geo.merge_other_city');

        $biens = DB::transaction(function () use ($source, $cible) {
            foreach ($source->getKey() < $cible->getKey() ? [$source, $cible] : [$cible, $source] as $ligne) {
                $this->verrouiller($ligne);
            }
            $src = GeoNeighborhood::query()->findOrFail($source->getKey());
            $cbl = GeoNeighborhood::query()->findOrFail($cible->getKey());
            abort_code_if(
                $cbl->status === ReferentialStatus::Rejected || $cbl->merged_into_id !== null || $src->merged_into_id !== null,
                422,
                'geo.merge_target_inactive',
            );

            // Ce qui avait été fusionné DANS la source suit la cible : aucune chaîne ne s'allonge.
            GeoNeighborhood::query()->where('merged_into_id', $src->getKey())->update(['merged_into_id' => $cbl->getKey(), 'updated_at' => now()]);
            $src->forceFill(['merged_into_id' => $cbl->getKey()])->save();
            $biens = $this->reecrireAdresses($src, $cbl);
            $this->deplacerLaPhoto($src, $cbl);
            $this->notifierLaFusion($src, $cbl);
            $this->deplacerLesTextes($src, $cbl);

            return $biens;
        });
        // La photo que la cible n'a pas prise : effacée APRÈS la transaction, comme la
        // réindexation — un rollback ne doit pas laisser une ligne `media` sans son fichier.
        $source->refresh()->clearMediaCollection('cover');
        $this->journaliser($source, $par, 'super_admin_geo_neighborhood_merged', ['into_id' => $cible->getKey()], 'Quartier fusionné');
        $this->reindexation->biens($biens);

        return $cible->refresh();
    }

    /**
     * TCK-2844 (ADR-0109 §4) — la cible garde sa photo ; si elle n'en a pas, celle de la source lui
     * est rattachée. Le chemin d'un média ne dépend que de son identifiant (`DefaultPathGenerator`) :
     * changer son propriétaire ne déplace aucun fichier, et la conversion `display` suit.
     */
    private function deplacerLaPhoto(GeoNeighborhood $source, GeoNeighborhood $cible): void
    {
        if ($cible->getFirstMedia('cover') !== null) {
            return;
        }
        $photo = $source->getFirstMedia('cover');
        if ($photo === null) {
            return;
        }
        $photo->forceFill(['model_type' => $cible->getMorphClass(), 'model_id' => $cible->getKey()])->save();
        $source->unsetRelation('media');
    }

    /**
     * TCK-3026 (ADR-0141 § 5, sur le patron de la photo) — chaque texte de lieu de la source passe à
     * la cible qui n'en a pas dans sa langue ; un texte dont la cible a déjà la langue reste sur la
     * source fusionnée, qui n'a plus de page (elle redirige vers la cible) : il n'est plus servi, mais
     * n'est pas perdu. `updated_at` est touché : la page de la cible change (`lastmod`).
     */
    private function deplacerLesTextes(GeoNeighborhood $source, GeoNeighborhood $cible): void
    {
        $prises = PlaceText::query()->duLieu($cible)->pluck('locale')->all();
        PlaceText::query()->duLieu($source)
            ->whereNotIn('locale', $prises)
            ->update(['place_id' => $cible->getKey(), 'updated_at' => now()]);
    }

    /**
     * TCK-3132 (P256.06, ADR-0141 § 4) — la source portait un texte publié : son adresse redirige désormais, et la page
     * de la cible change. Lu AVANT que les textes ne se déplacent ; le job, lui, part après la transaction
     * (`afterCommit`). Une cible en attente n'a pas de page : son chemin ne part pas.
     */
    private function notifierLaFusion(GeoNeighborhood $source, GeoNeighborhood $cible): void
    {
        if (! PlaceText::query()->publie()->duLieu($source)->exists()) {
            return;
        }
        NotifierLaPageDuLieu::dispatch($this->slugs->chemin($source));
        if ($cible->status === ReferentialStatus::Approved) {
            NotifierLaPageDuLieu::dispatch($this->slugs->chemin($cible));
        }
    }

    private function verrouiller(GeoNeighborhood $quartier): GeoNeighborhood
    {
        return GeoNeighborhood::query()->whereKey($quartier->getKey())->lockForUpdate()->firstOrFail();
    }

    /** Un AUTRE quartier actif de la ville porte ce nom. */
    private function nomPris(GeoNeighborhood $ligne, string $nom): bool
    {
        return GeoNeighborhood::query()
            ->where('geo_city_id', $ligne->geo_city_id)
            ->whereKeyNot($ligne->getKey())
            ->whereNull('merged_into_id')
            ->where('status', '<>', ReferentialStatus::Rejected->value)
            // TCK-3654 (P312.08) — la clé du résolveur : deux noms au tiret près répondraient à la même saisie.
            ->whereRaw(GeoNeighborhoodResolver::sqlCle('name').' = ?', [GeoNeighborhoodResolver::SEPARATEURS, GeoNeighborhoodResolver::cle($nom)])
            ->exists();
    }

    private function exigerEnAttente(GeoNeighborhood $ligne): void
    {
        abort_code_if(
            $ligne->status !== ReferentialStatus::Pending || $ligne->merged_into_id !== null,
            409,
            'geo.neighborhood_not_pending',
        );
    }

    /** @return list<int> les biens dont l'adresse a changé */
    private function reecrireAdresses(GeoNeighborhood $source, ?GeoNeighborhood $cible): array
    {
        $biens = [];
        Address::query()->where('geo_neighborhood_id', $source->getKey())->chunkById(200, function (Collection $adresses) use ($cible, &$biens) {
            foreach ($adresses as $adresse) {
                $adresse->geo_neighborhood_id = $cible?->getKey();
                if ($cible !== null) {
                    $adresse->geo_city_id = $cible->geo_city_id;
                    $adresse->neighborhood = $cible->name;
                }
                $adresse->save();
                if ($adresse->addressable_type === Property::class) {
                    $biens[] = (int) $adresse->addressable_id;
                }
            }
        });

        return $biens;
    }

    /** @param  array<string, mixed>  $details */
    private function journaliser(GeoNeighborhood $quartier, User $par, string $evenement, array $details, string $libelle): void
    {
        activity('Admin')
            ->performedOn($quartier)
            ->causedBy($par)
            ->withProperties(['geo_neighborhood_id' => $quartier->getKey(), 'name' => $quartier->name] + $details)
            ->event($evenement)
            ->log($libelle);
    }
}
