<?php

namespace App\Services\Model;

use App\Domain\Notifications\NotificationCode;
use App\Domain\Notifications\NotificationTarget;
use App\Http\Requests\InventorySignRequest;
use App\Http\Requests\InventoryStoreRequest;
use App\Models\Customer;
use App\Models\Enums\InventoryStatus;
use App\Models\Enums\InventoryType;
use App\Models\Inventory;
use App\Models\Lease;
use App\Models\Property;
use App\Models\User;
use App\Services\Inventory\DestinatairesDeLEtatDesLieux;
use App\Services\Inventory\GestesDeLEtatDesLieux;
use App\Services\Inventory\IdentiteDesPieces;
use App\Services\Inventory\InventoryExitPrefill;
use App\Services\Inventory\InventorySignatureService;
use App\Services\Inventory\PhotosDeLEtatDesLieux;
use App\Services\Membership\MembershipCapabilityResolver;
use App\Services\Messaging\FilDeLObjet;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Spatie\MediaLibrary\MediaCollections\Models\Media;
use Symfony\Component\HttpFoundation\Response as SymfonyResponse;

class InventoryService
{
    /** L'événement du journal d'un retour en brouillon (`admin.audit.events.inventory_returned_to_draft`). */
    public const EVENT_RETURNED_TO_DRAFT = 'inventory_returned_to_draft';

    public function __construct(private readonly InventoryExitPrefill $prefill) {}

    /**
     * TCK-2646 — une sortie reprend l'entrée signée du bail (`from_inventory_id`, à défaut la
     * dernière) : ses pièces quand le client n'en envoie pas, et dans tous les cas les états d'entrée
     * de chaque élément. La copie se fait ici, à la création seulement.
     *
     * Sous le verrou du bien puis du bail (TCK-2764 r1) : un état des lieux ne naît pas sur un brouillon
     * qu'un abandon concurrent vient de supprimer.
     *
     * @param  array<string,mixed>  $data
     */
    public function create(Lease $lease, User $user, array $data): Inventory
    {
        return DB::transaction(function () use ($lease, $user, $data): Inventory {
            // TCK-2764 r1 — le bien puis le bail, comme l'abandon d'un brouillon (`LeaseService::abandonDraft()`),
            // qui refuse un bail portant un état des lieux : de deux ordres concurrents, le second relit la ligne.
            // Un brouillon abandonné entre-temps n'est plus trouvé (404) : aucun état des lieux sans bail.
            $lease = LeaseService::verrouillerLeBienPuisLeBail($lease);

            $tenant = Customer::find($lease->tenant_id);
            abort_code_if($tenant === null, 422, 'inventory.tenant_not_found');

            $entry = $data['type'] === InventoryType::MoveOut->value
                ? $this->prefill->entryFor($lease, isset($data['from_inventory_id']) ? (int) $data['from_inventory_id'] : null)
                : null;
            $rooms = $data['rooms'] ?? ($entry !== null ? $this->prefill->roomsFrom($entry) : null);
            $condition = $data['general_condition'] ?? $entry?->general_condition?->value;
            // Une sortie sans entrée signée démarre comme avant : pièces et état général exigés.
            $missing = array_filter(['rooms' => $rooms === null || $rooms === [], 'general_condition' => $condition === null]);
            if ($missing !== []) {
                throw ValidationException::withMessages(array_map(
                    fn (string $field): string => __('validation.required', ['attribute' => str_replace('_', ' ', $field)]),
                    array_combine(array_keys($missing), array_keys($missing)),
                ));
            }

            // TCK-3812 — les identifiants : ceux de l'entrée pour les pièces qu'elle a déjà, neufs sinon.
            $rooms = IdentiteDesPieces::poser($rooms, $entry?->rooms);

            return Inventory::create([
                'lease_id' => $lease->id,
                'property_id' => $lease->property_id,
                'type' => $data['type'],
                'conducted_by' => $user->id,
                'tenant_id' => $tenant->id,
                'entry_inventory_id' => $entry?->id,
                'conducted_at' => $data['conducted_at'] ?? now(),
                'status' => InventoryStatus::Draft->value,
                'general_condition' => $condition,
                'rooms' => $entry !== null ? $this->prefill->attach($rooms, $entry) : $rooms,
                'notes' => $data['notes'] ?? null,
            ]);
        });
    }

