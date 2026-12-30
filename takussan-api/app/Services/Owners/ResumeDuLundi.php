<?php

namespace App\Services\Owners;

use App\Domain\Notifications\NotificationCode;
use App\Models\Agency;
use App\Models\Enums\Currency;
use App\Models\Enums\MaintenanceStatus;
use App\Models\Enums\OwnerProfileStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\MessageRelay;
use App\Models\NotificationPreference;
use App\Models\OwnerWeeklyDigest;
use App\Models\User;
use App\Notifications\OwnerWeeklyDigestNotification;
use App\Services\Dashboard\CollectedPayments;
use App\Services\Notifications\NotificationRenderer;
use App\Services\Notifications\PreferenceResolver;
use App\Services\Payout\PayoutCalculator;
use App\Services\Pont\EtatDAccord;
use App\Services\Pont\PersonneDuPont;
use App\Services\Pont\RegistreDesCanaux;
use App\Services\Pont\RoutageEntrant;
use App\Services\Property\PrimaryPropertyContact;
use App\Support\Jobs\EchecsIsoles;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * TCK-2985 (ADR-0132 § 6) — le résumé du lundi du bailleur.
 *
 * - **Destinataires** : un couple (bailleur, agence) par bien d'agence non supprimé dont le compte est le bailleur
 *   au sens de `BailleurDuBien::est` (désigné par `properties.user_id` ET un profil propriétaire dans l'agence),
 *   profil ACTIF ; et seulement si le compte a allumé l'événement ({@see PreferenceResolver::active()}, jamais la
 *   case `inapp`). Un résumé par couple : un bailleur de deux agences en reçoit deux, chacun sans l'autre.
 *   Un compte bloqué ou supprimé est écarté avant la réservation de la semaine, sans trace (TCK-3169).
 * - **La semaine** : la semaine ISO écoulée, lundi 00:00 → lundi suivant 00:00 exclu, heure de Dakar.
 * - **Le contenu** : des nombres et des totaux sur les SEULS biens du couple, rien de nominatif d'un locataire.
 * - **Idempotence** : `owner_weekly_digests` (unique par bailleur, agence, semaine), réservé AVANT l'envoi. L'envoi qui lève
 *   rend la réservation, sauf si un gabarit a pu partir (P282.07, TCK-3494).
 * - **Canal** : le gabarit par le pilote du pont ({@see self::parLePont()}), sinon l'e-mail
 *   ({@see OwnerWeeklyDigestNotification}, canal `mail` seul) ; jamais de SMS, jamais la cloche.
 */
final class ResumeDuLundi
{
    public const TIMEZONE = 'Africa/Dakar';

    /**
     * La clé du gabarit du résumé : `notification_templates.event` (migration `2026_11_19_298501`) et le nom chez Meta,
     * la convention des gabarits du pont (`pont_invitation`, `pont_nouveau_message`, TCK-2981). Le pilote le cherche
     * par (événement, canal, langue).
     */
    public const GABARIT = 'resume_hebdo_bailleur';

    /**
     * TCK-3623 (P299.05) — la semaine d'un loyer reçu : celle de son enregistrement (saisie ou traitement en ligne), à défaut celle
     * du paiement. Saisi après le lundi à sa vraie date, il n'entrait dans aucun résumé. Les rapports de l'agence comptent,
     * eux, par `paid_at` : les totaux d'une même semaine peuvent différer.
     */
    private const RECU_LE_SQL = 'COALESCE(lease_payments.marked_paid_at, lease_payments.paid_at)';

    public function __construct(
        private readonly PreferenceResolver $preferences,
        private readonly RegistreDesCanaux $registre,
        private readonly NotificationRenderer $renderer,
        private readonly PersonneDuPont $personnes,
    ) {}

    /** Le lundi 00:00 (heure de Dakar) de la semaine écoulée, à l'instant donné. */
    public static function debutDeLaSemaineEcoulee(?CarbonImmutable $maintenant = null): CarbonImmutable
    {
        return ($maintenant ?? CarbonImmutable::now())->setTimezone(self::TIMEZONE)->startOfWeek(CarbonImmutable::MONDAY)->subWeek();
    }

