<?php

namespace App\Http\Requests\Kyc;

/** TCK-3714 — rouvrir un dossier vérifié : le motif suit la règle du rejet, l'agence le lit de même. */
class ReopenKycDossierRequest extends RejectKycDossierRequest {}
