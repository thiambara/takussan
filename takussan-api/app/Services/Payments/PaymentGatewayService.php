<?php

namespace App\Services\Payments;

use App\Contracts\Payments\PaymentDriverContract;
use App\Domain\Notifications\NotificationCode;
use App\Domain\Notifications\NotificationTarget;
use App\Events\Payments\BookingPaymentRefunded;
use App\Events\Payments\BookingPaymentSettledOnline;
use App\Events\Payments\DuplicatePaymentReceived;
use App\Events\Payments\DuplicatePaymentRefunded;
use App\Events\Payments\InvoiceRefunded;
use App\Events\Payments\InvoiceSettledOnline;
use App\Events\Payments\LeasePaymentRefunded;
use App\Events\Payments\LeasePaymentSettledOnline;
use App\Exceptions\ApiError;
use App\Jobs\Accounting\RematchAfterManualSettlementJob;
use App\Models\Agency;
use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Enums\BookingPaymentType;
use App\Models\Enums\Currency;
use App\Models\Enums\InvoiceStatus;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\PaymentMethod;
use App\Models\Enums\PaymentProvider;
use App\Models\Enums\PaymentStatus;
use App\Models\Integration;
use App\Models\Invoice;
use App\Models\LeasePayment;
use App\Models\User;
use App\Services\Admin\PlatformSettingService;
use App\Services\Agency\AgencyUpgradeRequestService;
use App\Services\Billing\PlatformPayoutRefundSignal;
use App\Services\Booking\BookingRefundTaskService;
use App\Services\Booking\GestesDeLaReservation;
use App\Services\Invoice\InvoiceNumberAllocator;
use App\Services\Invoice\InvoiceRefundTaskService;
use App\Services\Lease\LeaseDuplicateRefundTaskService;
use App\Services\Membership\AdminsDeLAgence;
use App\Services\Model\BookingPaymentService;
use App\Services\Model\NotificationService;
use App\Services\Notifications\NotificationRenderer;
use App\Services\Payments\Drivers\LemonSqueezyDriver;
use App\Services\Payments\Drivers\OrangeMoneyDriver;
use App\Services\Payments\Drivers\WaveDriver;
use App\Services\Payments\Dto\CheckoutSession;
use App\Services\Payments\Dto\PaymentEvent;
use App\Services\Payments\Dto\PaymentStatus as PaymentDriverStatus;
use App\Services\Payments\Dto\WebhookAuthority;
use App\Services\Payout\ObservedRefundPayout;
use App\Services\Payout\PayoutClawbacks;
use App\Services\Webhooks\CorpsDeWebhookIllisible;
use App\Services\Webhooks\WebhookJournal;
use Carbon\Carbon;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use Symfony\Component\HttpFoundation\InputBag;

/**
 * Orchestrator: picks the right driver, runs business validations, mutates
 * the local payment row consistently with the webhook contract.
 */
class PaymentGatewayService
{
    // TCK-2778 — la pénalité de retard SEULE, restée due sur un loyer payé : son initiation, sa
    // vérification et ses événements, sans toucher au règlement du loyer.
    use LateFeeAloneCheckout;

    /** Passe 2, N4 — la valeur de `gateway.settled_by` d'un règlement manuel. */
    public const SETTLED_MANUALLY = 'manual';

    /**
     * Les payables qu'un événement de paiement peut rapprocher — et rien d'autre : TCK-293 ferme
     * l'appariement par `custom_data.payment_type`, qui acceptait n'importe quelle classe.
     *
     * @var list<class-string<Model>>
     */
    private const PAYABLES = [BookingPayment::class, LeasePayment::class, Invoice::class];

    /**
     * Resolve the active `Integration` for `(provider, agency)`. Falls back
     * to a global integration (`agency_id = null`) when no agency-specific
     * record exists.
     */
    public function resolveIntegration(PaymentProvider $provider, ?int $agencyId): ?Integration
    {
        $query = Integration::query()
            ->where('provider', $provider->value)
            ->where('is_active', true);

        if ($agencyId === null) {
            return $query->whereNull('agency_id')->first();
        }

        return $query->where(function ($q) use ($agencyId): void {
            $q->where('agency_id', $agencyId)->orWhereNull('agency_id');
        })->orderByRaw('agency_id IS NULL')->first();
    }

    /**
     * Le pilote qui sert chaque fournisseur. TCK-602 (ADR-0051 §3) — lue aussi par
     * {@see availableProviders()}, qui y trouve les identifiants que le pilote lit
     * (`CREDENTIAL_KEYS`).
     *
     * @var array<string, class-string<PaymentDriverContract>>
     */
    public const DRIVERS = [
        'wave' => WaveDriver::class,
        'orange_money' => OrangeMoneyDriver::class,
        'lemon_squeezy' => LemonSqueezyDriver::class,
    ];

    public function driverFor(Integration $integration): PaymentDriverContract
    {
        $driver = self::DRIVERS[(string) $integration->provider] ?? null;
        abort_code_if($driver === null, 422, 'payment.provider_unsupported', ['provider' => (string) $integration->provider]);

        return new $driver($integration);
    }

    /**
     * TCK-602 (ADR-0051 §3) — les fournisseurs que `initiate()` ACCEPTERA pour ce payable, et
     * la seule règle : une intégration active couvre l'agence du payable (repli global compris),
     * un pilote la sert et ses identifiants sont remplis, et le fournisseur accepte la devise.
     * L'écran authentifié, la page publique du lien et `initiate()` la lisent.
     *
     * @return list<PaymentProvider>
     */
    public function availableProviders(Model $payment): array
    {
        $agencyId = $this->paymentAgencyId($payment);
        $currency = $this->paymentCurrency($payment);
        $available = [];

        foreach (PaymentProvider::cases() as $provider) {
            $driver = self::DRIVERS[$provider->value] ?? null;
            if ($driver === null || ! $provider->supportsCurrency($currency)) {
                continue;
            }
            $integration = $this->resolveIntegration($provider, $agencyId);
            if ($integration === null || ! $this->hasCredentials($integration, $driver::CREDENTIAL_KEYS)) {
                continue;
            }
            $available[] = $provider;
        }

        return $available;
    }

    /** @param  list<string>  $keys */
    private function hasCredentials(Integration $integration, array $keys): bool
    {
        try {
            $credentials = is_array($integration->credentials) ? $integration->credentials : [];
        } catch (DecryptException) {
            // TCK-3344 (P282.02) — illisible vaut non rempli : ni 500 au payeur, ni relance perdue.
            Log::error('[payments] identifiants indéchiffrables, fournisseur non proposé', [
                'integration_id' => $integration->id,
                'provider' => $integration->provider,
            ]);

            return false;
        }
        foreach ($keys as $key) {
            if (! is_scalar($credentials[$key] ?? null) || trim((string) $credentials[$key]) === '') {
                return false;
            }
        }

        return true;
    }

    /**
     * Initiate a checkout for `$payment` using `$provider`.
     *
     * P65.02 (TCK-1075) — en trois temps, sur le modèle de {@see verify()} : l'appel au fournisseur
     * (jusqu'à 35 s chez Orange Money, deux appels chez Lemon Squeezy) tenait la transaction et le
     * verrou de la ligne, et le webhook comme la vérification du même paiement attendaient derrière.
     *
     *  1. sous verrou : les gardes (montant, payable, checkout ouvert, fournisseur), puis une
     *     RÉSERVATION sur la ligne (`metadata.gateway.initiating`), avec une échéance ;
     *  2. hors transaction : l'appel au fournisseur ;
     *  3. sous verrou, sur la ligne relue : l'enregistrement, seulement si la ligne est encore
     *     payable et que la réservation n'a pas été prise par une autre initiation.
     *
     * TCK-593 (vérification adverse, V2) — la réservation tient le rôle du verrou d'avant : deux
     * requêtes simultanées (double clic, deux onglets) ouvraient deux checkouts, et le second
     * écrasait le `transaction_id` du premier. Pendant la réservation, une seconde initiation
     * reçoit le 409 `payment.checkout_in_progress`. Un checkout créé chez le fournisseur et non
     * enregistré (étape 3 refusée) n'est jamais rendu : son lien ne sort pas.
     *
     * @param  array<string,mixed>  $meta
     */
    public function initiate(Model $payment, PaymentProvider $provider, array $meta = []): CheckoutSession
    {
        return $this->initiateWith(
            $payment,
            $meta,
            fn (): CheckoutSession|array => $this->reserveInitiation($payment, $provider),
            fn (CheckoutSession $session, array $reservation): CheckoutSession|ApiError => $this->recordReservedInitiation($payment, $provider, $session, $reservation),
        );
    }

    /**
     * Les trois temps de {@see initiate()}, communs au loyer et à la pénalité seule (TCK-2778) :
     * `$reserve` sous verrou, l'appel au fournisseur hors transaction, `$record` sous verrou.
     *
     * @param  array<string,mixed>  $meta
     * @param  callable(): (CheckoutSession|array<string,mixed>)  $reserve
     * @param  callable(CheckoutSession, array<string,mixed>): (CheckoutSession|ApiError)  $record
     */
    private function initiateWith(Model $payment, array $meta, callable $reserve, callable $record): CheckoutSession
    {
        $reservation = DB::transaction(function () use ($payment, $reserve): CheckoutSession|array {
            $this->lockAndRefresh($payment);

            return $reserve();
        });

        if ($reservation instanceof CheckoutSession) {
            return $reservation;
        }

        try {
            if (isset($reservation['a_fermer'])) {
                $this->fermerLEssaiEchoue($payment, $reservation['a_fermer']);
            }
            $session = $reservation['driver']->initiate($payment, $reservation['amount_cents'], $reservation['currency'], $meta);
        } catch (\Throwable $e) {
            $this->releaseReservation($payment, $reservation['token']);

            throw $e;
        }

        // L'issue se décide sous verrou, mais un refus ne s'y lève pas : il annulerait aussi la
        // levée de la réservation.
        $outcome = DB::transaction(function () use ($payment, $session, $reservation, $record): CheckoutSession|ApiError {
            $this->lockAndRefresh($payment);

            return $record($session, $reservation);
        });

        if ($outcome instanceof ApiError) {
            throw $outcome;
        }

        return $outcome;
    }

    private function lockAndRefresh(Model $payment): void
    {
        $payment->newQuery()->whereKey($payment->getKey())->lockForUpdate()->first();
        $payment->refresh();
    }

    /**
     * Étape 1 de {@see initiate()}, sous verrou. Rend le checkout ouvert à réutiliser, ou la
     * réservation posée sur la ligne.
     *
     * @return CheckoutSession|array{token: string, driver: PaymentDriverContract, integration: Integration, amount: float, amount_cents: int, currency: string, late_fee_included: bool, late_fee_amount: float, a_fermer: array<string,mixed>|null}
     */
    protected function reserveInitiation(Model $payment, PaymentProvider $provider): CheckoutSession|array
    {
        // TCK-588 / TCK-593 — un montant qu'on ne sait pas résoudre se juge EN PREMIER : rien ne
        // peut être encaissé, et ce n'est ni « déjà payé » ni « en cours ». Le message nommait la
        // classe du paiement (`App\Models\LeasePayment`).
        $amount = $this->amountDue($payment);
        abort_code_if($amount === null, 422, 'payment.amount_unresolved');

        // TCK-593 — on ne paie pas deux fois. La garde vit ici, AVANT la résolution de
        // l'intégration et tout appel au pilote : le bouton masqué du front n'empêchait rien.
        // TCK-3245 — l'acompte d'une demande dont le bien est supprimé ne s'ouvre plus, checkout déjà ouvert compris ; payé
        // chez l'opérateur, celui-ci s'encaisse comme avant : ni la vérification ni le webhook ne passent ici.
        abort_code_if($this->demandeSansBien($payment), 422, GestesDeLaReservation::BIEN_SUPPRIME);
        // TCK-3468 — dit avant le 409, dont le message (« déjà réglé ») serait faux.
        abort_code_if(
            $payment instanceof BookingPayment && GestesDeLaReservation::attendLAcceptation($payment),
            422,
            GestesDeLaReservation::PAS_ENCORE_ACCEPTEE,
        );
        // TCK-3732 (P318.04) — de même pour un séjour que plus personne n'accueillera, checkout déjà ouvert compris.
        abort_code_if($this->sejourSansPersonne($payment), 422, GestesDeLaReservation::AGENCE_FERMEE);
        abort_code_unless($this->isPayable($payment), 409, 'payment.not_payable');

        // V2 — un checkout encore ouvert est RENDU, pas doublé. Chez un autre fournisseur, il est
        // refusé : deux checkouts ouverts, c'est deux encaissements possibles.
        $open = $this->openCheckout($payment);
        if ($open !== null) {
            // Passe 2, N2 — rendu seulement s'il demande ce que l'écran annonce : un réglage
            // d'agence changé, ou une pénalité tombée pendant que le checkout vit, changent
            // `amountDue()` sans changer le montant figé du checkout.
            $sameAmount = abs(($this->openCheckoutAmount($payment, $open) ?? -1.0) - ($this->amountDue($payment) ?? -2.0)) < 0.005;
            if (($open['provider'] ?? null) !== $provider->value || ! $sameAmount) {
                $this->refuseOpenCheckout($payment, $open);
            }

            return new CheckoutSession((string) $open['checkout_url'], (string) $open['transaction_id'], $provider->value);
        }

        // ADR-0160, point 7 — après un échec, le même fournisseur garde sa session (plusieurs échecs peuvent précéder une
        // réussite) ; un autre fournisseur, ou un autre montant, la fait d'abord expirer.
        $aFermer = $this->essaiEchoue($payment);
        if ($aFermer !== null && ($aFermer['provider'] ?? null) === $provider->value
            && abs(($this->openCheckoutAmount($payment, $aFermer) ?? -1.0) - $amount) < 0.005) {
            $this->reprendreLEssai($payment);

            return new CheckoutSession((string) $aFermer['checkout_url'], (string) $aFermer['transaction_id'], $provider->value);
        }

        // P65.02 — une autre initiation attend son fournisseur : son checkout n'existe pas encore,
        // et en ouvrir un second, c'est deux encaissements possibles.
        $pending = $this->pendingReservation($payment);
        if ($pending !== null) {
            $this->refuseReservation($payment, $pending);
        }

        $integration = $this->usableIntegration($payment, $provider);

        // Règle n°3 du CLAUDE.md : le montant est décimal en base et entier ×100 à la
        // frontière du driver. XOF n'a pas de sous-unité — chaque driver local re-divise.
        $amountCents = (int) round($amount * 100);
        // TCK-593 — un montant dû nul n'est pas une donnée invalide, c'est une échéance soldée.
        abort_code_if($amountCents <= 0, 409, 'payment.not_payable');

        $driver = $this->driverFor($integration);

        // Le montant et la part de pénalité sont FIGÉS ici, avec le montant demandé au
        // fournisseur : l'étape 3 les enregistre tels quels, même si un réglage change entre-temps.
        $lateFeeIncluded = $payment instanceof LeasePayment && $this->lateFeeIncluded($payment);

        return [
            'token' => $this->reserve($payment, $provider, $amount),
            'driver' => $driver,
            'integration' => $integration,
            'amount' => $amount,
            'amount_cents' => $amountCents,
            'currency' => $this->paymentCurrency($payment),
            'late_fee_included' => $lateFeeIncluded,
            'late_fee_amount' => $lateFeeIncluded ? $this->roundToCurrencyUnit($payment->lateFeeOutstanding(), $payment) : 0.0,
            'a_fermer' => $aFermer,
        ];
    }

