const SUPABASE_URL = "https://dlapwemckfhxklytbqkk.supabase.co";
const SUPABASE_KEY = "sb_publishable_VeeQLARNn-sULZ4snvp3HA_Hd78H5RN";

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const query = new URLSearchParams(location.search);
const publicID = query.get("r") ?? "";
const storageKey = `haviko-pickup:${publicID}`;
const euro = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
const el = (id) => document.getElementById(id);
const cart = new Map();
let prices = new Map();
let requestID = null;
let orderID = null;
let polling = null;
let minimumOrderCents = 0;
let view = "order";
let selectedCategory = "";
const sections = [];

// Herkunft von der Restaurant-Website (Statistik "Website-Besuch, Klick, Bestellung, Umsatz").
// Nur feste Werte; gilt in diesem Tab bis zu 12 Stunden; die Adresse wird danach bereinigt.
const sourceKey = `haviko-pickup-source:${publicID}`;
const siteSlug = /^[a-z0-9][a-z0-9-]{2,38}[a-z0-9]$/;
const campaigns = new Set(["flyer", "qr", "social", "newsletter", "google", "aktion"]);
const attribution = (() => {
  let found = null;
  if (query.get("src") === "website" && siteSlug.test(query.get("site") ?? "")) {
    found = { source: "website", site: query.get("site"), campaign: campaigns.has(query.get("c")) ? query.get("c") : null, at: Date.now() };
    try { sessionStorage.setItem(sourceKey, JSON.stringify(found)); } catch {}
  } else {
    try {
      const saved = JSON.parse(sessionStorage.getItem(sourceKey));
      if (saved?.source === "website" && siteSlug.test(saved.site ?? "") && Date.now() - Number(saved.at) < 12 * 3600 * 1000) {
        found = { source: "website", site: saved.site, campaign: campaigns.has(saved.campaign) ? saved.campaign : null, at: Number(saved.at) };
      }
    } catch {}
  }
  if (["src", "site", "c"].some((key) => query.has(key))) {
    const clean = new URL(location.href);
    for (const key of ["src", "site", "c"]) clean.searchParams.delete(key);
    try { history.replaceState(null, "", clean.pathname + clean.search + clean.hash); } catch {}
  }
  return found;
})();

async function rpc(name, payload) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  const result = await response.json();
  if (!response.ok) {
    const failure = new Error(result.message || "request_failed");
    failure.code = result.code;
    throw failure;
  }
  return result;
}

// Bestellung anlegen; mit Herkunft über die Website, sonst wie bisher.
async function createOrder(params) {
  if (!attribution) return rpc("create_direct_pickup_order", params);
  try {
    return await rpc("create_direct_pickup_order_attributed", {
      ...params, p_source: "website", p_site: attribution.site, p_campaign: attribution.campaign
    });
  } catch (error) {
    if (error.code !== "PGRST202") throw error;
    return rpc("create_direct_pickup_order", params);
  }
}

function render(menu) {
  el("catalog").replaceChildren();
  el("categories").replaceChildren();
  sections.length = 0;
  cart.clear();
  prices = new Map();
  const categories = new Map();
  for (const item of menu) {
    const category = item.category || "Speisekarte";
    if (!categories.has(category)) categories.set(category, []);
    categories.get(category).push(item);
  }
  for (const [category, items] of categories) {
    const heading = document.createElement("h3");
    heading.textContent = category;
    const group = document.createElement("div");
    sections.push({ category, group });
    group.append(heading);
    el("catalog").append(group);
    for (const item of items) {
      const row = document.createElement("article");
      const info = document.createElement("div");
      info.className = "product-info";
      const name = document.createElement("strong");
      name.textContent = item.name;
      const price = document.createElement("p");
      price.className = "price";
      price.textContent = euro.format(item.price);
      prices.set(item.id, Number(item.price));
      info.append(name);
      if (item.description) {
        const description = document.createElement("p");
        description.textContent = item.description;
        info.append(description);
      }
      if (Array.isArray(item.allergens) && item.allergens.length) {
        const allergens = document.createElement("p");
        allergens.textContent = `Allergene: ${item.allergens.join(", ")}`;
        info.append(allergens);
      }
      info.append(price);
      const quantity = document.createElement("div");
      quantity.className = "quantity";
      const minus = document.createElement("button");
      const plus = document.createElement("button");
      const count = document.createElement("span");
      minus.type = plus.type = "button";
      minus.textContent = "−";
      plus.textContent = "+";
      minus.setAttribute("aria-label", `Weniger ${item.name}`);
      plus.setAttribute("aria-label", `Mehr ${item.name}`);
      const change = (delta) => {
        const value = (cart.get(item.id) ?? 0) + delta;
        cart.delete(item.id);
        if (value) cart.set(item.id, value);
        count.textContent = String(value);
        minus.disabled = value === 0;
        plus.disabled = value >= 20;
        updateTotal();
      };
      minus.onclick = () => change(-1);
      plus.onclick = () => change(1);
      change(0);
      quantity.append(minus, count, plus);
      row.append(info, quantity);
      group.append(row);
    }
  }
  for (const category of ["", ...categories.keys()]) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = category || "Alle Gerichte";
    button.dataset.category = category;
    button.onclick = () => { selectedCategory = category; updateView(); };
    el("categories").append(button);
  }
  updateView();
}

