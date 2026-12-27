<?php

namespace App\Services\Visit;

use App\Domain\Notifications\NotificationCode;
use App\Domain\Notifications\NotificationTarget;
use App\Http\Resources\Bases\BaseResource;
use App\Models\Enums\NotificationChannel;
use App\Models\Property;
use App\Models\PropertyVisit;
use App\Models\User;
use App\Notifications\Channels\WhatsappChannel;
use App\Notifications\CodedNotification;
use App\Rules\PersonnelDeLAgence;
use App\Services\Lead\ContactLeadService;
use App\Services\Model\NotificationService;
use App\Services\Notifications\ContactSansCompte;
use App\Services\Notifications\NotificationRenderer;
use App\Services\Property\PrimaryPropertyContact;
use App\Support\AppKeyHmac;
use App\Support\LienFront;
use App\Support\Logging\SafeExceptionContext;
use App\Support\TelephoneSaisi;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Traits\Localizable;

/**
 * TCK-590 — qui est prévenu de quoi, pour une visite. Extrait de `PropertyVisitController`
 * (`notifyRequested`, `notifyConfirmed`, `managingUsers`) pour être partagé avec la demande
 * publique, qui ne prévenait PERSONNE : `PublicPropertyController::visitRequest` faisait un
 * `PropertyVisit::create` direct, sans agent, sans notification, sans quota — et c'était le chemin
 * que tous les clients empruntaient.
 *
 * **Vers l'agence** : l'agent assigné, le contact principal du bien, le propriétaire ; si la
 * visite est non attribuée, les admins de l'agence (le repli de `ContactLeadService`).
 *
 * **Vers le visiteur** : son compte s'il en a un ; sinon un {@see ContactSansCompte} — son e-mail
 * et son téléphone saisis, dans la langue enregistrée sur la visite. Un seul envoi par visite et
 * par événement.
 *
 * TCK-588 (ADR-0032) — chaque événement est un CODE envoyé par {@see NotificationService::send()} :
 * la ligne de la cloche, l'e-mail, le push et le SMS sont rendus dans la langue du destinataire,
 * l'heure dans son fuseau (Dakar par défaut) suivie de ce fuseau (`timezone`).
 *
 * Un échec d'envoi ne casse jamais la requête qui l'a déclenché.
 */
class VisitNotifier
{
    use Localizable; // TCK-2871 — le SMS consigné se rend dans la langue du destinataire.

    /**
     * Vérification adverse (B2′, passe 3 R1) — SMS de visite vers un même numéro, par ÉMETTEUR :
     * l'agence du bien, ou le particulier pour un bien sans agence.
     */
    public const SMS_PAR_HEURE = 5;

    public const SMS_PAR_JOUR = 10;

    /** Passe 3 (R1) — le filet du destinataire, tous émetteurs confondus. */
    public const SMS_PAR_JOUR_PAR_NUMERO = 20;

    /** Passe 3 (n1′) — SMS de visite par jour pour un même UTILISATEUR émetteur, tous numéros. */
    public const SMS_PAR_JOUR_PAR_EMETTEUR = 20;

    /** Passe 3 (R1) — le code rendu à l'appelant quand le SMS au visiteur est retenu. */
    public const CODE_SMS_RETENU = 'visit_sms_capped';

    public function __construct(
        private readonly ContactLeadService $leads,
        private readonly NotificationService $notifications,
    ) {}

    public function requested(PropertyVisit $visit): void
    {
        // TCK-2502 — une demande par tranche dit la tranche et « heure à fixer », jamais le début
        // de tranche comme une heure demandée.
        $code = $visit->preferred_window !== null ? NotificationCode::VisitRequestedWindow : NotificationCode::VisitRequested;
        $this->toAgency($visit, $code, withPrimaryAndOwner: true);
    }

