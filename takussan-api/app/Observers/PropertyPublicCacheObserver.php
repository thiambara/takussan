<?php

namespace App\Observers;

use App\Jobs\Property\RevalidatePublicPropertyPage;
use App\Models\Address;
use App\Models\Property;
use App\Models\PropertyCollaborator;
use WeakMap;

/**
 * TCK-598 (contrainte 6, ADR-0052 §2) — invalide les données en cache de la fiche publique quand
 * ce que la fiche sert change.
 *
 * ⚠ **Classe DISTINCTE de `PropertyObserver`**, enregistrée à côté de lui : celui-là appartient à
 * d'autres tickets (modération, similaires). Celle-ci ne fait qu'une chose.
 *
 * Le déclencheur est « une colonne a changé » — moins une liste d'EXCLUSIONS, et non une liste de
 * champs servis : une liste de champs servis oublierait le prochain champ ajouté à la fiche, une
 * liste d'exclusions ne peut qu'invalider trop. Exclus : les compteurs, que la fiche peut montrer en
 * retard (contrainte 4), et `updated_at`, qui n'est pas affiché.
 *
 * Une vue n'invalide rien, et pas parce qu'elle est exclue : elle ne passe pas par Éloquent
 * (`PropertyViewCounter`, `toBase()`), donc aucun événement ne part.
 *
 * Ce que l'appel signé ne porte pas — photos, étiquettes, avis, documents, agence — attend la
 * revalidation temporelle du front (300 s).
 *
 * TCK-504 — un changement de CONTACT qui passe par une LIGNE DE COLLABORATION ne l'attend plus :
 * une ligne créée, supprimée, ou dont le rôle, le titulaire, la date d'invitation ou la marque de
 * principal change peut changer qui répond pour le bien (`primary_contact`), par la marque ou par le
 * repli. La désignation elle-même écrit par le constructeur de requêtes et invalide de son côté
 * (`PrimaryAgentDesignator`), une fois.
 *
 * ⚠ Un changement de contact qui passe par l'ÉLIGIBILITÉ l'attend encore : compte du principal
 * bloqué ou supprimé, profil d'agent suspendu ou retiré, sortie de l'agence. Rien de tout cela
 * n'écrit de ligne de collaboration, et le contact public passe au repli sans invalider la fiche —
 * jusqu'à 300 s (vérification adverse m6, ADR-0053 « Conséquences »).
 *
 * TCK-3296 (P256.04) — le déclencheur est large, ce qui suffit pour vider un cache ; IndexNow, lui,
 * est un tiers, et le slug porte le titre. Le job reçoit donc à part les seuls slugs que le public
 * voit après l'écriture, ou voyait juste avant ({@see Property::isOnline()}).
 */
class PropertyPublicCacheObserver
{
    /** @var list<string> */
    public const COLONNES_SANS_EFFET = ['views_count', 'favorites_count', 'updated_at'];

    /** @var WeakMap<Property, bool>|null les biens en ligne avant l'écriture en cours */
    private static ?WeakMap $enLigneAvant = null;

    /**
     * L'état d'AVANT, lu en base. Ici et non dans `saving` : `PropertyObserver::updating`, qui passe
     * avant, peut lui-même retirer le bien du public (réécriture modérée). Un bien déjà noté le
     * reste : une écriture imbriquée ne doit pas effacer la sortie de celle qui l'entoure.
     */
    public function updating(Property $property): void
    {
        if ($property->isDirty([...Property::COLONNES_DE_LA_MISE_EN_LIGNE, 'slug'])) {
            $this->noter($property);
        }
    }

    public function deleting(Property $property): void
    {
        $this->noter($property);
    }

    private function noter(Property $property): void
    {
        self::$enLigneAvant ??= new WeakMap;
        if ($property->isOnline()) {
            self::$enLigneAvant[$property] = true;
        }
    }