    /**
     * @param  array<string,mixed>  $data
     * @param  array<string,bool>  $presentKeys  Keys that were present in the request (so null can be preserved as an intentional clear).
     */
    public function update(Inventory $inventory, array $data, array $presentKeys): Inventory
    {
        return $this->underLock($inventory, function (Inventory $locked) use ($data, $presentKeys): Inventory {
            self::assertDraft($locked);

            if (isset($data['rooms']) && is_array($data['rooms'])) {
                $data['rooms'] = IdentiteDesPieces::poser($data['rooms'], $locked->rooms);
            } elseif (isset($data['touched_rooms']) || isset($data['removed_room_ids'])) {
                $data['rooms'] = self::appliquerLaDifference($locked->rooms, $data['touched_rooms'] ?? [], $data['removed_room_ids'] ?? []);
            }
            unset($data['touched_rooms'], $data['removed_room_ids']);

            // TCK-2646 — les états d'entrée d'une sortie sont reposés par le serveur à chaque
            // écriture des pièces : un `PATCH` ne les change pas, ne les retire pas.
            if (isset($data['rooms']) && is_array($data['rooms']) && $locked->type === InventoryType::MoveOut) {
                $data['rooms'] = $this->prefill->attach($data['rooms'], $locked->entryInventory);
            }

            $locked->update(array_filter(
                $data,
                fn ($v, $k) => $v !== null || ! empty($presentKeys[$k]),
                ARRAY_FILTER_USE_BOTH
            ));

            return $locked->refresh();
        });
    }

    /**
     * TCK-3864 (P330.01, ADR-0153 § 1) — la différence, posée sur les pièces relues sous verrou : une pièce touchée
     * prend la place de la sienne, ou s'ajoute à la fin ; une pièce que personne ne désigne reste telle quelle.
     *
     * @param  array<int, mixed>|null  $actuelles
     * @param  array<int, mixed>  $touchees
     * @param  array<int, string>  $retirees
     * @return list<mixed>
     */
    private static function appliquerLaDifference(?array $actuelles, array $touchees, array $retirees): array
    {
        $actuelles = IdentiteDesPieces::completer($actuelles);
        $touchees = array_column(IdentiteDesPieces::poser($touchees, $actuelles), null, 'id');

        $pieces = [];
        foreach ($actuelles as $piece) {
            $id = $piece['id'] ?? '';
            if (! in_array($id, $retirees, true)) {
                $pieces[] = $touchees[$id] ?? $piece;
                unset($touchees[$id]);
            }
        }
        $pieces = [...$pieces, ...array_values($touchees)];

        // Les bornes de la liste entière, que la requête ne peut pas juger : elles portent sur les pièces des deux.
        if ($pieces === []) {
            throw ValidationException::withMessages(['removed_room_ids' => __('validation.min.array', ['attribute' => 'rooms', 'min' => 1])]);
        }
        if (count($pieces) > InventoryStoreRequest::MAX_ROOMS) {
            throw ValidationException::withMessages(['touched_rooms' => __('validation.max.array', ['attribute' => 'rooms', 'max' => InventoryStoreRequest::MAX_ROOMS])]);
        }

        return $pieces;
    }