    /**
     * Les événements vers le visiteur rendent le sort du SMS ({@see self::toVisitor()}) :
     * `true` non retenu par une borne et mis en file, `false` retenu par une borne, `null` aucun
     * SMS prévu. ⚠ `true` ne dit PAS « parti » (P179.04, TCK-1799) : l'envoi part ensuite par
     * `CodedNotification`, en file, et son échec ne se voit qu'au worker
     * ({@see CodedNotification::failed()}).
     */
    public function confirmed(PropertyVisit $visit, ?User $emetteur = null, ?RemiseAuVisiteur $remise = null): ?bool
    {
        // TCK-2871 — `$remise` : ce qui est remis aux canaux (canaux, SMS rendu), pour la réponse de
        // la visite planifiée par l'agence.
        return $this->toVisitor($visit, NotificationCode::VisitConfirmed, $emetteur, $remise);
    }

    /**
     * TCK-2871 — l'agence a marqué le visiteur « Absent » : il est prévenu, avec le lien public du bien
     * pour en demander une autre. Même borne SMS que les autres SMS de visite ; rend son sort.
     */
    public function noShow(PropertyVisit $visit, ?User $emetteur = null): ?bool
    {
        return $this->toVisitor($visit, NotificationCode::VisitNoShow, $emetteur);
    }

    /**
     * Passe 4 (X2) — le rappel de visite de TCK-588 (`SendPropertyVisitReminders`) vers un contact
     * SANS COMPTE passe par la même borne que les autres SMS de visite ({@see self::borneLeSms()}) :
     * il compte contre le numéro × l'agence et contre le filet du numéro, et ne part plus par le
     * canal mobile une fois une borne atteinte. Il n'était soumis qu'à la limite générique du
     * canal, et le filet « qui protège le destinataire » ne le voyait pas.
     *
     * TCK-3603 — et l'avis `visit.agency_suspended`, qui prend la place du rappel, par la même borne.
     *
     * @param  array<string, mixed>  $params  les paramètres du code
     * @return bool|null le sort du SMS, comme {@see self::confirmed()}
     */
    public function reminderToContact(PropertyVisit $visit, ContactSansCompte $contact, array $params, NotificationCode $code = NotificationCode::VisitReminder): ?bool
    {
        $sms = $this->borneLeSms($visit, $this->numeroMobile($contact, $code), $code, null);
        $this->notifications->send($contact, $code, $params, null, mobileBorne: $sms === true);

        return $sms;
    }

    /** L'agence a déplacé l'heure : le visiteur est prévenu. */
    public function rescheduledByAgency(PropertyVisit $visit, ?User $emetteur = null): ?bool
    {
        return $this->toVisitor($visit, NotificationCode::VisitRescheduled, $emetteur);
    }

    /**
     * TCK-2849 (ADR-0112 § 4) — le bailleur a confirmé la visite, à son heure ou à un autre créneau :
     * l'agent attribué l'apprend, avec le nom du bailleur — à défaut d'agent joignable, le repli des
     * avis de l'agence ({@see self::agencyRecipients()}). Jamais le bailleur lui-même.
     */
    public function confirmedByOwner(PropertyVisit $visit, User $bailleur): void
    {
        $this->toAgency($visit, NotificationCode::VisitConfirmedByOwner, sauf: $bailleur);
    }

    /** Le visiteur propose un autre créneau : l'agence est prévenue. */
    public function rescheduledByVisitor(PropertyVisit $visit): void
    {
        $this->toAgency($visit, NotificationCode::VisitRescheduledByVisitor);
    }

    public function cancelledByAgency(PropertyVisit $visit, ?User $emetteur = null): ?bool
    {
        // TCK-2502 — une visite à tranche annulée avant que l'heure soit fixée : le jour et la
        // tranche, jamais le début de tranche comme une heure.
        $code = $visit->preferred_window !== null ? NotificationCode::VisitCancelledWindow : NotificationCode::VisitCancelled;

        return $this->toVisitor($visit, $code, $emetteur);
    }

