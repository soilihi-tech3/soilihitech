/**
 * Gestionnaire dynamique de devises pour le SaaS Soilihitech.
 * Conserve intégralement les 2 devises KMF (Comores) et FCFA (Sénégal) pour la boutique existante,
 * tout en permettant au Super Admin de configurer 1, 2 ou plusieurs devises (EUR, FCFA, KMF, USD...)
 * pour les nouvelles boutiques.
 */

export const ALL_CURRENCIES = [
  {
    code: "KMF",
    label: "Comores (KMF)",
    symbol: "KMF",
    flag: "🇰🇲",
    country: "Comores",
    color: "#2563EB",
    bg: "#E0F2FE",
    border: "#BAE6FD"
  },
  {
    code: "FCFA",
    label: "Sénégal (FCFA)",
    symbol: "FCFA",
    flag: "🇸🇳",
    country: "Sénégal",
    color: "#15803D",
    bg: "#DCFCE7",
    border: "#BBF7D0"
  },
  {
    code: "EUR",
    label: "Euro (€)",
    symbol: "€",
    flag: "🇪🇺",
    country: "Europe (EUR)",
    color: "#7C3AED",
    bg: "#F3E8FF",
    border: "#DDD6FE"
  },
  {
    code: "USD",
    label: "Dollar US ($)",
    symbol: "$",
    flag: "🇺🇸",
    country: "International (USD)",
    color: "#0F766E",
    bg: "#CCFBF1",
    border: "#99F6E4"
  },
  {
    code: "GBP",
    label: "Livre Sterling (£)",
    symbol: "£",
    flag: "🇬🇧",
    country: "Royaume-Uni (GBP)",
    color: "#B45309",
    bg: "#FEF3C7",
    border: "#FDE68A"
  },
  {
    code: "MAD",
    label: "Dirham Marocain (MAD)",
    symbol: "MAD",
    flag: "🇲🇦",
    country: "Maroc (MAD)",
    color: "#BE123C",
    bg: "#FFE4E6",
    border: "#FECDD3"
  },
  {
    code: "CAD",
    label: "Dollar Canadien (CAD)",
    symbol: "CAD",
    flag: "🇨🇦",
    country: "Canada (CAD)",
    color: "#1D4ED8",
    bg: "#DBEAFE",
    border: "#BFDBFE"
  }
];

// Liste par défaut (Comores KMF + Sénégal FCFA)
export const CURRENCIES = ALL_CURRENCIES.slice(0, 2);

/**
 * Retourne les métadonnées d'une devise (code, label, symbol, flag, country, color, bg, border)
 */
export const getCurrencyMeta = (code) => {
  const clean = String(code || "KMF").trim().toUpperCase();
  const normalized = clean === "XOF" ? "FCFA" : clean;
  const found = ALL_CURRENCIES.find((c) => c.code === normalized);
  if (found) return found;
  return {
    code: normalized,
    label: `${normalized}`,
    symbol: normalized,
    flag: "💱",
    country: normalized,
    color: "#2563EB",
    bg: "#EFF6FF",
    border: "#BFDBFE"
  };
};

/**
 * Extrait la liste normalisée des codes de devises configurés pour une boutique.
 * - La boutique existante (Soilihitech) ou toute boutique sans restriction explicite conserve ["KMF", "FCFA"].
 * - Une nouvelle boutique configurée par le Super Admin avec 1, 2 ou N devises retourne exactement ses devises.
 */
export const getBoutiqueCurrencyCodes = (boutique = null) => {
  let target = boutique;
  if (!target) {
    try {
      const cached = localStorage.getItem("cached_boutique");
      if (cached) target = JSON.parse(cached);
    } catch (e) {}
  }

  if (target) {
    let list = target.devisesDisponibles;
    if (typeof list === "string") {
      try {
        list = JSON.parse(list);
      } catch (e) {
        list = null;
      }
    }
    if (Array.isArray(list) && list.length > 0) {
      const cleaned = Array.from(
        new Set(
          list
            .map((c) => {
              const s = String(c || "").trim().toUpperCase();
              return s === "XOF" ? "FCFA" : s;
            })
            .filter(Boolean)
        )
      );
      if (cleaned.length > 0) return cleaned;
    }

    if (target.devise) {
      const primary = String(target.devise).trim().toUpperCase();
      const normPrimary = primary === "XOF" ? "FCFA" : primary;
      return [normPrimary];
    }
  }

  return ["KMF", "FCFA"];
};

