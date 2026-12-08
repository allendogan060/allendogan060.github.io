const SUPABASE_URL = "https://dlapwemckfhxklytbqkk.supabase.co";
const SUPABASE_KEY = "sb_publishable_VeeQLARNn-sULZ4snvp3HA_Hd78H5RN";

const el = (id) => document.getElementById(id);
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
let accessToken = null;
let email = "";
let selectedRun = uuid.test(location.hash.slice(1)) ? location.hash.slice(1).toLowerCase() : null;
let busy = false;

function message(text) { el("message").textContent = text; }
function openTab(tab) {
  const tabs = { workspace: "orders-tab", scanner: "scan-tab", settings: "settings-tab" };
  for (const [section, button] of Object.entries(tabs)) {
    el(section).hidden = !accessToken || section !== tab;
    el(button).setAttribute("aria-pressed", String(section === tab));
  }
}
function signedIn(value) {
  el("login").hidden = value;
  el("verify").hidden = true;
  el("tools").hidden = !value;
  el("account-email").textContent = value ? email : "";
  if (!value) {
    el("scanner").hidden = true;
    el("settings").hidden = true;
    el("workspace").hidden = true;
  } else {
    openTab("workspace");
  }
  if (!value) {
    accessToken = null;
    el("runs").replaceChildren();
    el("code").value = "";
  }
}

async function request(path, body, authenticated = false) {
  const headers = { apikey: SUPABASE_KEY, "Content-Type": "application/json" };
  if (authenticated) headers.Authorization = `Bearer ${accessToken}`;
  const response = await fetch(`${SUPABASE_URL}${path}`, { method: "POST", headers, body: JSON.stringify(body) });
  if (!response.ok) {
    if (authenticated && response.status === 401) signedIn(false);
    throw new Error(String(response.status));
  }
  return response.status === 204 ? null : response.json();
}

el("login").onsubmit = async (event) => {
  event.preventDefault();
  if (busy) return;
  busy = true;
  el("send").disabled = true;
  try {
    email = el("email").value.trim();
    await request("/auth/v1/otp", { email, create_user: true });
    el("login").hidden = true;
    el("verify").hidden = false;
    message("Gib den Code aus deiner E-Mail ein.");
    el("code").focus();
  } catch {
    message("Der Anmeldecode konnte gerade nicht angefordert werden.");
  } finally {
    busy = false;
    el("send").disabled = false;
  }
};

el("verify").onsubmit = async (event) => {
  event.preventDefault();
  if (busy) return;
  busy = true;
  try {
    const session = await request("/auth/v1/verify", { email, token: el("code").value.trim(), type: "email" });
    if (!session?.access_token) throw new Error();
    accessToken = session.access_token;
    el("code").value = "";
    signedIn(true);
    message("");
    await refresh();
  } catch {
    message("Die Anmeldung konnte nicht bestätigt werden. Prüfe den Code.");
  } finally {
    busy = false;
  }
};

el("change-email").onclick = () => { signedIn(false); message(""); };
el("logout").onclick = () => { signedIn(false); message(""); };
el("orders-tab").onclick = () => openTab("workspace");
el("scan-tab").onclick = () => openTab("scanner");
el("settings-tab").onclick = () => openTab("settings");
el("scan").onclick = () => el("photo").click();

el("photo").onchange = async () => {
  const file = el("photo").files[0];
  el("photo").value = "";
  if (!file) return;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1500 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    const decoded = window.jsQR(pixels.data, pixels.width, pixels.height)?.data;
    const url = new URL(decoded);
    const id = url.hash.slice(1);
    if (url.origin !== location.origin || url.pathname !== location.pathname || !uuid.test(id)) throw new Error();
    selectedRun = id.toLowerCase();
    openTab("workspace");
    await refresh();
  } catch {
    message("Kein gültiger haviko.-Liefercode erkannt.");
  }
};

async function refresh() {
  const session = accessToken;
  if (!session) return;
  try {
    const [runs, available] = await Promise.all([
      request("/rest/v1/rpc/my_delivery_runs", {}, true),
      request("/rest/v1/rpc/my_available_delivery_runs", {}, true).catch((error) => {
        if (error.message === "404") return [];
        throw error;
      }),
    ]);
    if (accessToken !== session) return;
    el("runs").replaceChildren();
    const target = selectedRun && [...runs, ...available].some((run) => run.id === selectedRun);
    if (selectedRun && !target) {
      message("Diese Lieferung ist nicht verfügbar oder bereits abgeschlossen.");
      selectedRun = null;
    }
    if (!runs.length && !available.length) {
      const empty = document.createElement("p");
      empty.textContent = "Aktuell sind keine Lieferungen offen.";
      el("runs").append(empty);
      return;
    }
    if (available.length) {
      const heading = document.createElement("h2");
      heading.textContent = "Zur Übernahme";
      el("runs").append(heading);
    }
    for (const run of [...available].sort((a, b) => Number(b.id === selectedRun) - Number(a.id === selectedRun))) {
      const card = document.createElement("section");
      const title = document.createElement("h3");
      title.textContent = run.reference;
      const restaurant = document.createElement("p");
      restaurant.textContent = run.restaurant_name;
      const claim = document.createElement("button");
      claim.type = "button";
      claim.textContent = "Übernehmen";
      claim.onclick = async () => {
        if (busy) return;
        busy = true;
        claim.disabled = true;
        try {
          await request("/rest/v1/rpc/claim_delivery_run", { p_id: run.id }, true);
          selectedRun = run.id;
          message("Lieferung übernommen.");
        } catch {
          selectedRun = null;
          message("Die Lieferung konnte nicht übernommen werden.");
        } finally {
          await refresh();
          claim.disabled = false;
          busy = false;
        }
      };
      card.append(title, restaurant, claim);
      el("runs").append(card);
    }
    if (runs.length && available.length) {
      const heading = document.createElement("h2");
      heading.textContent = "Meine Lieferungen";
      el("runs").append(heading);
    }
    for (const run of [...runs].sort((a, b) => Number(b.id === selectedRun) - Number(a.id === selectedRun))) {
      const card = document.createElement("section");
      const title = document.createElement("h3");
      title.textContent = run.reference;
      const address = document.createElement("p");
      address.textContent = run.address;
      const map = document.createElement("a");
      const maps = new URL("https://maps.apple.com/");
      maps.searchParams.set("daddr", run.address);
      map.href = maps.href;
      map.target = "_blank";
      map.rel = "noopener noreferrer";
      map.textContent = "Route in Karten öffnen";
      const next = document.createElement("button");
      next.type = "button";
      next.textContent = run.status === "assigned" ? "Losfahren" : "Zustellung bestätigen";
      next.onclick = async () => {
        if (busy) return;
        busy = true;
        next.disabled = true;
        try {
          await request("/rest/v1/rpc/advance_my_delivery_run", {
            p_id: run.id, p_expected: run.status, p_next: run.status === "assigned" ? "on_the_way" : "delivered"
          }, true);
          if (run.status === "on_the_way" && selectedRun === run.id) selectedRun = null;
          message("");
          await refresh();
        } catch {
          message("Der Lieferstatus konnte nicht geändert werden.");
          next.disabled = false;
        } finally { busy = false; }
      };
      card.append(title, address, map);
      if (run.can_update_status !== false) card.append(document.createTextNode(" "), next);
      el("runs").append(card);
    }
  } catch {
    message("Lieferungen konnten gerade nicht geladen werden.");
  }
}

setInterval(() => { if (!busy && !document.hidden) refresh(); }, 15000);
