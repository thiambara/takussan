<?php

namespace App\Services\Admin;

use App\Models\Agency;
use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Payout;
use App\Models\Property;
use App\Models\User;
use App\Services\Notifications\Sms\PhoneNumber;
use App\Services\Privacy\PersonalDataAccessLogger;
use App\Support\CanonicalPhone;
use App\Support\CaseInsensitive;
use App\Support\TelephoneSaisi;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Collection;

/**
 * La recherche globale de la console (TCK-600, S19).
 *
 * Par la BASE, jamais par l'index public (TCK-578) : un brouillon privé, un bien d'une agence
 * suspendue, un compte bloqué doivent se trouver. Ce que la saisie reconnaît se cherche par
 * ÉGALITÉ — e-mail, téléphone (normalisé E.164, `77 123 45 67` → `+221771234567`), référence,
 * identifiant de transaction, NINEA — et passe en tête ; le texte libre (3 caractères au moins)
 * se cherche par `CaseInsensitive`, jamais par `like` nu (piège n°9 : « diop » ne trouvait pas
 * « Diop »). Cinq résultats au plus par type.
 *
 * ⚠ Aucune colonne chiffrée n'y entre (coordination TCK-601) : ni RIB, ni pièce du bailleur, ni
 * `agency_upgrade_requests.ninea` (chiffrée par 601). Le NINEA se cherche dans la colonne
 * `agencies.ninea`, en clair (TCK-959), et `agencies.metadata->legal_info` n'est plus qu'un repli.
 *
 * Raccord TCK-601 (ADR-0044 §4) : chaque compte RENDU se trace par
 * `PersonalDataAccessLogger::record($operateur, $compte, SURFACE_GLOBAL_SEARCH)` — après le tri et
 * la coupe à cinq, jamais un compte lu puis écarté : ce qui n'est pas rendu n'est pas consulté.
 */
class AdminGlobalSearchService
{
    public function __construct(private readonly PersonalDataAccessLogger $consultations) {}

    public const PER_TYPE = 5;

    public const FREE_TEXT_MIN = 3;

    /**
     * @return list<array{type:string,id:int,label:string,sublabel:?string,agency:?array{id:int,name:string},url:?string}>
     */
    public function search(string $q, User $operateur, ?string $type = null): array
    {
        $q = trim($q);
        // TCK-3048 — « Offrir une Vedette » ne cherche que des biens : aucun compte lu, donc aucun tracé.
        if ($type === 'property') {
            return $this->propertiesOnly($q);
        }
        $exact = collect()
            ->concat($this->byEmail($q))
            ->concat($this->byPhone($q))
            ->concat($this->byToken($q));

        $free = mb_strlen($q) >= self::FREE_TEXT_MIN ? $this->byFreeText($q) : collect();

        // Les correspondances exactes d'abord ; un même objet n'apparaît qu'une fois.
        $rendus = $exact->concat($free)
            ->unique(fn (array $hit) => $hit['type'].':'.$hit['id'])
            ->groupBy('type')
            ->flatMap(fn (Collection $hits) => $hits->take(self::PER_TYPE))
            ->sortBy(fn (array $hit) => $exact->contains(fn (array $e) => $e['type'] === $hit['type'] && $e['id'] === $hit['id']) ? 0 : 1)
            ->values()
            ->all();

        $comptes = collect($rendus)->where('type', 'user')->pluck('id');
        if ($comptes->isNotEmpty()) {
            User::query()->whereKey($comptes)->get(['id'])->each(
                fn (User $compte) => $this->consultations->record($operateur, $compte, PersonalDataAccessLogger::SURFACE_GLOBAL_SEARCH),
            );
        }

        return $rendus;
    }

    /**
     * TCK-3048 — la recherche restreinte aux biens : la référence exacte d'abord (une saisie d'un seul tenant, avec un
     * chiffre), puis le titre, mot à mot (3 caractères au moins), cinq au plus.
     *
     * @return list<array<string,mixed>>
     */
    private function propertiesOnly(string $q): array
    {
        $exact = preg_match('/^[\w.\-\/]{4,}$/u', $q) === 1 && preg_match('/\d/', $q) === 1
            ? $this->properties(Property::query()->whereIn('reference_number', array_values(array_unique([$q, mb_strtoupper($q)]))))
            : collect();
        // Chaque mot, dans l'ordre qu'on veut : « villa saly » trouve « Villa F4 Saly Portudal ».
        $titre = Property::query();
        foreach (array_filter(preg_split('/\s+/u', CaseInsensitive::fold($q)) ?: []) as $mot) {
            $titre->whereRaw(CaseInsensitive::sql('title').' like ?', ['%'.addcslashes($mot, '\\%_').'%']);
        }
        $free = mb_strlen($q) >= self::FREE_TEXT_MIN ? $this->properties($titre) : collect();

        return $exact->concat($free)->unique(fn (array $hit) => $hit['id'])->take(self::PER_TYPE)->values()->all();
    }