    /**
     * ADR-0160, point 7 — ferme chez son fournisseur la session d'un essai échoué, avant d'en ouvrir une autre : les deux
     * pourraient aboutir. Hors transaction. Fermeture refusée, sans réponse ou non offerte : le 409 reste.
     *
     * @param  array<string,mixed>  $essai
     */
    private function fermerLEssaiEchoue(Model $payment, array $essai): void
    {
        $transaction = (string) $essai['transaction_id'];
        $integration = $this->openingIntegration($payment, PaymentProvider::tryFrom((string) ($essai['provider'] ?? '')), $transaction);

        if ($integration === null || ! $this->driverFor($integration)->expire($transaction)) {
            $this->refuseOpenCheckout($payment, $essai, 'payment.failed_checkout_still_open');
        }

        DB::transaction(function () use ($payment, $transaction): void {
            $this->lockAndRefresh($payment);
            $metadata = is_array($payment->metadata) ? $payment->metadata : [];
            if (($metadata['gateway']['transaction_id'] ?? null) === $transaction) {
                $metadata['gateway']['expired_at'] = now()->toIso8601String();
                $payment->forceFill(['metadata' => $metadata])->saveQuietly();
            }
        });
    }

    /**
     * L'essai COURANT que le fournisseur a dit échoué et dont la session vit peut-être encore ; `null` sinon.
     *
     * @return array<string,mixed>|null
     */
    private function essaiEchoue(Model $payment): ?array
    {
        $gateway = is_array($payment->metadata ?? null) ? ($payment->metadata['gateway'] ?? null) : null;

        return is_array($gateway) && $this->sessionVivante($gateway) && self::essaiCourantEchoue($gateway) ? $gateway : null;
    }

    /** Le même essai repart : son échec reste daté pour la console, mais il ne dit plus « non abouti ». */
    private function reprendreLEssai(Model $payment): void
    {
        $metadata = $payment->metadata;
        $metadata['gateway']['resumed_at'] = now()->toIso8601String();
        $payment->forceFill(['metadata' => $metadata])->saveQuietly();
    }

    /**
     * ADR-0160, point 1 — l'essai courant a-t-il échoué, sans avoir été repris depuis ? La page de retour le lit.
     *
     * @param  array<string,mixed>  $gateway
     */
    private static function essaiCourantEchoue(array $gateway): bool
    {
        return ! empty($gateway['last_failed_at']) && ! empty($gateway['initiated_at']) && empty($gateway['resumed_at'])
            && Carbon::parse($gateway['last_failed_at'])->gte(Carbon::parse($gateway['initiated_at']));
    }

    /** {@see essaiCourantEchoue()}, sur le payable. */
    public function dernierEssaiEchoue(Model $payment): bool
    {
        $gateway = is_array($payment->metadata ?? null) ? ($payment->metadata['gateway'] ?? null) : null;

        return is_array($gateway) && self::essaiCourantEchoue($gateway);
    }

    /**
     * L'intégration qui servira ce fournisseur pour ce payable, ou le refus : devise refusée,
     * fournisseur non proposé. Extrait de {@see reserveInitiation()} (TCK-2778), inchangé.
     */
    private function usableIntegration(Model $payment, PaymentProvider $provider): Integration
    {
        $agencyId = $this->paymentAgencyId($payment);
        $currency = $this->paymentCurrency($payment);
        if (! $provider->supportsCurrency($currency)) {
            // Le seul refus qui appelle un conseil : le XOF se paie par un prestataire local.
            abort_code_if(
                $provider === PaymentProvider::LemonSqueezy && strtoupper($currency) === 'XOF',
                422,
                'payment.xof_requires_local_provider',
            );
            abort_code(422, 'payment.currency_unsupported', [
                'provider' => $provider->value,
                'currency' => strtoupper($currency),
            ]);
        }

        // TCK-602 (ADR-0051 §3) — la règle que l'écran a lue : un fournisseur qu'il n'a pas
        // proposé rend 422 AVANT tout appel au fournisseur (intégration absente, inactive, ou aux
        // identifiants incomplets — elle cassait au clic).
        abort_code_unless(in_array($provider, $this->availableProviders($payment), true), 422, 'payment.provider_not_available', ['provider' => $provider->value]);

        return $this->resolveIntegration($provider, $agencyId);
    }

    /**
     * Pose la réservation de l'étape 1 sur la ligne et rend son jeton. Extrait de
     * {@see reserveInitiation()} (TCK-2778), inchangé.
     */
    private function reserve(Model $payment, PaymentProvider $provider, float $amount): string
    {
        $token = bin2hex(random_bytes(16));
        $now = now();

        $metadata = is_array($payment->metadata ?? null) ? $payment->metadata : [];
        $gateway = is_array($metadata['gateway'] ?? null) ? $metadata['gateway'] : [];
        $gateway['initiating'] = [
            'token' => $token,
            'provider' => $provider->value,
            'amount' => $amount,
            'reserved_at' => $now->toIso8601String(),
            'expires_at' => $now->copy()->addSeconds((int) config('payments.initiation_reservation_seconds', 120))->toIso8601String(),
        ];
        $metadata['gateway'] = $gateway;
        // Un marqueur de travail, pas une écriture métier : ni observateur ni journal d'activité.
        $payment->forceFill(['metadata' => $metadata])->saveQuietly();

        return $token;
    }

    /**
     * Étape 3 de {@see initiate()}, sous verrou, sur la ligne relue. Rend la session enregistrée,
     * ou le refus à lever une fois la transaction validée.
     *
     * @param  array{token: string, integration: Integration, amount: float, late_fee_included: bool, late_fee_amount: float}  $reservation
     */
    protected function recordReservedInitiation(Model $payment, PaymentProvider $provider, CheckoutSession $session, array $reservation): CheckoutSession|ApiError
    {
        $ours = ($this->reservationOn($payment)['token'] ?? null) === $reservation['token'];

        if (! $ours) {
            // Notre réservation a échu, et une autre initiation l'a remplacée : la sienne fait foi.
            $open = $this->openCheckout($payment);
            $pending = $this->pendingReservation($payment);
            if ($open !== null || $pending !== null) {
                $this->logUnrecordedCheckout($payment, $provider, $session, 'reservation_taken');

                try {
                    $open !== null ? $this->refuseOpenCheckout($payment, $open) : $this->refuseReservation($payment, $pending);
                } catch (ApiError $refusal) {
                    return $refusal;
                }
            }
        }

        // Réglé, remboursé ou annulé pendant l'appel : le checkout n'est ni enregistré ni rendu.
        if (! $this->isPayable($payment)) {
            $this->clearReservation($payment, $reservation['token']);
            $this->logUnrecordedCheckout($payment, $provider, $session, 'not_payable');

            return new ApiError(409, 'payment.not_payable');
        }

        // Persist the gateway hint on the payment so the verify endpoint
        // and the webhook can find this row again.
        $this->recordInitiation($payment, $provider, $session, $reservation['amount'], $reservation['integration'], [
            'late_fee_included' => $reservation['late_fee_included'],
            'late_fee_amount' => $reservation['late_fee_amount'],
        ]);

        // Bump `last_used_at` for the integration UI surface.
        $reservation['integration']->forceFill(['last_used_at' => now()])->save();

        return $session;
    }

    /**
     * La réservation posée sur la ligne, échue ou non.
     *
     * @return array<string,mixed>|null
     */
    private function reservationOn(Model $payment): ?array
    {
        $gateway = is_array($payment->metadata ?? null) ? ($payment->metadata['gateway'] ?? null) : null;
        $reservation = is_array($gateway) ? ($gateway['initiating'] ?? null) : null;

        return is_array($reservation) && ! empty($reservation['expires_at']) ? $reservation : null;
    }

    /**
     * P65.02 — la réservation d'une initiation qui attend encore son fournisseur, ou `null` si
     * aucune ne vit. Une réservation échue (requête tuée pendant l'appel) ne bloque plus rien.
     *
     * @return array<string,mixed>|null
     */
    private function pendingReservation(Model $payment): ?array
    {
        $reservation = $this->reservationOn($payment);
        if ($reservation === null || Carbon::parse($reservation['expires_at'])->lte(now())) {
            return null;
        }

        return $reservation;
    }

    /**
     * Le 409 `payment.checkout_in_progress` d'une initiation en cours, sous la forme de
     * {@see refuseOpenCheckout()} : le front lit le même `checkout`. On réessaie après l'échéance.
     *
     * @param  array<string,mixed>  $reservation
     */
    private function refuseReservation(Model $payment, array $reservation): never
    {
        $reservedAt = Carbon::parse($reservation['reserved_at'] ?? now());

        throw (new ApiError(409, 'payment.checkout_in_progress'))->with([
            'checkout' => [
                'amount' => isset($reservation['amount']) ? (float) $reservation['amount'] : null,
                'currency' => $this->paymentCurrency($payment),
                'provider' => $reservation['provider'] ?? null,
                'initiated_at' => $reservedAt->toIso8601String(),
                'age_minutes' => max(0, (int) $reservedAt->diffInMinutes(now())),
                'retry_after' => Carbon::parse($reservation['expires_at'])->toIso8601String(),
            ],
        ]);
    }

    /** Lève la réservation, si c'est encore la nôtre. Pose l'attribut et sauvegarde. */
    private function clearReservation(Model $payment, string $token): void
    {
        if (($this->reservationOn($payment)['token'] ?? null) !== $token) {
            return;
        }

        $metadata = $payment->metadata;
        unset($metadata['gateway']['initiating']);
        $payment->forceFill(['metadata' => $metadata])->saveQuietly();
    }

    /** Le fournisseur a échoué : la réservation est levée, et l'on peut réessayer aussitôt. */
    private function releaseReservation(Model $payment, string $token): void
    {
        DB::transaction(function () use ($payment, $token): void {
            $this->lockAndRefresh($payment);
            $this->clearReservation($payment, $token);
        });
    }

    /**
     * Un checkout créé chez le fournisseur et laissé sans suite : son lien n'est rendu à personne,
     * mais la trace dit qu'il existe (identifiants seulement).
     */
    private function logUnrecordedCheckout(Model $payment, PaymentProvider $provider, CheckoutSession $session, string $reason): void
    {
        Log::warning('[payments] checkout created but not recorded', [
            'payable' => class_basename($payment),
            'payable_id' => $payment->getKey(),
            'provider' => $provider->value,
            'transaction_id' => $session->transactionId,
            'reason' => $reason,
        ]);
    }

    /**
     * Verify a payment with the provider (force-pull).
     */
    public function verify(Model $payment): ?PaymentDriverStatus
    {
        $providerValue = $this->extractProvider($payment);
        $transactionId = (string) ($payment->transaction_id ?? '');
        if ($providerValue === null || $transactionId === '') {
            return null;
        }

        return $this->verifyTransaction($payment, $providerValue, $transactionId);
    }

    /**
     * La vérification forcée d'UNE transaction du payable, chez son fournisseur. Extrait de
     * {@see verify()} (TCK-2778, qui vérifie aussi le checkout de la pénalité seule), inchangé.
     */
    private function verifyTransaction(Model $payment, string $providerValue, string $transactionId): ?PaymentDriverStatus
    {
        $provider = PaymentProvider::tryFrom($providerValue);
        if ($provider === null) {
            return null;
        }

        // TCK-4102 — la session se vérifie chez le compte qui l'a OUVERTE : l'agence a pu brancher ou
        // changer d'intégration depuis, et le nouveau compte ne connaît pas cette session.
        $integration = $this->openingIntegration($payment, $provider, $transactionId);
        if ($integration === null) {
            return null;
        }

        $driver = $this->driverFor($integration);
        $status = $driver->verify($transactionId);

        // VERIF-594 m-4 — l'appel au prestataire reste hors transaction ; l'état et le numéro de la
        // facture soldée (`InvoiceNumberAllocator`) s'écrivent ensemble, comme sur le chemin webhook.
        // VERIF-596 passe 7 (M-H) — et sur la ligne RELUE sous verrou après l'appel : `$payment` a
        // été lu avant, et un renouvellement a pu annuler l'échéance pendant la latence du
        // fournisseur. Jugé sur l'instance périmée, le règlement réécrivait `paid` sur une échéance
        // annulée au lieu de la marquer doublon. Même règle que `paymentsForEvent` et `markPaid`.
        DB::transaction(function () use ($payment, $status, $transactionId, $provider, $integration): void {
            $this->verrouillerLesReservations($payment instanceof BookingPayment ? [(int) $payment->booking_id] : []);
            $locked = $payment->newQuery()->whereKey($payment->getKey())->lockForUpdate()->first();
            if ($locked !== null) {
                $this->applyStatusToPayment(
                    $locked,
                    $status->status,
                    PaymentDates::reported($status->providerAt),
                    $transactionId,
                    firstReceivedAt: PaymentDates::firstReceivedAt($provider->value, PaymentEvent::TYPE_PAID, $transactionId, WebhookAuthority::of($integration)),
                );
            }
        });

        return $status;
    }

    /**
     * TCK-293 (ADR-0046 §3.1) — l'intégration que désigne une URL de webhook, ou `null`.
     *
     * Une seule requête, quel que soit `$provider` : l'empreinte du jeton est cherchée d'abord, puis
     * recomparée en temps constant, et c'est seulement ensuite que l'on juge l'intégration —
     * active, de paiement, du fournisseur de l'URL. Rien n'est écrit ici : un `null` n'a rien
     * muté, et l'appelant rend le même 404 dans tous les cas.
     */
    public function resolveWebhookIntegration(string $provider, string $token): ?Integration
    {
        $hash = Integration::hashWebhookToken($token);
        $integration = Integration::query()->where('webhook_token_hash', $hash)->first();

        if ($integration === null || ! hash_equals((string) $integration->webhook_token_hash, $hash)) {
            return null;
        }

        $expected = PaymentProvider::tryFrom($provider);
        if ($expected === null || ! $integration->is_active || $integration->provider !== $expected->value) {
            return null;
        }

        return $integration;
    }

