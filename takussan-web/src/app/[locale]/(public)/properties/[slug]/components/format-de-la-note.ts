/** TCK-3850 — une note se lit à une décimale, dans la langue de la page : « 4,6 », « 5,0 », « 4.6 ». */
export const NOTE: Intl.NumberFormatOptions = { minimumFractionDigits: 1, maximumFractionDigits: 1 };
