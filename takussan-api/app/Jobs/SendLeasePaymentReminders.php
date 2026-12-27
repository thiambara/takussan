<?php

namespace App\Jobs;

use App\Domain\Notifications\NotificationCode;
use App\Domain\Notifications\NotificationTarget;
use App\Jobs\Concerns\AlertsOnFirstFailure;
use App\Models\Enums\Currency;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\PaymentStatus;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\User;
use App\Services\Admin\TempsDeMaintenance;
use App\Services\Dashboard\CollectedPayments;
use App\Services\Lease\LateFeeCalculator;
use App\Services\Messaging\FilDeLObjet;
use App\Services\Model\LeasePaymentService;
use App\Services\Model\LeaseService;
use App\Services\Model\NotificationService;
use App\Services\Notifications\ContactSansCompte;
use App\Services\Notifications\NotificationRenderer;
use App\Services\Notifications\Sms\DeferredSmsGuard;
use App\Services\Payments\LeasePaymentLinkService;
use App\Services\Payments\NextDueNotice;
use App\Services\Payments\PaymentGatewayService;
use App\Services\Property\PrimaryPropertyContact;
use App\Services\Webhooks\PaiementsEnAttenteDeRejeu;
use Carbon\CarbonInterface;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Relances d'échéances de loyer — chaque jour à 08:00 (`routes/console.php`).
 *
 * TCK-588 (ADR-0032) — ce que le job faisait mal, et ce qu'il fait :
 *
 *   · **Sélection.** Une échéance OUVERTE (`pending`, `partially_paid`, `late`), jamais le seul
 *     statut `late` : ce statut n'est écrit que par la pénalité (`LateFeeCalculator`), donc un
 *     bail sans pénalité n'était jamais relancé, et un bail à délai de grâce manquait J+1.
 *     J-3 sur `due_date = today + 3` ; retard sur `due_date ∈ {today - 1, today - 7}`. Un jalon
 *     manqué se rattrape pendant `CATCH_UP_DAYS` jours (TCK-739).
 *     P324.08 (ADR-0152 § 6, TCK-3764) — un loyer échu AVANT le jour de la signature n'a ni J+1 ni J+7 : le locataire
 *     ne pouvait pas le payer à temps. Le dernier d'entre eux se relance une fois, `AFTER_SIGNATURE_DAYS` jours après
 *     la signature ; les plus anciens restent sans relance automatique.
 *   · **Montant.** Le solde (`remaining_amount`), pas `amount` — une échéance partiellement
 *     payée annonçait la somme entière. Au locataire, ce que son lien encaisse
 *     (`PaymentGatewayService::amountDue()`, pénalité comprise si l'agence l'encaisse en ligne —
 *     TCK-2706, d3) ; au bailleur et à l'agent, le solde.
 *   · **Jours.** `(int) due_date->diffInDays(now(), true)`. Carbon 3 rend `diffInDays` SIGNÉ et
 *     FLOTTANT : la forme d'avant annonçait « en retard de -7.33 jour(s) ».
 *   · **Destinataires.** Le locataire, avec ou sans compte ({@see ContactSansCompte}) ; le
 *     bailleur (`overdue_landlord`) ; l'agent, UN récapitulatif par jour ET par agence
 *     (`overdue_digest`, TCK-2806).
 *   · **Pas de doublon.** Un marqueur par jalon dans `metadata`, posé sous verrou de ligne
 *     comme `SendPropertyVisitReminders` : un second passage le même jour n'envoie rien.
 *
 * TCK-3344 (P282.02) — un échec ne coûte que l'envoi qui l'a levé ({@see isoler()}) : les autres
 * destinataires, les échéances suivantes et les récapitulatifs partent au même passage, puis la tâche
 * finit en échec. Le nouvel essai ne reprend que ce qui n'a pas pu être réservé.
 *
 * TCK-2679 (ADR-0100 § 6) — les charges du bail sont appelées à côté du loyer, à la même date : les
 * échéances d'un même bail et d'une même date partent dans UNE relance, pour leur solde cumulé. Un
 * locataire ne reçoit pas deux messages le même jour pour un même terme.
 */