    /** TCK-3745 (P321.03) — chaque partie qui doit signer l'apprend aussi hors du fil, sauf `$acteur`. */
    public function submit(Inventory $inventory, User $acteur): Inventory
    {
        $soumis = $this->underLock($inventory, function (Inventory $locked): Inventory {
            abort_code_unless(
                GestesDeLEtatDesLieux::brouillon($locked),
                422,
                'inventory.not_draft_submit'
            );
            // TCK-2647 — un brouillon peut garder des éléments sans état ; on ne signe pas un constat
            // incomplet : chaque élément doit être qualifié avant la soumission.
            abort_code_if(self::aDesElementsNonQualifies($locked->rooms), 422, 'inventory.unqualified_elements');
            // TCK-3553 (ADR-0098, amendement du 2026-12-24 § 1) — une photo perdue se dit ici, tant qu'elle se remplace.
            app(PhotosDeLEtatDesLieux::class)->empreintes($locked);

            // TCK-3812 — encore un brouillon : un état des lieux d'avant reçoit ici ses identifiants, plus après.
            // TCK-4092 (P392.04) — « réalisé le 30 », « signé le 27 » : une date prévue d'avance devient celle de l'envoi.
            if ($locked->conducted_at?->isFuture()) {
                $locked->conducted_at = now();
            }
            $locked->update(['status' => InventoryStatus::PendingSignature, 'rooms' => IdentiteDesPieces::completer($locked->rooms)]);

            // TCK-2961 (ADR-0128 § 3) — l'état des lieux attend ses signatures, dans la salle du bail,
            // après le COMMIT ; le geste (signer) attend chaque partie dont la signature manque.
            // Relu une fois, après le COMMIT (la signature se juge sur la ligne écrite).
            $signatures = app(InventorySignatureService::class);
            $inventaire = null;
            app(FilDeLObjet::class)->parler($locked, 'inventory.awaiting_signature', [
                'type' => $locked->type?->value,
            ], function (User $partie) use ($locked, $signatures, &$inventaire): bool {
                $inventaire ??= Inventory::query()->with('lease.tenant')->find($locked->getKey());

                // TCK-2967 — le prédicat, écrit une fois (aussi celui de `inventory.signed_by_party`).
                return $inventaire !== null && $signatures->doitEncoreSigner($inventaire, $partie);
            });

            return $locked->refresh();
        });

        app(InventorySignatureService::class)->demanderLesSignatures($soumis, $acteur);

        return $soumis;
    }

    /**
     * TCK-3553 (ADR-0098, amendement du 2026-12-24 § 2) — tant que les deux parties n'ont pas signé, l'état des lieux
     * redevient un brouillon : la signature posée est effacée, son signataire averti, et le journal garde l'auteur du
     * geste et la signature retirée (qui, quand, par quelle voie, son empreinte — jamais le tracé ni le numéro).
     */
    public function returnToDraft(Inventory $inventory, User $acteur): Inventory
    {
        $signataires = [];
        $brouillon = $this->underLock($inventory, function (Inventory $locked) use ($acteur, &$signataires): Inventory {
            abort_code_unless(GestesDeLEtatDesLieux::remettableEnBrouillon($locked), 409, 'inventory.cannot_return_to_draft');

            $retirees = self::signaturesPosees($locked);
            $signataires = array_filter(array_column($retirees, 'signer_id'));

            $locked->update([
                ...array_fill_keys(Inventory::COLONNES_DES_SIGNATURES, null),
                'tenant_signed' => false,
                'owner_signed' => false,
                'status' => InventoryStatus::Draft,
            ]);

            activity()
                ->performedOn($locked)
                ->causedBy($acteur)
                ->withProperties(['removed_signatures' => $retirees])
                ->event(self::EVENT_RETURNED_TO_DRAFT)
                ->log(self::EVENT_RETURNED_TO_DRAFT);

            // Dans la salle du bail : plus personne n'est attendu tant que l'état des lieux n'est pas soumis de nouveau.
            app(FilDeLObjet::class)->parler($locked, 'inventory.returned_to_draft', ['type' => $locked->type?->value]);

            return $locked->refresh();
        });

        $this->avertirLesSignataires($brouillon, $signataires, $acteur);

        return $brouillon;
    }