    public function cancelledByVisitor(PropertyVisit $visit): void
    {
        $this->toAgency($visit, $visit->preferred_window !== null ? NotificationCode::VisitCancelledByVisitorWindow : NotificationCode::VisitCancelledByVisitor);
    }

    /**
     * Les humains à prévenir côté agence.
     *
     * Une demande neuve (`$withPrimaryAndOwner`) va aussi au contact principal et au propriétaire :
     * ce sont eux qui la voient arriver. Les événements suivants vont à l'agent assigné — à défaut,
     * aux admins de l'agence, puis au contact principal d'un bien sans agence.
     *
     * Vérification adverse (M2) — un agent assigné qui ne peut plus rien recevoir (bloqué,
     * supprimé, profil suspendu ou retiré de l'agence du bien) ne compte pas : l'événement part
     * vers le même repli qu'une visite non attribuée — les admins actifs, sinon le contact
     * principal (passe 2, n2). Le repli ne courait que si `agent_id` était nul, et l'annulation ou le
     * nouveau créneau proposé par le visiteur n'arrivait alors chez personne.
     *
     * @return Collection<int,User>
     */
    public function agencyRecipients(PropertyVisit $visit, bool $withPrimaryAndOwner = false): Collection
    {
        $visit->loadMissing(['agent', 'property']);
        $property = $visit->property;
        $property?->loadMissing(PrimaryPropertyContact::eagerLoads());

        $recipients = collect();
        $agentUtilisable = $this->agentUtilisable($visit);
        if ($agentUtilisable) {
            $recipients->push($visit->agent);
        }

        if ($property !== null && $withPrimaryAndOwner) {
            $recipients->push(PrimaryPropertyContact::for($property));
            if (PrimaryPropertyContact::estProprietaire($property->owner, $property)) {
                $recipients->push($property->owner);
            }
        }

        // Le repli : visite non attribuée, ou agent qui ne peut plus rien recevoir (M2) — les
        // admins actifs de l'agence (à défaut, son personnel `crm.view_all` : n3), sinon le
        // contact principal. Passe 2 (n2) : l'agent
        // injoignable suit la règle de la visite non attribuée ; il partait vers le contact
        // principal, c'est-à-dire souvent vers le bailleur, et l'admin ne recevait rien.
        if (! $agentUtilisable && $property !== null) {
            $recipients = $recipients->merge($this->leads->agencyReaders($property->agency_id));
            if ($recipients->filter()->isEmpty()) {
                $recipients->push(PrimaryPropertyContact::for($property));
            }
        }

        return $recipients->filter()->unique('id')->values();
    }

    /**
     * L'agent assigné peut-il encore recevoir un avis de cette visite (M2) : personnel de l'agence
     * du bien ({@see PersonnelDeLAgence::estPersonnel()}), ou, sur un bien sans agence, joignable.
     * Faux pour une visite non attribuée. Le rappel planifié juge l'agent par ce même prédicat
     * (TCK-1314).
     */
    public function agentUtilisable(PropertyVisit $visit): bool
    {
        $visit->loadMissing(['agent', 'property']);
        $agent = $visit->agent;
        if ($agent === null) {
            return false;
        }

        $agencyId = $visit->property?->agency_id;

        return $agencyId === null
            ? PrimaryPropertyContact::joignable($agent)
            : PersonnelDeLAgence::estPersonnel($agent, $agencyId);
    }

    /** P203.01 (TCK-2161) — l'agence dont les SMS et WhatsApp d'une visite prennent l'intégration. */
    private function agenceDuBien(PropertyVisit $visit): ?int
    {
        $visit->loadMissing('property');
        $agencyId = $visit->property?->agency_id;

        return $agencyId !== null ? (int) $agencyId : null;
    }