class SendLeasePaymentReminders implements ShouldQueue
{
    use AlertsOnFirstFailure, Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    /** @var list<PaymentStatus> */
    public const OPEN_STATUSES = [PaymentStatus::Pending, PaymentStatus::PartiallyPaid, PaymentStatus::Late];

    public const DUE_SOON_DAYS = 3;

    /** @var list<int> */
    public const OVERDUE_DAYS = [1, 7];

    /**
     * TCK-739 (P05.02) — un jalon manqué (job arrêté le jour prévu) part encore jusqu'à ce nombre
     * de jours après, une seule fois grâce à son marqueur. Au-delà, il est perdu.
     */
    public const CATCH_UP_DAYS = 3;

    /** ADR-0152 § 6 — le seul jalon d'un loyer échu avant la signature, compté depuis elle. */
    public const AFTER_SIGNATURE_DAYS = 7;

    public const AFTER_SIGNATURE_MILESTONE = 'signed_'.self::AFTER_SIGNATURE_DAYS;

    /** Échue avant le jour de la signature du bail. Nul (bail sans signature datée) : non. */
    private const ECHUE_AVANT_LA_SIGNATURE_SQL = 'lease_payments.due_date < CAST(leases.signed_at AS date)';

    private ?Throwable $premierEchec = null;

    /**
     * Les échéances dont le paiement, reçu, n'est pas encore traité (TCK-3486, TCK-3737).
     *
     * @var list<int>
     */
    private array $payeesEnAttente = [];

    public function handle(NotificationService $notifications): void
    {
        $this->premierEchec = null;

        // TCK-3486 (P294.01, ADR-0147) — payer est refusé pendant la fenêtre : on n'y invite personne. Un jalon manqué part
        // au passage suivant ({@see CATCH_UP_DAYS}).
        if (app(TempsDeMaintenance::class)->fenetreOuverte()) {
            return;
        }
        $this->payeesEnAttente = app(PaiementsEnAttenteDeRejeu::class)->echeances();

        foreach ($this->claim(now()->addDays(self::DUE_SOON_DAYS), 'due_soon') as $dues) {
            $payment = $dues[0];
            // TCK-2961 — l'échéance parle dans la salle du bail, sous le même marqueur que la relance.
            self::parlerDansLeFil($payment, 'lease_payment.due_soon', ['due_date' => $payment->due_date?->toDateString()]);
            $this->isoler($dues, fn () => $this->notifyTenant($notifications, $dues, NotificationCode::LeasePaymentDueSoon, [
                'amount' => $this->remaining($dues, $this->payableAmount(...)),
                'due_date' => $payment->due_date?->toDateString(),
                'property' => $payment->lease?->property?->title,
            ] + $this->detail($dues, $this->payableAmount(...))));
        }

        /**
         * TCK-2806 — un récapitulatif par agent ET par agence, clé `agent|agence` : un agent de deux
         * agences en reçoit deux, chacun avec le compte, le total et l'agence de sa page `/app/payments`
         * (qui filtre sur `leases.agency_id`). Indexé par agent seul, il mêlait les deux agences.
         *
         * @var array<string, array{agent: User, agency: int, count: int, totals: array<string, float>}> $digests
         */
        $digests = [];
        foreach ([...self::OVERDUE_DAYS, null] as $offset) {
            $retards = $offset === null ? $this->claimAfterSignature() : $this->claim(now()->subDays($offset), "overdue_{$offset}");
            foreach ($retards as $dues) {
                $payment = $dues[0];
                $days = (int) $payment->due_date->diffInDays(now(), true);
                $lease = $payment->lease;
                // TCK-2706 (d3) — le locataire lit ce que son lien encaisse, pénalité comprise quand
                // l'agence l'encaisse en ligne ; le bailleur et l'agent lisent le solde de l'échéance.
                $amount = $this->remaining($dues, $this->dueAmount(...));
                $detail = $this->detail($dues, $this->dueAmount(...));
                // TCK-2961 — une fois par jalon : `claim()` ne rend l'échéance qu'à son premier passage.
                self::parlerDansLeFil($payment, 'lease_payment.overdue', ['due_date' => $payment->due_date->toDateString(), 'days_late' => $days]);

                // Compté AVANT les envois (TCK-3344) : l'échéance est réservée, aucun essai suivant ne la reverra.
                $this->isoler($dues, function () use ($dues, $amount, &$digests): void {
                    $this->compterAuRecapitulatif($dues, (float) $amount['amount'], $digests);
                });

                $this->isoler($dues, fn () => $this->notifyTenant($notifications, $dues, NotificationCode::LeasePaymentOverdue, [
                    'amount' => $this->remaining($dues, $this->payableAmount(...)),
                    'days' => $days,
                    'due_date' => $payment->due_date->toDateString(),
                    'property' => $lease?->property?->title,
                ] + $this->detail($dues, $this->payableAmount(...))));

                $landlord = $lease?->landlord;
                if ($landlord) {
                    $this->isoler($dues, fn () => $notifications->send($landlord, NotificationCode::LeasePaymentOverdueLandlord, [
                        'amount' => $amount,
                        'days' => $days,
                        'property' => $lease->property?->title,
                        'tenant' => trim(($lease->tenant?->first_name ?? '').' '.($lease->tenant?->last_name ?? '')),
                    ] + $detail, NotificationTarget::of('lease', $lease->id), agencyId: self::agenceDuBail($lease)));
                }
            }
        }

        foreach ($digests as $digest) {
            $this->isoler([], fn () => $notifications->send($digest['agent'], NotificationCode::LeasePaymentOverdueDigest, [
                'count' => $digest['count'],
                'total' => NotificationRenderer::moneyByCurrency($digest['totals'], isset($digest['totals'][Currency::default()->value]) ? Currency::default()->value : (string) array_key_first($digest['totals'])),
            ], NotificationTarget::of('payments')->forAgency($digest['agency'])));
        }

        if ($this->premierEchec !== null) {
            throw $this->premierEchec;
        }
    }

