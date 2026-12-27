<?php

namespace App\Services\Notifications\Sms;

use App\Jobs\SendDeferredSmsJob;
use App\Listeners\Notifications\RienPourUnCompteNonJoignable;
use App\Models\Enums\InvitationStatus;
use App\Models\Invitation;
use App\Models\LeasePaymentLink;
use App\Models\User;
use App\Services\Invitation\InvitationService;
use App\Services\Payments\LeasePaymentLinkService;
use App\Services\Property\PrimaryPropertyContact;
use Illuminate\Notifications\Notification;

/**
 * TCK-1346 (P132.04) — ce qu'un SMS porteur de lien doit relire avant de partir.
 *
 * Entre 22 h et 6 h, le routeur remet le texte DÉJÀ RENDU à {@see SendDeferredSmsJob},
 * qui l'envoie au matin. Une invitation révoquée ou relancée (jeton neuf), un lien de paiement
 * régénéré ou révoqué pendant la nuit ne valent plus rien : le SMS de 6 h mènerait à un 410. La
 * garde voyage dans le contexte du SMS (`deferred_guard`) et ne porte que des identifiants et un
 * jeton HACHÉ — jamais le jeton.
 *
 * Une garde de type inconnu laisse partir le message : elle ne retient que ce qu'elle sait juger.
 */
final class DeferredSmsGuard
{
    public const CONTEXT_KEY = 'deferred_guard';

    /** TCK-3169 (P263.03) — l'identifiant du compte destinataire, à côté de la garde du lien : un SMS peut porter les deux. */
    public const ACCOUNT_KEY = 'deferred_account';

    /**
     * Ce que le contexte d'un SMS de notification emmène pour relire son compte au matin : rien pour un contact sans
     * compte, ni pour un avis du compte, qui atteint aussi un compte bloqué.
     *
     * @return array<string, int>
     */
    public static function forAccount(object $notifiable, Notification $notification): array
    {
        return $notifiable instanceof User && ! RienPourUnCompteNonJoignable::estUnAvisDuCompte($notification)
            ? [self::ACCOUNT_KEY => (int) $notifiable->getKey()]
            : [];
    }

    /**
     * Le compte du SMS reçoit-il encore ? Bloqué ou supprimé dans la nuit : non. Sans compte à relire : oui.
     *
     * @param  array<string, mixed>  $context
     */
    public function accountStillReachable(array $context): bool
    {
        $id = $context[self::ACCOUNT_KEY] ?? null;

        return $id === null || PrimaryPropertyContact::joignable(User::query()->find($id));
    }

    /** @return array{type: string, id: int, token_hash: string} */
    public static function forInvitation(Invitation $invitation): array
    {
        return ['type' => 'invitation', 'id' => (int) $invitation->getKey(), 'token_hash' => hash('sha256', (string) $invitation->token)];
    }

    /** @return array{type: string, token_hash: string} le lien `…/pay/{jeton}` qu'émet {@see LeasePaymentLinkService} */
    public static function forPayLink(string $url): array
    {
        $token = (string) preg_replace('#^.*/pay/#', '', (string) strtok($url, '?'));

        return ['type' => 'pay_link', 'token_hash' => LeasePaymentLink::hashToken($token)];
    }

    /**
     * TCK-2706 — les liens d'une relance fusionnée (le loyer, puis les charges) : le SMS ne part que
     * si TOUS servent encore. Il annonce chaque montant à côté de son lien ; un lien mort ferait
     * annoncer une somme que le message ne permet plus de payer.
     *
     * @return array{type: string, token_hashes: list<string>}
     */
    public static function forPayLinks(string ...$urls): array
    {
        return ['type' => 'pay_links', 'token_hashes' => array_values(array_map(
            fn (string $url): string => self::forPayLink($url)['token_hash'],
            $urls,
        ))];
    }

    /** @param  array<string, mixed>  $guard */
    public function stillValid(array $guard): bool
    {
        return match ($guard['type'] ?? null) {
            'invitation' => $this->invitationStillValid((int) ($guard['id'] ?? 0), (string) ($guard['token_hash'] ?? '')),
            'pay_link' => app(LeasePaymentLinkService::class)->isLive((string) ($guard['token_hash'] ?? '')),
            'pay_links' => $this->payLinksStillValid($guard['token_hashes'] ?? null),
            default => true,
        };
    }

    private function payLinksStillValid(mixed $hashes): bool
    {
        if (! is_array($hashes) || $hashes === []) {
            return false;
        }
        foreach ($hashes as $hash) {
            if (! app(LeasePaymentLinkService::class)->isLive((string) $hash)) {
                return false;
            }
        }

        return true;
    }

    /** Les règles de `InvitationService::lookupActiveInvitation`, sans lever. */
    private function invitationStillValid(int $id, string $tokenHash): bool
    {
        $invitation = Invitation::query()->find($id);
        // TCK-3223 (P263.03) — le SMS part au numéro : le compte qui le porte a pu être bloqué dans la nuit.
        $compte = $invitation === null ? null : app(InvitationService::class)->recipientAccount($invitation->email, $invitation->phone);

        return $invitation !== null
            && ($compte === null || PrimaryPropertyContact::joignable($compte))
            && hash_equals(hash('sha256', (string) $invitation->token), $tokenHash)
            && $invitation->status === InvitationStatus::Sent
            && ! $invitation->estSuspendue()
            && ! $invitation->cibleDisparue()
            && ! $invitation->ficheDUnAutreCompte()
            && ! $invitation->profilFerme()
            && $invitation->terme()?->isPast() !== true;
    }
}
