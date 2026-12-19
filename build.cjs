// Genera index.html da src/index.src.html.
// 3DDashboard compila lo script del widget con Rhino, che non accetta la sintassi moderna
// (async/await, ?., arrow function, template literal, spread...) né parole riservate come nomi
// di proprietà (x.return, x.catch). Lo script viene convertito con Babel e verificato con un
// parser ES3 prima di scrivere index.html. Versione di Rhino rilevata sul tenant: 1.7R3.
// Uso: npm install && npm run build
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const babel = require("@babel/core");
const acorn = require("acorn");

const root = __dirname;
const source = fs.readFileSync(path.join(root, "src", "index.src.html"), "utf8");
const open = "//<![CDATA[\n", close = "//]]>";
const start = source.indexOf(open), end = source.indexOf(close, start);
if (start < 0 || end < 0) throw Error("Blocco script CDATA non trovato in src/index.src.html");
// Traduzioni: src/i18n/it.json elenca i testi italiani (chiavi) e i nomi degli stati; ogni altra lingua ha gli
// stessi elenchi nello stesso ordine. Lo script riceve { keys: [testi italiani], langs: { lingua: { states, texts } } }.
const i18nDir = path.join(root, "src", "i18n");
const readLang = code => JSON.parse(fs.readFileSync(path.join(i18nDir, code + ".json"), "utf8"));
const italian = readLang("it"), i18n = { keys: italian.texts, langs: {} };
const placeholders = text => (text.match(/\{\d\}/g) || []).sort().join();
for (const file of fs.readdirSync(i18nDir).filter(f => f.endsWith(".json")).sort()) {
  const code = file.slice(0, -5), data = readLang(code);
  if (!Array.isArray(data.states) || data.states.length !== 5 || data.texts.length !== italian.texts.length)
    throw Error("src/i18n/" + file + ": servono 5 stati e " + italian.texts.length + " testi");
  data.texts.forEach((text, i) => {
    if (typeof text !== "string" || !text || placeholders(text) !== placeholders(italian.texts[i]))
      throw Error("src/i18n/" + file + ", testo " + i + ": vuoto o con segnaposto diversi da \"" + italian.texts[i] + "\"");
  });
  i18n.langs[code] = { states: data.states, texts: code === "it" ? [] : data.texts, help: data.help, changes: data.changes };
}
// Versione e changelog: src/changelog.json, dalla più recente. La prima voce è la versione del widget,
// nel formato AA.MM.GG BUILD (BUILD = progressivo del giorno a 3 cifre). Nuova voce: npm run release.
const changelog = JSON.parse(fs.readFileSync(path.join(root, "src", "changelog.json"), "utf8"));
const kinds = ["enhancement", "fix", "breaking"], ids = new Set();
changelog.forEach((entry, i) => {
  const m = /^(\d\d)\.(\d\d)\.(\d\d) (\d{3})$/.exec(entry.version || "");
  if (!m || entry.date !== "20" + m[1] + "-" + m[2] + "-" + m[3] || m[4] === "000")
    throw Error("src/changelog.json, voce " + i + ": versione \"" + entry.version + "\" non nel formato AA.MM.GG BUILD o diversa dalla data");
  if (i && !(entry.version < changelog[i - 1].version)) throw Error("src/changelog.json: versioni non in ordine decrescente o ripetute (" + entry.version + ")");
  if (!Array.isArray(entry.items) || !entry.items.length) throw Error("src/changelog.json, " + entry.version + ": nessuna novità");
  for (const item of entry.items) {
    if (!kinds.includes(item.type)) throw Error("src/changelog.json, " + entry.version + ": tipo \"" + item.type + "\" non valido");
    const id = entry.version + "/" + item.id;
    if (ids.has(id)) throw Error("src/changelog.json: novità ripetuta " + id);
    ids.add(id);
  }
});
const version = changelog[0].version;
// Guida (help: sezioni [titolo, paragrafi...]) e testi del changelog (changes: { "versione/id": testo }) in ogni lingua,
// con la stessa struttura dell'italiano.
const shape = help => Array.isArray(help) && help.every(s => Array.isArray(s) && s.length > 1 && s.every(x => typeof x === "string" && x)) ?
  help.map(s => s.length).join() : "";