    /**
     * Process an inbound webhook received on the URL of `$integration`. Idempotent on
     * `(provider, transaction_id, type)`.
     *
     * TCK-293 (ADR-0046 §3) — l'intégration vient du jeton de l'URL, plus d'une recherche « la
     * première active du fournisseur ». Le pilote vérifie la signature avec SES identifiants avant
     * de lire le corps ; l'événement porte ensuite cette intégration comme autorité, et le
     * rapprochement ne sort pas de son périmètre.
     */
    public function handleWebhook(Integration $integration, Request $request): PaymentEvent
    {
        try {
            $event = $this->driverFor($integration)
                ->handleWebhook($request)
                ->authenticatedBy(WebhookAuthority::of($integration));
        } catch (CorpsDeWebhookIllisible $e) {
            // TCK-3649 — la signature a passé, le corps est illisible : une ligne authentifiée, donc `failed`.
            app(WebhookJournal::class)->authenticated($integration);

            throw $e;
        }

        // TCK-602 (ADR-0051 §4) — la signature a passé : le journal le sait, et se rattache à
        // l'intégration QUI l'a validée (ADR-0046), plus à l'intégration globale du fournisseur.
        $journal = app(WebhookJournal::class);
        // TCK-3320 — l'annotation d'abord : refusée pour maintenance, la ligne dit quand même quel paiement elle porte.
        $journal->annotate(['external_id' => $event->transactionId, 'event_type' => $event->type]);
        $journal->authenticated($integration);

        // TCK-890 (P39.05) — un événement ignoré n'est rapproché d'aucun payable : il n'est pas
        // un « non apparié ».
        if ($event->type === PaymentEvent::TYPE_IGNORED) {
            return $event;
        }

        $journal->annotate(['matched_count' => $this->applyEventToMatchingPayment($event)]);

        return $event;
    }

    /**
     * Bridge for the lemonsqueezy/laravel package events. Receives the
     * raw payload (signature already validated upstream) and mutates the
     * matching `BookingPayment` / `LeasePayment` / `Invoice`.
     *
     * @param  array<string,mixed>  $payload
     */
    public function handleWebhookEvent(string $eventName, array $payload): ?PaymentEvent
    {
        $integration = Integration::query()
            ->where('provider', PaymentProvider::LemonSqueezy->value)
            ->where('is_active', true)
            ->orderByRaw('agency_id IS NULL')
            ->first();
        if ($integration === null) {
            return null;
        }

        // TCK-293 (ADR-0046 §6) — ce chemin est authentifié par le secret de signature de la
        // CONFIGURATION, qui appartient à la plateforme : l'événement porte l'autorité de la
        // plateforme, jamais celle d'une agence dont l'intégration se trouverait ici en premier.
        $platform = Integration::query()
            ->where('provider', PaymentProvider::LemonSqueezy->value)
            ->where('is_active', true)
            ->whereNull('agency_id')
            ->first();

        $driver = new LemonSqueezyDriver($platform ?? $integration);
        $request = Request::create('/webhooks/payments/lemon_squeezy', 'POST', [], [], [], [], json_encode($payload));
        $request->setJson(new InputBag($payload));
        $request->headers->set('Content-Type', 'application/json');

        // Map LS event name to our normalised type without invoking the
        // public webhook surface (signature has already been verified by
        // the package).
        $type = match ($eventName) {
            'order_created' => PaymentEvent::TYPE_PAID,
            'order_refunded' => PaymentEvent::TYPE_REFUNDED,
            'subscription_payment_failed' => PaymentEvent::TYPE_FAILED,
            default => PaymentEvent::TYPE_PENDING,
        };

        $attributes = $payload['data']['attributes'] ?? [];
        $transactionId = (string) ($payload['data']['id'] ?? $attributes['identifier'] ?? '');
        if ($transactionId === '') {
            return null;
        }

        $event = new PaymentEvent(
            PaymentProvider::LemonSqueezy->value,
            $type,
            $transactionId,
            array_merge($driver->extractFees($attributes), LemonSqueezyDriver::refund($type, $attributes), [
                'lemon_squeezy_event' => $eventName,
                'custom_data' => $attributes['first_order_item']['custom_data'] ?? $payload['meta']['custom_data'] ?? [],
            ], PaymentDates::reported(LemonSqueezyDriver::providerAt($type, $attributes))),
            authority: WebhookAuthority::platform($platform),
        );

        $journal = app(WebhookJournal::class);
        $journal->annotate(['external_id' => $event->transactionId, 'event_type' => $event->type]);
        $journal->annotate(['matched_count' => $this->applyEventToMatchingPayment($event)]);

        return $event;
    }

    /**
     * Apply an event to the matching local payment row (idempotent).
     *
     * TCK-602 (ADR-0051 §4) — rend le nombre de payables appariés : `0` est un « non apparié »,
     * que le journal distingue d'un succès.
     */
    public function applyEventToMatchingPayment(PaymentEvent $event): int
    {
        if ($event->type === PaymentEvent::TYPE_IGNORED) {
            return 0;
        }

        return DB::transaction(function () use ($event): int {
            $this->customDataCheckouts = [];
            $candidates = $this->paymentsForEvent($event);

            // TCK-593 (V2) — un événement qui ne retrouve aucun payable est de l'argent peut-être
            // encaissé et rattaché à rien : il laisse une trace. Identifiants seulement, aucune
            // donnée personnelle.
            if ($candidates === []) {
                // TCK-293 — un événement hors du périmètre de son autorité finit ici aussi : la trace
                // dit quelle intégration l'a authentifié.
                Log::warning('payment_webhook_unmatched', [
                    'provider' => $event->provider,
                    'transaction_id' => $event->transactionId,
                    'type' => $event->type,
                    'integration_id' => $event->authority?->integration?->id,
                    'agency_id' => $event->authority?->agencyId,
                ]);

                return 0;
            }

            $firstReceivedAt = PaymentDates::firstReceivedAt($event->provider, $event->type, $event->transactionId, $event->authority);
            foreach ($candidates as $payment) {
                if ($this->isAlreadyProcessed($payment, $event)) {
                    continue;
                }

                $this->applyStatusToPayment(
                    $payment,
                    $this->mapEventTypeToDriverStatus($event->type),
                    $event->metadata,
                    $event->transactionId,
                    $this->customDataCheckouts[spl_object_id($payment)] ?? null,
                    $firstReceivedAt,
                );
                $this->markAsProcessed($payment, $event);
            }

            return count($candidates);
        });
    }

    protected function mapEventTypeToDriverStatus(string $type): string
    {
        return match ($type) {
            PaymentEvent::TYPE_PAID => PaymentDriverStatus::SUCCESS,
            PaymentEvent::TYPE_FAILED => PaymentDriverStatus::FAILED,
            PaymentEvent::TYPE_REFUNDED => PaymentDriverStatus::REFUNDED,
            default => PaymentDriverStatus::PENDING,
        };
    }

