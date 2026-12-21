const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// Exercise exactly the inline script that the admin uploads.
const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
const script = html.match(/<script[^>]*>([\s\S]*?)<\/script>/)[1];
const mod = {};
new Function("module", script)(mod);
const { execute, preview, demo, parseDrop, credentials, accessFor, cloud, discover, currentPlatform, discoverSearch, searchService, releaseHistory, releaseDate } = mod.exports;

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
  // Cloud: solo https e porta standard; altrimenti l'URL è rifiutato.
  assert.throws(() => cloud({}, { ...service, url: service.url.replace(".com/", ".com:8443/") }, me), /URL 3DSpace/);
  assert.throws(() => cloud({}, { ...service, url: service.url.replace("https:", "http:") }, me), /URL 3DSpace/);
});

test("On Premise: 3DSpace on the company server, 3DSearch from Compass or on the same server", async () => {
  const onPrem = { platformId: "OnPremise", url: "https://qas-3dspace.azienda.it/3dspace" };
  const calls = [];
  const waf = { authenticatedRequest(url, options) {
    calls.push(url);
    if (url.includes("/federated/search")) return options.onComplete({ results: [{ attributes: [
      { name: "physicalid", value: id }, { name: "type_icon_url", value: "https://qas-3dspace.azienda.it/3dspace/snresources/images/icons/small/I_3DPart.png" },
      { name: "preview_url", value: "https://evil.example.com/x.png" }] }] });
    options.onComplete({ member: [{ id, type: "VPMReference", title: "T", revision: "A", state: "IN_WORK", cestamp: "1",
      "dseno:EnterpriseAttributes": { MaturityWatermark: "" } }] });
  } };
  const api = cloud(waf, onPrem, me);
  await api.read(id);
  const plan = await api.info(id);
  // Icona dal server 3DSpace accettata, miniatura da un host esterno scartata.
  assert.match(plan.typeIcon, /^https:\/\/qas-3dspace\.azienda\.it\//);
  assert.equal(plan.thumbnail, undefined);
  assert.ok(calls.some(u => u.startsWith("https://qas-3dspace.azienda.it/federated/search?tenant=OnPremise")));
  assert.ok(calls[0].startsWith("https://qas-3dspace.azienda.it/3dspace/resources/v1/modeler/dseng/dseng:EngItem/" + id));
  assert.match(calls[0], /tenant=OnPremise/);
  assert.equal(searchService(onPrem), "https://qas-3dspace.azienda.it/federated");
  assert.equal(searchService({ ...onPrem, searchUrl: "https://qas-3dsearch.azienda.it/federated/" }), "https://qas-3dsearch.azienda.it/federated");
  // Porta non standard ammessa On Premise; http mai.
  assert.equal(searchService({ ...onPrem, url: "https://plm:444/3dspace" }), "https://plm:444/federated");
  assert.throws(() => cloud(waf, { ...onPrem, url: "http://qas-3dspace.azienda.it/3dspace" }, me), /URL 3DSpace/);
  // Host fuori da 3dexperience.3ds.com: On Premise anche se la piattaforma ha un altro nome.
  assert.doesNotThrow(() => cloud(waf, { platformId: "QAS", url: "https://qas-3dspace.azienda.it/3dspace" }, me));
  // Attributo assente: l'errore elenca le chiavi trovate, per riconoscere i nomi DB On Premise.
  const other = cloud({ authenticatedRequest(url, o) {
    o.onComplete({ member: [{ id, type: "VPMReference", state: "IN_WORK", cestamp: "1", "dseno:EnterpriseAttributes": { XP_Watermark: "" } }] });
  } }, onPrem, me);
  await assert.rejects(other.read(id), /MaturityWatermark.*\[dseno:EnterpriseAttributes: XP_Watermark\]/);
  // URL di 3DSearch da Compass solo On Premise, con la piattaforma corrente.
  const compass = { getServiceUrl(o) { assert.equal(o.serviceName, "3DSearch");
    o.onComplete([{ platformId: "OnPremise", url: "https://qas-3dsearch.azienda.it/federated" }]); } };
  assert.equal(await discoverSearch(compass, onPrem), "https://qas-3dsearch.azienda.it/federated");
  assert.equal(await discoverSearch({ getServiceUrl(o) { o.onFailure(); } }, onPrem), undefined);
  assert.equal(await discoverSearch(compass, service), undefined);
});

function fixture(overrides = {}) {
  const item = { id, title: "Test", revision: "A", state: "IN_WORK", watermark: "custom", stamp: "1",
    approval: { ApprovedBy: "", ApprovedDate: "" }, ...overrides };
  const calls = [], events = [], extras = [];
  const api = {
    user: "Davide Centomo",
    async read() { return { ...item, approval: item.approval && { ...item.approval } }; },
    async nextStates() { return ["PRIVATE", "FROZEN", "RELEASED", "UNKNOWN"]; },
    async write(key, value, stamp, context, extra) {
      calls.push(["PATCH", value, stamp]);
      extras.push(extra);
      if (extra) item.approval = { ...extra };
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
  return { api, item, plan, calls, events, extras, run: () => execute(api, plan, false, e => events.push(e)) };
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
  assert.deepEqual(results.map(r => r.status), ["COMPLETED", "COMPLETED", "ROLLED_BACK", "BLOCKED", "COMPLETED", "COMPLETED",
    "COMPLETED", "COMPLETED"]);
  assert.deepEqual(results.map(r => r.observed?.watermark), ["3D IN WORK", "3D FROZEN", "3D IN WORK", undefined, "3D OBSOLETE", "",
    "", "3D FROZEN"]);
  // Owner assente nello space Fornitori: l'uscita da RELEASED è bloccata con il motivo.
  assert.match(results[3].detail, /serve il ruolo Owner o Administrator nello space Fornitori/);
  assert.deepEqual(results.map(r => r.observed?.kind), ["product", "product", "product", undefined, "product", "drawing", "product", "product"]);
  // Approvazione scritta nel promote verso RELEASED, svuotata nel demote verso FROZEN, invariata verso OBSOLETE.
  assert.equal(results[6].observed.approval.ApprovedBy, "Utente Demo");
  assert.match(results[6].observed.approval.ApprovedDate, /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}:\d{2}$/);
  assert.deepEqual(results[7].observed.approval, { ApprovedBy: "", ApprovedDate: "" });
  assert.equal(results[4].observed.approval.ApprovedBy, "Utente Demo");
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
  const { api, run, calls, plan } = fixture({ watermark: "3D FROZEN" });
  plan.target = "FROZEN";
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
        if (status === "ROLLED_BACK") Object.assign(item, { watermark: "custom", approval: { ApprovedBy: "", ApprovedDate: "" } });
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
    cestamp: "1", "dseno:EnterpriseAttributes": { MaturityWatermark: "old", ApprovedBy: "", ApprovedDate: "" } };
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
        { name: "what/ds6w:kind", value: "3DPart" }, { name: "type_icon_url", value: "https://r123-eu1-space.3dexperience.3ds.com/enovia/snresources/images/icons/small/I_3DPart.png" },
        { name: "preview_url", value: "https://r123-eu1-dos.3dexperience.3ds.com:443/dos/webservices/file/ldvspace2dt/ABC/downloadurl?signature=x&redirect=true" }] }] });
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
  return { calls, item, api: cloud(waf, service, { ...me, name: "Davide Centomo" }) };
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
  // Lettura iniziale con il ruolo corrente, transizioni lette con ogni ruolo candidato (Leader e Owner),
  // approvazione da IN_WORK scritta e cambio di stato eseguito con il ruolo corrente (Leader).
  assert.equal(plan.access.context, leaderContext);
  assert.equal(plan.access.write.after, false);
  assert.equal(plan.access.move.context, leaderContext);
  const contextOf = c => decodeURIComponent(c.headers.SecurityContext);
  assert.deepEqual(calls.filter(c => c.endpoint.pathname.endsWith("getNextStates")).map(contextOf), [leaderContext, ownerContext, leaderContext]);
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
  const bodies = calls.filter(c => c.body && c !== search).map(c => c.body);
  const date = bodies[3]["dseno:EnterpriseAttributes"].ApprovedDate;
  assert.match(date, /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}:\d{2}$/);
  assert.deepEqual(bodies, [
    { data: [{ id }] }, { data: [{ id }] }, { data: [{ id }] },
    { cestamp: "1", "dseno:EnterpriseAttributes": { ApprovedBy: "Davide Centomo", ApprovedDate: date, MaturityWatermark: "" } },
    { data: [{ id, nextState: "Released" }] }
  ]);
  assert.equal(calls.at(-1).method, "GET");
  // Colonne di Content Explorer dall'indice 6W.
  assert.equal(plan.latest, false);
  assert.equal(plan.reservedBy, "Davide Centomo");
  assert.equal(plan.part, true);
  assert.match(plan.typeIcon, /I_3DPart/);
  // Miniatura di Content Explorer: URL firmato del servizio DOS chiesto con select_file "thumbnail_2d".
  assert.deepEqual(search.body.select_file, ["icon", "thumbnail_2d"]);
  assert.match(plan.thumbnail, /^https:\/\/r123-eu1-dos\.3dexperience\.3ds\.com:443\/dos\//);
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
  const { api, plan, run, calls } = fixture({ state: "FROZEN", watermark: "3D FROZEN" });
  api.nextStates = async () => ["RELEASED", "IN_WORK"];
  const options = (await preview(api, id)).options;
  assert.deepEqual(options, ["RELEASED", "IN_WORK"]);
  plan.target = "IN_WORK";
  const events = [];
  assert.equal((await execute(api, plan, false, e => events.push(e))).status, "COMPLETED");
  assert.deepEqual(calls, [["PATCH", "3D IN WORK", "1"], ["POST", "IN_WORK"]]);
  assert.ok(events.some(e => e.event === "DEMOTE"));
});

