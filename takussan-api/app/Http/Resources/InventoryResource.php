<?php

namespace App\Http\Resources;

use App\Http\Requests\InventorySignRequest;
use App\Http\Resources\Bases\BaseResource;
use App\Models\Inventory;
use App\Models\User;
use App\Services\Inventory\GestesDeLEtatDesLieux;
use App\Services\Inventory\IdentiteDesPieces;
use App\Services\Inventory\InventoryRetention;
use App\Services\Inventory\InventorySignatureService;
use App\Services\Lease\LandlordSignatory;
use App\Services\Media\PrivateMediaAccess;
use Illuminate\Http\Request;
use Spatie\MediaLibrary\MediaCollections\Models\Media;

class InventoryResource extends BaseResource
{
    private ?User $viewer = null;

    private ?InventorySignatureService $signatures = null;

    /**
     * TCK-596 — `show` seulement : `can_sign_as` se juge pour l'utilisateur courant, par le même
     * prédicat que la signature elle-même. Le front ouvre le canevas à qui l'API laisse signer.
     */
    public function forViewer(?User $viewer, InventorySignatureService $signatures): static
    {
        $this->viewer = $viewer;
        $this->signatures = $signatures;

        return $this;
    }

    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'lease_id' => $this->lease_id,
            'property_id' => $this->property_id,
            'type' => $this->type?->value,
            'conducted_by' => $this->conducted_by,
            'tenant_id' => $this->tenant_id,
            'conducted_at' => $this->iso($this->conducted_at),
            'status' => $this->status?->value,
            'general_condition' => $this->general_condition?->value,
            'rooms' => $this->viewer !== null ? $this->roomsWithEntryThumbnails() : $this->pieces(),
            'notes' => $this->notes,
            // TCK-2646 — pour une sortie, l'entrée signée qu'elle reprend ; et la somme des retenues
            // proposées par ses éléments (nulle pour une entrée).
            'entry_inventory_id' => $this->entry_inventory_id,
            'retention_total' => $this->when(
                array_key_exists('rooms', $this->resource->getAttributes()),
                fn () => InventoryRetention::total($this->type, $this->rooms),
            ),
            'tenant_signed' => (bool) $this->tenant_signed,
            'tenant_signed_at' => $this->iso($this->tenant_signed_at),
            'tenant_signature_hash' => $this->tenant_signature_hash,
            // TCK-2646 (ADR-0098 §5) — la voie de la signature du locataire : `drawn` depuis son compte,
            // `onsite_otp` sur l'appareil du personnel (qui, quel canal, quel numéro masqué). L'IP
            // reste dans l'API.
            'tenant_signature_method' => $this->tenant_signature_method,
            'tenant_signed_via_user_id' => $this->tenant_signed_via_user_id,
            'tenant_otp_channel' => $this->tenant_otp_channel,
            'tenant_otp_destination' => $this->tenant_otp_destination,
            'owner_signed' => (bool) $this->owner_signed,
            'owner_signed_at' => $this->iso($this->owner_signed_at),
            'owner_signature_hash' => $this->owner_signature_hash,
            // TCK-596 — qui a signé pour le bailleur, et pour le compte de qui (nul : lui-même).
            'owner_signed_by_user_id' => $this->owner_signed_by_user_id,
            'owner_signed_on_behalf_of_user_id' => $this->owner_signed_on_behalf_of_user_id,
            // TCK-2913 (ADR-0098, amendement A §5) — la voie de la signature du bailleur, comme celle du
            // locataire : `onsite_otp` quand le personnel l'a recueillie par code. L'IP reste dans l'API.
            'owner_signature_method' => $this->owner_signature_method,
            'owner_signed_via_user_id' => $this->owner_signed_via_user_id,
            'owner_otp_channel' => $this->owner_otp_channel,
            'owner_otp_destination' => $this->owner_otp_destination,
            'signed_at' => $this->iso($this->signed_at),
            // TCK-2913 (amendement B) — l'envoi du PDF aux parties à la seconde signature : quand, et à
            // qui (un id et un nom, sous `show` seulement).
            'pdf_sent_at' => $this->iso($this->pdf_sent_at),
            'pdf_sent_to' => $this->when($this->viewer !== null, fn (): array => $this->pdfSentTo()),
            'traceability_hash' => $this->traceability_hash,
            'room_photos' => $this->whenLoaded('media', fn () => $this->roomPhotos()),
            // P367.01 — ce que le signataire renvoie avec son accord (`expected_version`).
            'content_version' => $this->when(
                $this->viewer !== null && $this->signatures !== null,
                fn () => $this->signatures->versionALire($this->resource),
            ),
            'can_sign_as' => $this->when(
                $this->viewer !== null && $this->signatures !== null,
                fn () => $this->droits(['roles' => $this->canSignAs()])['roles'],
            ),
            // P189.02 (TCK-1869), TCK-3011 (ADR-0139) — chaque geste que l'API accepterait maintenant, policy et
            // état compris : l'écran les jugeait sur le statut (puis sur `update && status`).
            'abilities' => $this->when($this->viewer !== null, fn (): array => $this->droits(app(GestesDeLEtatDesLieux::class)->pour($this->viewer, $this->resource), lecteur: $this->viewer)),
            // TCK-2648 — les parties et les signataires NOMMÉS, sous `show` seulement (chargés par le
            // contrôleur) : un id et un nom, jamais un téléphone ni un e-mail.
            'tenant' => $this->when($this->viewer !== null, fn (): ?array => $this->tenant === null ? null : [
                'id' => (int) $this->tenant->id,
                'full_name' => $this->tenant->full_name,
                'first_name' => $this->tenant->first_name,
            ]),
            'landlord' => $this->when($this->viewer !== null, fn (): ?array => self::personne($this->lease?->landlord)),
            'tenant_signed_via' => $this->when($this->viewer !== null, fn (): ?array => self::personne($this->tenantSignedVia)),
            'owner_signed_by' => $this->when($this->viewer !== null, fn (): ?array => self::personne($this->ownerSignedBy)),
            'owner_signed_on_behalf_of' => $this->when($this->viewer !== null, fn (): ?array => self::personne($this->ownerSignedOnBehalfOf)),
            // TCK-2913 — le membre du personnel qui a recueilli sur place la signature du bailleur.
            'owner_signed_via' => $this->when($this->viewer !== null, fn (): ?array => self::personne($this->ownerSignedVia)),
            // TCK-596 — quand le lecteur signerait POUR LE COMPTE du bailleur, le canevas le dit.
            'sign_on_behalf_of' => $this->when(
                $this->viewer !== null && $this->signatures !== null,
                fn () => $this->signOnBehalfOf(),
            ),
            // TCK-182 — surface human-readable labels when the related models
            // are eager-loaded so the customer UI can render `<bien>` /
            // `<bail.reference>` instead of raw ids.
            'property' => $this->whenLoaded('property', fn () => $this->property ? [
                'id' => $this->property->id,
                'title' => $this->property->title,
                'slug' => $this->property->slug,
                // TCK-4064 (P364.04) — au détail seul : faux, le lien mènerait à une page introuvable.
                ...($this->property->publicPageFlag() !== null ? ['has_public_page' => $this->property->publicPageFlag()] : []),
            ] : null),
            'lease' => $this->whenLoaded('lease', fn () => $this->lease ? [
                'id' => $this->lease->id,
                'reference_number' => $this->lease->reference_number,
            ] : null),
            'created_at' => $this->iso($this->created_at),
        ];
    }

    /**
     * Les rôles que le lecteur peut signer. TCK-2646 — `tenant_onsite` au personnel habilité à
     * recueillir sur son appareil la signature du locataire, tant que celui-ci n'a pas signé et que
     * l'état des lieux se signe encore. Ce n'est pas un rôle de `sign` : c'est `tenant` + `code`.
     *
     * @return list<string>
     */
    private function canSignAs(): array
    {
        // TCK-3011 (ADR-0139) — les rôles qui peuvent signer MAINTENANT : la partie, sur un état des lieux qui
        // se signe et qu'elle n'a pas déjà signé. La fiche n'y ajoute plus le statut.
        $roles = array_values(array_filter(
            InventorySignRequest::ROLES,
            fn (string $role) => GestesDeLEtatDesLieux::resteASigner($this->resource, $role)
                && $this->signatures->canSignAs($this->resource, $this->viewer, $role),
        ));

        if (! $this->tenant_signed
            && GestesDeLEtatDesLieux::signable($this->resource)
            && ! in_array(InventorySignRequest::ROLE_TENANT, $roles, true)
            && $this->signatures->canSignOnsite($this->resource, $this->viewer)) {
            $roles[] = InventorySignatureService::ROLE_TENANT_ONSITE;
        }

        // TCK-2913 (ADR-0098, amendement A) — la même voie pour le bailleur. Le personnel qui signerait
        // POUR SON COMPTE (`landlord`) peut aussi recueillir SA signature : les deux rôles coexistent.
        if (! $this->owner_signed
            && GestesDeLEtatDesLieux::signable($this->resource)
            && $this->signatures->canSignOnsite($this->resource, $this->viewer, InventorySignRequest::ROLE_LANDLORD)
            // TCK-2914 — le code ne peut partir qu'au numéro VÉRIFIÉ du compte du bailleur (même condition
            // que le 422 `landlord_without_phone` de l'envoi) : sans lui, « Lui envoyer un code par SMS »
            // n'est pas offert.
            && $this->landlordHasVerifiedPhone()) {
            $roles[] = InventorySignatureService::ROLE_LANDLORD_ONSITE;
        }

        return $roles;
    }

    /**
     * TCK-2646 — `show` seulement : chaque élément d'une sortie qui désigne une photo de l'entrée
     * (`entry_photo_id`) reçoit sa vignette, en URL signée résolue à la lecture (collection privée,
     * ADR-0029) — jamais stockée. La photo doit appartenir à l'entrée reprise.
     *
     * @return array<int, mixed>|null
     */
    private function roomsWithEntryThumbnails(): ?array
    {
        $rooms = $this->pieces();
        if (! is_array($rooms) || $this->entry_inventory_id === null) {
            return $rooms;
        }

        $ids = [];
        foreach ($rooms as $room) {
            foreach (is_array($room) && is_array($room['elements'] ?? null) ? $room['elements'] : [] as $element) {
                if (is_array($element) && is_int($element['entry_photo_id'] ?? null)) {
                    $ids[] = $element['entry_photo_id'];
                }
            }
        }
        if ($ids === []) {
            return $rooms;
        }

        $access = app(PrivateMediaAccess::class);
        $photos = Media::query()
            ->whereKey(array_values(array_unique($ids)))
            ->where('model_type', (new Inventory)->getMorphClass())
            ->where('model_id', $this->entry_inventory_id)
            ->where('collection_name', 'room_photos')
            ->get()
            ->keyBy('id');

        foreach ($rooms as $r => $room) {
            foreach (is_array($room) && is_array($room['elements'] ?? null) ? $room['elements'] : [] as $e => $element) {
                $photo = is_array($element) && is_int($element['entry_photo_id'] ?? null) ? $photos->get($element['entry_photo_id']) : null;
                if ($photo !== null) {
                    $rooms[$r]['elements'][$e]['entry_thumbnail_url'] = $access->signedConversionUrl($photo, 'preview') ?? $access->signedUrl($photo);
                }
            }
        }

        return $rooms;
    }

    /**
     * TCK-2648 — une personne nommée à un autre compte : son id et son nom (`nameWithoutContact`,
     * jamais l'e-mail), ou `null`.
     *
     * @return array{id: int, full_name: string}|null
     */
    private static function personne(?User $user): ?array
    {
        return $user === null ? null : ['id' => (int) $user->id, 'full_name' => $user->nameWithoutContact()];
    }

    /** TCK-2914 — le compte du bailleur du bail porte-t-il un numéro vérifié (où le code partirait) ? */
    private function landlordHasVerifiedPhone(): bool
    {
        $landlord = $this->lease?->landlord;

        return $landlord !== null && is_string($landlord->phone) && $landlord->phone !== '' && $landlord->phone_verified_at !== null;
    }

    /**
     * TCK-2913 — les comptes avisés de l'envoi du PDF (`pdf_sent_to`, des identifiants), nommés.
     *
     * @return list<array{id: int, full_name: string}>
     */
    private function pdfSentTo(): array
    {
        $ids = array_values(array_filter(is_array($this->pdf_sent_to) ? $this->pdf_sent_to : [], 'is_int'));
        if ($ids === []) {
            return [];
        }

        $users = User::query()->whereKey($ids)->get()->keyBy('id');

        return array_values(array_filter(array_map(fn (int $id): ?array => self::personne($users->get($id)), $ids)));
    }

    /** @return array{id: int, full_name: string}|null */
    private function signOnBehalfOf(): ?array
    {
        $lease = $this->lease;
        if ($lease === null || ! $this->signatures->canSignAs($this->resource, $this->viewer, InventorySignRequest::ROLE_LANDLORD)) {
            return null;
        }

        $landlordId = LandlordSignatory::onBehalfOf($this->viewer, $lease);
        $landlord = $landlordId !== null ? User::query()->find($landlordId) : null;

        return $landlord !== null ? ['id' => (int) $landlord->id, 'full_name' => $landlord->getFullNameAttribute()] : null;
    }

    /**
     * Les photos de pièces groupées dans l'ordre des pièces de l'état des lieux, chacune par URL
     * signée (collection privée, ADR-0029). Une photo dont la pièce a disparu de `rooms` reste
     * visible, dans un groupe à part, plutôt que de devenir invisible et indélébile.
     *
     * TCK-2088 (P180.02) — `preview_url` sert la `preview` (600 px) à la grille, `url` l'original au
     * clic ; tant que la file n'a pas produit la `preview`, `preview_url` est l'original.
     *
     * TCK-3812 — par identifiant de pièce : la photo d'une pièce ou d'un élément renommés sort sous le nom
     * d'aujourd'hui. `room_id` est nul pour le groupe d'une pièce disparue, qui garde le nom de la photo.
     *
     * @return list<array{room_id: ?string, room_name: string, photos: list<array<string, mixed>>}>
     */
    private function roomPhotos(): array
    {
        $access = app(PrivateMediaAccess::class);
        $rooms = IdentiteDesPieces::completer($this->rooms);
        $groups = [];
        foreach ($rooms as $room) {
            if (is_array($room) && is_string($room['name'] ?? null)) {
                $groups[$room['id']] = ['room_id' => $room['id'], 'room_name' => $room['name'], 'photos' => []];
            }
        }

        foreach ($this->media->where('collection_name', 'room_photos')->sortBy('id') as $media) {
            [$room, $element] = IdentiteDesPieces::deLaPhoto($rooms, $media);
            $name = (string) ($room['name'] ?? $media->getCustomProperty('room_name'));
            $cle = $room['id'] ?? "\0".$name;
            $groups[$cle] ??= ['room_id' => null, 'room_name' => $name, 'photos' => []];
            $url = $access->signedUrl($media);
            $groups[$cle]['photos'][] = [
                'id' => (int) $media->id,
                'url' => $url,
                'preview_url' => $access->signedConversionUrl($media, 'preview') ?? $url,
                'room_name' => $name,
                // TCK-2646 — l'élément photographié, nul pour une vue de la pièce.
                'element_label' => $element['label'] ?? $media->getCustomProperty('element_label'),
                'element_id' => $element['id'] ?? $media->getCustomProperty('element_id'),
            ];
        }

        return array_values($groups);
    }

    /**
     * Les pièces, avec leur identifiant : celui qu'elles portent, ou celui déduit du nom (rien n'est écrit).
     *
     * @return array<int, mixed>|null
     */
    private function pieces(): ?array
    {
        return is_array($this->rooms) ? IdentiteDesPieces::completer($this->rooms) : $this->rooms;
    }
}
