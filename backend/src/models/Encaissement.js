const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const Encaissement = sequelize.define("Encaissement", {
  boutiqueId: { type: DataTypes.INTEGER, allowNull: false },
  creeParId: { type: DataTypes.INTEGER, allowNull: true }, // Admin qui encaisse
  employeId: { type: DataTypes.INTEGER, allowNull: true }, // null si encaissement global par pays/devise
  mode: { type: DataTypes.STRING(20), defaultValue: "global" }, // 'global' | 'employe'
  montant: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
  devise: { type: DataTypes.STRING(10), defaultValue: "KMF" },
  moyenRemise: { type: DataTypes.STRING(50), defaultValue: "especes" },
  dateEncaissement: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
  notes: { type: DataTypes.TEXT, allowNull: true }
}, { tableName: "encaissements" });

module.exports = Encaissement;