test("from OBSOLETE: change state first, then PATCH in the target state with the new stamp", async () => {
  const fx = fixture({ state: "OBSOLETE", watermark: "3D OBSOLETE" });
  fx.plan.target = "RELEASED";
  fx.api.nextStates = async () => ["RELEASED"];
  // Scrittura negata finché l'oggetto è OBSOLETE.
  const write = fx.api.write;
  fx.api.write = (...args) => { if (fx.item.state === "OBSOLETE") refusal(); return write(...args); };
  fx.api.promote = async (key, target) => { fx.calls.push(["POST", target]); fx.item.state = target; fx.item.stamp = "5"; };
  assert.equal((await fx.run()).status, "COMPLETED");
  assert.deepEqual(fx.calls, [["POST", "RELEASED"], ["PATCH", "", "5"]]);
  assert.equal(fx.item.watermark, "");

  const dry = fixture({ state: "OBSOLETE", watermark: "3D OBSOLETE" });
  dry.plan.target = "RELEASED";
  dry.api.nextStates = async () => ["RELEASED"];
  const preview = await execute(dry.api, dry.plan);
  assert.equal(preview.status, "DRY_RUN");
  assert.match(preview.detail, /dopo il cambio di stato/);
});

test("from OBSOLETE: refused change writes nothing, failed PATCH never reverts the state", async () => {
  const refused = fixture({ state: "OBSOLETE", watermark: "3D OBSOLETE" });
  refused.plan.target = "RELEASED";
  refused.api.nextStates = async () => ["RELEASED"];
  refused.api.promote = refusal;
  assert.equal((await refused.run()).status, "FAILED");
  assert.deepEqual(refused.calls, []);

  for (const write of [refusal, timeout]) {
    const fx = fixture({ state: "OBSOLETE", watermark: "3D OBSOLETE" });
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
    "dsdrw:EnterpriseAttributes": { MaturityWatermark: "", ApprovedBy: "Anna", ApprovedDate: "01/02/2026 09:00:00" } };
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
  assert.deepEqual(read.approval, { ApprovedBy: "Anna", ApprovedDate: "01/02/2026 09:00:00" });
  assert.equal(new URL(calls[0].url).pathname, "/enovia/resources/v1/modeler/dsdrw/dsdrw:Drawing/" + id);
  assert.equal(new URL(calls[0].url).searchParams.get("$mask"), "dsmvdrw:DrawingMask.Details");
  const patched = await hinted.write(id, "OBSOLETE", "7");
  assert.equal(patched.stamp, "8");
  assert.equal(patched.item.stamp, "8");
  assert.equal(new URL(calls.at(-1).url).searchParams.get("$mask"), "dsmvdrw:DrawingMask.Details");
  assert.deepEqual(calls.at(-1).body, { cestamp: "7", "dsdrw:EnterpriseAttributes": { MaturityWatermark: "OBSOLETE" } });
  await hinted.write(id, "2D IN WORK", "8", undefined, { ApprovedBy: "", ApprovedDate: "" });
  assert.deepEqual(calls.at(-1).body, { cestamp: "8", "dsdrw:EnterpriseAttributes": { ApprovedBy: "", ApprovedDate: "", MaturityWatermark: "2D IN WORK" } });

  calls.length = 0;
  const unknown = cloud(waf, service, me);
  assert.equal((await unknown.read(id)).kind, "drawing");
  assert.deepEqual(calls.map(c => new URL(c.url).pathname.split("/").at(-2)), ["dseng:EngItem", "dsdrw:Drawing"]);
});

