// Genera index.html da src/index.src.html.
// 3DDashboard compila lo script del widget con Rhino, che non accetta la sintassi moderna
// (async/await, ?., arrow function, template literal, spread...). Lo script viene quindi
// convertito in ES5 con Babel e verificato con un parser ES5 prima di scrivere index.html.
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
const script = source.slice(start + open.length, end);

const { code } = babel.transformSync(script, {
  babelrc: false, configFile: false, compact: false, comments: true,
  sourceType: "script",
  presets: [["@babel/preset-env", { targets: { ie: "11" }, modules: false,
    exclude: ["transform-async-to-generator", "transform-regenerator"] }]],
  plugins: [["transform-async-to-promises", { inlineHelpers: true }]]
});
// Rhino rifiuta tutto ciò che non è ES5: la build si ferma se il risultato non lo è.
acorn.parse(code, { ecmaVersion: 5, sourceType: "script" });
if (code.includes("]]>")) throw Error("Lo script generato contiene ]]> e romperebbe il CDATA");

const header = "// File generato da build.cjs a partire da src/index.src.html. Non modificare a mano.\n";
const output = source.slice(0, start + open.length) + header + code + "\n" + source.slice(end);
fs.writeFileSync(path.join(root, "index.html"), output);
console.log("index.html generato:", output.length, "byte");
