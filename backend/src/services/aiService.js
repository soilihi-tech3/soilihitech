const sharp = require("sharp");
const fs = require("fs");
const path = require("path");

// Clés API (lues dynamiquement depuis l'environnement)
const getGroqKey = () => process.env.GROQ_API_KEY || "";
const getGeminiKey = () => process.env.GEMINI_API_KEY || "";
const getCohereKey = () => process.env.COHERE_API_KEY || "";

/**
 * Timeout fetch helper
 */
async function fetchWithTimeout(url, options = {}, timeoutMs = 10000) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    clearTimeout(id);
    return res;
  } catch (err) {
    clearTimeout(id);
    throw err;
  }
}

/**
 * Nettoyage et parsing JSON robuste
 */
function cleanAndParseJson(rawText) {
  if (!rawText) return null;
  let text = String(rawText).trim();
  if (text.startsWith("```")) {
    text = text.replace(/^```(json)?\n?/, "").replace(/\n?```$/, "").trim();
  }
  const firstBrace = text.indexOf("{");
  const lastBrace = text.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    text = text.substring(firstBrace, lastBrace + 1);
  }
  return JSON.parse(text);
}

/**
 * Extraction et normalisation des données binaires d'image (base64 / uploads / url)
 * Redimensionne proprement en JPEG <= 1024px pour garantir une analyse Vision rapide et fiable.
 */
async function parseImageData(photoUrl) {
  if (!photoUrl || typeof photoUrl !== "string") return null;
  let rawBuffer = null;

  try {
    if (photoUrl.startsWith("data:image/")) {
      const commaIdx = photoUrl.indexOf(",");
      if (commaIdx !== -1) {
        rawBuffer = Buffer.from(photoUrl.slice(commaIdx + 1), "base64");
      }
    } else if (photoUrl.includes("/uploads/")) {
      const filename = photoUrl.split("/uploads/").pop().split("?")[0];
      const localPath = path.join(__dirname, "../../uploads", path.basename(filename));
      if (fs.existsSync(localPath)) {
        rawBuffer = fs.readFileSync(localPath);
      }
    } else if (photoUrl.startsWith("http://") || photoUrl.startsWith("https://")) {
      const res = await fetchWithTimeout(photoUrl, {}, 6000);
      if (res.ok) {
        const arrayBuf = await res.arrayBuffer();
        rawBuffer = Buffer.from(arrayBuf);
      }
    }

    if (!rawBuffer || rawBuffer.length === 0) return null;

    // Normaliser en JPEG <= 1024px pour compatibilité optimale avec tous les modèles Vision
    const normalizedBuf = await sharp(rawBuffer)
      .rotate()
      .resize(1024, 1024, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 85 })
      .toBuffer();

    return {
      mimeType: "image/jpeg",
      base64: normalizedBuf.toString("base64"),
      rawBuffer
    };
  } catch (err) {
    console.warn("[AI Service] Impossible d'extraire les données de l'image:", err.message);
    return null;
  }
}

/**
 * Prompt système généraliste & fidèle au produit réel (toutes catégories : parfums, sacs, cosmétiques, électronique, accessoires...)
 */
function buildSystemPrompt(hasImage = false) {
  const visionRule = hasImage
    ? `\nRÈGLE VISION OBLIGATOIRE :
- Une PHOTO RÉELLE DU PRODUIT est jointe. Analyse attentivement ce que montre la photo (type exact de produit, marque écrite sur l'objet ou la boîte, contenance, couleur, matière, style).
- Ta description DOIT correspondre fidèlement et exactement au produit visible sur la photo (par exemple si c'est un parfum, parle des notes/flacon/contenance ; si c'est un sac, parle du style/matière ; si c'est un chargeur/coque, parle de la compatibilité/caractéristiques).
- N'INVENTE JAMAIS de caractéristiques techniques fausses ou hors-sujet (par ex. ne parle jamais de téléphone/câble si la photo montre un parfum, un sac ou un produit cosmétique).`
    : "";

  return `Tu es un assistant IA expert e-commerce qui rédige des fiches produits professionnelles, précises et vendeuses en français pour une boutique en ligne multi-catégories (électronique & accessoires smartphones, parfums, cosmétiques, sacs, mode, etc.).
${visionRule}

RÈGLE D'OR POUR LE NOM D'ARTICLE ("nom") :
- LE NOM DOIT ÊTRE BREF, CLAIR ET PRÉCIS : 2 À 5 MOTS MAXIMUM.
- INTERDICTION FORMELLE DE METTRE UNE PHRASE OU DES SOUS-TITRES DANS LE NOM.
- Si un nom ou texte est lisible sur l'emballage ou le produit sur la photo, utilise-le fidèlement.

RÈGLES POUR LA DESCRIPTION :
- N'UTILISE STRICTEMENT AUCUN ÉMOJI DANS LE TEXTE.
- Rédige une phrase d'accroche claire et élégante, suivie de 3 ou 4 points clés en tirets simples (-).
- Reste 100% cohérent avec le produit, sa catégorie et ce qu'on voit sur la photo.

Tu DOIS répondre STRICTEMENT avec un objet JSON valide sans texte autour :
{
  "nom": "Nom court et exact (2 à 5 mots max)",
  "marque": "Nom de la marque visible ou Neutre",
  "famille": "Catégorie / famille la plus adaptée (ex: Parfums, Cosmétiques, Sacs & Maroquinerie, Électronique, Coques & Protections, Chargeurs & Câbles, Audio, Accessoires)",
  "description": "Phrase d'accroche professionnelle et cohérente.\\n\\n- Point clé réel 1\\n- Point clé réel 2\\n- Point clé réel 3",
  "specifications": "- Caractéristique 1\\n- Caractéristique 2",
  "pointsForts": ["Point fort 1", "Point fort 2", "Point fort 3"],
  "studioImagePrompt": "Clean commercial studio photography prompt matching the exact product"
}`;
}