test("write state and role: the state where the attributes are writable with the lowest role, source state on a tie", () => {
  const item = { state: "IN_WORK", space: "Team A", organization: "Company" };
  const L = "VPLMProjectLeader", O = "VPLMProjectAdministrator";
  // Ruolo corrente in PRIVATE e IN_WORK, Owner in FROZEN e RELEASED, nessuna scrittura in OBSOLETE.
  for (const [state, target, writeRole, after] of [["PRIVATE", "IN_WORK", L, false], ["IN_WORK", "FROZEN", L, false],
    ["FROZEN", "RELEASED", O, false], ["IN_WORK", "RELEASED", L, false], ["FROZEN", "IN_WORK", L, true],
    ["IN_WORK", "PRIVATE", L, false], ["RELEASED", "OBSOLETE", O, false], ["RELEASED", "FROZEN", O, false],
    ["RELEASED", "IN_WORK", L, true], ["OBSOLETE", "RELEASED", O, true], ["OBSOLETE", "FROZEN", O, true],
    ["OBSOLETE", "IN_WORK", L, true]]) {
    const access = accessFor(me, { ...item, state }, target);
    const name = state + "→" + target;
    assert.equal(access.write.role, writeRole, name);
    assert.equal(access.write.after, after, name);
    assert.equal(access.write.context, writeRole + ".Company.Team A", name);
    // Senza informazioni sulle transizioni per ruolo, il cambio di stato usa il ruolo più basso.
    assert.equal(access.move.role, L, name);
    assert.equal(access.error, undefined, name);
  }
  // Cambio di stato: il ruolo più basso con cui getNextStates offre la destinazione.
  const both = accessFor(me, { ...item, state: "RELEASED" }, "IN_WORK", { [L]: [], [O]: ["IN_WORK"] });
  assert.deepEqual([both.write.role, both.write.after, both.move.role, both.label], [L, true, O, "Leader + Owner"]);
  assert.match(accessFor(me, { ...item, state: "RELEASED" }, "IN_WORK", { [L]: [], [O]: [] }).error, /Nessun ruolo.*Team A/);
  // Owner assente nello space dell'oggetto: uscita da RELEASED verso OBSOLETE bloccata con il motivo.
  const noOwner = { ...me, couples: new Set([leaderContext, "VPLMProjectLeader.Company.Other"]) };
  assert.match(accessFor(noOwner, { ...item, state: "RELEASED" }, "OBSOLETE").error, /serve il ruolo Owner o Administrator nello space Team A/);
  // Senza Owner: FROZEN → RELEASED bloccato; il demote da RELEASED a IN_WORK resta possibile, scritto in IN_WORK con il Leader.
  assert.match(accessFor(noOwner, { ...item, state: "FROZEN" }, "RELEASED").error, /in Congelato serve il ruolo Owner o Administrator/);
  const leaderOnly = accessFor(noOwner, { ...item, state: "RELEASED" }, "IN_WORK", { [L]: ["IN_WORK"] });
  assert.deepEqual([leaderOnly.write.role, leaderOnly.write.after, leaderOnly.move.role, leaderOnly.error], [L, true, L, undefined]);
  assert.match(accessFor(me, { ...item, space: "Other" }, "PRIVATE").error, /Leader.*Other/);
  // Administrator: scrive in FROZEN e RELEASED se manca l'Owner, ed è l'unico che scrive in OBSOLETE.
  const A = "VPLMAdmin", adminContext = A + ".Company.Team A";
  const admin = { ...me, couples: new Set([leaderContext, adminContext]) };
  const viaAdmin = accessFor(admin, { ...item, state: "FROZEN" }, "RELEASED");
  assert.deepEqual([viaAdmin.write.role, viaAdmin.write.after, viaAdmin.write.context, viaAdmin.label], [A, false, adminContext, "Leader + Administrator"]);
  assert.deepEqual([accessFor(admin, { ...item, state: "OBSOLETE" }, "RELEASED").write.role,
    accessFor(admin, { ...item, state: "OBSOLETE" }, "RELEASED").write.after], [A, false]);
  // Con Owner e Administrator: da OBSOLETE a RELEASED si preferisce l'Owner, dopo il cambio.
  const all = { ...me, couples: new Set([leaderContext, ownerContext, adminContext]) };
  const obsolete = accessFor(all, { ...item, state: "OBSOLETE" }, "RELEASED");
  assert.deepEqual([obsolete.write.role, obsolete.write.after], [O, true]);
  assert.deepEqual([accessFor(all, { ...item, state: "RELEASED" }, "OBSOLETE").write.role,
    accessFor(all, { ...item, state: "RELEASED" }, "OBSOLETE").write.after], [O, false]);
  // Contesto scelto Owner: da FROZEN a IN_WORK si scrive comunque in IN_WORK con il ruolo meno potente impersonabile.
  const owner = { ...me, preferred: { ...me.preferred, role: O } };
  const down = accessFor(owner, { ...item, state: "FROZEN" }, "IN_WORK");
  assert.deepEqual([down.write.role, down.write.after, down.move.role, down.label], [L, true, L, "Leader"]);
  const C = "VPLMContributor", contributor = { ...owner, couples: new Set([C + ".Company.Team A", ownerContext]) };
  const viaContributor = accessFor(contributor, { ...item, state: "FROZEN" }, "IN_WORK", { [C]: ["IN_WORK"], [O]: ["IN_WORK", "RELEASED"] });
  assert.deepEqual([viaContributor.write.role, viaContributor.write.after, viaContributor.move.role], [C, true, C]);
  // Solo Owner nello space: in IN_WORK scrive l'Owner, a parità prima del cambio di stato.
  const onlyOwner = { ...owner, couples: new Set([ownerContext]) };
  assert.deepEqual([accessFor(onlyOwner, { ...item, state: "RELEASED" }, "IN_WORK").write.role,
    accessFor(onlyOwner, { ...item, state: "RELEASED" }, "IN_WORK").write.after], [O, false]);
  // Reader non scrive: senza altri ruoli la riga è bloccata.
  const reader = { ...me, couples: new Set(["VPLMViewer.Company.Team A"]) };
  assert.match(accessFor(reader, { ...item, state: "IN_WORK" }, "FROZEN").error, /Contributor o Author o Leader/);
});

