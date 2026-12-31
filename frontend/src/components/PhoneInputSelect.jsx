import React, { useState, useRef, useEffect } from "react";
import { ChevronDown, Search, X } from "lucide-react";
import { COUNTRIES, findCountryByPhone, filterCountries } from "../utils/countries";

export default function PhoneInputSelect({ value, onChange, defaultCountryCode = "KM", placeholder, hasError = false }) {
  const [selectedCountry, setSelectedCountry] = useState(() => findCountryByPhone(value, defaultCountryCode));

  const [phoneNumber, setPhoneNumber] = useState(() => {
    if (!value) return "";
    const str = String(value).trim();
    if (str.startsWith("+")) {
      const match = findCountryByPhone(str, defaultCountryCode);
      const compact = str.replace(/\s+/g, "");
      if (match && compact.startsWith(match.dialCode)) {
        return compact.slice(match.dialCode.length).replace(/[^0-9]/g, "");
      }
    }
    return str.replace(/[^0-9]/g, "");
  });

  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const dropdownRef = useRef(null);

  // Synchroniser avec les changements de props externes
  useEffect(() => {
    if (!value || value === "non_renseigne") {
      setPhoneNumber("");
      return;
    }
    const str = String(value).trim();
    if (str.startsWith("+")) {
      const match = findCountryByPhone(str, defaultCountryCode);
      setSelectedCountry(match);
      const compact = str.replace(/\s+/g, "");
      if (compact.startsWith(match.dialCode)) {
        setPhoneNumber(compact.slice(match.dialCode.length).replace(/[^0-9]/g, ""));
      } else {
        setPhoneNumber(compact.replace(/[^0-9]/g, ""));
      }
    } else {
      setPhoneNumber(str.replace(/[^0-9]/g, ""));
    }
  }, [value, defaultCountryCode]);

  // Fermer le dropdown si on clique en dehors
  useEffect(() => {
    function handleClickOutside(e) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  function handleCountrySelect(country) {
    setSelectedCountry(country);
    setIsOpen(false);
    setSearch("");
    const maxLen = country.maxDigits || 12;
    const cleanNum = phoneNumber.replace(/[^0-9]/g, "").slice(0, maxLen);
    setPhoneNumber(cleanNum);
    const full = cleanNum ? `${country.dialCode} ${cleanNum}` : "";
    onChange(full);
  }

  function handleNumberChange(e) {
    const maxLen = selectedCountry.maxDigits || 12;
    const raw = e.target.value.replace(/[^0-9]/g, "").slice(0, maxLen);
    setPhoneNumber(raw);
    const full = raw ? `${selectedCountry.dialCode} ${raw}` : "";
    onChange(full);
  }

  const filteredCountries = filterCountries(search);

  const maxDigits = selectedCountry.maxDigits || 12;
  const minDigits = selectedCountry.minDigits || 6;
  const resolvedPlaceholder = placeholder || selectedCountry.example || "Numéro sans indicatif";

  return (
    <div style={{ width: "100%", position: "relative" }} ref={dropdownRef}>
      <div className="bs-phone-select-row">
        {/* Bouton Sélecteur de pays avec drapeau et indicatif */}
        <button
          type="button"
          className="bs-phone-country-btn"
          onClick={() => setIsOpen(!isOpen)}
          style={{
            borderColor: hasError ? "#DC2626" : undefined
          }}
        >
          <span>
            {selectedCountry.flag} {selectedCountry.dialCode}
          </span>
          <ChevronDown size={14} color="var(--muted)" />
        </button>

        {/* Input du numéro de téléphone */}
        <div style={{ flex: 1, minWidth: 0, position: "relative", display: "flex", alignItems: "center" }}>
          <input
            type="tel"
            inputMode="numeric"
            maxLength={maxDigits}
            placeholder={resolvedPlaceholder}
            value={phoneNumber}
            onChange={handleNumberChange}
            onKeyDown={(e) => {
              if (!/[0-9]/.test(e.key) && !["Backspace", "Delete", "ArrowLeft", "ArrowRight", "Tab", "Enter"].includes(e.key) && !e.ctrlKey && !e.metaKey) {
                e.preventDefault();
              }
            }}
            className={`bs-input ${hasError ? "is-invalid" : ""}`}
            style={{
              width: "100%",
              paddingRight: 52,
              background: "var(--paper)"
            }}
          />
          <span
            style={{
              position: "absolute",
              right: 10,
              fontSize: 11,
              fontWeight: 700,
              color: phoneNumber.length >= minDigits && phoneNumber.length <= maxDigits ? "#16A34A" : "var(--muted)",
              pointerEvents: "none"
            }}
          >
            {phoneNumber.length}/{maxDigits}
          </span>
        </div>
      </div>

      {/* Menu déroulant de recherche des pays */}
      {isOpen && (
        <div
          className="bs-phone-dropdown"
          style={{
            position: "absolute",
            top: "calc(100% + 4px)",
            left: 0,
            zIndex: 9999,
            width: "min(290px, calc(100vw - 44px))",
            maxHeight: 260,
            background: "var(--card, #ffffff)",
            border: "1px solid var(--line)",
            borderRadius: "var(--radius-md)",
            boxShadow: "0 10px 30px rgba(0,0,0,0.18)",
            overflow: "hidden",
            display: "flex",
            flexDirection: "column"
          }}
        >
          {/* Bar de recherche du pays */}
          <div style={{ padding: 8, borderBottom: "1px solid var(--line)", background: "var(--paper)" }}>
            <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
              <Search size={14} style={{ position: "absolute", left: 10, color: "var(--muted)" }} />
              <input
                type="text"
                autoFocus
                placeholder="Rechercher pays ou code (+221, Sénégal)..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setIsOpen(false);
                }}
                style={{
                  width: "100%",
                  padding: "6px 28px 6px 30px",
                  fontSize: 13,
                  borderRadius: 6,
                  border: "1px solid var(--line)",
                  outline: "none",
                  background: "var(--card, #ffffff)",
                  color: "var(--ink)"
                }}
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label="Effacer la recherche"
                  style={{
                    position: "absolute",
                    right: 6,
                    background: "none",
                    border: "none",
                    padding: 2,
                    cursor: "pointer",
                    color: "var(--muted)",
                    display: "flex"
                  }}
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>

          {/* Liste défilante des pays */}
          <div style={{ overflowY: "auto", flex: 1 }}>
            {filteredCountries.length === 0 ? (
              <div style={{ padding: 12, fontSize: 13, color: "var(--muted)", textAlign: "center" }}>
                Aucun pays trouvé
              </div>
            ) : (
              filteredCountries.map((c) => (
                <button
                  key={c.code}
                  type="button"
                  onClick={() => handleCountrySelect(c)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    width: "100%",
                    padding: "9px 12px",
                    background: selectedCountry.code === c.code ? "var(--forest-light)" : "transparent",
                    border: "none",
                    textAlign: "left",
                    cursor: "pointer",
                    fontSize: 13,
                    color: "var(--ink)",
                    transition: "background 0.15s"
                  }}
                >
                  <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 16 }}>{c.flag}</span>
                    <span style={{ fontWeight: selectedCountry.code === c.code ? 700 : 500 }}>{c.name}</span>
                  </span>
                  <span style={{ fontSize: 12, color: "var(--muted)", fontWeight: 700 }}>
                    {c.dialCode} ({c.maxDigits} ch.)
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