function stripEmojis(str) {
  if (!str) return "";
  return String(str)
    .replace(/[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F700}-\u{1F77F}\u{1F780}-\u{1F7FF}\u{1F800}-\u{1F8FF}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{2300}-\u{23FF}\u{2B50}\u{2B55}\u{2934}\u{2935}\u{25AA}\u{25AB}\u{25FE}\u{25FD}\u{25FC}\u{25FB}\u{25B6}\u{25C0}\u{1F004}\u{1F0CF}\u{1F18E}\u{1F191}-\u{1F19A}\u{1F201}\u{1F202}\u{1F21A}\u{1F22F}\u{1F232}-\u{1F23A}\u{1F250}\u{1F251}\u{203C}\u{2049}\u{00A9}\u{00AE}\u{2122}\u{2139}\u{2194}-\u{2199}\u{21A9}\u{21AA}\u{231A}\u{231B}\u{23E9}-\u{23EC}\u{23F0}\u{23F3}\u{24C2}\u{25AA}\u{25AB}\u{25B6}\u{25C0}\u{25FB}-\u{25FE}\u{2600}-\u{2604}\u{260E}\u{2611}\u{2614}\u{2615}\u{2618}\u{261D}\u{2620}\u{2622}\u{2623}\u{2626}\u{262A}\u{262E}\u{262F}\u{2638}-\u{263A}\u{2640}\u{2642}\u{2648}-\u{2653}\u{2660}\u{2663}\u{2665}\u{2666}\u{2668}\u{267B}\u{267F}\u{2692}-\u{2697}\u{2699}\u{269B}\u{269C}\u{26A0}\u{26A1}\u{26AA}\u{26AB}\u{26B0}\u{26B1}\u{26BD}\u{26BE}\u{26C4}\u{26C5}\u{26C8}\u{26CE}\u{26CF}\u{26D1}\u{26D3}\u{26D4}\u{26E9}\u{26EA}\u{26F0}-\u{26F5}\u{26F7}-\u{26FA}\u{26FD}\u{2702}\u{2705}\u{2708}\u{2709}\u{270A}-\u{270D}\u{270F}\u{2712}\u{2714}\u{2716}\u{271D}\u{2721}\u{2728}\u{2733}\u{2734}\u{2744}\u{2747}\u{274C}\u{274E}\u{2753}-\u{2755}\u{2757}\u{2763}\u{2764}\u{2795}-\u{2797}\u{27A1}\u{27B0}\u{27BF}\u{2934}\u{2935}\u{2B05}-\u{2B07}\u{2B1B}\u{2B1C}\u{2B50}\u{2B55}\u{3030}\u{303D}\u{3297}\u{3299}]/gu, "")
    .replace(/[•●▪]/g, "-")
    .replace(/\n\s*\n\s*\n/g, "\n\n")
    .trim();
}

/**
 * Nettoyage et formatage final du résultat IA avec validation du nom
 */
function sanitizeAiResult(res) {
  if (!res) return res;
  let cleanName = stripEmojis(res.nom || "").trim();

  if (cleanName.includes(" - ")) cleanName = cleanName.split(" - ")[0].trim();
  if (cleanName.includes(" | ")) cleanName = cleanName.split(" | ")[0].trim();
  if (cleanName.includes(" : ")) cleanName = cleanName.split(" : ")[0].trim();
  if (cleanName.includes(" – ")) cleanName = cleanName.split(" – ")[0].trim();

  const words = cleanName.split(/\s+/);
  if (words.length > 6) {
    cleanName = words.slice(0, 6).join(" ");
  }
  if (cleanName.length > 50) {
    cleanName = cleanName.slice(0, 50).trim();
  }

  return {
    ...res,
    nom: cleanName,
    description: stripEmojis(res.description),
    specifications: stripEmojis(res.specifications)
  };
}

/**
 * 1. Génération via Groq (avec support Vision si image fournie)
 */
async function callGroq(userPrompt, imageData = null) {
  const GROQ_API_KEY = getGroqKey();
  if (!GROQ_API_KEY) throw new Error("Groq API key non configurée");

  const models = imageData
    ? ["meta-llama/llama-4-scout-17b-16e-instruct", "meta-llama/llama-4-maverick-17b-128e-instruct"]
    : ["openai/gpt-oss-120b", "qwen/qwen3.8-27b", "openai/gpt-oss-20b"];
  let lastErr = null;

  for (const model of models) {
    try {
      const userContent = imageData
        ? [
            { type: "text", text: userPrompt },
            { type: "image_url", image_url: { url: `data:${imageData.mimeType};base64,${imageData.base64}` } }
          ]
        : userPrompt;

      const res = await fetchWithTimeout("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${GROQ_API_KEY}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: buildSystemPrompt(!!imageData) },
            { role: "user", content: userContent }
          ],
          temperature: 0.4,
          max_tokens: 900,
          response_format: { type: "json_object" }
        })
      }, 9000);

      if (!res.ok) {
        const errBody = await res.text();
        throw new Error(`Groq HTTP ${res.status}: ${errBody}`);
      }

      const data = await res.json();
      const content = data?.choices?.[0]?.message?.content;
      const parsed = cleanAndParseJson(content);
      if (parsed && parsed.nom) {
        return sanitizeAiResult({ ...parsed, provider: `Groq${imageData ? " Vision" : ""} (${model})` });
      }
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr || new Error("Groq a échoué");
}

