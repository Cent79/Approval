const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// Exercise exactly the inline script that the admin uploads.
const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
const script = html.match(/<script[^>]*>([\s\S]*?)<\/script>/)[1];
const mod = {};
new Function("module", script)(mod);
const { execute, preview, demo, parseDrop, credentials, accessFor, cloud, discover, currentPlatform, releaseHistory, releaseDate } = mod.exports;

const id = "ABCDEF0123456789ABCDEF0123456789";
const service = { platformId: "R123", url: "https://r123-eu1-space.3dexperience.3ds.com/enovia" };
const leaderContext = "VPLMProjectLeader.Company.Team A", ownerContext = "VPLMProjectAdministrator.Company.Team A";
const me = { preferred: { role: "VPLMProjectLeader", organization: "Company", space: "Team A" },
  couples: new Set([leaderContext, ownerContext]) };

test("3DXContent: valid items survive invalid IDs, other types and foreign tenants", () => {
  const item = { objectId: id.toLowerCase(), objectType: "VPMReference", envId: "R123", serviceId: "3DSpace" };
  const payload = { protocol: "3DXContent", data: { items: [
    { ...item, objectId: "../test" }, { ...item, envId: "R456" }, item, { ...item, objectType: "Document" }
  ] } };
  const refs = parseDrop(JSON.stringify(payload), "R123");
  assert.deepEqual(refs.map(r => !!r.error), [true, true, false, true]);
  assert.equal(refs[2].id, id);
  assert.throws(() => parseDrop("{}"));
});

test("Compass service discovery, Get Me and untrusted host rejection", async () => {
  const services = await discover({ getServiceUrl(o) {
    assert.equal(o.serviceName, "3DSpace");
    o.onComplete([service]);
  } });
  assert.equal(services[0], service);
  const found = await credentials({ authenticatedRequest(url, options) {
    assert.match(url, /pno\/person\?current=true&select=preferredcredentials&select=collabspaces&select=firstname&select=lastname&tenant=R123/);
    const pair = { role: { name: "VPLMProjectAdministrator" }, organization: { name: "Company" } };
    const leader = { role: { name: "VPLMProjectLeader" }, organization: { name: "Company" } };
    options.onComplete({ firstname: "Davide", lastname: "Centomo", name: "dcentomo", collabspaces: [{ name: "Team A", couples: [pair, leader, pair] }],
      preferredcredentials: { role: { name: "VPLMProjectLeader" }, organization: { name: "Company" }, collabspace: { name: "Team A" } } });
  } }, service);
  assert.deepEqual(found.preferred, me.preferred);
  assert.equal(found.name, "Davide Centomo");
  assert.deepEqual([...found.couples].sort(), [...me.couples].sort());
  // Contesti impersonabili per le opzioni del widget: senza duplicati, ordinati per space e ruolo.
  assert.deepEqual(found.contexts.map(c => c.role), ["VPLMProjectAdministrator", "VPLMProjectLeader"]);
  await assert.rejects(credentials({ authenticatedRequest(url, o) { o.onComplete({ collabspaces: [] }); } }, service), /preferite/);
  assert.throws(() => cloud({}, { ...service, url: service.url.replace(".com/", ".com.example/") }, me));
});

function fixture(overrides = {}) {
  const item = { id, title: "Test", revision: "A", state: "IN_WORK", watermark: "custom", stamp: "1", ...overrides };
  const calls = [], events = [];
  const api = {
    async read() { return { ...item, history: item.history && { ...item.history } }; },
    async nextStates() { return ["PRIVATE", "FROZEN", "RELEASED", "UNKNOWN"]; },
    async write(key, value, stamp, context, extra) {
      calls.push(extra ? ["PATCH", value, stamp, extra] : ["PATCH", value, stamp]);
      if (extra) item.history = { ...extra };
      assert.equal(key, id);
      assert.equal(stamp, item.stamp);
      item.watermark = value;
      item.stamp = String(Number(stamp) + 1);
      return item.stamp;
    },
    async promote(key, target) {
      calls.push(["POST", target]);
      item.state = target;
    }
  };
  const plan = { ...item, target: "RELEASED" };
  return { api, item, plan, calls, events, run: () => execute(api, plan, false, e => events.push(e)) };
}
const refusal = () => { throw Object.assign(Error("403"), { rejected: true }); };
const timeout = () => { throw Error("timeout"); };

test("dry run by default, promotes first, demotes offered, unknown states excluded", async () => {
  const { api, calls } = fixture();
  const plan = await preview(api, id);
  assert.deepEqual(plan.options, ["FROZEN", "RELEASED", "PRIVATE"]);
  assert.equal(plan.target, "FROZEN");
  assert.equal((await execute(api, plan)).status, "DRY_RUN");
  assert.deepEqual(calls, []);
});

test("stale stamp or revoked transition blocks writes", async () => {
  const { item, api, calls, run } = fixture();
  item.stamp = "9";
  assert.equal((await run()).status, "STALE");
  item.stamp = "1";
  api.nextStates = async () => ["FROZEN"];
  assert.equal((await run()).status, "BLOCKED");
  assert.deepEqual(calls, []);
});