    /**
     * L'agent : le contact principal du bien, quand ce n'est pas le bailleur lui-même. TCK-2806 — un bail
     * sans agence (bailleur direct) n'a pas de page de section d'agence où mener : pas de récapitulatif.
     *
     * @param  non-empty-list<LeasePayment>  $dues
     * @param  array<string, array{agent: User, agency: int, count: int, totals: array<string, float>}>  $digests
     */
    private function compterAuRecapitulatif(array $dues, float $amount, array &$digests): void
    {
        $lease = $dues[0]->lease;
        $agence = self::agenceDuBail($lease);
        $agent = $agence !== null && $lease?->property ? PrimaryPropertyContact::for($lease->property) : null;
        if ($agent === null || $agent->id === $lease->landlord?->id) {
            return;
        }

        $cle = $agent->id.'|'.$agence;
        $digests[$cle] ??= ['agent' => $agent, 'agency' => $agence, 'count' => 0, 'totals' => []];
        // Le récapitulatif compte des ÉCHÉANCES : une relance fusionnée (TCK-2679) en porte plusieurs.
        $digests[$cle]['count'] += count($dues);
        // TCK-4065 — chaque devise à part : 900 € et 300 000 F faisaient « 300 900 ».
        $devise = ($dues[0]->currency ?? Currency::default())->value;
        $digests[$cle]['totals'][$devise] = ($digests[$cle]['totals'][$devise] ?? 0.0) + $amount;
    }

    /**
     * TCK-3344 (P282.02) — joue un envoi ou une réservation sans laisser son échec arrêter la suite :
     * rapporté avec ses échéances, il est gardé pour mettre la tâche en échec une fois tout parti.
     *
     * @template T
     *
     * @param  list<LeasePayment>  $dues
     * @param  \Closure(): T  $geste
     * @return T|null
     */
    private function isoler(array $dues, \Closure $geste): mixed
    {
        try {
            return $geste();
        } catch (Throwable $e) {
            $this->premierEchec ??= $e;
            report($e);
            Log::error('[lease-reminders] étape en échec, la suite continue', [
                'lease_payment_ids' => array_map(fn (LeasePayment $due): int => $due->id, $dues),
                'exception' => $e::class,
            ]);

            return null;
        }
    }