/**
 * 2. Génération via Gemini (avec vision multimodale si image fournie)
 */
async function callGemini(userPrompt, imageData = null) {
  const GEMINI_API_KEY = getGeminiKey();
  if (!GEMINI_API_KEY) throw new Error("Gemini API key non configurée");

  const models = ["gemini-3-flash-preview", "gemini-3.5-flash-lite", "gemini-flash-latest", "gemini-2.5-flash"];
  let lastErr = null;

  for (const model of models) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_API_KEY}`;

      const parts = [
        { text: buildSystemPrompt(!!imageData) + "\n\nDemande utilisateur:\n" + userPrompt }
      ];

      if (imageData && imageData.base64 && imageData.mimeType) {
        parts.push({
          inlineData: {
            mimeType: imageData.mimeType,
            data: imageData.base64
          }
        });
      }

      const res = await fetchWithTimeout(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: {
            temperature: 0.35,
            maxOutputTokens: 900
          }
        })
      }, 9000);

      if (!res.ok) {
        const errBody = await res.text();
        throw new Error(`Gemini HTTP ${res.status}: ${errBody}`);
      }

      const data = await res.json();
      const content = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      const parsed = cleanAndParseJson(content);
      if (parsed && parsed.nom) {
        const providerName = imageData ? `Gemini Vision (${model})` : `Gemini (${model})`;
        return sanitizeAiResult({ ...parsed, provider: providerName });
      }
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr || new Error("Gemini a échoué");
}

/**
 * 3. Génération via Cohere (avec modèles Vision quand une photo est fournie !)
 */
async function callCohere(userPrompt, imageData = null) {
  const COHERE_API_KEY = getCohereKey();
  if (!COHERE_API_KEY) throw new Error("Cohere API key non configurée");

  const models = imageData
    ? ["command-a-vision-07-2025", "command-a-plus-05-2026", "c4ai-aya-vision-32b"]
    : ["command-a-03-2025", "command-r-plus-08-2024", "command-r-08-2024"];
  let lastErr = null;

  for (const model of models) {
    try {
      const userContent = imageData
        ? [
            { type: "text", text: userPrompt },
            { type: "image_url", image_url: { url: `data:${imageData.mimeType};base64,${imageData.base64}` } }
          ]
        : userPrompt;

      const res = await fetchWithTimeout("https://api.cohere.com/v2/chat", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${COHERE_API_KEY}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: buildSystemPrompt(!!imageData) },
            { role: "user", content: userContent }
          ],
          temperature: 0.35,
          max_tokens: 900
        })
      }, 15000);

      if (!res.ok) {
        const errBody = await res.text();
        throw new Error(`Cohere HTTP ${res.status}: ${errBody}`);
      }

      const data = await res.json();
      const content = data?.message?.content?.[0]?.text;
      const parsed = cleanAndParseJson(content);
      if (parsed && parsed.nom) {
        return sanitizeAiResult({ ...parsed, provider: `Cohere${imageData ? " Vision" : ""} (${model})` });
      }
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr || new Error("Cohere a échoué");
}

/**
 * Fallback de secours programmatique neutre et cohérent (multi-catégories)
 */
function programmaticFallback(nom, marque, categorie) {
  const brand = marque && marque !== "Neutre" ? marque : "";
  const cat = categorie || "Produit";
  let title = nom ? nom.trim() : `${cat}${brand ? ` ${brand}` : ""}`.trim();
  const words = title.split(/\s+/);
  if (words.length > 5) title = words.slice(0, 5).join(" ");

  return {
    nom: title || "Nouveau Produit",
    marque: brand || "Neutre",
    famille: cat,
    description: `${title || cat} de qualité soignée${brand ? `, signé ${brand}` : ""}.\n\n- Finition soignée et présentation élégante\n- Sélectionné et vérifié pour votre satisfaction\n- Disponible immédiatement en boutique et à la livraison`,
    specifications: `- Catégorie : ${cat}${brand ? `\n- Marque : ${brand}` : ""}\n- État : Neuf`,
    pointsForts: [
      "Qualité contrôlée",
      "Finition soignée",
      "Livraison rapide disponible"
    ],
    studioImagePrompt: `Clean professional studio product photo of ${title}, soft cinematic studio background, crisp lighting`,
    provider: "Fallback Local"
  };
}

/**
 * Orchestrateur Multi-IA avec Failover automatique :
 * - Quand une image est fournie : utilise UNIQUEMENT les moteurs Vision en priorité (Gemini Vision -> Cohere Vision -> Groq Vision)
 */
async function generateProductDetails({ nom, marque, categorie, userInstructions, photoKeywords, photoUrl }) {
  const imageData = await parseImageData(photoUrl);

  const userPrompt = `Détails fournis pour la fiche produit :