test("sample batch isolates failures and covers all five mappings", async () => {
  const api = demo(), results = [];
  for (const key of api.ids) {
    const plan = await preview(api, key);
    results.push(await execute(api, plan, false));
  }
  assert.deepEqual(results.map(r => r.status), ["COMPLETED", "COMPLETED", "ROLLED_BACK", "BLOCKED", "COMPLETED", "COMPLETED"]);
  assert.deepEqual(results.map(r => r.observed.watermark), ["IN_WORK", "FROZEN", "IN_WORK", "FROZEN", "OBSOLETE", ""]);
  assert.deepEqual(results.map(r => r.observed.kind), ["product", "product", "product", "product", "product", "drawing"]);
  for (const state of ["IN_WORK", "FROZEN"]) {
    const { run, calls } = fixture({ state });
    assert.equal((await run()).status, "COMPLETED");
    assert.deepEqual(calls, [["PATCH", "", "1"], ["POST", "RELEASED"]]);
  }
});

test("explicit refusal restores exact previous text using post-write stamp", async () => {
  const { api, run, calls } = fixture({ watermark: " valore  " });
  api.promote = refusal;
  assert.equal((await run()).status, "ROLLED_BACK");
  assert.deepEqual(calls, [["PATCH", "", "1"], ["PATCH", " valore  ", "2"]]);
});

test("no PATCH if watermark already matches, including refusal", async () => {
  const { api, run, calls } = fixture({ watermark: "" });
  api.promote = refusal;
  assert.equal((await run()).status, "FAILED");
  assert.deepEqual(calls, []);
});

test("no blind rollback after timeout, concurrent change, unknown error or missing verification", async () => {
  for (const scenario of ["timeout", "stamp", "state", "watermark", "read", "pending"]) {
    const { api, run, calls, item } = fixture();
    api.promote = () => {
      if (scenario === "timeout") timeout();
      if (scenario === "pending") return;
      if (scenario === "read") api.read = timeout;
      else item[scenario] = "changed";
      refusal();
    };
    assert.equal((await run()).status, "REVIEW", scenario);
    assert.equal(calls.length, 1);
  }
});

test("lost response after effective promote is reconciled by GET", async () => {
  const { api, item, run, calls } = fixture();
  api.promote = () => { item.state = "RELEASED"; timeout(); };
  assert.equal((await run()).status, "COMPLETED");
  assert.equal(calls.length, 1);
});

test("failed, uncertain and confirmed restore despite transport failure", async () => {
  for (const status of ["ROLLBACK_FAILED", "REVIEW", "ROLLED_BACK"]) {
    const { run, api, item } = fixture();
    api.promote = () => {
      api.write = () => {
        if (status === "ROLLBACK_FAILED") refusal();
        if (status === "ROLLED_BACK") item.watermark = "custom";
        timeout();
      };
      refusal();
    };
    assert.equal((await run()).status, status);
  }
});

test("no Promote after unverified PATCH or write denial in protected states", async () => {
  for (const state of ["FROZEN", "RELEASED"]) {
    for (const status of ["BLOCKED", "REVIEW"]) {
      const { api, plan, run, calls } = fixture({ state });
      plan.target = state === "RELEASED" ? "OBSOLETE" : "RELEASED";
      api.nextStates = async () => [plan.target];
      api.write = status === "BLOCKED" ? refusal : timeout;
      assert.equal((await run()).status, status);
      assert.deepEqual(calls, []);
    }
  }
  const { api, item, calls, run } = fixture();
  api.write = () => { item.watermark = ""; item.stamp = "3"; return "2"; };
  assert.equal((await run()).status, "REVIEW");
  assert.deepEqual(calls, []);
});

function mockService(httpStatus = 0, nextStates = { results: [{ id, maturityState: "In Work", nextStates: ["Released"] }] }, reportState = false) {
  const calls = [];
  const item = { id, title: "Test", type: "VPMReference", state: "In Work", revision: "B",
    collabspace: "Team A", organization: "Company",
    cestamp: "1", "dseno:EnterpriseAttributes": { MaturityWatermark: "old" } };
  const waf = { authenticatedRequest(url, options) {
    const { method, headers, onComplete, onFailure } = options;
    const endpoint = new URL(url);
    const body = options.data && JSON.parse(options.data);
    calls.push({ endpoint, method, headers, body });
    if (url.includes("application/CSRF")) return onComplete({ csrf: { value: "private-token" } });
    if (url.includes("getNextStates")) return onComplete(nextStates);
    if (url.includes("/federated/search"))
      return onComplete({ results: [{ attributes: [{ name: "resourceid", value: id }, { name: "when/ds6w:isLastRevision", value: "false" },
        { name: "what/ds6w:status/ds6w:reserved", value: "TRUE" }, { name: "who/ds6w:responsible/ds6w:reservedBy", value: "Davide Centomo" },
        { name: "what/ds6w:kind", value: "3DPart" }, { name: "type_icon_url", value: "https://r123-eu1-space.3dexperience.3ds.com/enovia/snresources/images/icons/small/I_3DPart.png" }] }] });
    if (url.includes("changeState")) {
      if (httpStatus) return onFailure({ httpStatus });
      item.state = "RELEASED";
      return onComplete(reportState ? { results: [{ id, maturityState: "Released" }] } : { success: true });
    }
    if (method === "PATCH") {
      Object.assign(item, body);
      item.cestamp = String(Number(item.cestamp) + 1);
    }
    onComplete({ member: [item] });
  } };
  return { calls, item, api: cloud(waf, service, me) };
}