    /**
     * Translate a provider status into a domain `PaymentStatus` and write
     * it on the payment row. Honors the existing `HasPaymentAttributes`
     * transition matrix — invalid transitions throw 422 from the model.
     *
     * @param  array<string,mixed>  $metadata
     * @param  string|null  $customDataCheckout  TCK-606 — le checkout qui relie au payable une commande
     *                                           appariée par `custom_data` : son montant figé et sa
     *                                           devise font foi, sans saut
     * @param  CarbonInterface|null  $firstReceivedAt  {@see PaymentDates::firstReceivedAt()}, maintenant à défaut
     */
    protected function applyStatusToPayment(Model $payment, string $providerStatus, array $metadata = [], ?string $transactionId = null, ?string $customDataCheckout = null, ?CarbonInterface $firstReceivedAt = null): void
    {
        $existingMeta = is_array($payment->metadata ?? null) ? $payment->metadata : [];

        // ADR-0039, amendement du 2026-12-25 — la date que porte ce paiement ou ce remboursement, jamais celle du traitement.
        $providerAt = is_string($metadata['provider_at'] ?? null) ? $metadata['provider_at'] : null;
        $at = PaymentDates::effective($providerAt, $this->checkoutOpenedAt($existingMeta, $customDataCheckout ?? $transactionId), $firstReceivedAt ?? now());
        if (in_array($providerStatus, [PaymentDriverStatus::SUCCESS, PaymentDriverStatus::REFUNDED], true)) {
            $type = $providerStatus === PaymentDriverStatus::SUCCESS ? PaymentEvent::TYPE_PAID : PaymentEvent::TYPE_REFUNDED;
            $existingMeta = PaymentDates::trace($existingMeta, $type, $transactionId, $providerAt);
        }

        $current = $this->currentPaymentStatus($payment);
        $doublon = false;
        $doublonRenduAvant = [DuplicatePayments::totalRendu($existingMeta, false), DuplicatePayments::totalRendu($existingMeta, true)];
        // P206.04 — la part de pénalité rendue compte au remboursement : le constaté le porte entier.
        $rentRefundedBefore = (float) ($payment->refund_amount ?? 0);
        $feeRefundedBefore = $payment instanceof LeasePayment ? (float) ($payment->late_fee_refund_amount ?? 0) : 0.0;

        // TCK-2778 — un événement du checkout de la pénalité SEULE ne dit rien du loyer : il ne
        // passe ni par la matrice des statuts, ni par `settled_by`, ni par le remboursement du loyer
        // (le repli de `isSettledBy` sur `gateway_events` le prendrait pour le règlement du loyer).
        if ($payment instanceof LeasePayment && $this->isLateFeeAloneTransaction($existingMeta, $transactionId)) {
            $this->applyLateFeeAloneStatus($payment, $providerStatus, $metadata, (string) $transactionId, $existingMeta, $at);

            return;
        }

        // Already paid / refunded — never regress to pending. We still log
        // the late event in metadata for traceability.
        if ($current === PaymentStatus::Paid && $providerStatus === PaymentDriverStatus::PENDING) {
            $payment->metadata = array_merge($existingMeta, ['gateway_late_event' => array_merge($existingMeta['gateway_late_event'] ?? [], [now()->toIso8601String()])]);
            $payment->save();

            return;
        }

        switch ($providerStatus) {
            case PaymentDriverStatus::SUCCESS:
                // TCK-593 (vérification adverse, V3) — un encaissement en ligne sur un payable DÉJÀ
                // réglé (espèces enregistrées pendant qu'un checkout était ouvert, second checkout)
                // ne solde rien : il est marqué comme double encaissement, et l'agence prévenue
                // pour rembourser. Un rejeu du MÊME règlement (vérification forcée) n'est pas un
                // doublon. VERIF-596 passe 5 (M-E) — de même sur une échéance ANNULÉE par un
                // renouvellement (checkout ouvert avant, confirmé après) : elle n'est plus due,
                // l'encaissement est à rembourser, et la matrice refuserait `cancelled → paid`.
                // TCK-872 (P39.02) — de même sur un payable REMBOURSÉ (second checkout resté
                // ouvert, payé après le remboursement du premier) : la matrice refuse
                // `refunded → paid`, et le 422 annulait toute trace de l'encaissement.
                if (in_array($current, [PaymentStatus::Paid, PaymentStatus::Cancelled, PaymentStatus::Refunded], true)) {
                    // Rien n'a soldé une échéance annulée : seul un doublon déjà marqué pour CE
                    // règlement (rejeu) n'est pas recompté. Une échéance remboursée a été soldée :
                    // le règlement remboursé, rejoué (vérification forcée), n'est pas un doublon.
                    $marked = in_array($transactionId, array_column(
                        is_array($existingMeta['gateway_duplicate_payment'] ?? null) ? $existingMeta['gateway_duplicate_payment'] : [],
                        'transaction_id',
                    ), true);
                    $counted = match ($current) {
                        PaymentStatus::Paid => $this->isSettledBy($existingMeta, $transactionId),
                        PaymentStatus::Refunded => $marked || $this->isSettledBy($existingMeta, $transactionId),
                        default => $marked,
                    };
                    if (! $counted) {
                        $existingMeta = $this->inscrireLeDoublon($payment, $existingMeta, $transactionId, $customDataCheckout, $at, $this->montantDuDoublon($payment, $existingMeta, $metadata, $customDataCheckout ?? $transactionId));
                        $this->notifyDuplicatePayment($payment, $existingMeta);
                        $doublon = true;
                    }
                    break;
                }

                // TCK-606 (ADR-0046, amendement du 2026-11-16, point 2) — une commande appariée par
                // `custom_data` se compare au checkout qui la relie au payable, dans SA devise.
                $initiation = $this->initiationFor($existingMeta, $customDataCheckout ?? $transactionId);
                if ($customDataCheckout !== null) {
                    $this->assertReportedAmountMatchesCheckout($payment, $metadata, $initiation);
                } else {
                    $this->assertReportedAmountCoversPayment($payment, $metadata, $initiation['amount']);
                }
                // ADR-0160, point 5 — l'acompte et le solde se jugent sur la réservation : ce qui dépasse son reste dû est à rendre.
                $resteDu = $this->resteDuDeLaReservation($payment);
                if ($resteDu !== null && $resteDu <= 0) {
                    $existingMeta = $this->inscrireLeDoublon($payment, $existingMeta, $transactionId, $customDataCheckout, $at, $this->montantDuDoublon($payment, $existingMeta, $metadata, $customDataCheckout ?? $transactionId));
                    $this->writeStatus($payment, PaymentStatus::Cancelled);
                    $this->notifyDuplicatePayment($payment, $existingMeta, enReservation: true);
                    $doublon = true;
                    break;
                }
                if ($resteDu !== null) {
                    $encaisse = (float) ($initiation['amount'] ?? $payment->amount);
                    $enTrop = $encaisse - $resteDu;
                    $payment->amount = min((float) $payment->amount, $encaisse, $resteDu);
                    if ($enTrop > 0) {
                        $existingMeta = $this->inscrireLeDoublon($payment, $existingMeta, $transactionId, $customDataCheckout, $at, $enTrop, DuplicatePayments::KIND_EXCESS);
                        $this->notifyDuplicatePayment($payment, $existingMeta, enReservation: true);
                        $doublon = true;
                    }
                }
                $this->writeStatus($payment, PaymentStatus::Paid);
                // TCK-593 — loyer et pénalité réglés ensemble : la pénalité est acquittée dans la
                // MÊME sauvegarde que le loyer. `late_fee_included` a été figé à l'initiation DE CE
                // CHECKOUT ; un réglage d'agence changé depuis ne décide rien ici.
                if ($payment instanceof LeasePayment && $initiation['late_fee_included'] === true) {
                    if ($payment->late_fee_paid_at === null) {
                        $payment->late_fee_paid_at = $at;
                    } else {
                        // Passe 2 (observation retenue) — la pénalité de ce checkout a été réglée
                        // ENTRE-TEMPS à l'agence (session du fournisseur plus longue que la fenêtre de
                        // réutilisation, ou passage outre du personnel) : sa part est encaissée deux
                        // fois. Marquée et signalée comme en V3, au montant de la pénalité. Repli
                        // (entrée sans `late_fee_amount`) : la pénalité de l'échéance, celle-là même
                        // qui a été réglée — jamais `remaining_amount`, déjà nul après `writeStatus`.
                        $feePart = $initiation['late_fee_amount']
                            ?? $this->roundToCurrencyUnit((float) $payment->late_fee_amount, $payment);
                        $existingMeta = $this->inscrireLeDoublon($payment, $existingMeta, $transactionId, $customDataCheckout, $at, $feePart, DuplicatePayments::KIND_LATE_FEE);
                        $this->notifyDuplicatePayment($payment, $existingMeta, 'late_fee');
                        $doublon = true;
                    }
                }
                if ($transactionId !== null) {
                    $existingMeta['gateway'] = array_merge(
                        is_array($existingMeta['gateway'] ?? null) ? $existingMeta['gateway'] : [],
                        ['settled_by' => $transactionId],
                    );
                }
                // Les trois payables portent `paid_at` (la facture depuis TCK-3750) : posée une seule fois.
                $payment->paid_at ??= $at;
                // La quittance du lien et le résumé du lundi courent depuis l'enregistrement (TCK-1342, TCK-3623) : une date
                // vraie mais ancienne fermerait le premier trop tôt et sortirait le loyer du second.
                if ($payment instanceof LeasePayment) {
                    $payment->marked_paid_at ??= now();
                }
                break;
            case PaymentDriverStatus::FAILED:
                // TCK-593 — un échec de paiement en ligne ne change pas l'état du LOYER. Écrire
                // `failed` sortait l'échéance de tous les circuits (pénalités, relances,
                // `mark-paid` manuel) : un checkout Wave expiré suffisait à la figer. L'échec
                // reste tracé, sur l'échéance qui garde son statut ouvert.
                // ADR-0160, point 1 — de même pour un acompte et une facture : l'échec tient à l'essai.
                if ($current !== PaymentStatus::Paid && $current !== PaymentStatus::Refunded || $payment instanceof LeasePayment) {
                    $gateway = is_array($existingMeta['gateway'] ?? null) ? $existingMeta['gateway'] : [];
                    // TCK-593 (passe 2, N1) — seul l'échec du checkout COURANT le ferme. L'échec
                    // d'un checkout de l'historique (abandonné, puis expiré chez le fournisseur) se
                    // trace sur SON entrée : écrit dans `last_failed_at`, il fermait le checkout
                    // vivant, et le clic suivant en ouvrait un troisième.
                    // TCK-961 (P39.06) — l'échec de la transaction qui a SOLDÉ l'échéance ne dit
                    // rien d'un checkout ouvert : il est ignoré, et ne reste que dans `gateway_events`.
                    $settledByIt = $transactionId !== null && ($gateway['settled_by'] ?? null) === $transactionId;
                    if ($settledByIt) {
                        break;
                    }
                    if ($transactionId === null || $transactionId === ($gateway['transaction_id'] ?? null)) {
                        // La date est celle de l'échec, pas de sa dernière relecture (la page de retour interroge en boucle).
                        if (! self::essaiCourantEchoue($gateway)) {
                            $gateway['last_failed_at'] = now()->toIso8601String();
                            unset($gateway['resumed_at']);
                        }
                    } elseif (is_array($gateway['transactions'] ?? null)) {
                        foreach ($gateway['transactions'] as $i => $entry) {
                            if (($entry['transaction_id'] ?? null) === $transactionId) {
                                $gateway['transactions'][$i]['failed_at'] = now()->toIso8601String();
                            }
                        }
                    }
                    $existingMeta['gateway'] = $gateway;
                }
                break;
            case PaymentDriverStatus::REFUNDED:
                // TCK-871 (P39.01) — seul le remboursement du règlement qui a SOLDÉ le payable le
                // rembourse. Celui d'un double encaissement (second checkout, checkout payé après
                // des espèces), que la notification `payment.duplicate` demande, se note sur son
                // entrée : il passait le loyer encaissé à `refunded`. `isSettledBy` seul ne suffit
                // pas : son repli sur `gateway_events` reconnaît aussi le `paid` journalisé du
                // doublon.
                if ($current === PaymentStatus::Paid
                    && $this->isSettledBy($existingMeta, $transactionId)
                    && ! $this->isMarkedDuplicate($existingMeta, $transactionId)) {
                    // TCK-873 (P39.03) — la même écriture que le geste manuel
                    // (`BookingPaymentService::refund`) : sans `refund_amount`, le payable remboursé
                    // comptait son montant entier comme reçu (`paid_amount`).
                    $existingMeta = $this->rembourserLeReglement($payment, $existingMeta, $metadata, $transactionId, $at);
                } elseif (! $this->isMarkedDuplicate($existingMeta, $transactionId)
                    && ! (in_array($current, [PaymentStatus::Paid, PaymentStatus::Refunded], true) && $this->isSettledBy($existingMeta, $transactionId))) {
                    // TCK-889 (P39.04) — un remboursement reçu AVANT le paiement de sa transaction
                    // (Wave : « Events may arrive out of order ») ne trouve rien à rembourser. Marqué
                    // traité sans effet, il était perdu : le `paid` suivant soldait le payable, et sa
                    // relivraison était dédupliquée. Il attend ce `paid`, qui l'applique.
                    $gateway = is_array($existingMeta['gateway'] ?? null) ? $existingMeta['gateway'] : [];
                    $gateway['pending_refund'] = array_merge(
                        is_array($gateway['pending_refund'] ?? null) ? $gateway['pending_refund'] : [],
                        [[
                            'transaction_id' => $transactionId,
                            'amount' => $metadata['amount'] ?? null,
                            'currency' => $metadata['currency'] ?? null,
                            'refund_cumulative' => ($metadata['refund_cumulative'] ?? false) === true,
                            'at' => $at->toIso8601String(),
                        ]],
                    );
                    $existingMeta['gateway'] = $gateway;
                    Log::warning('payment_webhook_refund_before_paid', [
                        'payable' => $payment::class,
                        'payable_id' => $payment->getKey(),
                        'transaction_id' => $transactionId,
                    ]);
                } else {
                    $existingMeta = $this->markDuplicateRefunded($payment, $existingMeta, $transactionId, $metadata, $at);
                }
                break;
            case PaymentDriverStatus::PENDING:
            default:
                if ($current === null || $current === PaymentStatus::Pending) {
                    $this->writeStatus($payment, PaymentStatus::Pending);
                }
        }

        $refundedAt = $at;
        if ($providerStatus === PaymentDriverStatus::SUCCESS) {
            // P315.06 — le remboursement qui attendait ce `paid` garde sa propre date.
            $refundedAt = $this->pendingRefundAt($existingMeta['gateway']['pending_refund'] ?? null, $transactionId) ?? $at;
            $existingMeta = $this->applyPendingRefund($payment, $existingMeta, $transactionId);
        }

        // TCK-961 (P39.06) — le `metadata` de l'événement n'est plus fusionné à la racine : un `failed`
        // ou un `refunded` reçu après le `paid` y remplaçait `amount`, `currency` et `event`, et la
        // trace du règlement se perdait. Il est rangé sous l'entrée de l'événement (`markAsProcessed`).
        $payment->metadata = $existingMeta;
        $payment->save();

        // TCK-2052 (ADR-0039, amendement du 2026-10-23) — un remboursement appliqué par cet
        // événement (branche `REFUNDED` ou `applyPendingRefund`) est de l'argent déjà sorti : un
        // `Payout` constaté de la part neuve, dans la transaction de l'événement. Jugé APRÈS la
        // sauvegarde : le règlement que lit `isSettledByPlatform` est alors celui de l'événement.
        // ADR-0159, point 11 — le doublon rendu par l'intégration de l'agence est un débit de son relevé ; celui de la plateforme, non.
        $doublonRendu = $this->constaterLeDoublonRendu($payment, $doublonRenduAvant);
        if ($payment instanceof LeasePayment || $payment instanceof BookingPayment) {
            $rentPart = (float) ($payment->refund_amount ?? 0) - $rentRefundedBefore;
            $feePart = $payment instanceof LeasePayment ? (float) ($payment->late_fee_refund_amount ?? 0) - $feeRefundedBefore : 0.0;
            $refundedPart = $rentPart + $feePart;
            if ($refundedPart > 0) {
                // La part en double de ce même règlement est rendue par le même débit : un seul constaté, au total.
                app(ObservedRefundPayout::class)->record($payment, $refundedPart + $doublonRendu, $refundedAt);
                $doublonRendu = 0.0;
                // TCK-2151 (ADR-0039, amendement du 2026-10-24, point 2) — quel que soit l'encaisseur :
                // la part déjà reversée au bailleur donne une reprise, imputée au reversement suivant.
                // TCK-4006 (P346.01, point 7) — loyer et pénalité, chacun sur ce que le bailleur en a reçu.
                $clawedBack = app(PayoutClawbacks::class)->recordRefund($payment, $rentPart, $refundedAt);
                if ($payment instanceof LeasePayment) {
                    $clawedBack = app(PayoutClawbacks::class)->recordLateFeeRefund($payment, $feePart, $refundedAt) || $clawedBack;
                }
                // TCK-2320 (P39.07) — une ligne d'un reversement de la plateforme déjà versé est
                // signalée, sans montant ; le locataire et le bailleur sont avertis du remboursement.
                app(PlatformPayoutRefundSignal::class)->record($payment, $refundedAt);
                // TCK-3744 (P320.03) — l'acompte de même : son client et son bailleur.
                event($payment instanceof LeasePayment
                    ? new LeasePaymentRefunded((int) $payment->getKey(), $refundedPart, clawedBack: $clawedBack)
                    : new BookingPaymentRefunded((int) $payment->getKey(), $refundedPart));
            }
        }

        if ($doublonRendu > 0) {
            app(ObservedRefundPayout::class)->recordDuplicate($payment, $doublonRendu, $refundedAt);
        }

        // TCK-3742 (P320.02) — l'encaissement à rembourser ouvre la tâche de l'agence, après la validation.
        if ($doublon) {
            $this->suivreLeDoublon($payment);
        }
        // Le doublon rendu par le fournisseur l'éteint, comme « Doublon remboursé ».
        if ($providerStatus === PaymentDriverStatus::REFUNDED && $payment instanceof Invoice) {
            app(InvoiceRefundTaskService::class)->closeIfSettled($payment);
        }
        if ($providerStatus === PaymentDriverStatus::REFUNDED && $payment instanceof LeasePayment) {
            app(LeaseDuplicateRefundTaskService::class)->closeIfSettled($payment);
        }

        // TCK-873 (P39.03) — un acompte remboursé par le fournisseur clôt la tâche de remboursement,
        // comme le geste manuel.
        if ($payment instanceof BookingPayment
            && ($providerStatus === PaymentDriverStatus::REFUNDED || ($current !== PaymentStatus::Refunded && $this->currentPaymentStatus($payment) === PaymentStatus::Refunded))) {
            $payment->loadMissing('booking');
            if ($payment->booking !== null) {
                app(BookingRefundTaskService::class)->closeIfSettled($payment->booking);
            }
        }

        // TCK-3739 (P315.04) — un relevé déjà importé porte peut-être son crédit : proposé, jamais confirmé d'office.
        if (($payment instanceof LeasePayment || $payment instanceof BookingPayment)
            && $current !== PaymentStatus::Paid && $this->currentPaymentStatus($payment) === PaymentStatus::Paid) {
            RematchAfterManualSettlementJob::pour($payment);
        }

        // TCK-602 (ADR-0051 §2) — UNE quittance par échéance : l'événement part à la seule
        // transition vers `paid` (webhook, rejeu ou `verify()`), jamais sur un événement rejoué
        // d'une échéance déjà soldée. Distribué après la validation de la transaction.
        if ($payment instanceof LeasePayment && $current !== PaymentStatus::Paid && $this->currentPaymentStatus($payment) === PaymentStatus::Paid) {
            event(new LeasePaymentSettledOnline((int) $payment->getKey()));
        }

        // TCK-594 (ADR-0039 §7) — une facture soldée par la passerelle est émise : un brouillon
        // payé ainsi reçoit son numéro comme par `InvoiceService::markPaid`.
        if ($payment instanceof Invoice && $this->currentPaymentStatus($payment) === PaymentStatus::Paid) {
            app(InvoiceNumberAllocator::class)->allocate($payment);
        }

        // TCK-3740 (P320.01) — l'acompte et la facture préviennent leurs parties, à la même seule transition.
        if ($current !== PaymentStatus::Paid && $this->currentPaymentStatus($payment) === PaymentStatus::Paid) {
            match (true) {
                $payment instanceof BookingPayment => event(new BookingPaymentSettledOnline((int) $payment->getKey())),
                $payment instanceof Invoice => event(new InvoiceSettledOnline((int) $payment->getKey())),
                default => null,
            };
        }
    }

    /**
     * L'ouverture du checkout de cette transaction : son entrée de l'historique, sinon le checkout courant s'il est le sien.
     *
     * @param  array<string,mixed>  $meta
     */
    private function checkoutOpenedAt(array $meta, ?string $transactionId): ?string
    {
        $gateway = is_array($meta['gateway'] ?? null) ? $meta['gateway'] : [];
        foreach ([...(is_array($gateway['transactions'] ?? null) ? $gateway['transactions'] : []), $gateway] as $entry) {
            if ($transactionId !== null && is_array($entry) && ($entry['transaction_id'] ?? null) === $transactionId && is_string($entry['initiated_at'] ?? null)) {
                return $entry['initiated_at'];
            }
        }

        return null;
    }

    /** La date du remboursement de CETTE transaction reçu avant son `paid` ; la dernière, celle que l'on applique. */
    protected function pendingRefundAt(mixed $pending, ?string $transactionId): ?CarbonImmutable
    {
        $at = null;
        foreach (is_array($pending) ? $pending : [] as $entry) {
            if ($transactionId !== null && ($entry['transaction_id'] ?? null) === $transactionId && is_string($entry['at'] ?? null)) {
                $at = CarbonImmutable::parse($entry['at']);
            }
        }

        return $at;
    }