- Nom / indication actuelle : ${nom || "Non précisé (identifie le produit directement sur la photo)"}
- Marque indiquée : ${marque || "Détermine la marque si visible sur la photo, sinon Neutre"}
- Catégorie sélectionnée : ${categorie || "Détermine la catégorie la plus adaptée"}
${photoKeywords ? `- Mots-clés visuels : ${photoKeywords}` : ""}
${userInstructions ? `- Consignes du vendeur : ${userInstructions}` : ""}
- CONSIGNE IMPORTANTE : LE NOM DOIT ÊTRE BREF ET PRÉCIS (2 À 5 MOTS MAX). LA DESCRIPTION DOIT ÊTRE 100% FIDÈLE À CE QU'ON VOIT SUR LA PHOTO.`;

  console.log("[AI Service] Début de la génération. Image fournie ?", !!imageData);

  if (imageData) {
    // 1. Gemini Vision
    try {
      const resGeminiVision = await callGemini(userPrompt, imageData);
      if (resGeminiVision) return resGeminiVision;
    } catch (errVision) {
      console.warn("[AI Service] Gemini Vision indisponible :", errVision.message);
    }

    // 2. Cohere Vision (moteur Vision haute précision)
    try {
      const resCohereVision = await callCohere(userPrompt, imageData);
      if (resCohereVision) return resCohereVision;
    } catch (errCohereVision) {
      console.warn("[AI Service] Cohere Vision indisponible :", errCohereVision.message);
    }

    // 3. Groq Vision
    try {
      const resGroqVision = await callGroq(userPrompt, imageData);
      if (resGroqVision) return resGroqVision;
    } catch (errGroqVision) {
      console.warn("[AI Service] Groq Vision indisponible :", errGroqVision.message);
    }
  } else {
    // Mode texte sans image
    try {
      return await callGroq(userPrompt);
    } catch (errGroq) {
      console.warn("[AI Service] Groq indisponible :", errGroq.message);
    }

    try {
      return await callGemini(userPrompt);
    } catch (errGemini) {
      console.warn("[AI Service] Gemini indisponible :", errGemini.message);
    }

    try {
      return await callCohere(userPrompt);
    } catch (errCohere) {
      console.warn("[AI Service] Cohere indisponible :", errCohere.message);
    }
  }

  return programmaticFallback(nom, marque, categorie);
}

/**
 * Essaie d'améliorer la photo réelle via Gemini Image-to-Image si une clé Gemini valide le permet
 */
async function tryGeminiStudioEdit(imageData, { nom, marque, categorie, variation = 0 }) {
  const GEMINI_API_KEY = getGeminiKey();
  if (!GEMINI_API_KEY || !imageData?.base64) {
    return { url: null, engine: null, warning: "Clé GEMINI_API_KEY absente" };
  }

  const productLabel = `${nom || categorie || "product"}${marque && marque !== "Neutre" ? ` (${marque})` : ""}`;
  const stylePrompts = [
    `Keep the EXACT same product from this photo (${productLabel}) without altering its shape, logo, label text, or colors. Remove any cluttered or messy background and place the product centered on a clean, bright luxury white studio podium with crisp studio softbox lighting, subtle rim light, and realistic soft shadow underneath.`,
    `Keep the EXACT same product from this photo (${productLabel}) with 100% faithful details and text. Replace the background with an elegant warm cream travertine marble tabletop in a sunlit boutique studio, cinematic shallow depth of field, soft natural shadows, high-end commercial advertisement look.`,
    `Keep the EXACT same product from this photo (${productLabel}) untouched in shape, branding, and colors. Stage it on a sleek dark slate-obsidian cinematic studio pedestal with a soft glowing spotlight halo behind it, crisp highlights, and luxury flagship product photography lighting.`,
    `Keep the EXACT same product from this photo (${productLabel}) faithfully preserved. Place it on a clean cool silver-pearl seamless studio surface with soft reflective sheen, studio rim lighting, sharp clarity, and ultra-clean e-commerce packshot quality.`
  ];

  const prompt = stylePrompts[Math.abs(Number(variation) || 0) % stylePrompts.length];
  const models = ["gemini-2.5-flash-image", "gemini-3.1-flash-image", "gemini-3-pro-image"];
  let lastWarning = "Gemini image indisponible";

  for (const model of models) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_API_KEY}`;
      const res = await fetchWithTimeout(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{
            parts: [
              { text: prompt },
              { inlineData: { mimeType: imageData.mimeType, data: imageData.base64 } }
            ]
          }],
          generationConfig: {
            responseModalities: ["IMAGE", "TEXT"]
          }
        })
      }, 12000);

      if (!res.ok) {
        const errTxt = await res.text().catch(() => "");
        if (res.status === 429) {
          lastWarning = "Quota Gemini Image épuisé (activez la facturation sur aistudio.google.com pour les modèles Gemini Image).";
          console.warn("[AI Studio Gemini 429]:", errTxt.slice(0, 180));
          break;
        }
        lastWarning = `Gemini ${model} HTTP ${res.status}`;
        console.warn("[AI Studio Gemini]:", lastWarning, errTxt.slice(0, 180));
        continue;
      }

      const data = await res.json();
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const imgPart = parts.find(p => p.inlineData && p.inlineData.data);
      if (imgPart) {
        const outBuf = Buffer.from(imgPart.inlineData.data, "base64");
        const cleanJpeg = await sharp(outBuf)
          .resize(1000, 1000, { fit: "contain", background: { r: 255, g: 255, b: 255, alpha: 1 } })
          .jpeg({ quality: 92 })
          .toBuffer();
        return {
          url: `data:image/jpeg;base64,${cleanJpeg.toString("base64")}`,
          engine: `Gemini Studio (${model})`,
          warning: null
        };
      }
    } catch (e) {
      lastWarning = e.message;
    }
  }
  return { url: null, engine: null, warning: lastWarning };
}

/**
 * Détecte précisément le rectangle englobant du produit réel (en excluant mains, doigts, table, comptoir)
 * via Gemini 3 Vision -> bascule automatique sur Cohere Vision si Gemini est indisponible.
 */
async function detectProductRegionWithVision(imageData) {
  if (!imageData?.base64) return null;

  const regionPrompt = `Analyze this product photo. Return ONLY a strict JSON object identifying ONLY the main commercial product (or its retail package) and EXCLUDING any human hand, fingers, arm, counter, desk, or room background:
{"box_2d":[ymin,xmin,ymax,xmax],"product_color":"light|dark|mixed","has_hand":true|false}
Coordinates must be integers from 0 to 1000.`;

  const GEMINI_API_KEY = getGeminiKey();
  if (GEMINI_API_KEY) {
    for (const model of ["gemini-3-flash-preview", "gemini-3.5-flash-lite"]) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_API_KEY}`;
        const res = await fetchWithTimeout(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{
              parts: [
                { text: regionPrompt },
                { inlineData: { mimeType: imageData.mimeType, data: imageData.base64 } }
              ]
            }],
            generationConfig: { temperature: 0.1, maxOutputTokens: 250 }
          })
        }, 8000);
        if (res.ok) {
          const d = await res.json();
          const txt = d?.candidates?.[0]?.content?.parts?.[0]?.text;
          const parsed = cleanAndParseJson(txt);
          if (parsed && Array.isArray(parsed.box_2d) && parsed.box_2d.length === 4) {
            return { ...parsed, visionProvider: `Gemini Vision (${model})` };
          }
        }
      } catch (e) {}
    }
  }

  const COHERE_API_KEY = getCohereKey();
  if (COHERE_API_KEY) {
    for (const model of ["command-a-vision-07-2025", "c4ai-aya-vision-32b"]) {
      try {
        const res = await fetchWithTimeout("https://api.cohere.com/v2/chat", {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${COHERE_API_KEY}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            model,
            messages: [{
              role: "user",
              content: [
                { type: "text", text: regionPrompt },
                { type: "image_url", image_url: { url: `data:${imageData.mimeType};base64,${imageData.base64}` } }
              ]
            }],
            temperature: 0.1,
            max_tokens: 250
          })
        }, 12000);
        if (res.ok) {
          const d = await res.json();
          const txt = d?.message?.content?.[0]?.text;
          const parsed = cleanAndParseJson(txt);
          if (parsed && Array.isArray(parsed.box_2d) && parsed.box_2d.length === 4) {
            return { ...parsed, visionProvider: `Cohere Vision (${model})` };
          }
        }
      } catch (e) {}
    }
  }

  return null;
}

