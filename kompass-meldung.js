/* Kompass – verständliche Fehlermeldungen (W33, P1.6). EINE Quelle für App (index.html) und Büro-Seite (buero.html).
   Englische Texte vom Server, von Supabase oder vom Browser („JWT expired“, „violates row-level security“, „Failed to fetch“,
   „duplicate key“ …) werden zu einfachen deutschen Sätzen mit einem Hinweis, was man tun kann.
   Der Originaltext bleibt in der Konsole (console.warn), damit man Fehler weiter finden kann.
   KMELD.text(fehler)  → ein deutscher Satz für ein Fehler-Objekt oder einen Text (deutsche Texte bleiben, wie sie sind)
   KMELD.inText(text)  → ersetzt englische Teile in einem fertigen Anzeigetext („Nicht gespeichert: duplicate key …“)
   Neue Übersetzungen nur hier ergänzen. */
(function (wurzel) {
  "use strict";
  // Reihenfolge zählt: die genaueste Regel zuerst. c = Fehlercodes (Postgres/PostgREST/HTTP), m = Muster im Text.
  var REGELN = [
    { m: /invalid login credentials|invalid (email|e-mail) or password/i, t: "E-Mail oder Passwort stimmt nicht. Bitte genau prüfen (Groß- und Kleinschreibung)." },
    { m: /email not confirmed/i, t: "Die E-Mail-Adresse ist noch nicht bestätigt. Bitte den Link in der E-Mail öffnen." },
    { m: /user already registered|already been registered|email.*already (exists|in use)/i, t: "Für diese E-Mail-Adresse gibt es schon ein Konto." },
    { m: /new password should be different/i, t: "Das neue Passwort muss anders sein als das alte." },
    { m: /password should be at least (\d+)/i, t: function (r) { return "Das Passwort ist zu kurz: mindestens " + r[1] + " Zeichen."; } },
    { m: /(email|e-mail) (address )?.*(is )?invalid|unable to validate email|invalid format.*email/i, t: "Die E-Mail-Adresse stimmt so nicht. Bitte prüfen." },
    { m: /(email )?rate limit|too many requests|over_email_send_rate_limit|for security purposes, you can only request/i, c: ["429"], t: "Zu viele Versuche kurz hintereinander. Bitte eine Minute warten und dann nochmal." },
    { m: /jwt expired|invalid jwt|jwt (is )?malformed|token (has )?expired|refresh token|invalid refresh|auth session missing|not authenticated|session (not found|expired)/i, c: ["PGRST301", "PGRST302", "PGRST303", "401"], t: "Anmeldung abgelaufen. Bitte einmal ab- und wieder anmelden (mit Internet)." },
    { m: /row-level security|row level security|permission denied|insufficient[_ ]privilege|not allowed|forbidden/i, c: ["42501", "403"], t: "Dafür fehlt die Berechtigung. Bitte die Leitung oder das Büro fragen." },
    { m: /duplicate key|already exists|unique constraint|unique_violation/i, c: ["23505", "409"], t: "Diesen Eintrag gibt es schon. Bitte die Liste neu laden und prüfen." },
    { m: /foreign key|violates.*fkey|is still referenced|is not present in table/i, c: ["23503"], t: "Der Eintrag hängt mit anderen Daten zusammen oder wurde inzwischen gelöscht. Bitte neu laden." },
    { m: /null value in column|not-null constraint|violates not-null/i, c: ["23502"], t: "Eine Pflichtangabe fehlt. Bitte alle nötigen Felder ausfüllen." },
    { m: /value too long|character varying\(\d+\)/i, c: ["22001"], t: "Ein Text ist zu lang. Bitte kürzen." },
    { m: /check constraint|violates check/i, c: ["23514"], t: "Eine Angabe passt nicht (ungültiger Wert). Bitte die Eingaben prüfen." },
    { m: /invalid input syntax|invalid input value|date\/time field value out of range|out of range for type|invalid date|malformed array/i, c: ["22P02", "22007", "22008", "22003"], t: "Eine Eingabe hat das falsche Format (zum Beispiel Datum oder Zahl). Bitte prüfen." },
    { m: /json object requested, multiple \(or no\) rows returned|no rows returned|0 rows/i, c: ["PGRST116"], t: "Der Eintrag wurde nicht gefunden, vielleicht inzwischen gelöscht. Bitte neu laden." },
    { m: /statement timeout|canceling statement|timed? ?out|timeout|aborterror|the operation was aborted|signal is aborted/i, c: ["57014", "408", "504"], t: "Der Server hat zu lange gebraucht. Bitte gleich nochmal versuchen." },
    { m: /failed to fetch|networkerror|network ?error|network request failed|load failed|fetch failed|err_internet_disconnected|err_network|internet connection appears to be offline|could not connect|connection (refused|reset|closed)/i, t: "Keine Verbindung zum Server. Bitte das Internet prüfen und gleich nochmal versuchen." },
    { m: /could not find the (function|table|column|relation)|schema cache|does not exist|undefined (column|table|function)/i, c: ["PGRST202", "PGRST204", "PGRST205", "42P01", "42703", "42883"], t: "Die Datenbank ist dafür noch nicht bereit. Bitte später nochmal versuchen oder dem Büro Bescheid geben." },
    { m: /edge function returned a non-2xx|functionshttperror|functionsfetcherror|functionsrelayerror/i, t: "Der Server-Dienst hat einen Fehler gemeldet. Bitte gleich nochmal versuchen." },
    { m: /quotaexceeded|quota exceeded|storage.*full/i, t: "Der Speicher auf diesem Gerät ist voll. Bitte Platz schaffen und nochmal versuchen." },
    { m: /internal server error|bad gateway|service unavailable|gateway time-?out|upstream|server error/i, c: ["500", "502", "503"], t: "Der Server hat gerade ein Problem. Bitte in ein paar Minuten nochmal versuchen." },
    { m: /payload too large|request entity too large|file (is )?too large/i, c: ["413"], t: "Die Datei ist zu groß. Bitte eine kleinere wählen." },
    { m: /not found/i, c: ["404"], t: "Nicht gefunden. Bitte neu laden; wenn es bleibt, dem Büro Bescheid geben." },
  ];
  // Erkennt sonst noch englische Server-Texte (nur eindeutig englische Wörter, damit deutsche Sätze nie getroffen werden)
  var ENGLISCH = /\b(violates|constraint|relation|column|could not|does not|cannot|unable to|failed|invalid|unexpected|undefined|is not|permission|denied|unauthorized|syntax error|malformed|error occurred|something went wrong|unknown error|typeerror|referenceerror)\b/i;
  var ALLGEMEIN = "Das hat nicht geklappt. Bitte nochmal versuchen; wenn es bleibt, dem Büro Bescheid geben.";

  function teile(f) {
    if (f == null) return { msg: "", code: "" };
    if (typeof f === "string") return { msg: f, code: "" };
    var msg = [f.message, f.error_description, f.msg, typeof f.error === "string" ? f.error : "", f.details].filter(function (x) { return x && typeof x === "string"; }).join(" · ");
    if (!msg && f.name) msg = String(f.name);
    var code = String(f.code || f.error_code || f.status || (f.context && f.context.status) || "");
    return { msg: String(msg), code: code, name: String(f.name || "") };
  }
  // mitCode: Fehlercodes nur zählen, wenn der Text leer oder englisch ist – eine deutsche Server-Meldung mit Code 42501/23505 bleibt (Prüf-Team W33)
  function regelFuer(msg, code, mitCode) {
    var i, r, treffer;
    for (i = 0; i < REGELN.length; i++) {
      r = REGELN[i]; treffer = r.m && msg ? msg.match(r.m) : null;
      if (treffer) return typeof r.t === "function" ? r.t(treffer) : r.t;
    }
    if (mitCode && code) for (i = 0; i < REGELN.length; i++) { r = REGELN[i]; if (r.c && r.c.indexOf(code) >= 0) return typeof r.t === "function" ? r.t([]) : r.t; }
    return null;
  }
  // Ein Text ohne Fehler-Anfang darf nur ersetzt werden, wenn er nicht deutsch ist (sonst träfe z. B. ein Schülername ein Muster)
  var FEHLER_ANFANG = /fehler|nicht|fehlgeschlagen|konnte|kein|abgelehnt|problem|abgebrochen|ging|geht|unmöglich|möglich/i;
  var DEUTSCH = /[äöüßÄÖÜ]|\b(der|die|das|den|dem|nicht|und|ist|wurde|wird|gespeichert|bitte|kein|keine|schon|noch|mit|für|von|zum|zur|auf|im|bei|ein|eine|gesendet|verschickt|gebucht|verkauft|eingetragen|angelegt|gespeichert|erledigt|vermerkt|zurückgenommen|erstellt|entfernt|storniert|zugeordnet)\b/i;
  function original(was) { try { if (typeof console !== "undefined") console.warn("[Kompass] Fehler im Original:", was); } catch (e) {} }

  // Ein Fehler (Objekt oder Text) → deutscher Satz
  function text(f) {
    var p = teile(f);
    var m = p.msg.trim();
    var dt = regelFuer(p.msg + (p.name ? " " + p.name : ""), p.code, !m || ENGLISCH.test(m) || !DEUTSCH.test(m));
    if (dt) { original(f); return dt; }
    if (!m) { if (p.code) original(f); return ALLGEMEIN; }
    if (ENGLISCH.test(m)) { original(f); return ALLGEMEIN; }
    return m; // schon deutsch (z. B. eigene Server-Meldung) – bleibt unverändert
  }

  // Ein fertiger Anzeigetext → englische Teile ersetzen. Der deutsche Anfang („Nicht gespeichert: “) bleibt.
  function inText(s) {
    if (s == null) return s;
    s = String(s);
    // „Fehler (TypeError): …“ / „Fehler: Error: …“ – englische Klassennamen der Fehler nie zeigen
    s = s.replace(/\s*\((?:[A-Z][a-z]+)?Error\)(?=:)/g, "").replace(/(^|: )(?:(?:[A-Z][a-z]+)?Error: )+/g, "$1");
    var pos = -1;
    for (var i = 0; i < REGELN.length; i++) {
      var t = REGELN[i].m ? s.search(REGELN[i].m) : -1;
      if (t >= 0 && (pos < 0 || t < pos)) pos = t;
    }
    if (pos < 0) { var e = s.search(ENGLISCH); if (e >= 0) pos = e; }
    if (pos < 0) return s;
    // Anfang des englischen Teils: nach dem letzten „: “ oder „(“ davor (sonst ganz vorne)
    var vorDoppel = s.lastIndexOf(": ", pos), vorKlammer = s.lastIndexOf("(", pos);
    var start = Math.max(vorDoppel >= 0 ? vorDoppel + 2 : 0, vorKlammer >= 0 ? vorKlammer + 1 : 0);
    var ende = s.length;
    if (vorKlammer >= 0 && vorKlammer + 1 === start) { var zu = s.indexOf(")", pos); if (zu >= 0) ende = zu; }
    var teil = s.slice(start, ende);
    // Nur übersetzen, wenn ein Fehler-Anfang davor steht oder der ganze Text nicht deutsch ist – eine Erfolgsmeldung mit
    // eingesetztem Wert („Mail an max@timeout.de gesendet“) bleibt immer, wie sie ist (Richter W33, E1)
    var anfang = s.slice(0, start);
    if (start === 0 ? DEUTSCH.test(s) : !FEHLER_ANFANG.test(anfang)) return s;
    var dt = text(teil);
    if (dt === teil) return s;
    if (ende < s.length) dt = dt.replace(/\.$/, ""); // in Klammern ohne Schlusspunkt
    return s.slice(0, start) + dt + s.slice(ende);
  }

  var api = { text: text, inText: inText, ALLGEMEIN: ALLGEMEIN };
  wurzel.KMELD = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