function updateView() {
  const hasMenu = view !== "info" && !orderID;
  el("info").hidden = view !== "info" || Boolean(orderID);
  el("categories").hidden = el("catalog").hidden = !hasMenu;
  el("checkout").hidden = true;
  for (const button of el("sections").querySelectorAll("button")) {
    button.setAttribute("aria-pressed", String(button.dataset.view === view));
  }
  for (const button of el("categories").querySelectorAll("button")) {
    button.setAttribute("aria-pressed", String(button.dataset.category === selectedCategory));
  }
  for (const { category, group } of sections) group.hidden = Boolean(selectedCategory && category !== selectedCategory);
  for (const row of el("catalog").querySelectorAll(".quantity")) row.hidden = view !== "order";
  updateTotal();
}

function imageData(value) {
  if (typeof value !== "string" || value.length > 4_000_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) return null;
  if (value.startsWith("/9j/")) return `data:image/jpeg;base64,${value}`;
  if (value.startsWith("iVBORw0KGgo")) return `data:image/png;base64,${value}`;
  return null;
}

function updateTotal() {
  const total = [...cart].reduce((sum, [id, quantity]) => sum + prices.get(id) * quantity, 0);
  const count = [...cart.values()].reduce((sum, quantity) => sum + quantity, 0);
  el("total").textContent = minimumOrderCents > 0 ? `${euro.format(total)} · Mindestbestellwert ${euro.format(minimumOrderCents / 100)}` : euro.format(total);
  el("basket-count").textContent = `Warenkorb · ${count} Artikel`;
  el("basket-total").textContent = euro.format(total);
  el("basket").hidden = count === 0 || view !== "order" || Boolean(orderID);
  el("submit").disabled = cart.size === 0 || cart.size > 20 || Math.round(total * 100) < minimumOrderCents;
}

const statuses = {
  pending: "Wartet auf Bestätigung",
  accepted: "Angenommen",
  preparing: "In Zubereitung",
  ready: "Abholbereit",
  completed: "Abgeschlossen",
  rejected: "Abgelehnt",
  cancelled: "Storniert"
};

async function refresh() {
  try {
    const result = await rpc("direct_pickup_order_status", { p_id: orderID, p_request_id: requestID });
    if (!result) throw new Error();
    const eta = ["accepted", "preparing"].includes(result.status) && result.prep_minutes ? ` · etwa ${result.prep_minutes} Min.` : "";
    el("order-status").textContent = `${statuses[result.status] ?? "Bestellung erfasst"}${eta} · ${euro.format(result.total)}`;
    for (const [id, token] of [
      ["order-receipt", result.receipt_token],
      ["order-reversal-receipt", result.reversal_receipt_token]
    ]) {
      const receipt = el(id);
      const hasReceipt = typeof token === "string" && /^[a-f0-9-]{36}$/i.test(token);
      receipt.hidden = !hasReceipt;
      if (hasReceipt) {
        const url = new URL("https://gastportal.haviko.de/");
        url.searchParams.set("receipt", token);
        receipt.href = url.href;
      } else {
        receipt.removeAttribute("href");
      }
    }
    if (Array.isArray(result.timeline)) {
      const timeline = el("order-timeline");
      timeline.replaceChildren();
      for (const event of result.timeline) {
        const label = statuses[event.status];
        const timestamp = new Date(event.at);
        if (!label || Number.isNaN(timestamp.getTime())) continue;
        const row = document.createElement("li");
        const time = document.createElement("time");
        time.dateTime = timestamp.toISOString();
        time.textContent = timestamp.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
        row.append(document.createTextNode(label), time);
        timeline.append(row);
      }
    }
    const finished = ["completed", "rejected", "cancelled"].includes(result.status);
    el("order-again").hidden = !finished;
    if (result.status === "rejected" || result.status === "cancelled") clearInterval(polling);
  } catch {
    el("order-status").textContent = "Der aktuelle Status konnte nicht geladen werden.";
  }
}

