const { Boutique } = require('../models');
const { Op } = require('sequelize');

const MAIN_DOMAINS = ['easymarket.com', 'www.easymarket.com', 'localhost', '127.0.0.1', 'onrender.com'];
const RESERVED_SUBDOMAINS = new Set(['www', 'app', 'api', 'admin', 'mail', 'localhost', '127']);

/**
 * Normalise un nom de domaine / sous-domaine pour comparaison stricte
 * Ex: "https://www.SopeNabi.economestore.com:443/" -> "sopenabi.economestore.com"
 */
function normalizeDomain(raw) {
  if (!raw) return '';
  return String(raw)
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .split(':')[0]
    .replace(/^www\./, '')
    .trim();
}

/**
 * Middleware de résolution de boutique multi-tenant (Custom Domain, Subdomain, Header, or Fallback)
 */
async function resolveBoutique(req, res, next) {
  try {
    const customHeaderDomain = req.headers['x-boutique-domain']
      ? normalizeDomain(req.headers['x-boutique-domain'])
      : '';

    const rawHost = req.headers['x-forwarded-host'] || req.hostname || 'localhost';
    const hostname = normalizeDomain(String(rawHost).split(',')[0]);

    req.boutiqueSlug = req.headers['x-boutique-slug'] || req.headers['x-slug'] || req.query.slug || null;
    req.boutique = null;
    req.isCustomDomainResolved = false;

    // Candidats (header x-boutique-domain en priorité, puis Host HTTP)
    const rawCandidates = Array.from(new Set([customHeaderDomain, hostname].filter(Boolean)));

    // Exclure uniquement les domaines purement techniques (localhost, 127.0.0.1, onrender.com, easymarket)
    const externalDomains = rawCandidates.filter(
      (d) => !MAIN_DOMAINS.some((m) => d === m || d.endsWith(`.${m}`))
    );

    let boutique = null;

    // 1. Recherche STRICTE et EXACTE par domaine personnalisé / sous-domaine complet
    // IMPORTANT : ne JAMAIS utiliser LIKE '%domain%' sinon 'economestore.com' matcherait 'sousdomaine.economestore.com' !
    if (externalDomains.length > 0) {
      const boutiquesWithDomain = await Boutique.findAll({
        where: {
          customDomain: { [Op.ne]: null }
        },
        order: [['id', 'ASC']]
      });

      for (const candidateHost of externalDomains) {
        const matches = boutiquesWithDomain.filter((b) => {
          const bDomain = normalizeDomain(b.customDomain);
          return bDomain && bDomain === candidateHost;
        });
        if (matches.length > 0) {
          boutique = matches.find((b) => b.statut === 'active') || matches[0];
          req.isCustomDomainResolved = true;
          break;
        }
      }
    }

    // 2. Sinon, recherche par sous-domaine (uniquement s'il y a au moins 3 segments : ex. sope-nabi.economestore.com)
    // ou par en-tête/query slug explicite
    if (!boutique) {
      const potentialSlugs = [];
      let matchedViaSubdomain = false;

      if (req.boutiqueSlug && req.boutiqueSlug !== 'marche-vert') {
        potentialSlugs.push(String(req.boutiqueSlug).trim().toLowerCase());
      }

      for (const d of externalDomains) {
        const parts = d.split('.').filter(Boolean);
        // Un domaine racine type "economestore.com" (2 segments) NE DOIT PAS être traité comme un sous-domaine !
        if (parts.length >= 3) {
          const sub = parts[0];
          if (sub && !RESERVED_SUBDOMAINS.has(sub)) {
            potentialSlugs.push(sub);
            matchedViaSubdomain = true;
          }
        }
      }

      if (potentialSlugs.length > 0) {
        const foundBySlug = await Boutique.findAll({
          where: { slug: { [Op.in]: potentialSlugs } },
          order: [['id', 'ASC']]
        });
        if (foundBySlug.length > 0) {
          boutique = foundBySlug.find((b) => b.statut === 'active') || foundBySlug[0];
          if (matchedViaSubdomain) {
            req.isCustomDomainResolved = true;
          }
        }
      }
    }

    // 3. Fallback sur la boutique principale active par défaut (ID #1) si aucune résolution spécifique
    if (!boutique) {
      boutique = await Boutique.findOne({ where: { statut: 'active' }, order: [['id', 'ASC']] });
    }

    if (!boutique) {
      boutique = await Boutique.findOne({ order: [['id', 'ASC']] });
    }

    if (boutique) {
      req.boutique = boutique;
      req.boutiqueSlug = boutique.slug;
      res.locals.boutique = boutique;
    }

    next();
  } catch (err) {
    next(err);
  }
}

module.exports = resolveBoutique;
module.exports.normalizeDomain = normalizeDomain;
