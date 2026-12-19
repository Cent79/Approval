// Prepara la versione successiva del widget in src/changelog.json: AA.MM.GG BUILD, con la data di oggi
// (ora italiana) e BUILD = progressivo del giorno a 3 cifre (001, 002, ...), ripartendo da 001 ogni giorno.
// Uso: npm run release -- <id> <enhancement|fix|breaking> [<id> <tipo> ...]
// Poi scrivi il testo di ogni novità in changes["<versione>/<id>"] di ogni file src/i18n/*.json ed esegui npm run build.
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const file = path.join(__dirname, "..", "src", "changelog.json");
const args = process.argv.slice(2);
if (!args.length || args.length % 2) {
  console.error("Uso: npm run release -- <id> <enhancement|fix|breaking> [<id> <tipo> ...]");
  process.exit(1);
}
const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" })
  .formatToParts(new Date()).filter(p => p.type !== "literal").map(p => [p.type, p.value]));
const date = parts.year + "-" + parts.month + "-" + parts.day, day = date.slice(2).replace(/-/g, ".");
const changelog = JSON.parse(fs.readFileSync(file, "utf8"));
const last = changelog[0] && changelog[0].version.startsWith(day + " ") ? Number(changelog[0].version.slice(9)) : 0;
const version = day + " " + String(last + 1).padStart(3, "0");
const items = [];
for (let i = 0; i < args.length; i += 2) items.push({ id: args[i], type: args[i + 1] });
changelog.unshift({ version, date, items });
const text = "[\n" + changelog.map(e => " " + JSON.stringify(e)).join(",\n") + "\n]\n";
fs.writeFileSync(file, text);
console.log("Nuova versione " + version + ". Aggiungi in ogni src/i18n/*.json i testi di: " + items.map(x => version + "/" + x.id).join(", "));