// [[STATO]] o [[ESITO]]: nome dello stato o etichetta dell'esito; {{testo}}: testo dell'interfaccia (chiave di it.json),
// così la guida usa gli stessi nomi di comandi e colonne in ogni lingua.
const tokens = text => [...new Set(text.match(/\[\[\w+\]\]|\{\{[^{}]+\}\}/g) || [])].sort().join("|");
for (const text of [].concat(...(italian.help || []), Object.values(italian.changes || {})))
  for (const key of text.match(/\{\{[^{}]+\}\}/g) || [])
    if (!italian.texts.includes(key.slice(2, -2))) throw Error("src/i18n/it.json, guida o novità: " + key + " non è un testo dell'interfaccia");
for (const code in i18n.langs) {
  const data = i18n.langs[code], file = "src/i18n/" + code + ".json";
  if (!shape(data.help) || shape(data.help) !== shape(italian.help))
    throw Error(file + ": la guida (help) deve avere le stesse sezioni e gli stessi paragrafi di it.json");
  data.help.forEach((s, i) => s.forEach((text, j) => {
    if (tokens(text) !== tokens(italian.help[i][j])) throw Error(file + ", guida " + i + "." + j + ": segnaposto [[...]] diversi da it.json");
  }));
  const changes = data.changes || {};
  for (const id of ids) {
    if (typeof changes[id] !== "string" || !changes[id]) throw Error(file + ": manca il testo della novità " + id);
    if (tokens(changes[id]) !== tokens(italian.changes[id])) throw Error(file + ", novità " + id + ": segnaposto diversi da it.json");
  }
  for (const id in changes) if (!ids.has(id)) throw Error(file + ": novità " + id + " assente in src/changelog.json");
}
const release = changelog.map(e => ({ version: e.version, date: e.date, items: e.items.map(x => ({ id: e.version + "/" + x.id, type: x.type })) }));
const marker = "/*I18N*/{}";
const raw = source.slice(start + open.length, end);
if (raw.split(marker).length !== 2) throw Error("Segnaposto " + marker + " assente o ripetuto in src/index.src.html");
const releaseMarker = "/*RELEASE*/{}";
if (raw.split(releaseMarker).length !== 2) throw Error("Segnaposto " + releaseMarker + " assente o ripetuto in src/index.src.html");
const script = raw.replace(marker, () => JSON.stringify(i18n))
  .replace(releaseMarker, () => JSON.stringify({ version, changelog: release }));

const { code } = babel.transformSync(script, {
  babelrc: false, configFile: false, compact: false, comments: true,
  sourceType: "script",
  presets: [["@babel/preset-env", { targets: { ie: "11" }, modules: false,
    exclude: ["transform-async-to-generator", "transform-regenerator"] }]],
  plugins: [["transform-async-to-promises", { inlineHelpers: true }],
    // Rhino 1.7R3 (usato da 3DDashboard) segue ES3: niente parole riservate come nomi di proprietà.
    "@babel/plugin-transform-member-expression-literals",
    "@babel/plugin-transform-property-literals",
    "@babel/plugin-transform-reserved-words"]
});
// Rhino rifiuta tutto ciò che non è ES5: la build si ferma se il risultato non lo è.
acorn.parse(code, { ecmaVersion: 3, sourceType: "script" });
if (code.includes("]]>")) throw Error("Lo script generato contiene ]]> e romperebbe il CDATA");

const header = "// File generato da build.cjs a partire da src/index.src.html. Non modificare a mano.\n";
// Il titolo del documento porta la versione: "Smart Lifecycle AA.MM.GG BUILD".
const versioned = text => {
  if (text.split("@VERSION@").length !== 2) throw Error("Segnaposto @VERSION@ assente o ripetuto nell'intestazione");
  return text.replace("@VERSION@", version);
};
const output = versioned(source.slice(0, start + open.length)) + header + code + "\n" + source.slice(end);
fs.writeFileSync(path.join(root, "index.html"), output);
console.log("index.html generato:", output.length, "byte, versione", version);