/**
 * Retourne les objets devises complets [{ code, label, symbol, flag, country, ... }] pour une boutique
 */
export const getBoutiqueCurrencies = (boutique = null) => {
  const codes = getBoutiqueCurrencyCodes(boutique);
  return codes.map((code) => getCurrencyMeta(code));
};

export const getActiveCurrency = () => {
  try {
    const allowed = getBoutiqueCurrencyCodes();
    const saved = localStorage.getItem("soilihi_active_currency");
    if (saved) {
      const cleanSaved = String(saved).trim().toUpperCase();
      if (allowed.includes(cleanSaved)) return cleanSaved;
    }
    if (allowed.length > 0) return allowed[0];

    const cached = localStorage.getItem("cached_boutique");
    if (cached) {
      const b = JSON.parse(cached);
      if (b && b.devise) return b.devise;
    }
  } catch (e) {}
  return "KMF";
};

export const setActiveCurrency = (cur) => {
  try {
    const clean = String(cur || "KMF").trim().toUpperCase();
    localStorage.setItem("soilihi_active_currency", clean);
    window.dispatchEvent(new CustomEvent("currency_changed", { detail: clean }));
    return clean;
  } catch (e) {
    return "KMF";
  }
};

export const getCurrencySymbol = (devise) => {
  let d = devise || getActiveCurrency();
  const clean = String(d).trim().toUpperCase();
  if (clean === "EUR" || clean === "€") return "€";
  if (clean === "USD" || clean === "$") return "$";
  if (clean === "GBP" || clean === "£") return "£";
  if (clean === "FCFA" || clean === "XOF") return "FCFA";
  if (clean === "KMF" || clean === "FC") return "KMF";
  return d;
};

