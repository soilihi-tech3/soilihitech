export const COUNTRIES = [
  { code: "KM", name: "Comores", dialCode: "+269", flag: "🇰🇲", minDigits: 7, maxDigits: 7, example: "330 00 00" },
  { code: "SN", name: "Sénégal", dialCode: "+221", flag: "🇸🇳", minDigits: 9, maxDigits: 9, example: "77 123 45 67" },
  { code: "FR", name: "France", dialCode: "+33", flag: "🇫🇷", minDigits: 9, maxDigits: 9, example: "6 12 34 56 78" },
  { code: "CI", name: "Côte d'Ivoire", dialCode: "+225", flag: "🇨🇮", minDigits: 10, maxDigits: 10, example: "07 12 34 56 78" },
  { code: "MG", name: "Madagascar", dialCode: "+261", flag: "🇲🇬", minDigits: 9, maxDigits: 9, example: "34 12 345 67" },
  { code: "YT", name: "Mayotte", dialCode: "+262", flag: "🇾🇹", minDigits: 9, maxDigits: 9, example: "639 12 34 56" },
  { code: "RE", name: "La Réunion", dialCode: "+262", flag: "🇷🇪", minDigits: 9, maxDigits: 9, example: "692 12 34 56" },
  { code: "MA", name: "Maroc", dialCode: "+212", flag: "🇲🇦", minDigits: 9, maxDigits: 9, example: "6 12 34 56 78" },
  { code: "DZ", name: "Algérie", dialCode: "+213", flag: "🇩🇿", minDigits: 9, maxDigits: 9, example: "5 51 23 45 67" },
  { code: "TN", name: "Tunisie", dialCode: "+216", flag: "🇹🇳", minDigits: 8, maxDigits: 8, example: "20 123 456" },
  { code: "CM", name: "Cameroun", dialCode: "+237", flag: "🇨🇲", minDigits: 9, maxDigits: 9, example: "6 71 23 45 67" },
  { code: "ML", name: "Mali", dialCode: "+223", flag: "🇲🇱", minDigits: 8, maxDigits: 8, example: "70 12 34 56" },
  { code: "GN", name: "Guinée", dialCode: "+224", flag: "🇬🇳", minDigits: 9, maxDigits: 9, example: "620 12 34 56" },
  { code: "BF", name: "Burkina Faso", dialCode: "+226", flag: "🇧🇫", minDigits: 8, maxDigits: 8, example: "70 12 34 56" },
  { code: "NER", name: "Niger", dialCode: "+227", flag: "🇳🇪", minDigits: 8, maxDigits: 8, example: "90 12 34 56" },
  { code: "TG", name: "Togo", dialCode: "+228", flag: "🇹🇬", minDigits: 8, maxDigits: 8, example: "90 12 34 56" },
  { code: "BJ", name: "Bénin", dialCode: "+229", flag: "🇧🇯", minDigits: 8, maxDigits: 10, example: "97 12 34 56" },
  { code: "GA", name: "Gabon", dialCode: "+241", flag: "🇬🇦", minDigits: 7, maxDigits: 8, example: "07 12 34 56" },
  { code: "CG", name: "Congo (Brazzaville)", dialCode: "+242", flag: "🇨🇬", minDigits: 9, maxDigits: 9, example: "06 123 45 67" },
  { code: "CD", name: "Congo (RDC)", dialCode: "+243", flag: "🇨🇩", minDigits: 9, maxDigits: 9, example: "81 123 45 67" },
  { code: "BE", name: "Belgique", dialCode: "+32", flag: "🇧🇪", minDigits: 9, maxDigits: 9, example: "470 12 34 56" },
  { code: "CH", name: "Suisse", dialCode: "+41", flag: "🇨🇭", minDigits: 9, maxDigits: 9, example: "79 123 45 67" },
  { code: "CA", name: "Canada", dialCode: "+1", flag: "🇨🇦", minDigits: 10, maxDigits: 10, example: "514 123 4567" },
  { code: "US", name: "États-Unis", dialCode: "+1", flag: "🇺🇸", minDigits: 10, maxDigits: 10, example: "202 555 0123" },
  { code: "GB", name: "Royaume-Uni", dialCode: "+44", flag: "🇬🇧", minDigits: 10, maxDigits: 10, example: "7400 123456" },
  { code: "DE", name: "Allemagne", dialCode: "+49", flag: "🇩🇪", minDigits: 10, maxDigits: 11, example: "151 23456789" },
  { code: "ES", name: "Espagne", dialCode: "+34", flag: "🇪🇸", minDigits: 9, maxDigits: 9, example: "612 34 56 78" },
  { code: "IT", name: "Italie", dialCode: "+39", flag: "🇮🇹", minDigits: 9, maxDigits: 10, example: "312 345 6789" },
  { code: "PT", name: "Portugal", dialCode: "+351", flag: "🇵🇹", minDigits: 9, maxDigits: 9, example: "912 345 678" },
  { code: "TR", name: "Turquie", dialCode: "+90", flag: "🇹🇷", minDigits: 10, maxDigits: 10, example: "532 123 45 67" },
  { code: "AE", name: "Émirats Arabes Unis", dialCode: "+971", flag: "🇦🇪", minDigits: 9, maxDigits: 9, example: "50 123 4567" },
  { code: "SA", name: "Arabie Saoudite", dialCode: "+966", flag: "🇸🇦", minDigits: 9, maxDigits: 9, example: "50 123 4567" },
  { code: "QA", name: "Qatar", dialCode: "+974", flag: "🇶🇦", minDigits: 8, maxDigits: 8, example: "5512 3456" },
  { code: "MU", name: "Maurice", dialCode: "+230", flag: "🇲🇺", minDigits: 8, maxDigits: 8, example: "5251 2345" },
  { code: "SC", name: "Seychelles", dialCode: "+248", flag: "🇸🇨", minDigits: 7, maxDigits: 7, example: "251 2345" },
  { code: "DJ", name: "Djibouti", dialCode: "+253", flag: "🇩🇯", minDigits: 8, maxDigits: 8, example: "77 12 34 56" },
  { code: "TD", name: "Tchad", dialCode: "+235", flag: "🇹🇩", minDigits: 8, maxDigits: 8, example: "66 12 34 56" },
  { code: "MR", name: "Mauritanie", dialCode: "+222", flag: "🇲🇷", minDigits: 8, maxDigits: 8, example: "22 12 34 56" },
  { code: "CF", name: "Centrafrique", dialCode: "+236", flag: "🇨🇫", minDigits: 8, maxDigits: 8, example: "70 12 34 56" },
  { code: "GW", name: "Guinée-Bissau", dialCode: "+245", flag: "🇬🇼", minDigits: 7, maxDigits: 7, example: "955 1234" },
  { code: "ST", name: "São Tomé-et-Príncipe", dialCode: "+239", flag: "🇸🇹", minDigits: 7, maxDigits: 7, example: "981 2345" },
  { code: "CV", name: "Cap-Vert", dialCode: "+238", flag: "🇨🇻", minDigits: 7, maxDigits: 7, example: "991 2345" }
];