    /**
     * Guard against under-payment: a `paid` webhook must not settle an invoice
     * for less than it was issued. We only compare when the gateway reported a
     * numeric amount in the SAME currency/unit as our stored `amount` (true for
     * Wave/OM in XOF, which report the integer major-unit amount 1:1). When the
     * basis is unknown (e.g. Lemon Squeezy reports cents/USD) we skip rather
     * than risk rejecting a legitimate settlement. Over-payment is allowed.
     *
     * @param  array<string,mixed>  $metadata
     */
    protected function assertReportedAmountCoversPayment(Model $payment, array $metadata, ?float $frozenAmount = null): void
    {
        $reported = $metadata['amount'] ?? null;
        $reportedCurrency = isset($metadata['currency']) ? strtoupper((string) $metadata['currency']) : null;
        if (! is_numeric($reported) || $reportedCurrency === null) {
            return;
        }

        $currency = $payment->currency ?? null;
        $expectedCurrency = is_object($currency) && property_exists($currency, 'value')
            ? strtoupper((string) $currency->value)
            : (is_string($currency) ? strtoupper($currency) : null);

        // Only enforce on a same-currency basis — a differing currency means a
        // different unit we can't safely compare here.
        if ($expectedCurrency === null || $reportedCurrency !== $expectedCurrency) {
            return;
        }

        // TCK-593 — la comparaison porte sur le montant FIGÉ à l'initiation. Une pénalité
        // appliquée — ou un réglage d'agence changé — entre l'ouverture du checkout et le webhook
        // ferait sinon refuser un paiement légitime.
        $frozen = $frozenAmount ?? (is_array($payment->metadata ?? null) ? ($payment->metadata['gateway_expected_amount'] ?? null) : null);
        $expected = is_numeric($frozen) ? (float) $frozen : $this->amountDue($payment);
        if ($expected === null) {
            return;
        }

        $paid = (float) $reported;

        // 0.01 tolerance absorbs float/rounding noise; anything materially below
        // the issued amount is an under-payment and must not settle.
        abort_code_if(
            $paid + 0.01 < $expected,
            422,
            'payment.amount_short',
        );
    }

    /**
     * TCK-606 (ADR-0046, amendement du 2026-11-16, point 2) — la garde du chemin `custom_data`, qui
     * ne saute jamais : le montant rapporté doit exister, être dans la devise DU CHECKOUT (notée à
     * l'initiation, à défaut celle du payable) et couvrir le montant figé de ce checkout. Une autre
     * devise rend 422 `payment.currency_mismatch` ; un montant absent ou inférieur, 422
     * `payment.amount_short`.
     *
     * @param  array<string,mixed>  $metadata
     * @param  array{amount: float|null, currency?: string|null}  $initiation
     */
    protected function assertReportedAmountMatchesCheckout(Model $payment, array $metadata, array $initiation): void
    {
        $reported = $metadata['amount'] ?? null;
        $reportedCurrency = isset($metadata['currency']) ? strtoupper((string) $metadata['currency']) : null;
        $checkoutCurrency = strtoupper((string) ($initiation['currency'] ?? $this->paymentCurrency($payment)));

        abort_code_if($reportedCurrency !== $checkoutCurrency, 422, 'payment.currency_mismatch');

        $expected = $initiation['amount'] ?? $this->amountDue($payment);
        abort_code_if(! is_numeric($reported) || $expected === null, 422, 'payment.amount_short');
        abort_code_if((float) $reported + 0.01 < (float) $expected, 422, 'payment.amount_short');
    }

    /**
     * @param  array{late_fee_included: bool, late_fee_amount: float}|null  $frozen  la part de
     *                                                                               pénalité figée avec le montant (P65.02)
     */
    protected function recordInitiation(Model $payment, PaymentProvider $provider, CheckoutSession $session, float $amount, ?Integration $integration = null, ?array $frozen = null): void
    {
        $existingMeta = is_array($payment->metadata ?? null) ? $payment->metadata : [];
        $lateFeeIncluded = $frozen['late_fee_included'] ?? ($payment instanceof LeasePayment && $this->lateFeeIncluded($payment));

        // TCK-593 (V2) — l'historique des checkouts émis : le webhook d'un checkout antérieur
        // retrouve encore son payable, et le montant figé DE CE CHECKOUT.
        $previous = is_array($existingMeta['gateway'] ?? null) ? $existingMeta['gateway'] : [];
        $transactions = is_array($previous['transactions'] ?? null) ? $previous['transactions'] : [];
        $transactions[] = [
            'transaction_id' => $session->transactionId,
            'provider' => $provider->value,
            // TCK-293 (ADR-0046 §5) — l'intégration qui initie : seul son propriétaire (son agence,
            // ou la plateforme) pourra solder CE checkout par webhook.
            'integration_id' => $integration?->id,
            'amount' => $amount,
            // TCK-606 (ADR-0046, amendement du 2026-11-16) — la devise DE CE CHECKOUT : le chemin
            // `custom_data` compare la commande rapportée à ce montant, dans cette devise, sans saut.
            'currency' => strtoupper($this->paymentCurrency($payment)),
            'late_fee_included' => $lateFeeIncluded,
            // La part de pénalité de CE montant : un webhook tardif sur une pénalité réglée entre-temps
            // à l'agence la marque en double, à ce montant.
            'late_fee_amount' => $frozen['late_fee_amount'] ?? ($lateFeeIncluded ? $this->roundToCurrencyUnit($payment->lateFeeOutstanding(), $payment) : 0.0),
            'initiated_at' => now()->toIso8601String(),
        ];

        $payment->fill([
            'transaction_id' => $session->transactionId,
            'metadata' => array_merge($existingMeta, [
                // TCK-593 — le montant demandé est FIGÉ ici : la garde de sous-paiement compare le
                // webhook à lui, et le rapprochement bancaire le cherche sur la ligne de relevé.
                'gateway_expected_amount' => $amount,
                'late_fee_included' => $lateFeeIncluded,
                'gateway' => array_filter([
                    'provider' => $provider->value,
                    'transaction_id' => $session->transactionId,
                    'integration_id' => $integration?->id,
                    'checkout_url' => $session->checkoutUrl,
                    'initiated_at' => now()->toIso8601String(),
                    'transactions' => $transactions,
                    // TCK-602 — l'échec du checkout précédent survit à la nouvelle tentative : la
                    // console des paiements le compte (`PaymentSupervisionService`).
                    'last_failed_at' => $previous['last_failed_at'] ?? null,
                ], fn ($value) => $value !== null),
            ]),
        ]);

        // Stamp the payment_method field so the consolidated history
        // surfaces the right channel without requiring a join.
        if (in_array('payment_method', $payment->getFillable(), true)) {
            $payment->payment_method = $provider->paymentMethod()->value;
        }

        $payment->save();
    }

    /**
     * TCK-3486 (P294.01) — les payables que cet événement solderait, sans rien y écrire.
     *
     * @return array<int, Model>
     */
    public function payablesDesignesPar(PaymentEvent $event): array
    {
        return DB::transaction(fn (): array => $this->paymentsForEvent($event));
    }

    /**
     * Les payables que rapproche cet événement, verrouillés.
     *
     * TCK-293 (ADR-0046 §5) — dans le périmètre de l'autorité de l'événement, sur LES TROIS chemins
     * d'appariement : l'agence de l'intégration qui a validé (la plateforme n'est pas bornée par
     * agence), puis le propriétaire de l'intégration qui a initié le checkout, quand il est
     * enregistré. Sans autorité, rien.
     *
     * @return array<int, Model>
     */
    protected function paymentsForEvent(PaymentEvent $event): array
    {
        $authority = $event->authority;
        if ($authority === null) {
            return [];
        }

        // ADR-0160, point 5 — le trop-perçu se juge sur la réservation : elle se verrouille avant ses paiements, comme à la
        // fermeture et à l'encaissement à la main.
        $indice = $event->metadata['custom_data'] ?? null;
        $this->verrouillerLesReservations(BookingPayment::query()
            ->where('transaction_id', $event->transactionId)
            ->orWhereJsonContains('metadata->gateway->transactions', [['transaction_id' => $event->transactionId]])
            ->when(is_array($indice) && ($indice['payment_type'] ?? null) === BookingPayment::class && ! empty($indice['payment_id']),
                fn (Builder $q) => $q->orWhere('id', (int) $indice['payment_id']))
            ->pluck('booking_id')->all());

        $matches = [];
        foreach (self::PAYABLES as $class) {
            $rows = $this->withinAuthority($class::query(), $class, $authority)
                ->where('transaction_id', $event->transactionId)
                ->lockForUpdate()
                ->get();
            foreach ($rows as $row) {
                $matches[] = $row;
            }
        }

        // TCK-593 (V2) — le webhook d'un checkout ANTÉRIEUR : son identifiant n'est plus dans
        // `transaction_id`, il est dans l'historique.
        if ($matches === []) {
            foreach (self::PAYABLES as $class) {
                $rows = $this->withinAuthority($class::query(), $class, $authority)
                    ->whereJsonContains('metadata->gateway->transactions', [['transaction_id' => $event->transactionId]])
                    ->lockForUpdate()
                    ->get();
                foreach ($rows as $row) {
                    $matches[] = $row;
                }
            }
        }

        // Un identifiant du fournisseur qui désigne un payable hors de l'autorité ne se rattrape pas
        // par `custom_data` : le repli ne joue que si aucun chemin n'a rien trouvé.
        $byTransaction = $matches !== [];
        $matches = array_values(array_filter(
            $matches,
            fn (Model $row): bool => $this->initiatedWithinAuthority($row, $event->transactionId, $authority),
        ));

        // Lemon Squeezy embeds our payment hint in custom_data — fall
        // back to that when the transaction id matching missed.
        //
        // TCK-606 (ADR-0046, amendement du 2026-11-16) — ce chemin désigne un payable par son
        // identifiant, que le fournisseur nous renvoie : il n'apparie qu'un payable dont le checkout
        // COURANT a été ouvert chez ce fournisseur, par une intégration NOTÉE du propriétaire de
        // l'autorité. Un payable jamais initié (échéance réglée en espèces, facture neuve) n'est
        // jamais soldé ici, sous aucune autorité — plateforme comprise (M-1).
        if (! $byTransaction && ! empty($event->metadata['custom_data']['payment_id'])) {
            $paymentId = (int) $event->metadata['custom_data']['payment_id'];
            $type = (string) ($event->metadata['custom_data']['payment_type'] ?? '');
            if ($paymentId > 0 && in_array($type, self::PAYABLES, true)) {
                $row = $this->withinAuthority($type::query(), $type, $authority)
                    ->whereKey($paymentId)
                    ->lockForUpdate()
                    ->first();
                $checkout = $row !== null ? $this->customDataCheckout($row, $event->provider, $authority) : null;
                if ($row !== null && $checkout !== null) {
                    $this->customDataCheckouts[spl_object_id($row)] = $checkout;
                    $matches[] = $row;
                }
            }
        }

        return $matches;
    }

    /** @param  array<int, int|null>  $bookingIds */
    private function verrouillerLesReservations(array $bookingIds): void
    {
        $ids = array_values(array_unique(array_filter($bookingIds)));
        if ($ids !== []) {
            Booking::query()->withTrashed()->whereKey($ids)->orderBy('id')->lockForUpdate()->get(['id']);
        }
    }

    /**
     * TCK-606 — les payables appariés par `custom_data` pendant le rapprochement en cours, et le
     * checkout qui les relie à la commande : `spl_object_id` de la ligne → identifiant du checkout.
     *
     * @var array<int, string>
     */
    private array $customDataCheckouts = [];

    /**
     * TCK-606 (ADR-0046, amendement du 2026-11-16, point 1) — le checkout par lequel une commande
     * `custom_data` peut solder ce payable : le checkout COURANT, ouvert chez `$provider`, par une
     * intégration notée dont le propriétaire est celui de l'autorité. `null` sinon — et toujours pour
     * un payable jamais initié.
     */
    private function customDataCheckout(Model $payment, string $provider, WebhookAuthority $authority): ?string
    {
        $gateway = is_array($payment->metadata['gateway'] ?? null) ? $payment->metadata['gateway'] : [];
        $checkoutId = $gateway['transaction_id'] ?? null;
        if (($gateway['provider'] ?? null) !== $provider || ! is_string($checkoutId) || $checkoutId === '') {
            return null;
        }

        $integrationId = $this->initiatingIntegrationId($payment->metadata, $checkoutId);
        if ($integrationId === null) {
            return null;
        }

        $initiator = Integration::withTrashed()->whereKey($integrationId)->first(['id', 'agency_id', 'provider']);
        if ($initiator === null || $initiator->provider !== $provider) {
            return null;
        }

        return ($initiator->agency_id !== null ? (int) $initiator->agency_id : null) === $authority->agencyId
            ? $checkoutId
            : null;
    }

    /**
     * TCK-293 (ADR-0046 §5, AC3) — une intégration d'agence ne voit que les payables de son agence :
     * l'acompte par sa réservation, l'échéance par son bail, la facture par son agence.
     *
     * @param  Builder<Model>  $query
     * @param  class-string<Model>  $class
     * @return Builder<Model>
     */
    private function withinAuthority(Builder $query, string $class, WebhookAuthority $authority): Builder
    {
        if ($authority->isPlatform()) {
            return $query;
        }

        $agencyId = $authority->agencyId;

        return match ($class) {
            BookingPayment::class => $query->whereHas('booking', fn (Builder $q) => $q->where('agency_id', $agencyId)),
            LeasePayment::class => $query->whereHas('lease', fn (Builder $q) => $q->where('agency_id', $agencyId)),
            default => $query->where('agency_id', $agencyId),
        };
    }

    /**
     * TCK-293 (ADR-0046 §5) — si le checkout de cette transaction a enregistré l'intégration qui l'a
     * initié, son propriétaire (une agence, ou la plateforme) doit être celui de l'autorité. Un
     * checkout encaissé sur le compte de la plateforme ne se solde pas avec le secret d'une agence,
     * ni l'inverse. Un payable antérieur à l'enregistrement (aucune intégration notée) n'est borné
     * que par l'agence. Une intégration notée mais introuvable ne donne rien.
     */
    private function initiatedWithinAuthority(Model $payment, string $transactionId, WebhookAuthority $authority): bool
    {
        $integrationId = $this->initiatingIntegrationId(is_array($payment->metadata ?? null) ? $payment->metadata : [], $transactionId);
        if ($integrationId === null) {
            return true;
        }

        $initiator = Integration::withTrashed()->whereKey($integrationId)->first(['id', 'agency_id']);
        if ($initiator === null) {
            return false;
        }

        return ($initiator->agency_id !== null ? (int) $initiator->agency_id : null) === $authority->agencyId;
    }

