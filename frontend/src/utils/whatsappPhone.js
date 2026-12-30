/**
 * Extrait le numéro de téléphone le plus pertinent d'une commande
 * (téléphone de réception saisi au checkout, puis fiche client).
 */
export function extractOrderClientPhone(order) {
  if (!order) return "";

  const candidates = [];

  if (order.notes) {
    const match = String(order.notes).match(/Téléphone de réception\s*:\s*([^\n\r]+)/i);
    if (match && match[1]) {
      candidates.push(match[1].trim());
    }
  }

  candidates.push(
    order.client?.telephone,
    order.clientTelephone,
    order.telephone,
    order.user?.telephone
  );

  for (const cand of candidates) {
    if (!cand) continue;
    const str = String(cand).trim();
    if (!str || str.toLowerCase() === "non_renseigne") continue;
    if (str.replace(/[^0-9]/g, "").length >= 6) {
      return str;
    }
  }

  return "";
}

/**
 * Normalise un numéro au format international sans '+' pour wa.me.
 */
export function normalizeWhatsAppPhone(rawPhone, boutique = null) {
  if (!rawPhone) return "";
  let clean = String(rawPhone).replace(/[^0-9]/g, "");
  if (!clean) return "";

  if (clean.startsWith("00")) {
    clean = clean.slice(2);
  }

  if (clean.length === 7) {
    clean = `269${clean}`;
  } else if (clean.length === 9 && (clean.startsWith("7") || clean.startsWith("3"))) {
    const isSn =
      boutique?.pays === "SN" ||
      boutique?.pays === "Senegal" ||
      boutique?.devise === "FCFA" ||
      boutique?.deviseDefaut === "FCFA";
    if (isSn) {
      clean = `221${clean}`;
    }
  }

  return clean.length >= 8 ? clean : "";
}
