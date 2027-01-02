---
id: TCK-4104
title: "Les cent appels les plus lourds de l'API répondent jusqu'à trente-neuf fois plus vite"
status: done
phase: P2
family: full
estimate: L
wave: null
created: 2027-01-02
updated: 2027-01-02
depends_on: [TCK-4103]
blocks: []
spec_refs:
  features: []
  models: []
tags: [performance, postgresql, api]
---

## Contexte

Demande du porteur du 2027-01-02 : prendre les cent requêtes les plus lourdes du back-end et les améliorer au maximum. Décisions de
structure : [ADR-0177](../../../adr/0177-une-lecture-ne-demande-pas-deux-fois-la-meme-chose.md).

## Critères d'acceptation

- [x] AC1 — les appels du site sont relevés en le parcourant sous chaque rôle, puis rejoués sur une base de développement multipliée par 30.
- [x] AC2 — les corps de réponse d'avant et d'après sont égaux, hors horodatages, jetons signés et PDF.
- [x] AC3 — aucune requête n'est répétée par ligne dans les listes du haut du classement.
- [x] AC4 — chaque index ajouté est lu par un appel mesuré, et la migration se défait.

## Relevé

Mesuré le 2027-01-02 sur une base de développement multipliée par 30 (45 000 loyers), même machine, à chaud, chaque appel joué
sous chaque rôle qui le pose ; la ligne garde le rôle le plus lent. Les cent appels ensemble : 95,9 s avant, 12,5 s après
(×7,7). Vingt-sept répondent au moins cinq fois plus vite, huit au moins dix fois ; neuf restent au-dessus de 200 ms, contre
quarante-quatre. La mesure rejoue les appels dans un même processus : elle ne compte ni la connexion gardée à PostgreSQL
(17 ms de moins par appel simple, mesurés à part), ni l'opcache agrandi.

Les lignes autour de ×1 ont une requête d'agrégat qui lit déjà ce qu'elle doit lire, ou un rendu de PDF ; l'écart de quelques
millisecondes, dans un sens ou l'autre, est le bruit de la mesure.

