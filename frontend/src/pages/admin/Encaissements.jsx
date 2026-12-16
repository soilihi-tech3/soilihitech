import React, { useEffect, useState } from "react";
import { toast } from "react-hot-toast";
import {
  Wallet, PlusCircle, Globe, User, Calendar, Clock, Trash2, Pencil,
  CheckCircle2, AlertCircle, X, RefreshCw, ArrowDownLeft, TrendingUp
} from "lucide-react";
import api from "../../api";
import { useAuth } from "../../context/AuthContext.jsx";
import TablePagination from "../../components/TablePagination.jsx";
import { SkeletonTableRows } from "../../components/Skeleton.jsx";
import { formatPrice, getBoutiqueCurrencies, getCurrencyMeta } from "../../utils/currency.js";
import { subscribeRealtime } from "../../utils/realtime.js";

function formatDateTimeFR(value) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  const datePart = d.toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" });
  const timePart = d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  return `${datePart} à ${timePart}`;
}

function toLocalDateTimeInput(dateObj = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${dateObj.getFullYear()}-${pad(dateObj.getMonth() + 1)}-${pad(dateObj.getDate())}T${pad(dateObj.getHours())}:${pad(dateObj.getMinutes())}`;
}

const MOYEN_LABELS = {
  especes: "Espèces / Cash",
  mvola: "MVola",
  wave: "Wave",
  orange_money: "Orange Money",
  virement: "Virement Bancaire",
  autre: "Autre"
};

export default function Encaissements() {
  const { user, boutique, activeBoutiqueId } = useAuth();
  const isAdmin = user?.role === "admin" || user?.role === "super_admin";

  const [loading, setLoading] = useState(true);
  const [devisesDisponibles, setDevisesDisponibles] = useState([]);
  const [globalParDevise, setGlobalParDevise] = useState({});
  const [employeesSummary, setEmployeesSummary] = useState([]);
  const [mySummary, setMySummary] = useState(null);
  const [encaissements, setEncaissements] = useState([]);

  // Filtres historique
  const [filterDevise, setFilterDevise] = useState("TOUTES");
  const [filterEmploye, setFilterEmploye] = useState("TOUS");
  const [dateDebut, setDateDebut] = useState("");
  const [dateFin, setDateFin] = useState("");

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // Modal création / modification & suppression
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEnc, setEditingEnc] = useState(null);
  const [deleteConfirmEnc, setDeleteConfirmEnc] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [erreur, setErreur] = useState("");
  const [form, setForm] = useState({
    mode: "global",
    employeId: "",
    devise: "KMF",
    montant: "",
    moyenRemise: "especes",
    dateEncaissement: toLocalDateTimeInput(),
    notes: ""
  });

  const boutiqueCurrencies = getBoutiqueCurrencies({
    devisesDisponibles: devisesDisponibles.length ? devisesDisponibles : boutique?.devisesDisponibles,
    devise: boutique?.devise
  });

  function loadEncaissements() {
    setLoading(true);
    const params = {};
    if (filterDevise !== "TOUTES") params.devise = filterDevise;
    if (isAdmin && filterEmploye !== "TOUS") params.employeId = filterEmploye;
    if (dateDebut) params.dateDebut = dateDebut;
    if (dateFin) params.dateFin = dateFin;

    api.get("/admin/encaissements", { params })
      .then((res) => {
        const d = res.data || {};
        setDevisesDisponibles(d.devisesDisponibles || []);
        setGlobalParDevise(d.globalParDevise || {});
        setEmployeesSummary(d.employeesSummary || []);
        setMySummary(d.mySummary || null);
        setEncaissements(d.encaissements || []);
      })
      .catch((err) => {
        toast.error(err.response?.data?.message || "Impossible de charger les encaissements.");
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    loadEncaissements();
  }, [filterDevise, filterEmploye, dateDebut, dateFin, activeBoutiqueId]);

  useEffect(() => {
    const unsub = subscribeRealtime((detail) => {
      const t = detail?.type || detail;
      if (
        t === "encaissement_updated" ||
        t === "order_created" ||
        t === "order_updated" ||
        t === "order_deleted" ||
        t === "expense_updated"
      ) {
        loadEncaissements();
      }
    });
    return () => {
      if (typeof unsub === "function") unsub();
    };
  }, [filterDevise, filterEmploye, dateDebut, dateFin, activeBoutiqueId]);

  function openModal({ mode = "global", employeId = "", devise = "" } = {}) {
    const defaultCur = devise || boutiqueCurrencies[0]?.code || "KMF";
    setEditingEnc(null);
    setErreur("");
    setForm({
      mode,
      employeId: employeId ? String(employeId) : "",
      devise: defaultCur,
      montant: "",
      moyenRemise: "especes",
      dateEncaissement: toLocalDateTimeInput(),
      notes: ""
    });
    setModalOpen(true);
  }

  function openEditModal(enc) {
    setEditingEnc(enc);
    setErreur("");
    const dt = enc.dateEncaissement || enc.createdAt ? new Date(enc.dateEncaissement || enc.createdAt) : new Date();
    setForm({
      mode: enc.mode === "employe" && enc.employeId ? "employe" : "global",
      employeId: enc.employeId ? String(enc.employeId) : "",
      devise: enc.devise || boutiqueCurrencies[0]?.code || "KMF",
      montant: String(Number(enc.montant || 0)),
      moyenRemise: enc.moyenRemise || "especes",
      dateEncaissement: Number.isNaN(dt.getTime()) ? toLocalDateTimeInput() : toLocalDateTimeInput(dt),
      notes: enc.notes || ""
    });
    setModalOpen(true);
  }

  // Solde max disponible selon le mode + employé + devise sélectionnés dans la modale
  const selectedEmpObj = form.mode === "employe" && form.employeId
    ? employeesSummary.find((e) => String(e.id) === String(form.employeId))
    : null;

  const effectiveModalDevise = selectedEmpObj && selectedEmpObj.deviseAutorisee !== "TOUTES"
    ? (selectedEmpObj.deviseAutorisee === "XOF" ? "FCFA" : selectedEmpObj.deviseAutorisee)
    : form.devise;

  const baseMaxDisponible = form.mode === "employe"
    ? Number(selectedEmpObj?.parDevise?.[effectiveModalDevise]?.resteEnCaisse || 0)
    : Number(globalParDevise?.[effectiveModalDevise]?.caisseRestante || 0);

  // En modification, le montant déjà enregistré sur cet encaissement redevient disponible pour le calcul
  const editCreditBack = editingEnc && String(editingEnc.devise).toUpperCase() === String(effectiveModalDevise).toUpperCase() && (
    form.mode === "global" ||
    (form.mode === "employe" && String(editingEnc.employeId || "") === String(form.employeId || ""))
  )
    ? Number(editingEnc.montant || 0)
    : 0;

  const maxDisponible = baseMaxDisponible + editCreditBack;

  async function handleSubmit(e) {
    e.preventDefault();
    setErreur("");
    const m = Number(form.montant || 0);
    if (!m || m <= 0) {
      setErreur("Veuillez saisir un montant valide supérieur à 0.");
      return;
    }
    if (form.mode === "employe" && !form.employeId) {
      setErreur("Veuillez sélectionner un employé.");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        mode: form.mode,
        employeId: form.mode === "employe" ? Number(form.employeId) : null,
        devise: effectiveModalDevise,
        montant: m,
        moyenRemise: form.moyenRemise,
        dateEncaissement: form.dateEncaissement ? new Date(form.dateEncaissement).toISOString() : new Date().toISOString(),
        notes: form.notes
      };
      const res = editingEnc
        ? await api.put(`/admin/encaissements/${editingEnc.id}`, payload)
        : await api.post("/admin/encaissements", payload);
      toast.success(res.data?.actionMessage || (editingEnc ? "Encaissement modifié !" : "Encaissement enregistré !"));
      setModalOpen(false);
      setEditingEnc(null);
      loadEncaissements();
    } catch (err) {
      setErreur(err.response?.data?.message || "Erreur lors de l'enregistrement.");
    } finally {
      setSubmitting(false);
    }
  }

  async function confirmDeleteEncaissement() {
    if (!deleteConfirmEnc) return;
    setDeleting(true);
    try {
      const res = await api.delete(`/admin/encaissements/${deleteConfirmEnc.id}`);
      toast.success(res.data?.message || "Encaissement supprimé !");
      setEncaissements((prev) => prev.filter((item) => item.id !== deleteConfirmEnc.id));
      setDeleteConfirmEnc(null);
      loadEncaissements();
    } catch (err) {
      toast.error(err.response?.data?.message || "Impossible de supprimer cet encaissement.");
    } finally {
      setDeleting(false);
    }
  }

  // Totaux KPI des encaissements affichés (réagit aux filtres source / devise / dates)
  const totalsByCurrency = {};
  encaissements.forEach((enc) => {
    const dev = enc.devise === "XOF" ? "FCFA" : String(enc.devise || "KMF").toUpperCase();
    if (!totalsByCurrency[dev]) totalsByCurrency[dev] = { montant: 0, count: 0 };
    totalsByCurrency[dev].montant += Number(enc.montant || 0);
    totalsByCurrency[dev].count += 1;
  });

  const kpiCurrencies = filterDevise !== "TOUTES"
    ? boutiqueCurrencies.filter((c) => c.code === filterDevise)
    : boutiqueCurrencies;

  const paginated = encaissements.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <>
      {/* HEADER */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 14, marginBottom: 22 }}>
        <div>
          <h1 style={{ fontSize: "clamp(20px, 4vw, 26px)", margin: 0, color: "var(--forest-dark)", display: "flex", alignItems: "center", gap: 10 }}>
            <Wallet size={24} color="var(--forest)" />
            {isAdmin ? "Encaissements & Remises de Caisse" : "Mon Historique d'Encaissements"}
          </h1>
          <p style={{ margin: "4px 0 0", color: "var(--muted)", fontSize: 13.5 }}>
            {isAdmin
              ? "Suivez l'argent restant en caisse par pays ou chez chaque employé et encaissez en temps réel."
              : "Consultez ce qu'il vous reste en caisse et toutes les remises d'argent effectuées à l'administrateur."}
          </p>
        </div>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={loadEncaissements}
            className="bs-btn-secondary"
            style={{ display: "flex", alignItems: "center", gap: 6, padding: "9px 14px", borderRadius: 10, fontSize: 13 }}
          >
            <RefreshCw size={14} className={loading ? "spin" : ""} /> Actualiser
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => openModal({ mode: "global", devise: boutiqueCurrencies[0]?.code || "KMF" })}
              className="bs-btn-primary"
              style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 18px", borderRadius: 12, fontSize: 13.5 }}
            >
              <PlusCircle size={17} /> Nouvel Encaissement
            </button>
          )}
        </div>
      </div>

      {/* CARTES SOLDE RESTANT PAR PAYS / DEVISE (ADMIN) */}
      {isAdmin && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(270px, 1fr))", gap: 14, marginBottom: 22 }}>
          {boutiqueCurrencies.map((cur) => {
            const st = globalParDevise[cur.code] || { ventesEncaissees: 0, depenses: 0, totalEncaisseAdmin: 0, caisseRestante: 0 };
            const reste = Number(st.caisseRestante || 0);
            return (
              <div
                key={cur.code}
                style={{
                  background: "var(--card)",
                  border: "1.5px solid var(--line)",
                  borderRadius: 16,
                  padding: "18px 20px",
                  boxShadow: "0 2px 10px rgba(15, 23, 42, 0.03)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 12
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
                  <div>
                    <div style={{ fontSize: 11.5, fontWeight: 800, color: cur.color || "var(--forest)", textTransform: "uppercase", letterSpacing: 0.4 }}>
                      Caisse Globale — {cur.label}
                    </div>
                    <div style={{ fontSize: 24, fontWeight: 900, color: reste > 0 ? "#059669" : "var(--ink)", marginTop: 4 }}>
                      {formatPrice(reste, cur.code)}
                    </div>
                    <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 2 }}>
                      Argent restant disponible dans ce pays
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openModal({ mode: "global", devise: cur.code })}
                    style={{
                      display: "inline-flex", alignItems: "center", gap: 6,
                      padding: "8px 13px", borderRadius: 10, border: "none",
                      background: "var(--forest)", color: "#fff",
                      fontWeight: 700, fontSize: 12.5, cursor: "pointer", flexShrink: 0
                    }}
                  >
                    <ArrowDownLeft size={15} /> Encaisser
                  </button>
                </div>

                <div style={{
                  display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8,
                  paddingTop: 10, borderTop: "1px dashed var(--line)", fontSize: 11.5
                }}>
                  <div>
                    <div style={{ color: "var(--muted)" }}>Ventes payées</div>
                    <div style={{ fontWeight: 800, color: "var(--ink)" }}>{formatPrice(st.ventesEncaissees || 0, cur.code)}</div>
                  </div>
                  <div>
                    <div style={{ color: "var(--muted)" }}>Dépenses</div>
                    <div style={{ fontWeight: 800, color: "#DC2626" }}>-{formatPrice(st.depenses || 0, cur.code)}</div>
                  </div>
                  <div>
                    <div style={{ color: "var(--muted)" }}>Déjà encaissé</div>
                    <div style={{ fontWeight: 800, color: "#1D4ED8" }}>-{formatPrice(st.totalEncaisseAdmin || 0, cur.code)}</div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* MON RÉSUMÉ DE CAISSE (EMPLOYÉ UNIQUEMENT) */}
      {!isAdmin && mySummary && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 14, marginBottom: 22 }}>
          {Object.values(mySummary.parDevise || {}).map((st) => {
            const meta = getCurrencyMeta(st.devise);
            return (
              <div
                key={st.devise}
                style={{
                  background: "var(--card)",
                  border: "1.5px solid var(--line)",
                  borderRadius: 16,
                  padding: "18px 20px",
                  boxShadow: "0 2px 10px rgba(15, 23, 42, 0.03)"
                }}
              >
                <div style={{ fontSize: 11.5, fontWeight: 800, color: meta.color || "var(--forest)", textTransform: "uppercase" }}>
                  Ma Caisse ({meta.label})
                </div>
                <div style={{ fontSize: 25, fontWeight: 900, color: st.resteEnCaisse > 0 ? "#D97706" : "#059669", marginTop: 4 }}>
                  {formatPrice(st.resteEnCaisse || 0, st.devise)}
                </div>
                <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>
                  Reste en ma possession à remettre à l'Admin
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, paddingTop: 12, marginTop: 12, borderTop: "1px dashed var(--line)", fontSize: 11.5 }}>
                  <div>
                    <div style={{ color: "var(--muted)" }}>Mes ventes</div>
                    <div style={{ fontWeight: 800 }}>{formatPrice(st.ventesEncaissees || 0, st.devise)}</div>
                  </div>
                  <div>
                    <div style={{ color: "var(--muted)" }}>Mes dépenses</div>
                    <div style={{ fontWeight: 800, color: "#DC2626" }}>-{formatPrice(st.depenses || 0, st.devise)}</div>
                  </div>
                  <div>
                    <div style={{ color: "var(--muted)" }}>Déjà remis</div>
                    <div style={{ fontWeight: 800, color: "#059669" }}>-{formatPrice(st.dejaEncaisse || 0, st.devise)}</div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TABLEAU CAISSE PAR EMPLOYÉ (ADMIN UNIQUEMENT) */}
      {isAdmin && (
        <div className="bs-panel" style={{ padding: 0, marginBottom: 22 }}>
          <div style={{ padding: "16px 20px", borderBottom: "1px solid var(--line)", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
            <div>
              <h3 style={{ margin: 0, fontSize: 16, color: "var(--forest-dark)" }}>Caisse en main par Employé / Gérant</h3>
              <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 2 }}>
                Voyez exactement ce que chaque employé a encaissé, ce qu'il a déjà remis et ce qu'il lui reste.
              </div>
            </div>
          </div>

          <div style={{ overflowX: "auto" }}>
            <table className="bs-table" style={{ width: "100%", minWidth: 680 }}>
              <thead>
                <tr>
                  <th>Membre</th>
                  <th>Pays / Devise</th>
                  <th>Ventes encaissées</th>
                  <th>Ses dépenses</th>
                  <th>Déjà remis (Admin)</th>
                  <th>Reste en caisse</th>
                  <th style={{ textAlign: "right" }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {employeesSummary.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: "center", padding: 28, color: "var(--muted)" }}>
                      Aucun membre d'équipe trouvé.
                    </td>
                  </tr>
                ) : (
                  employeesSummary.flatMap((emp) =>
                    Object.values(emp.parDevise || {}).map((st) => {
                      const meta = getCurrencyMeta(st.devise);
                      return (
                        <tr key={`${emp.id}-${st.devise}`}>
                          <td>
                            <div style={{ fontWeight: 800, color: "var(--ink)" }}>{emp.nom}</div>
                            <div style={{ fontSize: 11.5, color: "var(--muted)", textTransform: "capitalize" }}>{emp.role}</div>
                          </td>
                          <td>
                            <span style={{
                              background: meta.bg || "#EFF6FF", color: meta.color || "#1D4ED8",
                              padding: "3px 9px", borderRadius: 10, fontSize: 11.5, fontWeight: 800
                            }}>
                              {meta.label}
                            </span>
                          </td>
                          <td style={{ fontWeight: 700 }}>{formatPrice(st.ventesEncaissees || 0, st.devise)}</td>
                          <td style={{ color: "#DC2626", fontWeight: 700 }}>-{formatPrice(st.depenses || 0, st.devise)}</td>
                          <td style={{ color: "#1D4ED8", fontWeight: 700 }}>-{formatPrice(st.dejaEncaisse || 0, st.devise)}</td>
                          <td>
                            <span style={{
                              fontWeight: 900, fontSize: 14.5,
                              color: st.resteEnCaisse > 0 ? "#059669" : "var(--muted)"
                            }}>
                              {formatPrice(st.resteEnCaisse || 0, st.devise)}
                            </span>
                          </td>
                          <td style={{ textAlign: "right" }}>
                            <button
                              type="button"
                              onClick={() => openModal({ mode: "employe", employeId: emp.id, devise: st.devise })}
                              disabled={st.resteEnCaisse <= 0}
                              style={{
                                display: "inline-flex", alignItems: "center", gap: 6,
                                padding: "6px 12px", borderRadius: 8, border: "none",
                                background: st.resteEnCaisse > 0 ? "var(--forest)" : "#E2E8F0",
                                color: st.resteEnCaisse > 0 ? "#fff" : "#94A3B8",
                                fontWeight: 700, fontSize: 12,
                                cursor: st.resteEnCaisse > 0 ? "pointer" : "not-allowed"
                              }}
                            >
                              <ArrowDownLeft size={14} /> Encaisser
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* KPI MONTANT TOTAL DES ENCAISSEMENTS (RÉAGIT AUX FILTRES) */}
      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))",
        gap: 14,
        marginBottom: 18
      }}>
        <div style={{
          background: "var(--card)",
          border: "1.5px solid var(--line)",
          borderRadius: 16,
          padding: "16px 20px",
          display: "flex",
          alignItems: "center",
          gap: 14,
          boxShadow: "0 2px 8px rgba(15, 23, 42, 0.03)"
        }}>
          <div style={{
            width: 44, height: 44, borderRadius: 12,
            background: "#EFF6FF", color: "#1D4ED8",
            display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0
          }}>
            <Wallet size={21} />
          </div>
          <div>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: "var(--muted)", textTransform: "uppercase" }}>
              Nombre d'encaissements
            </div>
            <div style={{ fontSize: 22, fontWeight: 900, color: "var(--ink)", marginTop: 2 }}>
              {encaissements.length} <span style={{ fontSize: 12.5, fontWeight: 600, color: "var(--muted)" }}>opération(s)</span>
            </div>
          </div>
        </div>

        {(kpiCurrencies.length > 0 ? kpiCurrencies : boutiqueCurrencies).map((cur) => {
          const t = totalsByCurrency[cur.code] || { montant: 0, count: 0 };
          return (
            <div
              key={`tot-enc-${cur.code}`}
              style={{
                background: "var(--card)",
                border: "1.5px solid #BBF7D0",
                borderRadius: 16,
                padding: "16px 20px",
                display: "flex",
                alignItems: "center",
                gap: 14,
                boxShadow: "0 2px 8px rgba(5, 150, 105, 0.05)"
              }}
            >
              <div style={{
                width: 44, height: 44, borderRadius: 12,
                background: "#DCFCE7", color: "#15803D",
                display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0
              }}>
                <TrendingUp size={21} />
              </div>
              <div>
                <div style={{ fontSize: 11.5, fontWeight: 800, color: "#15803D", textTransform: "uppercase" }}>
                  Total Encaissé ({cur.label})
                </div>
                <div style={{ fontSize: 22, fontWeight: 900, color: "#059669", marginTop: 2 }}>
                  {formatPrice(t.montant, cur.code)}
                </div>
                <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 2 }}>
                  {t.count} encaissement(s) affiché(s)
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* HISTORIQUE COMPLET DES ENCAISSEMENTS (AVEC DATE ET HEURE) */}
      <div className="bs-panel" style={{ padding: 0 }}>
        <div style={{ padding: "16px 20px", borderBottom: "1px solid var(--line)", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 16, color: "var(--forest-dark)", display: "flex", alignItems: "center", gap: 8 }}>
              <Clock size={17} color="var(--forest)" />
              {isAdmin ? "Historique complet des Encaissements" : "Historique de mes remises à l'Admin"}
            </h3>
            <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 2 }}>
              Chaque opération est enregistrée avec sa date, son heure précise, son montant et le bénéficiaire.
            </div>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            {isAdmin && (
              <select
                className="bs-input"
                value={filterEmploye}
                onChange={(e) => { setFilterEmploye(e.target.value); setCurrentPage(1); }}
                style={{ fontSize: 12.5, height: 36, minWidth: 160 }}
              >
                <option value="TOUS">Toutes les sources</option>
                <option value="GLOBAL">Encaissements Globaux</option>
                {employeesSummary.map((emp) => (
                  <option key={emp.id} value={emp.id}>{emp.nom}</option>
                ))}
              </select>
            )}

            {boutiqueCurrencies.length > 1 && (
              <select
                className="bs-input"
                value={filterDevise}
                onChange={(e) => { setFilterDevise(e.target.value); setCurrentPage(1); }}
                style={{ fontSize: 12.5, height: 36, width: 130 }}
              >
                <option value="TOUTES">Toutes devises</option>
                {boutiqueCurrencies.map((cur) => (
                  <option key={cur.code} value={cur.code}>{cur.code}</option>
                ))}
              </select>
            )}

            <input
              type="date"
              className="bs-input"
              value={dateDebut}
              onChange={(e) => { setDateDebut(e.target.value); setCurrentPage(1); }}
              style={{ fontSize: 12.5, height: 36 }}
              title="Date de début"
            />
            <input
              type="date"
              className="bs-input"
              value={dateFin}
              onChange={(e) => { setDateFin(e.target.value); setCurrentPage(1); }}
              style={{ fontSize: 12.5, height: 36 }}
              title="Date de fin"
            />
          </div>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table className="bs-table" style={{ width: "100%", minWidth: 720 }}>
            <thead>
              <tr>
                <th>Date & Heure</th>
                <th>Source / Employé</th>
                <th>Montant encaissé</th>
                <th>Moyen de remise</th>
                <th>Encaissé par</th>
                <th>Notes</th>
                {isAdmin && <th style={{ textAlign: "right" }}>Action</th>}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <SkeletonTableRows rows={5} cols={isAdmin ? 7 : 6} />
              ) : paginated.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 7 : 6} style={{ textAlign: "center", padding: 36, color: "var(--muted)" }}>
                    Aucun encaissement enregistré pour le moment.
                  </td>
                </tr>
              ) : (
                paginated.map((enc) => (
                  <tr key={enc.id}>
                    <td>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: 13, color: "var(--ink)" }}>
                        <Calendar size={13} color="var(--muted)" />
                        <span>{formatDateTimeFR(enc.dateEncaissement || enc.createdAt)}</span>
                      </div>
                    </td>
                    <td>
                      {enc.mode === "employe" && enc.employe ? (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 800, color: "var(--forest-dark)" }}>
                          <User size={14} /> {enc.employe.nom}
                        </span>
                      ) : (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 800, color: "#1D4ED8", background: "#EFF6FF", padding: "3px 9px", borderRadius: 10, fontSize: 12 }}>
                          <Globe size={13} /> Global ({getCurrencyMeta(enc.devise).label})
                        </span>
                      )}
                    </td>
                    <td>
                      <span style={{ fontWeight: 900, fontSize: 14.5, color: "#059669" }}>
                        {formatPrice(enc.montant, enc.devise)}
                      </span>
                    </td>
                    <td style={{ fontSize: 12.5, color: "var(--ink)" }}>
                      {MOYEN_LABELS[enc.moyenRemise] || enc.moyenRemise || "Espèces"}
                    </td>
                    <td style={{ fontSize: 12.5, color: "var(--muted)" }}>
                      {enc.creePar?.nom || "Administrateur"}
                    </td>
                    <td style={{ fontSize: 12.5, color: "var(--muted)", maxWidth: 220 }}>
                      {enc.notes || "—"}
                    </td>
                    {isAdmin && (
                      <td style={{ textAlign: "right" }}>
                        <div style={{ display: "inline-flex", gap: 6, justifyContent: "flex-end" }}>
                          <button
                            type="button"
                            onClick={() => openEditModal(enc)}
                            title="Modifier cet encaissement"
                            style={{
                              padding: "6px 8px", borderRadius: 8, border: "1px solid var(--line)",
                              background: "#fff", color: "#1D4ED8", cursor: "pointer",
                              display: "inline-flex", alignItems: "center", justifyContent: "center"
                            }}
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteConfirmEnc(enc)}
                            title="Supprimer cet encaissement"
                            style={{
                              padding: "6px 8px", borderRadius: 8, border: "1px solid #FECACA",
                              background: "#FEF2F2", color: "#DC2626", cursor: "pointer",
                              display: "inline-flex", alignItems: "center", justifyContent: "center"
                            }}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <TablePagination
          totalItems={encaissements.length}
          currentPage={currentPage}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={(sz) => { setPageSize(sz); setCurrentPage(1); }}
        />
      </div>

      {/* MODAL NOUVEL ENCAISSEMENT (ADMIN) */}
      {isAdmin && modalOpen && (
        <div
          onClick={() => !submitting && (setModalOpen(false), setEditingEnc(null))}
          style={{
            position: "fixed", inset: 0, zIndex: 1000,
            background: "rgba(15, 23, 42, 0.55)", backdropFilter: "blur(4px)",
            display: "flex", alignItems: "center", justifyContent: "center", padding: 16
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: "var(--card, #fff)", borderRadius: 20, padding: 26,
              maxWidth: 520, width: "100%", maxHeight: "92vh", overflowY: "auto",
              boxShadow: "0 20px 50px rgba(0,0,0,0.22)"
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, borderBottom: "1px solid var(--line)", paddingBottom: 12 }}>
              <h2 style={{ margin: 0, fontSize: 19, color: "var(--forest-dark)", display: "flex", alignItems: "center", gap: 8 }}>
                <Wallet size={20} color="var(--forest)" /> {editingEnc ? "Modifier l'encaissement" : "Effectuer un Encaissement"}
              </h2>
              <button type="button" onClick={() => !submitting && (setModalOpen(false), setEditingEnc(null))} style={{ background: "none", border: "none", cursor: "pointer" }}>
                <X size={20} />
              </button>
            </div>

            {erreur && (
              <div style={{ background: "#FEF2F2", color: "#DC2626", padding: "10px 14px", borderRadius: 10, fontSize: 13, fontWeight: 600, marginBottom: 14, display: "flex", alignItems: "center", gap: 8 }}>
                <AlertCircle size={16} /> {erreur}
              </div>
            )}

            <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {/* Sélecteur Mode */}
              <div>
                <label style={{ fontSize: 12.5, fontWeight: 700, display: "block", marginBottom: 6 }}>Type d'encaissement *</label>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <button
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, mode: "global" }))}
                    style={{
                      padding: "10px 12px", borderRadius: 12, cursor: "pointer", fontWeight: 700, fontSize: 13,
                      border: form.mode === "global" ? "2px solid var(--forest)" : "1px solid var(--line)",
                      background: form.mode === "global" ? "#EFF6FF" : "#fff",
                      color: form.mode === "global" ? "var(--forest-dark)" : "var(--ink)",
                      display: "flex", alignItems: "center", justifyContent: "center", gap: 6
                    }}
                  >
                    <Globe size={15} /> Global (Pays/Devise)
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm((f) => ({
                      ...f,
                      mode: "employe",
                      employeId: f.employeId || String(employeesSummary[0]?.id || "")
                    }))}
                    style={{
                      padding: "10px 12px", borderRadius: 12, cursor: "pointer", fontWeight: 700, fontSize: 13,
                      border: form.mode === "employe" ? "2px solid var(--forest)" : "1px solid var(--line)",
                      background: form.mode === "employe" ? "#EFF6FF" : "#fff",
                      color: form.mode === "employe" ? "var(--forest-dark)" : "var(--ink)",
                      display: "flex", alignItems: "center", justifyContent: "center", gap: 6
                    }}
                  >
                    <User size={15} /> Un Employé précis
                  </button>
                </div>
              </div>

              {form.mode === "employe" && (
                <div className="bs-field">
                  <label style={{ fontSize: 12.5, fontWeight: 700, display: "block", marginBottom: 4 }}>Employé concerné *</label>
                  <select
                    className="bs-input"
                    value={form.employeId}
                    onChange={(e) => setForm((f) => ({ ...f, employeId: e.target.value }))}
                    required
                  >
                    <option value="">-- Sélectionner un employé --</option>
                    {employeesSummary.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.nom} ({emp.role})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Devise (si plusieurs devises possibles) */}
              {(!selectedEmpObj || selectedEmpObj.deviseAutorisee === "TOUTES") && boutiqueCurrencies.length > 1 && (
                <div className="bs-field">
                  <label style={{ fontSize: 12.5, fontWeight: 700, display: "block", marginBottom: 4 }}>Pays / Devise *</label>
                  <select
                    className="bs-input"
                    value={effectiveModalDevise}
                    onChange={(e) => setForm((f) => ({ ...f, devise: e.target.value }))}
                  >
                    {boutiqueCurrencies.map((cur) => (
                      <option key={cur.code} value={cur.code}>{cur.label}</option>
                    ))}
                  </select>
                </div>
              )}

              {/* Solde disponible */}
              <div style={{
                background: "#F0FDF4", border: "1px solid #BBF7D0", borderRadius: 12, padding: "10px 14px",
                display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10
              }}>
                <div>
                  <div style={{ fontSize: 11.5, color: "#166534", fontWeight: 700 }}>Solde disponible en caisse :</div>
                  <div style={{ fontSize: 17, fontWeight: 900, color: "#15803D" }}>
                    {formatPrice(Math.max(0, maxDisponible), effectiveModalDevise)}
                  </div>
                </div>
                {maxDisponible > 0 && (
                  <button
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, montant: String(Math.round(maxDisponible)) }))}
                    style={{
                      padding: "6px 12px", borderRadius: 8, border: "1px solid #16A34A",
                      background: "#fff", color: "#15803D", fontWeight: 800, fontSize: 12, cursor: "pointer"
                    }}
                  >
                    Tout encaisser
                  </button>
                )}
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div className="bs-field">
                  <label style={{ fontSize: 12.5, fontWeight: 700, display: "block", marginBottom: 4 }}>
                    Montant ({effectiveModalDevise}) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    className="bs-input"
                    value={form.montant}
                    onChange={(e) => setForm((f) => ({ ...f, montant: e.target.value }))}
                    placeholder="ex: 50000"
                    required
                  />
                </div>

                <div className="bs-field">
                  <label style={{ fontSize: 12.5, fontWeight: 700, display: "block", marginBottom: 4 }}>Moyen de remise</label>
                  <select
                    className="bs-input"
                    value={form.moyenRemise}
                    onChange={(e) => setForm((f) => ({ ...f, moyenRemise: e.target.value }))}
                  >
                    <option value="especes">Espèces / Cash</option>
                    <option value="mvola">MVola</option>
                    <option value="wave">Wave</option>
                    <option value="orange_money">Orange Money</option>
                    <option value="virement">Virement bancaire</option>
                    <option value="autre">Autre</option>
                  </select>
                </div>
              </div>

              <div className="bs-field">
                <label style={{ fontSize: 12.5, fontWeight: 700, display: "block", marginBottom: 4 }}>Date & heure de l'encaissement</label>
                <input
                  type="datetime-local"
                  className="bs-input"
                  value={form.dateEncaissement}
                  onChange={(e) => setForm((f) => ({ ...f, dateEncaissement: e.target.value }))}
                />
              </div>

              <div className="bs-field">
                <label style={{ fontSize: 12.5, fontWeight: 700, display: "block", marginBottom: 4 }}>Notes / Observation (optionnel)</label>
                <input
                  className="bs-input"
                  value={form.notes}
                  onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                  placeholder="ex: Remise caisse de la semaine"
                />
              </div>

              <div style={{ display: "flex", gap: 10, marginTop: 6 }}>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => (setModalOpen(false), setEditingEnc(null))}
                  style={{ flex: 1, padding: "11px", borderRadius: 12, border: "1px solid var(--line)", background: "#fff", fontWeight: 700, cursor: "pointer" }}
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="bs-btn-primary"
                  style={{ flex: 2, padding: "11px 18px", borderRadius: 12, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}
                >
                  <CheckCircle2 size={16} /> {submitting ? "Enregistrement..." : editingEnc ? "Enregistrer la modification" : "Valider l'encaissement"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL CONFIRMATION SUPPRESSION ENCAISSEMENT */}
      {isAdmin && deleteConfirmEnc && (
        <div
          onClick={() => !deleting && setDeleteConfirmEnc(null)}
          style={{
            position: "fixed", inset: 0, zIndex: 1100,
            background: "rgba(15, 23, 42, 0.58)", backdropFilter: "blur(4px)",
            display: "flex", alignItems: "center", justifyContent: "center", padding: 16
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: "var(--card, #fff)", borderRadius: 18, padding: 24,
              maxWidth: 420, width: "100%",
              boxShadow: "0 20px 50px rgba(0,0,0,0.24)"
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
              <div style={{ width: 42, height: 42, borderRadius: 12, background: "#FEE2E2", color: "#DC2626", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <Trash2 size={20} />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: 17, color: "var(--ink)" }}>Supprimer cet encaissement ?</h3>
                <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 2 }}>
                  {deleteConfirmEnc.employe ? `Employé : ${deleteConfirmEnc.employe.nom}` : `Global (${deleteConfirmEnc.devise})`}
                </div>
              </div>
            </div>

            <p style={{ fontSize: 13.5, color: "var(--ink)", lineHeight: 1.5, margin: "0 0 18px" }}>
              Montant : <strong style={{ color: "#DC2626" }}>{formatPrice(deleteConfirmEnc.montant, deleteConfirmEnc.devise)}</strong>.
              <br />
              La caisse sera automatiquement recréditée de ce montant.
            </p>

            <div style={{ display: "flex", gap: 10 }}>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteConfirmEnc(null)}
                style={{ flex: 1, padding: "10px", borderRadius: 10, border: "1px solid var(--line)", background: "#fff", fontWeight: 700, cursor: "pointer" }}
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={confirmDeleteEncaissement}
                style={{
                  flex: 1, padding: "10px", borderRadius: 10, border: "none",
                  background: "#DC2626", color: "#fff", fontWeight: 800, cursor: deleting ? "wait" : "pointer"
                }}
              >
                {deleting ? "Suppression..." : "Oui, supprimer"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