export const formatPrice = (amount, devise) => {
  const symbol = getCurrencySymbol(devise);
  const num = Number(amount || 0);

  // Pour KMF et FCFA, les montants n'ont généralement pas de centimes
  const maxDecimals = (symbol === "KMF" || symbol === "FCFA") ? 0 : 2;
  const formatted = num.toLocaleString("fr-FR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  });

  if (symbol === "$") return `$${formatted}`;
  if (symbol === "£") return `£${formatted}`;
  return `${formatted} ${symbol}`;
};

const parsePriceMap = (val) => {
  if (!val) return null;
  if (typeof val === "object") return val;
  if (typeof val === "string") {
    try { return JSON.parse(val); } catch (e) { return null; }
  }
  return null;
};

/**
 * Retourne le détail complet des tarifs Détail & Gros pour une devise donnée et une quantité de ligne donnée.
 */
export const getProductPricingBreakdown = (product, activeCurrency = getActiveCurrency(), quantite = 1) => {
  if (!product) {
    return {
      unitPrice: 0,
      retailRegular: 0,
      retailPromo: null,
      retailEffective: 0,
      wholesaleMinQty: 0,
      wholesaleRegular: null,
      wholesalePromo: null,
      wholesaleEffective: null,
      hasWholesale: false,
      isWholesaleActive: false,
      hasPromo: false
    };
  }

  const cleanCur = String(activeCurrency || "KMF").trim().toUpperCase();
  const normCur = cleanCur === "XOF" ? "FCFA" : cleanCur;

  const prixMap = parsePriceMap(product.prixParDevise);
  const promoMap = parsePriceMap(product.prixPromoParDevise);
  const grosMap = parsePriceMap(product.prixGrosParDevise);
  const promoGrosMap = parsePriceMap(product.prixPromoGrosParDevise);

  let retailRegular = 0;
  let retailPromo = null;

  if (normCur === "FCFA") {
    retailRegular = Number(product.prixSenegal) > 0
      ? Number(product.prixSenegal)
      : (prixMap && Number(prixMap.FCFA) > 0 ? Number(prixMap.FCFA) : Number(product.prix || 0));
    if (product.enPromo) {
      if (Number(product.prixPromoSenegal) > 0) retailPromo = Number(product.prixPromoSenegal);
      else if (promoMap && Number(promoMap.FCFA) > 0) retailPromo = Number(promoMap.FCFA);
      else if (!(Number(product.prixSenegal) > 0) && Number(product.prixPromo) > 0) retailPromo = Number(product.prixPromo);
    }
  } else if (normCur === "KMF") {
    retailRegular = Number(product.prix) > 0
      ? Number(product.prix)
      : (prixMap && Number(prixMap.KMF) > 0 ? Number(prixMap.KMF) : 0);
    if (product.enPromo) {
      if (Number(product.prixPromo) > 0) retailPromo = Number(product.prixPromo);
      else if (promoMap && Number(promoMap.KMF) > 0) retailPromo = Number(promoMap.KMF);
    }
  } else {
    retailRegular = (prixMap && Number(prixMap[normCur]) > 0) ? Number(prixMap[normCur]) : Number(product.prix || 0);
    if (product.enPromo) {
      if (promoMap && Number(promoMap[normCur]) > 0) retailPromo = Number(promoMap[normCur]);
      else if (!(prixMap && Number(prixMap[normCur]) > 0) && Number(product.prixPromo) > 0) retailPromo = Number(product.prixPromo);
    }
  }

  const retailHasPromo = Boolean(retailPromo && retailPromo > 0 && retailPromo < retailRegular);
  const retailEffective = retailHasPromo ? retailPromo : retailRegular;

  const wholesaleMinQty = Math.max(0, parseInt(product.quantiteMinGros || 0, 10) || 0);
  let wholesaleRegular = null;
  let wholesalePromo = null;

  if (wholesaleMinQty > 0) {
    if (normCur === "FCFA") {
      if (Number(product.prixGrosSenegal) > 0) wholesaleRegular = Number(product.prixGrosSenegal);
      else if (grosMap && Number(grosMap.FCFA) > 0) wholesaleRegular = Number(grosMap.FCFA);
      if (product.enPromo) {
        if (Number(product.prixPromoGrosSenegal) > 0) wholesalePromo = Number(product.prixPromoGrosSenegal);
        else if (promoGrosMap && Number(promoGrosMap.FCFA) > 0) wholesalePromo = Number(promoGrosMap.FCFA);
      }
    } else if (normCur === "KMF") {
      if (Number(product.prixGros) > 0) wholesaleRegular = Number(product.prixGros);
      else if (grosMap && Number(grosMap.KMF) > 0) wholesaleRegular = Number(grosMap.KMF);
      if (product.enPromo) {
        if (Number(product.prixPromoGros) > 0) wholesalePromo = Number(product.prixPromoGros);
        else if (promoGrosMap && Number(promoGrosMap.KMF) > 0) wholesalePromo = Number(promoGrosMap.KMF);
      }
    } else {
      if (grosMap && Number(grosMap[normCur]) > 0) wholesaleRegular = Number(grosMap[normCur]);
      else if (Number(product.prixGros) > 0) wholesaleRegular = Number(product.prixGros);
      if (product.enPromo) {
        if (promoGrosMap && Number(promoGrosMap[normCur]) > 0) wholesalePromo = Number(promoGrosMap[normCur]);
        else if (Number(product.prixPromoGros) > 0) wholesalePromo = Number(product.prixPromoGros);
      }
    }
  }

  const hasWholesale = Boolean(wholesaleMinQty > 0 && wholesaleRegular && wholesaleRegular > 0);
  const wholesaleHasPromo = Boolean(hasWholesale && wholesalePromo && wholesalePromo > 0 && wholesalePromo < wholesaleRegular);
  const wholesaleEffective = hasWholesale ? (wholesaleHasPromo ? wholesalePromo : wholesaleRegular) : null;
  const isWholesaleActive = Boolean(hasWholesale && Number(quantite || 1) >= wholesaleMinQty);

  return {
    unitPrice: isWholesaleActive ? wholesaleEffective : retailEffective,
    retailRegular,
    retailPromo: retailHasPromo ? retailPromo : null,
    retailEffective,
    wholesaleMinQty,
    wholesaleRegular: hasWholesale ? wholesaleRegular : null,
    wholesalePromo: wholesaleHasPromo ? wholesalePromo : null,
    wholesaleEffective,
    hasWholesale,
    isWholesaleActive,
    hasPromo: isWholesaleActive ? wholesaleHasPromo : retailHasPromo
  };
};

/**
 * Retourne le prix effectif du produit selon la devise active et la quantité de la ligne (détail ou gros)
 */
export const getProductPrice = (product, activeCurrency = getActiveCurrency(), quantite = 1) => {
  return getProductPricingBreakdown(product, activeCurrency, quantite).unitPrice;
};

// Alias de compatibilité
export const fcfa = (amount, devise) => formatPrice(amount, devise);