    /**
     * TCK-2915 — les échéances que ce job relance, quel que soit le jalon : LA sélection, que lit aussi
     * la date de l'avis d'échéance ({@see NextDueNotice}) — une échéance que le
     * job ne relancerait pas n'a pas d'avis.
     *
     * TCK-594 (VERIF-594 passe 4, P4-7) — une caution rendue est due AU locataire : il n'en est pas
     * relancé. TCK-2375 (P04.10) — l'échéance de caution non plus : aucun texte de relance de caution
     * n'existe, et ceux du loyer lui annonceraient « Votre loyer de… ».
     *
     * @return Builder<LeasePayment>
     */
    public static function remindable(): Builder
    {
        return LeasePayment::query()
            ->exceptDepositRefunds()
            ->where('payment_type', '!=', LeasePaymentType::Deposit->value)
            // TCK-607 (E11) — aucune relance d'une échéance postérieure à la sortie du bail.
            ->withinLeaseTerm()
            ->whereIn('status', self::OPEN_STATUSES)
            // TCK-608 (contrainte 4) — rien n'est relancé à 0 F : une `partially_paid` héritée
            // entièrement versée n'est plus due.
            ->whereRaw(CollectedPayments::OWED_REMAINING_SQL.' > 0');
    }

    /**
     * Les échéances ouvertes dont le jalon tombait aujourd'hui (`$dueDate`) ou dans les
     * `CATCH_UP_DAYS` jours précédents (TCK-739), et pas encore relancées pour ce jalon.
     *
     * ADR-0152 § 6 (TCK-3764) — au jalon de retard, jamais une échéance d'avant la signature ({@see claimAfterSignature()}).
     *
     * TCK-740 (P05.03) — rendues UNE À UNE, chacune réservée sous verrou de ligne juste avant
     * d'être rendue : deux passages concurrents ne relancent pas deux fois la même échéance, et
     * un envoi qui lève ne laisse pas marquées, sans envoi, celles qui le suivent.
     *
     * TCK-2679 — rendues PAR GROUPE d'un même bail et d'une même date (le loyer et ses charges) :
     * chaque échéance du groupe est réservée sous son verrou, puis le groupe des réservées part dans
     * une seule relance. Le loyer passe en tête : c'est lui que porte le lien de paiement.
     *
     * @return \Generator<int, non-empty-list<LeasePayment>>
     */
    private function claim(CarbonInterface $dueDate, string $milestone): \Generator
    {
        return $this->reserver(self::remindable()
            ->whereDate('due_date', '<=', $dueDate->toDateString())
            ->whereDate('due_date', '>=', $dueDate->copy()->subDays(self::CATCH_UP_DAYS)->toDateString())
            ->when($milestone !== 'due_soon', fn (Builder $q) => $q
                ->whereDoesntHave('lease', fn (Builder $bail) => $bail->whereRaw(self::ECHUE_AVANT_LA_SIGNATURE_SQL))), $milestone);
    }

    /**
     * ADR-0152 § 6 (P324.08, TCK-3764) — la dernière échéance d'avant la signature (le loyer et ses charges de même date), si
     * elle est encore ouverte, une fois, sept jours après la signature. Payée, elle ne laisse pas sa place à une plus ancienne.
     *
     * @return \Generator<int, non-empty-list<LeasePayment>>
     */
    private function claimAfterSignature(): \Generator
    {
        $jour = now()->subDays(self::AFTER_SIGNATURE_DAYS);
        $derniere = LeasePayment::query()->from('lease_payments as d')
            ->selectRaw('MAX(d.due_date)')
            ->whereColumn('d.lease_id', 'leases.id')
            ->whereIn('d.payment_type', [LeasePaymentType::Rent->value, LeasePaymentType::Charges->value])
            ->where('d.status', '!=', PaymentStatus::Cancelled->value)
            ->whereNull('d.deleted_at')
            ->whereRaw('d.due_date < CAST(leases.signed_at AS date)')
            ->withoutGlobalScopes();

        return $this->reserver(self::remindable()
            ->whereHas('lease', fn (Builder $bail) => $bail
                ->whereDate('signed_at', '<=', $jour->toDateString())
                ->whereDate('signed_at', '>=', $jour->copy()->subDays(self::CATCH_UP_DAYS)->toDateString())
                ->where('lease_payments.due_date', '=', $derniere)), self::AFTER_SIGNATURE_MILESTONE);
    }