    private function toAgency(PropertyVisit $visit, NotificationCode $code, bool $withPrimaryAndOwner = false, ?User $sauf = null): void
    {
        foreach ($this->agencyRecipients($visit, $withPrimaryAndOwner) as $recipient) {
            // TCK-2849 — l'auteur du geste n'est pas prévenu de son propre geste.
            if ($sauf !== null && $recipient->is($sauf)) {
                continue;
            }
            try {
                $params = $this->params($visit, $code, $recipient->timezone, $recipient);
                if ($code === NotificationCode::VisitConfirmedByOwner) {
                    $params['owner'] = trim(($sauf?->first_name ?? '').' '.($sauf?->last_name ?? ''));
                }
                $this->notifications->send(
                    $recipient,
                    $code,
                    $params,
                    NotificationTarget::of('visit', $visit->id),
                    // P203.01 (TCK-2161) — l'intégration de l'agence du bien.
                    agencyId: $this->agenceDuBien($visit),
                );
            } catch (\Throwable $e) {
                // Notification routing failures must never bubble up and break
                // the originating HTTP request — but they are logged (TCK-771),
                // in the safe form of ADR-0044, never the message.
                // P179.04 (TCK-1799) — ce `catch` ne voit que l'AVANT-file : le rendu, l'écriture
                // de la cloche, la mise en file. L'échec du transport (e-mail, SMS, WhatsApp) se
                // journalise au worker, sous « [notifications] envoi abandonné » :
                // {@see CodedNotification::failed()}.
                Log::warning('[VisitNotifier] agency notification failed', [
                    'visit_id' => $visit->id,
                    'code' => $code->value,
                ] + SafeExceptionContext::of($e));
            }
        }
    }

    /**
     * Passe 3 (R1) — rend le sort du SMS, pour que l'action le dise à l'appelant : un SMS retenu
     * sans signal laissait l'agent croire le client prévenu.
     */
    private function toVisitor(PropertyVisit $visit, NotificationCode $code, ?User $emetteur, ?RemiseAuVisiteur $remise = null): ?bool
    {
        $visit->loadMissing(['visitor', 'property']);
        // P257.01 — l'agence agit encore sur la visite d'un bien supprimé : le visiteur est prévenu avec
        // le titre du bien, et sous les bornes et l'intégration SMS de cette agence.
        $visit->setRelation('property', VisitesLisibles::bien($visit));

        try {
            $to = $visit->visitor ?? ContactSansCompte::fromVisit($visit);
            if ($to instanceof ContactSansCompte && ! $to->hasPhone() && ! $to->hasEmail()) {
                return null;
            }

            $sms = $this->borneLeSms($visit, $this->numeroMobile($to, $code), $code, $emetteur);
            $params = $this->params($visit, $code, $to instanceof User ? $to->timezone : null, locale: self::langueDe($to));
            $this->notifications->send(
                $to,
                $code,
                $params,
                $to instanceof User ? NotificationTarget::of('visit', $visit->id) : null,
                // Le SMS est borné ICI, seule source du plafond : `true` dit aux canaux mobiles de
                // ne pas le recompter, `false` (retenu, ou pas de mobile) n'en ouvre aucun.
                mobileBorne: $sms === true,
                agencyId: $this->agenceDuBien($visit),
            );
            if ($remise !== null) {
                $this->consigner($remise, $to, $code, $params, $sms === true);
            }

            // TCK-1493 (P107.01) — un compte sans téléphone vérifié ne reçoit aucun SMS : le canal
            // mobile part au numéro de la visite ou de la fiche, sous la même borne, et c'est son
            // sort que l'appelant lit.
            $relais = $to instanceof User ? ContactSansCompte::relaisMobileDuCompte($to, ContactSansCompte::fromVisit($visit)) : null;
            if ($relais !== null) {
                $smsRelais = $this->borneLeSms($visit, $this->numeroMobile($relais, $code), $code, $emetteur);
                $paramsRelais = $this->params($visit, $code, $to->timezone, locale: self::langueDe($to));
                $this->notifications->send($relais, $code, $paramsRelais, null, mobileBorne: $smsRelais === true);
                if ($remise !== null) {
                    // TCK-2871 — le SMS du relais est celui qui part : il remplace celui du compte.
                    $this->consigner($remise, $relais, $code, $paramsRelais, $smsRelais === true);
                }

                return $smsRelais ?? $sms;
            }

            return $sms;
        } catch (\Throwable $e) {
            // Non-blocking, logged — see toAgency(), y compris ce que ce `catch` ne voit pas
            // (l'échec du transport, au worker : {@see CodedNotification::failed()}).
            Log::warning('[VisitNotifier] visitor notification failed', [
                'visit_id' => $visit->id,
                'code' => $code->value,
            ] + SafeExceptionContext::of($e));

            return null;
        }
    }