    /**
     * P282.07 (TCK-3494) — chaque couple est isolé : l'échec de l'un n'arrête pas les autres, et l'appelant lit `$echecs`.
     *
     * @return int combien de résumés sont partis
     */
    public function envoyer(EchecsIsoles $echecs, ?CarbonImmutable $maintenant = null): int
    {
        $debut = self::debutDeLaSemaineEcoulee($maintenant);

        $envoyes = 0;
        foreach ($this->destinataires() as [$userId, $agencyId, $biens]) {
            $echecs->isoler(['user_id' => $userId, 'agency_id' => $agencyId], function () use ($userId, $agencyId, $biens, $debut, &$envoyes): void {
                $envoyes += (int) $this->envoyerAuCouple($userId, $agencyId, $biens, $debut);
            });
        }

        return $envoyes;
    }

    /** @param  list<int>  $biens */
    private function envoyerAuCouple(int $userId, int $agencyId, array $biens, CarbonImmutable $debut): bool
    {
        $semaine = $debut->format('o-\WW');
        $user = User::query()->find($userId);
        $agence = Agency::query()->find($agencyId);
        // TCK-3169 (P263.03) — un compte non joignable s'écarte AVANT la réservation : le gabarit du pont ne passe pas
        // par `NotificationSending`, et l'e-mail coupé par l'écouteur se noterait « envoyé ».
        if (! PrimaryPropertyContact::joignable($user) || $agence === null) {
            return false;
        }

        // La réservation de la semaine : une seconde exécution n'envoie rien de plus. `insertOrIgnore`, jamais un
        // `try/catch` : sous PostgreSQL, une violation abandonne la transaction entière.
        $reserve = DB::table('owner_weekly_digests')->insertOrIgnore([
            'user_id' => $userId, 'agency_id' => $agencyId, 'week' => $semaine, 'created_at' => now(), 'updated_at' => now(),
        ]);
        if ($reserve === 0) {
            return false;
        }

        // Vrai dès qu'un envoi a pu partir : la réservation reste alors, quoi qu'il arrive ensuite.
        $aPuPartir = false;
        try {
            $params = $this->contenu($biens, $debut, $debut->addWeek(), PayoutCalculator::agencyCurrency($agence)->value) + ['agency' => (string) $agence->name];
            $canal = $this->parLePont($user, $agence, $params, $aPuPartir) ?? $this->parEmail($user, $params);
            $aPuPartir = true;
            OwnerWeeklyDigest::query()->where(['user_id' => $userId, 'agency_id' => $agencyId, 'week' => $semaine])->firstOrFail()
                ->forceFill(['channel' => $canal, 'sent_at' => $canal === null ? null : now()])->save();
        } catch (Throwable $e) {
            if (! $aPuPartir) {
                OwnerWeeklyDigest::query()->where(['user_id' => $userId, 'agency_id' => $agencyId, 'week' => $semaine])->delete();
            }

            throw $e;
        }

        return $canal !== null;
    }

    /**
     * Les couples (bailleur, agence, biens) qui reçoivent le résumé, en requêtes groupées.
     *
     * @return list<array{0: int, 1: int, 2: list<int>}>
     */
    public function destinataires(): array
    {
        $lignes = DB::table('properties')
            ->join('owner_profiles', fn ($j) => $j
                ->on('owner_profiles.user_id', '=', 'properties.user_id')
                ->on('owner_profiles.agency_id', '=', 'properties.agency_id'))
            ->whereNull('properties.deleted_at')
            ->whereNotNull('properties.agency_id')
            ->where('properties.held_by_agency', false)
            ->where('owner_profiles.status', OwnerProfileStatus::Active->value)
            ->orderBy('properties.user_id')->orderBy('properties.agency_id')->orderBy('properties.id')
            ->get(['properties.id', 'properties.user_id', 'properties.agency_id']);
        if ($lignes->isEmpty()) {
            return [];
        }

        // L'activation, en une requête : une case e-mail ou WhatsApp allumée (le défaut est éteint).
        $allumes = NotificationPreference::query()
            ->whereIn('user_id', $lignes->pluck('user_id')->unique()->values())
            ->where('event_type', PreferenceResolver::OWNER_WEEKLY_DIGEST)
            ->whereIn('channel', PreferenceResolver::OPT_IN_CHANNELS)
            ->where('enabled', true)
            ->distinct()
            ->pluck('user_id')
            ->map(fn ($id) => (int) $id)
            ->flip();

        $couples = [];
        foreach ($lignes as $ligne) {
            if (! $allumes->has((int) $ligne->user_id)) {
                continue;
            }
            $cle = $ligne->user_id.':'.$ligne->agency_id;
            $couples[$cle] ??= [(int) $ligne->user_id, (int) $ligne->agency_id, []];
            $couples[$cle][2][] = (int) $ligne->id;
        }

        return array_values($couples);
    }