    /**
     * @param  Builder<LeasePayment>  $echeances
     * @return \Generator<int, non-empty-list<LeasePayment>>
     */
    private function reserver(Builder $echeances, string $milestone): \Generator
    {
        $key = "reminder_{$milestone}_sent_at";
        $candidates = $this->isoler([], fn () => $echeances
            ->with([
                'lease.tenant.user',
                'lease.landlord',
                ...array_map(fn (string $relation) => "lease.property.{$relation}", PrimaryPropertyContact::eagerLoads()),
            ])
            ->whereNotIn('id', $this->payeesEnAttente)
            ->orderBy('id')
            ->get()) ?? [];

        // TCK-3488 (P294.05) — un retard ne se relance pas dans le jour de grâce qu'une maintenance a rendu : le jalon part après.
        $calculateur = app(LateFeeCalculator::class);
        $candidates = collect($candidates)->reject(fn (LeasePayment $payment): bool => $milestone !== 'due_soon'
            && empty(($payment->metadata ?? [])[$key])
            && $calculateur->dansUnJourDeGraceRendu($payment, now()));

        $groups = $candidates->groupBy(fn (LeasePayment $payment) => $payment->lease_id.'|'.$payment->due_date?->toDateString());

        foreach ($groups as $group) {
            $claimed = $group
                ->filter(fn (LeasePayment $payment) => $this->isoler([$payment], fn () => $this->claimOne($payment, $key)) === true)
                ->sortBy(fn (LeasePayment $payment) => $payment->payment_type === LeasePaymentType::Rent ? 0 : 1)
                ->values()
                ->all();

            if ($claimed !== []) {
                yield from self::parRelance($claimed);
            }
        }
    }

    private function claimOne(LeasePayment $payment, string $key): bool
    {
        return DB::transaction(function () use ($payment, $key): bool {
            $locked = LeasePayment::query()->whereKey($payment->id)->lockForUpdate()->first();
            if (! $locked
                || ! in_array($locked->status, self::OPEN_STATUSES, true)
                || ! empty(($locked->metadata ?? [])[$key])
            ) {
                return false;
            }
            $locked->forceFill(['metadata' => [...($locked->metadata ?? []), $key => now()->toIso8601String()]])->saveQuietly();
            // Le statut et le solde relus sous le verrou, les relations gardées.
            $payment->setRawAttributes($locked->getAttributes(), true);

            return true;
        });
    }

    /**
     * Le solde cumulé des échéances relancées ensemble (TCK-2679).
     *
     * @param  non-empty-list<LeasePayment>  $dues
     * @param  \Closure(LeasePayment): float  $montant  {@see dueAmount()} ou {@see payableAmount()}
     * @return array{amount: string, currency: string}
     */
    private function remaining(array $dues, \Closure $montant): array
    {
        $total = array_sum(array_map($montant, $dues));

        return NotificationRenderer::money(Currency::roundAmount($total, $dues[0]->currency), $dues[0]->currency);
    }

