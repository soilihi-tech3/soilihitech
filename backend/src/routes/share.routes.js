const express = require("express");
const path = require("path");
const fs = require("fs");
const sharp = require("sharp");
const { Op } = require("sequelize");
const { Product, Boutique, Category, Marque } = require("../models");

const router = express.Router();

function parseJsonArray(val) {
  if (!val) return [];
  if (Array.isArray(val)) return val;
  if (typeof val === "string") {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }
  return [];
}

function collectProductImages(product) {
  const images = [];
  const pushUnique = (url) => {
    if (url && typeof url === "string" && url.trim() && !images.includes(url.trim())) {
      images.push(url.trim());
    }
  };
  pushUnique(product.imageUrl);
  pushUnique(product.imageUrl2);
  parseJsonArray(product.images).forEach(pushUnique);
  parseJsonArray(product.couleurs).forEach((c) => pushUnique(c?.imageUrl));
  parseJsonArray(product.senteurs).forEach((s) => pushUnique(s?.imageUrl));
  return images;
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatPriceSimple(amount, devise) {
  const n = Math.round(Number(amount || 0));
  const formatted = n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${formatted} ${devise || "KMF"}`;
}

function getBaseUrl(req) {
  const protoHeader = (req.headers["x-forwarded-proto"] || req.protocol || "https").split(",")[0].trim();
  const host = (req.headers["x-forwarded-host"] || req.get("host") || "economestore.com").split(",")[0].trim();
  const proto = host.includes("localhost") || host.includes("127.0.0.1") ? "http" : protoHeader;
  return `${proto}://${host}`;
}

async function resolveImageBuffer(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();

  // 1. Base64 Data URL
  if (trimmed.startsWith("data:image/")) {
    const commaIdx = trimmed.indexOf(",");
    if (commaIdx !== -1) {
      const base64Part = trimmed.slice(commaIdx + 1);
      return Buffer.from(base64Part, "base64");
    }
  }

  // 2. Local /uploads/... path
  if (trimmed.startsWith("/uploads/")) {
    const filename = path.basename(trimmed.split("?")[0]);
    const localPath = path.join(__dirname, "../../uploads", filename);
    if (fs.existsSync(localPath)) {
      return fs.readFileSync(localPath);
    }
  }

  // 3. Remote http(s):// image URL
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    const resp = await fetch(trimmed, { signal: AbortSignal.timeout(5000) });
    if (resp.ok) {
      const ab = await resp.arrayBuffer();
      return Buffer.from(ab);
    }
  }

  return null;
}

/**
 * GET /api/share/product/:id/image
 * Sert une image JPEG normalisée (1000x1000) pour aperçu Open Graph WhatsApp & partage mobile same-origin
 */
router.get("/product/:id/image", async (req, res) => {
  try {
    const product = await Product.findByPk(req.params.id);
    if (!product) return res.status(404).end();

    const boutique = req.boutique || (await Boutique.findByPk(product.boutiqueId));
    const images = collectProductImages(product);
    const idx = Math.max(0, parseInt(req.query.img, 10) || 0);
    const chosenUrl = images[idx] || images[0] || boutique?.logoUrl || null;

    if (chosenUrl) {
      try {
        const rawBuf = await resolveImageBuffer(chosenUrl);
        if (rawBuf && rawBuf.length > 0) {
          const jpegBuf = await sharp(rawBuf)
            .rotate()
            .resize(1000, 1000, {
              fit: "contain",
              background: { r: 255, g: 255, b: 255, alpha: 1 }
            })
            .jpeg({ quality: 86, mozjpeg: true })
            .toBuffer();

          res.setHeader("Content-Type", "image/jpeg");
          res.setHeader("Cache-Control", "public, max-age=86400");
          return res.send(jpegBuf);
        }
      } catch (imgErr) {
        if (chosenUrl.startsWith("http://") || chosenUrl.startsWith("https://")) {
          return res.redirect(302, chosenUrl);
        }
      }
    }

    // Fallback image si aucune photo valide
    const fallbackBuf = await sharp({
      create: {
        width: 800,
        height: 800,
        channels: 4,
        background: { r: 22, g: 52, b: 36, alpha: 1 }
      }
    })
      .jpeg({ quality: 85 })
      .toBuffer();

    res.setHeader("Content-Type", "image/jpeg");
    res.setHeader("Cache-Control", "public, max-age=3600");
    return res.send(fallbackBuf);
  } catch (err) {
    console.error("[SHARE IMAGE ERROR]:", err.message);
    return res.status(500).end();
  }
});

/**
 * GET /api/share/product/:id
 * Sert les balises Open Graph (photo, nom, prix, description) pour WhatsApp / réseaux sociaux
 * et redirige les visiteurs humains vers la fiche produit /produit/:id
 */