export function findCountryByPhone(value, fallbackCode = "KM") {
  const str = String(value || "").trim();
  if (str.startsWith("+")) {
    const compact = str.replace(/\s+/g, "");
    // Trier par indicatif le plus long d'abord pour éviter +1 vs +1xxx ou +26 vs +269
    const sorted = [...COUNTRIES].sort((a, b) => b.dialCode.length - a.dialCode.length);
    const match = sorted.find((c) => compact.startsWith(c.dialCode));
    if (match) return match;
  }
  return COUNTRIES.find((c) => c.code === fallbackCode) || COUNTRIES[0];
}

export function getCountryPhoneRule(countryOrDial) {
  if (!countryOrDial) return { minDigits: 7, maxDigits: 12, name: "ce pays", dialCode: "" };
  if (typeof countryOrDial === "object" && countryOrDial.minDigits) {
    return countryOrDial;
  }
  const dialStr = String(countryOrDial).trim();
  const match = COUNTRIES.find((c) => c.dialCode === dialStr || c.code === dialStr);
  if (match) return match;
  return { code: "OTHER", name: "ce pays", dialCode: dialStr, minDigits: 6, maxDigits: 15, example: "" };
}

/**
 * Valide un numéro national par rapport au pays sélectionné.
 * Retourne { valid: boolean, digits: string, fullPhone: string, error: string }
 */