    /**
     * TCK-2706 (voie 2 du porteur, 2026-11-11) — le détail d'une relance qui porte des charges : le
     * solde du loyer (`rent`) et celui des charges (`charges`), qui font choisir le texte « loyer et
     * charges » ou « charges » ({@see NotificationCode::variant()}). Vide — le texte du loyer
     * d'aujourd'hui, octet pour octet — pour un loyer seul. TCK-4058 — toute autre échéance (une
     * régularisation, une pénalité posée à la main) part seule ({@see parRelance()}) et dit sa nature.
     *
     * @param  non-empty-list<LeasePayment>  $dues  un groupe de {@see parRelance()}
     * @param  \Closure(LeasePayment): float  $montant  {@see dueAmount()} ou {@see payableAmount()}
     * @return array<string, array{amount: string, currency: string}|string>
     */
    private function detail(array $dues, \Closure $montant): array
    {
        $detail = [];
        foreach ($dues as $due) {
            if (! in_array($due->payment_type, [LeasePaymentType::Rent, LeasePaymentType::Charges], true)) {
                return NotificationCode::natureDe($due->payment_type);
            }
            $detail[$due->payment_type->value] = NotificationRenderer::money($montant($due), $due->currency);
        }

        return isset($detail[LeasePaymentType::Charges->value]) ? $detail : [];
    }

    /**
     * TCK-4058 — les échéances d'un même jour en relances que leurs textes savent dire : le loyer et ses charges
     * ensemble, chaque autre ligne à part. Réunies, une régularisation et un loyer se lisaient « votre loyer » pour
     * leur total, avec le seul lien du loyer.
     *
     * @param  non-empty-list<LeasePayment>  $dues  le loyer en tête
     * @return list<non-empty-list<LeasePayment>>
     */
    private static function parRelance(array $dues): array
    {
        // La première échéance de chaque type du terme (loyer, charges) ; toutes les autres partent seules.
        $terme = collect($dues)
            ->filter(fn (LeasePayment $due): bool => in_array($due->payment_type?->value, LeaseService::SCHEDULED_PERIOD_TYPES, true))
            ->unique(fn (LeasePayment $due): string => $due->payment_type->value);
        $seules = collect($dues)->diffKeys($terme)->map(fn (LeasePayment $due): array => [$due]);

        return $seules->when($terme->isNotEmpty(), fn ($groupes) => $groupes->prepend($terme->values()->all()))->values()->all();
    }

    /**
     * Le solde d'une échéance arrondi à l'unité de sa devise, AVANT toute somme — l'arrondi de
     * `PaymentGatewayService::amountDue()` (TCK-593), sans la pénalité : ce que lisent le bailleur et
     * l'agent ({@see payableAmount()} pour le locataire). Sommer les
     * soldes bruts puis arrondir annonçait 650 001 pour deux liens qui encaissent 500 001 + 150 001
     * (vérification adverse de TCK-2706, d1).
     */
    private function dueAmount(LeasePayment $due): float
    {
        return Currency::roundAmount((float) $due->remaining_amount, $due->currency);
    }

    /**
     * TCK-2706 (vérification adverse, d3) — ce que le LOCATAIRE est invité à payer :
     * `PaymentGatewayService::amountDue()`, la somme même que son lien encaisse — le solde, plus la
     * pénalité restant due quand l'agence du bail l'encaisse en ligne. Le SMS d'un loyer de 500 000
     * à pénalité de 25 000 annonçait 500 000 quand son lien en encaissait 525 000. Une échéance qui ne
     * se paie pas en ligne (ou sans montant lisible) garde son solde ({@see dueAmount()}) : `amountDue()`
     * y rendrait 0 ou `null`, pas ce qui reste dû.
     */
    private function payableAmount(LeasePayment $due): float
    {
        $gateway = app(PaymentGatewayService::class);

        return $gateway->isPayable($due) ? ($gateway->amountDue($due) ?? $this->dueAmount($due)) : $this->dueAmount($due);
    }