test("WAFData contract, session CSRF, exact PATCH, changeState and fresh reads", async () => {
  const { calls, api } = mockService();
  const plan = await preview(api, id);
  const logs = [];
  assert.equal((await execute(api, plan, false, e => logs.push(e))).status, "COMPLETED");
  assert.doesNotMatch(JSON.stringify(logs), /private-token/);
  const first = calls[0].endpoint;
  assert.equal(first.pathname, "/enovia/resources/v1/modeler/dseng/dseng:EngItem/" + id);
  assert.equal(first.searchParams.get("$mask"), "dsmveng:EngItemMask.Details");
  // Lettura iniziale con il ruolo corrente, transizioni lette con il ruolo più ampio (Owner),
  // operazione da IN_WORK eseguita con il ruolo corrente (Leader).
  assert.equal(plan.access.context, leaderContext);
  const contextOf = c => decodeURIComponent(c.headers.SecurityContext);
  assert.equal(contextOf(calls.find(c => c.endpoint.pathname.endsWith("getNextStates"))), ownerContext);
  for (const c of calls.filter(c => c.method === "PATCH" || c.endpoint.pathname.endsWith("changeState")))
    assert.equal(contextOf(c), leaderContext);
  const search = calls.find(c => c.endpoint.pathname === "/federated/search");
  for (const { endpoint, method, headers } of calls.filter(c => c !== search)) {
    assert.equal(endpoint.searchParams.get("tenant"), "R123");
    assert.ok([leaderContext, ownerContext].includes(decodeURIComponent(headers.SecurityContext)));
    if (method !== "GET") assert.equal(headers.ENO_CSRF_TOKEN, "private-token");
    assert.equal(headers["Accept-Language"], "en");
  }
  assert.equal(search.endpoint.host, "r123-eu1-fedsearch.3dexperience.3ds.com");
  assert.equal(search.body.query, "physicalid:" + id);
  assert.deepEqual(calls.filter(c => c.body && c !== search).map(c => c.body), [
    { data: [{ id }] }, { data: [{ id }] },
    { cestamp: "1", "dseno:EnterpriseAttributes": { MaturityWatermark: "" } },
    { data: [{ id, nextState: "Released" }] }
  ]);
  assert.equal(calls.at(-1).method, "GET");
  // Colonne di Content Explorer dall'indice 6W.
  assert.equal(plan.latest, false);
  assert.equal(plan.reservedBy, "Davide Centomo");
  assert.equal(plan.part, true);
  assert.match(plan.typeIcon, /I_3DPart/);
});

test("HTTP classification ignores ambiguous errors when considering rollback", async () => {
  for (const code of [400, 403, 409, 408, 429, 500, 503]) {
    const { api, calls } = mockService(code);
    const outcome = await execute(api, await preview(api, id), false);
    const definite = [400, 403, 409].includes(code);
    assert.equal(outcome.status, definite ? "ROLLED_BACK" : "REVIEW", String(code));
    assert.equal(calls.filter(c => c.method === "PATCH").length, definite ? 2 : 1);
  }
});

test("missing and empty enterprise attribute are distinct, mismatched IDs rejected", async () => {
  const { api, item } = mockService();
  item["dseno:EnterpriseAttributes"].MaturityWatermark = "";
  assert.equal((await api.read(id)).watermark, "");
  delete item["dseno:EnterpriseAttributes"];
  await assert.rejects(api.read(id), /MaturityWatermark/);
  item.id = "0".repeat(32);
  await assert.rejects(api.read(id), /ID/);
  await assert.rejects(api.nextStates(item.id), /getNextStates/);
});

test("getNextStates: results[] and legacy data[], dslc state names passed back unchanged", async () => {
  const dslc = mockService(0, { results: [{ id, nextStates: ["dslc:MaturityStateFrozen", "dslc:MaturityStateReleased"] }] });
  assert.deepEqual(await dslc.api.nextStates(id), ["FROZEN", "RELEASED"]);
  await dslc.api.promote(id, "RELEASED");
  assert.deepEqual(dslc.calls.at(-1).body, { data: [{ id, nextState: "dslc:MaturityStateReleased" }] });
  const legacy = mockService(0, { data: [{ id, nextStates: ["IN_WORK", "Released"] }] });
  assert.deepEqual(await legacy.api.nextStates(id), ["IN_WORK", "RELEASED"]);
  const empty = mockService(0, { results: [] });
  await assert.rejects(empty.api.nextStates(id), /getNextStates/);
});