    /** TCK-4102 — l'intégration qui a ouvert cette session, même retirée ; à défaut de trace, celle de l'agence. */
    private function openingIntegration(Model $payment, ?PaymentProvider $provider, string $transactionId): ?Integration
    {
        $id = $this->initiatingIntegrationId(is_array($payment->metadata ?? null) ? $payment->metadata : [], $transactionId);
        if ($id !== null) {
            return Integration::withTrashed()->find($id);
        }

        return $provider !== null ? $this->resolveIntegration($provider, $this->paymentAgencyId($payment)) : null;
    }

    /**
     * L'intégration qui a initié le checkout `$transactionId` : son entrée de l'historique si elle
     * existe (même sans intégration notée), sinon celle du checkout courant.
     *
     * @param  array<string,mixed>  $meta
     */
    private function initiatingIntegrationId(array $meta, string $transactionId): ?int
    {
        $gateway = is_array($meta['gateway'] ?? null) ? $meta['gateway'] : [];

        foreach (is_array($gateway['transactions'] ?? null) ? $gateway['transactions'] : [] as $entry) {
            if (is_array($entry) && ($entry['transaction_id'] ?? null) === $transactionId) {
                return is_numeric($entry['integration_id'] ?? null) ? (int) $entry['integration_id'] : null;
            }
        }

        return is_numeric($gateway['integration_id'] ?? null) ? (int) $gateway['integration_id'] : null;
    }

    /**
     * TCK-593 (V2) — le checkout encore OUVERT sur ce payable : émis il y a moins de
     * `payments.checkout_reuse_minutes`, et sans échec rapporté depuis. `null` sinon.
     *
     * @return array<string,mixed>|null
     */
    public function openCheckout(Model $payment): ?array
    {
        $gateway = is_array($payment->metadata ?? null) ? ($payment->metadata['gateway'] ?? null) : null;

        return $this->liveCheckout($gateway);
    }

    /**
     * Les règles d'un checkout encore ouvert, sur l'emplacement `$gateway` qui le décrit (celui du
     * loyer, `metadata.gateway` ; celui de la pénalité seule, `metadata.gateway.late_fee_checkout`,
     * TCK-2778). Extrait de {@see openCheckout()}, inchangé.
     *
     * @return array<string,mixed>|null
     */
    private function liveCheckout(mixed $gateway): ?array
    {
        return is_array($gateway) && $this->sessionVivante($gateway) && ! self::essaiCourantEchoue($gateway) ? $gateway : null;
    }

    /**
     * La session de cet essai peut-elle encore être payée : émise il y a moins de `payments.checkout_reuse_minutes`, ni
     * expirée par nous, ni écartée par le personnel.
     *
     * @param  array<string,mixed>  $gateway
     */
    private function sessionVivante(array $gateway): bool
    {
        if (empty($gateway['initiated_at']) || empty($gateway['checkout_url']) || empty($gateway['transaction_id']) || ! empty($gateway['expired_at'])) {
            return false;
        }

        $initiatedAt = Carbon::parse($gateway['initiated_at']);
        if ($initiatedAt->lt(now()->subMinutes((int) config('payments.checkout_reuse_minutes', 30)))) {
            return false;
        }

        // Passe 2, M5 — le personnel a passé outre (règlement reçu au guichet) : ce checkout ne
        // bloque plus rien ; payé quand même, il deviendra un double encaissement signalé.
        return empty($gateway['superseded_at']) || Carbon::parse($gateway['superseded_at'])->lt($initiatedAt);
    }

    /**
     * Passe 2, M5 — le personnel de l'agence passe outre au checkout ouvert pour enregistrer un
     * règlement reçu hors ligne. Le checkout est marqué `superseded_at` (sur la ligne et sur son
     * entrée de l'historique), avec le motif saisi. Pose l'attribut, la sauvegarde est celle de
     * l'appelant, qui journalise ensuite par `logCheckoutOverride`. Rend le checkout écarté, ou
     * `null` s'il n'y en avait pas.
     *
     * @return array<string,mixed>|null
     */
    public function supersedeOpenCheckout(Model $payment, string $reason): ?array
    {
        $open = $this->openCheckout($payment);
        if ($open === null) {
            return null;
        }

        $now = now()->toIso8601String();
        $meta = is_array($payment->metadata ?? null) ? $payment->metadata : [];
        $gateway = is_array($meta['gateway'] ?? null) ? $meta['gateway'] : [];
        $gateway['superseded_at'] = $now;
        $gateway['superseded_reason'] = $reason;
        foreach (is_array($gateway['transactions'] ?? null) ? $gateway['transactions'] : [] as $i => $entry) {
            if (($entry['transaction_id'] ?? null) === ($open['transaction_id'] ?? null)) {
                $gateway['transactions'][$i]['superseded_at'] = $now;
            }
        }
        $meta['gateway'] = $gateway;
        $payment->metadata = $meta;

        return $open;
    }

    /**
     * Le journal du passage outre : identifiants du checkout et geste, sans donnée personnelle —
     * le motif, texte libre, reste sur la ligne (`gateway.superseded_reason`).
     *
     * @param  array<string,mixed>  $open
     */
    public function logCheckoutOverride(Model $payment, ?User $by, array $open, string $gesture): void
    {
        activity(class_basename($payment))
            ->causedBy($by)
            ->performedOn($payment)
            ->withProperties([
                'gesture' => $gesture,
                'transaction_id' => $open['transaction_id'] ?? null,
                'provider' => $open['provider'] ?? null,
                'checkout_amount' => $this->openCheckoutAmount($payment, $open),
            ])
            ->event('open_checkout_overridden')
            ->log('open_checkout_overridden');
    }

    /**
     * Passe 2, N4 — un règlement MANUEL (espèces, virement saisi) le dit sur la ligne :
     * `metadata.gateway.settled_by = manual`. Sans cette marque, un checkout payé après coup ne se
     * distinguerait pas d'un règlement en ligne antérieur à `settled_by`. Pose l'attribut ; la
     * sauvegarde est celle de l'appelant.
     */
    public function markManualSettlement(Model $payment): void
    {
        $meta = is_array($payment->metadata ?? null) ? $payment->metadata : [];
        $meta['gateway'] = array_merge(
            is_array($meta['gateway'] ?? null) ? $meta['gateway'] : [],
            ['settled_by' => self::SETTLED_MANUALLY],
        );
        $payment->metadata = $meta;
    }

    /**
     * TCK-593 (V3) — un règlement manuel est refusé tant qu'un checkout est ouvert : l'argent
     * pourrait être encaissé deux fois.
     */
    public function assertNoOpenCheckout(Model $payment): void
    {
        $open = $this->openCheckout($payment);
        if ($open !== null) {
            $this->refuseOpenCheckout($payment, $open);
        }
    }

    /**
     * Passe 2, N2 — le 409 `checkout_in_progress` porte, en plus de son message, le checkout en
     * cours : son montant figé, sa devise, son ancienneté, et l'heure à partir de laquelle il ne
     * sera plus réutilisé. Le front l'affiche (« un paiement de X est en cours… ») au lieu d'un
     * refus nu. TCK-588 — une erreur codée (`payment.checkout_in_progress`), son message rendu
     * dans la langue de la requête ; le checkout est une donnée à côté du code.
     *
     * @param  array<string,mixed>  $open
     */
    public function refuseOpenCheckout(Model $payment, array $open, string $code = 'payment.checkout_in_progress'): never
    {
        $initiatedAt = Carbon::parse($open['initiated_at']);

        throw (new ApiError(409, $code))->with([
            'checkout' => [
                'amount' => $this->openCheckoutAmount($payment, $open),
                'currency' => $this->paymentCurrency($payment),
                'provider' => $open['provider'] ?? null,
                'initiated_at' => $initiatedAt->toIso8601String(),
                'age_minutes' => max(0, (int) $initiatedAt->diffInMinutes(now())),
                'retry_after' => $initiatedAt->copy()->addMinutes((int) config('payments.checkout_reuse_minutes', 30))->toIso8601String(),
            ],
        ]);
    }

    /**
     * Le montant figé du checkout ouvert : son entrée de l'historique, à défaut le dernier montant
     * figé de la ligne.
     *
     * @param  array<string,mixed>  $open
     */
    protected function openCheckoutAmount(Model $payment, array $open): ?float
    {
        $meta = is_array($payment->metadata ?? null) ? $payment->metadata : [];

        return $this->initiationFor($meta, isset($open['transaction_id']) ? (string) $open['transaction_id'] : null)['amount'];
    }

    /**
     * Le montant figé et l'inclusion de la pénalité DU checkout que rapporte l'événement — repli
     * sur la dernière initiation.
     *
     * @param  array<string,mixed>  $meta
     * @return array{amount: ?float, currency: ?string, late_fee_included: bool, late_fee_amount: ?float}
     */
    protected function initiationFor(array $meta, ?string $transactionId): array
    {
        $transactions = $meta['gateway']['transactions'] ?? [];
        foreach (is_array($transactions) ? $transactions : [] as $entry) {
            if ($transactionId !== null && ($entry['transaction_id'] ?? null) === $transactionId) {
                return [
                    'amount' => is_numeric($entry['amount'] ?? null) ? (float) $entry['amount'] : null,
                    'currency' => is_string($entry['currency'] ?? null) ? $entry['currency'] : null,
                    'late_fee_included' => ($entry['late_fee_included'] ?? false) === true,
                    'late_fee_amount' => is_numeric($entry['late_fee_amount'] ?? null) ? (float) $entry['late_fee_amount'] : null,
                ];
            }
        }

        return [
            'amount' => is_numeric($meta['gateway_expected_amount'] ?? null) ? (float) $meta['gateway_expected_amount'] : null,
            'currency' => null,
            'late_fee_included' => ($meta['late_fee_included'] ?? false) === true,
            'late_fee_amount' => null,
        ];
    }

    /**
     * Ce payable a-t-il été soldé par CE règlement ? `settled_by`, ou à défaut (règlements
     * antérieurs à TCK-593) un événement `paid` déjà journalisé pour lui.
     *
     * @param  array<string,mixed>  $meta
     */
    protected function isSettledBy(array $meta, ?string $transactionId): bool
    {
        // TCK-2778 — un checkout de la pénalité SEULE n'a jamais soldé le loyer, même si son `paid`
        // est journalisé dans `gateway_events` (le repli ci-dessous l'y prendrait).
        if ($transactionId === null || $this->isLateFeeAloneTransaction($meta, $transactionId)) {
            return false;
        }

        $gateway = is_array($meta['gateway'] ?? null) ? $meta['gateway'] : [];
        if (($gateway['settled_by'] ?? null) === $transactionId) {
            return true;
        }

        // Passe 2, N4 — un règlement ANTÉRIEUR à `settled_by` (vérifié par `verify()`, qui ne
        // journalise aucun événement) n'a ni marque ni événement : la ligne qui porte encore CETTE
        // transaction a été soldée par elle. Un règlement manuel, lui, pose `settled_by = manual`
        // (`markManualSettlement`) : son checkout payé ensuite reste un doublon.
        if (! array_key_exists('settled_by', $gateway) && ($gateway['transaction_id'] ?? null) === $transactionId) {
            return true;
        }

        foreach (is_array($meta['gateway_events'] ?? null) ? $meta['gateway_events'] : [] as $entry) {
            if (($entry['transaction_id'] ?? null) === $transactionId && ($entry['type'] ?? null) === PaymentEvent::TYPE_PAID) {
                return true;
            }
        }

        return false;
    }

    /**
     * TCK-873 (P39.03) — le montant remboursé que rapporte le pilote, plafonné au montant du
     * payable ; le montant entier à défaut. Un montant rapporté dans une autre devise que celle du
     * payable n'est pas comparable (Lemon Squeezy rapporte en USD) : le montant entier, aussi.
     *
     * @param  array<string,mixed>  $metadata
     */
    /**
     * TCK-1214 (P76.02, option (b)) — seul un remboursement TOTAL passe le payable à `refunded`. Un
     * remboursement partiel le laisse `paid` avec son `refund_amount` : l'encaissé, la clôture de la
     * plateforme et `PayoutCalculator` le comptent alors à hauteur de `montant − refund_amount`. Un
     * payable sans colonne `refund_amount` ne connaît que le remboursement total.
     *
     * @param  array<string,mixed>  $metadata
     */
    protected function applyRefund(Model $payment, array $metadata): void
    {
        if (! $this->hasColumn($payment, 'refund_amount')) {
            $this->writeStatus($payment, PaymentStatus::Refunded);

            return;
        }

        // P206.04 (ADR-0039, amendement du 2026-10-24, point 7) — un remboursement d'un checkout qui
        // portait la pénalité s'impute d'abord à elle, puis au loyer, et son plafond devient loyer +
        // pénalité. La part de pénalité va dans `late_fee_refund_amount` ; `refund_amount` reste
        // plafonné au loyer, et `late_fee_paid_at` garde sa valeur (une pénalité rendue est remise).
        $lateFee = $payment instanceof LeasePayment ? $this->checkoutLateFee($payment) : 0.0;
        $refund = $this->reportedRefundAmount($payment, $metadata, $lateFee);
        if ($lateFee > 0) {
            $feePart = min($refund, $lateFee);
            $payment->late_fee_refund_amount = $feePart;
            $refund -= $feePart;
        }
        $payment->refund_amount = $refund;
        if ($refund >= (float) $payment->amount) {
            $this->writeStatus($payment, PaymentStatus::Refunded);
        }
    }

    /**
     * P206.04 — la pénalité que portait le checkout qui a soldé ce loyer : celle figée à son
     * initiation, à défaut la pénalité de l'échéance (le repli de `applyStatusToPayment`) ; 0 si ce
     * checkout ne la portait pas, ou si elle n'a pas été acquittée.
     */
    protected function checkoutLateFee(LeasePayment $payment): float
    {
        $meta = is_array($payment->metadata ?? null) ? $payment->metadata : [];
        $settledBy = $meta['gateway']['settled_by'] ?? null;
        if (! is_string($settledBy) || $settledBy === '' || $payment->late_fee_paid_at === null) {
            return 0.0;
        }

        $initiation = $this->initiationFor($meta, $settledBy);
        if ($initiation['late_fee_included'] !== true) {
            return 0.0;
        }
        // ADR-0159, point 8 — payée deux fois, la pénalité de CE checkout est un doublon : celle gardée a été réglée ailleurs.
        foreach (is_array($meta['gateway_duplicate_payment'] ?? null) ? $meta['gateway_duplicate_payment'] : [] as $entry) {
            if (($entry['transaction_id'] ?? null) === $settledBy && ($entry['kind'] ?? null) === DuplicatePayments::KIND_LATE_FEE) {
                return 0.0;
            }
        }

        return (float) ($initiation['late_fee_amount'] ?? $this->roundToCurrencyUnit((float) $payment->late_fee_amount, $payment));
    }