    /**
     * Les paramètres BRUTS d'un code de visite. Aucun texte libre du visiteur : ni son message, ni
     * le nom qu'il a saisi (contrainte 4) ; une demande neuve porte de quoi le joindre.
     *
     * TCK-2717 — sauf pour le propriétaire du bien hors console ({@see ProprietaireHorsConsole}, la
     * fonction de la ressource) sur une visite NÉE AVEC une fiche : l'écran lui cache ce contact,
     * l'avis aussi. Sans fiche, il le reçoit, comme il le lit.
     *
     * @return array<string, mixed>
     */
    private function params(PropertyVisit $visit, NotificationCode $code, ?string $timezone, ?User $recipient = null, ?string $locale = null): array
    {
        $params = [
            'property' => $visit->property?->title ?? '#'.$visit->id,
            'scheduled_at' => $visit->scheduled_at?->toIso8601String(),
            'timezone' => $timezone ?: NotificationRenderer::DEFAULT_TIMEZONE,
        ];
        if ($code === NotificationCode::VisitRequested || $code === NotificationCode::VisitRequestedWindow) {
            $cache = $recipient !== null && $visit->customer_id !== null
                && ProprietaireHorsConsole::est($recipient, $visit->property?->user_id !== null ? (int) $visit->property->user_id : null, $this->agenceDuBien($visit));
            $params['contact'] = $cache ? null : (implode(' · ', array_filter([$visit->visitor_phone, $visit->visitor_email])) ?: null);
        }
        if (in_array($code, [NotificationCode::VisitRequestedWindow, NotificationCode::VisitCancelledWindow, NotificationCode::VisitCancelledByVisitorWindow], true)) {
            // Le jour à Dakar, où la tranche a été demandée — pas dans le fuseau du destinataire.
            unset($params['scheduled_at'], $params['timezone']);
            $params['date'] = $visit->scheduled_at?->copy()->setTimezone(VisitSchedulingService::TIMEZONE)->format('Y-m-d');
            $params['window'] = $visit->preferred_window?->value;
        }
        if ($code === NotificationCode::VisitNoShow) {
            // TCK-2871 — le JOUR à Dakar (une visite à tranche n'avait pas d'heure fixée), et la page
            // publique du bien, dans la langue du destinataire, tant que le bien est public : c'est
            // là que « Demander une visite » existe.
            unset($params['scheduled_at'], $params['timezone']);
            $params['date'] = $visit->scheduled_at?->copy()->setTimezone(VisitSchedulingService::TIMEZONE)->format('Y-m-d');
            $property = $visit->property;
            $public = $property !== null && is_string($property->slug) && $property->slug !== ''
                && Property::query()->whereKey($property->id)->public()->exists();
            if ($public) {
                $params['url'] = LienFront::vers('/'.($locale ?: ContactSansCompte::DEFAULT_LOCALE).'/properties/'.rawurlencode($property->slug));
            }
        }

        return $params;
    }

    /** TCK-2871 — la langue dans laquelle le destinataire est prévenu (celle de `NotificationService`). */
    private static function langueDe(User|ContactSansCompte $to): string
    {
        return $to instanceof User ? ($to->preferredLocale() ?? (string) config('app.locale')) : $to->locale;
    }