test("server reason from a rejected PATCH is shown, with a hint for unique attributes", async () => {
  const waf = { authenticatedRequest(url, options) {
    if (url.includes("application/CSRF")) return options.onComplete({ csrf: { value: "t" } });
    options.onFailure({ status: 400 }, JSON.stringify({ status: 400,
      message: "Unique constraint violated.ATTRNAME: XP_VPMReference_Ext.MaturityWatermark | NEWATTRVALUE: FROZEN" }));
  } };
  const api = cloud(waf, service, me);
  await assert.rejects(api.write(id, "FROZEN", "1"), e => e.rejected === true && /HTTP 400/.test(e.message) && /univoco/.test(e.message));
});

test("demote writes the target watermark, then changes state", async () => {
  const { api, plan, run, calls } = fixture({ state: "FROZEN", watermark: "FROZEN" });
  api.nextStates = async () => ["RELEASED", "IN_WORK"];
  const options = (await preview(api, id)).options;
  assert.deepEqual(options, ["RELEASED", "IN_WORK"]);
  plan.target = "IN_WORK";
  const events = [];
  assert.equal((await execute(api, plan, false, e => events.push(e))).status, "COMPLETED");
  assert.deepEqual(calls, [["PATCH", "IN_WORK", "1"], ["POST", "IN_WORK"]]);
  assert.ok(events.some(e => e.event === "DEMOTE"));
});

test("from OBSOLETE: change state first, then PATCH in the target state with the new stamp", async () => {
  const fx = fixture({ state: "OBSOLETE", watermark: "OBSOLETE" });
  fx.plan.target = "RELEASED";
  fx.api.nextStates = async () => ["RELEASED"];
  // Scrittura negata finché l'oggetto è OBSOLETE.
  const write = fx.api.write;
  fx.api.write = (...args) => { if (fx.item.state === "OBSOLETE") refusal(); return write(...args); };
  fx.api.promote = async (key, target) => { fx.calls.push(["POST", target]); fx.item.state = target; fx.item.stamp = "5"; };
  assert.equal((await fx.run()).status, "COMPLETED");
  assert.deepEqual(fx.calls, [["POST", "RELEASED"], ["PATCH", "", "5"]]);
  assert.equal(fx.item.watermark, "");

  const dry = fixture({ state: "OBSOLETE", watermark: "OBSOLETE" });
  dry.plan.target = "RELEASED";
  dry.api.nextStates = async () => ["RELEASED"];
  const preview = await execute(dry.api, dry.plan);
  assert.equal(preview.status, "DRY_RUN");
  assert.match(preview.detail, /dopo il cambio di stato/);
});

test("from OBSOLETE: refused change writes nothing, failed PATCH never reverts the state", async () => {
  const refused = fixture({ state: "OBSOLETE", watermark: "OBSOLETE" });
  refused.plan.target = "RELEASED";
  refused.api.nextStates = async () => ["RELEASED"];
  refused.api.promote = refusal;
  assert.equal((await refused.run()).status, "FAILED");
  assert.deepEqual(refused.calls, []);

  for (const write of [refusal, timeout]) {
    const fx = fixture({ state: "OBSOLETE", watermark: "OBSOLETE" });
    fx.plan.target = "RELEASED";
    fx.api.nextStates = async () => ["RELEASED"];
    fx.api.write = write;
    const outcome = await fx.run();
    assert.equal(outcome.status, "REVIEW");
    assert.match(outcome.detail, /Stato già cambiato in Rilasciato/);
    assert.deepEqual(fx.calls, [["POST", "RELEASED"]]);
  }
});

test("Drawing: drop type, dsdrw endpoints, dsdrw:EnterpriseAttributes in GET and PATCH", async () => {
  const refs = parseDrop({ data: { items: [{ objectId: id, objectType: "Drawing", envId: "R123" }] } }, "R123");
  assert.equal(refs[0].kind, "drawing");
  assert.equal(refs[0].error, "");
  const calls = [];
  const drawing = { id, title: "Tavola", type: "Drawing", state: "Released", revision: "A", cestamp: "7",
    "dsdrw:EnterpriseAttributes": { MaturityWatermark: "" } };
  const waf = { authenticatedRequest(url, options) {
    calls.push({ url, method: options.method, body: options.data && JSON.parse(options.data) });
    if (url.includes("application/CSRF")) return options.onComplete({ csrf: { value: "t" } });
    if (url.includes("dseng:EngItem")) return options.onFailure({ status: 404 });
    if (options.method === "PATCH") drawing.cestamp = "8";
    options.onComplete({ member: [drawing] });
  } };
  const hinted = cloud(waf, service, me);
  hinted.hint(id, "drawing");
  const read = await hinted.read(id);
  assert.equal(read.kind, "drawing");
  assert.equal(read.state, "RELEASED");
  assert.equal(new URL(calls[0].url).pathname, "/enovia/resources/v1/modeler/dsdrw/dsdrw:Drawing/" + id);
  assert.equal(new URL(calls[0].url).searchParams.get("$mask"), "dsmvdrw:DrawingMask.Details");
  const patched = await hinted.write(id, "OBSOLETE", "7");
  assert.equal(patched.stamp, "8");
  assert.equal(patched.item.stamp, "8");
  assert.equal(new URL(calls.at(-1).url).searchParams.get("$mask"), "dsmvdrw:DrawingMask.Details");
  assert.deepEqual(calls.at(-1).body, { cestamp: "7", "dsdrw:EnterpriseAttributes": { MaturityWatermark: "OBSOLETE" } });

  calls.length = 0;
  const unknown = cloud(waf, service, me);
  assert.equal((await unknown.read(id)).kind, "drawing");
  assert.deepEqual(calls.map(c => new URL(c.url).pathname.split("/").at(-2)), ["dseng:EngItem", "dsdrw:Drawing"]);
});