    /** @return Collection<int,array<string,mixed>> */
    private function byEmail(string $q): Collection
    {
        if (filter_var($q, FILTER_VALIDATE_EMAIL) === false) {
            return collect();
        }
        $folded = CaseInsensitive::fold($q);

        return $this->users(User::query()->whereRaw(CaseInsensitive::sql('email').' = ?', [$folded]))
            ->concat($this->agencies(Agency::query()->whereRaw(CaseInsensitive::sql('email').' = ?', [$folded])));
    }

    /** @return Collection<int,array<string,mixed>> */
    private function byPhone(string $q): Collection
    {
        $phone = self::phoneCandidate($q);
        if ($phone === null) {
            return collect();
        }

        // TCK-1257 — `agencies.phone` s'écrit tel que saisi (`+221 77 123 45 67`, `77 123 45 68`) :
        // la forme canonique se compare des deux côtés. `users.phone` est en E.164 strict.
        return $this->users(User::query()->where('phone', $phone))
            ->concat($this->agencies(Agency::query()->whereRaw(CanonicalPhone::sql('phone').' = ?', [CanonicalPhone::fold($phone)])));
    }

    /**
     * Une saisie d'un seul tenant, avec un chiffre : référence, identifiant de transaction, NINEA.
     *
     * @return Collection<int,array<string,mixed>>
     */
    private function byToken(string $q): Collection
    {
        if (preg_match('/^[\w.\-\/]{4,}$/u', $q) !== 1 || preg_match('/\d/', $q) !== 1) {
            return collect();
        }
        $forms = array_values(array_unique([$q, mb_strtoupper($q)]));
        $ninea = preg_replace('/\s+/', '', $q);

        return collect()
            ->concat($this->properties(Property::query()->whereIn('reference_number', $forms)))
            ->concat($this->bookings(Booking::query()->whereIn('reference_number', $forms)))
            ->concat($this->leases(Lease::query()->whereIn('reference_number', $forms)))
            ->concat($this->invoices(Invoice::query()->where(fn (Builder $w) => $w->whereIn('reference_number', $forms)->orWhereIn('transaction_id', $forms))))
            ->concat($this->bookingPayments(BookingPayment::query()->where(fn (Builder $w) => $w->whereIn('reference_number', $forms)->orWhereIn('transaction_id', $forms))))
            ->concat($this->leasePayments(LeasePayment::query()->where(fn (Builder $w) => $w->whereIn('reference_number', $forms)->orWhereIn('transaction_id', $forms))))
            ->concat($this->payouts(Payout::query()->where(fn (Builder $w) => $w->whereIn('reference_number', $forms)->orWhereIn('transaction_id', $forms))))
            // P47.01 (TCK-959) — la colonne `agencies.ninea` est la source depuis TCK-594 ; `metadata`
            // ne garde que ce que sa migration n'a pas recopié (une valeur plus longue que la colonne).
            ->concat($this->agencies(Agency::query()->where(fn (Builder $w) => $w
                ->where('ninea', $ninea)
                ->orWhereRaw("metadata->'legal_info'->>'ninea' = ?", [$ninea]))));
    }

    /** @return Collection<int,array<string,mixed>> */
    private function byFreeText(string $q): Collection
    {
        $words = array_values(array_filter(preg_split('/\s+/u', CaseInsensitive::fold($q)) ?: []));
        $like = fn (string $word): string => '%'.addcslashes($word, '\\%_').'%';

        $users = User::query();
        foreach ($words as $word) {
            $users->where(function (Builder $w) use ($word, $like): void {
                foreach (['first_name', 'last_name', 'email', 'username'] as $column) {
                    $w->orWhereRaw(CaseInsensitive::sql($column).' like ?', [$like($word)]);
                }
            });
        }

        $phrase = $like(CaseInsensitive::fold($q));

        return $this->users($users)
            ->concat($this->agencies(Agency::query()->where(fn (Builder $w) => $w
                ->whereRaw(CaseInsensitive::sql('name').' like ?', [$phrase])
                ->orWhereRaw(CaseInsensitive::sql('slug').' like ?', [$phrase]))))
            ->concat($this->properties(Property::query()->whereRaw(CaseInsensitive::sql('title').' like ?', [$phrase])));
    }

    /**
     * `77 123 45 67`, `+221 77 123 45 67`, `00221771234567`, `221771234567` → `+221771234567` ;
     * `null` si la saisie n'a pas la forme d'un numéro.
     *
     * P125.05 (TCK-2025) — la forme vient de {@see TelephoneSaisi::normaliser()}, le normaliseur de
     * saisie commun : la recherche trouve le numéro que la fiche client et les formulaires ont rangé.
     */
    public static function phoneCandidate(string $q): ?string
    {
        $candidate = TelephoneSaisi::normaliser($q);
        if (! is_string($candidate) || ! str_starts_with($candidate, '+')) {
            return null;
        }

        try {
            return PhoneNumber::normalize($candidate);
        } catch (\InvalidArgumentException) {
            return null;
        }
    }

