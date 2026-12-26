<?php

namespace App\Services\Property;

use App\Domain\Notifications\NotificationCode;
use App\Domain\Notifications\NotificationTarget;
use App\Exceptions\ApiError;
use App\Models\Enums\LeaseStatus;
use App\Models\Lease;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\User;
use App\Services\Membership\AdminsDeLAgence;
use App\Services\Model\NotificationService;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Spatie\Activitylog\Models\Activity;

/**
 * TCK-999 (P15.06, Q5) et TCK-1000 (Q2) — ADR-0036, amendement du 2026-10-19, « ce que le transfert
 * entraîne » : la SEULE implémentation des voies 2 (`invitation_accepted`) et 3 (`manual`), qui
 * réécrivent `properties.user_id` après la création.
 *
 *  - jamais depuis un bailleur : un bien tenu par un bailleur de son agence ne change pas de
 *    titulaire (`property.owner_transfer_forbidden`) ;
 *    Gardé par l'agence (`held_by_agency`, TCK-3982), il n'a pas de bailleur : il passe, et la marque s'efface,
 *    sur lui et sur les baux qui le suivent ;
 *  - vers un bailleur ACTIF de l'agence du bien, membre du personnel ou non (la règle de `owner_id` à la
 *    saisie, {@see TitulaireALaSaisie::bailleurActif()}) ;
 *  - un lot sous le bien d'un bailleur ne passe qu'à ce bailleur (Q4, `property.parent_owner_mismatch`) ;
 *  - les baux `draft` dont l'ancien titulaire est le bailleur le suivent ; les autres baux, leurs
 *    paiements et les reversements émis ne bougent pas ;
 *  - journal `owner_transferred`, journal du modèle coupé (ADR-0059 § 4) : la réparation
 *    `properties:repair-reassigned-owners` ne relit que les `updated` qui changent `user_id`, et
 *    déferait le transfert ;
 *  - le bailleur est prévenu après le commit (`property.assigned_to_owner`, Q6).
 */
final class PropertyOwnerTransfer
{
    public const VOIE_MANUELLE = 'manual';

    public const VOIE_INVITATION = 'invitation_accepted';

    public const EVENT = 'owner_transferred';

    /** TCK-3984 — le bien reste à l'agence alors que son titulaire en devient bailleur. */
    public const EVENT_GARDE = 'kept_by_agency';

    /** TCK-3986 — le bien lié n'a pas pu passer au bailleur qui vient d'accepter ; `reason` porte le code du refus. */
    public const EVENT_REFUSE = 'owner_transfer_refused';

    public function __construct(private readonly TitulaireALaSaisie $titulaires) {}

    /**
     * Le code du refus, ou `null` si `$bien` peut passer à `$bailleur`. Ne lève rien, n'écrit rien :
     * l'acceptation d'une invitation s'en sert pour laisser le bien à l'agence sans échouer.
     */
    public function refus(Property $bien, User $bailleur): ?string
    {
        if ($bien->agency_id === null || TitulaireALaSaisie::tenuParUnBailleur($bien)) {
            return 'property.owner_transfer_forbidden';
        }

        if (! $this->titulaires->bailleurActif((int) $bailleur->id, (int) $bien->agency_id)) {
            return 'property.owner_not_in_agency';
        }

        $parent = $bien->parent_id !== null ? Property::query()->find($bien->parent_id) : null;
        if ($parent !== null && TitulaireALaSaisie::tenuParUnBailleur($parent) && (int) $parent->user_id !== (int) $bailleur->id) {
            return 'property.parent_owner_mismatch';
        }

        return null;
    }

    /**
     * L'aperçu du geste : ce qui suit le bien et ce qui reste. Lève 422 sur le refus du transfert.
     *
     * @return array{passent: Collection<int, Lease>, restent: Collection<int, Lease>}
     */
    public function apercu(Property $bien, User $bailleur): array
    {
        $this->exiger($bien, $bailleur);

        return $this->baux($bien);
    }

