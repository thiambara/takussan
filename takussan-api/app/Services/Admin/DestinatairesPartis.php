<?php

namespace App\Services\Admin;

use App\Models\AlertDelivery;
use App\Models\AlertRule;
use App\Models\Enums\UserStatus;
use App\Models\User;
use App\Support\CaseInsensitive;
use Illuminate\Database\Eloquent\Builder;

/**
 * P387.01 (TCK-4087) — les adresses d'une règle d'alerte (`alert_rules.recipients_json`) dont le titulaire est parti :
 * compte bloqué ou supprimé, accès à la console retiré. `alerts:ensure-ops-rules` y range les super-admins du jour, et rien
 * ne les en sortait : l'opérateur retiré continuait de recevoir les alertes. Une adresse qu'aucun compte ne porte (une
 * boîte d'équipe, un prestataire) reste un destinataire : elle a été écrite à la main.
 */
final class DestinatairesPartis
{
    /**
     * @param  iterable<mixed>  $emails
     * @return list<string> celles des adresses reçues qui ne reçoivent plus rien, telles qu'écrites
     */
    public static function parmi(iterable $emails): array
    {
        $parCle = [];
        foreach ($emails as $email) {
            if (is_string($email) && trim($email) !== '') {
                $parCle[CaseInsensitive::fold(trim($email))][] = $email;
            }
        }
        if ($parCle === []) {
            return [];
        }

        $partis = User::query()->withTrashed()
            ->whereIn('email', array_map('strval', array_keys($parCle)))
            ->where(fn (Builder $q) => $q
                ->whereNotNull('deleted_at')
                ->orWhereIn('status', [UserStatus::Blocked->value, UserStatus::Deleted->value])
                ->orWhereHas('platformProfile', fn (Builder $p) => $p->whereNotNull('revoked_at')))
            ->pluck('email');

        return $partis->flatMap(fn (string $email) => $parCle[CaseInsensitive::fold($email)] ?? [])->values()->all();
    }

    /** L'effacement d'un compte : son adresse quitte les règles et le journal des envois, qui la gardaient en clair. */
    public static function retirer(string $email): void
    {
        $cle = CaseInsensitive::fold(trim($email));
        AlertRule::query()->lockForUpdate()->get()->each(function (AlertRule $rule) use ($cle): void {
            $recipients = $rule->recipients_json ?? [];
            $emails = (array) ($recipients['emails'] ?? []);
            $restants = array_values(array_filter($emails, fn (mixed $e): bool => ! is_string($e) || CaseInsensitive::fold(trim($e)) !== $cle));
            if (count($restants) !== count($emails)) {
                $rule->forceFill(['recipients_json' => ['emails' => $restants] + $recipients])->save();
            }
        });
        AlertDelivery::query()
            ->where('channel', 'email')
            ->whereRaw(CaseInsensitive::sql('recipient_label').' = ?', [$cle])
            ->update(['recipient_label' => 'deleted@takussan.local']);
    }
}