function showTracking() {
  el("checkout").hidden = el("catalog").hidden = el("sections").hidden = el("categories").hidden = el("basket").hidden = true;
  el("tracking").hidden = false;
  el("order-again").hidden = true;
  el("order-receipt").hidden = el("order-reversal-receipt").hidden = true;
  el("order-timeline").replaceChildren();
  el("message").textContent = "";
  el("refresh").onclick = refresh;
  refresh();
  polling = setInterval(refresh, 12000);
}

el("checkout").addEventListener("submit", async (event) => {
  event.preventDefault();
  el("submit").disabled = true;
  requestID ??= crypto.randomUUID();
  try { sessionStorage.setItem(storageKey, JSON.stringify({ requestID })); } catch {}
  el("message").textContent = "Bestellung wird gesendet …";
  try {
    const result = await createOrder({
      p_public_id: publicID,
      p_request_id: requestID,
      p_name: el("name").value,
      p_phone: el("phone").value,
      p_cart: [...cart].map(([id, quantity]) => ({ id, quantity, displayed_price: prices.get(id).toFixed(2) }))
    });
    orderID = result.id;
    try { sessionStorage.setItem(storageKey, JSON.stringify({ orderID, requestID })); } catch {}
    showTracking();
  } catch (error) {
    if (error.message === "shop_closed") {
      el("message").textContent = "Das Restaurant nimmt gerade keine Abholbestellungen an.";
    } else if (error.message === "minimum_order") {
      el("message").textContent = "Der Mindestbestellwert für die Abholung ist noch nicht erreicht.";
    } else if (["price_changed", "product_unavailable"].includes(error.message)) {
      el("message").textContent = "Die Speisekarte hat sich geändert. Lade sie neu und prüfe deinen Warenkorb.";
    } else if (error.message === "shop_busy") {
      el("message").textContent = "Gerade gehen sehr viele Bestellungen ein. Bitte sende deine Bestellung in einer Minute erneut.";
    } else if (error.message === "on_site_payment_disabled") {
      el("message").textContent = "Dieses Restaurant nimmt online nur vorab bezahlte Bestellungen an. Bestelle bitte im haviko. Gastportal.";
    } else {
      el("message").textContent = "Bestellung konnte nicht bestätigt werden. Du kannst denselben Auftrag erneut senden.";
    }
    updateTotal();
  }
});

function showSiteLink() {
  const link = el("site-link");
  if (!link || !attribution) return;
  link.href = `https://sites.haviko.de/${attribution.site}`;
  link.hidden = false;
}

async function load() {
  showSiteLink();
  if (!uuid.test(publicID)) {
    el("message").textContent = "Öffne den Abhollink deines Restaurants.";
    return;
  }
  try {
    const cached = JSON.parse(sessionStorage.getItem(storageKey));
    if (uuid.test(cached?.requestID)) requestID = cached.requestID;
    if (uuid.test(cached?.orderID) && requestID) {
      orderID = cached.orderID;
      showTracking();
      return;
    }
  } catch {}
  try {
    const shop = await rpc("direct_pickup_menu", { p_public_id: publicID });
    if (!shop?.menu?.length) throw new Error("shop_unavailable");
    el("restaurant").textContent = shop.name;
    document.title = `${shop.name} · haviko.-Abholshop`;
    el("hours").textContent = shop.opening_hours ?? "";
    el("description").textContent = shop.description ?? "";
    el("address").textContent = shop.address ?? "";
    const cover = imageData(shop.cover);
    if (cover) el("cover").style.backgroundImage = `url("${cover}")`;
    const logo = imageData(shop.logo);
    if (logo) {
      el("logo").src = logo;
      el("logo").hidden = false;
    }
    el("sections").hidden = false;
    minimumOrderCents = shop.minimum_order_cents ?? 0;
    render(shop.menu);
    el("message").textContent = "";
  } catch {
    el("message").textContent = "Dieser Abholshop ist derzeit nicht verfügbar.";
  }
}

for (const button of el("sections").querySelectorAll("button")) {
  button.onclick = () => { view = button.dataset.view; updateView(); };
}
el("order-again").onclick = () => {
  clearInterval(polling);
  orderID = requestID = null;
  selectedCategory = "";
  view = "order";
  el("tracking").hidden = true;
  el("message").textContent = "Speisekarte wird geladen …";
  try { sessionStorage.removeItem(storageKey); } catch {}
  load();
};
el("basket-button").onclick = () => {
  el("checkout").hidden = false;
  el("checkout").focus({preventScroll: true});
  el("checkout").scrollIntoView({block: "start"});
};
load();
