<?php

namespace App\Jobs\Crm;

use App\Domain\Notifications\NotificationCode;
use App\Models\AppNotification;
use App\Models\Customer;
use App\Models\Enums\ContractType;
use App\Models\Enums\RelationshipStatus;
use App\Models\Property;
use App\Models\User;
use App\Models\UserCustomerRelationship;
use App\Services\Crm\ProspectMatcher;
use App\Services\Lease\BauxEnCours;
use App\Services\Membership\MembershipCapabilityResolver;
use App\Services\Model\NotificationService;
use App\Services\Property\Occupation;
use App\Support\Logging\SafeExceptionContext;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * TCK-591 §5 — le récapitulatif quotidien du rapprochement (`routes/console.php`, 08:30).
 *
 * **Ce qui entre** : les biens de l'agence arrivés sur le marché (publiés ou saisis), de nouveau
 * proposables (`offerable_since` : libérés, sortis du brouillon ou des travaux, approuvés ; P299.04) ou
 * dont le prix a changé (`property_price_histories`), depuis le passage précédent
 * ({@see self::debutDeLaFenetre()}). *Saisis* s'ajoute à *publiés*, que le ticket nomme seul : un bien
 * PRIVÉ n'a pas toujours de `published_at`, et c'est justement le portefeuille que le rapprochement
 * existe pour montrer.
 *
 * **Ce qui n'entre pas** (TCK-3544, P300.10) : un bien à louer dont le bail court sans préavis. Il reste dans le
 * rapprochement, avec son occupation ; le récapitulatif ne l'annonce que quand son locataire part.
 *
 * **Qui reçoit** : le référent du prospect (relation `is_primary` active), sinon celui qui l'a saisi
 * — et seulement s'il est encore du personnel de l'agence du bien : un fichier de prospects ne part
 * pas chez quelqu'un qui a quitté l'agence. UNE notification par destinataire, quel que soit le
 * nombre de biens et de prospects.
 *
 * **Jamais vide** : sans correspondance, personne n'est notifié.
 *
 * **Idempotent par jour** : un destinataire qui a déjà son récapitulatif du jour (`data.kind` +
 * `data.digest_date`) n'en reçoit pas un second, si le job est rejoué — y compris quand le premier
 * envoi a échoué : la clé est écrite avant lui (P05.08, TCK-941).
 */
