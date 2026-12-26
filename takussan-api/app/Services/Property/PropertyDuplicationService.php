<?php

namespace App\Services\Property;

use App\Models\Enums\PropertyStatus;
use App\Models\Enums\PropertyVisibility;
use App\Models\Property;
use App\Models\PropertyCollaborator;
use App\Models\User;
use App\Rules\CollaboratorEligibleForProperty;
use App\Services\Media\PrivateMediaAccess;
use App\Services\Radar\MandatedProperty;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/**
 * TCK-074 — clone a Property into a fresh draft.
 *
 * What is copied:
 *  - Fillable scalars (title, price, type, contract_type, …)
 *  - Metadata JSON
 *  - Tags (morphToMany pivot)
 *  - Amenities / characteristics (embedded in metadata on this codebase)
 *  - Address (new row, same data)
 *  - Collaborators (optional, `copy_collaborators=true`)
 *  - Media collection `photos` via spatie/laravel-medialibrary `copy()`
 *    (optional, `copy_media=true`), a photo whose file is lost excepted.
 *
 * What is NOT copied:
 *  - `reference_number`, `slug` — regenerated via the boot hook.
 *  - `user_id` — the source's holder when that account is a landlord of its agency, else the actor
 *    (TCK-997).
 *  - `published_at`, `archived_at` — cleared.
 *  - Counters: `views_count`, `favorites_count`, `visits_count`,
 *    `reviews_count`, `average_rating`.
 *  - History / transactional data: price history, bookings, leases,
 *    visits, reviews, maintenance requests, documents.
 *
 * The new property is always created in `draft` / `private`.
 */