    /**
     * TCK-2871 — consigne ce qui vient d'être remis aux canaux pour `$to` : les canaux que la même
     * notification prend ({@see CodedNotification::via()}), et le SMS rendu par la même notification,
     * dans la langue et le fuseau que le canal SMS emploiera ({@see CodedNotification::toSms()}).
     * Les paramètres sont ceux de l'envoi, privés comme lui des liens porteurs vers un compte.
     *
     * @param  array<string, mixed>  $params
     */
    private function consigner(RemiseAuVisiteur $remise, User|ContactSansCompte $to, NotificationCode $code, array $params, bool $mobileBorne): void
    {
        // Consigner ne change jamais le sort de l'envoi déjà fait : un échec ici se journalise et
        // laisse la remise incomplète, sans remonter au `catch` de `toVisitor` (qui rendrait `null`).
        try {
            $this->consignerOuLever($remise, $to, $code, $params, $mobileBorne);
        } catch (\Throwable $e) {
            Log::warning('[VisitNotifier] remise non consignée', ['code' => $code->value] + SafeExceptionContext::of($e));
        }
    }

    /** @param  array<string, mixed>  $params */
    private function consignerOuLever(RemiseAuVisiteur $remise, User|ContactSansCompte $to, NotificationCode $code, array $params, bool $mobileBorne): void
    {
        $locale = self::langueDe($to);
        if ($to instanceof User) {
            $notifiable = $to;
            $params = array_diff_key($params, array_flip($code->bearerParams()));
        } else {
            $notifiable = Notification::routes(array_filter(['mail' => $to->email, 'sms' => $to->phone, 'whatsapp' => $to->phone]));
        }

        $sonde = new CodedNotification($code, $params, null, null, $mobileBorne);
        $via = $sonde->via($notifiable);
        // Un canal WhatsApp inéligible à cet instant (hors fenêtre sans gabarit approuvé — le cas
        // ordinaire —, désinscrit) se replie sur le SMS avec le texte de `toSms()` : c'est un SMS qui
        // part, et il se rend comme tel.
        if (in_array('whatsapp', $via, true)
            && $this->withLocale($locale, fn (): bool => app(WhatsappChannel::class)->seReplieraitSurSms($notifiable, $sonde))) {
            $via = array_values(array_unique(array_map(fn (string $canal): string => $canal === 'whatsapp' ? 'sms' : $canal, $via)));
        }
        $canaux = $to instanceof User && PrimaryPropertyContact::joignable($to) ? [NotificationChannel::App->value] : [];
        foreach ($via as $canal) {
            $canaux[] = match ($canal) {
                'mail' => NotificationChannel::Email->value,
                // TCK-2952 — plus de bras `'broadcast'` → `Push` : `CodedNotification::via()` ne rend plus ce canal.
                default => $canal,
            };
        }
        $remise->ajouterCanaux($canaux);

        if (in_array('sms', $via, true)) {
            $remise->sms = [
                'queued_at' => BaseResource::instantOnWire(now()), // la forme d'ADR-0018
                'body' => $this->withLocale($locale, fn (): string => $sonde->toSms($notifiable)),
            ];
        }
    }

    /**
     * Le numéro vers lequel un canal mobile partirait, ou `null` s'il n'en part aucun : code non
     * mobile, préférences du compte, numéro absent ou fixe (vérification adverse, m7).
     */
    private function numeroMobile(User|ContactSansCompte $to, NotificationCode $code): ?string
    {
        if (! $code->mobile()) {
            return null;
        }

        if ($to instanceof ContactSansCompte) {
            return TelephoneSaisi::recoitLesSms($to->phone) ? $to->phone : null;
        }

        $sonde = new CodedNotification($code, []);
        if (array_intersect($sonde->via($to), ['sms', 'whatsapp']) === []) {
            return null;
        }

        return TelephoneSaisi::normaliser($to->routeNotificationFor('sms', $sonde) ?? $to->phone);
    }

