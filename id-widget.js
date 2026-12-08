// HAVIKO ID oben rechts auf haviko.de: zeigt Profil, wenn angemeldet.
(function () {
  const SUPABASE_URL = "https://dlapwemckfhxklytbqkk.supabase.co";
  const KEY = "sb_publishable_VeeQLARNn-sULZ4snvp3HA_Hd78H5RN";
  const COOKIE = "haviko_id_session";
  const ACCOUNT = "https://id.haviko.de/";
  const path = location.pathname;
  const here = path.startsWith("/gastro") ? "business" : path.startsWith("/websites") ? "builder" : path.startsWith("/domains") ? "domains" : "account";
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const svg = (d) => '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + "</svg>";
  const I = {
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    layout: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/>',
    fork: '<path d="M3 2v7c0 1.1.9 2 2 2h2a2 2 0 0 0 2-2V2M7 2v20M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3zm0 0v7"/>',
    at: '<circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"/>',
    bag: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18M16 10a4 4 0 0 1-8 0"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>'
  };
  function readCookie() {
    const hit = document.cookie.split(";").map((v) => v.trim()).find((v) => v.startsWith(COOKIE + "="));
    try { return hit ? JSON.parse(decodeURIComponent(hit.slice(COOKIE.length + 1))) : null; } catch { return null; }
  }
  function writeCookie(s) {
    const slim = { access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at, token_type: "bearer" };
    document.cookie = COOKIE + "=" + encodeURIComponent(JSON.stringify(slim)) + "; Max-Age=2592000; Path=/; Domain=.haviko.de; Secure; SameSite=Lax";
  }
  function setLoginLinks() {
    // Jede Anmeldung beginnt mit der HAVIKO ID. Alte Verweise auf login.haviko.de werden umgeleitet.
    document.querySelectorAll('a[href^="https://login.haviko.de/"]').forEach((a) => {
      const q = [];
      if (here !== "account") q.push("from=" + here);
      if (a.href.includes("mode=register")) q.push("mode=register");
      a.href = ACCOUNT + (q.length ? "?" + q.join("&") : "");
    });
  }
  // Sitzungsdienst auf id.haviko.de (08.12.2026): erneuert serverseitig, Refresh-Token im HttpOnly-Cookie.
  // Einfache Anfrage (text/plain), also ohne CORS-Vorabfrage. null = nicht erreichbar, dann wie bisher selbst erneuern.
  async function sessionToken() {
    if (location.protocol !== "https:" || !/(^|\.)haviko\.de$/.test(location.hostname)) return null;
    try {
      const r = await fetch("https://id.haviko.de/session/token", { method: "POST", credentials: "include", headers: { "Content-Type": "text/plain" }, body: '{"kind":"id"}' });
      const v = await r.json().catch(() => null);
      return v ? { status: r.status, v: v } : null;
    } catch (e) { return null; }
  }
  async function profile() {
    let s = readCookie();
    if (!s || !(s.access_token || s.refresh_token)) return null;
    if (!s.expires_at || s.expires_at * 1000 - Date.now() < 60000) {
      const api = await sessionToken();
      if (api && api.status === 401) return null;
      if (api && api.status === 200 && api.v.access_token) s = { access_token: api.v.access_token, expires_at: api.v.expires_at };
    }
    if (s.refresh_token && (!s.expires_at || s.expires_at * 1000 - Date.now() < 60000)) {
      const r = await fetch(SUPABASE_URL + "/auth/v1/token?grant_type=refresh_token", { method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" }, body: JSON.stringify({ refresh_token: s.refresh_token }) });
      if (!r.ok) return null;
      s = await r.json();
      s.expires_at = Math.floor(Date.now() / 1000) + Number(s.expires_in || 3600);
      writeCookie(s);
    }
    const r = await fetch(SUPABASE_URL + "/rest/v1/rpc/my_haviko_id", { method: "POST", headers: { apikey: KEY, Authorization: "Bearer " + s.access_token, "Content-Type": "application/json" }, body: "{}" });
    return r.ok ? r.json() : null;
  }
  function mount(p) {
    const box = document.querySelector(".hvl-nav-actions");
    if (!box) return;
    const ini = (String(p.display_name || p.email || "?").trim().split(/\s+/).map((w) => w[0]).join("").slice(0, 2) || "?").toUpperCase();
    const av = p.avatar_url && /^https:\/\//.test(p.avatar_url) ? '<img src="' + esc(p.avatar_url) + '" alt="">' : esc(ini);
    box.innerHTML = '<div class="hvid"><button class="hvid-btn" type="button" aria-haspopup="menu" aria-expanded="false" aria-label="haviko. ID">' + av + '</button>' +
      '<div class="hvid-menu" role="menu" hidden>' +
      '<div class="hvid-head"><span class="hvid-av">' + av + '</span><span><b>' + esc(p.display_name || "haviko. ID") + '</b><em>' + esc(p.haviko_id) + "</em></span></div>" +
      '<a role="menuitem" class="hvid-main" href="' + ACCOUNT + '">' + svg(I.user) + "Konto verwalten</a>" +
      '<p class="hvid-sec">Produkte</p>' +
      '<a role="menuitem" href="https://builder.haviko.de/">' + svg(I.layout) + "Website Builder</a>" +
      '<a role="menuitem" href="/domains/">' + svg(I.at) + "Domains</a>" +
      '<a role="menuitem" href="https://login.haviko.de/">' + svg(I.fork) + "haviko. Business</a>" +
      '<a role="menuitem" href="https://gastportal.haviko.de/">' + svg(I.bag) + "Gastportal</a>" +
      '<a role="menuitem" class="hvid-out" href="' + ACCOUNT + '?logout=1">' + svg(I.logout) + "Abmelden</a></div></div>";
    const btn = box.querySelector(".hvid-btn"), menu = box.querySelector(".hvid-menu");
    btn.onclick = (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; btn.setAttribute("aria-expanded", String(!menu.hidden)); };
    document.addEventListener("click", (e) => { if (!box.contains(e.target)) { menu.hidden = true; btn.setAttribute("aria-expanded", "false"); } });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") { menu.hidden = true; btn.setAttribute("aria-expanded", "false"); } });
  }
  const css = document.createElement("style");
  css.textContent = ".hvid{position:relative}.hvid-btn{width:40px;height:40px;border-radius:50%;border:2px solid #fff;background:#0a5a49;color:#fff;font-weight:800;font-size:14px;cursor:pointer;overflow:hidden;padding:0;box-shadow:0 2px 8px rgba(0,0,0,.12)}.hvid-btn img,.hvid-av img{width:100%;height:100%;object-fit:cover}" +
    ".hvid-menu{position:absolute;right:0;top:50px;width:270px;background:#fff;border-radius:18px;box-shadow:0 18px 50px rgba(8,55,45,.18);padding:10px;z-index:50;color:#15201d}" +
    ".hvid-head{display:flex;gap:12px;align-items:center;padding:10px 10px 14px;border-bottom:1px solid #e6e9e5;margin-bottom:6px}.hvid-head b{display:block;font-size:15px}.hvid-head em{font-style:normal;color:#63706c;font-size:12.5px;letter-spacing:.04em}" +
    ".hvid-av{width:42px;height:42px;border-radius:50%;background:#e1f1ec;color:#0a5a49;display:grid;place-items:center;font-weight:800;overflow:hidden;flex:none}" +
    ".hvid-menu a{display:flex;align-items:center;gap:10px;padding:10px;border-radius:11px;color:inherit;text-decoration:none;font-weight:600;font-size:14.5px}.hvid-menu a svg{color:#087966}.hvid-menu a:hover{background:#f3f6f4}" +
    ".hvid-sec{margin:8px 10px 2px;font-size:11.5px;font-weight:800;color:#087966;text-transform:uppercase;letter-spacing:.06em}.hvid-out{border-top:1px solid #e6e9e5;margin-top:6px;border-radius:0 0 11px 11px!important}.hvid-out,.hvid-out svg{color:#c83d4d!important}";
  document.head.appendChild(css);
  setLoginLinks();
  profile().then((p) => { if (p && p.haviko_id) mount(p); }).catch(() => {});
})();