/**
 * Amélioration locale Studio Cinématique via Sharp + Vision :
 * 1. Recadre automatiquement sur le produit exact détecté par Vision (supprime mains, doigts, comptoir, mur).
 * 2. Nettoie les résidus de peau ou d'ombre sur la bordure externe avec adoucissement des contours.
 * 3. Place le produit réel nettoyé et sublimé sur un podium studio cinématique avec ombre réaliste.
 */
async function enhancePhotoCinematicStudio(rawBuffer, variation = 0, visionRegion = null) {
  const SIZE = 1000;
  const styleIdx = Math.abs(Number(variation) || 0) % 4;

  // Normaliser orientation & dimensions d'origine
  const rotatedBuf = await sharp(rawBuffer).rotate().toBuffer();
  const baseMeta = await sharp(rotatedBuf).metadata();
  const origW = baseMeta.width || 800;
  const origH = baseMeta.height || 800;

  let workingBuf = rotatedBuf;
  let croppedByVision = false;

  if (visionRegion && Array.isArray(visionRegion.box_2d) && visionRegion.box_2d.length === 4) {
    const [ymin, xmin, ymax, xmax] = visionRegion.box_2d.map(Number);
    if (
      Number.isFinite(ymin) && Number.isFinite(xmin) &&
      Number.isFinite(ymax) && Number.isFinite(xmax) &&
      ymax > ymin + 80 && xmax > xmin + 80 &&
      ymin >= 0 && xmin >= 0 && ymax <= 1000 && xmax <= 1000
    ) {
      const boxAreaRatio = ((ymax - ymin) * (xmax - xmin)) / 1000000;
      if (boxAreaRatio < 0.94 && boxAreaRatio > 0.04) {
        const left = Math.max(0, Math.round((xmin / 1000) * origW));
        const top = Math.max(0, Math.round((ymin / 1000) * origH));
        const width = Math.min(origW - left, Math.max(20, Math.round(((xmax - xmin) / 1000) * origW)));
        const height = Math.min(origH - top, Math.max(20, Math.round(((ymax - ymin) / 1000) * origH)));
        workingBuf = await sharp(rotatedBuf).extract({ left, top, width, height }).toBuffer();
        croppedByVision = true;
      }
    }
  }

  const { data: srcRaw, info } = await sharp(workingBuf)
    .resize(740, 740, { fit: "inside", withoutEnlargement: false })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const w = info.width;
  const h = info.height;
  const totalPx = w * h;
  let productLayerBuffer = null;

  if (croppedByVision && totalPx > 0) {
    // Nettoyer uniquement la frange externe (6% du bord) des traces de peau/doigts et d'ombre sombre
    const outRaw = Buffer.from(srcRaw);
    const edgeMarginX = Math.max(6, Math.round(w * 0.065));
    const edgeMarginY = Math.max(5, Math.round(h * 0.05));
    const visited = new Uint8Array(totalPx);
    const bgMask = new Uint8Array(totalPx);
    const q = new Int32Array(totalPx);
    let qh = 0, qt = 0;

    const prodColor = String(visionRegion?.product_color || "mixed").toLowerCase();
    const isExtraneousBorderPixel = (idx) => {
      const r = outRaw[idx], g = outRaw[idx + 1], b = outRaw[idx + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const isSkin = r > 70 && r > g + 10 && r > b + 16;
      const isDarkShadowBg = prodColor !== "dark" && lum < 98 && (Math.max(r, g, b) - Math.min(r, g, b) < 42);
      return isSkin || isDarkShadowBg;
    };

    const enq = (p) => {
      if (visited[p]) return;
      if (isExtraneousBorderPixel(p * 4)) {
        visited[p] = 1;
        bgMask[p] = 1;
        q[qt++] = p;
      }
    };

    for (let x = 0; x < w; x++) { enq(x); enq((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { enq(y * w); enq(y * w + (w - 1)); }

    while (qh < qt) {
      const p = q[qh++];
      const cx = p % w, cy = Math.floor(p / w);
      const nbs = [
        cx > 0 ? p - 1 : -1,
        cx < w - 1 ? p + 1 : -1,
        cy > 0 ? p - w : -1,
        cy < h - 1 ? p + w : -1
      ];
      for (const np of nbs) {
        if (np < 0 || visited[np]) continue;
        const nx = np % w, ny = Math.floor(np / w);
        if (nx >= edgeMarginX && nx < w - edgeMarginX && ny >= edgeMarginY && ny < h - edgeMarginY) continue;
        enq(np);
      }
    }

    // Supprimer les micro-îlots sombres isolés dans la zone externe + adoucir les bords
    if (qt / totalPx < 0.35) {
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const p = y * w + x;
          if (bgMask[p]) {
            outRaw[p * 4 + 3] = 0;
          } else {
            let bgN = 0;
            if (bgMask[p - 1]) bgN++;
            if (bgMask[p + 1]) bgN++;
            if (bgMask[p - w]) bgN++;
            if (bgMask[p + w]) bgN++;
            if (bgN >= 3) {
              bgMask[p] = 1;
              outRaw[p * 4 + 3] = 0;
            } else if (bgN === 2) {
              outRaw[p * 4 + 3] = 135;
            } else if (bgN === 1) {
              outRaw[p * 4 + 3] = 210;
            }
          }
        }
      }
      for (let x = 0; x < w; x++) {
        if (bgMask[x]) outRaw[x * 4 + 3] = 0;
        const bp = (h - 1) * w + x;
        if (bgMask[bp]) outRaw[bp * 4 + 3] = 0;
      }
      for (let y = 0; y < h; y++) {
        if (bgMask[y * w]) outRaw[(y * w) * 4 + 3] = 0;
        const rp = y * w + (w - 1);
        if (bgMask[rp]) outRaw[rp * 4 + 3] = 0;
      }
    }

    const cleanedPng = await sharp(outRaw, { raw: { width: w, height: h, channels: 4 } })
      .modulate({ brightness: 1.07, saturation: 1.1 })
      .sharpen({ sigma: 1.2, m1: 0.7, m2: 1.6 })
      .png()
      .toBuffer();

    const maskSvg = Buffer.from(
      `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg"><rect x="0" y="0" width="${w}" height="${h}" rx="20" ry="20" fill="#ffffff"/></svg>`
    );

    productLayerBuffer = await sharp(cleanedPng)
      .composite([{ input: maskSvg, blend: "dest-in" }])
      .png()
      .toBuffer();
  } else {
    // Photo plein cadre sans main autour : détourage de fond uniforme par flood-fill si bordure homogène
    const borderSamples = [];
    const margin = Math.min(4, Math.floor(Math.min(w, h) / 10));
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (x < margin || x >= w - margin || y < margin || y >= h - margin) {
          const idx = (y * w + x) * 4;
          borderSamples.push([srcRaw[idx], srcRaw[idx + 1], srcRaw[idx + 2]]);
        }
      }
    }

    let meanR = 255, meanG = 255, meanB = 255;
    for (const [r, g, b] of borderSamples) {
      meanR += r; meanG += g; meanB += b;
    }
    const nSamples = Math.max(1, borderSamples.length);
    meanR /= nSamples; meanG /= nSamples; meanB /= nSamples;

    let varianceSum = 0;
    for (const [r, g, b] of borderSamples) {
      const dr = r - meanR, dg = g - meanG, db = b - meanB;
      varianceSum += dr * dr + dg * dg + db * db;
    }
    const stdDev = Math.sqrt(varianceSum / nSamples);

    if (stdDev <= 52 && totalPx > 0) {
      const visited = new Uint8Array(totalPx);
      const bgMask = new Uint8Array(totalPx);
      const queue = new Int32Array(totalPx);
      let qHead = 0, qTail = 0;

      const maxGlobalDist = Math.max(36, Math.min(68, stdDev * 1.65 + 24));
      const maxStepDist = 26;

      const colorDistToMean = (idx) => {
        const dr = srcRaw[idx] - meanR;
        const dg = srcRaw[idx + 1] - meanG;
        const db = srcRaw[idx + 2] - meanB;
        return Math.sqrt(dr * dr + dg * dg + db * db);
      };

      const enqueue = (p) => {
        if (visited[p]) return;
        if (colorDistToMean(p * 4) <= maxGlobalDist) {
          visited[p] = 1;
          bgMask[p] = 1;
          queue[qTail++] = p;
        }
      };

      for (let x = 0; x < w; x++) { enqueue(x); enqueue((h - 1) * w + x); }
      for (let y = 0; y < h; y++) { enqueue(y * w); enqueue(y * w + (w - 1)); }

      while (qHead < qTail) {
        const cur = queue[qHead++];
        const curIdx = cur * 4;
        const cx = cur % w, cy = Math.floor(cur / w);

        for (let d = 0; d < 4; d++) {
          const nx = d === 0 ? cx - 1 : d === 1 ? cx + 1 : cx;
          const ny = d === 2 ? cy - 1 : d === 3 ? cy + 1 : cy;
          if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
          const np = ny * w + nx;
          if (visited[np]) continue;
          visited[np] = 1;

          const nIdx = np * 4;
          const distMean = colorDistToMean(nIdx);
          const stepDr = srcRaw[nIdx] - srcRaw[curIdx];
          const stepDg = srcRaw[nIdx + 1] - srcRaw[curIdx + 1];
          const stepDb = srcRaw[nIdx + 2] - srcRaw[curIdx + 2];
          const distStep = Math.sqrt(stepDr * stepDr + stepDg * stepDg + stepDb * stepDb);

          if (distMean <= maxGlobalDist && distStep <= maxStepDist) {
            bgMask[np] = 1;
            queue[qTail++] = np;
          }
        }
      }

      const removedRatio = qTail / totalPx;
      if (removedRatio >= 0.08 && removedRatio <= 0.88) {
        const outRaw = Buffer.from(srcRaw);
        for (let y = 1; y < h - 1; y++) {
          for (let x = 1; x < w - 1; x++) {
            const p = y * w + x;
            if (bgMask[p]) {
              outRaw[p * 4 + 3] = 0;
            } else {
              let bgNeighbors = 0;
              if (bgMask[p - 1]) bgNeighbors++;
              if (bgMask[p + 1]) bgNeighbors++;
              if (bgMask[p - w]) bgNeighbors++;
              if (bgMask[p + w]) bgNeighbors++;
              if (bgNeighbors > 0) {
                outRaw[p * 4 + 3] = bgNeighbors >= 3 ? 90 : bgNeighbors === 2 ? 170 : 225;
              }
            }
          }
        }
        for (let x = 0; x < w; x++) {
          if (bgMask[x]) outRaw[x * 4 + 3] = 0;
          const bp = (h - 1) * w + x;
          if (bgMask[bp]) outRaw[bp * 4 + 3] = 0;
        }
        for (let y = 0; y < h; y++) {
          if (bgMask[y * w]) outRaw[(y * w) * 4 + 3] = 0;
          const rp = y * w + (w - 1);
          if (bgMask[rp]) outRaw[rp * 4 + 3] = 0;
        }

        productLayerBuffer = await sharp(outRaw, { raw: { width: w, height: h, channels: 4 } })
          .resize(760, 760, { fit: "inside", withoutEnlargement: false })
          .modulate({ brightness: 1.06, saturation: 1.12 })
          .sharpen({ sigma: 1.2, m1: 0.7, m2: 1.5 })
          .png()
          .toBuffer();
      }
    }

    if (!productLayerBuffer) {
      const enhancedPhoto = await sharp(workingBuf)
        .resize(800, 800, { fit: "inside", withoutEnlargement: false })
        .modulate({ brightness: 1.07, saturation: 1.14 })
        .sharpen({ sigma: 1.25, m1: 0.7, m2: 1.6 })
        .png()
        .toBuffer({ resolveWithObject: true });

      const pw = enhancedPhoto.info.width;
      const ph = enhancedPhoto.info.height;
      const maskSvg = Buffer.from(
        `<svg width="${pw}" height="${ph}" xmlns="http://www.w3.org/2000/svg"><rect x="0" y="0" width="${pw}" height="${ph}" rx="24" ry="24" fill="#ffffff"/></svg>`
      );

      productLayerBuffer = await sharp(enhancedPhoto.data)
        .ensureAlpha()
        .composite([{ input: maskSvg, blend: "dest-in" }])
        .png()
        .toBuffer();
    }
  }

  const pMeta = await sharp(productLayerBuffer).metadata();
  const pw = pMeta.width || 700;
  const ph = pMeta.height || 700;
  const shadowWidth = Math.round(Math.min(780, pw * 0.9));
  const shadowY = Math.min(SIZE - 64, Math.round(SIZE / 2 + ph / 2 - 6));
  const floorY = Math.max(Math.round(SIZE * 0.62), shadowY - 38);

  const themes = [
    {
      name: "Studio Blanc Nacré",
      bgTop: "#FFFFFF",
      bgMid: "#F1F5F9",
      bgEdge: "#CBD5E1",
      floorTop: "#FFFFFF",
      floorBot: "#E2E8F0",
      halo: "rgba(255,255,255,0.95)",
      shadowAlpha: "0.30"
    },
    {
      name: "Marbre Crème Luxe",
      bgTop: "#FFFDF9",
      bgMid: "#F6EFE4",
      bgEdge: "#DFD1BE",
      floorTop: "#FBF7F0",
      floorBot: "#E7DAC7",
      halo: "rgba(255,251,235,0.9)",
      shadowAlpha: "0.28"
    },
    {
      name: "Cinématique Sombre Luxe",
      bgTop: "#334155",
      bgMid: "#1E293B",
      bgEdge: "#090E1A",
      floorTop: "#1E293B",
      floorBot: "#0B1120",
      halo: "rgba(255,255,255,0.22)",
      shadowAlpha: "0.55"
    },
    {
      name: "Studio Argent & Ciel",
      bgTop: "#FFFFFF",
      bgMid: "#EFF6FF",
      bgEdge: "#BFDBFE",
      floorTop: "#F8FAFC",
      floorBot: "#DBEAFE",
      halo: "rgba(255,255,255,0.9)",
      shadowAlpha: "0.26"
    }
  ];
  const theme = themes[styleIdx];

  const studioSvg = Buffer.from(`
    <svg width="${SIZE}" height="${SIZE}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="studioBg" cx="50%" cy="38%" r="72%">
          <stop offset="0%" stop-color="${theme.bgTop}" />
          <stop offset="60%" stop-color="${theme.bgMid}" />
          <stop offset="100%" stop-color="${theme.bgEdge}" />
        </radialGradient>
        <linearGradient id="floorGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="${theme.floorTop}" stop-opacity="0.90" />
          <stop offset="100%" stop-color="${theme.floorBot}" stop-opacity="0.98" />
        </linearGradient>
        <radialGradient id="backHalo" cx="50%" cy="48%" r="44%">
          <stop offset="0%" stop-color="${theme.halo}" />
          <stop offset="100%" stop-color="rgba(255,255,255,0)" />
        </radialGradient>
        <radialGradient id="groundShadow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="rgba(15, 23, 42, ${theme.shadowAlpha})" />
          <stop offset="52%" stop-color="rgba(15, 23, 42, 0.12)" />
          <stop offset="100%" stop-color="rgba(15, 23, 42, 0)" />
        </radialGradient>
      </defs>
      <rect width="${SIZE}" height="${SIZE}" fill="url(#studioBg)" />
      <rect x="0" y="${floorY}" width="${SIZE}" height="${SIZE - floorY}" fill="url(#floorGrad)" />
      <circle cx="${SIZE / 2}" cy="${Math.round(SIZE * 0.46)}" r="360" fill="url(#backHalo)" />
      <ellipse cx="${SIZE / 2}" cy="${shadowY}" rx="${Math.round(shadowWidth / 2)}" ry="28" fill="url(#groundShadow)" />
    </svg>
  `);

  const finalJpeg = await sharp(studioSvg)
    .composite([{ input: productLayerBuffer, gravity: "center" }])
    .jpeg({ quality: 92, mozjpeg: true })
    .toBuffer();

  return {
    url: `data:image/jpeg;base64,${finalJpeg.toString("base64")}`,
    engine: `Studio Cinématique IA · ${theme.name}`
  };
}