class PropertyDuplicationService
{
    /**
     * @param  array{copy_media?: bool, copy_collaborators?: bool, title_suffix?: ?string}  $options
     */
    public function duplicate(Property $source, User $actor, array $options = []): Property
    {
        abort_code_if(MandatedProperty::is($source), 422, MandatedProperty::NOT_DUPLICABLE);

        $copyMedia = (bool) ($options['copy_media'] ?? false);
        $copyCollaborators = (bool) ($options['copy_collaborators'] ?? false);
        $titleSuffix = $options['title_suffix'] ?? ' (copie)';

        $clone = DB::transaction(function () use ($source, $actor, $titleSuffix, $copyCollaborators) {
            /** @var Property $clone */
            $clone = $source->replicate([
                'reference_number',
                'slug',
                'published_at',
                'archived_at',
                'views_count',
                'favorites_count',
                'visits_count',
                'reviews_count',
                'average_rating',
                'deleted_at',
                // TCK-597 (verif-597 B1) — une copie n'a jamais été approuvée : elle passe par la
                // modération d'agence comme tout nouveau bien.
                'approved_at',
                'approved_by_user_id',
            ]);

            // TCK-3973 — la copie tient dans la colonne (255) : c'est le titre d'origine qui se raccourcit.
            $clone->title = trim(rtrim(mb_substr((string) $source->title, 0, 255 - mb_strlen($titleSuffix))).$titleSuffix);
            $clone->status = PropertyStatus::Draft;
            $clone->visibility = PropertyVisibility::Private;
            // TCK-997 (P50.03 ; ADR-0036, amendement du 2026-10-19) — la copie est une création :
            // elle reste au bailleur de la source, et ne passe à `$actor` que si la source est tenue
            // par le personnel (ou sans agence).
            $clone->user_id = app(TitulaireALaSaisie::class)->titulaireDeLaCopie($source, $actor);
            // TCK-3982 (P342.01) — au nom de l'acteur, la copie d'un bien de l'agence reste à l'agence.
            $clone->held_by_agency = app(TitulaireALaSaisie::class)->gardeParLAgence(
                $actor,
                $clone->agency_id !== null ? (int) $clone->agency_id : null,
                (int) $clone->user_id,
                TitulaireALaSaisie::tenuParUnBailleur($source),
                null,
            );
            // TCK-597 (verif-597 B1) — le verrou plateforme SUIT la copie, délibérément : copier
            // une annonce masquée ne doit pas la remettre en ligne sous un autre identifiant.
            $clone->platform_hold_at = $source->platform_hold_at;
            $clone->platform_hold_by_id = $source->platform_hold_by_id;
            $clone->platform_hold_reason = $source->platform_hold_reason;
            $clone->save();

            if ($source->address) {
                $clone->address()->create($source->address->only([
                    'street', 'neighborhood', 'city', 'region', 'country',
                    'latitude', 'longitude',
                ]));
            }

            // Tags pivot — morphToMany, sync by id.
            // TCK-633 (D9, reverif-2 fuite 1) — chaque liaison de la copie a pour auteur CELUI QUI
            // DUPLIQUE, jamais l'auteur recopié de la source : la copie est un rattachement neuf,
            // fait par `$actor`. A qui duplique son bien garde sa proposition en attente visible sur
            // la copie ; un tiers (super-admin, staff d'agence) qui le duplique ne la publie pas
            // (`Tag::scopeVisiblesSurUneFiche` : attached_by_id = created_by_id). Les étiquettes
            // approuvées sortent partout, l'auteur de la liaison n'y change rien.
            $tagIds = $source->tags()->pluck('tags.id')
                ->mapWithKeys(fn ($id) => [$id => ['attached_by_id' => $actor->id]])
                ->all();
            if (! empty($tagIds)) {
                $clone->tags()->sync($tagIds);
            }

            if ($copyCollaborators) {
                $partsCopiees = $actor->can('manageCommissionShares', $clone);
                foreach ($source->collaborators as $collab) {
                    // TCK-1478 (P86.05) — la ligne se rejuge comme un ajout fait par `$actor` : un
                    // agent sorti de l'agence, ou un `co_owner` qui n'y est plus bailleur, est écarté
                    // sans erreur (la copie est à l'initiative de l'agence).
                    if (! $this->stillEligible($clone, $collab, $actor)) {
                        continue;
                    }
                    // TCK-2364 (P241.03, ADR-0049 amendé le 2026-10-25) — la ventilation ne suit
                    // la copie que si `$actor` pourrait l'écrire : le bailleur copie les lignes,
                    // sans leur part.
                    $ligne = $collab->only(['user_id', 'role', 'commission_share', 'invited_at', 'metadata']);
                    if (! $partsCopiees) {
                        $ligne['commission_share'] = null;
                    }
                    $clone->collaborators()->create($ligne);
                }

                // TCK-504 (vérification adverse m4) — le clone répond par le même agent que la
                // source : la marque d'agent principal suit la ligne du même titulaire, et
                // `invited_at` recopié garde le repli identique. Écrite par le constructeur de
                // requêtes : le bien est neuf, aucune autre marque ne peut s'y trouver (ADR-0053 §1).
                $marque = $source->collaborators->first(fn (PropertyCollaborator $c) => $c->is_primary === true);
                if ($marque !== null) {
                    DB::table('property_collaborators')
                        ->where('property_id', $clone->id)
                        ->where('user_id', $marque->user_id)
                        ->update(['is_primary' => true]);
                }
            }

            activity('Property')
                ->performedOn($clone)
                ->causedBy($actor)
                ->withProperties([
                    'source_id' => $source->id,
                    'source_reference' => $source->reference_number,
                ])
                ->event('property.duplicated')
                ->log('property.duplicated');

            return $clone;
        });

        // Media copy runs OUTSIDE the transaction: spatie's `copy()` writes
        // files to disk synchronously and triggers conversions; we don't
        // want those side effects rolled back by a DB failure, and we
        // don't want a slow copy to hold a transaction open.
        if ($copyMedia) {
            $fichiers = app(PrivateMediaAccess::class);
            foreach ($source->getMedia('photos') as $media) {
                // TCK-3435 (P289.08) — la copie existe déjà : une photo au fichier perdu est sautée, les autres
                // suivent. Un disque qui ne répond pas lève ici : il n'a rien perdu.
                if (! $fichiers->fichierPresent($media)) {
                    report(new RuntimeException("Bien #{$source->id} : la photo (média #{$media->id}) n'est plus sur le disque « {$media->disk} », la copie #{$clone->id} s'enregistre sans elle."));

                    continue;
                }

                // TCK-539 (D4) — `copy()` recopie les `custom_properties`, donc la trace de
                // filigrane de la source, alors que les conversions du clone sont régénérées NUES.
                // Rien à faire ICI, et c'est délibéré : chaque conversion du clone passe par
                // `ConversionWillStartEvent`, où `ApplyWatermarkOnConversionListener` la retire de
                // la trace AVANT de l'écrire ; et d'ici là elle n'est pas servable, `copy()` ne
                // recopiant pas `generated_conversions`. Un `Arr::except` ici doublait ce retrait
                // sans qu'aucun test puisse le rendre nécessaire (passe adverse 2, C4).
                $media->copy($clone, 'photos');
            }
        }

        // TCK-997 (Q6) — hors transaction, comme les médias : un avis n'annule pas une copie.
        app(TitulaireALaSaisie::class)->annoncer($clone, $actor, 'duplicate');

        return $clone->refresh();
    }

    private function stillEligible(Property $clone, PropertyCollaborator $collab, User $actor): bool
    {
        $rule = new CollaboratorEligibleForProperty($clone, $collab->role?->value, $actor);
        $eligible = true;
        $rule->validate('user_id', $collab->user_id, function () use (&$eligible): void {
            $eligible = false;
        });

        return $eligible;
    }
}