    protected function reportedRefundAmount(Model $payment, array $metadata, float $lateFee = 0.0): float
    {
        $amount = (float) ($payment instanceof Invoice ? $payment->total_amount : $payment->amount) + $lateFee;
        $reported = $metadata['amount'] ?? null;
        $reportedCurrency = isset($metadata['currency']) ? strtoupper((string) $metadata['currency']) : null;

        if (! is_numeric($reported) || (float) $reported <= 0) {
            return $amount;
        }
        if ($reportedCurrency !== null && $reportedCurrency !== strtoupper($this->paymentCurrency($payment))) {
            return $amount;
        }

        return min((float) $reported, $amount);
    }

    /**
     * TCK-3746 (P320.04) — une facture n'a ni colonne de remboursement ni statut `refunded` : la somme
     * rendue et sa date se notent ici, {@see InvoiceRefundNote} les relit, et son statut ne bouge pas. Un
     * rejeu du même remboursement n'écrit rien et ne prévient personne.
     *
     * @param  array<string,mixed>  $meta
     * @param  array<string,mixed>  $reported
     * @return array<string,mixed>
     */
    protected function noteInvoiceRefund(Model $payment, array $meta, array $reported, ?string $transactionId, string $at): array
    {
        if (! $payment instanceof Invoice) {
            return $meta;
        }

        $amount = $this->reportedRefundAmount($payment, $reported);
        $newPart = $amount - (InvoiceRefundNote::of($meta)['amount'] ?? 0.0);
        if ($newPart > 0) {
            $meta['gateway'][InvoiceRefundNote::KEY] = ['transaction_id' => $transactionId, 'amount' => $amount, 'at' => $at];
            event(new InvoiceRefunded((int) $payment->getKey(), $newPart));
            app(PayoutClawbacks::class)->recordInvoiceRefund($payment, $newPart, Carbon::parse($at));
            // TCK-4098 — déjà versée à l'agence par la plateforme : signalée, comme un loyer (TCK-2320).
            app(PlatformPayoutRefundSignal::class)->record($payment, Carbon::parse($at));
        }

        return $meta;
    }

    /**
     * TCK-889 (P39.04) — applique au `paid` de CETTE transaction le remboursement reçu avant lui.
     * S'il a soldé le payable, celui-ci est d'abord enregistré `paid`, puis remboursé par la même
     * écriture qu'un remboursement reçu dans l'ordre : la matrice des transitions et l'observateur
     * des frais de plateforme voient la même suite d'états. S'il est un double encaissement, son
     * entrée est notée remboursée.
     *
     * @param  array<string,mixed>  $meta
     * @return array<string,mixed>
     */
    protected function applyPendingRefund(Model $payment, array $meta, ?string $transactionId): array
    {
        $gateway = is_array($meta['gateway'] ?? null) ? $meta['gateway'] : [];
        $pending = is_array($gateway['pending_refund'] ?? null) ? $gateway['pending_refund'] : [];
        $refund = null;
        foreach ($pending as $i => $entry) {
            if ($transactionId !== null && ($entry['transaction_id'] ?? null) === $transactionId) {
                $refund = $entry;
                unset($pending[$i]);
            }
        }
        if ($refund === null) {
            return $meta;
        }

        if ($pending === []) {
            unset($gateway['pending_refund']);
        } else {
            $gateway['pending_refund'] = array_values($pending);
        }
        $meta['gateway'] = $gateway;

        if ($this->isMarkedDuplicate($meta, $transactionId)) {
            return $this->markDuplicateRefunded($payment, $meta, $transactionId, $refund, $this->pendingRefundAt([$refund], $transactionId) ?? now());
        }

        if ($this->currentPaymentStatus($payment) === PaymentStatus::Paid && ($gateway['settled_by'] ?? null) === $transactionId) {
            $payment->save();
            $meta = $this->rembourserLeReglement($payment, $meta, $refund, $transactionId, $this->pendingRefundAt([$refund], $transactionId) ?? now());
        }

        return $meta;
    }

    /**
     * TCK-871 (P39.01) — CETTE transaction est-elle marquée comme double encaissement du payable ?
     * Une part (pénalité encaissée deux fois, excédent d'un acompte) ne compte pas : elle est marquée
     * sur la transaction qui a soldé le payable.
     *
     * @param  array<string,mixed>  $meta
     */
    protected function isMarkedDuplicate(array $meta, ?string $transactionId): bool
    {
        foreach (is_array($meta['gateway_duplicate_payment'] ?? null) ? $meta['gateway_duplicate_payment'] : [] as $entry) {
            if (($entry['transaction_id'] ?? null) === $transactionId && ! DuplicatePayments::estUnePart($entry)) {
                return true;
            }
        }

        return false;
    }

    /**
     * TCK-871 (P39.01) — note le remboursement sur l'entrée `gateway_duplicate_payment` de CETTE
     * transaction. Sans entrée, rien n'est écrit : l'événement reste dans `gateway_events`.
     *
     * @param  array<string,mixed>  $meta
     * @param  array<string,mixed>  $reported
     * @return array<string,mixed>
     */
    protected function markDuplicateRefunded(Model $payment, array $meta, ?string $transactionId, array $reported, CarbonInterface $at): array
    {
        return DuplicatePayments::imputer($meta, $transactionId, $this->sommeNeuve($payment, $meta, $transactionId, $reported), $at)[0];
    }

    /**
     * Le remboursement du règlement qui a SOLDÉ le payable. ADR-0159, point 8 — la somme éteint d'abord la part payée deux fois
     * de ce règlement ; seul le surplus rembourse la pénalité, puis le payable.
     *
     * @param  array<string,mixed>  $meta
     * @param  array<string,mixed>  $reported
     * @return array<string,mixed>
     */
    private function rembourserLeReglement(Model $payment, array $meta, array $reported, ?string $transactionId, CarbonInterface $at): array
    {
        [$meta, $reste] = DuplicatePayments::imputer($meta, $transactionId, $this->sommeNeuve($payment, $meta, $transactionId, $reported), $at);
        if ($reste !== null) {
            if ($reste <= 0) {
                return $meta;
            }
            $reported['amount'] = $reste;
        }
        $this->applyRefund($payment, $reported);

        return $this->noteInvoiceRefund($payment, $meta, $reported, $transactionId, $at->toIso8601String());
    }

    /**
     * TCK-4102 — la part de la somme rapportée qui n'est pas encore imputée aux doublons de cette transaction. Un cumul
     * ({@see LemonSqueezyDriver::refund()}) contient ce que les remboursements précédents leur ont déjà rendu.
     *
     * @param  array<string,mixed>  $meta
     * @param  array<string,mixed>  $reported
     */
    private function sommeNeuve(Model $payment, array $meta, ?string $transactionId, array $reported): ?float
    {
        $somme = $this->sommeRendue($payment, $reported);

        return $somme !== null && ($reported['refund_cumulative'] ?? false) === true
            ? max(0.0, $somme - DuplicatePayments::renduPour($meta, $transactionId))
            : $somme;
    }

    /**
     * La somme que rapporte le fournisseur, dans la devise du payable ; `null` si elle est inconnue ou d'une autre devise : tout
     * est alors rendu, comme dans {@see reportedRefundAmount()}.
     *
     * @param  array<string,mixed>  $reported
     */
    private function sommeRendue(Model $payment, array $reported): ?float
    {
        $devise = isset($reported['currency']) ? strtoupper((string) $reported['currency']) : null;
        if (! is_numeric($reported['amount'] ?? null) || (float) $reported['amount'] <= 0
            || ($devise !== null && $devise !== strtoupper($this->paymentCurrency($payment)))) {
            return null;
        }

        return (float) $reported['amount'];
    }

    /**
     * Inscrit un encaissement à rendre. ADR-0159, point 7 — l'entrée note l'intégration qui l'a encaissé, et si c'est la plateforme :
     * l'avis, la tâche, le geste et le rapprochement s'y lisent.
     *
     * @param  array<string,mixed>  $meta
     * @return array<string,mixed>
     */
    private function inscrireLeDoublon(Model $payment, array $meta, ?string $transactionId, ?string $customDataCheckout, CarbonInterface $at, ?float $amount, ?string $kind = null, bool $entier = false): array
    {
        $checkout = $customDataCheckout ?? $transactionId;
        $integrationId = $checkout !== null ? $this->initiatingIntegrationId($meta, $checkout) : null;
        $integration = $integrationId !== null ? Integration::withTrashed()->whereKey($integrationId)->first(['id', 'agency_id']) : null;

        $meta['gateway_duplicate_payment'] = [
            ...(is_array($meta['gateway_duplicate_payment'] ?? null) ? array_values($meta['gateway_duplicate_payment']) : []),
            [
                'transaction_id' => $transactionId,
                'amount' => $amount,
                'currency' => $this->paymentCurrency($payment),
                'at' => $at->toIso8601String(),
                'integration_id' => $integrationId,
                'by_platform' => $integration !== null && $integration->agency_id === null,
                ...($kind !== null ? ['kind' => $kind] : []),
                ...($entier ? ['whole' => true] : []),
            ],
        ];

        return $meta;
    }

    /**
     * La somme d'une transaction entière en double, jamais inconnue : celle que rapporte le fournisseur dans la devise du payable, à
     * défaut celle du checkout, à défaut celle du payable.
     *
     * @param  array<string,mixed>  $meta
     * @param  array<string,mixed>  $reported
     */
    private function montantDuDoublon(Model $payment, array $meta, array $reported, ?string $checkout): float
    {
        return $this->sommeRendue($payment, $reported)
            ?? $this->initiationFor($meta, $checkout)['amount']
            ?? (float) ($payment instanceof Invoice ? $payment->total_amount : $payment->amount);
    }

    /** Après la sauvegarde : la tâche de l'agence, et les lignes d'un relevé déjà importé que ce crédit peut expliquer. */
    private function suivreLeDoublon(Model $payment): void
    {
        event(new DuplicatePaymentReceived($payment));
        $indice = count($payment->metadata['gateway_duplicate_payment'] ?? []) - 1;
        $entree = DuplicatePayments::entree($payment->metadata, $indice);
        if ($entree !== null && DuplicatePayments::estEntier($entree) && ! DuplicatePayments::encaisseParLaPlateforme($entree)) {
            RematchAfterManualSettlementJob::pourLeDoublon($payment, $indice);
        }
    }

    /**
     * Le payeur apprend le trop-payé rendu par le fournisseur, quel que soit l'encaisseur. Rend la part rendue neuve de l'agence.
     *
     * @param  array{0: float, 1: float}  $avant  ce qui était rendu, chez l'agence puis chez la plateforme
     */
    private function constaterLeDoublonRendu(Model $payment, array $avant): float
    {
        $agence = DuplicatePayments::totalRendu($payment->metadata, false) - $avant[0];
        $plateforme = DuplicatePayments::totalRendu($payment->metadata, true) - $avant[1];
        if ($agence + $plateforme > 0) {
            event(new DuplicatePaymentRefunded($payment, $agence + $plateforme));
        }

        return $agence;
    }

    /** ADR-0160, points 3 et 5 — ce que doit encore la réservation, pour un acompte ou un solde ; `null` pour tout autre payable. */
    private function resteDuDeLaReservation(Model $payment): ?float
    {
        return $payment instanceof BookingPayment && $payment->booking !== null
            && in_array($payment->payment_type, BookingPaymentType::reglantLeTotal(), true)
            ? app(BookingPaymentService::class)->remainingReversable($payment->booking)
            : null;
    }

    /**
     * Prévient d'un encaissement à rendre, le dernier inscrit dans `$meta`. TCK-588 — un code et des paramètres bruts, rendus dans la
     * langue de chaque destinataire. ADR-0159, point 7 — encaissé par la plateforme, la console rembourse et l'agence n'a rien à
     * faire ; encaissé par l'agence, ses administrateurs actifs, à défaut la plateforme (ADR-0048, amendement du 2026-12-26).
     *
     * @param  array<string,mixed>  $meta
     */
    protected function notifyDuplicatePayment(Model $payment, array $meta, string $kind = 'payment', bool $enReservation = false): void
    {
        $entree = Arr::last($meta['gateway_duplicate_payment']);
        $agencyId = $this->paymentAgencyId($payment);
        $admins = AdminsDeLAgence::destinataires($agencyId);

        // TCK-3742 (P320.02) — sur une réservation close ou une facture annulée, « déjà réglée » était faux.
        $booking = $payment instanceof BookingPayment && ($enReservation || $payment->booking?->closeSansAvoirEuLieu()) ? $payment->booking : null;
        $params = [
            'amount' => NotificationRenderer::money((float) ($entree['amount'] ?? 0), $this->paymentCurrency($payment)),
            'reference' => (string) (($booking ?? $payment)->getAttribute('reference_number') ?? '#'.($booking ?? $payment)->getKey()),
        ];
        // TCK-2806 — sans bail, la section des paiements de l'agence du paiement (TCK-1761) : un
        // administrateur de deux agences l'ouvre dans celle-ci, pas dans celle de son profil actif.
        $target = match (true) {
            $payment instanceof LeasePayment && $payment->lease_id !== null => NotificationTarget::of('lease', (int) $payment->lease_id),
            $booking !== null => NotificationTarget::of('booking', (int) $booking->getKey()),
            $payment instanceof Invoice => NotificationTarget::of('invoice', (int) $payment->getKey()),
            default => NotificationTarget::of('payments')->forAgency($agencyId),
        };

        if (DuplicatePayments::encaisseParLaPlateforme($entree)) {
            $this->avertirDuDoublon($this->superAdmins(), NotificationCode::PaymentDuplicatePlatform, $params, NotificationTarget::of('platform_payments'));
            $this->avertirDuDoublon($admins, NotificationCode::PaymentDuplicateViaPlatform, $params, $target);

            return;
        }
        if ($admins->isEmpty()) {
            if ($agencyId !== null) {
                $agence = (string) Agency::withTrashed()->whereKey($agencyId)->value('name');
                $this->avertirDuDoublon($this->superAdmins(), NotificationCode::PaymentDuplicateAgencyUnstaffed, $params + ['agency' => $agence], NotificationTarget::of('platform_agency', $agencyId));
            }

            return;
        }

        $code = match (true) {
            $kind === 'late_fee' => NotificationCode::PaymentDuplicateLateFee,
            $enReservation => NotificationCode::PaymentDuplicateBookingOverpaid,
            $booking !== null => NotificationCode::PaymentDuplicateBookingClosed,
            $payment instanceof Invoice && $payment->status === InvoiceStatus::Cancelled => NotificationCode::PaymentDuplicateInvoiceCancelled,
            default => NotificationCode::PaymentDuplicate,
        };
        $this->avertirDuDoublon($admins, $code, $params + ($booking !== null ? ['property' => $booking->property?->title] : []), $target);
    }