    /**
     * Vérification adverse (B2′) — la borne vit au POINT D'ENVOI, pas sur une route.
     *
     * Le limiteur de `POST /property-visits` ne voyait qu'une des quatre portes : une demande
     * anonyme déposée au numéro d'un tiers, confirmée, puis déplacée huit fois, faisait partir
     * 9 SMS en 9 requêtes. Ici, tout SMS de visite vers un même numéro E.164 — confirmation,
     * replanification, annulation, planification — compte. Au-delà d'une borne, le SMS est retenu
     * (l'e-mail et le fil partent) et l'événement est journalisé sous une empreinte : le numéro
     * n'apparaît ni dans le journal ni dans la clé du cache.
     *
     * Passe 3 (R1) — la clé était GLOBALE au numéro : un particulier qui l'épuisait coupait pour
     * 24 h les SMS de toute agence légitime vers ce client. Deux bornes désormais :
     *   - par (numéro, émetteur), l'émetteur étant l'agence du bien, ou le particulier pour un bien
     *     sans agence : {@see self::SMS_PAR_HEURE} par heure, {@see self::SMS_PAR_JOUR} par jour ;
     *   - par numéro, tous émetteurs : {@see self::SMS_PAR_JOUR_PAR_NUMERO} par jour, le filet du
     *     destinataire.
     *
     * Passe 3 (n1′) — et par UTILISATEUR qui agit (`$emetteur`), tous numéros :
     * {@see self::SMS_PAR_JOUR_PAR_EMETTEUR} par jour. Un particulier faisait partir 15 SMS vers
     * 3 numéros, 5 chacun, sans rien qui le borne lui.
     *
     * TCK-588 — c'est la SEULE borne d'un SMS de visite. Les canaux SMS et WhatsApp ont leur propre
     * limite horaire par numéro (5/h, `sms-channel:phone:<e164>`) pour les codes qui ne sont pas
     * bornés en amont ; un SMS qui a passé celle-ci la saute ({@see CodedNotification::mobileDejaBorne()}).
     * Compté deux fois, le plafond global par numéro reviendrait par la porte du canal, et un
     * particulier qui l'épuise couperait de nouveau les SMS des agences (R1).
     *
     * @return bool|null `true` le SMS n'est pas retenu (il est mis en file), `false` il est retenu, `null` aucun SMS prévu
     */
    private function borneLeSms(PropertyVisit $visit, ?string $numero, NotificationCode $code, ?User $emetteur): ?bool
    {
        if (! is_string($numero) || $numero === '') {
            return null;
        }

        $empreinte = AppKeyHmac::of($numero);
        $property = $visit->property;
        $source = $property?->agency_id !== null
            ? 'a'.$property->agency_id
            : 'u'.($property?->user_id ?? 0);
        $heure = 'visit-sms:h:'.$source.':'.$empreinte;
        $jour = 'visit-sms:j:'.$source.':'.$empreinte;
        $filet = 'visit-sms:n:'.$empreinte;
        $acteur = $emetteur !== null ? 'visit-sms:u:'.$emetteur->id : null;

        if (RateLimiter::tooManyAttempts($heure, self::SMS_PAR_HEURE)
            || RateLimiter::tooManyAttempts($jour, self::SMS_PAR_JOUR)
            || RateLimiter::tooManyAttempts($filet, self::SMS_PAR_JOUR_PAR_NUMERO)
            || ($acteur !== null && RateLimiter::tooManyAttempts($acteur, self::SMS_PAR_JOUR_PAR_EMETTEUR))) {
            Log::notice('visit.sms_retenu', [
                'visit_id' => $visit->id,
                'code' => $code->value,
                'destinataire' => substr($empreinte, 0, 16),
            ]);

            return false;
        }

        RateLimiter::hit($heure, 3600);
        RateLimiter::hit($jour, 86400);
        RateLimiter::hit($filet, 86400);
        if ($acteur !== null) {
            RateLimiter::hit($acteur, 86400);
        }

        return true;
    }
}