    /** @return list<array{party: string, signer_id: ?int, signed_at: ?string, method: ?string, sha256: ?string}> */
    private static function signaturesPosees(Inventory $inventory): array
    {
        $posees = [];
        if ($inventory->tenant_signed) {
            $posees[] = [
                'party' => InventorySignRequest::ROLE_TENANT,
                'signer_id' => $inventory->lease?->tenant?->user_id,
                'signed_at' => $inventory->tenant_signed_at?->toIso8601String(),
                'method' => $inventory->tenant_signature_method,
                'sha256' => $inventory->tenant_signature_hash,
            ];
        }
        if ($inventory->owner_signed) {
            $posees[] = [
                'party' => InventorySignRequest::ROLE_LANDLORD,
                'signer_id' => $inventory->owner_signed_by_user_id,
                'signed_at' => $inventory->owner_signed_at?->toIso8601String(),
                'method' => $inventory->owner_signature_method,
                'sha256' => $inventory->owner_signature_hash,
            ];
        }

        return $posees;
    }

    /**
     * Qui a signé l'apprend, sauf l'auteur du geste lui-même.
     *
     * @param  array<int, int>  $signataires
     */
    private function avertirLesSignataires(Inventory $inventory, array $signataires, User $acteur): void
    {
        $lease = $inventory->lease;
        $params = [
            'reference' => (string) ($lease?->reference_number ?? $inventory->lease_id),
            'property' => (string) (Property::withTrashed()->find($inventory->property_id)?->title ?? ''),
        ];
        foreach (User::query()->whereKey(array_diff($signataires, [$acteur->id]))->get() as $signataire) {
            // Un membre du personnel a signé pour le compte du bailleur : parti de l'agence, il n'en apprend plus rien.
            $partie = in_array((int) $signataire->id, [(int) $lease?->landlord_id, (int) $lease?->tenant?->user_id], true);
            if ($partie || ($lease?->agency_id !== null && app(MembershipCapabilityResolver::class)->isStaffAt($signataire, (int) $lease->agency_id))) {
                app(NotificationService::class)->send($signataire, NotificationCode::InventorySignatureWithdrawn, $params, NotificationTarget::of('inventory', (int) $inventory->id));
            }
        }
    }

    /**
     * TCK-2647 — un élément dont l'état est nul ou absent (`rooms.*.elements.*.state`).
     *
     * @param  array<int, mixed>|null  $rooms
     */
    private static function aDesElementsNonQualifies(?array $rooms): bool
    {
        foreach ($rooms ?? [] as $room) {
            foreach (is_array($room) && is_array($room['elements'] ?? null) ? $room['elements'] : [] as $element) {
                if (is_array($element) && ($element['state'] ?? null) === null) {
                    return true;
                }
            }
        }

        return false;
    }

    /**
     * TCK-3741 (P321.01) — l'autre partie et l'agence apprennent la contestation, une fois écrite, sauf `$acteur` ; sans
     * le motif, un texte libre sur une personne que seule la fiche montre.
     */
    public function dispute(Inventory $inventory, string $reason, User $acteur): Inventory
    {
        $conteste = $this->underLock($inventory, function (Inventory $locked) use ($reason): Inventory {
            abort_code_unless(
                GestesDeLEtatDesLieux::contestable($locked),
                422,
                'inventory.cannot_dispute'
            );

            $locked->update([
                'status' => InventoryStatus::Disputed,
                'notes' => trim(($locked->notes ? $locked->notes."\n\n" : '').'[Dispute] '.$reason),
            ]);

            // TCK-3743 (P321.02) — dans la salle du bail : un état des lieux contesté n'attend plus de signature.
            app(FilDeLObjet::class)->parler($locked, 'inventory.disputed', ['type' => $locked->type?->value]);

            return $locked->refresh();
        });

        // P374.05 (TCK-4074) — les deux parties peuvent contester, et elles seules (`InventoryPolicy::dispute`) : l'avis dit laquelle.
        $locataire = $conteste->tenant?->user_id;
        $partie = $locataire !== null && (int) $locataire === (int) $acteur->id ? 'tenant' : 'landlord';

        app(DestinatairesDeLEtatDesLieux::class)->avertir(
            $conteste,
            NotificationCode::InventoryDisputed,
            DestinatairesDeLEtatDesLieux::parties($conteste)
                ->concat(DestinatairesDeLEtatDesLieux::agence($conteste))
                ->unique('id')
                ->reject(fn (User $user): bool => $user->is($acteur)),
            [NotificationCode::AUTEUR => $partie],
        );

        return $conteste;
    }

