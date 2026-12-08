// Shared renderer for the standalone /datenschutz/, /impressum/ and
// /nutzungsbedingungen/ pages. All three fetch the same live legal_documents
// content from Supabase (get_current_legal_bundle, anon-readable) so there
// is exactly one source of truth shared by the apps and this website.
// Set window.HAVIKO_LEGAL_DOCUMENT_TYPE before loading this script to pick
// which document a page shows.
//
// Text conventions (plain text, so the iOS apps can show the same sections):
// - Section titles "7. Titel" are main sections, "7a. Titel" sub-sections.
// - Blocks are separated by an empty line.
// - Lines starting with "• ", "– " or "- " form a list. A first line ending
//   with ":" before such lines is the list's lead-in.
// - A block whose lines all read "Bezeichnung: Wert" becomes a fact card; a
//   short first line without colon above such lines is the card's title.
// - A paragraph starting with a short "Bezeichnung:" gets a bold label.
// - "Abschnitt 8.1" (or the older "Abschnitt 7a") links to that section, https:// addresses and e-mail
//   addresses become links.
(() => {
  "use strict";

  const SUPABASE_URL = "https://dlapwemckfhxklytbqkk.supabase.co";
  const SUPABASE_KEY = "sb_publishable_VeeQLARNn-sULZ4snvp3HA_Hd78H5RN";
  const documentType = window.HAVIKO_LEGAL_DOCUMENT_TYPE;
  const TOC_MIN_SECTIONS = 6;

  const ICON_LINK = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M10 13a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1.5 1.5M14 11a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1.5-1.5"/></svg>';
  const ICON_UP = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M12 19V5M5 12l7-7 7 7"/></svg>';
  const ICON_PRINT = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v7H6z"/></svg>';
  const ICON_LIST = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/></svg>';
  const ICON_CHEVRON = '<svg class="legal-toc-chevron" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M6 9l6 6 6-6"/></svg>';

  const LABEL_LINE = /^([^:\n[]{1,44}):\s+(\S.*)$/;
  const LIST_LINE = /^(?:•|–|-)\s+/;

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    })[ch]);
  }

  function slugify(text) {
    return String(text)
      .toLowerCase()
      .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
      .normalize("NFKD").replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "abschnitt";
  }

  // Splits "8. Titel", "8.1 Titel" (and the older "7a. Titel") into number, sub part and text.
  function parseTitle(title) {
    const raw = String(title || "").trim();
    const match = /^(\d{1,3})(?:([a-z])\.|\.(\d{1,2})\.?|\.)\s+(.+)$/.exec(raw);
    if (!match) return { number: null, sub: "", label: "", idPart: "", text: raw };
    const [, number, letter, digits, text] = match;
    if (letter) return { number, sub: letter, label: `${number}${letter}.`, idPart: `${number}${letter}`, text };
    if (digits) return { number, sub: digits, label: `${number}.${digits}`, idPart: `${number}-${digits}`, text };
    return { number, sub: "", label: `${number}.`, idPart: number, text };
  }

  function refId(ref) {
    return `abschnitt-${ref.replace(".", "-")}`;
  }

  function buildModel(sections) {
    const used = new Set();
    const items = [];
    let currentMain = null;
    sections.forEach((section) => {
      const parsed = parseTitle(section.title);
      const isSub = Boolean(parsed.number && parsed.sub && currentMain && currentMain.number === parsed.number);
      let id = parsed.number ? `abschnitt-${parsed.idPart}` : slugify(parsed.text);
      while (used.has(id)) id += "-x";
      used.add(id);
      const item = {
        id,
        title: String(section.title || "").trim(),
        number: parsed.number,
        label: parsed.label,
        text: parsed.text,
        body: String(section.body ?? ""),
        level: isSub ? 2 : 1,
        children: [],
        highlight: /widerspruchsrecht/i.test(parsed.text),
      };
      if (isSub) {
        currentMain.children.push(item);
      } else {
        currentMain = item;
      }
      items.push(item);
    });
    return items;
  }

  // Inline formatting on already escaped text.
  function inline(text, ids) {
    let html = escapeHTML(text);
    html = html.replace(/\[(ANGABE FEHLT|ZU PRÜFEN)(:[^\]]*)?\]/g, (m) => `<mark class="legal-todo">${m}</mark>`);
    html = html.replace(/\bhttps:\/\/[^\s<>()]+[^\s<>().,;:!?]/g, (url) => `<a href="${url}" rel="noopener">${url}</a>`);
    html = html.replace(/(^|[\s(])([A-Za-z0-9._%+-]+@(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,})(?=[\s).,;:!?]|$)/g,
      (m, pre, mail) => `${pre}<a href="mailto:${mail}">${mail}</a>`);
    const REF = "\\d{1,3}(?:\\.\\d{1,2}|[a-z])?";
    const refList = new RegExp(`\\b(Abschnitt(?:en|e|s)?)\\s+(${REF}(?:(?:,\\s*|\\s+(?:und|bis|oder)\\s+)${REF})*)(?![\\w.]\\d)`, "g");
    html = html.replace(refList, (m, word, refs) => `${word} ${refs.replace(new RegExp(REF, "g"), (ref) => {
      const id = refId(ref);
      return ids.has(id) ? `<a href="#${id}" class="legal-ref">${ref}</a>` : ref;
    })}`);
    return html;
  }

  function renderBlock(block, ids) {
    const lines = block.split("\n").map((line) => line.trimEnd()).filter((line) => line.trim() !== "");
    if (!lines.length) return "";

    // List, optionally with a lead-in line ending in ":".
    const listStart = LIST_LINE.test(lines[0]) ? 0 : 1;
    const listLines = lines.slice(listStart);
    if (listLines.length && listLines.every((line) => LIST_LINE.test(line))
        && (listStart === 0 || /:\s*$/.test(lines[0]))) {
      const lead = listStart === 1 ? `<p class="legal-lead-in">${inline(lines[0], ids)}</p>` : "";
      const items = listLines.map((line) => {
        const content = line.replace(LIST_LINE, "");
        const label = LABEL_LINE.exec(content);
        if (label && label[1].length <= 40 && !/[.!?]/.test(label[1])) {
          return `<li><strong>${inline(label[1], ids)}:</strong> ${inline(label[2], ids)}</li>`;
        }
        return `<li>${inline(content, ids)}</li>`;
      }).join("");
      return `${lead}<ul class="legal-list">${items}</ul>`;
    }

    // Fact card: optional title line, then only "Bezeichnung: Wert" lines.
    const factStart = (!LABEL_LINE.test(lines[0]) && lines[0].length <= 90 && lines.length >= 3) ? 1 : 0;
    const factLines = lines.slice(factStart);
    if (factLines.length >= 2 && factLines.every((line) => LABEL_LINE.test(line) && !LIST_LINE.test(line))) {
      const title = factStart ? `<p class="legal-card-title">${inline(lines[0], ids)}</p>` : "";
      const rows = factLines.map((line) => {
        const [, label, value] = LABEL_LINE.exec(line);
        return `<div class="legal-fact"><dt>${inline(label, ids)}<span class="legal-colon">:</span></dt><dd>${inline(value, ids)}</dd></div>`;
      }).join("");
      return `<div class="legal-card">${title}<dl class="legal-facts">${rows}</dl></div>`;
    }

    // Paragraph, with a bold label when it starts with a short "Bezeichnung:".
    const text = lines.join("\n");
    const label = /^([^:\n.!?[]{2,56}):\s+/.exec(text);
    let html;
    if (label) {
      html = `<strong>${inline(label[1], ids)}:</strong> ${inline(text.slice(label[0].length), ids)}`;
    } else {
      html = inline(text, ids);
    }
    return `<p>${html.replace(/\n/g, "<br>")}</p>`;
  }

  function renderBody(body, ids) {
    return String(body ?? "")
      .replace(/\r\n/g, "\n")
      .split(/\n{2,}/)
      .map((block) => renderBlock(block, ids))
      .join("");
  }

  function headingHTML(item) {
    const tag = item.level === 2 ? "h3" : "h2";
    const number = item.number
      ? `<span class="legal-num">${escapeHTML(item.label)}</span> `
      : "";
    return `<${tag} class="legal-heading"><a class="legal-anchor" href="#${item.id}" aria-label="Link zu diesem Abschnitt" title="Link zu diesem Abschnitt">${ICON_LINK}</a>${number}${escapeHTML(item.text)}</${tag}>`;
  }

  function tocHTML(items) {
    const mains = items.filter((item) => item.level === 1);
    const entry = (item) => {
      const number = item.number ? `<span class="legal-toc-num">${escapeHTML(item.label)}</span>` : "";
      return `<a href="#${item.id}" data-toc="${item.id}">${number}<span>${escapeHTML(item.text)}</span></a>`;
    };
    return `<ol class="legal-toc-list">${mains.map((main) => `
      <li>${entry(main)}${main.children.length ? `<ol>${main.children.map((child) => `<li>${entry(child)}</li>`).join("")}</ol>` : ""}</li>`).join("")}
    </ol>`;
  }

  function render(root, doc) {
    const items = buildModel(Array.isArray(doc.sections) ? doc.sections : []);
    const ids = new Set(items.map((item) => item.id));
    const withToc = items.length >= TOC_MIN_SECTIONS;
    const updated = doc.updated_at
      ? new Date(doc.updated_at).toLocaleDateString("de-DE", { year: "numeric", month: "long", day: "numeric" })
      : null;

    document.title = `${doc.title} | haviko.`;

    const sectionsHTML = items.map((item) => {
      const classes = ["legal-section", item.level === 2 ? "legal-sub" : "legal-main-section"];
      if (item.highlight) classes.push("legal-highlight");
      return `<section id="${item.id}" class="${classes.join(" ")}" aria-labelledby="${item.id}-h">
        ${headingHTML(item).replace(/^<(h[23]) /, `<$1 id="${item.id}-h" `)}
        ${renderBody(item.body, ids)}
      </section>`;
    }).join("");

    root.innerHTML = `
      <div class="legal-layout${withToc ? " has-toc" : ""}">
        <header class="legal-head">
          <p class="legal-kicker">Rechtliches</p>
          <h1>${escapeHTML(doc.title)}</h1>
          <p class="legal-meta">
            <span>Stand: ${updated ? escapeHTML(updated) : "unbekannt"}</span>
            <span aria-hidden="true">·</span>
            <span>Fassung ${escapeHTML(doc.version)}</span>
            <span aria-hidden="true">·</span>
            <span>gilt für alle Angebote von haviko.</span>
          </p>
          <button type="button" class="legal-print" data-print>${ICON_PRINT}<span>Drucken oder als PDF sichern</span></button>
        </header>
        ${withToc ? `
        <nav class="legal-toc" aria-label="Inhaltsverzeichnis">
          <details class="legal-toc-box">
            <summary>${ICON_LIST}<span>Inhaltsverzeichnis</span>${ICON_CHEVRON}</summary>
            ${tocHTML(items)}
          </details>
        </nav>` : ""}
        <article class="legal-article">${sectionsHTML}</article>
      </div>
      <a class="legal-top" href="#legal-root" aria-label="Nach oben">${ICON_UP}</a>
    `;

    const printButton = root.querySelector("[data-print]");
    if (printButton) printButton.addEventListener("click", () => window.print());

    if (withToc) setupToc(root);
    setupTopButton(root);
    jumpToHash();
  }

  function setupToc(root) {
    const box = root.querySelector(".legal-toc-box");
    const mobile = window.matchMedia("(max-width: 1023px)");
    // The table of contents starts collapsed on every screen size and opens on click.
    if (box) box.open = false;

    // Close the collapsible list on small screens after picking an entry.
    root.querySelectorAll(".legal-toc a").forEach((link) => {
      link.addEventListener("click", () => { if (mobile.matches && box) box.open = false; });
    });

    if (!("IntersectionObserver" in window)) return;
    const links = new Map();
    root.querySelectorAll("[data-toc]").forEach((link) => links.set(link.getAttribute("data-toc"), link));
    let active = null;
    const visible = new Map();
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) visible.set(entry.target.id, entry.boundingClientRect.top);
        else visible.delete(entry.target.id);
      });
      if (!visible.size) return;
      const [topId] = [...visible.entries()].sort((a, b) => a[1] - b[1])[0];
      if (topId === active) return;
      if (active && links.get(active)) links.get(active).classList.remove("is-active");
      active = topId;
      const link = links.get(active);
      if (link) {
        link.classList.add("is-active");
        const list = root.querySelector(".legal-toc-list");
        if (list && !mobile.matches) {
          // Keep the active entry visible inside the scrollable list.
          const inList = link.getBoundingClientRect().top - list.getBoundingClientRect().top;
          if (inList < 40 || inList > list.clientHeight - 60) {
            list.scrollTo({ top: Math.max(0, list.scrollTop + inList - list.clientHeight / 2), behavior: "smooth" });
          }
        }
      }
    }, { rootMargin: "-80px 0px -65% 0px", threshold: 0 });
    root.querySelectorAll(".legal-section").forEach((section) => observer.observe(section));
  }

  function setupTopButton(root) {
    const button = root.querySelector(".legal-top");
    if (!button) return;
    const update = () => button.classList.toggle("is-visible", window.scrollY > 900);
    window.addEventListener("scroll", update, { passive: true });
    update();
    button.addEventListener("click", (event) => {
      event.preventDefault();
      window.scrollTo({ top: 0, behavior: "smooth" });
      if (history.replaceState) history.replaceState(null, "", location.pathname + location.search);
    });
  }

  // The content arrives after the browser tried to jump to the #anchor.
  function jumpToHash() {
    const id = decodeURIComponent(location.hash.replace(/^#/, ""));
    if (!id) return;
    const target = document.getElementById(id);
    if (target) requestAnimationFrame(() => target.scrollIntoView());
  }

  // Local preview only: on localhost a JSON file of this site can stand in for
  // the live bundle (?testdaten=/pfad/datei.json). Never active on haviko.de.
  function testBundleURL() {
    const host = location.hostname;
    if (host !== "localhost" && host !== "127.0.0.1" && host !== "[::1]") return null;
    const path = new URLSearchParams(location.search).get("testdaten");
    if (!path || !/^\/[\w\-./]+\.json$/.test(path) || path.includes("..")) return null;
    return path;
  }

  async function fetchBundle() {
    const testURL = testBundleURL();
    if (testURL) {
      const response = await fetch(testURL, { cache: "no-store" });
      if (!response.ok) throw new Error(`Testdaten fehlen (${response.status})`);
      return response.json();
    }
    const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/get_current_legal_bundle`, {
      method: "POST",
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        "Content-Type": "application/json",
      },
      body: "{}",
    });
    if (!response.ok) throw new Error(`Fehler ${response.status}`);
    return response.json();
  }

  async function load() {
    const root = document.getElementById("legal-root");
    if (!root) return;
    try {
      const bundle = await fetchBundle();
      const doc = (bundle.documents || []).find((d) => d.document_type === documentType);
      if (!doc) throw new Error("Dokument nicht gefunden");
      render(root, doc);
    } catch (error) {
      root.innerHTML = `<div class="legal-layout"><p class="legal-error">Der Inhalt konnte nicht geladen werden (${escapeHTML(error.message || error)}). Bitte lade die Seite neu oder wende dich an den Support unter <a href="mailto:support@haviko.de">support@haviko.de</a>.</p></div>`;
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", load);
  else load();
})();
