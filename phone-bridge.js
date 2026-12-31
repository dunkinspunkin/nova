(function () {
  const PAGES = location.hostname === "dunkinspunkin.github.io" || location.pathname.indexOf("/nova/") === 0 || document.documentElement.dataset.phoneApp === "1";
  const remoteHost = !/^(127\.0\.0\.1|localhost)$/.test(location.hostname);
  if (!PAGES && !remoteHost) {
    window.NovaPhone = { local: true };
    return;
  }

  const state = { backend: "", token: localStorage.getItem("nova_phone_token") || "" };
  const origFetch = window.fetch.bind(window);
  const OrigWS = window.WebSocket;
  const OrigES = window.EventSource;

  function backendBase() {
    if (PAGES) return state.backend.replace(/\/$/, "");
    return "";
  }

  function rewriteUrl(url) {
    if (!url) return url;
    const base = backendBase();
    if (!base) return url;
    if (url.startsWith("/api/") || url.startsWith("/static/")) return base + url;
    try {
      const u = new URL(url, location.href);
      const ws = u.protocol === "ws:" || u.protocol === "wss:";
      if ((u.origin === location.origin || (ws && u.host === location.host)) && (u.pathname.startsWith("/api/") || u.pathname.startsWith("/static/"))) {
        const target = ws ? base.replace(/^http/, "ws") : base;
        return target + u.pathname + u.search;
      }
    } catch (e) {}
    return url;
  }

  function withToken(url) {
    if (!state.token) return url;
    const u = new URL(url, location.href);
    const base = backendBase() || location.origin;
    if (u.host !== new URL(base, location.href).host || !u.pathname.startsWith("/api/")) return url;
    if (!u.searchParams.get("phone_token")) u.searchParams.set("phone_token", state.token);
    return u.href;
  }

  let finishInitialDiscovery;
  const initialDiscovery = new Promise(function (resolve) { finishInitialDiscovery = resolve; });

  function isBackendApi(url) {
    try {
      const u = new URL(url, location.href);
      const base = backendBase() || location.origin;
      return u.origin === new URL(base, location.href).origin && u.pathname.startsWith("/api/");
    } catch (e) { return false; }
  }

  window.fetch = async function (input, init) {
    init = init ? Object.assign({}, init) : {};
    let url = typeof input === "string" ? input : (input && input.url) || (input ? String(input) : "");
    if (PAGES && !state.backend) await initialDiscovery;
    const next = rewriteUrl(url);
    const headers = new Headers(init.headers || (typeof input !== "string" && input && input.headers) || {});
    if (state.token && isBackendApi(next)) headers.set("Authorization", "Bearer " + state.token);
    init.headers = headers;
    return origFetch(next, init);
  };

  window.WebSocket = function (url, protocols) {
    let next = rewriteUrl(String(url));
    next = withToken(next);
    return protocols ? new OrigWS(next, protocols) : new OrigWS(next);
  };
  window.WebSocket.prototype = OrigWS.prototype;
  window.WebSocket.CONNECTING = OrigWS.CONNECTING;
  window.WebSocket.OPEN = OrigWS.OPEN;
  window.WebSocket.CLOSING = OrigWS.CLOSING;
  window.WebSocket.CLOSED = OrigWS.CLOSED;

  if (OrigES) {
    window.EventSource = function (url, config) {
      let next = rewriteUrl(String(url));
      next = withToken(next);
      return new OrigES(next, config);
    };
    window.EventSource.prototype = OrigES.prototype;
  }

  function protectMedia(proto) {
    const desc = Object.getOwnPropertyDescriptor(proto, "src");
    if (!desc || !desc.set) return;
    Object.defineProperty(proto, "src", {
      configurable: true,
      enumerable: desc.enumerable,
      get: function () { return desc.get.call(this); },
      set: function (value) {
        const raw = String(value || "");
        const next = rewriteUrl(raw);
        if (state.token && /\/api\//.test(next) && !next.startsWith("blob:") && !next.startsWith("data:")) {
          const el = this;
          origFetch(next, { headers: { Authorization: "Bearer " + state.token } })
            .then(function (r) { return r.blob(); })
            .then(function (b) { desc.set.call(el, URL.createObjectURL(b)); })
            .catch(function () { desc.set.call(el, next); });
          return;
        }
        desc.set.call(this, next);
      }
    });
  }
  protectMedia(HTMLImageElement.prototype);
  protectMedia(HTMLMediaElement.prototype);

  function showLogin(message) {
    let box = document.getElementById("phoneLogin");
    if (!box) {
      box = document.createElement("div");
      box.id = "phoneLogin";
      box.innerHTML = '<form id="phoneLoginForm"><h2>Shin Ryujin</h2><p id="phoneLoginMsg"></p><input id="phonePin" type="password" inputmode="numeric" autocomplete="current-password" placeholder="PIN" /><button type="submit">Unlock</button></form>';
      document.body.appendChild(box);
      box.querySelector("#phoneLoginForm").addEventListener("submit", async function (e) {
        e.preventDefault();
        const pin = document.getElementById("phonePin").value;
        const msg = document.getElementById("phoneLoginMsg");
        try {
          const r = await origFetch(backendBase() + "/api/phone/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ pin: pin })
          });
          const data = await r.json().catch(function () { return {}; });
          if (!r.ok || !data.token) {
            msg.textContent = data.error || "Wrong PIN.";
            return;
          }
          state.token = data.token;
          localStorage.setItem("nova_phone_token", data.token);
          box.remove();
          location.reload();
        } catch (err) {
          msg.textContent = "Could not reach Shin Ryujin. Checking for a new address...";
          await discover(true);
        }
      });
    }
    const msg = document.getElementById("phoneLoginMsg");
    if (msg) msg.textContent = message || "Enter the PIN from Shin Ryujin Settings on the PC.";
  }

  async function discover(force) {
    if (!PAGES) {
      state.backend = location.origin;
      return state.backend;
    }
    const urls = ["./backend.json?t=" + Date.now()];
    for (const u of urls) {
      try {
        const r = await origFetch(u, { cache: "no-store" });
        if (!r.ok) continue;
        const data = await r.json();
        if (data && data.backend) {
          state.backend = String(data.backend).replace(/\/$/, "");
          localStorage.setItem("nova_phone_backend", state.backend);
          return state.backend;
        }
      } catch (e) {}
    }
    if (!force) {
      const cached = localStorage.getItem("nova_phone_backend") || "";
      if (cached) state.backend = cached;
    }
    return state.backend;
  }

  let connectionFailed = false;

  async function checkSession() {
    if (!state.backend) {
      showLogin("Shin Ryujin is not reachable yet.");
      return;
    }
    if (!state.token) {
      showLogin();
      return;
    }
    try {
      const r = await origFetch(state.backend + "/api/sessions", {
        headers: { Authorization: "Bearer " + state.token },
        cache: "no-store"
      });
      if (r.status === 401) {
        state.token = "";
        localStorage.removeItem("nova_phone_token");
        showLogin("Enter the PIN from Shin Ryujin Settings on the PC.");
      }
    } catch (e) {
      const previous = state.backend;
      await discover(true);
      if (state.backend && state.backend !== previous) {
        location.reload();
        return;
      }
      connectionFailed = true;
      showLogin("Could not reach Shin Ryujin. It will retry when the PC is back.");
    }
  }

  function addHomeScreenPrompt() {
    if (localStorage.getItem("nova_a2hs_dismissed") === "1") return;
    const standalone = window.navigator.standalone === true || (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches);
    if (standalone) return;
    const bar = document.createElement("div");
    bar.id = "novaA2hs";
    bar.innerHTML = '<strong>Add to Home Screen</strong><p>iPhone: tap Share, then Add to Home Screen.</p><p>Android: tap the menu, then Install app or Add to Home screen.</p><button type="button" id="novaA2hsInstall" hidden>Install</button><button type="button" id="novaA2hsClose">Not now</button>';
    document.body.appendChild(bar);
    document.getElementById("novaA2hsClose").onclick = function () {
      localStorage.setItem("nova_a2hs_dismissed", "1");
      bar.remove();
    };
    window.addEventListener("beforeinstallprompt", function (e) {
      e.preventDefault();
      const btn = document.getElementById("novaA2hsInstall");
      if (!btn) return;
      btn.hidden = false;
      btn.onclick = function () { e.prompt(); };
    });
  }

  function addCameraButton() {
    const attach = document.getElementById("attachBtn");
    if (!attach || document.getElementById("cameraBtn")) return;
    const cam = document.createElement("button");
    cam.type = "button";
    cam.id = "cameraBtn";
    cam.className = "btn-tool icon-tool";
    cam.title = "Camera";
    cam.setAttribute("aria-label", "Camera");
    cam.textContent = "Cam";
    const input = document.createElement("input");
    input.type = "file";
    input.id = "cameraInput";
    input.accept = "image/*";
    input.capture = "environment";
    input.hidden = true;
    attach.parentNode.insertBefore(cam, attach);
    attach.parentNode.insertBefore(input, attach);
    cam.addEventListener("click", function () { input.click(); });
    input.addEventListener("change", function () {
      const target = document.getElementById("attachInput");
      if (!target || !input.files || !input.files.length) return;
      const dt = new DataTransfer();
      for (const f of input.files) dt.items.add(f);
      target.files = dt.files;
      target.dispatchEvent(new Event("change", { bubbles: true }));
    });
  }

  document.addEventListener("click", function (e) {
    const link = e.target && e.target.closest ? e.target.closest("a[href]") : null;
    if (!link || !state.token || e.defaultPrevented) return;
    const href = link.getAttribute("href") || "";
    if (!href.startsWith("/api/")) return;
    e.preventDefault();
    e.stopPropagation();
    origFetch(rewriteUrl(href), { headers: { Authorization: "Bearer " + state.token } })
      .then(function (r) {
        if (!r.ok) throw new Error("Download failed");
        return r.blob();
      })
      .then(function (blob) {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = link.getAttribute("download") || decodeURIComponent(href.split("?")[0].split("/").pop()) || "file";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000);
      })
      .catch(function () {});
  });

  window.NovaPhone = {
    discover: discover,
    ready: (async function () {
      try { await discover(false); } finally { finishInitialDiscovery(); }
      if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", function () {
          addHomeScreenPrompt();
          addCameraButton();
          checkSession();
        });
      } else {
        addHomeScreenPrompt();
        addCameraButton();
        checkSession();
      }
      async function refreshConnection() {
        if (!PAGES) return;
        const before = state.backend;
        await discover(true);
        if (state.backend && state.backend !== before) {
          location.reload();
          return;
        }
        if (connectionFailed && state.backend) {
          try {
            const r = await origFetch(state.backend + "/api/phone/status", { cache: "no-store" });
            if (r.ok) location.reload();
          } catch (e) {}
        }
      }
      setInterval(refreshConnection, 20000);
      window.addEventListener("online", refreshConnection);
      document.addEventListener("visibilitychange", function () {
        if (document.visibilityState === "visible") refreshConnection();
      });
    })()
  };
})();