| # | Appel | Rôle | Avant (ms) | Après (ms) | Gain | Requêtes SQL |
|---|---|---|---|---|---|---|
| 1 | `owners?fields[owner_profiles]=&filter[agency_id]=&include=user&page=&per_page=&sort=id` | admin | 18 156 | 985 | ×18,4 | 71 → 58 |
| 2 | `owners?fields[owner_profiles]=&filter[agency_id]=&include=user&page=&per_page=&sort=-re…` | admin | 17 991 | 792 | ×22,7 | 79 → 61 |
| 3 | `owners` | agent | 16 985 | 1 049 | ×16,2 | 66 → 56 |
| 4 | `conversations?fields[conversations]=&fields[properties]=&include=property,participants,…` | agent | 5 646 | 218 | ×25,9 | 241 → 41 |
| 5 | `leases/summary?` | admin | 4 969 | 127 | ×39,1 | 30 → 9 |
| 6 | `leases/summary` | agent | 4 700 | 145 | ×32,5 | 26 → 9 |
| 7 | `owners/{ownerProfile}?` | admin | 2 906 | 440 | ×6,6 | 81 → 70 |
| 8 | `owners/{ownerProfile}/departure` | admin | 1 555 | 331 | ×4,7 | 49 → 39 |
| 9 | `conversations?per_page=` | agent | 1 322 | 168 | ×7,9 | 241 → 41 |
| 10 | `dashboard/owner?include=timeseries&months=` | owner | 1 273 | 212 | ×6,0 | 31 → 29 |
| 11 | `properties/portfolio-summary?` | agent | 1 141 | 110 | ×10,4 | 37 → 26 |
| 12 | `conversations/{conversation}/contacts` | agent | 866 | 98 | ×8,8 | 241 → 42 |
| 13 | `calendar?end_date=&start_date=&types[]=` | admin | 827 | 137 | ×6,0 | 47 → 23 |
| 14 | `conversations/contacts` | agent | 716 | 120 | ×6,0 | 237 → 39 |
| 15 | `property-visits/counts?` | agent | 508 | 46 | ×11,1 | 12 → 10 |
| 16 | `me/document-vault?` | owner | 476 | 416 | ×1,1 | 39 → 36 |
| 17 | `commitments` | agent | 460 | 65 | ×7,0 | 231 → 35 |
| 18 | `payments/history?filter[agency_id]=&filter[paid_from]=&filter[paid_to]=&include=payer,p…` | admin | 454 | 57 | ×8,0 | 35 → 20 |
| 19 | `payments/history?filter[agency_id]=&filter[paid_from]=&filter[paid_to]=&filter[status]=…` | admin | 451 | 68 | ×6,7 | 33 → 19 |
| 20 | `conversations?fields[conversations]=&fields[properties]=&filter[type]=&filter[unread]=&…` | customer | 445 | 65 | ×6,9 | 55 → 26 |
| 21 | `admin/reports/revenue?granularity=&period=` | super | 437 | 178 | ×2,5 | 72 → 72 |
| 22 | `admin/payments/summary?` | super | 387 | 150 | ×2,6 | 25 → 24 |
| 23 | `payments/history?filter[agency_id]=&filter[paid_from]=&filter[paid_to]=&filter[status]=…` | admin | 378 | 65 | ×5,8 | 29 → 17 |
| 24 | `payments/history?filter[agency_id]=&filter[days_late_min]=&include=payer,property,landl…` | admin | 341 | 60 | ×5,6 | 33 → 20 |
| 25 | `admin/console/home?` | super | 338 | 191 | ×1,8 | 61 → 61 |
| 26 | `payments/history?filter[agency_id]=&filter[days_late_min]=&include=payer,property,remin…` | admin | 314 | 60 | ×5,3 | 33 → 19 |
| 27 | `payments/history?filter[status]=&page=&per_page=&sort=-date` | tenant | 314 | 41 | ×7,6 | 34 → 20 |
| 28 | `leases/{lease}?fields[customers]=&include=property,landlord,agent,tenant,maintenance_su…` | admin | 305 | 112 | ×2,7 | 135 → 42 |
| 29 | `properties?fields[properties]=&include=address,owner,collaborators,occupancy,online,abi…` | agent | 299 | 151 | ×2,0 | 79 → 53 |
| 30 | `payments/history?page=&per_page=&sort=-date` | customer | 292 | 31 | ×9,5 | 29 → 13 |
| 31 | `tasks?fields[tasks]=&filter[assigned_to]=&filter[due]=&page=&per_page=&sort=due_at` | agent | 289 | 54 | ×5,4 | 171 → 17 |
| 32 | `payments/history?filter[agency_id]=&filter[days_late_min]=&page=&per_page=&sort=-days_l…` | admin | 274 | 46 | ×6,0 | 27 → 17 |
| 33 | `me/capabilities?agency_id=` | owner | 267 | 33 | ×8,1 | 215 → 15 |
| 34 | `customers/pipeline-stats?filter[status]=&scope=` | admin | 262 | 114 | ×2,3 | 33 → 17 |
| 35 | `me/document-vault` | agent | 256 | 107 | ×2,4 | 34 → 22 |
| 36 | `admin/agencies?fields[agencies]=&page=&per_page=&sort=attention` | super | 254 | 92 | ×2,7 | 22 → 22 |
| 37 | `customers?fields[customers]=&filter[follow_up]=&filter[stage_group]=&filter[status]=&in…` | admin | 246 | 94 | ×2,6 | 73 → 32 |
| 38 | `customers?fields[customers]=&filter[follow_up]=&per_page=` | admin | 246 | 59 | ×4,2 | 42 → 15 |
| 39 | `payments/history?filter[agency_id]=&filter[date_from]=&filter[date_to]=&filter[payment_…` | admin | 242 | 68 | ×3,6 | 27 → 17 |
| 40 | `public/properties/{slug}/status?` | anon | 235 | 196 | ×1,2 | 18 → 13 |
| 41 | `bookings?fields[bookings]=&fields[customers]=&fields[properties]=&filter[kind]=&filter[…` | admin | 231 | 92 | ×2,5 | 123 → 27 |
| 42 | `public/agencies/{slug}?` | anon | 220 | 116 | ×1,9 | 77 → 30 |
| 43 | `dashboard/me?` | admin | 207 | 168 | ×1,2 | 34 → 29 |
| 44 | `me/capabilities?` | owner | 201 | 30 | ×6,7 | 210 → 12 |
| 45 | `tasks?fields[tasks]=&filter[due]=&include=abilities&page=&per_page=&sort=due_at` | agent | 200 | 76 | ×2,6 | 69 → 20 |
| 46 | `customers?fields[customers]=&include=tags&page=&per_page=&sort=next_action_at` | admin | 194 | 88 | ×2,2 | 51 → 25 |
| 47 | `maintenance-requests?fields[maintenance_requests]=&fields[properties]=&fields[users]=&f…` | admin | 190 | 58 | ×3,3 | 33 → 22 |
| 48 | `credits/boosts/report` | admin | 175 | 200 | ×0,9 | 29 → 20 |
| 49 | `admin/agencies/{agency}/health?` | super | 171 | 95 | ×1,8 | 17 → 17 |
| 50 | `customers?fields[customers]=&filter[stage_group]=&filter[status]=&include=tasksCount&pe…` | admin | 170 | 98 | ×1,7 | 69 → 32 |
| 51 | `dashboard/agency?` | admin | 166 | 145 | ×1,1 | 29 → 27 |
| 52 | `payouts/preparation?landlord_id=&period_end=&period_start=` | admin | 163 | 111 | ×1,5 | 63 → 48 |
| 53 | `customers?fields[customers]=&filter[referent]=&filter[stage_group]=&filter[status]=&inc…` | agent | 161 | 106 | ×1,5 | 61 → 32 |
| 54 | `admin/agencies/{agency}/money` | super | 156 | 92 | ×1,7 | 16 → 16 |
| 55 | `inventories?fields[inventories]=&fields[leases]=&fields[properties]=&include=property,l…` | agent | 155 | 52 | ×3,0 | 18 → 14 |
| 56 | `customers/{customer}?fields[customers]=&include=documents,tags,interestedProperty,origi…` | admin | 154 | 96 | ×1,6 | 61 → 41 |
| 57 | `properties/{property}?include=occupancy,online,offlineReasons,maintenanceSummary` | admin | 153 | 98 | ×1,6 | 92 → 64 |
| 58 | `customers?fields[customers]=&filter[pipeline_stage]=&filter[status]=&include=tasksCount…` | admin | 151 | 91 | ×1,7 | 65 → 32 |
| 59 | `customers/{customer}/timeline?page=&per_page=` | admin | 151 | 88 | ×1,7 | 61 → 29 |
| 60 | `booking-payments/{payment}/receipt` | admin | 148 | 159 | ×0,9 | 18 → 16 |
| 61 | `agencies/{agency}/bank-statements/payment-search` | admin | 144 | 46 | ×3,1 | 22 → 22 |
| 62 | `customers?fields[customers]=&filter[follow_up]=&filter[referent]=&filter[stage_group]=&…` | agent | 139 | 113 | ×1,2 | 64 → 32 |
| 63 | `leases/{lease}?` | admin | 136 | 49 | ×2,8 | 88 → 20 |
| 64 | `maintenance-requests/{maintenanceRequest}?include=property,requester,assignee,quoteDeci…` | owner | 133 | 57 | ×2,3 | 75 → 31 |
| 65 | `admin/reports/month?` | super | 132 | 46 | ×2,9 | 27 → 27 |
| 66 | `maintenance-requests/{maintenanceRequest}?include=property` | admin | 132 | 39 | ×3,4 | 78 → 22 |
| 67 | `tasks?fields[tasks]=&filter[status]=&page=&per_page=` | agent | 127 | 70 | ×1,8 | 21 → 12 |
| 68 | `tasks?fields[tasks]=&filter[due]=&filter[status]=&page=&per_page=` | agent | 126 | 82 | ×1,5 | 21 → 12 |
| 69 | `properties?fields[properties]=&filter[status]=&include=owner,occupancy&page=&per_page=&…` | admin | 126 | 100 | ×1,3 | 31 → 24 |
| 70 | `me/review-opportunities?` | tenant | 124 | 88 | ×1,4 | 77 → 63 |
| 71 | `reviews/received?page=&per_page=` | admin | 122 | 60 | ×2,0 | 51 → 25 |
| 72 | `leases?fields[leases]=&fields[properties]=&filter[status]=&include=property&page=&per_p…` | admin | 121 | 71 | ×1,7 | 17 → 13 |
| 73 | `public/agencies?per_page=` | anon | 121 | 70 | ×1,7 | 16 → 16 |
| 74 | `leases/{lease}/payments?fields[lease_payments]=&page=&per_page=&sort=due_date` | admin | 120 | 29 | ×4,1 | 59 → 17 |
| 75 | `leases?fields[customers]=&fields[leases]=&fields[properties]=&filter[status]=&include=p…` | owner | 119 | 82 | ×1,4 | 32 → 16 |
| 76 | `properties?fields[properties]=&per_page=&sort=title` | owner | 118 | 93 | ×1,3 | 23 → 18 |
| 77 | `admin/payments?filter[days]=&filter[status]=&page=&per_page=&sort=-days_late` | super | 117 | 120 | ×1,0 | 10 → 10 |
| 78 | `public/properties/search?per_page=` | anon | 115 | 79 | ×1,5 | 10 → 11 |
| 79 | `payments/history?filter[agency_id]=&filter[days_late_max]=&filter[days_late_min]=&page=…` | admin | 112 | 57 | ×2,0 | 27 → 17 |
| 80 | `property-visits?fields[properties]=&fields[property_visits]=&fields[users]=&filter[stat…` | tenant | 112 | 73 | ×1,5 | 21 → 17 |
| 81 | `admin/moderation/dossiers?filter[type]=&page=&per_page=&sort=oldest` | super | 112 | 61 | ×1,8 | 19 → 19 |
| 82 | `reviews?fields[reviews]=&filter[moderation_status]=&filter[risk]=&page=&per_page=&sort=…` | admin | 111 | 116 | ×1,0 | 25 → 22 |
| 83 | `agencies/{agency}/finance/summary?period=` | admin | 110 | 114 | ×1,0 | 16 → 15 |
| 84 | `property-visits/{visit}?` | tenant | 106 | 39 | ×2,7 | 62 → 23 |
| 85 | `maintenance-requests/summary?` | admin | 106 | 45 | ×2,4 | 24 → 17 |
| 86 | `property-visits?fields[properties]=&fields[property_visits]=&fields[users]=&filter[sche…` | tenant | 105 | 107 | ×1,0 | 21 → 17 |
| 87 | `customers/{customer}?fields[customers]=` | admin | 105 | 69 | ×1,5 | 60 → 29 |
| 88 | `users?fields[users]=&filter[role]=&include=agentProfiles,ownerProfiles,agencyAdminProfi…` | admin | 105 | 90 | ×1,2 | 38 → 32 |
| 89 | `reviews?filter[author_id]=&page=&per_page=&sort=-created_at` | tenant | 104 | 111 | ×0,9 | 26 → 18 |
| 90 | `bookings/{booking}?` | owner | 103 | 50 | ×2,1 | 70 → 35 |
| 91 | `payments/history?filter[date_to]=&filter[status]=&page=&per_page=&sort=date` | tenant | 102 | 43 | ×2,4 | 32 → 17 |
| 92 | `properties/{property}?` | agent | 101 | 62 | ×1,6 | 54 → 39 |
| 93 | `admin/moderation?fields[moderation]=&include=subject,reporter&page=&per_page=&sort=-rep…` | super | 100 | 109 | ×0,9 | 18 → 18 |
| 94 | `properties?fields[properties]=&filter[user_id]=&include=address,owner,collaborators,occ…` | admin | 99 | 68 | ×1,5 | 48 → 37 |
| 95 | `public/properties/map` | anon | 98 | 87 | ×1,1 | 4 → 4 |
| 96 | `agencies/{agency}/finance/aging?group_by=` | admin | 98 | 58 | ×1,7 | 18 → 15 |
| 97 | `invoices?fields[invoices]=&filter[status]=&page=&per_page=&sort=-created_at` | tenant | 94 | 46 | ×2,0 | 19 → 12 |
| 98 | `agencies/{agency}/reconciliation/pending-payments` | admin | 93 | 64 | ×1,4 | 16 → 16 |
| 99 | `dashboard/agent?include=timeseries&months=&scope=` | agent | 92 | 76 | ×1,2 | 28 → 27 |
| 100 | `public/properties/search?contract_type=&per_page=` | anon | 91 | 80 | ×1,1 | 11 → 11 |