export function validatePhoneByCountry(countryOrDial, nationalRaw) {
  const rule = getCountryPhoneRule(countryOrDial);
  let digits = String(nationalRaw || "").replace(/[^0-9]/g, "");

  // Si un utilisateur tape le zéro initial sur certains pays à 9 chiffres (ex: 077... au Sénégal ou 06... en France)
  if (rule.dialCode !== "+225" && rule.maxDigits === 9 && digits.length === 10 && digits.startsWith("0")) {
    digits = digits.slice(1);
  }

  if (!digits) {
    return {
      valid: false,
      digits: "",
      fullPhone: "",
      error: "Veuillez renseigner votre numéro de téléphone mobile."
    };
  }

  if (digits.length < rule.minDigits || digits.length > rule.maxDigits) {
    const lengthLabel = rule.minDigits === rule.maxDigits
      ? `exactement ${rule.minDigits} chiffres`
      : `entre ${rule.minDigits} et ${rule.maxDigits} chiffres`;
    const countryTitle = rule.name && rule.dialCode ? `${rule.name} (${rule.dialCode})` : (rule.dialCode || "ce pays");
    return {
      valid: false,
      digits,
      fullPhone: `${rule.dialCode}${digits}`,
      error: `Pour ${countryTitle}, le numéro doit contenir ${lengthLabel} (${digits.length} saisi${digits.length > 1 ? "s" : ""}).`
    };
  }

  return {
    valid: true,
    digits,
    fullPhone: `${rule.dialCode}${digits}`,
    error: ""
  };
}

/**
 * Valide une chaîne téléphone complète déjà combinée (ex: "+269 3300000" depuis Profile)
 */
export function validateFullPhone(fullValue, fallbackCode = "KM") {
  const str = String(fullValue || "").trim();
  if (!str || str === "non_renseigne") {
    return { valid: false, error: "Veuillez saisir un numéro de téléphone WhatsApp valide." };
  }
  const country = findCountryByPhone(str, fallbackCode);
  let national = str;
  if (str.startsWith("+")) {
    const compact = str.replace(/\s+/g, "");
    if (compact.startsWith(country.dialCode)) {
      national = compact.slice(country.dialCode.length);
    }
  }
  return validatePhoneByCountry(country, national);
}

export function parsePhoneInput(input, defaultDial = "+269") {
  if (!input) return "";
  const cleaned = input.trim();
  if (cleaned.startsWith("+")) {
    return cleaned;
  }
  const numOnly = cleaned.replace(/^0+/, "");
  return `${defaultDial}${numOnly}`;
}

function normalizeCountrySearch(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Filtre les pays par nom (avec ou sans accents), indicatif (+269 ou 269) ou code ISO (KM, SN...).
 */
export function filterCountries(query) {
  const q = normalizeCountrySearch(query);
  if (!q) return COUNTRIES;
  const qDigits = q.replace(/[^0-9]/g, "");
  return COUNTRIES.filter((c) => {
    const normName = normalizeCountrySearch(c.name);
    const normCode = normalizeCountrySearch(c.code);
    const dialNoPlus = c.dialCode.replace("+", "");
    if (normName.includes(q) || normCode.includes(q) || c.dialCode.includes(q)) {
      return true;
    }
    if (qDigits && dialNoPlus.includes(qDigits)) {
      return true;
    }
    return false;
  });
}