    /** @return Collection<int, User> */
    private function superAdmins(): Collection
    {
        return app(AgencyUpgradeRequestService::class)->resolveSuperAdmins();
    }

    /**
     * @param  Collection<int, User>  $destinataires
     * @param  array<string,mixed>  $params
     */
    private function avertirDuDoublon(Collection $destinataires, NotificationCode $code, array $params, NotificationTarget $target): void
    {
        foreach ($destinataires as $destinataire) {
            app(NotificationService::class)->send($destinataire, $code, $params, $target);
        }
    }

    protected function isAlreadyProcessed(Model $payment, PaymentEvent $event): bool
    {
        $meta = is_array($payment->metadata ?? null) ? $payment->metadata : [];
        $log = $meta['gateway_events'] ?? [];

        // ADR-0159, point 9 — un doublon rendu en partie attend le reste : un second remboursement, d'une AUTRE somme, n'est pas un
        // rejeu. De la même somme, rien ne les distingue : le reste demeure à rendre.
        $attendLeReste = $event->type === PaymentEvent::TYPE_REFUNDED && DuplicatePayments::renduEnPartie($meta, $event->transactionId);

        // TCK-4102 — un cumul qui monte est un remboursement de plus ; égal ou plus bas, c'est un rejeu ou un événement en retard.
        $cumul = $event->type === PaymentEvent::TYPE_REFUNDED && ($event->metadata['refund_cumulative'] ?? false) === true
            ? (float) $event->metadata['amount']
            : null;

        foreach ($log as $entry) {
            if (($entry['provider'] ?? null) === $event->provider
                && ($entry['transaction_id'] ?? null) === $event->transactionId
                && ($entry['type'] ?? null) === $event->type
                && ($cumul === null || (float) ($entry['metadata']['amount'] ?? INF) >= $cumul)
                && ($cumul !== null || ! $attendLeReste || (float) ($entry['metadata']['amount'] ?? 0) === (float) ($event->metadata['amount'] ?? 0))) {
                return true;
            }
        }

        return false;
    }

    protected function markAsProcessed(Model $payment, PaymentEvent $event): void
    {
        $meta = is_array($payment->metadata ?? null) ? $payment->metadata : [];
        $log = $meta['gateway_events'] ?? [];
        $log[] = [
            'provider' => $event->provider,
            'transaction_id' => $event->transactionId,
            'type' => $event->type,
            'received_at' => now()->toIso8601String(),
            'metadata' => $event->metadata,
        ];
        $meta['gateway_events'] = $log;
        $payment->metadata = $meta;
        $payment->save();
    }

    protected function extractProvider(Model $payment): ?string
    {
        $meta = is_array($payment->metadata ?? null) ? $payment->metadata : [];
        if (! empty($meta['gateway']['provider'])) {
            return (string) $meta['gateway']['provider'];
        }

        if ($payment->payment_method instanceof PaymentMethod) {
            return match ($payment->payment_method) {
                PaymentMethod::Wave => PaymentProvider::Wave->value,
                PaymentMethod::OrangeMoney => PaymentProvider::OrangeMoney->value,
                PaymentMethod::Card => PaymentProvider::LemonSqueezy->value,
                default => null,
            };
        }

        return null;
    }

    protected function paymentAgencyId(Model $payment): ?int
    {
        if ($payment instanceof BookingPayment) {
            return $payment->booking?->agency_id;
        }
        if ($payment instanceof LeasePayment) {
            return $payment->lease?->agency_id;
        }
        if ($payment instanceof Invoice) {
            return $payment->agency_id;
        }

        return null;
    }

    /**
     * Le statut courant d'un payable, ramené au vocabulaire `PaymentStatus`.
     *
     * `BookingPayment` et `LeasePayment` castent leur `status` en `PaymentStatus` ;
     * `Invoice` le caste en `InvoiceStatus`. Le code d'origine faisait
     * `PaymentStatus::tryFrom((string) $payment->status)` — et `(string)` sur un objet enum
     * lève `Object of class InvoiceStatus could not be converted to string`. Mesuré : 500 sur
     * `POST /api/invoices/{id}/verify` (D-51).
     */
    protected function currentPaymentStatus(Model $payment): ?PaymentStatus
    {
        $status = $payment->status;

        if ($status instanceof PaymentStatus) {
            return $status;
        }

        if ($status instanceof \BackedEnum) {
            return PaymentStatus::tryFrom((string) $status->value);
        }

        return is_scalar($status) ? PaymentStatus::tryFrom((string) $status) : null;
    }

    /**
     * Écrit un statut de domaine sur le payable, dans l'enum que CE payable sait porter.
     *
     * `InvoiceStatus` et `PaymentStatus` ne se recouvrent que sur `paid` : une facture n'a ni
     * `pending`, ni `failed`, ni `refunded` (elle a `draft`, `sent`, `overdue`, `cancelled`,
     * `void`). **Quand il n'existe pas d'équivalent, on n'écrit RIEN** — l'événement reste
     * tracé dans `metadata` par l'appelant.
     *
     * Ce n'est pas de la prudence gratuite : décider qu'un paiement Wave échoué laisse la
     * facture en `sent` ou la bascule en `overdue`, ou qu'un remboursement la rend `void`,
     * est un arbitrage MÉTIER. Écrire un statut inventé serait pire que de n'en écrire aucun,
     * parce qu'il aurait l'autorité d'une donnée. Question ouverte consignée en ardoise D-51.
     */
    protected function writeStatus(Model $payment, PaymentStatus $status): void
    {
        $cast = $payment->getCasts()['status'] ?? null;

        // Le payable parle déjà `PaymentStatus` : rien à traduire.
        if (! is_string($cast) || ! enum_exists($cast) || $cast === PaymentStatus::class) {
            $payment->status = $status;

            return;
        }

        // Traduction par VALEUR : `paid` existe des deux côtés, et c'est le seul cas qui
        // compte pour la passerelle. `tryFrom` rend null pour tout le reste — on n'écrit pas.
        $equivalent = $cast::tryFrom($status->value);
        if ($equivalent !== null) {
            $payment->status = $equivalent;
        }
    }

    /**
     * Ce payable porte-t-il réellement cette colonne ?
     *
     * Écrire un attribut inexistant est silencieux jusqu'au `save()`, où la base lève
     * (`SQLSTATE[42703]` sur PostgreSQL).
     *
     * ⚠ Cette ligne disait « où MySQL lève et SQLite pardonne — l'asymétrie exacte qui a caché
     * D-51 ». L'asymétrie a disparu avec ADR-0020 : la suite tourne sur le moteur de la
     * production, donc un test rougirait là où D-51 restait vert. Ce n'est pas une raison de
     * retirer la garde — elle empêche l'erreur au lieu de la constater —, c'en est une de ne
     * plus la justifier par un écart entre moteurs qui n'existe plus.
     */
    protected function hasColumn(Model $payment, string $column): bool
    {
        return in_array($column, $payment->getFillable(), true)
            || Schema::hasColumn($payment->getTable(), $column);
    }

    /**
     * Le montant dû par ce payable, quelle que soit la colonne qui le porte — **la** définition de
     * « combien est dû » (TCK-593 : renommage de `paymentAmount`). L'initiation, la garde de
     * sous-paiement, `amount_due` de `LeasePaymentResource`, l'historique et le sélecteur de
     * fournisseur la lisent tous ; aucun écran ne refait l'addition.
     *
     * `BookingPayment` et `LeasePayment` le stockent dans `amount`, `Invoice` dans
     * `total_amount`. Lire un `$payment->amount` nu sur une facture rend `null`, que
     * `(float)` transforme en `0.0` — un zéro qui n'a pas l'air d'une erreur.
     *
     * Cette divergence était connue et corrigée dans la garde de sous-paiement, avec un
     * commentaire qui la décrivait ; `initiate()`, dix lignes plus haut, la reproduisait
     * quand même et rendait 422 sur toute facture. **Une règle corrigée à un endroit et
     * violée à l'autre n'est pas une règle : c'est un piège documenté.** D'où cette
     * méthode — une seule définition de « combien est dû », comme `AgencyPolicy::update()`
     * est la seule définition de « qui administre cette agence » (TCK-290).
     *
     * Sur une échéance de loyer (TCK-593) : le loyer **restant**, plus la pénalité restant due si
     * l'agence du bail l'encaisse en ligne (`Agency::collectsLateFeesOnline()`, absent = non) ; `0`
     * hors statut payable — une échéance `paid` dont la pénalité reste due ne demande rien en ligne,
     * la pénalité se règle à l'agence.
     *
     * Rend `null` — et jamais `0.0` — quand aucun montant n'est lisible : l'appelant doit
     * pouvoir distinguer « rien à payer » de « je ne sais pas ».
     */
    public function amountDue(Model $payment): ?float
    {
        if ($payment instanceof LeasePayment) {
            // Sans montant, le reste dû (dérivé de `amount`) vaudrait 0 : « soldée » au lieu de
            // « indéterminé ». Même réponse que pour une facture ou un acompte sans montant.
            if (! is_numeric($payment->getAttribute('amount'))) {
                return null;
            }
            if (! $this->isPayable($payment)) {
                return 0.0;
            }

            $fee = $this->lateFeeIncluded($payment) ? $payment->lateFeeOutstanding() : 0.0;

            return $this->roundToCurrencyUnit((float) $payment->remaining_amount + $fee, $payment);
        }

        $amount = $payment->amount ?? $payment->getAttribute('total_amount');
        // ADR-0160, point 3 — jamais plus que ce que doit encore la réservation.
        $resteDu = $this->resteDuDeLaReservation($payment);
        if ($resteDu !== null && $resteDu > 0 && is_numeric($amount)) {
            $amount = min((float) $amount, $resteDu);
        }

        return is_numeric($amount) ? $this->roundToCurrencyUnit((float) $amount, $payment) : null;
    }

    /**
     * TCK-593 — le montant dû est arrondi à l'UNITÉ de la devise, au plus proche, la moitié vers
     * le haut, AVANT d'être figé et transmis : c'est ce que le fournisseur encaissera (les pilotes
     * Wave et Orange Money demandent un entier pour le XOF). Montant affiché = montant figé =
     * montant encaissé ; sinon le webhook d'un paiement encaissé est refusé pour sous-paiement.
     */
    private function roundToCurrencyUnit(float $amount, Model $payment): float
    {
        return round($amount, Currency::decimalPlacesOf($payment->getAttribute('currency')), PHP_ROUND_HALF_UP);
    }

    /**
     * TCK-593 — la pénalité restant due de cette échéance est-elle INCLUSE dans `amountDue()` ?
     *
     * Vrai seulement si l'échéance est payable, qu'une pénalité reste due, et que l'agence du bail
     * l'encaisse en ligne — réglage lu maintenant. Un bail sans agence vaut « non ». La
     * notification de pénalité et la ressource lisent la même réponse.
     */
    public function lateFeeIncluded(LeasePayment $payment): bool
    {
        return $this->isPayable($payment)
            && $payment->lateFeeOutstanding() > 0
            && ($payment->lease?->agency?->collectsLateFeesOnline() ?? false);
    }

    /**
     * TCK-593 — ce payable peut-il encore être payé en ligne ?
     *
     * Une échéance ou un acompte `paid`/`refunded` non ; une facture hors `sent|overdue` non. Une
     * ligne `failed` (données antérieures à TCK-593 et à l'ADR-0160) reste payable : réessayer après un échec est
     * le cas nominal. Tout payable dont le montant dû est nul ne l'est pas non plus — c'est
     * `initiate()` qui le vérifie, sur le montant calculé.
     */
    public function isPayable(Model $payment): bool
    {
        if ($payment instanceof Invoice) {
            return in_array($payment->status, [InvoiceStatus::Sent, InvoiceStatus::Overdue], true);
        }

        // TCK-594 (VERIF-594 passe 4, P4-7) — une caution rendue est due AU locataire : il ne la
        // règle pas en ligne.
        if ($payment instanceof LeasePayment && $payment->payment_type === LeasePaymentType::DepositRefund) {
            return false;
        }

        // TCK-1914 (P170.01, décision du porteur) — l'acompte ou le solde d'une réservation hors
        // `pending`/`confirmed` ne se paie plus en ligne : la ligne seule ne le disait pas.
        // TCK-3468 — un séjour pas encore accepté non plus, sauf paiement ouvert avant cette règle.
        if ($payment instanceof BookingPayment
            && (! in_array($payment->booking?->status, Booking::CUSTOMER_PAYABLE_STATUSES, true) || GestesDeLaReservation::attendLAcceptation($payment))) {
            return false;
        }

        if ($this->demandeSansBien($payment)) {
            return false;
        }

        // ADR-0160, point 3 — l'acompte et le solde se jugent sur la réservation : plus rien de dû, plus rien à payer.
        $resteDu = $this->resteDuDeLaReservation($payment);
        if ($resteDu !== null && $resteDu <= 0) {
            return false;
        }

        $status = $this->currentPaymentStatus($payment);

        // VERIF-596 passe 5 (M-E) — une échéance annulée par un renouvellement n'est plus due.
        return ! in_array($status, [PaymentStatus::Paid, PaymentStatus::Refunded, PaymentStatus::Cancelled], true)
            && ! $this->sejourSansPersonne($payment);
    }

    /** TCK-3732 — le paiement d'un séjour dont l'agence est fermée, sans personnel ni bailleur. */
    private function sejourSansPersonne(Model $payment): bool
    {
        return $payment instanceof BookingPayment && $payment->booking !== null && GestesDeLaReservation::sejourSansPersonne($payment->booking);
    }

    /** TCK-3245 — le paiement d'une réservation en attente dont le bien est supprimé. */
    private function demandeSansBien(Model $payment): bool
    {
        return $payment instanceof BookingPayment && $payment->booking !== null && GestesDeLaReservation::demandeSansBien($payment->booking);
    }

    protected function paymentCurrency(Model $payment): string
    {
        $currency = $payment->currency ?? null;
        if (is_object($currency) && property_exists($currency, 'value')) {
            return (string) $currency->value;
        }
        if (is_string($currency) && $currency !== '') {
            return $currency;
        }

        // TCK-778 (P13.07) — la colonne `agencies.currency` (TCK-084), la seule que valide
        // `AgencyUpdateRequest` ; `agencies.settings['currency']`, que rien n'écrit, n'est plus lue.
        $agencyId = $this->paymentAgencyId($payment);
        if ($agencyId !== null) {
            $agency = Agency::find($agencyId);
            if ($agency) {
                $columnCurrency = $agency->getAttribute('currency');
                if ($columnCurrency) {
                    return strtoupper((string) (is_object($columnCurrency) ? $columnCurrency->value : $columnCurrency));
                }
            }
        }

        return app(PlatformSettingService::class)->getValue('currency.default');
    }
}