    /**
     * Le locataire : son compte, sinon son téléphone (contact sans compte), sinon personne —
     * journalisé, sans exception. Un compte sans téléphone vérifié reçoit en plus le canal mobile
     * au numéro de sa fiche (TCK-1493).
     *
     * TCK-2706 (voie 2 du porteur, 2026-11-11) — le contact sans compte d'une relance qui porte les
     * charges reçoit le lien de CHAQUE échéance : `payment_url` celui du loyer (ou des charges seules),
     * `charges_url` celui des charges. Tous ou aucun : le SMS annonce chaque montant, et un montant
     * annoncé sans son lien ne se paierait pas par le message.
     *
     * @param  non-empty-list<LeasePayment>  $dues  le loyer en tête ({@see claim()})
     * @param  array<string, mixed>  $params
     */
    private function notifyTenant(NotificationService $notifications, array $dues, NotificationCode $code, array $params): void
    {
        $payment = $dues[0];
        $lease = $payment->lease;
        $tenant = $lease?->tenant;
        $target = $lease ? NotificationTarget::of('lease', $lease->id) : null;
        // P203.01 (TCK-2161) — les SMS et WhatsApp d'un bail partent par l'intégration de son agence.
        $agencyId = self::agenceDuBail($lease);

        if ($tenant?->user) {
            // VERIF-602 M2 — un compte n'a pas besoin du lien porteur : sa cloche mène à son bail.
            $notifications->send($tenant->user, $code, $params, $target, agencyId: $agencyId);
            // TCK-1493 (P107.01) — sans téléphone vérifié, le canal mobile part au numéro de la
            // fiche, avec les paramètres du compte : pas de lien porteur.
            $relais = ContactSansCompte::relaisMobileDuCompte($tenant->user, ContactSansCompte::fromCustomer($tenant));
            if ($relais !== null) {
                $notifications->send($relais, $code, $params, $target, agencyId: $agencyId);
            }

            return;
        }

        $contact = $tenant ? ContactSansCompte::fromCustomer($tenant) : null;
        if ($contact?->hasPhone()) {
            // TCK-602 (ADR-0051 §1) — 588 a prévu la place du lien, 602 le génère : le MÊME lien à
            // chaque relance, seulement si l'échéance se paie en ligne (un fournisseur au moins).
            // TCK-2706 — sans détail (`charges`), le seul lien de la tête du groupe, comme avant.
            $payables = $code->variant($params) !== null ? $dues : [$payment];
            $gateway = app(PaymentGatewayService::class);
            $guard = null;
            $enLigne = array_filter($payables, fn (LeasePayment $due): bool => $gateway->isPayable($due) && $gateway->availableProviders($due) !== []);
            if (count($enLigne) === count($payables)) {
                $links = app(LeasePaymentLinkService::class);
                $urls = array_map(fn (LeasePayment $due): string => $links->urlFor($due, locale: $contact->locale), $payables);
                $params['payment_url'] = $urls[0];
                if (isset($urls[1])) {
                    $params['charges_url'] = $urls[1];
                }
                // TCK-1346 (P132.04) — reporté à la nuit, le SMS relit son lien avant de partir ;
                // TCK-2706 — tous ses liens.
                $guard = count($urls) === 1 ? DeferredSmsGuard::forPayLink($urls[0]) : DeferredSmsGuard::forPayLinks(...$urls);
            }
            // P207.01 (TCK-2157) — au plus une fois (TCK-740) : un SMS que tous les fournisseurs
            // refusent n'est pas renvoyé, et laisse une activité d'exploitation sur l'échéance.
            $notifications->send($contact, $code, $params, $target, deferredSmsGuard: $guard, smsRefusalSubject: $payment, agencyId: $agencyId);

            return;
        }

        Log::info('[lease-reminders] locataire injoignable — ni compte ni téléphone valide', [
            'lease_payment_id' => $payment->id,
            'code' => $code->value,
        ]);
    }

    /**
     * TCK-2961 (ADR-0128 § 3) — l'échéance de tête du groupe parle dans la salle de son bail ; le geste
     * attendu (payer) est celui du locataire. Rien sans salle ; un échec n'arrête pas la relance.
     *
     * @param  array<string, scalar|null>  $data
     */
    private static function parlerDansLeFil(LeasePayment $payment, string $code, array $data): void
    {
        app(FilDeLObjet::class)->parler($payment, $code, $data + NotificationCode::natureDe($payment->payment_type), LeasePaymentService::locataireDe($payment));
    }

    private static function agenceDuBail(?Lease $lease): ?int
    {
        return $lease?->agency_id !== null ? (int) $lease->agency_id : null;
    }
}
