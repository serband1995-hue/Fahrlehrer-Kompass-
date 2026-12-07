// W45_03 (Fehlersuche 06.12.2026): Server-Funktion admin-create-account – ohne Netz, mit Attrappe statt Datenbank, Anmeldedienst
// und Mail-Dienst (es geht keine echte Mail raus). Prüft:
//  * Fund 10: Neues Passwort nur in der eigenen Fahrschule; eine Leitung ohne Fahrschule darf keinem Zugang ohne Fahrschule
//    ein Passwort setzen (vorher galt null === null als gleiche Fahrschule). Einladung genauso.
//  * Fund 13: keine internen Fehlertexte an die App (neutrale deutsche Sätze), im Protokoll keine E-Mail-Adresse, Antwort von
//    Resend nicht im Protokoll; Einladungs-Mail höchstens 3 je Zugang und Tag (gestern zählt nicht, Fehlversand zählt nicht,
//    anderer Zugang eigene Grenze), ohne lesbaren Zähler keine Mail.
// Aufruf: node scripts/w45-rechte-fn-test.mjs   (Node 22.18+; sonst NODE_PATH=$(npm root -g) für typescript)
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
const require = createRequire(import.meta.url);
const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const FN = join(ROOT, "supabase/functions/admin-create-account/");
const mod = await import("node:module");
const strip = (q) => typeof mod.stripTypeScriptTypes === "function" ? mod.stripTypeScriptTypes(q, { mode: "strip" })
  : (() => { const ts = require("typescript"); return ts.transpileModule(q, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText; })();
const dir = mkdtempSync(join(tmpdir(), "w45r-"));
writeFileSync(join(dir, "regeln.mjs"), strip(readFileSync(FN + "regeln.ts", "utf8")));
writeFileSync(join(dir, "fn.mjs"), strip(readFileSync(FN + "index.ts", "utf8")
  .replace(/^import \{ createClient \} from .*$/m, "const { createClient } = globalThis.__supa;")
  .replace('from "./regeln.ts"', 'from "./regeln.mjs"')));

const FS = "11111111-1111-4111-8111-111111111111", FS2 = "22222222-2222-4222-8222-222222222222";
let P, auth, mails, logs, stoerung;
function neuStart() {
  P = [
    { id: "le", rolle: "fahrschule_admin", fahrschule_id: FS, aktiv: true, name: "Lea Leitung", email: "lea@muster.test" },
    { id: "le0", rolle: "fahrschule_admin", fahrschule_id: null, aktiv: true, name: "Lars Ohne", email: "lars@muster.test" },
    { id: "sa", rolle: "super_admin", fahrschule_id: null, aktiv: true, name: "Sam Admin", email: "sam@muster.test" },
    { id: "fl", rolle: "fahrlehrer", fahrschule_id: FS, aktiv: true, name: "Patrick Muster", email: "patrick@muster.test" },
    { id: "fl2", rolle: "fahrlehrer", fahrschule_id: FS, aktiv: true, name: "Rami Muster", email: "rami@muster.test" },
    { id: "fl0", rolle: "fahrlehrer", fahrschule_id: null, aktiv: true, name: "Neu Ohne", email: "neu@muster.test" }, // frisch angelegt, ohne Fahrschule
    { id: "flb", rolle: "fahrlehrer", fahrschule_id: FS2, aktiv: true, name: "Fremd Muster", email: "fremd@muster.test" },
    { id: "le2", rolle: "fahrschule_admin", fahrschule_id: FS, aktiv: true, name: "Lena Leitung", email: "lena@muster.test" },
  ];
  auth = Object.fromEntries(P.map((p) => [p.id, { id: p.id, email: p.email, app_metadata: { provider: "email" }, password: "alt" }]));
  mails = []; logs = []; stoerung = {};
}
neuStart();
function builder(tab) {
  const f = []; let einzel = false, ins = null, upd = null, del = false;
  const b = {
    select() { return b; }, eq(k, v) { f.push((r) => (r[k] ?? null) === v); return b; }, neq() { return b; }, gte() { return b; }, is() { return b; },
    ilike() { return b; }, in() { return b; }, limit() { return b; }, maybeSingle() { einzel = true; return b; },
    insert(z) { ins = z; return b; }, update(z) { upd = z; return b; }, delete() { del = true; return b; },
    then(ok, nein) {
      const fertig = (x) => Promise.resolve(x).then(ok, nein);
      if (tab !== "profiles") return fertig({ data: einzel ? null : [], count: 0, error: null });
      if (stoerung.profilLesen && !ins && !upd && !del) return fertig({ data: null, error: { message: "relation profiles timeout bei lea@muster.test" } });
      if (ins) { if (stoerung.profilAnlegen) return fertig({ data: null, error: { message: "duplicate key value violates profiles_pkey (x@y.de)" } }); P.push({ ...ins }); return fertig({ data: null, error: null }); }
      let rows = P.filter((r) => f.every((g) => g(r)));
      if (del) { P = P.filter((r) => !rows.includes(r)); return fertig({ data: null, error: null }); }
      if (upd) { rows.forEach((r) => Object.assign(r, upd)); return fertig({ data: null, error: null }); }
      return fertig({ data: einzel ? rows[0] || null : rows, error: null });
    },
  };
  return b;
}
const admin = {
  async createUser({ email, password }) {
    if (stoerung.anlegen) return { data: null, error: { message: stoerung.anlegen } };
    const id = "neu-" + Object.keys(auth).length; auth[id] = { id, email, app_metadata: { provider: "email" }, password }; return { data: { user: { id } }, error: null };
  },
  async updateUserById(id, w) {
    if (stoerung.passwort && w.password) return { data: null, error: { message: stoerung.passwort } };
    const u = auth[id]; if (!u) return { data: null, error: { message: "User not found" } };
    if (w.app_metadata) u.app_metadata = { ...u.app_metadata, ...w.app_metadata }; // GoTrue mischt app_metadata
    if (w.password) u.password = w.password; if (w.email) u.email = w.email;
    return { data: { user: u }, error: null };
  },
  async getUserById(id) { if (stoerung.zaehler) return { data: null, error: { message: "gotrue 500" } }; return auth[id] ? { data: { user: auth[id] }, error: null } : { data: null, error: { message: "not found" } }; },
  async generateLink({ email }) { return { data: { properties: { action_link: "https://x.supabase.co/auth/v1/verify?token=t&type=recovery&e=" + email } }, error: null }; },
  async deleteUser() { return { error: null }; },
};
globalThis.__supa = { createClient: () => ({
  from: builder,
  rpc: async (_n, a) => ({ data: a.secret_name === "resend_api_key" ? "re_test" : null, error: null }),
  auth: { getUser: async (t) => stoerung.token ? { data: null, error: { message: "invalid JWT: token is expired (sub " + t + ")" } } : auth[t] ? { data: { user: { id: t } }, error: null } : { data: null, error: { message: "bad jwt" } }, admin },
}) };
globalThis.fetch = async (url, opt) => { // Attrappe Mail-Dienst – keine echte Mail
  if (String(url).includes("resend")) {
    const b = JSON.parse(opt.body);
    if (stoerung.mail) return { ok: false, status: 422, text: async () => `{"message":"Invalid to: ${b.to[0]}"}` };
    mails.push(b.to[0]); return { ok: true, status: 200, text: async () => "{}" };
  }
  throw new Error("kein Netz im Test: " + url);
};
let handler;
globalThis.Deno = { env: { get: (k) => "x" }, serve: (fn) => { handler = fn; } };
const merk = (...a) => logs.push(a.map(String).join(" "));
console.warn = merk; console.error = merk;
await import(pathToFileURL(join(dir, "fn.mjs")).href);

let bad = 0, n = 0;
const ok = (name, e, i) => { n++; const a = JSON.stringify(e), b = JSON.stringify(i); if (a !== b) { bad++; process.stdout.write("ABWEICHUNG " + name + " erwartet " + a + " ist " + b + "\n"); } else process.stdout.write("ok  " + name + "\n"); };
const rufe = async (wer, body) => { const r = await handler(new Request("https://x/admin-create-account", { method: "POST", body: typeof body === "string" ? body : JSON.stringify({ requester_token: wer, ...body }) })); return { status: r.status, data: await r.json() }; };
const pw = async (wer, ziel) => { const r = await rufe(wer, { action: "reset_password", target_user_id: ziel }); return r.status === 200 ? (r.data.passwort ? "neu" : "?") : r.status; };
const einl = async (wer, ziel) => (await rufe(wer, { action: "send_invite", target_user_id: ziel })).status;
const keinMailImLog = () => !logs.some((l) => /@muster\.test|@y\.de|re_test/.test(l));

// ---- Fund 10: Passwort ----
ok("Leitung: Fahrlehrer der eigenen Fahrschule → neues Passwort", "neu", await pw("le", "fl"));
ok("Leitung: Fahrlehrer fremder Fahrschule → 403", 403, await pw("le", "flb"));
ok("Leitung: andere Leitung → 403", 403, await pw("le", "le2"));
ok("Leitung OHNE Fahrschule: Fahrlehrer ohne Fahrschule → 403 (vorher erlaubt)", 403, await pw("le0", "fl0"));
ok("… Passwort dabei nicht geändert", "alt", auth.fl0.password);
ok("Leitung OHNE Fahrschule: Einladung → 403 (wie vorher)", 403, await einl("le0", "fl0"));
ok("Super-Admin: Fahrlehrer ohne Fahrschule → neues Passwort", "neu", await pw("sa", "fl0"));
ok("Fahrlehrer: anderer Fahrlehrer → 403", 403, await pw("fl", "fl2"));

// ---- Fund 13: Fehlertexte ----
const ohneInterna = (t) => typeof t === "string" && !/@|JWT|duplicate|relation|timeout|gotrue|Error|sub /i.test(t);
let r = await rufe("le", { action: "reset_password", target_user_id: "fl" }); // erst normal
stoerung.passwort = "Password update failed for patrick@muster.test: pq: deadlock detected";
r = await rufe("le", { action: "reset_password", target_user_id: "fl" });
ok("Passwort-Fehler: 500 mit neutralem Text", [500, true], [r.status, ohneInterna(r.data.error)]);
ok("… Protokoll hat den Grund, aber ohne E-Mail", [true, true], [logs.some((l) => /deadlock/.test(l)), keinMailImLog()]);
stoerung = {};
stoerung.token = 1; r = await rufe("le", { action: "reset_password", target_user_id: "fl" }); stoerung = {};
ok("Anmeldung ungültig: 401 neutral", [401, "Anmeldung abgelaufen. Bitte neu anmelden."], [r.status, r.data.error]);
stoerung.profilLesen = 1; r = await rufe("le", { action: "reset_password", target_user_id: "fl" }); stoerung = {};
ok("Profil nicht lesbar: 500 neutral", [500, true], [r.status, ohneInterna(r.data.error)]);
stoerung.anlegen = "Database error saving new user (anna@muster.test)"; r = await rufe("le", { action: "create_account", email: "anna@muster.test", rolle: "fahrlehrer", name: "Anna Muster" }); stoerung = {};
ok("Anlegen kaputt: 500 neutral", [500, true], [r.status, ohneInterna(r.data.error)]);
stoerung.anlegen = "A user with this email address has already been registered"; r = await rufe("le", { action: "create_account", email: "anna@muster.test", rolle: "fahrlehrer" }); stoerung = {};
ok("Anlegen doppelt: 409 wie vorher", [409, "Diese E-Mail hat schon einen Zugang."], [r.status, r.data.error]);
stoerung.profilAnlegen = 1; r = await rufe("le", { action: "create_account", email: "anna@muster.test", rolle: "fahrlehrer" }); stoerung = {};
ok("Profil anlegen kaputt: 500 neutral", [500, true], [r.status, ohneInterna(r.data.error)]);
r = await rufe("le", "{kaputt");
ok("Unlesbare Anfrage: 500 neutral (vorher SyntaxError-Text)", [500, true], [r.status, ohneInterna(r.data.error)]);
r = await rufe("le", { action: "<script>x</script>" });
ok("Unbekannte Aktion: Eingabe nicht zurückgegeben", [400, "Unbekannte Aktion"], [r.status, r.data.error]);
ok("Protokoll: nirgends eine E-Mail-Adresse oder der Resend-Schlüssel", true, keinMailImLog());

// ---- Fund 13: Einladungen höchstens 3 je Zugang und Tag ----
neuStart();
stoerung.mail = 1;
ok("Mail-Dienst kaputt: 502", 502, await einl("le", "fl"));
ok("… Resend-Antwort (mit Empfänger) nicht im Protokoll", [true, true], [logs.some((l) => /Status 422/.test(l)), keinMailImLog()]);
ok("… Fehlversand zählt nicht", undefined, auth.fl.app_metadata.einladungen);
stoerung = {};
ok("Einladung 1", 200, await einl("le", "fl"));
ok("Einladung 2", 200, await einl("le", "fl"));
ok("Einladung 3", 200, await einl("le", "fl"));
r = await rufe("le", { action: "send_invite", target_user_id: "fl" });
ok("Einladung 4 am selben Tag → 429 mit Erklärung", [429, true], [r.status, /heute schon 3 Einladungen/.test(r.data.error)]);
ok("… nur 3 Mails verschickt", 3, mails.filter((m) => m === "patrick@muster.test").length);
ok("… app_metadata behält provider", "email", auth.fl.app_metadata.provider);
ok("Anderer Zugang hat eigene Grenze", 200, await einl("le", "fl2"));
const gestern = new Date(Date.now() - 36 * 3600 * 1000).toISOString();
auth.fl.app_metadata.einladungen = [gestern, gestern, gestern];
ok("Einladungen von gestern zählen nicht", 200, await einl("le", "fl"));
ok("… gespeichert nur die von heute", 1, auth.fl.app_metadata.einladungen.length);
stoerung.zaehler = 1;
const vorher = mails.length;
ok("Zähler nicht lesbar → keine Mail (502)", [502, vorher], [await einl("le", "fl2"), mails.length]);
stoerung = {};
r = await rufe("le", { action: "create_account", email: "neu2@muster.test", rolle: "fahrlehrer", name: "Neu Muster", einladung_senden: true });
const neuId = Object.keys(auth).find((k) => auth[k].email === "neu2@muster.test");
ok("Neuer Zugang mit Einladung: Mail raus, ohne Passwort, gezählt", [true, false, 1], [r.data.mail_gesendet, "passwort" in r.data, auth[neuId].app_metadata.einladungen.length]);
auth[neuId].app_metadata.einladungen = [1, 2, 3].map(() => new Date().toISOString());
ok("Grenze erreicht: Einladung 429, Passwort geht weiter", [429, "neu"], [await einl("le", neuId), await pw("le", neuId)]);
ok("Protokoll: nirgends eine E-Mail-Adresse", true, keinMailImLog());

console.log(bad ? `\nW45-Rechte-Funktion-Test: ${bad} von ${n} Abweichung(en)` : `\nW45-Rechte-Funktion-Test: alle ${n} Prüfungen gleich`);
process.exit(bad ? 1 : 0);
