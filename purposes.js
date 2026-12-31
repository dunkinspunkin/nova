/* Purpose icons sidebar: a rail of purpose icons, each with its own chat list. */
(function () {
  const PURPOSES = [
    { id: "general", label: "General", hint: "Everything Shin Ryujin can do" },
    { id: "images", label: "Images", hint: "Pictures, pixel art, sprites" },
    { id: "code", label: "Code", hint: "Scripts, apps, fixing bugs" },
    { id: "roleplay", label: "Roleplay", hint: "Stories, scenes, and photos" },
    { id: "family", label: "Family Apps", hint: "All Relatives" },
    { id: "pc", label: "PC Help", hint: "Windows, files, settings" },
    { id: "health", label: "Health", hint: "Food, workouts, habits" },
    { id: "job", label: "Job Hunt", hint: "Resume, applications, interviews" },
    { id: "gamedev", label: "Game Dev", hint: "Games, levels, assets" },
    { id: "ideas", label: "Ideas", hint: "Brainstorming and plans" },
  ];
  const IDS = new Set(PURPOSES.map((p) => p.id));
  const S = 'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"';
  // Simple original line icons drawn for Shin Ryujin.
  const ICONS = {
    general: `<path d="M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5h-8l-4.5 3.5v-3.5H5A1.5 1.5 0 0 1 3.5 15V7A1.5 1.5 0 0 1 5 5.5z" ${S}/><path d="M8 9.5h8M8 12.5h5" ${S}/>`,
    images: `<rect x="3.5" y="5" width="17" height="14" rx="2.5" ${S}/><circle cx="9" cy="10" r="1.6" ${S}/><path d="M4.5 17l5-5 3.5 3.5 2.5-2.5 4 4" ${S}/>`,
    code: `<path d="M9 7.5L4.5 12 9 16.5M15 7.5L19.5 12 15 16.5M13.2 5.5l-2.4 13" ${S}/>`,
    roleplay: `<path d="M4 8.5c0-2 1.6-3.5 3.5-3.5h9c1.9 0 3.5 1.5 3.5 3.5v4c0 3.5-2.8 6-6.5 6h-3C6.8 18.5 4 16 4 12.5z" ${S}/><circle cx="9" cy="11" r="1.1" fill="currentColor"/><circle cx="15" cy="11" r="1.1" fill="currentColor"/><path d="M9 14.2c1.8 1.4 4.2 1.4 6 0" ${S}/>`,
    family: `<circle cx="8.5" cy="8.5" r="2.6" ${S}/><circle cx="16" cy="9.5" r="2.1" ${S}/><path d="M3.8 18.5c.4-3 2.3-4.8 4.7-4.8s4.3 1.8 4.7 4.8M14 14.2c2.6-.3 4.6 1.3 5.2 4.3" ${S}/>`,
    pc: `<rect x="3.5" y="4.5" width="17" height="11.5" rx="2" ${S}/><path d="M9 19.5h6M12 16v3.5" ${S}/>`,
    health: `<path d="M12 19.5s-7.5-4.4-7.5-9.6A4.1 4.1 0 0 1 12 7.6a4.1 4.1 0 0 1 7.5 2.3c0 5.2-7.5 9.6-7.5 9.6z" ${S}/><path d="M7.5 12h2.3l1.2-2.3 1.8 4.2 1.2-1.9h2.5" ${S}/>`,
    job: `<rect x="3.5" y="7.5" width="17" height="11.5" rx="2" ${S}/><path d="M9 7.5V6a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 6v1.5M3.5 12.5h17" ${S}/>`,
    gamedev: `<path d="M7.5 8h9a4.5 4.5 0 0 1 4.4 5.4l-.5 2.6a2.2 2.2 0 0 1-3.9.9L15 15H9l-1.5 1.9a2.2 2.2 0 0 1-3.9-.9l-.5-2.6A4.5 4.5 0 0 1 7.5 8z" ${S}/><path d="M7.8 10.3v3M6.3 11.8h3" ${S}/><circle cx="15.6" cy="11" r=".9" fill="currentColor"/><circle cx="17.4" cy="12.8" r=".9" fill="currentColor"/>`,
    ideas: `<path d="M9 17.5h6M9.8 20h4.4M12 3.8a5.6 5.6 0 0 0-3.3 10.1c.6.5.9 1.1.9 1.8h4.8c0-.7.3-1.3.9-1.8A5.6 5.6 0 0 0 12 3.8z" ${S}/>`,
  };

  const KEY = "novaPurpose";
  const np = { active: "general", sessions: [], known: new Map() };
  window.NovaPurpose = np;

  function saved() {
    try { const v = localStorage.getItem(KEY); return IDS.has(v) ? v : "general"; } catch { return "general"; }
  }
  function remember(id) { try { localStorage.setItem(KEY, id); } catch {} }
  const purposeOf = (s) => (s && IDS.has(s.purpose) ? s.purpose : "general");
  np.purposeOfSession = (sid) => np.known.get(sid) || null;

  function svg(id) {
    return `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[id]}</svg>`;
  }

  function build() {
    const sidebar = document.getElementById("sidebar");
    if (!sidebar || document.getElementById("purposeRail")) return;
    const rail = document.createElement("nav");
    rail.id = "purposeRail";
    rail.className = "purpose-rail";
    rail.setAttribute("aria-label", "Purposes");
    for (const p of PURPOSES) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "purpose-btn";
      b.dataset.purpose = p.id;
      b.title = `${p.label} - ${p.hint}`;
      b.setAttribute("aria-label", p.label);
      b.innerHTML = `<span class="purpose-icon">${svg(p.id)}</span><span class="purpose-label">${p.label}</span>`;
      b.addEventListener("click", () => select(p.id, true));
      rail.appendChild(b);
    }
    const body = document.createElement("div");
    body.className = "sidebar-body";
    while (sidebar.firstChild) body.appendChild(sidebar.firstChild);
    const head = document.createElement("div");
    head.id = "purposeHead";
    head.className = "purpose-head";
    body.insertBefore(head, body.querySelector("#sessionList"));
    sidebar.append(rail, body);
    np.active = saved();
    paint();
  }

  const WELCOME = {
    "general": [
      "What can I do for you today?",
      "Ask me anything. I can chat, create images, write code, help with your PC, or take care of tasks for you."
    ],
    "images": [
      "Let's make something beautiful",
      "I can create pictures, edit images, or draw pixel art and sprites for you."
    ],
    "code": [
      "Let's build something, {name}",
      "I can write scripts, build apps, or help you find and fix bugs."
    ],
    "roleplay": [
      "Where shall our story go?",
      "Pick a character or a scene, and let's step into a new story together."
    ],
    "family": [
      "Let's work on the family apps",
      "I can help you check, update, and improve the apps for your family."
    ],
    "pc": [
      "How can I help with your PC?",
      "I can look at your files, explain Windows settings, or help sort out a problem."
    ],
    "health": [
      "Let's take good care of you",
      "I can plan meals, suggest workouts, and help you keep up healthy habits."
    ],
    "job": [
      "Let's land that QA job",
      "I can find roles, tailor your resume, apply, and handle recruiter emails."
    ],
    "gamedev": [
      "Let's make your next game",
      "I can help design levels and mechanics, build game worlds, or create assets."
    ],
    "ideas": [
      "Got an idea? Let's build on it",
      "We can brainstorm, explore new possibilities, and turn them into a simple plan."
    ]
  };
  np.renderWelcome = function () {
    const empty = document.getElementById("emptyState");
    if (!empty) return;
    const copy = WELCOME[np.active] || WELCOME.general;
    const name = (typeof state !== "undefined" && state.profile && state.profile.user_name) || "Kismet";
    const title = empty.querySelector("#welcomeTitle");
    const sub = empty.querySelector("p");
    if (title) title.textContent = copy[0].replace("{name}", name);
    if (sub) sub.textContent = copy[1];
  };

  function paint() {
    const p = PURPOSES.find((x) => x.id === np.active) || PURPOSES[0];
    document.querySelectorAll(".purpose-btn").forEach((b) => {
      const on = b.dataset.purpose === np.active;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    const head = document.getElementById("purposeHead");
    if (head) head.innerHTML = `<span class="purpose-head-icon">${svg(p.id)}</span><span class="purpose-head-text"><b>${p.label}</b><small>${p.hint}</small></span>`;
    const btn = document.getElementById("newChatBtn");
    if (btn) btn.textContent = p.id === "general" ? "+ New Chat" : `+ New ${p.label} Chat`;
    np.renderWelcome();
  }

  function select(id, startNew) {
    if (!IDS.has(id)) id = "general";
    np.active = id;
    remember(id);
    paint();
    if (startNew) {
      const cur = typeof state !== "undefined" ? state.sessionId : null;
      const curPurpose = cur ? np.known.get(cur) : null;
      if (!cur || (curPurpose && curPurpose !== id)) {
        if (typeof stopPlayback === "function") stopPlayback();
        state.sessionId = null;
        if (typeof clearPendingScreen === "function") clearPendingScreen();
        if (typeof clearFeed === "function") clearFeed();
      }
    }
    if (typeof loadSessions === "function") loadSessions();
    const input = document.getElementById("chatInput");
    if (input && window.innerWidth > 768) input.focus();
  }
  np.select = select;

  // Called by loadSessions with the full list from the server.
  np.filter = function (sessions) {
    np.sessions = Array.isArray(sessions) ? sessions : [];
    for (const s of np.sessions) np.known.set(s.id, purposeOf(s));
    return np.sessions.filter((s) => purposeOf(s) === np.active);
  };

  // When a chat is opened, show the purpose it belongs to.
  np.syncToSession = function (sid) {
    const p = np.known.get(sid);
    if (p && p !== np.active) {
      np.active = p;
      remember(p);
      paint();
      if (typeof loadSessions === "function") loadSessions();
    }
  };

  // A new chat gets the selected purpose when its first message creates it.
  np.decorate = function (payload) {
    if (payload && !payload.session_id) payload.purpose = np.active;
    return payload;
  };

  np.afterSend = async function (sid) {
    if (!sid) return;
    if (!np.known.has(sid)) {
      // Archived chats (Tests) are not in the session list, so look up the stored purpose
      // instead of stamping the active one over a Roleplay chat.
      try {
        const rr = await fetch("/api/roleplay/session/" + encodeURIComponent(sid));
        if (rr.ok && (await rr.json()).is_roleplay) { np.known.set(sid, "roleplay"); return; }
      } catch {}
      np.known.set(sid, np.active);
      try {
        await fetch("/api/sessions/" + encodeURIComponent(sid) + "/purpose", {
          method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ purpose: np.active }),
        });
      } catch {}
    }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", build);
  else build();
})();
