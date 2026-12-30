<?php

namespace App\Services\Admin;

use App\Domain\Alerts\AlertableEvents;
use App\Http\Resources\Bases\BaseResource;
use App\Jobs\SendAdminAlert;
use App\Models\AlertDelivery;
use App\Models\AlertRule;
use App\Models\AlertTrigger;
use App\Models\PlatformPayout;
use App\Models\User;
use App\Support\Logging\SafeExceptionContext;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Spatie\Activitylog\Models\Activity;
use Throwable;

class AlertRuleService
{
    public function all(): array
    {
        $rules = AlertRule::query()->latest()->get();
        $ids = $rules->modelKeys();

        // TCK-3034 — le dernier déclenchement journalisé de chaque règle (envoi réussi ou non), et son dernier
        // envoi resté en échec. Deux requêtes pour toute la liste.
        $fired = AlertDelivery::query()
            ->join('alert_triggers', 'alert_triggers.id', '=', 'alert_deliveries.alert_trigger_id')
            ->whereIn('alert_deliveries.alert_rule_id', $ids)
            ->groupBy('alert_deliveries.alert_rule_id')
            ->selectRaw('alert_deliveries.alert_rule_id, max(alert_triggers.triggered_at) as last_fired_at')
            ->pluck('last_fired_at', 'alert_rule_id');
        $failures = AlertDelivery::query()
            ->selectRaw('distinct on (alert_rule_id) alert_rule_id, updated_at, channel, recipient_label, error_code')
            ->whereIn('alert_rule_id', $ids)
            ->where('status', AlertDelivery::STATUS_FAILED)
            ->orderBy('alert_rule_id')
            ->orderByDesc('updated_at')
            ->orderByDesc('id')
            ->get()
            ->keyBy('alert_rule_id');

        return $rules->map(function (AlertRule $rule) use ($fired, $failures): array {
            $failure = $failures->get($rule->id);
            $firedAt = $fired->get($rule->id);

            return $this->payload($rule) + [
                'last_fired_at' => $firedAt === null ? null : BaseResource::instantOnWire(Carbon::parse($firedAt)),
                'last_failure' => $failure === null ? null : [
                    'at' => BaseResource::instantOnWire($failure->updated_at),
                    'channel' => $failure->channel,
                    'recipient_label' => $failure->recipient_label,
                    'error_code' => $failure->error_code,
                ],
            ];
        })->all();
    }

    public function create(array $payload, User $actor): array
    {
        $rule = new AlertRule([
            'event' => $payload['event'],
            'channels_json' => $payload['channels'],
            'recipients_json' => $payload['recipients'],
            'is_active' => $payload['is_active'] ?? true,
            'updated_by_id' => $actor->id,
        ]);
        $this->exigerUnDestinataire($rule);
        $rule->save();
        $this->audit($actor, $rule, 'created');

        return $this->payload($rule);
    }

    public function update(AlertRule $rule, array $payload, User $actor): array
    {
        $before = $rule->recipients_json ?? [];
        $rule->fill([
            'event' => $payload['event'] ?? $rule->event,
            'channels_json' => $payload['channels'] ?? $rule->channels_json,
            'recipients_json' => $payload['recipients'] ?? $rule->recipients_json,
            'is_active' => $payload['is_active'] ?? $rule->is_active,
            'updated_by_id' => $actor->id,
        ]);
        // Un autre changement (l'événement, l'extinction) ne se refuse pas pour un destinataire parti depuis.
        if (array_intersect(['channels', 'recipients'], array_keys($payload)) !== [] || ($payload['is_active'] ?? false)) {
            $this->exigerUnDestinataire($rule);
        }
        $rule->save();
        $this->audit($actor, $rule, 'updated', self::recipientsMovement($before, $rule->recipients_json ?? []));

        return $this->payload($rule->refresh());
    }

    public function delete(AlertRule $rule, User $actor): void
    {
        $this->audit($actor, $rule, 'deleted');
        $rule->delete();
    }

    public function test(AlertRule $rule): void
    {
        // TCK-3448 (P292.05) — `dispatchForActivity()` ignore un événement sorti du catalogue : son test promettrait
        // une alerte qui ne viendra jamais.
        abort_code_unless(AlertableEvents::has((string) $rule->event), 422, 'alert_rule.event_unknown');
        abort_code_if(SendAdminAlert::targets($rule) === [], 422, 'alert_rule.no_recipient');

        SendAdminAlert::dispatch($rule->id, [
            'title' => '[TEST] '.$rule->event,
            'message' => __('notifications.admin_alert.test_message', ['event' => $rule->event]),
            'audit_url' => '/super-admin/audit?filter[event]='.$rule->event,
            'event' => $rule->event,
            'actor_id' => null,
            'subject_id' => null,
        ], true);
    }

