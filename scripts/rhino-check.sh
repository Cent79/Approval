#!/usr/bin/env sh
# Verifica che lo script di index.html sia compilabile da Rhino 1.7R3, il compilatore usato da 3DDashboard.
# Richiede Java (JDK) e Node.js. Scarica Rhino da Maven Central nella cartella .rhino/ (ignorata da git).
set -eu
cd "$(dirname "$0")/.."
mkdir -p .rhino
jar=.rhino/rhino-1.7R3.jar
[ -f "$jar" ] || curl -fsSL --retry 6 --retry-delay 10 --retry-all-errors -o "$jar" https://repo1.maven.org/maven2/org/mozilla/rhino/1.7R3/rhino-1.7R3.jar
javac -d .rhino -cp "$jar" scripts/rhino/RhinoCheck.java
node -e 'const fs=require("fs"),s=fs.readFileSync("index.html","utf8"),o="//<![CDATA[\n",a=s.indexOf(o)+o.length;fs.writeFileSync(".rhino/widget.js",s.slice(a,s.indexOf("//]]>",a)))'
out=$(java -cp "$jar:.rhino" RhinoCheck .rhino/widget.js 0)
echo "$out"
case "$out" in errors=0*) ;; *) exit 1 ;; esac