    private function etaitEnLigne(Property $property): bool
    {
        $etait = self::$enLigneAvant[$property] ?? false;
        if ($etait) {
            unset(self::$enLigneAvant[$property]);
        }

        return $etait;
    }

    public function updated(Property $property): void
    {
        $etaitEnLigne = $this->etaitEnLigne($property);
        $changees = array_diff(array_keys($property->getChanges()), self::COLONNES_SANS_EFFET);
        if ($changees === []) {
            return;
        }

        $slugs = [(string) $property->slug];
        // Le slug a changé : l'ANCIEN aussi, sinon son entrée resservirait l'ancienne fiche.
        if ($property->wasChanged('slug') && filled($property->getOriginal('slug'))) {
            $slugs[] = (string) $property->getOriginal('slug');
        }

        // Le slug d'avant n'est public que si le bien l'était AVANT, le nouveau que s'il l'est APRÈS.
        $this->invalider($slugs, [
            ...($property->isOnline() ? [(string) $property->slug] : []),
            ...($etaitEnLigne ? [(string) $property->getOriginal('slug')] : []),
        ]);
    }

    public function deleted(Property $property): void
    {
        $slugs = [(string) $property->slug];
        $this->invalider($slugs, $this->etaitEnLigne($property) ? $slugs : []);
    }

    public function restored(Property $property): void
    {
        $slugs = [(string) $property->slug];
        $this->invalider($slugs, $property->isOnline() ? $slugs : []);
    }

    /** L'adresse d'un bien est servie par la fiche (`location`), mais vit sur son propre modèle. */
    public function adresseModifiee(Address $address): void
    {
        if ($address->addressable_type !== Property::class) {
            return;
        }

        $slug = Property::withTrashed()->whereKey($address->addressable_id)->value('slug');
        if (is_string($slug) && $slug !== '') {
            $this->invalider([$slug], $this->enLigneParmi([$address->addressable_id]));
        }
    }

    /** @var list<string> les colonnes d'une collaboration qui décident du contact principal */
    public const COLONNES_DU_CONTACT = ['role', 'user_id', 'invited_at', 'is_primary', 'property_id'];

    /**
     * TCK-504 — une collaboration créée ou supprimée (`$modifiee = false`), ou modifiée sur une
     * colonne qui décide du contact. ⚠ `wasRecentlyCreated` ne distingue pas une création d'une
     * modification ultérieure de la même instance : d'où un évènement par cas, pas `saved`.
     */
    public function collaborationModifiee(PropertyCollaborator $collaborator, bool $modifiee = false): void
    {
        if ($modifiee && ! $collaborator->wasChanged(self::COLONNES_DU_CONTACT)) {
            return;
        }

        $ids = array_values(array_unique(array_filter([
            $collaborator->property_id,
            $collaborator->wasChanged('property_id') ? $collaborator->getOriginal('property_id') : null,
        ])));
        $slugs = Property::withTrashed()->whereKey($ids)->pluck('slug')->filter()->map(fn ($s) => (string) $s)->all();

        $this->invalider(array_values($slugs), $this->enLigneParmi($ids));
    }

    /**
     * @param  list<int|string>  $ids
     * @return list<string> les slugs de ces biens que le public voit
     */
    private function enLigneParmi(array $ids): array
    {
        return Property::query()->public()->whereKey($ids)->pluck('slug')->map(fn ($s) => (string) $s)->all();
    }

    /**
     * @param  list<string>  $slugs
     * @param  list<string>  $slugsPublics  ceux à notifier à IndexNow
     */
    private function invalider(array $slugs, array $slugsPublics): void
    {
        $slugs = $this->sansVide($slugs);
        if ($slugs !== []) {
            RevalidatePublicPropertyPage::dispatch($slugs, $this->sansVide($slugsPublics));
        }
    }

    /**
     * @param  list<string>  $slugs
     * @return list<string>
     */
    private function sansVide(array $slugs): array
    {
        return array_values(array_unique(array_filter($slugs, fn (string $s) => $s !== '')));
    }
}