    public function dispatchForActivity(Activity $activity): void
    {
        $event = (string) $activity->event;
        if (! AlertableEvents::has($event)) {
            return;
        }

        $rules = AlertRule::query()
            ->where('event', $event)
            ->where('is_active', true)
            ->orderBy('id')
            ->get();
        if ($rules->isEmpty()) {
            return;
        }

        // TCK-3034 — le déclenchement et ses lignes d'envoi s'écrivent AVANT de livrer, dans le processus qui
        // évalue (TCK-679 : jamais par la file). Leur échec ne retient jamais l'alerte : elle part sans journal.
        $triggerId = $this->journal($activity, $event, $rules);

        $rules->each(function (AlertRule $rule) use ($activity, $event, $triggerId): void {
            $job = new SendAdminAlert($rule->id, [
                'title' => $event,
                'message' => __('notifications.admin_alert.activity_message', [
                    'event' => $event,
                    'actor' => (string) $activity->causer_id,
                    'subject' => (string) $activity->subject_id,
                ]).$this->failingSuffix($activity),
                'audit_url' => '/super-admin/audit?filter[event]='.$event,
                'event' => $event,
                'actor_id' => $activity->causer_id,
                'subject_id' => $activity->subject_id,
            ], false, $triggerId);

            if (! self::isOperational($event)) {
                dispatch($job);

                return;
            }

            $this->deliverNow($job, $rule, $event);
        });
    }

    /**
     * Écrit le déclenchement et une ligne d'envoi par (règle, canal, destinataire). Dans son propre point de
     * sauvegarde : l'écouteur tourne souvent dans la transaction de l'appelant (impersonation, effacement), et
     * une erreur SQL non isolée y abandonnerait la transaction entière — le geste métier avec.
     *
     * Un déclenchement d'état clôt en `superseded` celui du même événement resté ouvert : un seul ouvert par
     * événement, même quand l'état gardé en cache a été perdu entre deux passages.
     *
     * @param  Collection<int, AlertRule>  $rules
     */
    private function journal(Activity $activity, string $event, Collection $rules): ?int
    {
        try {
            return DB::transaction(function () use ($activity, $event, $rules): int {
                if (AlertableEvents::isState($event)) {
                    AlertTrigger::query()
                        ->where('event', $event)
                        ->whereNull('resolved_at')
                        ->update(['resolved_at' => now(), 'resolution' => AlertTrigger::RESOLUTION_SUPERSEDED, 'updated_at' => now()]);
                }

                $trigger = AlertTrigger::query()->create([
                    'event' => $event,
                    'activity_id' => $activity->id,
                    'subject_type' => $activity->subject_type,
                    'subject_id' => $activity->subject_id,
                    'detail' => $this->detail($activity, $event),
                    'triggered_at' => now(),
                ]);

                $now = now();
                $lines = [];
                foreach ($rules as $rule) {
                    foreach (SendAdminAlert::targets($rule) as $target) {
                        $lines[] = [
                            'alert_trigger_id' => $trigger->id,
                            'alert_rule_id' => $rule->id,
                            'channel' => $target['channel'],
                            'recipient_label' => $target['label'],
                            'recipient_hash' => $target['hash'],
                            'status' => AlertDelivery::STATUS_PENDING,
                            'attempts' => 0,
                            'created_at' => $now,
                            'updated_at' => $now,
                        ];
                    }
                }
                if ($lines !== []) {
                    AlertDelivery::query()->insert($lines);
                }

                return (int) $trigger->id;
            });
        } catch (Throwable $e) {
            Log::error('[AlertRuleService] Alert journal write failed', [
                'event' => $event,
                'activity_id' => $activity->id,
            ] + SafeExceptionContext::of($e));

            return null;
        }
    }

    /**
     * La liste blanche de l'événement ({@see AlertableEvents::detailKeys()}) — jamais `properties` en entier. Un
     * reversement y ajoute son montant, lu sur le reversement (décimal tel qu'en base, principe 3).
     *
     * @return array<string, mixed>
     */
    private function detail(Activity $activity, string $event): array
    {
        $properties = $activity->properties?->all() ?? [];
        $detail = array_intersect_key($properties, array_flip(AlertableEvents::detailKeys($event)));

        if (AlertableEvents::family($event) === AlertableEvents::FAMILY_ARGENT && $activity->subject_type === PlatformPayout::class) {
            $payout = PlatformPayout::query()->find($activity->subject_id);
            if ($payout !== null) {
                $detail += [
                    'payout_id' => $payout->id,
                    'agency_id' => $payout->agency_id,
                    'net_amount' => $payout->getRawOriginal('net_amount'),
                    'currency' => $payout->currency,
                    'period_start' => BaseResource::calendarDateOnWire($payout->period_start),
                    'period_end' => BaseResource::calendarDateOnWire($payout->period_end),
                ];
            }
        }

        return $detail;
    }

