import { SkeletonTableRows } from "../../components/Skeleton.jsx";
import { toast } from "react-hot-toast";
import React, { useEffect, useState } from "react";
import { UserCheck, Edit, Trash2, Ban, CheckCircle, Search, UserPlus, Key, Mail, Phone, Calendar, AlertCircle, X, ShieldCheck, Megaphone, Send, Bell, Sparkles, MessageCircle } from "lucide-react";
import api from "../../api";
import TablePagination from "../../components/TablePagination";
import { useCart } from "../../context/CartContext.jsx";
import { useAuth } from "../../context/AuthContext.jsx";
import { normalizeWhatsAppPhone } from "../../utils/whatsappPhone.js";

export default function AdminClients() {
  const { showToast } = useCart();
  const { boutique } = useAuth();
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterStatut, setFilterStatut] = useState("all");

  const [modalType, setModalType] = useState(null); // 'create' | 'edit' | 'password' | 'broadcast' | null
  const [selectedClient, setSelectedClient] = useState(null);
  const [form, setForm] = useState({ nom: "", email: "", telephone: "", motDePasse: "", statut: "actif" });
  const [erreur, setErreur] = useState("");
  const [succes, setSucces] = useState("");

  const CAMPAIGN_TEMPLATES = [
    {
      id: "new_product",
      label: "Nouveau Produit",
      badge: "NOUVEAUTÉ",
      subject: "Nouveauté disponible chez Econome Store !",
      title: "Découvrez notre tout dernier arrivage",
      message: "Bonne nouvelle ! De nouveaux produits viennent tout juste d'arriver en boutique.\n\nVenez les découvrir en avant-première avant rupture de stock !",
      ctaText: "Voir les nouveautés",
      ctaUrl: "/catalogue"
    },
    {
      id: "promo",
      label: "Promotion / Soldes",
      badge: "OFFRE SPÉCIALE",
      subject: "Offre spéciale : Profitez de nos promotions exclusives !",
      title: "Promotions exceptionnelles à ne pas manquer",
      message: "Profitez dès maintenant de réductions exclusives sur une sélection d'articles de notre boutique.\n\nOffre valable pour une durée limitée !",
      ctaText: "Profiter de la promo",
      ctaUrl: "/catalogue"
    },
    {
      id: "black_friday",
      label: "Black Friday",
      badge: "BLACK FRIDAY",
      subject: "BLACK FRIDAY : Des prix cassés sur toute la boutique !",
      title: "C'est le Black Friday chez Econome Store !",
      message: "Les offres Black Friday sont officiellement lancées ! Des remises exceptionnelles vous attendent sur nos meilleurs articles.\n\nQuantités limitées, commandez vite !",
      ctaText: "Voir les offres Black Friday",
      ctaUrl: "/catalogue"
    },
    {
      id: "update",
      label: "Annonce / Mise à jour",
      badge: "INFORMATION",
      subject: "Information importante de votre boutique Econome Store",
      title: "Une annonce importante pour vous",
      message: "Nous souhaitons vous informer d'une nouveauté concernant nos services et notre boutique.\n\nMerci pour votre fidélité et votre confiance !",
      ctaText: "Visiter la boutique",
      ctaUrl: "/"
    }
  ];

  const [broadcastForm, setBroadcastForm] = useState({
    badge: "OFFRE SPÉCIALE",
    subject: "",
    title: "",
    message: "",
    ctaText: "Découvrir maintenant",
    ctaUrl: "/catalogue",
    imageUrl: "",
    sendInAppNotification: true
  });
  const [broadcastSending, setBroadcastSending] = useState(false);
  const [broadcastResult, setBroadcastResult] = useState(null);
  const [selectedWhatsAppClientId, setSelectedWhatsAppClientId] = useState("");

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  function loadClients() {
    setLoading(true);
    api.get("/admin/clients")
      .then((res) => setClients(res.data || []))
      .catch((err) => console.error("Erreur de chargement des clients:", err))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    loadClients();
  }, []);

  function openBroadcastModal() {
    setErreur("");
    setSucces("");
    setBroadcastResult(null);
    const tpl = CAMPAIGN_TEMPLATES[0];
    setBroadcastForm({
      badge: tpl.badge,
      subject: tpl.subject,
      title: tpl.title,
      message: tpl.message,
      ctaText: tpl.ctaText,
      ctaUrl: tpl.ctaUrl,
      imageUrl: "",
      sendInAppNotification: true
    });
    setModalType("broadcast");
  }

  function applyTemplate(tpl) {
    setBroadcastForm((prev) => ({
      ...prev,
      badge: tpl.badge,
      subject: tpl.subject,
      title: tpl.title,
      message: tpl.message,
      ctaText: tpl.ctaText,
      ctaUrl: tpl.ctaUrl
    }));
  }

  const activeClients = clients.filter((c) => c.statut === "actif");
  const eligibleEmailClients = activeClients.filter((c) => {
    const em = String(c.email || "").trim().toLowerCase();
    return em.includes("@") && em.includes(".") && !em.endsWith(".local");
  });
  const eligibleWhatsAppClients = activeClients.filter(
    (c) => !!normalizeWhatsAppPhone(c.telephone, boutique)
  );

  function buildWhatsAppCampaignMessage(clientObj) {
    const clientName = clientObj?.nom ? ` ${clientObj.nom.trim()}` : "";
    const boutiqueNom = boutique?.nom || "Econome Store";
    const headline = (broadcastForm.title || broadcastForm.subject || "").trim();
    const body = (broadcastForm.message || "").trim();
    const rawLink = (broadcastForm.ctaUrl || "/").trim();
    const fullLink = rawLink.startsWith("http")
      ? rawLink
      : `${window.location.origin}${rawLink.startsWith("/") ? rawLink : `/${rawLink}`}`;
    const badgeLine = broadcastForm.badge ? `[${broadcastForm.badge}] ` : "";

    return `Bonjour${clientName},\n\n${badgeLine}*${headline}*\n\n${body}\n\n🔗 ${broadcastForm.ctaText || "Découvrir"} : ${fullLink}\n\n— ${boutiqueNom}`;
  }

  function sendClientWhatsApp(clientObj, customMessage = null) {
    const cleanPhone = normalizeWhatsAppPhone(clientObj?.telephone, boutique);
    if (!cleanPhone) {
      toast.error("Ce client n'a pas de numéro de téléphone valide pour WhatsApp.");
      return;
    }
    const text = customMessage || `Bonjour${clientObj?.nom ? ` ${clientObj.nom.trim()}` : ""}, merci de votre confiance chez ${boutique?.nom || "Econome Store"} !`;
    window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
  }

  async function handleBroadcastSubmit(e) {
    e.preventDefault();
    setErreur("");
    setSucces("");
    setBroadcastResult(null);

    if (!broadcastForm.subject.trim() || !broadcastForm.message.trim()) {
      setErreur("Veuillez renseigner l'objet et le message de votre annonce.");
      return;
    }

    if (eligibleEmailClients.length === 0 && !broadcastForm.sendInAppNotification) {
      setErreur("Aucun client actif ne dispose d'une adresse e-mail valide.");
      return;
    }

    const confirmed = window.confirm(
      `Envoyer cet e-mail à ${eligibleEmailClients.length} client(s) actif(s) ?`
    );
    if (!confirmed) return;

    setBroadcastSending(true);
    try {
      const res = await api.post("/admin/clients/broadcast-email", broadcastForm);
      setBroadcastResult(res.data);
      setSucces(res.data?.message || "Campagne envoyée avec succès !");
      toast.success(res.data?.message || "Campagne envoyée !");
    } catch (err) {
      setErreur(err.response?.data?.message || "Erreur lors de l'envoi de la campagne.");
    } finally {
      setBroadcastSending(false);
    }
  }

  function openCreateModal() {
    setSelectedClient(null);
    setForm({ nom: "", email: "", telephone: "", motDePasse: "client123", statut: "actif" });
    setErreur("");
    setSucces("");
    setModalType("create");
  }

  function openEditModal(c) {
    setSelectedClient(c);
    setForm({
      nom: c.nom || "",
      email: c.email || "",
      telephone: c.telephone || "",
      motDePasse: "",
      statut: c.statut || "actif"
    });
    setErreur("");
    setSucces("");
    setModalType("edit");
  }

  function openPasswordModal(c) {
    setSelectedClient(c);
    setForm({ ...form, motDePasse: "" });
    setErreur("");
    setSucces("");
    setModalType("password");
  }

  async function handleCreate(e) {
    e.preventDefault();
    setErreur("");
    setSucces("");
    try {
      await api.post("/admin/clients", form);
      setSucces("Nouveau compte client créé avec succès !");
      showToast("Nouveau client ajouté", "success");
      setTimeout(() => { setModalType(null); loadClients(); }, 800);
    } catch (err) {
      setErreur(err.response?.data?.message || "Impossible de créer le client.");
    }
  }

  async function handleUpdate(e) {
    e.preventDefault();
    setErreur("");
    setSucces("");
    try {
      await api.put(`/admin/clients/${selectedClient.id}`, form);
      setSucces("Profil client mis à jour avec succès !");
      showToast("Profil client modifié", "success");
      setTimeout(() => { setModalType(null); loadClients(); }, 800);
    } catch (err) {
      setErreur(err.response?.data?.message || "Impossible de modifier le client.");
    }
  }

  async function toggleStatus(c) {
    const actionText = c.statut === "actif" ? "suspendre / désactiver" : "réactiver";
    if (!window.confirm(`Voulez-vous vraiment ${actionText} le compte client de "${c.nom}" ?`)) return;

    try {
      await api.patch(`/admin/clients/${c.id}/status`);
      showToast(`Compte client ${c.statut === "actif" ? "suspendu" : "réactivé"}`, "info");
      loadClients();
    } catch (err) {
      toast.error(err.response?.data?.message || "Erreur lors de la modification du statut.");
    }
  }

  async function handleDelete(id, nom) {
    if (!window.confirm(`Êtes-vous sûr de vouloir supprimer définitivement le compte client "${nom}" ?`)) return;

    try {
      await api.delete(`/admin/clients/${id}`);
      showToast("Compte client supprimé", "info");
      loadClients();
    } catch (err) {
      toast.error(err.response?.data?.message || "Impossible de supprimer ce client.");
    }
  }

  const filtered = clients.filter(c => {
    const term = search.toLowerCase().trim();
    const matchSearch = !term ||
      c.nom?.toLowerCase().includes(term) ||
      c.email?.toLowerCase().includes(term) ||
      c.telephone?.includes(term);

    const matchStatut = filterStatut === "all" || c.statut === filterStatut;
    return matchSearch && matchStatut;
  });

  return (
    <>
      {/* ── TOOLBAR HEADER ── */}
      <div className="bs-toolbar" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
        <div>
          <h1 style={{ fontSize: 26, margin: 0, color: "var(--forest-dark)" }}>Gestion des Clients</h1>
          <p style={{ margin: "4px 0 0", color: "var(--muted)", fontSize: 14 }}>
            Visualisez et gérez l'ensemble des comptes clients inscrits sur votre boutique.
          </p>
        </div>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <button
            type="button"
            onClick={openBroadcastModal}
            style={{
              display: "flex", alignItems: "center", gap: 8, padding: "10px 18px", borderRadius: 12,
              background: "linear-gradient(135deg, #F97316, #EA580C)", color: "#fff",
              border: "none", fontWeight: 700, fontSize: 13.5, cursor: "pointer",
              boxShadow: "0 4px 12px rgba(234, 88, 12, 0.28)"
            }}
          >
            <Megaphone size={18} /> Informer les clients ({eligibleEmailClients.length})
          </button>

          <button
            className="bs-btn-primary"
            style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 18px", borderRadius: 12 }}
            onClick={openCreateModal}
          >
            <UserPlus size={18} /> Ajouter un client
          </button>
        </div>
      </div>

      {/* ── KPI STATS CARDS ── */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16, marginBottom: 24 }}>
        <div style={{ background: "#fff", border: "1px solid var(--line)", padding: "18px 20px", borderRadius: 16, display: "flex", alignItems: "center", gap: 16, boxShadow: "0 2px 8px rgba(0,0,0,0.03)" }}>
          <div style={{ width: 46, height: 46, borderRadius: 12, background: "var(--forest-light)", color: "var(--forest)", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <UserCheck size={22} />
          </div>
          <div>
            <div style={{ fontSize: 12.5, color: "var(--muted)", fontWeight: 600 }}>Total Clients Inscrits & Vérifiés</div>
            <div style={{ fontSize: 24, fontWeight: 900, color: "var(--forest-dark)", marginTop: 2 }}>{clients.length}</div>
          </div>
        </div>

        <div style={{ background: "#fff", border: "1px solid var(--line)", padding: "18px 20px", borderRadius: 16, display: "flex", alignItems: "center", gap: 16, boxShadow: "0 2px 8px rgba(0,0,0,0.03)" }}>
          <div style={{ width: 46, height: 46, borderRadius: 12, background: "#EBF7F0", color: "#1F4D3A", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <CheckCircle size={22} />
          </div>
          <div>
            <div style={{ fontSize: 12.5, color: "var(--muted)", fontWeight: 600 }}>Clients Actifs (Autorisés)</div>
            <div style={{ fontSize: 24, fontWeight: 900, color: "#1F4D3A", marginTop: 2 }}>
              {clients.filter(c => c.statut === "actif").length}
            </div>
          </div>
        </div>

        <div style={{ background: "#fff", border: "1px solid var(--line)", padding: "18px 20px", borderRadius: 16, display: "flex", alignItems: "center", gap: 16, boxShadow: "0 2px 8px rgba(0,0,0,0.03)" }}>
          <div style={{ width: 46, height: 46, borderRadius: 12, background: "#FDF2F0", color: "#B4483A", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Ban size={22} />
          </div>
          <div>
            <div style={{ fontSize: 12.5, color: "var(--muted)", fontWeight: 600 }}>Clients Suspendus / Inactifs</div>
            <div style={{ fontSize: 24, fontWeight: 900, color: "#B4483A", marginTop: 2 }}>
              {clients.filter(c => c.statut === "suspendu").length}
            </div>
          </div>
        </div>
      </div>

      {/* ── SEARCH & FILTERS BAR ── */}
      <div style={{ display: "flex", gap: 14, marginBottom: 20, flexWrap: "wrap" }}>
        <div style={{ position: "relative", flex: 1, minWidth: 260 }}>
          <Search size={16} style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", color: "var(--muted)" }} />
          <input
            className="bs-input"
            style={{ paddingLeft: 42, background: "#fff", borderRadius: 12 }}
            placeholder="Rechercher par nom, e-mail ou téléphone..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setCurrentPage(1); }}
          />
        </div>

        <div style={{ display: "flex", gap: 8 }}>
          {[
            { key: "all", label: "Tous les clients", count: clients.length },
            { key: "actif", label: "Actifs", count: clients.filter(c => c.statut === "actif").length },
            { key: "suspendu", label: "Suspendus", count: clients.filter(c => c.statut === "suspendu").length }
          ].map(f => (
            <button
              key={f.key}
              onClick={() => { setFilterStatut(f.key); setCurrentPage(1); }}
              style={{
                padding: "8px 14px", borderRadius: 20, fontSize: 13, fontWeight: 700,
                border: filterStatut === f.key ? "1px solid var(--forest-dark)" : "1px solid var(--line)",
                background: filterStatut === f.key ? "var(--forest-dark)" : "#fff",
                color: filterStatut === f.key ? "#fff" : "var(--ink)",
                cursor: "pointer", display: "flex", alignItems: "center", gap: 6
              }}
            >
              <span>{f.label}</span>
              <span style={{
                background: filterStatut === f.key ? "rgba(255,255,255,0.2)" : "var(--line)",
                color: filterStatut === f.key ? "#fff" : "var(--muted)",
                borderRadius: 10, padding: "1px 7px", fontSize: 11
              }}>
                {f.count}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* ── CLIENTS TABLE ── */}
      <div className="bs-panel" style={{ padding: 0 }}>
        <div style={{ overflowX: "auto", WebkitOverflowScrolling: "touch", width: "100%" }}>
        {loading ? (
          <table className="bs-table" style={{ width: "100%", minWidth: 700 }}><tbody><SkeletonTableRows rows={6} cols={6} /></tbody></table>
        ) : (
          <table className="bs-table" style={{ width: "100%", minWidth: 700, borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ background: "var(--paper)", borderBottom: "1px solid var(--line)", textAlign: "left" }}>
                <th style={{ padding: "14px 18px", fontSize: 12, fontWeight: 700, color: "var(--muted)", textTransform: "uppercase" }}>Client</th>
                <th style={{ padding: "14px 18px", fontSize: 12, fontWeight: 700, color: "var(--muted)", textTransform: "uppercase" }}>Coordonnées</th>
                <th style={{ padding: "14px 18px", fontSize: 12, fontWeight: 700, color: "var(--muted)", textTransform: "uppercase" }}>Vérification Email</th>
                <th style={{ padding: "14px 18px", fontSize: 12, fontWeight: 700, color: "var(--muted)", textTransform: "uppercase" }}>Statut Compte</th>
                <th style={{ padding: "14px 18px", fontSize: 12, fontWeight: 700, color: "var(--muted)", textTransform: "uppercase" }}>Date Inscription</th>
                <th style={{ padding: "14px 18px", fontSize: 12, fontWeight: 700, color: "var(--muted)", textTransform: "uppercase", textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: 36, textAlign: "center", color: "var(--muted)", fontSize: 14 }}>
                    Aucun client trouvé.
                  </td>
                </tr>
              ) : (
                filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize).map((c) => {
                  const isActif = c.statut === "actif";
                  const isVerified = c.isEmailVerified;

                  return (
                    <tr key={c.id} style={{ borderBottom: "1px solid var(--line)" }}>
                      <td style={{ padding: "14px 18px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                          <div style={{
                            width: 38, height: 38, borderRadius: "50%",
                            background: isActif ? "var(--forest-light)" : "#FDF2F0",
                            color: isActif ? "var(--forest)" : "#B4483A",
                            display: "flex", alignItems: "center", justifyContent: "center",
                            fontWeight: 800, fontSize: 14
                          }}>
                            {c.nom?.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <div style={{ fontWeight: 700, fontSize: 14, color: "var(--ink)" }}>{c.nom}</div>
                            <div style={{ fontSize: 11.5, color: "var(--muted)" }}>Client #{c.id}</div>
                          </div>
                        </div>
                      </td>

                      <td style={{ padding: "14px 18px" }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: "var(--ink)", display: "flex", alignItems: "center", gap: 6 }}>
                          <Mail size={13} color="var(--muted)" /> {c.email || "Non renseigné"}
                        </div>
                        <div style={{ fontSize: 12, color: "var(--muted)", display: "flex", alignItems: "center", gap: 6, marginTop: 2 }}>
                          <Phone size={13} color="var(--muted)" /> {c.telephone || "Sans téléphone"}
                        </div>
                      </td>

                      <td style={{ padding: "14px 18px" }}>
                        <span style={{
                          display: "inline-flex", alignItems: "center", gap: 5,
                          padding: "4px 10px", borderRadius: 12, fontSize: 11.5, fontWeight: 700,
                          background: isVerified ? "#EBF7F0" : "#FEF3C7",
                          color: isVerified ? "#1F4D3A" : "#D97706"
                        }}>
                          {isVerified ? <CheckCircle size={13} /> : <AlertCircle size={13} />}
                          {isVerified ? "Email Vérifié" : "En attente OTP"}
                        </span>
                      </td>

                      <td style={{ padding: "14px 18px" }}>
                        <div style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "flex-start" }}>
                          <span style={{
                            display: "inline-flex", alignItems: "center", gap: 5,
                            padding: "4px 10px", borderRadius: 12, fontSize: 11.5, fontWeight: 700,
                            background: isActif ? "#EBF7F0" : "#FDF2F0",
                            color: isActif ? "#1F4D3A" : "#B4483A"
                          }}>
                            {isActif ? <CheckCircle size={13} /> : <Ban size={13} />}
                            {isActif ? "Actif" : "Suspendu"}
                          </span>
                          {!isActif && (c.lockReason === "5_tentatives_mdp" || Number(c.failedLoginAttempts) >= 5) && (
                            <span style={{
                              display: "inline-flex", alignItems: "center", gap: 4,
                              padding: "2px 8px", borderRadius: 6, fontSize: 10.5, fontWeight: 800,
                              background: "#FEE2E2", color: "#991B1B", border: "1px solid #FCA5A5"
                            }}>
                              🔒 Bloqué (5 essais MDP)
                            </span>
                          )}
                        </div>
                      </td>

                      <td style={{ padding: "14px 18px", fontSize: 12.5, color: "var(--muted)" }}>
                        {c.createdAt ? new Date(c.createdAt).toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" }) : "-"}
                      </td>

                      <td style={{ padding: "14px 18px", textAlign: "right" }}>
                        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                          {normalizeWhatsAppPhone(c.telephone, boutique) && (
                            <button
                              type="button"
                              onClick={() => sendClientWhatsApp(c)}
                              className="bs-icon-btn"
                              title={`Contacter ${c.nom} sur WhatsApp`}
                              style={{ color: "#16A34A", background: "#DCFCE7" }}
                            >
                              <MessageCircle size={16} />
                            </button>
                          )}
                          <button
                            onClick={() => openEditModal(c)}
                            className="bs-icon-btn"
                            title="Modifier les coordonnées & le mot de passe"
                          >
                            <Edit size={16} />
                          </button>
                          <button
                            onClick={() => toggleStatus(c)}
                            className="bs-icon-btn"
                            title={isActif ? "Suspendre l'accès" : "Réactiver l'accès"}
                            style={{ color: isActif ? "#D97706" : "#1F4D3A" }}
                          >
                            {isActif ? <Ban size={16} /> : <CheckCircle size={16} />}
                          </button>
                          <button
                            onClick={() => handleDelete(c.id, c.nom)}
                            className="bs-icon-btn"
                            title="Supprimer définitivement"
                            style={{ color: "#B4483A" }}
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        )}
        </div>

        <TablePagination
          totalItems={filtered.length}
          currentPage={currentPage}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={(sz) => { setPageSize(sz); setCurrentPage(1); }}
        />
      </div>

      {/* ── MODAL CAMPAGNE EMAIL / NOTIFICATION CLIENTS ── */}
      {modalType === "broadcast" && (
        <div
          onClick={() => !broadcastSending && setModalType(null)}
          style={{
            position: "fixed", inset: 0, zIndex: 1000,
            background: "rgba(15, 23, 42, 0.55)", backdropFilter: "blur(4px)",
            display: "flex", alignItems: "center", justifyContent: "center", padding: 16
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: "#fff", borderRadius: 20, padding: 28,
              maxWidth: 660, width: "100%", maxHeight: "92vh", overflowY: "auto",
              boxShadow: "0 20px 50px rgba(0,0,0,0.22)"
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 18, borderBottom: "1px solid var(--line)", paddingBottom: 14 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 20, color: "var(--forest-dark)", display: "flex", alignItems: "center", gap: 8 }}>
                  <Megaphone size={20} color="#EA580C" /> Informer tous les clients
                </h2>
                <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 4 }}>
                  Envoyez un e-mail professionnel (nouveau produit, promo, Black Friday, annonce) à vos clients en 1 clic.
                </div>
              </div>
              <button onClick={() => !broadcastSending && setModalType(null)} style={{ background: "none", border: "none", cursor: "pointer" }}>
                <X size={20} />
              </button>
            </div>

            {/* Compteur destinataires */}
            <div style={{
              display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10,
              background: "#EFF6FF", border: "1px solid #BFDBFE", borderRadius: 12, padding: "10px 14px", marginBottom: 16
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "#1E3A8A", fontWeight: 700 }}>
                <Mail size={16} /> {eligibleEmailClients.length} client(s) actif(s) recevront cet e-mail
              </div>
              <div style={{ fontSize: 12, color: "#475569" }}>
                Total clients actifs : {activeClients.length}
              </div>
            </div>

            {/* Modèles rapides */}
            <div style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: "var(--muted)", marginBottom: 8, display: "flex", alignItems: "center", gap: 6 }}>
                <Sparkles size={14} color="#EA580C" /> Modèles prêts à l'emploi :
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {CAMPAIGN_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => applyTemplate(tpl)}
                    style={{
                      padding: "6px 12px", borderRadius: 999, fontSize: 12, fontWeight: 700,
                      border: broadcastForm.badge === tpl.badge ? "1.5px solid #EA580C" : "1px solid var(--line)",
                      background: broadcastForm.badge === tpl.badge ? "#FFF7ED" : "#F8FAFC",
                      color: broadcastForm.badge === tpl.badge ? "#C2410C" : "var(--ink)",
                      cursor: "pointer"
                    }}
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
            </div>

            {erreur && (
              <div style={{ background: "#FDF2F0", color: "#B4483A", padding: "12px 16px", borderRadius: 10, fontSize: 13, fontWeight: 600, marginBottom: 14, display: "flex", alignItems: "center", gap: 8 }}>
                <AlertCircle size={16} /> {erreur}
              </div>
            )}

            {broadcastResult && (
              <div style={{ background: "#EBF7F0", color: "#1F4D3A", padding: "14px 16px", borderRadius: 12, fontSize: 13, fontWeight: 600, marginBottom: 16, border: "1px solid #BBF7D0" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 800, marginBottom: 6 }}>
                  <CheckCircle size={17} /> Campagne envoyée !
                </div>
                <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 12.5 }}>
                  <span>✅ E-mails envoyés : <strong>{broadcastResult.sentCount}</strong></span>
                  {broadcastResult.failedCount > 0 && <span>⚠️ Échecs : <strong>{broadcastResult.failedCount}</strong></span>}
                  {broadcastResult.skippedNoEmailCount > 0 && <span>ℹ️ Sans e-mail : <strong>{broadcastResult.skippedNoEmailCount}</strong></span>}
                  {broadcastResult.inAppCount > 0 && <span>🔔 Notifications app : <strong>{broadcastResult.inAppCount}</strong></span>}
                </div>
              </div>
            )}

            <form onSubmit={handleBroadcastSubmit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: 12 }}>
                <div className="bs-field">
                  <label style={{ fontSize: 12.5, fontWeight: 700, color: "var(--ink)", display: "block", marginBottom: 4 }}>Badge (étiquette)</label>
                  <input
                    className="bs-input"
                    value={broadcastForm.badge}
                    onChange={(e) => setBroadcastForm({ ...broadcastForm, badge: e.target.value })}
                    placeholder="ex: BLACK FRIDAY"
                  />
                </div>
                <div className="bs-field">
                  <label style={{ fontSize: 12.5, fontWeight: 700, color: "var(--ink)", display: "block", marginBottom: 4 }}>Objet de l'e-mail *</label>
                  <input
                    className="bs-input"
                    value={broadcastForm.subject}
                    onChange={(e) => setBroadcastForm({ ...broadcastForm, subject: e.target.value })}
                    placeholder="ex: Black Friday : -30% sur toute la boutique !"
                    required
                  />
                </div>
              </div>

              <div className="bs-field">
                <label style={{ fontSize: 12.5, fontWeight: 700, color: "var(--ink)", display: "block", marginBottom: 4 }}>Grand titre dans l'e-mail</label>
                <input
                  className="bs-input"
                  value={broadcastForm.title}
                  onChange={(e) => setBroadcastForm({ ...broadcastForm, title: e.target.value })}
                  placeholder="ex: Découvrez nos nouveaux arrivages !"
                />
              </div>

              <div className="bs-field">
                <label style={{ fontSize: 12.5, fontWeight: 700, color: "var(--ink)", display: "block", marginBottom: 4 }}>Message à envoyer aux clients *</label>
                <textarea
                  className="bs-input"
                  rows={4}
                  value={broadcastForm.message}
                  onChange={(e) => setBroadcastForm({ ...broadcastForm, message: e.target.value })}
                  placeholder="Écrivez votre annonce, promotion ou nouveau produit..."
                  required
                  style={{ resize: "vertical" }}
                />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div className="bs-field">
                  <label style={{ fontSize: 12.5, fontWeight: 700, color: "var(--ink)", display: "block", marginBottom: 4 }}>Texte du bouton</label>
                  <input
                    className="bs-input"
                    value={broadcastForm.ctaText}
                    onChange={(e) => setBroadcastForm({ ...broadcastForm, ctaText: e.target.value })}
                    placeholder="ex: Découvrir maintenant"
                  />
                </div>
                <div className="bs-field">
                  <label style={{ fontSize: 12.5, fontWeight: 700, color: "var(--ink)", display: "block", marginBottom: 4 }}>Lien du bouton</label>
                  <input
                    className="bs-input"
                    value={broadcastForm.ctaUrl}
                    onChange={(e) => setBroadcastForm({ ...broadcastForm, ctaUrl: e.target.value })}
                    placeholder="/catalogue ou https://..."
                  />
                </div>
              </div>

              <div className="bs-field">
                <label style={{ fontSize: 12.5, fontWeight: 700, color: "var(--ink)", display: "block", marginBottom: 4 }}>URL d'une image (optionnel)</label>
                <input
                  className="bs-input"
                  value={broadcastForm.imageUrl}
                  onChange={(e) => setBroadcastForm({ ...broadcastForm, imageUrl: e.target.value })}
                  placeholder="https://... (photo du nouveau produit ou visuel promo)"
                />
              </div>

              <label style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13, fontWeight: 600, color: "var(--ink)", cursor: "pointer", padding: "8px 12px", background: "#F8FAFC", borderRadius: 10, border: "1px solid var(--line)" }}>
                <input
                  type="checkbox"
                  checked={broadcastForm.sendInAppNotification}
                  onChange={(e) => setBroadcastForm({ ...broadcastForm, sendInAppNotification: e.target.checked })}
                />
                <Bell size={15} color="var(--forest)" /> Envoyer aussi une notification dans l'application (cloche client)
              </label>

              {/* Option WhatsApp pour envoyer le même message à un client */}
              <div style={{ background: "#F0FDF4", border: "1px solid #BBF7D0", borderRadius: 12, padding: "12px 14px" }}>
                <div style={{ fontSize: 12.5, fontWeight: 800, color: "#166534", display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
                  <MessageCircle size={15} color="#16A34A" /> Envoyer aussi ce message sur WhatsApp à un client ({eligibleWhatsAppClients.length} éligible(s))
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <select
                    className="bs-select"
                    value={selectedWhatsAppClientId}
                    onChange={(e) => setSelectedWhatsAppClientId(e.target.value)}
                    style={{ flex: "1 1 200px", fontSize: 13 }}
                  >
                    <option value="">Choisir un client avec numéro WhatsApp...</option>
                    {eligibleWhatsAppClients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nom} ({c.telephone})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      const target = eligibleWhatsAppClients.find((c) => String(c.id) === String(selectedWhatsAppClientId));
                      if (!target) {
                        toast.error("Sélectionnez d'abord un client.");
                        return;
                      }
                      sendClientWhatsApp(target, buildWhatsAppCampaignMessage(target));
                    }}
                    style={{
                      padding: "8px 14px", borderRadius: 10, border: "none",
                      background: "#25D366", color: "#fff", fontWeight: 700, fontSize: 13,
                      cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6
                    }}
                  >
                    <MessageCircle size={15} /> Envoyer sur WhatsApp
                  </button>
                </div>
              </div>

              <div style={{ display: "flex", gap: 12, marginTop: 8 }}>
                <button
                  type="button"
                  disabled={broadcastSending}
                  onClick={() => setModalType(null)}
                  style={{ flex: 1, padding: "12px", borderRadius: 12, border: "1px solid var(--line)", background: "#fff", fontWeight: 600, cursor: "pointer" }}
                >
                  Fermer
                </button>
                <button
                  type="submit"
                  disabled={broadcastSending}
                  style={{
                    flex: 2, padding: "12px 18px", borderRadius: 12, border: "none",
                    background: "linear-gradient(135deg, #F97316, #EA580C)", color: "#fff",
                    fontWeight: 800, fontSize: 14, cursor: broadcastSending ? "wait" : "pointer",
                    display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
                    opacity: broadcastSending ? 0.75 : 1
                  }}
                >
                  <Send size={16} /> {broadcastSending ? "Envoi en cours..." : `Envoyer à ${eligibleEmailClients.length} client(s)`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL AJOUTER / MODIFIER CLIENT ── */}
      {(modalType === "create" || modalType === "edit") && (
        <div
          onClick={() => setModalType(null)}
          style={{
            position: "fixed", inset: 0, zIndex: 1000,
            background: "rgba(22,52,36,0.5)", backdropFilter: "blur(4px)",
            display: "flex", alignItems: "center", justifyContent: "center"
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: "#fff", borderRadius: 20, padding: 32,
              maxWidth: 540, width: "90%", maxHeight: "90vh", overflowY: "auto",
              boxShadow: "0 12px 40px rgba(0,0,0,0.2)"
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20, borderBottom: "1px solid var(--line)", paddingBottom: 14 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 20, color: "var(--forest-dark)" }}>
                  {modalType === "create" ? "Ajouter un Client" : `Modifier : ${selectedClient?.nom}`}
                </h2>
                <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>
                  Mettez à jour les informations ou réinitialisez le mot de passe du compte client.
                </div>
              </div>
              <button onClick={() => setModalType(null)} style={{ background: "none", border: "none", cursor: "pointer" }}>
                <X size={20} />
              </button>
            </div>

            {erreur && (
              <div style={{ background: "#FDF2F0", color: "#B4483A", padding: "12px 16px", borderRadius: 10, fontSize: 13, fontWeight: 600, marginBottom: 16, display: "flex", alignItems: "center", gap: 8 }}>
                <AlertCircle size={16} /> {erreur}
              </div>
            )}
            {succes && (
              <div style={{ background: "#EBF7F0", color: "#1F4D3A", padding: "12px 16px", borderRadius: 10, fontSize: 13, fontWeight: 600, marginBottom: 16, display: "flex", alignItems: "center", gap: 8 }}>
                <CheckCircle size={16} /> {succes}
              </div>
            )}

            <form onSubmit={modalType === "create" ? handleCreate : handleUpdate} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div className="bs-field">
                <label style={{ fontSize: 12.5, fontWeight: 700, color: "var(--ink)", display: "block", marginBottom: 4 }}>Nom complet *</label>
                <input className="bs-input" value={form.nom} onChange={(e) => setForm({ ...form, nom: e.target.value })} placeholder="ex: Amina Ali" required />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                <div className="bs-field">
                  <label style={{ fontSize: 12.5, fontWeight: 700, color: "var(--ink)", display: "block", marginBottom: 4 }}>Adresse Email</label>
                  <input className="bs-input" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="ex: amina@gmail.com" />
                </div>

                <div className="bs-field">
                  <label style={{ fontSize: 12.5, fontWeight: 700, color: "var(--ink)", display: "block", marginBottom: 4 }}>Téléphone *</label>
                  <input
                    type="tel"
                    inputMode="tel"
                    className="bs-input"
                    value={form.telephone}
                    onChange={(e) => setForm({ ...form, telephone: e.target.value.replace(/[^0-9+ ]/g, "") })}
                    onKeyDown={(e) => {
                      if (!/[0-9+ ]/.test(e.key) && !["Backspace", "Delete", "ArrowLeft", "ArrowRight", "Tab", "Enter"].includes(e.key) && !e.ctrlKey && !e.metaKey) {
                        e.preventDefault();
                      }
                    }}
                    placeholder="ex: +269 332 10 00"
                    required
                  />
                </div>
              </div>

              <div className="bs-field">
                <label style={{ fontSize: 12.5, fontWeight: 700, color: "var(--ink)", display: "block", marginBottom: 4 }}>
                  {modalType === "create" ? "Mot de passe initial *" : "Nouveau mot de passe (laisser vide si inchangé)"}
                </label>
                <input
                  className="bs-input"
                  type="password"
                  value={form.motDePasse}
                  onChange={(e) => setForm({ ...form, motDePasse: e.target.value })}
                  placeholder={modalType === "create" ? "Mot de passe à attribuer" : "Nouveau mot de passe"}
                  required={modalType === "create"}
                />
              </div>

              <div className="bs-field">
                <label style={{ fontSize: 12.5, fontWeight: 700, color: "var(--ink)", display: "block", marginBottom: 4 }}>Statut du compte</label>
                <select className="bs-input" value={form.statut} onChange={(e) => setForm({ ...form, statut: e.target.value })}>
                  <option value="actif">Actif (Accès autorisé)</option>
                  <option value="suspendu">Suspendu (Accès bloqué)</option>
                </select>
              </div>

              <div style={{ display: "flex", gap: 12, marginTop: 12 }}>
                <button
                  type="button"
                  onClick={() => setModalType(null)}
                  style={{ flex: 1, padding: "12px", borderRadius: 12, border: "1px solid var(--line)", background: "#fff", fontWeight: 600, cursor: "pointer" }}
                >
                  Annuler
                </button>
                <button type="submit" className="bs-btn-primary" style={{ flex: 1, borderRadius: 12 }}>
                  {modalType === "create" ? "Créer le compte" : "Enregistrer"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
