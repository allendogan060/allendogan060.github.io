// haviko. Hilfecenter: Suche (Umlaute, Tippfehler, Synonyme), Tastatur, Inhaltsverzeichnis, Feedback.
(() => {
  "use strict";
  const BASE = "/helpcenter";
  const SUPABASE_URL = "https://dlapwemckfhxklytbqkk.supabase.co";
  const SUPABASE_KEY = "sb_publishable_VeeQLARNn-sULZ4snvp3HA_Hd78H5RN";
  const FEEDBACK = true;
  // Illustrationen (haviko.-Satz) erst bei Bedarf laden, von der eigenen Adresse (CSP script-src 'self').
  let illuModule = null;
  const illustrations = () => (illuModule ||= import(BASE + "/assets/illustrations.js?v=e21c62d3e6").catch(() => null));
  document.documentElement.classList.add("js");

  // ---------- Normalisieren ----------
  const norm = (s) => String(s || "").toLowerCase()
    .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ").trim();
  const words = (s) => norm(s).split(" ").filter(Boolean);
  const STOP = new Set("der die das den dem des ein eine einen einem einer und oder wie was wo wann warum wer ich mich mir mein meine meinen meinem meiner du dich dir dein deine kann koennen muss mit ohne fuer von vom zu zum zur im in an am auf aus bei ist sind es nicht kein keine noch schon auch bitte geht gehts mal man so sich haviko".split(" "));
  // Synonyme: jede Gruppe gilt in beide Richtungen; Mehrwortbegriffe werden vorab zusammengezogen.
  const SYN = [
    ["2fa", "zweiter faktor", "zwei faktor", "zweifaktor", "zwei faktor authentifizierung", "authenticator", "totp", "mfa", "zweiten faktor"],
    ["bon", "beleg", "kassenbon", "quittung", "kassenbeleg"],
    ["passwort", "kennwort", "password", "pw"],
    ["anmelden", "einloggen", "login", "log in", "anmeldung", "einlogen"],
    ["registrieren", "konto erstellen", "account erstellen", "konto anlegen", "registrierung", "sign up"],
    ["abmelden", "ausloggen", "logout"],
    ["loeschen", "entfernen", "kuendigen"],
    ["konto", "account", "profil", "haviko id"],
    ["email", "e mail", "mail", "emails"],
    ["postfach", "mailbox", "e mail konto", "email konto"],
    ["handy", "smartphone", "iphone", "telefon", "mobil"],
    ["speicher", "speicherplatz", "platz", "voll", "kontingent"],
    ["haviki", "ki", "ai", "assistent", "chatbot", "kuenstliche intelligenz"],
    ["website", "webseite", "homepage", "seite", "internetseite"],
    ["domain", "adresse", "url", "dns"],
    ["rechnung", "rechnungen", "abrechnung", "zahlung", "bezahlen"],
    ["abo", "abonnement", "plus", "tarif"],
    ["datei", "dateien", "dokument", "dokumente", "files"],
    ["papierkorb", "geloescht", "wiederherstellen", "muell"],
    ["tse", "sicherheitseinrichtung", "fiskaly", "kassensicherungsverordnung"],
    ["kasse", "pos", "kassensystem"],
    ["code", "bestaetigungscode", "pin", "einmalcode"],
    ["dienstplan", "schichtplan", "schicht", "schichten"],
    ["reservierung", "reservieren", "tisch", "buchung"],
    ["export", "exportieren", "herunterladen", "download", "sichern", "backup"],
    ["geraet", "geraete", "sitzung", "sitzungen", "session"],
    ["profilbild", "avatar", "foto"],
    ["praesentation", "slides", "folien"],
    ["tabelle", "sheets", "excel", "tabellenkalkulation"],
    ["dokument", "docs", "word", "textverarbeitung"],
    ["kurzlink", "short", "link kuerzen", "kurz url"],
    ["umfrage", "formular", "forms"],
    ["abstimmung", "polls", "umfrage"],
    ["unterschrift", "unterschreiben", "signieren", "sign"],
    ["lebenslauf", "cv", "resume", "bewerbung"]
  ];
  const PHRASES = []; const ALT = new Map();
  for (const g of SYN) {
    const ng = g.map(norm);
    for (const t of ng) {
      if (t.includes(" ")) PHRASES.push([t, t.replace(/ /g, "_")]);
      const key = t.replace(/ /g, "_");
      const set = ALT.get(key) || new Set();
      for (const o of ng) set.add(o);
      ALT.set(key, set);
    }
  }
  PHRASES.sort((a, b) => b[0].length - a[0].length);
  function queryTerms(q) {
    let n = " " + norm(q) + " ";
    for (const [p, r] of PHRASES) n = n.split(" " + p + " ").join(" " + r + " ");
    const raw = n.trim().split(" ").filter(Boolean);
    const terms = raw.filter((t) => !STOP.has(t) && (t.length > 1 || /\d/.test(t)));
    return (terms.length ? terms : raw).map((t) => ({ t: t.replace(/_/g, " "), alts: [...(ALT.get(t) || new Set([t.replace(/_/g, " ")]))] }));
  }
  function dist(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let prev = Array.from({ length: b.length + 1 }, (_, j) => j), prev2 = null;
    for (let i = 1; i <= a.length; i++) {
      const cur = [i]; let best = i;
      for (let j = 1; j <= b.length; j++) {
        let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
        cur.push(v); if (v < best) best = v;
      }
      if (best > max) return max + 1;
      prev2 = prev; prev = cur;
    }
    return prev[b.length];
  }
  const tol = (t) => (t.length >= 8 ? 2 : t.length >= 4 ? 1 : 0);
  // Treffergüte eines Begriffs in einer Wortliste (1 exakt, .85 Präfix, .6 Teilwort, .5 Tippfehler)
  function matchWords(alt, ws, text, fuzzy) {
    if (alt.includes(" ")) return text.includes(alt) ? 1 : 0;
    let best = 0;
    for (const w of ws) {
      if (w === alt) return 1;
      if (alt.length >= 2 && w.startsWith(alt)) best = Math.max(best, .85);
      else if (alt.length >= 4 && w.includes(alt)) best = Math.max(best, .6);
      else if (fuzzy && best < .5 && tol(alt) && Math.abs(w.length - alt.length) <= tol(alt) && dist(alt, w, tol(alt)) <= tol(alt)) best = .5;
      else if (fuzzy && best < .45 && tol(alt) && w.length > alt.length && dist(alt, w.slice(0, alt.length), 1) <= 1 && alt.length >= 5) best = .45;
    }
    return best;
  }
  const FIELDS = [["t", 10, true], ["k", 8, true], ["h", 5, true], ["d", 4, true], ["g", 3, true], ["a", 3, true], ["x", 1, false]];
  let DATA = null, loading = null;
  function load() {
    if (DATA) return Promise.resolve(DATA);
    if (!loading) loading = fetch(BASE + "/index.json", { credentials: "same-origin" }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then((j) => {
      DATA = j;
      for (const it of j.items) { it._f = {}; for (const [f] of FIELDS) { const n = norm(it[f]); it._f[f] = { n: " " + n + " ", w: [...new Set(n.split(" "))] }; } }
      return j;
    }).catch((e) => { loading = null; throw e; });
    return loading;
  }
  function search(q, limit) {
    if (!DATA) return [];
    const terms = queryTerms(q);
    if (!terms.length) return [];
    const out = [];
    for (const it of DATA.items) {
      let score = 0, hit = 0;
      for (const term of terms) {
        let best = 0;
        for (const [f, wgt, fz] of FIELDS) {
          const fd = it._f[f];
          for (const alt of term.alts) { const m = matchWords(alt, fd.w, fd.n, fz) * (alt === term.t ? 1 : .9); if (m) best = Math.max(best, m * wgt); }
        }
        if (best) { hit++; score += best; }
      }
      if (hit) out.push({ it, score: score * (hit === terms.length ? 1 : .35 * hit / terms.length), all: hit === terms.length });
    }
    const anyAll = out.some((r) => r.all);
    return out.filter((r) => !anyAll || r.all || r.score > 6).sort((a, b) => b.score - a.score).slice(0, limit || 200);
  }
  // Treffer im Originaltext hervorheben (DOM, ohne innerHTML)
  function highlight(el, text, q) {
    el.textContent = "";
    const terms = queryTerms(q);
    const alts = terms.flatMap((t) => t.alts.filter((a) => !a.includes(" ")));
    const parts = String(text).split(/([A-Za-zÀ-ÿ0-9ßäöüÄÖÜ]+)/);
    for (const p of parts) {
      if (!p) continue;
      const w = norm(p);
      const ok = w && alts.some((a) => w === a || (a.length >= 2 && w.startsWith(a)) || (a.length >= 4 && w.includes(a)) || (tol(a) && Math.abs(w.length - a.length) <= tol(a) && dist(a, w, tol(a)) <= tol(a)));
      if (ok) { const m = document.createElement("mark"); m.textContent = p; el.appendChild(m); } else el.appendChild(document.createTextNode(p));
    }
  }
  function snippet(it, q) {
    const terms = queryTerms(q).flatMap((t) => t.alts);
    const sentences = String(it.x).split(/(?<=[.!?])\s+/);
    for (const s of sentences) { const n = " " + norm(s) + " "; if (terms.some((a) => n.includes(" " + a))) return s.length > 220 ? s.slice(0, 217) + " …" : s; }
    return it.d;
  }

  // ---------- Vorschläge (Combobox) ----------
  function initSuggest(form) {
    const input = form.querySelector("input[type=search]");
    const list = form.querySelector(".hc-suggest");
    if (!input || !list) return;
    let items = [], active = -1, timer = 0;
    const close = () => { list.hidden = true; input.setAttribute("aria-expanded", "false"); input.removeAttribute("aria-activedescendant"); active = -1; };
    const setActive = (n) => {
      const opts = list.querySelectorAll("[role=option]");
      if (!opts.length) return;
      active = (n + opts.length) % opts.length;
      opts.forEach((o, i) => o.setAttribute("aria-selected", String(i === active)));
      input.setAttribute("aria-activedescendant", opts[active].id);
      opts[active].scrollIntoView({ block: "nearest" });
    };
    const render = () => {
      const q = input.value.trim();
      if (q.length < 2) { close(); return; }
      load().then(() => {
        if (input.value.trim() !== q) return;
        items = search(q, 7);
        list.textContent = "";
        const id = input.id;
        if (!items.length) {
          const p = document.createElement("div"); p.className = "hc-opt-empty"; p.textContent = "Keine passenden Artikel. Versuch es mit anderen Begriffen oder kontaktiere den Support.";
          list.appendChild(p);
        }
        items.forEach((r, i) => {
          const a = document.createElement("a"); a.className = "hc-opt"; a.href = r.it.u; a.id = id + "-o" + i; a.setAttribute("role", "option"); a.setAttribute("aria-selected", "false"); a.tabIndex = -1;
          const t = document.createElement("span"); t.className = "hc-opt-t"; highlight(t, r.it.t, q);
          const m = document.createElement("span"); m.className = "hc-opt-m"; m.textContent = r.it.a + " · " + r.it.d;
          a.append(t, m); list.appendChild(a);
        });
        const all = document.createElement("a"); all.className = "hc-opt hc-opt-all"; all.id = id + "-oall"; all.setAttribute("role", "option"); all.setAttribute("aria-selected", "false"); all.tabIndex = -1;
        all.href = BASE + "/suche/?q=" + encodeURIComponent(q); all.textContent = "Alle Ergebnisse für „" + q + "“";
        list.appendChild(all);
        list.hidden = false; input.setAttribute("aria-expanded", "true"); active = -1;
      }).catch(() => close());
    };
    input.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(render, 90); });
    input.addEventListener("focus", () => { load().catch(() => {}); if (input.value.trim().length >= 2 && !form.closest(".hc-searchpage")) render(); });
    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") { e.preventDefault(); if (list.hidden) render(); else setActive(active + 1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); if (!list.hidden) setActive(active - 1); }
      else if (e.key === "Escape") { if (!list.hidden) { e.preventDefault(); close(); } else if (input.value) { input.value = ""; } }
      else if (e.key === "Enter" && !list.hidden && active >= 0) { e.preventDefault(); const o = list.querySelectorAll("[role=option]")[active]; if (o) location.href = o.href; }
    });
    form.addEventListener("submit", (e) => { if (!input.value.trim()) { e.preventDefault(); input.focus(); } });
    document.addEventListener("click", (e) => { if (!form.contains(e.target)) close(); });
    if (form.closest(".hc-searchpage")) list.remove();
  }

  // ---------- Suchseite ----------
  function initSearchPage() {
    const page = document.querySelector(".hc-searchpage");
    if (!page) return;
    const input = page.querySelector("input[type=search]");
    const out = page.querySelector("[data-hc-results]");
    const count = page.querySelector("[data-hc-count]");
    const filter = page.querySelector("[data-hc-filter]");
    let area = "";
    input.value = new URLSearchParams(location.search).get("q") || "";
    input.removeAttribute("role"); input.removeAttribute("aria-autocomplete"); input.removeAttribute("aria-expanded"); input.removeAttribute("aria-controls");
    const run = () => {
      const q = input.value.trim();
      history.replaceState(null, "", q ? "?q=" + encodeURIComponent(q) : location.pathname);
      document.title = (q ? "„" + q + "“ – " : "") + "Suche | haviko. Hilfecenter";
      out.textContent = ""; filter.textContent = "";
      if (q.length < 2) { count.textContent = q ? "Bitte gib mindestens zwei Zeichen ein." : ""; filter.hidden = true; return; }
      const res = search(q);
      const areas = [...new Set(res.map((r) => r.it.a))];
      if (area && !areas.includes(area)) area = "";
      filter.hidden = areas.length < 2;
      for (const a of ["", ...areas]) {
        const b = document.createElement("button"); b.type = "button"; b.textContent = a || "Alle Bereiche"; b.setAttribute("aria-pressed", String(a === area));
        b.addEventListener("click", () => { area = a; run(); }); filter.appendChild(b);
      }
      const shown = res.filter((r) => !area || r.it.a === area);
      count.textContent = shown.length ? shown.length + (shown.length === 1 ? " Artikel" : " Artikel") + " gefunden" : "";
      if (!shown.length) {
        const li = document.createElement("li"); li.className = "hc-empty";
        const s = document.createElement("strong"); s.textContent = "Keine Treffer für „" + q + "“.";
        const p = document.createElement("p"); p.textContent = "Prüfe die Schreibweise, nutze allgemeinere Begriffe oder schau in die Bereiche auf der Startseite. Wir helfen dir auch gern persönlich.";
        const a = document.createElement("a"); a.href = "https://support.haviko.de/"; a.textContent = "Support kontaktieren";
        li.append(s, p, a); out.appendChild(li);
        illustrations().then((m) => { if (m && li.isConnected) li.insertAdjacentHTML("afterbegin", m.illustration("no-results", { size: 140, className: "hc-empty-illu" })); });
        return;
      }
      for (const r of shown) {
        const li = document.createElement("li");
        const a = document.createElement("a"); a.className = "hc-result"; a.href = r.it.u;
        const ar = document.createElement("span"); ar.className = "hc-result-a"; ar.textContent = r.it.a + " · " + r.it.g;
        const t = document.createElement("span"); t.className = "hc-result-t"; highlight(t, r.it.t, q);
        const d = document.createElement("span"); d.className = "hc-result-d"; highlight(d, snippet(r.it, q), q);
        a.append(ar, t, d); li.appendChild(a); out.appendChild(li);
      }
    };
    let timer = 0;
    input.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(run, 120); });
    page.querySelector("form").addEventListener("submit", (e) => { e.preventDefault(); run(); });
    count.textContent = "Suche wird geladen …";
    load().then(run).catch(() => { count.textContent = "Die Suche ist gerade nicht erreichbar. Bitte lade die Seite neu."; });
    if (!input.value) input.focus();
  }

  // ---------- Inhaltsverzeichnis: aktiven Abschnitt markieren ----------
  function initToc() {
    const toc = document.querySelector("[data-hc-toc]");
    if (!toc || !("IntersectionObserver" in window)) return;
    const links = [...toc.querySelectorAll("a")];
    const map = new Map(links.map((a) => [decodeURIComponent(a.hash.slice(1)), a]));
    const heads = [...map.keys()].map((id) => document.getElementById(id)).filter(Boolean);
    const seen = new Set();
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) e.isIntersecting ? seen.add(e.target) : seen.delete(e.target);
      const first = heads.find((h) => seen.has(h));
      if (first) links.forEach((a) => a.classList.toggle("is-active", a === map.get(first.id)));
    }, { rootMargin: "-80px 0px -65% 0px" });
    heads.forEach((h) => io.observe(h));
    document.querySelectorAll(".hc-toc-mobile a").forEach((a) => a.addEventListener("click", () => a.closest("details").removeAttribute("open")));
  }

  // ---------- War dieser Artikel hilfreich? ----------
  function initFeedback() {
    const box = document.querySelector(".hc-feedback");
    if (!box || !FEEDBACK || !window.fetch) return;
    const id = box.dataset.article;
    const key = "hc-fb:" + id;
    const msg = box.querySelector(".hc-fb-msg");
    const btns = [...box.querySelectorAll("[data-vote]")];
    const thanks = (v) => {
      btns.forEach((b) => { b.disabled = true; b.setAttribute("aria-pressed", String(b.dataset.vote === v)); });
      msg.textContent = v === "1" ? "Danke für deine Rückmeldung." : "Danke. Schade, dass der Artikel nicht weitergeholfen hat. Der Support oder Haviki helfen dir weiter.";
    };
    let stored = null; try { stored = localStorage.getItem(key); } catch (e) { /* privat */ }
    box.hidden = false;
    if (stored === "1" || stored === "0") { thanks(stored); return; }
    btns.forEach((b) => b.addEventListener("click", () => {
      const v = b.dataset.vote;
      btns.forEach((x) => { x.disabled = true; });
      fetch(SUPABASE_URL + "/rest/v1/rpc/helpcenter_feedback", {
        method: "POST", credentials: "omit", referrerPolicy: "no-referrer",
        headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ p_article: id, p_helpful: v === "1" })
      }).then((r) => {
        if (!r.ok) throw new Error(r.status);
        try { localStorage.setItem(key, v); } catch (e) { /* privat */ }
        thanks(v);
      }).catch(() => { btns.forEach((x) => { x.disabled = false; }); msg.textContent = "Das hat gerade nicht geklappt. Bitte versuch es später noch einmal."; });
    }));
  }

  // "/" fokussiert die Suche
  document.addEventListener("keydown", (e) => {
    if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(input|textarea|select)$/i.test(t.tagName))) return;
    const input = document.querySelector("[data-hc-search] input");
    if (input) { e.preventDefault(); input.focus(); input.select(); }
  });
  const start = () => { document.querySelectorAll("[data-hc-search]").forEach(initSuggest); initSearchPage(); initToc(); initFeedback(); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