    /**
     * Le transfert, dans une transaction, la ligne du bien verrouillée (piège PostgreSQL n° 2) : le
     * refus est rejugé sous le verrou. Rend les identifiants des baux passés et gardés.
     *
     * @return array{leases_moved: list<int>, leases_kept: list<int>}
     */
    public function transfer(Property $property, User $owner, ?User $actor, string $voie): array
    {
        return DB::transaction(function () use ($property, $owner, $actor, $voie): array {
            $bien = Property::query()->whereKey($property->getKey())->lockForUpdate()->firstOrFail();
            $this->exiger($bien, $owner);
            $ancien = (int) $bien->user_id;

            ['passent' => $passent, 'restent' => $restent] = $this->baux($bien);
            $bilan = [
                'leases_moved' => $passent->pluck('id')->map(fn ($id) => (int) $id)->values()->all(),
                'leases_kept' => $restent->pluck('id')->map(fn ($id) => (int) $id)->values()->all(),
            ];

            // ADR-0059 § 4 — journal du modèle coupé, comme la passation : ce transfert se journalise
            // sous son propre évènement, plus bas.
            $bien->disableLogging()->forceFill(['user_id' => $owner->id, 'held_by_agency' => false])->save();
            // TCK-2753 (r1) — rejugé sous verrou après l'écriture : bien puis profil, l'ordre du départ.
            $this->titulaires->exigerActifSousVerrou((int) $owner->id, (int) $bien->agency_id);
            if ($bilan['leases_moved'] !== []) {
                Lease::query()->whereIn('id', $bilan['leases_moved'])->toBase()
                    ->update(['landlord_id' => $owner->id, 'held_by_agency' => false, 'updated_at' => now()]);
            }

            $journal = activity('Property')->performedOn($bien);
            if ($actor !== null) {
                $journal->causedBy($actor);
            }
            $journal->withProperties([
                'agency_id' => (int) $bien->agency_id,
                'from_user_id' => $ancien,
                'to_user_id' => (int) $owner->id,
                'via' => $voie,
                ...$bilan,
            ])->event(self::EVENT)->log(self::EVENT);

            DB::afterCommit(fn () => $this->titulaires->prevenir($bien));

            return $bilan;
        });
    }

    /**
     * TCK-1000 (Q2, voie 2) — le bailleur invité vient d'accepter : son profil est actif et porte son
     * compte. Dans la transaction de l'acceptation, les biens liés au profil perdent le lien, et
     * chacun passe au bailleur s'il est de l'agence du profil et que le transfert l'admet (titulaire
     * encore du personnel : jamais depuis un bailleur). L'acceptation n'échoue jamais pour un bien refusé, même quand
     * le refus naît sous le verrou du transfert : il reste où il est, et {@see self::resteALAgence()} le dit.
     *
     * TCK-3984 (P342.02 ; ADR-0036, amendement du 2026-12-26, point 4) — si l'invité est du personnel et que ce profil
     * vient de naître (`$nouveau`), ce qu'il tenait déjà reste à l'agence ({@see self::garder()}), AVANT le transfert :
     * un bien lié qu'il a saisi lui-même est encore un bien de l'agence, et lui passe comme les autres.
     *
     * @return list<int> les biens passés au bailleur
     */
    public function aLAcceptation(OwnerProfile $profil, User $bailleur, bool $nouveau): array
    {
        $gardes = $nouveau ? $this->garder($profil, $bailleur) : [];
        $biens = Property::query()->where('pending_owner_profile_id', $profil->id)->orderBy('id')->get();
        TitulaireALaSaisie::delier([$profil->id]);

        $passes = [];
        foreach ($biens as $bien) {
            $refus = (int) $bien->agency_id === (int) $profil->agency_id ? $this->refus($bien, $bailleur) : 'property.owner_not_in_agency';
            if ($refus === null) {
                try {
                    $this->transfer($bien, $bailleur, $bailleur, self::VOIE_INVITATION);
                    $passes[] = (int) $bien->id;
                } catch (ApiError $e) {
                    $refus = $e->errorCode;
                }
            }
            if ($refus !== null) {
                $this->resteALAgence($bien, $profil, $bailleur, $refus);
            }
        }

        foreach (array_diff_key($gardes, array_flip($passes)) as $id => $baux) {
            activity('Property')
                ->performedOn(Property::withTrashed()->findOrFail($id))
                ->causedBy($bailleur)
                ->withProperties(['agency_id' => (int) $profil->agency_id, 'user_id' => (int) $bailleur->id, 'via' => self::VOIE_INVITATION, 'lease_ids' => $baux])
                ->event(self::EVENT_GARDE)
                ->log(self::EVENT_GARDE);
        }

        return $passes;
    }

