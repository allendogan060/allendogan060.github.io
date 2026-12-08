// Alte Adressen von haviko.de an die heutigen Ziele weiterleiten:
// Reservierung, Stornierung und Bewertung auf reservierung.haviko.de,
// Tisch-QR-Codes und digitale Belege auf gastportal.haviko.de,
// alte Anker der Rechtstexte und des Supports auf die eigenen Seiten.
(() => {
  "use strict";

  const { search, hash } = window.location;
  const params = new URLSearchParams(search);
  const anchors = {
    agb: "/nutzungsbedingungen/",
    nutzungsbedingungen: "/nutzungsbedingungen/",
    impressum: "/impressum/",
    datenschutz: "/datenschutz/",
    support: "/support/",
    veroeffentlichung: "/support/"
  };

  const anchorTarget = (value) =>
    Object.prototype.hasOwnProperty.call(anchors, value.slice(1)) ? anchors[value.slice(1)] : "";

  let target = "";
  if (params.has("receipt") || params.has("table")) {
    target = `https://gastportal.haviko.de/${search}`;
  } else if (params.has("r") || params.has("cancel") || params.has("review")) {
    target = `https://reservierung.haviko.de/${search}${hash}`;
  } else {
    target = anchorTarget(hash);
  }

  if (target) {
    window.location.replace(target);
    return;
  }

  window.addEventListener("hashchange", () => {
    const next = anchorTarget(window.location.hash);
    if (next) window.location.replace(next);
  });
})();