/**
 * Améliore la photo réelle fournie en rendu Studio Cinématique (Gemini Image -> Détourage Vision Gemini/Cohere + Sharp Studio)
 */
async function enhanceProductPhotoToStudio({ photoUrl, nom, marque, categorie, studioImagePrompt, slot = "principale", variation = 0 }) {
  if (photoUrl) {
    const imageData = await parseImageData(photoUrl);
    if (imageData && imageData.rawBuffer) {
      // 1. Tenter retouche générative Gemini Image (si quota/facturation active)
      const geminiResult = await tryGeminiStudioEdit(imageData, { nom, marque, categorie, variation });
      if (geminiResult && geminiResult.url) {
        return geminiResult;
      }

      // 2. Détourage intelligent guidé par Vision (Gemini Vision -> Cohere Vision) + rendu Studio Cinématique
      try {
        const visionRegion = await detectProductRegionWithVision(imageData);
        const sharpRes = await enhancePhotoCinematicStudio(imageData.rawBuffer, variation, visionRegion);
        return {
          url: sharpRes.url,
          engine: sharpRes.engine,
          warning: null
        };
      } catch (err) {
        console.warn("[AI Photo Studio] Échec traitement Studio:", err.message);
      }
    }
  }

  // 3. Sans photo source : génération Flux + recadrage propre sans filigrane
  const genUrl = await generateCleanStudioFromPrompt({ nom, marque, categorie, studioImagePrompt, slot, variation });
  return {
    url: genUrl,
    engine: "Studio IA Génératif",
    warning: null
  };
}