    /** @return Collection<int,array<string,mixed>> */
    private function users(Builder $query): Collection
    {
        // TCK-1879 (P193.01) — un compte créé par téléphone n'a ni nom ni e-mail : le libellé
        // retombe sur le numéro, puis sur l'identifiant, jamais sur `null` (`hit()` est typé `string`).
        return $query->limit(self::PER_TYPE)->get(['id', 'first_name', 'last_name', 'email', 'phone'])
            ->map(fn (User $u) => $this->hit('user', $u, $u->full_name ?: $u->email ?: $u->phone ?: '#'.$u->id, $u->email, null, "/super-admin/users/{$u->id}"));
    }

    /** @return Collection<int,array<string,mixed>> */
    private function agencies(Builder $query): Collection
    {
        return $query->limit(self::PER_TYPE)->get(['id', 'name', 'slug'])
            ->map(fn (Agency $a) => $this->hit('agency', $a, $a->name, $a->slug, $a, "/super-admin/agencies/{$a->id}"));
    }

    /** @return Collection<int,array<string,mixed>> */
    private function properties(Builder $query): Collection
    {
        // TCK-3048 — un bien dit aussi sa ville et son statut (la carte du bien d'« Offrir une Vedette »).
        return $query->with(['agency:id,name', 'address:id,addressable_id,addressable_type,city,geo_city_id', 'address.geoCity:id,name'])
            ->limit(self::PER_TYPE)->get(['id', 'title', 'reference_number', 'agency_id', 'status'])
            ->map(fn (Property $p) => $this->hit('property', $p, (string) $p->title, $p->reference_number, $p->agency, $this->agencyUrl($p->agency_id)) + [
                'city' => $p->address?->geoCity?->name ?? $p->address?->city,
                'status' => $p->status?->value,
            ]);
    }

    /** @return Collection<int,array<string,mixed>> */
    private function bookings(Builder $query): Collection
    {
        return $query->with('agency:id,name')->limit(self::PER_TYPE)->get(['id', 'reference_number', 'agency_id'])
            ->map(fn (Booking $b) => $this->hit('booking', $b, (string) $b->reference_number, null, $b->agency, $this->agencyUrl($b->agency_id)));
    }

    /** @return Collection<int,array<string,mixed>> */
    private function leases(Builder $query): Collection
    {
        return $query->with('agency:id,name')->limit(self::PER_TYPE)->get(['id', 'reference_number', 'agency_id'])
            ->map(fn (Lease $l) => $this->hit('lease', $l, (string) $l->reference_number, null, $l->agency, $this->agencyUrl($l->agency_id)));
    }

    /** @return Collection<int,array<string,mixed>> */
    private function invoices(Builder $query): Collection
    {
        return $query->with('agency:id,name')->limit(self::PER_TYPE)->get(['id', 'reference_number', 'transaction_id', 'agency_id'])
            ->map(fn (Invoice $i) => $this->hit('invoice', $i, (string) $i->reference_number, $i->transaction_id, $i->agency, $this->agencyUrl($i->agency_id)));
    }

    /** @return Collection<int,array<string,mixed>> */
    private function bookingPayments(Builder $query): Collection
    {
        return $query->with('booking.agency:id,name')->limit(self::PER_TYPE)->get(['id', 'reference_number', 'transaction_id', 'booking_id'])
            ->map(fn (BookingPayment $p) => $this->hit('payment', $p, (string) ($p->reference_number ?? $p->transaction_id), $p->transaction_id, $p->booking?->agency, $this->agencyUrl($p->booking?->agency_id)));
    }

    /** @return Collection<int,array<string,mixed>> */
    private function leasePayments(Builder $query): Collection
    {
        return $query->with('lease.agency:id,name')->limit(self::PER_TYPE)->get(['id', 'reference_number', 'transaction_id', 'lease_id'])
            ->map(fn (LeasePayment $p) => $this->hit('payment', $p, (string) ($p->reference_number ?? $p->transaction_id), $p->transaction_id, $p->lease?->agency, $this->agencyUrl($p->lease?->agency_id)));
    }

    /** @return Collection<int,array<string,mixed>> */
    private function payouts(Builder $query): Collection
    {
        return $query->with('agency:id,name')->limit(self::PER_TYPE)->get(['id', 'reference_number', 'transaction_id', 'agency_id'])
            ->map(fn (Payout $p) => $this->hit('payout', $p, (string) ($p->reference_number ?? $p->transaction_id), $p->transaction_id, $p->agency, $this->agencyUrl($p->agency_id)));
    }

    private function agencyUrl(?int $agencyId): ?string
    {
        return $agencyId === null ? null : "/super-admin/agencies/{$agencyId}";
    }

    /**
     * @return array{type:string,id:int,label:string,sublabel:?string,agency:?array{id:int,name:string},url:?string}
     */
    private function hit(string $type, Model $model, string $label, ?string $sublabel, ?Agency $agency, ?string $url): array
    {
        return [
            'type' => $type,
            'id' => (int) $model->getKey(),
            'label' => $label,
            'sublabel' => $sublabel,
            'agency' => $agency === null ? null : ['id' => (int) $agency->id, 'name' => (string) $agency->name],
            'url' => $url,
        ];
    }
}