    /**
     * Le contenu d'un résumé : les biens donnés, la semaine donnée. Paramètres BRUTS du code `owner.weekly_digest`.
     *
     * TCK-3240 (P268.08) — un montant par devise, `$devise` (celle de l'agence) d'abord, jamais leur somme.
     *
     * @param  list<int>  $biens
     * @return array<string, mixed>
     */
    public function contenu(array $biens, CarbonImmutable $debut, CarbonImmutable $fin, string $devise = Currency::XOF->value): array
    {
        $paiements = fn () => DB::table('lease_payments')
            ->join('leases', 'leases.id', '=', 'lease_payments.lease_id')
            ->whereIn('leases.property_id', $biens)
            // P324.07 (TCK-3762) — des loyers et leurs suites, encaissés comme en retard : une caution est détenue, pas reçue.
            ->whereIn('lease_payments.payment_type', CollectedPayments::leaseIncomeTypeValues())
            ->whereNull('lease_payments.deleted_at')
            ->whereNull('leases.deleted_at');

        $encaisses = $paiements()
            ->where('lease_payments.status', PaymentStatus::Paid->value)
            ->whereRaw(self::RECU_LE_SQL.' >= ?', [$debut->utc()])
            ->whereRaw(self::RECU_LE_SQL.' < ?', [$fin->utc()])
            ->groupBy('lease_payments.currency')
            ->selectRaw('lease_payments.currency, count(*) as n, coalesce(sum(lease_payments.amount), 0) as total')
            ->get();

        // En retard au dimanche soir : une échéance non soldée dont la date est passée.
        $enRetard = $paiements()
            ->whereIn('lease_payments.status', [PaymentStatus::Late->value, PaymentStatus::Pending->value, PaymentStatus::PartiallyPaid->value])
            ->where('lease_payments.due_date', '<', $fin->toDateString())
            ->groupBy('lease_payments.currency')
            ->selectRaw('lease_payments.currency, count(*) as n, coalesce(sum(lease_payments.amount), 0) as total')
            ->get();

        $interventions = fn () => DB::table('maintenance_requests')->whereIn('property_id', $biens)->whereNull('deleted_at');
        $ouvertes = $interventions()->where('created_at', '>=', $debut->utc())->where('created_at', '<', $fin->utc())->count();
        $closes = $interventions()
            ->whereIn('status', [MaintenanceStatus::Completed->value, MaintenanceStatus::Closed->value])
            ->where('completed_at', '>=', $debut->utc())->where('completed_at', '<', $fin->utc())
            ->count();

        $visites = DB::table('property_visits')
            ->whereIn('property_id', $biens)
            ->whereNotNull('confirmed_at')
            ->where('confirmed_at', '>=', $debut->utc())->where('confirmed_at', '<', $fin->utc())
            ->count();

        $total = fn (Collection $lignes): array => NotificationRenderer::moneyByCurrency(
            $lignes->mapWithKeys(fn (object $l): array => [(string) $l->currency => (float) $l->total])->all(),
            $devise,
        );

        return [
            'paid_count' => (int) $encaisses->sum('n'),
            'paid_total' => $total($encaisses),
            'late_count' => (int) $enRetard->sum('n'),
            'late_total' => $total($enRetard),
            'maintenance_opened' => $ouvertes,
            'maintenance_closed' => $closes,
            'visits' => $visites,
        ];
    }