test("operation runs in the object's space: attributes with the write role, transitions with the move role", async () => {
  const { api, calls, item } = mockService(0, { data: [{ id, nextStates: ["Obsolete", "Frozen"] }] });
  item.state = "Released";
  const plan = await preview(api, id);
  assert.deepEqual(plan.options, ["OBSOLETE", "FROZEN"]);
  assert.equal(plan.access.write.context, ownerContext);
  assert.equal(plan.access.move.context, leaderContext);
  calls.length = 0;
  await execute(api, plan, true);
  assert.ok(calls.length > 0);
  for (const c of calls) assert.equal(decodeURIComponent(c.headers.SecurityContext),
    c.endpoint.pathname.endsWith("getNextStates") ? leaderContext : ownerContext);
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

test("language follows 3DEXPERIENCE: all platform languages, state names as on the tenant, others fall back to English", async () => {
  const { setLanguage, t, stateLabel } = mod.exports;
  try {
    assert.equal(setLanguage("it-IT"), "it");
    assert.equal(stateLabel("IN_WORK"), "In corso");
    assert.equal(t("Ruolo {0} non assegnato nello space {1}.", "Owner", "Design"), "Ruolo Owner non assegnato nello space Design.");
    assert.equal(setLanguage("en"), "en");
    assert.equal(stateLabel("IN_WORK"), "In Work");
    assert.equal(t("Ruolo {0} non assegnato nello space {1}.", "Owner", "Design"), "Role Owner is not assigned in space Design.");
    assert.match(accessFor({ ...me, couples: new Set([leaderContext]) }, { state: "RELEASED", space: "Team A", organization: "Company" },
      "OBSOLETE").error, /in Released requires role Owner or Administrator in space Team A/);
    const dry = await execute(demo(), { id: "x", target: "FROZEN", access: { error: t("Approvazione scritta.") } });
    assert.equal(dry.detail, "Approval written.");
    // Nomi degli stati letti sul tenant (lifecycle/maturity/getStatesAttributes, stateUserName) il 19/12/2026.
    const expected = {
      en: ["Draft", "In Work", "Frozen", "Released", "Obsolete"], it: ["Bozza", "In corso", "Congelato", "Rilasciato", "Obsoleto"],
      fr: ["Brouillon", "En traitement", "Figé", "Distribué", "Obsolète"], de: ["Entwurf", "In Arbeit", "Eingefroren", "Freigegeben", "Veraltet"],
      es: ["Borrador", "En curso", "Congelado", "Emitido", "Obsoleto"], ja: ["ドラフト", "作業中", "凍結", "リリース済み", "廃版"],
      ko: ["초안", "작업 중", "동결됨", "릴리즈됨", "폐기"], pt: ["Rascunho", "Em trabalho", "Congelado", "Liberado", "Obsoleto"],
      ru: ["Создать", "В работе", "Заморожено", "Выпущено", "Устарело"], zh: ["草稿", "工作中", "冻结", "已发布", "作废"],
      cs: ["Koncept", "Probíhá práce", "Zmrazeno", "Uvolněno", "Neaktuální"], "zh-TW": ["草稿", "工作中", "凍結", "已發佈", "廢止"],
      pl: ["Wersja robocza", "Przetwarzanie", "Zamrożony", "Zwolniono", "Nieaktualne"], tr: ["Taslak", "Çalışmada", "Donduruldu", "Yayınlandı", "Eski"]
    };
    for (const [code, names] of Object.entries(expected)) {
      assert.equal(setLanguage(code), code);
      assert.deepEqual(["PRIVATE", "IN_WORK", "FROZEN", "RELEASED", "OBSOLETE"].map(stateLabel), names, code);
      if (code !== "it") assert.notEqual(t("Cambia stato"), "Cambia stato", code);
    }
    assert.equal(setLanguage("de_DE"), "de");
    assert.equal(t("Ruolo {0} non assegnato nello space {1}.", "Owner", "Design"), "Rolle Owner im Bereich Design nicht zugewiesen.");
    assert.equal(setLanguage("pt-BR"), "pt");
    assert.equal(setLanguage("zh_CN"), "zh");
    assert.equal(setLanguage("zh-Hant"), "zh-TW");
    assert.equal(setLanguage("zh_TW"), "zh-TW");
    assert.equal(setLanguage("nl"), "en");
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

test("approval values: promote to RELEASED approves, work states clear, OBSOLETE keeps; date as DD/MM/YYYY HH:MM:SS", () => {
  const { approvalFor, approvalDate, watermarkFor } = mod.exports;
  for (const from of ["PRIVATE", "IN_WORK", "FROZEN"])
    assert.deepEqual(approvalFor(from, "RELEASED", "Davide Centomo", "d"), { ApprovedBy: "Davide Centomo", ApprovedDate: "d" });
  for (const [from, to] of [["RELEASED", "FROZEN"], ["RELEASED", "IN_WORK"], ["OBSOLETE", "PRIVATE"], ["IN_WORK", "FROZEN"]])
    assert.deepEqual(approvalFor(from, to, "x", "d"), { ApprovedBy: "", ApprovedDate: "" }, from + "→" + to);
  assert.equal(approvalFor("RELEASED", "OBSOLETE", "x", "d"), undefined);
  assert.equal(approvalFor("OBSOLETE", "RELEASED", "x", "d"), undefined);
  assert.equal(approvalDate(new Date(2026, 11, 22, 18, 5, 7)), "22/12/2026 18:05:07");
  assert.equal(approvalDate(new Date(2026, 0, 5, 0, 7, 3)), "05/01/2026 00:07:03");
  assert.deepEqual(["PRIVATE", "IN_WORK", "FROZEN", "RELEASED", "OBSOLETE"].map(s => watermarkFor(s, "product")),
    ["3D PRIVATE", "3D IN WORK", "3D FROZEN", "", "3D OBSOLETE"]);
  assert.deepEqual(["IN_WORK", "RELEASED"].map(s => watermarkFor(s, "drawing")), ["2D IN WORK", ""]);
});

test("promote to RELEASED writes ApprovedBy and ApprovedDate in the watermark PATCH, before changeState", async () => {
  const { run, calls, extras, item } = fixture({ state: "FROZEN", watermark: "3D FROZEN" });
  assert.equal((await run()).status, "COMPLETED");
  assert.deepEqual(calls, [["PATCH", "", "1"], ["POST", "RELEASED"]]);
  assert.equal(extras[0].ApprovedBy, "Davide Centomo");
  assert.match(extras[0].ApprovedDate, /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}:\d{2}$/);
  assert.equal(item.approval.ApprovedBy, "Davide Centomo");
  // Watermark già corretto: il PATCH parte comunque per l'approvazione.
  const again = fixture({ state: "FROZEN", watermark: "" });
  assert.equal((await again.run()).status, "COMPLETED");
  assert.equal(again.calls[0][0], "PATCH");
  // Senza utente, o senza gli attributi sul Physical Product, l'approvazione è bloccata prima di scrivere.
  const nouser = fixture();
  nouser.api.user = "";
  assert.equal((await nouser.run()).status, "BLOCKED");
  const missing = fixture({ approval: undefined });
  const outcome = await missing.run();
  assert.equal(outcome.status, "BLOCKED");
  assert.match(outcome.detail, /ApprovedBy e ApprovedDate assenti/);
  // Anche lo svuotamento in un demote richiede i due attributi: senza, la riga è bloccata.
  const demote = fixture({ state: "RELEASED", watermark: "", approval: undefined });
  demote.plan.target = "IN_WORK";
  demote.api.nextStates = async () => ["IN_WORK"];
  assert.equal((await demote.run()).status, "BLOCKED");
  assert.deepEqual([...nouser.calls, ...missing.calls, ...demote.calls], []);
  // Drawing: stesse regole dei Physical Product.
  const drawing = fixture({ kind: "drawing", state: "FROZEN", watermark: "2D FROZEN" });
  assert.equal((await drawing.run()).status, "COMPLETED");
  assert.deepEqual(drawing.calls, [["PATCH", "", "1"], ["POST", "RELEASED"]]);
  assert.equal(drawing.extras[0].ApprovedBy, "Davide Centomo");
  const noAttributes = fixture({ kind: "drawing", state: "FROZEN", watermark: "2D FROZEN", approval: undefined });
  assert.equal((await noAttributes.run()).status, "BLOCKED");
});

test("demote from RELEASED clears the approval after the state change, with the write role of the target state", async () => {
  const fx = fixture({ state: "RELEASED", watermark: "", space: "Team A", organization: "Company",
    approval: { ApprovedBy: "Anna", ApprovedDate: "01/02/2026 09:00:00" } });
  fx.plan.target = "IN_WORK";
  fx.plan.access = accessFor(me, fx.plan, "IN_WORK");
  fx.api.nextStates = async () => ["IN_WORK", "OBSOLETE"];
  const contexts = [];
  const write = fx.api.write, promote = fx.api.promote;
  fx.api.write = (...args) => { contexts.push(["PATCH", args[3]]); return write(...args); };
  fx.api.promote = (...args) => { contexts.push(["POST", args[2]]); fx.item.stamp = "5"; return promote(...args); };
  assert.equal((await fx.run()).status, "COMPLETED");
  assert.deepEqual(fx.calls, [["POST", "IN_WORK"], ["PATCH", "3D IN WORK", "5"]]);
  assert.deepEqual(fx.extras, [{ ApprovedBy: "", ApprovedDate: "" }]);
  assert.deepEqual(contexts, [["POST", leaderContext], ["PATCH", leaderContext]]);
  // RELEASED → FROZEN: Owner in entrambi gli stati, si scrive prima del cambio (svuotando l'approvazione).
  const frozen = fixture({ state: "RELEASED", watermark: "", space: "Team A", organization: "Company",
    approval: { ApprovedBy: "Anna", ApprovedDate: "01/02/2026 09:00:00" } });
  frozen.plan.target = "FROZEN";
  frozen.plan.access = accessFor(me, frozen.plan, "FROZEN");
  frozen.api.nextStates = async () => ["FROZEN"];
  assert.equal((await frozen.run()).status, "COMPLETED");
  assert.deepEqual(frozen.calls, [["PATCH", "3D FROZEN", "1"], ["POST", "FROZEN"]]);
  assert.equal(frozen.plan.access.write.context, ownerContext);
  // Verso OBSOLETE l'approvazione resta: solo il watermark, scritto in RELEASED con l'Owner.
  const obsolete = fixture({ state: "RELEASED", watermark: "", space: "Team A", organization: "Company",
    approval: { ApprovedBy: "Anna", ApprovedDate: "01/02/2026 09:00:00" } });
  obsolete.plan.target = "OBSOLETE";
  obsolete.plan.access = accessFor(me, obsolete.plan, "OBSOLETE");
  obsolete.api.nextStates = async () => ["OBSOLETE"];
  assert.equal((await obsolete.run()).status, "COMPLETED");
  assert.deepEqual(obsolete.calls, [["PATCH", "3D OBSOLETE", "1"], ["POST", "OBSOLETE"]]);
  assert.deepEqual(obsolete.extras, [undefined]);
  assert.equal(obsolete.plan.access.write.context, ownerContext);
});

test("refused approval restores watermark and the previous approval values", async () => {
  const approval = { ApprovedBy: "Anna", ApprovedDate: "01/02/2026 09:00:00" };
  const { api, run, calls, extras, item } = fixture({ approval: { ...approval } });
  api.promote = refusal;
  assert.equal((await run()).status, "ROLLED_BACK");
  assert.deepEqual(calls[1], ["PATCH", "custom", "2"]);
  assert.deepEqual(extras[1], approval);
  assert.deepEqual(item.approval, approval);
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
  // Una chiamata per ruolo candidato (Leader e Owner), con entrambi gli oggetti.
  const next = calls.filter(c => c.url.includes("getNextStates"));
  assert.equal(next.length, 2);
  for (const c of next) assert.deepEqual(c.body, { data: [{ id }, { id: second }] });
  const search = calls.filter(c => c.url.includes("/federated/search"));
  assert.equal(search.length, 1);
  assert.equal(search[0].body.query, "physicalid:" + id + " OR physicalid:" + second);
  const refused = make(true);
  const again = await Promise.all([preview(refused.api, id), preview(refused.api, second)]);
  assert.deepEqual(again.map(p => p.options), [["FROZEN"], ["FROZEN"]]);
  assert.deepEqual(refused.calls.filter(c => c.url.includes("getNextStates")).map(c => c.body.data.length).sort(), [1, 1, 1, 1, 2, 2]);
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
    svc.ids.map(key => [key, "1", "3D FROZEN"]));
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

test("version AA.MM.GG BUILD in the document title, equal to the latest changelog entry", () => {
  const { release } = mod.exports;
  const changelog = JSON.parse(fs.readFileSync(path.join(__dirname, "src", "changelog.json"), "utf8"));
  assert.match(release.version, /^\d\d\.\d\d\.\d\d \d{3}$/);
  assert.equal(release.version, changelog[0].version);
  assert.equal(html.match(/<title>([^<]*)<\/title>/)[1], "Smart Lifecycle " + release.version);
  assert.deepEqual(release.changelog.map(e => e.version), changelog.map(e => e.version));
});

test("guide and release notes in every language, with state and command names of that language", () => {
  const { release, guide, setLanguage, t, stateLabel } = mod.exports;
  const ids = release.changelog.flatMap(e => e.items.map(x => x.id));
  for (const lang of ["it", "en", "fr", "de", "es", "ja", "ko", "pt", "ru", "zh", "zh-TW", "cs", "pl", "tr"]) {
    setLanguage(lang);
    const { help, changes } = guide();
    assert.equal(help.length, 11, lang);
    for (const id of ids) assert.ok(changes[id], lang + " " + id);
    assert.ok(help.flat().some(text => text.includes("[[RELEASED]]")), lang);
    assert.notEqual(stateLabel("RELEASED"), "RELEASED", lang);
    if (lang !== "it") assert.notEqual(t("Guida"), "Guida", lang);
  }
  setLanguage("it");
});

test("selection shared with the dashboard in the Content Explorer format (ENOVIA - Information)", () => {
  const { selectionMessage } = mod.exports;
  const message = selectionMessage([{ id, kind: "product", title: "BL001" }, { id: "B".repeat(32), kind: "drawing", title: "BL001-1" }],
    { platformId: "R123", widgetId: "w1", sharedId: "", appId: "X3D" });
  assert.deepEqual(message.data.paths, [[id], ["B".repeat(32)]]);
  assert.equal(message.data.tenant, "R123");
  assert.equal(message.data.version, "1.1");
  assert.deepEqual(message.data.attributes[id], { type: "VPMReference", label: "BL001", serviceId: "3DSpace", source: "3dspace" });
  assert.equal(message.data.attributes["B".repeat(32)].type, "Drawing");
  assert.equal(message.metadata.originWidgetId, "w1");
  assert.equal(message.metadata.appid, "/X3D");
  assert.match(message.metadata.uid, /^[0-9a-f-]{36}$/);
});

test("pinned columns as in Content Explorer: Title pinned left by default, left pins first, right pins last, sticky offsets", () => {
  const { columnLayout, defaultPins } = mod.exports;
  const columns = [{ key: "select", width: 34, fixed: true }, { key: "title", width: 155 }, { key: "thumbnail", width: 100 },
    { key: "revision", width: 73 }, { key: "watermark", width: 170 }, { key: "outcome", width: 240 }];
  const keys = layout => layout.order.map(c => c.key);
  let layout = columnLayout(columns, defaultPins);
  assert.deepEqual(keys(layout), ["select", "title", "thumbnail", "revision", "watermark", "outcome"]);
  assert.deepEqual(layout.sticky.map(x => [x.key, x.index, x.side, x.offset]), [["select", 0, "left", 0], ["title", 1, "left", 34]]);
  layout = columnLayout(columns, { revision: "left", title: "left", watermark: "right", outcome: "right" });
  assert.deepEqual(keys(layout), ["select", "title", "revision", "thumbnail", "watermark", "outcome"]);
  assert.deepEqual(layout.sticky.map(x => [x.key, x.index, x.side, x.offset]), [["select", 0, "left", 0], ["title", 1, "left", 34],
    ["revision", 2, "left", 189], ["outcome", 5, "right", 0], ["watermark", 4, "right", 240]]);
  // "Nessun elemento fissato" su Titolo: resta fissa solo la casella di selezione.
  layout = columnLayout(columns, {});
  assert.deepEqual(layout.sticky.map(x => x.key), ["select"]);
  assert.deepEqual(keys(layout), columns.map(c => c.key));
});

test("external service probes: direct call via WAFData.request, proxied call via proxifiedRequest, failures reported", async () => {
  const { probe, probes } = mod.exports;
  const calls = [];
  let clock = 1000;
  const now = () => (clock += 50);
  const waf = {
    request(url, options) { calls.push(["request", url, options]); options.onComplete({ url }); },
    proxifiedRequest(url, options) { calls.push(["proxy", url, options]); options.onFailure(Error("NetworkError 502"), { error: { code: 502 } }); }
  };
  const direct = await probe(waf, "direct", now);
  assert.equal(direct.ok, true);
  assert.equal(direct.ms, 50);
  assert.deepEqual(direct.data, { url: probes.direct.url });
  assert.equal(calls[0][0], "request");
  assert.match(calls[0][1], /^https:\/\/httpbin\.org\/get/);
  assert.equal(calls[0][2].method, "GET");
  assert.equal(calls[0][2].proxy, undefined);
  const proxied = await probe(waf, "proxy", now);
  assert.equal(proxied.ok, false);
  assert.match(proxied.detail, /502/);
  assert.equal(calls[1][0], "proxy");
  assert.match(calls[1][1], /^https:\/\/api\.frankfurter\.dev\/v1\/latest/);
  assert.equal(calls[1][2].proxy, "ajax");
  assert.ok(calls[1][2].timeout <= 25000);
  // Timeout e eccezioni diventano esiti non riusciti, mai promesse rifiutate.
  const late = await probe({ request(url, options) { options.onTimeout(); options.onComplete({}); } }, "direct", now);
  assert.equal(late.ok, false);
  const broken = await probe({}, "proxy", now);
  assert.equal(broken.ok, false);
});