async function generateCleanStudioFromPrompt({ nom, marque, categorie, studioImagePrompt, slot = "principale", variation = 0 }) {
  const rawUrl = generateStudioPhotoUrl({ nom, marque, categorie, studioImagePrompt, slot, variation });
  try {
    const r = await fetchWithTimeout(rawUrl, {}, 18000);
    if (r.ok && (r.headers.get("content-type") || "").includes("image")) {
      const buf = Buffer.from(await r.arrayBuffer());
      const meta = await sharp(buf).metadata();
      const w = meta.width || 900;
      const h = meta.height || 900;
      // Retirer la bande inférieure (6%) pour supprimer tout filigrane éventuel
      const cropH = Math.max(100, Math.round(h * 0.93));
      const cleanBuf = await sharp(buf)
        .extract({ left: 0, top: 0, width: w, height: cropH })
        .resize(1000, 1000, { fit: "cover" })
        .jpeg({ quality: 92 })
        .toBuffer();
      return `data:image/jpeg;base64,${cleanBuf.toString("base64")}`;
    }
  } catch (e) {}
  return rawUrl;
}

/**
 * Génération d'une image via Pollinations Flux uniquement lorsqu'aucune photo réelle n'a été uploadée
 */
function generateStudioPhotoUrl({ nom, marque, categorie, studioImagePrompt, slot = "principale", variation = 0 }) {
  const subject = (studioImagePrompt && studioImagePrompt.length > 10)
    ? studioImagePrompt.slice(0, 180)
    : `${nom || categorie || "product"} ${marque && marque !== "Neutre" ? marque : ""}`.trim();

  const angles = [
    "front commercial product packshot on pure white studio podium",
    "45 degree editorial product shot on luxury warm cream marble surface",
    "dramatic dark obsidian studio spotlight product photography",
    "minimalist silver pearl studio backdrop product photo with soft reflection"
  ];
  const angle = slot === "secondaire"
    ? "45 degree isometric perspective angle"
    : angles[Math.abs(Number(variation) || 0) % angles.length];

  const fullPrompt = `commercial product advertising photography of ${subject}, ${angle}, soft studio lighting, sharp focus, 8k resolution, centered, no watermark`;
  const cleanPrompt = encodeURIComponent(fullPrompt.replace(/[^a-zA-Z0-9 ,.-]/g, "").slice(0, 300));
  const seed = Math.floor(Math.random() * 900000) + 1000 + (Number(variation) || 0);
  return `https://image.pollinations.ai/prompt/${cleanPrompt}?width=900&height=900&nologo=true&model=flux&seed=${seed}`;
}

module.exports = {
  generateProductDetails,
  generateStudioPhotoUrl,
  enhanceProductPhotoToStudio,
  callGroq,
  callGemini,
  callCohere
};
