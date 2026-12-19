// Controlla che una modifica al codice del widget porti con sé l'aggiornamento della documentazione.
// Uso: node scripts/check-docs.cjs [ref di base, predefinito origin/main]
// Salta il controllo se il titolo della PR (variabile PR_TITLE) contiene [no-docs].
"use strict";
const { execFileSync } = require("node:child_process");

const base = process.argv[2] || "origin/main";
if (/\[no-docs\]/i.test(process.env.PR_TITLE || "")) {
  console.log("Controllo documentazione saltato: [no-docs] nel titolo della PR.");
  process.exit(0);
}
const changed = execFileSync("git", ["diff", "--name-only", base + "...HEAD"], { encoding: "utf8" })
  .split("\n").filter(Boolean);
const code = changed.filter(f => /^(src\/|build\.cjs$|approval\.test\.cjs$)/.test(f));
const docs = changed.filter(f => /^(AGENTS\.md|CLAUDE\.md|README\.md|docs\/)/.test(f));
if (code.length && !docs.length) {
  console.error("Il codice è cambiato ma la documentazione no:\n  " + code.join("\n  ") +
    "\nAggiorna AGENTS.md, docs/ o README.md (almeno lo storico in docs/decisioni.md), " +
    "oppure metti [no-docs] nel titolo della PR se la modifica non cambia nulla da documentare.");
  process.exit(1);
}
// Ogni nuovo index.html è una nuova versione: la prima voce di src/changelog.json non deve esistere nella base.
if (changed.includes("index.html")) {
  const top = JSON.parse(require("node:fs").readFileSync("src/changelog.json", "utf8"))[0].version;
  let previous = [];
  try { previous = JSON.parse(execFileSync("git", ["show", base + ":src/changelog.json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })).map(e => e.version); }
  catch (e) { /* la base non ha ancora il changelog */ }
  if (previous.includes(top)) {
    console.error("index.html è cambiato ma la versione " + top + " esiste già nella base: esegui npm run release -- <id> <tipo> " +
      "e scrivi le novità in src/i18n/*.json.");
    process.exit(1);
  }
}
console.log("Documentazione: ok (" + code.length + " file di codice, " + docs.length + " file di documentazione cambiati).");