test("minimum role: current role up to FROZEN, Owner when leaving RELEASED or OBSOLETE", () => {
  const item = { state: "IN_WORK", space: "Team A", organization: "Company" };
  for (const [state, target, role] of [["PRIVATE", "IN_WORK", "VPLMProjectLeader"], ["IN_WORK", "FROZEN", "VPLMProjectLeader"],
    ["FROZEN", "RELEASED", "VPLMProjectLeader"], ["FROZEN", "IN_WORK", "VPLMProjectLeader"],
    ["RELEASED", "OBSOLETE", "VPLMProjectAdministrator"], ["RELEASED", "FROZEN", "VPLMProjectAdministrator"],
    ["OBSOLETE", "RELEASED", "VPLMProjectAdministrator"]]) {
    const access = accessFor(me, { ...item, state }, target);
    assert.equal(access.role, role, state + "→" + target);
    assert.equal(access.context, role + ".Company.Team A");
    assert.equal(access.error, undefined);
  }
  // Owner assente nello space dell'oggetto: operazione bloccata senza chiamate.
  const noOwner = { ...me, couples: new Set([leaderContext, "VPLMProjectLeader.Company.Other"]) };
  assert.match(accessFor(noOwner, { ...item, state: "RELEASED" }, "OBSOLETE").error, /Owner.*Team A/);
  assert.match(accessFor(me, { ...item, space: "Other" }, "FROZEN").error, /Leader.*Other/);
});

test("operation runs entirely in the object's space with the required role", async () => {
  const { api, calls, item } = mockService(0, { data: [{ id, nextStates: ["Obsolete", "Frozen"] }] });
  item.state = "Released";
  const plan = await preview(api, id);
  assert.deepEqual(plan.options, ["OBSOLETE", "FROZEN"]);
  assert.equal(plan.access.context, ownerContext);
  calls.length = 0;
  await execute(api, plan, true);
  assert.ok(calls.length > 0);
  for (const c of calls) assert.equal(decodeURIComponent(c.headers.SecurityContext), ownerContext);
  const blocked = await execute(api, { ...plan, access: accessFor({ ...me, couples: new Set([leaderContext]) }, plan, "OBSOLETE") }, false);
  assert.equal(blocked.status, "BLOCKED");
  assert.match(blocked.detail, /Owner/);
});

test("current platform only", () => {
  const other = { platformId: "R999", url: service.url };
  assert.deepEqual(currentPlatform([other, service], "R123"), [service]);
  assert.deepEqual(currentPlatform([service], undefined), [service]);
  assert.throws(() => currentPlatform([other, service], undefined), /corrente/);
  assert.throws(() => currentPlatform([other], "R123"), /corrente/);
});

