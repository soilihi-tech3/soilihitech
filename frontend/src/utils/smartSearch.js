/**
 * Moteur de recherche intelligent unifié (Header, Catalogue, Vente Directe).
 * - Insensible aux accents, à la casse et aux lettres doublées accidentelles (ex: "éecouteur" = "ecouter" = "écouteur")
 * - Indexe TOUS les champs : nom, description, catégorie, famille, marque, modèles compatibles, couleurs (et modèle associé), senteurs
 * - Gère les synonymes (coque ↔ pochette, glace ↔ protecteur ↔ verre, ecouter ↔ ecouteur ↔ airpods, etc.)
 * - Gère la recherche combinée multi-mots (ex: "pochette transparente 13 simple", "coque iphone 15", "glace iphone 12")
 * - Tolérance aux fautes de frappe (fuzzy matching Levenshtein)
 */

export function normalizeSearchText(str) {
  if (!str) return "";
  return String(str)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Version compacte qui réduit les lettres doublées (ex: "eecouteur" -> "ecouteur", "glasse" -> "glase")
function collapseRepeats(str) {
  return String(str || "").replace(/([a-z])\1+/g, "$1");
}

const SYNONYM_GROUPS = [
  ["coque", "coques", "pochette", "pochettes", "housse", "etui", "case", "pocheye", "pochet"],
  ["glace", "glaces", "verre", "protecteur", "protection", "antiespion", "prive", "film", "9d", "trempe", "ecran", "objectif"],
  ["ecouteur", "ecouteurs", "ecouter", "airpods", "airpod", "earpods", "earpod", "casque", "oreillette", "audio", "kit", "bluetooth"],
  ["chargeur", "chargeurs", "adaptateur", "bloc", "prise", "rapide", "20w", "25w", "30w", "45w", "65w"],
  ["cable", "cables", "fil", "cordon", "usb", "typec", "lightning"],
  ["powerbank", "power", "batterie", "externe"],
  ["silicone", "silicon", "islcon", "silcon", "souple"],
  ["transparent", "transparente", "traparent", "transparant", "clair", "clear"],
  ["iphone", "iph", "aifon", "apple", "ios"],
  ["samsung", "galaxy", "sam"],
  ["tecno", "spark", "camon", "pova"],
  ["infinix", "hot", "smart", "zero"],
  ["xiaomi", "redmi", "poco"],
  ["dore", "gold", "or"],
  ["argente", "argent", "silver", "gris", "grey"],
  ["noir", "noire", "black"],
  ["blanc", "blanche", "white"],
  ["rouge", "red"],
  ["bleu", "bleue", "blue"],
  ["rose", "pink"],
  ["vert", "verte", "green"],
  ["violet", "violette", "purple"],
  ["marron", "brun", "brown"]
];

const STOP_WORDS = new Set(["de", "du", "des", "le", "la", "les", "un", "une", "pour", "avec", "en", "et", "au", "aux", "a"]);

function getSynonymsForToken(token) {
  const collapsed = collapseRepeats(token);
  const forms = new Set([token, collapsed]);
  for (const group of SYNONYM_GROUPS) {
    if (group.some((w) => w === token || collapseRepeats(w) === collapsed || (token.length >= 4 && w.startsWith(token)))) {
      group.forEach((w) => {
        forms.add(w);
        forms.add(collapseRepeats(w));
      });
    }
  }
  return Array.from(forms);
}

// Distance de Levenshtein rapide avec arrêt anticipé
function levenshteinWithin(a, b, maxDist) {
  if (Math.abs(a.length - b.length) > maxDist) return false;
  if (a === b) return true;
  const lenA = a.length;
  const lenB = b.length;
  let prev = new Array(lenB + 1);
  let curr = new Array(lenB + 1);
  for (let j = 0; j <= lenB; j++) prev[j] = j;

  for (let i = 1; i <= lenA; i++) {
    curr[0] = i;
    let rowMin = i;
    for (let j = 1; j <= lenB; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      if (curr[j] < rowMin) rowMin = curr[j];
    }
    if (rowMin > maxDist) return false;
    [prev, curr] = [curr, prev];
  }
  return prev[lenB] <= maxDist;
}

function parseJsonSafe(val) {
  if (!val) return [];
  if (Array.isArray(val)) return val;
  if (typeof val === "string") {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }
  return [];
}

/**
 * Construit les champs indexés d'un produit (nom, catégorie, marque, modèles, couleurs, senteurs, description)
 */
function buildProductIndex(p) {
  const nom = normalizeSearchText(p.nom);
  const marque = normalizeSearchText(p.marque?.nom || p.Marque?.nom);
  const cat = normalizeSearchText(p.Category?.nom);
  const fam = normalizeSearchText(p.Category?.famille || p.famille);
  const desc = normalizeSearchText(p.description);

  const modelesRaw = parseJsonSafe(p.modelesCompatibles);
  const couleursRaw = parseJsonSafe(p.couleurs);
  const senteursRaw = parseJsonSafe(p.senteurs);

  const modelLabels = modelesRaw.map((m) =>
    typeof m === "string" ? m : [m.marque, m.nomComplet || m.nom || m.modele].filter(Boolean).join(" ")
  );
  const colorLabels = couleursRaw.map((c) =>
    typeof c === "string" ? c : [c.nom || c.couleur, c.modeleAssocie].filter(Boolean).join(" ")
  );
  const senteurLabels = senteursRaw.map((s) =>
    typeof s === "string" ? s : (s.nom || s.senteur || "")
  );

  const modelesText = normalizeSearchText(modelLabels.join(" "));
  const couleursText = normalizeSearchText(colorLabels.join(" "));
  const senteursText = normalizeSearchText(senteurLabels.join(" "));

  const combined = `${nom} ${marque} ${cat} ${fam} ${modelesText} ${couleursText} ${senteursText} ${desc}`.trim();
  const words = Array.from(new Set(combined.split(" ").filter(Boolean)));
  const collapsedWords = words.map(collapseRepeats);

  return {
    nom,
    marque,
    cat,
    fam,
    desc,
    modelesText,
    couleursText,
    senteursText,
    modelLabels,
    colorLabels,
    combined,
    words,
    collapsedWords
  };
}

function tokenMatchesText(token, idx) {
  const isNumeric = /^\d+$/.test(token);
  const forms = getSynonymsForToken(token);

  // 1. Correspondance exacte de mot ou préfixe dans le texte combiné
  for (const form of forms) {
    if (isNumeric) {
      // Pour un numéro de modèle (ex: "13", "15", "12"), éviter que "1" matche "15"
      const wordRegex = new RegExp(`(^|\\s)${form}($|\\s|[a-z])`);
      if (wordRegex.test(idx.combined)) {
        // Bonus si trouvé dans le nom ou les modèles compatibles
        const inPrimary = wordRegex.test(`${idx.nom} ${idx.modelesText} ${idx.couleursText}`);
        return { matched: true, score: inPrimary ? 15 : 8 };
      }
    } else {
      if (idx.combined.includes(form)) {
        const inNom = idx.nom.includes(form);
        const inVariant = idx.modelesText.includes(form) || idx.couleursText.includes(form) || idx.senteursText.includes(form);
        const inCat = idx.cat.includes(form) || idx.fam.includes(form) || idx.marque.includes(form);
        return {
          matched: true,
          score: inNom ? 16 : inVariant ? 14 : inCat ? 11 : 6
        };
      }
    }
  }

  // 2. Correspondance floue (tolérance aux fautes de frappe pour mots >= 4 lettres non numériques)
  if (!isNumeric && token.length >= 4) {
    const collapsedToken = collapseRepeats(token);
    const maxDist = token.length >= 6 ? 2 : 1;
    for (let i = 0; i < idx.words.length; i++) {
      const w = idx.words[i];
      const cw = idx.collapsedWords[i];
      if (w.length < 3) continue;
      if (
        cw.includes(collapsedToken) ||
        collapsedToken.includes(cw) && cw.length >= 4 ||
        levenshteinWithin(token, w, maxDist) ||
        levenshteinWithin(collapsedToken, cw, maxDist)
      ) {
        return { matched: true, score: 7 };
      }
    }
  }

  return { matched: false, score: 0 };
}

/**
 * Recherche intelligente et tri par pertinence sur une liste de produits.
 * Retourne les produits correspondants triés du plus pertinent au moins pertinent.
 */
export function smartSearchProducts(products, rawQuery) {
  if (!Array.isArray(products) || products.length === 0) return [];
  const normQuery = normalizeSearchText(rawQuery);
  if (!normQuery) return products;

  const rawTokens = normQuery.split(" ").filter((t) => t && !STOP_WORDS.has(t));
  if (rawTokens.length === 0) return products;

  const wantsSimple = rawTokens.includes("simple");
  const coreTokens = rawTokens.filter((t) => t !== "simple");
  const effectiveTokens = coreTokens.length > 0 ? coreTokens : rawTokens;

  const scored = [];

  for (const p of products) {
    const idx = buildProductIndex(p);
    let totalScore = 0;
    let matchedCount = 0;

    // Bonus fort si toute la phrase correspond directement
    if (idx.nom.includes(normQuery)) totalScore += 30;
    else if (idx.combined.includes(normQuery)) totalScore += 18;

    for (const tok of effectiveTokens) {
      const res = tokenMatchesText(tok, idx);
      if (res.matched) {
        matchedCount += 1;
        totalScore += res.score;
      }
    }

    // Gestion intelligente du mot "simple" (ex: "pochette 13 simple" -> préfère "iPhone 13" / "13 simple" sans "Pro Max")
    if (wantsSimple && matchedCount > 0) {
      if (idx.combined.includes("simple")) {
        totalScore += 14;
      } else {
        const hasPlainModel = idx.modelLabels.some((lbl) => {
          const nl = normalizeSearchText(lbl);
          return effectiveTokens.some((t) => /^\d+$/.test(t) && new RegExp(`(^|\\s)${t}($|\\s)`).test(nl)) &&
            !nl.includes("pro") && !nl.includes("max") && !nl.includes("plus") && !nl.includes("mini");
        });
        if (hasPlainModel) totalScore += 12;
      }
    }

    // Condition d'inclusion :
    // - Si 1 seul mot : il doit matcher
    // - Si 2+ mots : tous les mots doivent matcher en priorité (ou si >= 3 mots, au moins N-1 mots matchés avec bon score)
    const allMatched = matchedCount === effectiveTokens.length;
    const almostAllMatched = effectiveTokens.length >= 3 && matchedCount >= effectiveTokens.length - 1;

    if (allMatched) {
      // Gros bonus quand TOUS les critères (ex: produit + modèle + couleur) matchent
      totalScore += 40;
      scored.push({ product: p, score: totalScore, allMatched: true });
    } else if (almostAllMatched) {
      scored.push({ product: p, score: totalScore, allMatched: false });
    }
  }

  // Si on a des correspondances exactes (tous les mots matchés), les prioriser
  const hasFullMatches = scored.some((s) => s.allMatched);
  const finalResults = hasFullMatches ? scored.filter((s) => s.allMatched) : scored;

  finalResults.sort((a, b) => b.score - a.score);
  return finalResults.map((s) => s.product);
}
