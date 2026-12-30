import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { User, Phone, Mail, MapPin, Lock, CheckCircle2, AlertCircle, LogOut, ArrowLeft, Save, Eye, EyeOff } from "lucide-react";
import api from "../../api.js";
import { useAuth } from "../../context/AuthContext.jsx";
import { useCart } from "../../context/CartContext.jsx";
import PhoneInputSelect from "../../components/PhoneInputSelect.jsx";
import { validateFullPhone } from "../../utils/countries.js";

export default function Profile() {
  const { user, logout, updateUser } = useAuth();
  const { showToast } = useCart();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    nom: user?.nom || "",
    email: user?.email || "",
    telephone: user?.telephone && user.telephone !== "non_renseigne" ? user.telephone : "",
    adresse: user?.adresse || "",
    ancienMotDePasse: "",
    nouveauMotDePasse: ""
  });

  const [showOldPass, setShowOldPass] = useState(false);
  const [showNewPass, setShowNewPass] = useState(false);

  const [message, setMessage] = useState("");
  const [erreur, setErreur] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (user) {
      setForm((f) => ({
        ...f,
        nom: user.nom || "",
        email: user.email || "",
        telephone: user.telephone && user.telephone !== "non_renseigne" ? user.telephone : "",
        adresse: user.adresse || ""
      }));
    }
  }, [user]);

  async function handleSubmit(e) {
    e.preventDefault();
    setErreur("");
    setMessage("");

    const errors = {};
    const cleanNom = form.nom.trim();
    const cleanEmail = form.email.trim();
    const phoneCheck = validateFullPhone(form.telephone, "KM");

    if (!cleanNom || cleanNom.length < 2) {
      errors.nom = "Le nom complet est obligatoire (minimum 2 caractères).";
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      errors.email = "Veuillez saisir une adresse e-mail valide (ex: nom@exemple.com).";
    }
    if (!phoneCheck.valid) {
      errors.telephone = phoneCheck.error;
    }
    if (form.nouveauMotDePasse && form.nouveauMotDePasse.trim().length > 0 && form.nouveauMotDePasse.trim().length < 6) {
      errors.nouveauMotDePasse = "Le nouveau mot de passe doit contenir au moins 6 caractères.";
    }
    if (form.nouveauMotDePasse && form.nouveauMotDePasse.trim().length > 0 && !user?.mustChangePassword && !form.ancienMotDePasse) {
      errors.ancienMotDePasse = "Veuillez saisir votre ancien mot de passe pour le modifier.";
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      showToast("Veuillez corriger les champs signalés en rouge.", "error");
      return;
    }

    setFieldErrors({});
    setLoading(true);

    try {
      const payload = {
        ...form,
        nom: cleanNom,
        email: cleanEmail,
        telephone: phoneCheck.fullPhone
      };
      const res = await api.put("/auth/me", payload);
      const updatedUser = res.data.user;
      updateUser(updatedUser);

      setMessage("Vos informations personnelles ont été enregistrées avec succès !");
      showToast("Profil mis à jour avec succès !", "success", "Enregistré");
      setForm((f) => ({ ...f, telephone: updatedUser.telephone || phoneCheck.fullPhone, ancienMotDePasse: "", nouveauMotDePasse: "" }));
    } catch (err) {
      const errorMsg = err.response?.data?.message || "Impossible de mettre à jour votre profil.";
      setErreur(errorMsg);
      showToast(errorMsg, "error", "Erreur");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="bs-profile-page">
      {/* Bouton Retour intelligent */}
      <button
        type="button"
        onClick={() => {
          if (user?.role === "super_admin") {
            navigate("/super-admin");
          } else if (user?.role === "admin" || user?.role === "employe") {
            navigate("/admin");
          } else {
            navigate(-1);
          }
        }}
        className="bs-back"
        style={{ marginTop: 0, marginBottom: 16 }}
      >
        <ArrowLeft size={16} /> {user?.role === "super_admin" || user?.role === "admin" || user?.role === "employe" ? "Retourner au Tableau de Bord" : "Retour"}
      </button>

      {/* CARTE PRINCIPALE DE PROFIL */}
      <div className="bs-profile-card">
        {/* HEADER PROFIL */}
        <div className="bs-profile-header">
          <div className="bs-profile-avatar">
            {user?.nom?.charAt(0).toUpperCase() || "U"}
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <h1 className="bs-profile-name">
              {user?.nom || "Mon Profil"}
            </h1>
            <div className="bs-profile-meta">
              <span className="bs-profile-contact">{user?.email || user?.telephone}</span>
              <span className="bs-profile-role-badge">
                {user?.role === "client" ? "Client" : user?.role === "admin" ? "Administrateur" : user?.role}
              </span>
            </div>
          </div>
        </div>

        {/* NOTIFICATIONS SUCCÈS ET ERREUR */}
        {message && (
          <div
            style={{
              background: "#EBF7F0", color: "#1F4D3A", border: "1px solid #C8E6C9",
              padding: "13px 16px", borderRadius: 14, fontSize: 13.5, fontWeight: 600,
              marginBottom: 20, display: "flex", alignItems: "center", gap: 10
            }}
          >
            <CheckCircle2 size={18} style={{ flexShrink: 0 }} /> <span>{message}</span>
          </div>
        )}

        {erreur && (
          <div
            style={{
              background: "#FDF2F0", color: "#B4483A", border: "1px solid #F8D7D2",
              padding: "13px 16px", borderRadius: 14, fontSize: 13.5, fontWeight: 600,
              marginBottom: 20, display: "flex", alignItems: "center", gap: 10
            }}
          >
            <AlertCircle size={18} style={{ flexShrink: 0 }} /> <span>{erreur}</span>
          </div>
        )}

        {/* FORMULAIRE DE PROFIL */}
        <form onSubmit={handleSubmit} noValidate style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div className="bs-input-group" style={{ marginBottom: 0 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <User size={15} color="var(--forest)" /> Nom complet *
            </label>
            <input
              type="text"
              className={`bs-input ${fieldErrors.nom ? "is-invalid" : ""}`}
              value={form.nom}
              onChange={(e) => {
                setForm({ ...form, nom: e.target.value });
                if (fieldErrors.nom) setFieldErrors((p) => ({ ...p, nom: "" }));
              }}
              placeholder="Prénom et Nom"
            />
            {fieldErrors.nom && (
              <div className="bs-field-error"><AlertCircle size={13} /> {fieldErrors.nom}</div>
            )}
          </div>

          <div className="bs-form-row-2">
            <div className="bs-input-group" style={{ marginBottom: 0 }}>
              <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <Mail size={15} color="var(--forest)" /> Adresse E-mail
              </label>
              <input
                type="email"
                className={`bs-input ${fieldErrors.email ? "is-invalid" : ""}`}
                value={form.email}
                onChange={(e) => {
                  setForm({ ...form, email: e.target.value });
                  if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: "" }));
                }}
                placeholder="votre.email@exemple.com"
              />
              {fieldErrors.email && (
                <div className="bs-field-error"><AlertCircle size={13} /> {fieldErrors.email}</div>
              )}
            </div>

            <div className="bs-input-group" style={{ marginBottom: 0 }}>
              <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <Phone size={15} color="var(--forest)" /> Numéro WhatsApp / Téléphone *
              </label>
              <PhoneInputSelect
                value={form.telephone}
                hasError={Boolean(fieldErrors.telephone)}
                onChange={(val) => {
                  setForm({ ...form, telephone: val });
                  if (fieldErrors.telephone) setFieldErrors((p) => ({ ...p, telephone: "" }));
                }}
              />
              {fieldErrors.telephone && (
                <div className="bs-field-error"><AlertCircle size={13} /> {fieldErrors.telephone}</div>
              )}
            </div>
          </div>

          <div className="bs-input-group" style={{ marginBottom: 0 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <MapPin size={15} color="var(--forest)" /> Adresse de livraison par défaut
            </label>
            <input
              type="text"
              className="bs-input"
              placeholder="Ex: Sacré-Cœur 3, Villa 123, Dakar ou Moroni Oasis"
              value={form.adresse}
              onChange={(e) => setForm({ ...form, adresse: e.target.value })}
            />
            <span style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 4, display: "block" }}>
              Cette adresse sera automatiquement présélectionnée lors de la validation de vos commandes.
            </span>
          </div>

          <div style={{ margin: "6px 0 0", borderTop: "1.5px dashed var(--line)", paddingTop: 18 }}>
            <h3 style={{ fontSize: 15.5, color: "var(--forest-dark)", margin: "0 0 12px", display: "flex", alignItems: "center", gap: 8 }}>
              <Lock size={16} /> Modification du mot de passe (Optionnel)
            </h3>

            <div className="bs-form-row-2">
              <div className="bs-input-group" style={{ position: "relative", marginBottom: 0 }}>
                <label style={{ fontSize: 12.5, color: "var(--muted)" }}>Ancien mot de passe</label>
                <div style={{ position: "relative" }}>
                  <input
                    type={showOldPass ? "text" : "password"}
                    className={`bs-input ${fieldErrors.ancienMotDePasse ? "is-invalid" : ""}`}
                    style={{ paddingRight: 40 }}
                    placeholder="Laisser vide si inchangé"
                    value={form.ancienMotDePasse}
                    onChange={(e) => {
                      setForm({ ...form, ancienMotDePasse: e.target.value });
                      if (fieldErrors.ancienMotDePasse) setFieldErrors((p) => ({ ...p, ancienMotDePasse: "" }));
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowOldPass(!showOldPass)}
                    aria-label="Afficher ou masquer"
                    style={{
                      position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)",
                      background: "none", border: "none", cursor: "pointer", color: "var(--muted)"
                    }}
                  >
                    {showOldPass ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                {fieldErrors.ancienMotDePasse && (
                  <div className="bs-field-error"><AlertCircle size={13} /> {fieldErrors.ancienMotDePasse}</div>
                )}
              </div>

              <div className="bs-input-group" style={{ position: "relative", marginBottom: 0 }}>
                <label style={{ fontSize: 12.5, color: "var(--muted)" }}>Nouveau mot de passe</label>
                <div style={{ position: "relative" }}>
                  <input
                    type={showNewPass ? "text" : "password"}
                    className={`bs-input ${fieldErrors.nouveauMotDePasse ? "is-invalid" : ""}`}
                    style={{ paddingRight: 40 }}
                    placeholder="Min. 6 caractères"
                    value={form.nouveauMotDePasse}
                    onChange={(e) => {
                      setForm({ ...form, nouveauMotDePasse: e.target.value });
                      if (fieldErrors.nouveauMotDePasse) setFieldErrors((p) => ({ ...p, nouveauMotDePasse: "" }));
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPass(!showNewPass)}
                    aria-label="Afficher ou masquer"
                    style={{
                      position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)",
                      background: "none", border: "none", cursor: "pointer", color: "var(--muted)"
                    }}
                  >
                    {showNewPass ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                {fieldErrors.nouveauMotDePasse && (
                  <div className="bs-field-error"><AlertCircle size={13} /> {fieldErrors.nouveauMotDePasse}</div>
                )}
              </div>
            </div>
          </div>

          <div className="bs-profile-submit-row">
            <button
              type="submit"
              className="bs-btn-primary bs-profile-save-btn"
              disabled={loading}
            >
              <Save size={18} /> {loading ? "Enregistrement en cours..." : "Enregistrer mes modifications"}
            </button>
          </div>
        </form>

        {/* DÉCONNEXION */}
        <div className="bs-profile-logout-row">
          <div style={{ fontSize: 13, color: "var(--muted)" }}>
            Besoin de vous déconnecter ?
          </div>
          <button
            type="button"
            onClick={() => {
              logout();
              showToast("Déconnexion réussie.", "info");
              navigate("/");
            }}
            className="bs-profile-logout-btn"
          >
            <LogOut size={15} /> Se déconnecter
          </button>
        </div>
      </div>
    </div>
  );
}