// 3DDashboard compila lo script con Rhino: la sintassi successiva a ES5 blocca il caricamento
// ("This Web App cannot be loaded", WidgetCompilerException). index.html va generato con build.cjs.
test("index.html script contains no syntax rejected by Rhino 1.7R3", () => {
  const code = script.replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '""');
  for (const [name, pattern] of [["arrow function", /=>/], ["async/await", /\basync\s+function\b|\bawait\b/],
    ["optional chaining", /\?\.(?!\d)/], ["template literal", /`/], ["let/const", /\b(let|const)\s/],
    ["spread or rest", /\.\.\.[A-Za-z_$[{(]/],
    // Rhino 1.7R3 segue ES3: parole riservate non ammesse come nomi di proprietà.
    ["reserved word as property", /\.\s*(return|catch|finally|default|delete|new|in|class|throw|continue)\b|[{,]\s*(default|return|catch|class|new|delete)\s*:/]])
    assert.doesNotMatch(code, pattern, name);
});

test("language follows 3DEXPERIENCE: Italian, English, others fall back to English", async () => {
  const { setLanguage, t, stateLabel } = mod.exports;
  try {
    assert.equal(setLanguage("it-IT"), "it");
    assert.equal(stateLabel("IN_WORK"), "In lavorazione");
    assert.equal(t("Ruolo {0} non assegnato nello space {1}.", "Owner", "Design"), "Ruolo Owner non assegnato nello space Design.");
    assert.equal(setLanguage("en"), "en");
    assert.equal(stateLabel("IN_WORK"), "In Work");
    assert.equal(t("Ruolo {0} non assegnato nello space {1}.", "Owner", "Design"), "Role Owner is not assigned in space Design.");
    assert.match(accessFor({ ...me, couples: new Set([leaderContext]) }, { state: "RELEASED", space: "Team A", organization: "Company" }).error, /not assigned/);
    const dry = await execute(demo(), { id: "x", target: "FROZEN", access: { error: t("Owner richiesto") } });
    assert.equal(dry.detail, "Owner required");
    assert.equal(setLanguage("fr"), "en");
  } finally { setLanguage("it"); }
});

test("rows dragged to other widgets carry a 3DXContent payload readable by the drop parser", () => {
  const { dragContent } = mod.exports;
  const content = dragContent([{ id, kind: "product", title: "Carter" }, { id: "B".repeat(32), kind: "drawing", title: "Tavola" }],
    { platformId: "R123", contextId: leaderContext, widgetId: "w1" });
  assert.equal(content.protocol, "3DXContent");
  assert.deepEqual(content.data.items.map(i => [i.objectType, i.serviceId, i.envId, i.contextId]),
    [["VPMReference", "3DSpace", "R123", leaderContext], ["Drawing", "3DSpace", "R123", leaderContext]]);
  const back = parseDrop(JSON.stringify(content), "R123");
  assert.deepEqual(back.map(r => [r.id, r.kind, r.title, r.error]), [[id, "product", "Carter", ""], ["B".repeat(32), "drawing", "Tavola", ""]]);
});

test("6WTags: native categories per loaded row, filter keeps only the subjects returned by the tag navigator", () => {
  const { subjectTags, filteredIds } = mod.exports;
  const rows = [
    { id, status: "READY", plan: { kind: "product", state: "IN_WORK", target: "FROZEN", space: "Design",
      access: { label: "Leader" } } },
    { id: "B".repeat(32), status: "BLOCKED", detail: "x" }
  ];
  const tags = subjectTags(rows);
  assert.deepEqual(Object.keys(tags), ["pid://" + id]);
  const bySixw = Object.fromEntries(tags["pid://" + id].map(x => [x.sixw, x.object]));
  assert.equal(bySixw["ds6w:what/ds6w:type"], "Physical Product");
  assert.equal(bySixw["ds6w:what/ds6w:status"], "IN_WORK");
  assert.equal(bySixw["ds6w:who/Spazio collaborativo"], "Design");
  assert.ok(!Object.keys(bySixw).includes("ds6w:who/ds6w:project"));
  assert.equal(filteredIds({ allfilters: {}, filteredSubjectList: [] }), null);
  assert.equal(filteredIds(undefined), null);
  assert.deepEqual([...filteredIds({ allfilters: { "ds6w:what/ds6w:status": [{}] }, filteredSubjectList: ["pid://" + id.toLowerCase()] })], [id]);
});

const emptyHistory = () => ({ Revision01: "", Approver01: "", ApprovedDate01: "", Revision02: "", Approver02: "",
  ApprovedDate02: "", Revision03: "", Approver03: "", ApprovedDate03: "" });

test("release history: shift when Revision01 differs (empty too), overwrite slot 01 for the same revision", () => {
  const old = { Revision01: "A", Approver01: "Anna", ApprovedDate01: "1/2/2026 9:00:00 AM",
    Revision02: "0", Approver02: "Bruno", ApprovedDate02: "1/1/2025 9:00:00 AM",
    Revision03: "-", Approver03: "Carla", ApprovedDate03: "1/1/2024 9:00:00 AM" };
  assert.deepEqual(releaseHistory(old, "B", "Davide Centomo", "12/18/2026 10:15:00 PM"), {
    Revision01: "B", Approver01: "Davide Centomo", ApprovedDate01: "12/18/2026 10:15:00 PM",
    Revision02: "A", Approver02: "Anna", ApprovedDate02: "1/2/2026 9:00:00 AM",
    Revision03: "0", Approver03: "Bruno", ApprovedDate03: "1/1/2025 9:00:00 AM" });
  assert.deepEqual(releaseHistory(old, "A", "Davide Centomo", "d"), { ...old, Approver01: "Davide Centomo", ApprovedDate01: "d" });
  const first = releaseHistory(emptyHistory(), "A", "Davide Centomo", "d");
  assert.deepEqual(first, { ...emptyHistory(), Revision01: "A", Approver01: "Davide Centomo", ApprovedDate01: "d" });
  assert.equal(releaseDate(new Date(Date.UTC(2026, 11, 22, 18, 15, 47))), "12/22/2026 6:15:47 PM");
  assert.equal(releaseDate(new Date(Date.UTC(2026, 0, 5, 0, 7, 3))), "1/5/2026 12:07:03 AM");
});

test("promote to RELEASED writes the release history in the watermark PATCH, before changeState", async () => {
  const history = { ...emptyHistory(), Revision01: "0", Approver01: "Anna", ApprovedDate01: "1/2/2026 9:00:00 AM" };
  const { api, run, calls, item } = fixture({ state: "FROZEN", watermark: "FROZEN", history });
  api.user = "Davide Centomo";
  const result = await run();
  assert.equal(result.status, "COMPLETED");
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1], ["POST", "RELEASED"]);
  const [, value, , extra] = calls[0];
  assert.equal(value, "");
  assert.deepEqual({ ...extra, ApprovedDate01: "" }, { ...emptyHistory(), Revision01: "A", Approver01: "Davide Centomo",
    Revision02: "0", Approver02: "Anna", ApprovedDate02: "1/2/2026 9:00:00 AM" });
  assert.match(extra.ApprovedDate01, /^\d{1,2}\/\d{1,2}\/\d{4} \d{1,2}:\d{2}:\d{2} [AP]M$/);
  assert.equal(item.history.Revision01, "A");
  // Watermark già corretto: il PATCH parte comunque per lo storico.
  const again = fixture({ state: "FROZEN", watermark: "", history: emptyHistory() });
  again.api.user = "Davide Centomo";
  assert.equal((await again.run()).status, "COMPLETED");
  assert.equal(again.calls[0][0], "PATCH");
  // Nessuno storico per gli altri passaggi, per oggetti senza attributi e senza utente blocca.
  const frozen = fixture({ history: emptyHistory() });
  frozen.api.user = "Davide Centomo";
  frozen.plan.target = "FROZEN";
  assert.equal((await frozen.run()).status, "COMPLETED");
  assert.equal(frozen.calls[0].length, 3);
  const nouser = fixture({ history: emptyHistory() });
  assert.equal((await nouser.run()).status, "BLOCKED");
  assert.deepEqual(nouser.calls, []);
});

test("refused release restores watermark and the previous history", async () => {
  const history = { ...emptyHistory(), Revision01: "0", Approver01: "Anna", ApprovedDate01: "1/2/2026 9:00:00 AM" };
  const { api, run, calls, item } = fixture({ history: { ...history } });
  api.user = "Davide Centomo";
  api.promote = refusal;
  assert.equal((await run()).status, "ROLLED_BACK");
  assert.deepEqual(calls[1], ["PATCH", "custom", "2", history]);
  assert.deepEqual(item.history, history);
});

test("loading in batch: one getNextStates and one 6W search for objects read together, single calls if the batch is refused", async () => {
  const second = "11111111111111111111111111111111";
  const make = refuse => {
    const calls = [];
    const items = [id, second].map(key => ({ id: key, title: key, type: "VPMReference", state: "In Work", revision: "A",
      collabspace: "Team A", organization: "Company", cestamp: "1", "dseno:EnterpriseAttributes": { MaturityWatermark: "" } }));
    const waf = { authenticatedRequest(url, options) {
      const body = options.data && JSON.parse(options.data);
      calls.push({ url, body });
      if (url.includes("application/CSRF")) return options.onComplete({ csrf: { value: "t" } });
      if (url.includes("getNextStates")) {
        if (refuse && body.data.length > 1) return options.onFailure({ status: 404 });
        return options.onComplete({ data: body.data.map(d => ({ id: d.id, nextStates: ["FROZEN"] })) });
      }
      if (url.includes("/federated/search"))
        return options.onComplete({ results: body.query.split(" OR ").map(q => ({ attributes: [
          { name: "resourceid", value: q.split(":")[1] }, { name: "when/ds6w:isLastRevision", value: "true" }] })) });
      options.onComplete({ member: [items.find(i => url.includes(i.id))] });
    } };
    return { calls, api: cloud(waf, service, me) };
  };
  const { calls, api } = make(false);
  const plans = await Promise.all([preview(api, id), preview(api, second)]);
  assert.deepEqual(plans.map(p => p.options), [["FROZEN"], ["FROZEN"]]);
  assert.deepEqual(plans.map(p => p.latest), [true, true]);
  const next = calls.filter(c => c.url.includes("getNextStates"));
  assert.equal(next.length, 1);
  assert.deepEqual(next[0].body, { data: [{ id }, { id: second }] });
  const search = calls.filter(c => c.url.includes("/federated/search"));
  assert.equal(search.length, 1);
  assert.equal(search[0].body.query, "physicalid:" + id + " OR physicalid:" + second);
  const refused = make(true);
  const again = await Promise.all([preview(refused.api, id), preview(refused.api, second)]);
  assert.deepEqual(again.map(p => p.options), [["FROZEN"], ["FROZEN"]]);
  assert.deepEqual(refused.calls.filter(c => c.url.includes("getNextStates")).map(c => c.body.data.length), [2, 1, 1]);
});

test("execution verified from PATCH and changeState responses: no reads after writing", async () => {
  const { calls, api } = mockService(0, { data: [{ id, nextStates: ["Released"] }] }, true);
  const plan = await preview(api, id);
  calls.length = 0;
  const done = await execute(api, plan, false);
  assert.equal(done.status, "COMPLETED");
  assert.equal(done.observed.state, "RELEASED");
  assert.deepEqual(calls.map(c => c.method + " " + c.endpoint.pathname.split("/").pop()),
    ["GET " + id, "POST getNextStates", "PATCH " + id, "POST changeState"]);
  assert.equal(calls[2].endpoint.searchParams.get("$mask"), "dsmveng:EngItemMask.Details");
});

function batchService({ badPatch = "", badChange = "" } = {}) {
  const calls = [];
  const ids = ["A0000000000000000000000000000001", "A0000000000000000000000000000002", "A0000000000000000000000000000003"];
  const items = new Map(ids.map(key => [key, { id: key, title: key, type: "VPMReference", state: "In Work", revision: "A",
    collabspace: "Team A", organization: "Company", cestamp: "1", "dseno:EnterpriseAttributes": { MaturityWatermark: "IN_WORK" } }]));
  const apply = (m, body) => {
    Object.assign(m["dseno:EnterpriseAttributes"], body["dseno:EnterpriseAttributes"]);
    m.cestamp = String(Number(m.cestamp) + 1);
    return m;
  };
  const waf = { authenticatedRequest(url, options) {
    const body = options.data && JSON.parse(options.data);
    const name = new URL(url).pathname.split("/").pop();
    calls.push({ name, method: options.method, body });
    if (name === "CSRF") return options.onComplete({ csrf: { value: "t" } });
    if (name === "getNextStates") return options.onComplete({ data: body.data.map(d => ({ id: d.id, nextStates: ["FROZEN"] })) });
    if (name === "search") return options.onComplete({ results: [] });
    if (name === "bulkupdate") {
      if (body.some(b => b.id === badPatch)) return options.onFailure({ status: 400 });
      return options.onComplete({ member: body.map(b => apply(items.get(b.id), b)) });
    }
    if (name === "changeState") {
      if (body.data.some(d => d.id === badChange)) return options.onFailure({ status: 400 });
      for (const d of body.data) { const m = items.get(d.id); m.state = "Frozen"; m.cestamp = String(Number(m.cestamp) + 1); }
      return options.onComplete({ results: body.data.map(d => ({ id: d.id, maturityState: "Frozen" })) });
    }
    const m = items.get(name);
    if (options.method === "PATCH") {
      if (name === badPatch) return options.onFailure({ status: 403 });
      apply(m, body);
    }
    options.onComplete({ member: [m] });
  } };
  const api = cloud(waf, service, me);
  for (const key of ids) api.hint(key, "product");
  return { ids, items, calls, api };
}
const runAll = async ({ ids, api }) => {
  const plans = await Promise.all(ids.map(key => preview(api, key)));
  return Promise.all(plans.map(plan => execute(api, plan, false)));
};

test("batch execution: one bulkupdate and one changeState for objects with the same context and target", async () => {
  const svc = batchService();
  const results = await runAll(svc);
  assert.deepEqual(results.map(r => r.status), ["COMPLETED", "COMPLETED", "COMPLETED"]);
  const writes = svc.calls.filter(c => c.name === "bulkupdate");
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0].body.map(b => [b.id, b.cestamp, b["dseno:EnterpriseAttributes"].MaturityWatermark]),
    svc.ids.map(key => [key, "1", "FROZEN"]));
  const changes = svc.calls.filter(c => c.name === "changeState");
  assert.equal(changes.length, 1);
  assert.deepEqual(changes[0].body.data.map(d => d.id), svc.ids);
  assert.equal(svc.calls.filter(c => c.method === "PATCH").length, 0);
  for (const key of svc.ids) assert.equal(svc.items.get(key).state, "Frozen");
});

test("refused batch is split in half until the blocking object is isolated, the others go through", async () => {
  const svc = batchService({ badPatch: "A0000000000000000000000000000003" });
  const results = await runAll(svc);
  assert.deepEqual(results.map(r => r.status), ["COMPLETED", "COMPLETED", "BLOCKED"]);
  assert.deepEqual(svc.calls.filter(c => c.name === "bulkupdate").map(c => c.body.length), [3, 2]);
  assert.equal(svc.calls.filter(c => c.method === "PATCH").length, 1);
  assert.equal(svc.items.get(svc.ids[2])["dseno:EnterpriseAttributes"].MaturityWatermark, "IN_WORK");

  const refused = batchService({ badChange: "A0000000000000000000000000000002" });
  const outcome = await runAll(refused);
  assert.deepEqual(outcome.map(r => r.status), ["COMPLETED", "ROLLED_BACK", "COMPLETED"]);
  assert.deepEqual(refused.calls.filter(c => c.name === "changeState").map(c => c.body.data.length), [3, 2, 1, 1, 1]);
  assert.equal(refused.items.get(refused.ids[1])["dseno:EnterpriseAttributes"].MaturityWatermark, "IN_WORK");
});

test("objects locked by another user are blocked before any write", async () => {
  const { api, calls } = fixture();
  api.user = "Davide Centomo";
  api.info = async () => ({ reserved: true, reservedBy: "Mario Rossi" });
  const plan = await preview(api, id);
  assert.equal(plan.lockedBy, "Mario Rossi");
  const result = await execute(api, plan, false);
  assert.equal(result.status, "BLOCKED");
  assert.match(result.detail, /Mario Rossi/);
  assert.deepEqual(calls, []);
  api.info = async () => ({ reserved: true, reservedBy: "Davide Centomo" });
  assert.equal((await preview(api, id)).lockedBy, "");
});
