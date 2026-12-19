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
  i18n.langs[code] = { states: data.states, texts: code === "it" ? [] : data.texts };
}
const marker = "/*I18N*/{}";
const raw = source.slice(start + open.length, end);
if (raw.split(marker).length !== 2) throw Error("Segnaposto " + marker + " assente o ripetuto in src/index.src.html");
const script = raw.replace(marker, () => JSON.stringify(i18n));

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
const output = source.slice(0, start + open.length) + header + code + "\n" + source.slice(end);
fs.writeFileSync(path.join(root, "index.html"), output);
console.log("index.html generato:", output.length, "byte");