class SendProspectMatchDigest implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public const KIND = 'prospect_match_digest';

    /** TCK-3541 (P299.10) — en cache, le début du dernier passage terminé sans erreur : la fenêtre s'y ouvre. */
    public const REPERE = 'prospect_match_digest:last_success_started_at';

    /** À défaut de repère. */
    private const WINDOW_HOURS = 24;

    /** Le rattrapage le plus long, celui des relances (TCK-739). */
    private const MAX_WINDOW_DAYS = 3;

    /** Le détail porté par la notification ; le compte, lui, est toujours complet. */
    private const MAX_PAIRS_IN_DATA = 50;

    public function handle(ProspectMatcher $matcher, NotificationService $notifications): void
    {
        $debut = now();
        $today = $debut->toDateString();
        $repere = Cache::get(self::REPERE);
        $repere = $repere === null ? null : Carbon::createFromTimestamp($repere);
        // Le passage du jour est fait : ce qui est arrivé depuis s'annonce demain, dans une fenêtre qui part de lui.
        if ($repere?->toDateString() === $today) {
            return;
        }
        $since = $this->debutDeLaFenetre($debut, $repere);

        /** @var array<int, array{properties: array<int, true>, prospects: array<int, true>, pairs: list<array{property_id: int, customer_id: int}>}> $byRecipient */
        $byRecipient = [];

        $this->freshProperties($since)->each(function (Property $property) use ($matcher, &$byRecipient) {
            try {
                $matcher->customersFor($property)
                    ->select('customers.id', 'customers.agency_id', 'customers.added_by_id')
                    ->each(function (Customer $customer) use ($property, &$byRecipient) {
                        $recipient = $this->recipientFor($customer, (int) $property->agency_id);
                        if ($recipient === null) {
                            return;
                        }

                        $entry = &$byRecipient[$recipient];
                        $entry['properties'][$property->id] = true;
                        $entry['prospects'][$customer->id] = true;
                        $entry['pairs'][] = ['property_id' => $property->id, 'customer_id' => $customer->id];
                    });
            } catch (Throwable $e) {
                // P05.08 (TCK-941) — jamais `getMessage()` : il peut porter une saisie (TCK-601).
                Log::error('prospect_match_digest.failed', ['property_id' => $property->id] + SafeExceptionContext::of($e));
            }
        });

        foreach ($byRecipient as $userId => $entry) {
            $user = User::query()->find($userId);
            if ($user === null || $this->alreadySent($userId, $today)) {
                continue;
            }

            $params = ['properties' => count($entry['properties']), 'prospects' => count($entry['prospects'])];

            // TCK-588 (ADR-0032) — un code, rendu dans la langue du référent ; `data` garde la clé
            // d'idempotence du jour et le détail des correspondances, sans aucun texte.
            // P05.08 (TCK-941) — la clé est posée à la création de la ligne, AVANT l'envoi. Un envoi
            // qui échoue après elle n'est pas rejoué : le récapitulatif du jour est perdu plutôt
            // que reçu deux fois. Posée après l'envoi, un échec en route la laissait absente et le
            // rejeu renvoyait.
            $notifications->send($user, NotificationCode::ProspectMatchDigest, $params, data: [
                'kind' => self::KIND,
                'digest_date' => $today,
                'properties_count' => $params['properties'],
                'prospects_count' => $params['prospects'],
                'matches' => array_slice($entry['pairs'], 0, self::MAX_PAIRS_IN_DATA),
            ]);
        }

        Cache::forever(self::REPERE, $debut->getTimestamp());
    }

    /** TCK-3541 (P299.10) — un passage retardé ou manqué ne perd aucun bien ; un passage en échec ne déplace pas le repère. */
    private function debutDeLaFenetre(Carbon $debut, ?Carbon $repere): Carbon
    {
        return $repere?->max($debut->copy()->subDays(self::MAX_WINDOW_DAYS))
            ?? $debut->copy()->subHours(self::WINDOW_HOURS);
    }

    /** @return Builder<Property> */
    private function freshProperties(Carbon $since): Builder
    {
        return Property::query()
            ->whereNotNull('agency_id')
            ->whereNotIn('status', ProspectMatcher::UNOFFERABLE_STATUSES)
            ->where(fn (Builder $q) => $q
                ->where('published_at', '>=', $since)
                ->orWhere('created_at', '>=', $since)
                ->orWhere('offerable_since', '>=', $since)
                ->orWhereHas('priceHistory', fn (Builder $h) => $h->where('changed_at', '>=', $since)))
            // TCK-3544 — « à louer » ET sous un bail en vigueur dont personne n'est en préavis : rien à annoncer.
            ->where(fn (Builder $q) => $q
                ->where('contract_type', '!=', ContractType::Rent->value)
                ->orWhereNotIn('id', BauxEnCours::enVigueur()
                    ->whereNotNull('property_id')
                    ->whereNot(fn (Builder $bail) => Occupation::onNotice($bail))
                    ->select('property_id')))
            ->orderBy('id');
    }

    private function recipientFor(Customer $customer, int $agencyId): ?int
    {
        $referent = UserCustomerRelationship::query()
            ->where('customer_id', $customer->id)
            ->where('is_primary', true)
            ->where('status', RelationshipStatus::Active)
            ->value('user_id');

        foreach ([$referent, $customer->added_by_id] as $candidate) {
            if ($candidate !== null && $this->isStaffAt((int) $candidate, $agencyId)) {
                return (int) $candidate;
            }
        }

        return null;
    }

    /** TCK-587 — PERSONNEL actif de l'agence (profil ou délégation actifs). */
    private function isStaffAt(int $userId, int $agencyId): bool
    {
        $user = User::query()->find($userId);

        return $user !== null && app(MembershipCapabilityResolver::class)->isStaffAt($user, $agencyId);
    }

    private function alreadySent(int $userId, string $date): bool
    {
        return AppNotification::query()
            ->where('user_id', $userId)
            ->where('data->kind', self::KIND)
            ->where('data->digest_date', $date)
            ->exists();
    }
}