    /**
     * La voie du pont : le gabarit {@see self::GABARIT}, par le premier pilote de l'ordre de repli
     * (`config('messagerie.repli')`, résolu par {@see RegistreDesCanaux}) qui est déclaré, actif et porte la capacité
     * « gabarits » ; jamais un texte libre, donc jamais le SMS (sans gabarit). Seulement si la case mobile de
     * l'événement est allumée et le numéro joignable ({@see PreferenceResolver::shouldSend()} : vérifié, WhatsApp non
     * refusé), et le numéro non opposé sur ce canal.
     *
     * Envoyé : un relais `purpose = digest` (agence du résumé, bailleur, identifiant du fournisseur), cible de la réponse
     * ({@see RoutageEntrant::agenceDuResume()}). Indisponible ou échec sûr : le pilote suivant, puis `null` (l'e-mail).
     * Ambigu : le canal, et pas d'e-mail (règle de TCK-766).
     *
     * @param  array<string, mixed>  $params
     * @param  bool  $aPuPartir  mis à vrai avant d'appeler un pilote, rendu à faux sur un échec sûr
     * @return string|null le canal effectif, ou `null` : à l'e-mail
     */
    private function parLePont(User $user, Agency $agence, array $params, bool &$aPuPartir): ?string
    {
        $code = NotificationCode::OwnerWeeklyDigest;
        $event = (string) $code->preferenceEvent();
        if (blank($user->phone) || ! $this->preferences->shouldSend($user, $event, PreferenceResolver::CHANNEL_WHATSAPP)) {
            return null;
        }
        // TCK-3171 — un STOP reçu d'un autre de ses numéros vaut aussi ici : à l'e-mail.
        if ($this->personnes->oppose($user)) {
            return null;
        }
        $telephone = (string) $user->phone;
        $locale = $user->preferredLocale() ?? (string) config('app.locale');
        $formatted = $this->renderer->format($code, $params, $locale, $user->timezone ?: NotificationRenderer::DEFAULT_TIMEZONE);
        // Les variables du corps, dans l'ordre de `NotificationCode::params()` : celui des `meta_variables` du gabarit.
        $variables = array_map(fn (string $nom): string => (string) ($formatted[$nom] ?? '—'), array_keys($code->params()));

        foreach ((array) config('messagerie.repli', []) as $nom) {
            $nom = (string) $nom;
            if (! in_array($nom, RegistreDesCanaux::noms(), true) || ! (bool) config('messagerie.canaux.'.$nom.'.actif', false)) {
                continue;
            }
            $canal = $this->registre->canal($nom);
            if (! $canal->capacites()->gabarits || $canal->accord($telephone) === EtatDAccord::Oppose) {
                continue;
            }

            $aPuPartir = true;
            $resultat = $canal->envoyerGabarit($telephone, self::GABARIT, $locale, $variables, ['agency_id' => null]);
            if (! $resultat->envoye() && ! $resultat->ambigu) {
                $aPuPartir = false;

                continue;
            }

            MessageRelay::query()->create([
                'purpose' => MessageRelay::PURPOSE_DIGEST,
                'direction' => MessageRelay::DIRECTION_OUT,
                'agency_id' => $agence->id,
                'user_id' => $user->id,
                'channel' => $canal->nom(),
                'form' => $resultat->forme,
                'template' => $resultat->gabarit ?? self::GABARIT,
                'phone' => $telephone,
                'business_number_id' => $resultat->numeroDEntreprise,
                'provider_message_id' => $resultat->identifiantExterne,
                'status' => $resultat->envoye() ? 'envoye' : 'echec',
                'sent_at' => now(),
            ]);

            return $canal->nom();
        }

        return null;
    }

    /** @param  array<string, mixed>  $params */
    private function parEmail(User $user, array $params): ?string
    {
        if (blank($user->email)) {
            return null;
        }
        $user->notify(new OwnerWeeklyDigestNotification($params));

        return 'mail';
    }
}
