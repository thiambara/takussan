<?php

namespace App\Services\Property;

use App\Models\Enums\FormerAccountPhone;
use App\Models\PropertyContact;
use App\Models\User;
use App\Support\CanonicalPhone;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\DB;

/**
 * TCK-3328 (P278.06) — les contacts sur place d'un bien suivent le numéro de son titulaire quand celui-ci en change.
 *
 * Un bien publié par le radar porte le numéro de l'annonceur deux fois : sur son compte, et en contact sur place, qu'il
 * n'a pas saisi. Quitter ce numéro ne le retirait donc pas de l'annonce. La règle (décision du porteur) :
 *
 *  - bien né du radar (`metadata.radar_listing_id`) : l'ancien cesse d'être servi aussitôt, et le contact prend le
 *    nouveau dès qu'il est VÉRIFIÉ ;
 *  - contact saisi à la main : rien ne s'écrit seul. Il reste servi, et le profil propose de le remplacer.
 *
 * Appelée par `User::booted()`, quel que soit l'écrivain du numéro. Seuls les biens dont le compte est le TITULAIRE
 * (`user_id`) sont concernés : porter puis quitter le numéro d'autrui ne touche pas à ses annonces.
 */
final class FormerAccountPhoneContacts
{
    /** Après une écriture qui change le numéro ou sa vérification ; `$ancien` est le numéro d'avant l'écriture. */
    public function follow(User $user, ?string $ancien): void
    {
        $nouveau = self::canonique($user->phone);
        $quitte = self::canonique($ancien);

        if ($quitte !== $nouveau) {
            if ($quitte !== null) {
                $this->portant($user, $quitte)->fromRadar()->update(['former_account_phone' => FormerAccountPhone::Suspended->value]);
                $this->portant($user, $quitte)->fromRadar(false)->update(['former_account_phone' => FormerAccountPhone::Proposed->value]);
            }
            // Revenir au numéro d'un contact marqué : ce n'est plus un ancien numéro.
            if ($nouveau !== null) {
                $this->portant($user, $nouveau)->update(['former_account_phone' => null]);
            }
        }

        if ($user->numeroPrincipalPublic() !== null) {
            $this->marques($user, FormerAccountPhone::Suspended)->update($this->auNumeroDe($user));
        }
    }

    /** @return Collection<int, PropertyContact> les contacts dont le remplacement est proposé, parmi les biens que le titulaire peut encore modifier */
    public function proposed(User $user): Collection
    {
        return $this->marques($user, FormerAccountPhone::Proposed)
            ->with('property')
            ->orderBy('property_id')->orderBy('position')->orderBy('id')
            ->get()
            ->filter(fn (PropertyContact $contact): bool => $contact->property !== null && $user->can('update', $contact->property))
            ->values();
    }

    /** Le titulaire accepte : ces contacts prennent son numéro, vérifié (422 sinon). */
    public function replace(User $user): void
    {
        abort_code_if($user->numeroPrincipalPublic() === null, 422, 'property_contact.phone_unverified');

        DB::transaction(fn () => $this->parmi($this->proposed($user))->update($this->auNumeroDe($user)));
    }

    /** Le titulaire garde ces contacts tels quels : la proposition ne revient pas. */
    public function keep(User $user): void
    {
        $this->parmi($this->proposed($user))->update(['former_account_phone' => null]);
    }

    /** @return array{phone: string, has_whatsapp: bool, former_account_phone: null} la réponse WhatsApp suit le numéro */
    private function auNumeroDe(User $user): array
    {
        return ['phone' => (string) $user->numeroPrincipalPublic(), 'has_whatsapp' => $user->principalPublicSurWhatsApp(), 'former_account_phone' => null];
    }

    /** @return Builder<PropertyContact> */
    private function portant(User $user, string $canonique): Builder
    {
        return $this->siens($user)->whereRaw(CanonicalPhone::sql('phone').' = ?', [$canonique]);
    }

    /** @return Builder<PropertyContact> */
    private function marques(User $user, FormerAccountPhone $marque): Builder
    {
        return $this->siens($user)->where('former_account_phone', $marque->value);
    }

    /** @return Builder<PropertyContact> */
    private function siens(User $user): Builder
    {
        return PropertyContact::query()->whereHas('property', fn (Builder $q) => $q->where('user_id', $user->getKey()));
    }

    /**
     * @param  Collection<int, PropertyContact>  $contacts
     * @return Builder<PropertyContact>
     */
    private function parmi(Collection $contacts): Builder
    {
        return PropertyContact::query()->whereKey($contacts->modelKeys());
    }

    private static function canonique(?string $numero): ?string
    {
        return $numero === null || $numero === '' ? null : CanonicalPhone::fold($numero);
    }
}