    /**
     * TCK-3986 (P342.04) — le bien lié n'est pas passé : une ligne à son journal, avec le motif, et un avis à la personne
     * qui l'a saisi, à défaut aux administrateurs joignables. Rien si le bien est déjà à ce bailleur ; pas d'avis pour un
     * bien parti dans une autre agence, que celle de l'invitation ne lit plus.
     */
    private function resteALAgence(Property $bien, OwnerProfile $profil, User $bailleur, string $motif): void
    {
        if ((int) $bien->user_id === (int) $bailleur->id && TitulaireALaSaisie::tenuParUnBailleur($bien)) {
            return;
        }

        activity('Property')
            ->performedOn($bien)
            ->causedBy($bailleur)
            ->withProperties([
                'agency_id' => (int) $bien->agency_id,
                'to_user_id' => (int) $bailleur->id,
                'via' => self::VOIE_INVITATION,
                'reason' => $motif,
            ])
            ->event(self::EVENT_REFUSE)
            ->log(self::EVENT_REFUSE);

        if ((int) $bien->agency_id !== (int) $profil->agency_id) {
            return;
        }

        // `rescue` : la transaction est déjà validée, un avis en panne ne rend pas l'acceptation en erreur.
        DB::afterCommit(fn () => rescue(function () use ($bien, $bailleur): void {
            $auteur = self::auteur($bien);
            foreach (AdminsDeLAgence::membreSinonDestinataires($auteur?->is($bailleur) ? null : $auteur, (int) $bien->agency_id) as $destinataire) {
                app(NotificationService::class)->send(
                    $destinataire,
                    NotificationCode::PropertyOwnerNotTransferred,
                    ['property' => (string) $bien->title, 'owner' => $bailleur->full_name],
                    NotificationTarget::of('property', $bien->id),
                    agencyId: (int) $bien->agency_id,
                );
            }
        }));
    }

    /** Qui a saisi le bien : l'auteur de sa ligne `created`, à défaut son titulaire (une passation change `user_id`). */
    private static function auteur(Property $bien): ?User
    {
        $id = Activity::query()
            ->where('subject_type', $bien->getMorphClass())->where('subject_id', $bien->id)
            ->where('causer_type', (new User)->getMorphClass())
            ->where('event', 'created')->orderBy('id')->value('causer_id');

        return User::query()->find($id ?? $bien->user_id);
    }

    /**
     * TCK-3984 — les biens d'une agence dont le futur bailleur est déjà titulaire, corbeille comprise, et les baux dont il
     * est le `landlord_id`. Lus par l'acceptation pour les verrouiller en tête, puis pour les marquer.
     *
     * @return array{biens: Builder<Property>, baux: Builder<Lease>}
     */
    public static function tenusPour(int $agencyId, int $userId): array
    {
        return [
            'biens' => Property::withTrashed()->where('agency_id', $agencyId)->where('user_id', $userId),
            'baux' => Lease::withTrashed()->where('agency_id', $agencyId)->where('landlord_id', $userId),
        ];
    }

    /**
     * Les biens et les baux de l'agence déjà au nom de ce membre du personnel, de tout statut, reçoivent la marque
     * « gardé par l'agence ». Rien pour une agence `individual` (l'hôte y est bailleur), ni pour qui n'est pas du personnel.
     * Les paiements et les reversements ne bougent pas.
     *
     * @return array<int, list<int>> par bien, les baux marqués avec lui
     */
    private function garder(OwnerProfile $profil, User $user): array
    {
        $agencyId = (int) $profil->agency_id;
        $duPersonnel = $user->hasProfileAt($agencyId, AgentProfile::class) || $user->hasProfileAt($agencyId, AgencyAdminProfile::class);
        if (! $duPersonnel || $profil->agency?->kind?->isIndividual()) {
            return [];
        }

        ['biens' => $biens, 'baux' => $baux] = self::tenusPour($agencyId, (int) $user->id);
        $ids = (clone $biens)->orderBy('id')->lockForUpdate()->pluck('id');
        $lignes = (clone $baux)->orderBy('id')->lockForUpdate()->get(['id', 'property_id'])->groupBy('property_id');
        // ADR-0059 § 4 — par requête, sans journal du modèle : le geste se journalise sous son propre évènement.
        $biens->toBase()->update(['held_by_agency' => true, 'updated_at' => now()]);
        $baux->toBase()->update(['held_by_agency' => true, 'updated_at' => now()]);

        return $ids->mapWithKeys(fn ($id): array => [(int) $id => $lignes->get($id, collect())->map(fn (Lease $b): int => (int) $b->id)->values()->all()])->all();
    }

    private function exiger(Property $bien, User $bailleur): void
    {
        $refus = $this->refus($bien, $bailleur);
        abort_code_if($refus !== null, 422, (string) $refus);
    }

    /**
     * Les baux du bien, partagés : les brouillons de l'ancien titulaire passent, tout le reste reste.
     *
     * @return array{passent: Collection<int, Lease>, restent: Collection<int, Lease>}
     */
    private function baux(Property $bien): array
    {
        $baux = Lease::query()->with('tenant')->where('property_id', $bien->id)->orderBy('id')->get();
        [$passent, $restent] = $baux->partition(
            fn (Lease $bail): bool => $bail->status === LeaseStatus::Draft && (int) $bail->landlord_id === (int) $bien->user_id,
        );

        return ['passent' => $passent->values(), 'restent' => $restent->values()];
    }
}