    /**
     * TCK-679 (P14.01) — une alerte d'exploitation est écrite par `alerts:evaluate`, dans le
     * scheduler. Mise en file, elle attendrait le worker dont elle annonce peut-être la panne
     * (`ops_queue_stalled` sur `default`) : elle part donc ici, dans le processus qui l'évalue.
     */
    public static function isOperational(string $event): bool
    {
        return str_starts_with($event, 'ops_');
    }

    /**
     * Synchrone, un canal en échec lèverait dans l'écouteur de création du journal : la commande
     * tomberait, sans évaluer les transitions suivantes ni livrer les autres règles. L'échec est
     * compté sur la règle par `SendAdminAlert::failed()` (la file `sync` l'appelle) et journalisé
     * sous sa forme sûre (ADR-0044) ; il n'est pas retenté.
     */
    private function deliverNow(SendAdminAlert $job, AlertRule $rule, string $event): void
    {
        try {
            dispatch_sync($job);
        } catch (Throwable $e) {
            Log::error('[AlertRuleService] Operational alert delivery failed', [
                'alert_rule_id' => $rule->id,
                'event' => $event,
            ] + SafeExceptionContext::of($e));
        }
    }

    /**
     * TCK-769 (P14.05) — le message nomme les sondes en échec (`properties.failing`, écrit par
     * `alerts:evaluate`) : sans cela, il fallait ouvrir le journal d'audit pour savoir laquelle.
     */
    private function failingSuffix(Activity $activity): string
    {
        $failing = $activity->properties['failing'] ?? null;
        if (! is_array($failing) || $failing === []) {
            return '';
        }

        $probes = collect($failing)
            ->map(fn ($status, $probe): string => $probe.' ('.(is_scalar($status) ? $status : '?').')')
            ->implode(', ');

        return __('notifications.admin_alert.failing_suffix', ['probes' => $probes]);
    }

    /** P387.02 — une règle active qui ne prévient personne passe pour une surveillance : elle se refuse. */
    private function exigerUnDestinataire(AlertRule $rule): void
    {
        abort_code_if($rule->is_active && SendAdminAlert::targets($rule) === [], 422, 'alert_rule.no_recipient');
    }

    private function payload(AlertRule $rule): array
    {
        return [
            'id' => $rule->id,
            'event' => $rule->event,
            // TCK-3448 — faux : l'événement a quitté le catalogue, la règle ne sonnera plus.
            'event_known' => AlertableEvents::has((string) $rule->event),
            'channels' => $rule->channels_json ?? [],
            'recipients' => $rule->recipients_json ?? [],
            // P387.01, P387.02 (TCK-4087) — les adresses qui ne reçoivent plus rien, et s'il reste quelqu'un à prévenir.
            'departed_emails' => DestinatairesPartis::parmi($rule->recipients_json['emails'] ?? []),
            'reaches_someone' => SendAdminAlert::targets($rule) !== [],
            'is_active' => $rule->is_active,
            'last_triggered_at' => BaseResource::instantOnWire($rule->last_triggered_at),
            'failure_count' => $rule->failure_count,
        ];
    }

    /**
     * P330.04 — combien d'adresses et de webhooks la modification a ajoutés et retirés. Des comptes seulement : une
     * adresse est une donnée personnelle, l'URL d'un webhook un secret, et le journal garde ce qu'on y écrit.
     *
     * @param  array<string, mixed>  $before
     * @param  array<string, mixed>  $after
     * @return array<string, int>
     */
    private static function recipientsMovement(array $before, array $after): array
    {
        $counts = [];
        foreach (['emails', 'webhooks'] as $kind) {
            $old = array_unique((array) ($before[$kind] ?? []));
            $new = array_unique((array) ($after[$kind] ?? []));
            $counts[$kind.'_added'] = count(array_diff($new, $old));
            $counts[$kind.'_removed'] = count(array_diff($old, $new));
        }

        return $counts;
    }

    /** @param  array<string, int>  $movement */
    private function audit(User $actor, AlertRule $rule, string $action, array $movement = []): void
    {
        activity('Admin')
            ->causedBy($actor)
            ->performedOn($rule)
            ->withProperties(['event' => $rule->event, 'action' => $action] + $movement)
            ->event('super_admin_alert_rule_'.$action)
            ->log('Règle alerte sensible modifiée');
    }
}
