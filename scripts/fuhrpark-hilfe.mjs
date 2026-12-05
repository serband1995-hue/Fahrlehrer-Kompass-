// W44: gemeinsame Starthilfe für Tests, die die App mit dem Bereich „Autos“ spielen (fuhrpark-test, rollen-test).
// Die App läuft mit dem echten Anmeldeweg. Datenbank: die Vorführ-Attrappe des Büros (gleiche Regeln wie die Migration) für die
// Fuhrpark-Tabellen und die Autos; alles andere antwortet leer. Keine Schülerdaten.
export const FS_APP = "fs-test-1";
export async function starteFuhrparkApp(page, { basis, fake, bauDaten, heute, nutzer = "fl-1", rolle = "fahrlehrer", fahrschule = FS_APP, profil: profilPlus = {}, vorbereiten } = {}) {
  const daten = bauDaten(heute);
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, body: "" }));
  await page.goto(basis + "index.html"); await page.waitForTimeout(700);
  await page.evaluate(([d, n, v]) => {
    d.tabellen.fahrschule_fahrzeuge.forEach((f) => { f.fahrlehrer_ids = f.id === "fz-1" ? ["fl-1"] : f.id === "fz-2" ? ["fl-2"] : []; });
    window.__FAKE = { tabellen: d.tabellen, konten: d.konten, session: { user: { id: n, email: n + "@example.org" } } };
    if (v) (new Function("F", v))(window.__FAKE);
  }, [daten, nutzer, vorbereiten ? vorbereiten.toString().replace(/^[^{]*{/, "").replace(/}\s*$/, "") : ""]);
  await page.addScriptTag({ content: fake });
  await page.evaluate(async ({ nutzer, rolle, fahrschule, profilPlus }) => {
    for (const id of ["loginOverlay", "splash"]) { const e = document.getElementById(id); if (e) e.style.display = "none"; }
    const user = { id: nutzer, email: nutzer + "@example.org" };
    const fakeClient = window.supabase.createClient();
    const eigen = (window.__FAKE.tabellen.profiles || []).find((p) => p.id === nutzer) || {};
    Object.assign(eigen, { rolle, fahrschule_id: fahrschule });
    const profil = Object.assign({ id: nutzer, name: eigen.name || "Ich Muster", email: user.email, fahrschule_id: fahrschule, aktiv: true, rolle, agb_akzeptiert_version: typeof AGB_VERSION !== "undefined" ? AGB_VERSION : "1.0" }, profilPlus);
    const antwort = (tab, einzeln) => {
      if (tab === "fahrschulen" && einzeln) return { data: { id: fahrschule, name: "Fahrschule Muster", aktiv: true, konfiguration: {} }, error: null };
      if (tab === "profiles" && einzeln) return { data: profil, error: null };
      if (tab === "profiles") return { data: [profil], error: null };
      return { data: einzeln ? null : [], error: null, count: 0 };
    };
    const baue = (tab) => {
      const st = { tab, art: "select", einzeln: false, werte: null };
      const q = new Proxy(function () {}, {
        get: (_t, k) => {
          if (k === "then") return (ok, nein) => Promise.resolve(st.art === "select" ? antwort(st.tab, st.einzeln) : { data: Array.isArray(st.werte) ? st.werte : (st.werte ? [st.werte] : []), error: null }).then(ok, nein);
          if (k === "single" || k === "maybeSingle") return () => { st.einzeln = true; return q; };
          if (["insert", "upsert", "update", "delete"].includes(k)) return (w) => { st.art = k; st.werte = w; return q; };
          return () => q;
        },
        apply: () => q,
      });
      return q;
    };
    const ECHT = ["fahrzeug_fristen", "fahrzeug_eintraege", "fahrzeug_eintrag_verursacher", "fahrschule_fahrzeuge"];
    const jetzt = new Date(), hm = (min) => { const d = new Date(jetzt.getTime() + min * 60000); return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); };
    const heute = jetzt.getFullYear() + "-" + String(jetzt.getMonth() + 1).padStart(2, "0") + "-" + String(jetzt.getDate()).padStart(2, "0");
    const rpc = (name) => name === "fs_kollegen" ? [{ id: "fl-2", name: "Berta Muster" }]
      : name === "fs_fahrzeug_belegung" ? [{ id: "x1", datum: heute, von: "00:00", bis: "23:59", art: "fahrstunde", fahrzeug: "Golf Schalter 2", fahrzeug_id: "fz-2", fahrlehrer_id: "fl-2", fahrlehrer_name: "Berta Muster", eigen: false }] : [];
    const auth = { getUser: async () => ({ data: { user }, error: null }), getSession: async () => ({ data: { session: { user, access_token: "x" } }, error: null }), signOut: async () => ({ error: null }), updateUser: async () => ({ data: { user }, error: null }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) };
    const supa = { from: (t) => (ECHT.includes(t) ? fakeClient.from(t) : baue(t)), rpc: async (name) => ({ data: rpc(name), error: null }), auth, functions: { invoke: async () => ({ data: {}, error: null }) }, channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel() {} };
    window.getSupa = () => supa;
    try { localStorage.clear(); localStorage.setItem(OWNER_KEY, user.id); } catch (e) {}
    _dbEigentuemer = user.id;
    ensureDB(); DB.students = []; DB.lessons = []; DB.exams = [];
    _authUser = user;
    await afterLogin(user);
  }, { nutzer, rolle, fahrschule, profilPlus });
  await page.waitForTimeout(900);
}