router.get("/product/:id", async (req, res) => {
  try {
    const product = await Product.findOne({
      where: {
        id: req.params.id,
        masquerSurSite: { [Op.ne]: true }
      },
      include: [
        { model: Category, required: false },
        { model: Marque, as: "marque", attributes: ["id", "nom"], required: false }
      ]
    });

    const baseUrl = getBaseUrl(req);

    if (!product) {
      return res.redirect(302, `${baseUrl}/catalogue`);
    }

    const boutique = req.boutique || (await Boutique.findByPk(product.boutiqueId));
    const boutiqueName = boutique?.nom || "Econome Store";
    const requestedDevise = (req.query.devise || boutique?.devise || "KMF").toUpperCase();
    const isSenegal = requestedDevise === "FCFA" || requestedDevise === "XOF";
    const displayDevise = isSenegal ? "FCFA" : (requestedDevise || "KMF");

    const regularPrice = isSenegal && product.prixSenegal && Number(product.prixSenegal) > 0
      ? Number(product.prixSenegal)
      : Number(product.prix || 0);
    const promoPrice = isSenegal && product.prixPromoSenegal && Number(product.prixPromoSenegal) > 0
      ? Number(product.prixPromoSenegal)
      : (!isSenegal && product.enPromo && product.prixPromo ? Number(product.prixPromo) : null);

    const activePrice = promoPrice && promoPrice < regularPrice ? promoPrice : regularPrice;
    const priceText = formatPriceSimple(activePrice, displayDevise);

    const variantText = req.query.variant ? String(req.query.variant).trim() : "";
    const imgIdx = Math.max(0, parseInt(req.query.img, 10) || 0);

    const title = `${product.nom}${variantText ? ` (${variantText})` : ""} — ${priceText} | ${boutiqueName}`;

    const rawDesc = String(product.description || "").replace(/\s+/g, " ").trim();
    const stockNote = Number(product.stock || 0) > 0 ? "Disponible en stock" : "Sur commande";
    const defaultDesc = `${product.nom} à ${priceText} chez ${boutiqueName}. ${stockNote}${product.marque?.nom ? ` · Marque : ${product.marque.nom}` : ""}.`;
    const description = (rawDesc ? `${priceText} • ${rawDesc}` : defaultDesc).slice(0, 260);

    const ogImageUrl = `${baseUrl}/api/share/product/${product.id}/image?img=${imgIdx}`;
    const productUrl = `${baseUrl}/produit/${product.id}`;
    const shareUrl = `${baseUrl}/api/share/product/${product.id}?devise=${encodeURIComponent(displayDevise)}&img=${imgIdx}${variantText ? `&variant=${encodeURIComponent(variantText)}` : ""}`;

    const ua = String(req.headers["user-agent"] || "").toLowerCase();
    const isCrawler = /whatsapp|facebookexternalhit|facebot|twitterbot|telegrambot|slackbot|discordbot|linkedinbot|pinterest|googlebot|applebot|bot|crawler|spider/i.test(ua);

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=120");

    return res.send(`<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  <meta property="og:type" content="product" />
  <meta property="og:site_name" content="${escapeHtml(boutiqueName)}" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:url" content="${escapeHtml(shareUrl)}" />
  <meta property="og:image" content="${escapeHtml(ogImageUrl)}" />
  <meta property="og:image:secure_url" content="${escapeHtml(ogImageUrl)}" />
  <meta property="og:image:type" content="image/jpeg" />
  <meta property="og:image:width" content="1000" />
  <meta property="og:image:height" content="1000" />
  <meta property="og:image:alt" content="${escapeHtml(product.nom)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(title)}" />
  <meta name="twitter:description" content="${escapeHtml(description)}" />
  <meta name="twitter:image" content="${escapeHtml(ogImageUrl)}" />
  ${!isCrawler ? `<script>window.location.replace(${JSON.stringify(productUrl)});</script>` : ""}
</head>
<body style="font-family:system-ui,-apple-system,sans-serif;background:#F8FAFC;color:#0F172A;margin:0;padding:24px;display:flex;justify-content:center;align-items:center;min-height:100vh;">
  <div style="max-width:440px;width:100%;background:#fff;border-radius:18px;overflow:hidden;box-shadow:0 12px 32px rgba(15,23,42,.12);border:1px solid #E2E8F0;text-align:center;">
    <img src="${escapeHtml(ogImageUrl)}" alt="${escapeHtml(product.nom)}" style="width:100%;max-height:340px;object-fit:contain;background:#fff;display:block;" />
    <div style="padding:20px;">
      <div style="font-size:12px;font-weight:700;color:#64748B;text-transform:uppercase;margin-bottom:6px;">${escapeHtml(boutiqueName)}</div>
      <h1 style="font-size:20px;margin:0 0 8px;color:#0F172A;">${escapeHtml(product.nom)}</h1>
      <div style="font-size:20px;font-weight:800;color:#1E60D5;margin-bottom:10px;">${escapeHtml(priceText)}</div>
      <p style="font-size:14px;color:#475569;line-height:1.5;margin:0 0 18px;">${escapeHtml(description)}</p>
      <a href="${escapeHtml(productUrl)}" style="display:inline-block;background:#1E60D5;color:#fff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:12px;">Voir le produit dans la boutique</a>
    </div>
  </div>
</body>
</html>`);
  } catch (err) {
    console.error("[SHARE PAGE ERROR]:", err.message);
    return res.redirect(302, "/catalogue");
  }
});

module.exports = router;
