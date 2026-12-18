const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// Exercise exactly the inline script that the admin uploads.
const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
const script = html.match(/<script[^>]*>([\s\S]*?)<\/script>/)[1];
const mod = {};
new Function("module", script)(mod);
const { execute, preview, demo, parseDrop, contexts, cloud, discover } = mod.exports;

const id = "ABCDEF0123456789ABCDEF0123456789";
const service = { platformId: "R123", url: "https://r123-eu1-space.3dexperience.3ds.com/enovia" };
const context = "VPLMProjectLeader.Company.Team A";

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
  assert.deepEqual(await contexts({ authenticatedRequest(url, options) {
    assert.match(url, /pno\/person\?current=true&select=collabspaces&tenant=R123/);
    const pair = { role: { name: "VPLMProjectLeader" }, organization: { name: "Company" } };
    options.onComplete({ collabspaces: [{ name: "Team A", couples: [pair, pair] }] });
  } }, service), [context]);
  assert.throws(() => cloud({}, { ...service, url: service.url.replace(".com/", ".com.example/") }, context));
});

function fixture(overrides = {}) {
  const item = { id, title: "Test", revision: "A", state: "IN_WORK", watermark: "custom", stamp: "1", ...overrides };
  const calls = [], events = [];
  const api = {
    async read() { return { ...item }; },
    async nextStates() { return ["PRIVATE", "FROZEN", "RELEASED", "UNKNOWN"]; },
    async write(key, value, stamp) {
      calls.push(["PATCH", value, stamp]);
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

test("dry run by default, backward and unknown states excluded", async () => {
  const { api, calls } = fixture();
  const plan = await preview(api, id);
  assert.deepEqual(plan.options, ["FROZEN", "RELEASED"]);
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
  assert.deepEqual(results.map(r => r.status), ["COMPLETED", "COMPLETED", "ROLLED_BACK", "BLOCKED", "COMPLETED"]);
  assert.deepEqual(results.map(r => r.observed.watermark), ["IN_WORK", "FROZEN", "IN_WORK", "FROZEN", "OBSOLETE"]);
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

function mockService(httpStatus = 0, nextStates = { results: [{ id, maturityState: "In Work", nextStates: ["Released"] }] }) {
  const calls = [];
  const item = { id, title: "Test", type: "VPMReference", state: "In Work", revision: "B",
    cestamp: "1", "dseno:EnterpriseAttributes": { MaturityWatermark: "old" } };
  const waf = { authenticatedRequest(url, options) {
    const { method, headers, onComplete, onFailure } = options;
    const endpoint = new URL(url);
    const body = options.data && JSON.parse(options.data);
    calls.push({ endpoint, method, headers, body });
    if (url.includes("application/CSRF")) return onComplete({ csrf: { value: "private-token" } });
    if (url.includes("getNextStates")) return onComplete(nextStates);
    if (url.includes("changeState")) {
      if (httpStatus) return onFailure({ httpStatus });
      item.state = "RELEASED";
      return onComplete({ success: true });
    }
    if (method === "PATCH") {
      Object.assign(item, body);
      item.cestamp = String(Number(item.cestamp) + 1);
    }
    onComplete({ member: [item] });
  } };
  return { calls, item, api: cloud(waf, service, context) };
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
  for (const { endpoint, method, headers } of calls) {
    assert.equal(endpoint.searchParams.get("tenant"), "R123");
    assert.equal(headers.SecurityContext, encodeURIComponent(context));
    if (method !== "GET") assert.equal(headers.ENO_CSRF_TOKEN, "private-token");
    assert.equal(headers["Accept-Language"], "en");
  }
  assert.deepEqual(calls.filter(c => c.body).map(c => c.body), [
    { data: [{ id }] }, { data: [{ id }] },
    { cestamp: "1", "dseno:EnterpriseAttributes": { MaturityWatermark: "" } },
    { data: [{ id, nextState: "Released" }] }
  ]);
  assert.equal(calls.at(-1).method, "GET");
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
  const api = cloud(waf, service, context);
  await assert.rejects(api.write(id, "FROZEN", "1"), e => e.rejected === true && /HTTP 400/.test(e.message) && /univoco/.test(e.message));
});