    /**
     * TCK-596 — les photos d'une pièce, en brouillon seulement : le PDF est recomposé au
     * téléchargement, une photo ajoutée après signature changerait le document signé.
     *
     * TCK-3812 — la pièce et l'élément se désignent par identifiant (`room_id`, `element_id`), à défaut par nom
     * (`room_name`, `element_label`) ; la photo garde les deux. Relus sous verrou : une pièce retirée depuis la
     * validation ne reçoit pas la photo (422, comme une pièce inconnue).
     *
     * @param  list<UploadedFile>  $photos
     * @param  array{room_id?: ?string, room_name?: ?string, element_id?: ?string, element_label?: ?string}  $cible
     */
    public function addRoomPhotos(Inventory $inventory, array $photos, array $cible): Inventory
    {
        return $this->underLock($inventory, function (Inventory $locked) use ($photos, $cible): Inventory {
            self::assertDraft($locked);

            $room = IdentiteDesPieces::trouver(IdentiteDesPieces::completer($locked->rooms), $cible['room_id'] ?? null, isset($cible['room_id']) ? null : ($cible['room_name'] ?? null));
            if ($room === null) {
                throw ValidationException::withMessages(['room_id' => __('validation.in', ['attribute' => 'room id'])]);
            }
            // TCK-2646 — la photo d'un élément de la pièce, sinon de la pièce.
            $element = IdentiteDesPieces::trouver($room['elements'] ?? [], $cible['element_id'] ?? null, isset($cible['element_id']) ? null : ($cible['element_label'] ?? null), 'label');

            foreach ($photos as $photo) {
                $locked->addMedia($photo)
                    ->withCustomProperties(array_filter([
                        'room_name' => $room['name'],
                        'room_id' => $room['id'],
                        'element_label' => $element['label'] ?? null,
                        'element_id' => $element['id'] ?? null,
                    ], fn ($v) => $v !== null))
                    ->toMediaCollection('room_photos');
            }

            return $locked;
        });
    }

    public function removeRoomPhoto(Inventory $inventory, Media $photo): void
    {
        $this->underLock($inventory, function (Inventory $locked) use ($photo): void {
            self::assertDraft($locked);

            $photo->delete();
        });
    }

    /**
     * P211.05 (TCK-2109) — chaque geste relit la ligne sous verrou dans une transaction et juge
     * le statut sur elle, comme `InventorySignatureService::sign`, qui prend le même verrou.
     * Jugé sur le modèle lié, un geste parti d'un brouillon resté en mémoire changeait le contenu
     * d'un état des lieux qu'une partie venait de signer.
     *
     * @template T
     *
     * @param  callable(Inventory): T  $geste
     * @return T
     */
    private function underLock(Inventory $inventory, callable $geste): mixed
    {
        return DB::transaction(function () use ($inventory, $geste): mixed {
            /** @var Inventory $locked */
            $locked = Inventory::query()->whereKey($inventory->getKey())->lockForUpdate()->firstOrFail();

            return $geste($locked);
        });
    }

    /**
     * 409 si l'état des lieux est signé, 422 s'il n'est plus un brouillon — la garde d'`update` et des
     * photos. TCK-3011 — la seule : le contrôleur l'appelle aussi, avant la validation, sur le modèle lié
     * (le refus d'un écran périmé prime sur les erreurs de champ) ; l'écriture la rejuge ici sous verrou.
     */
    public static function assertDraft(Inventory $inventory): void
    {
        if ($inventory->status === InventoryStatus::Signed) {
            abort_code(SymfonyResponse::HTTP_CONFLICT, 'inventory.signed_locked');
        }

        abort_code_unless(GestesDeLEtatDesLieux::brouillon($inventory), 422, 'inventory.not_draft');
    }
}
