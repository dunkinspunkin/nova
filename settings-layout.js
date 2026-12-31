(function () {
  // Settings layout: left sidebar with grouped sections. Keeps every existing control and id.
  const GROUPS = [
    { label: "General", items: [["profile", "Profile"], ["phone", "Phone"], ["screen", "Screen & reminders"]] },
    { label: "Voice & calls", items: [["voice", "Voice & microphone"]] },
    { label: "Connections", items: [["email", "Email"], ["accounts", "Saved logins"], ["career", "Jobs & career"], ["web", "Web tools"]] },
    { label: "Creative tools", items: [["mcp", "Creative tools"]] },
    { label: "Advanced", items: [["skills", "Skills"], ["projects", "Projects"]] },
  ];
  const HEADINGS = {
    profile: ["Profile", "Names and details Shin Ryujin uses when talking with you."],
    phone: ["Phone", "Unlock Shin Ryujin on your phone with a PIN."],
    voice: ["Voice & microphone", "Choose the microphone, the voice, and how fast she speaks."],
    screen: ["Screen & reminders", "Screen sharing, reminder popups, notifications, and code folders."],
    mcp: ["Creative tools", "Apps Shin Ryujin uses to make images, art, and 3D models."],
    accounts: ["Saved logins", "Site logins saved on this PC."],
    web: ["Web tools", "Optional search and page-reading keys."],
    email: ["Email", "Connect Gmail so Shin Ryujin can read and draft email."],
    career: ["Jobs & career", "Your career profile and the jobs Shin Ryujin applied to."],
    skills: ["Skills", "Things Shin Ryujin learned. Drafts wait for your approval."],
    projects: ["Projects", "Project notes Shin Ryujin can look up."],
  };

  function build() {
    const modal = document.querySelector("#settingsModal .settings-modal");
    const tabs = modal && modal.querySelector(".settings-tabs");
    const form = document.getElementById("profileForm");
    if (!modal || !tabs || !form || modal.dataset.cleanLayout) return;
    modal.dataset.cleanLayout = "1";

    const body = document.createElement("div");
    body.className = "settings-body";
    const nav = document.createElement("nav");
    nav.className = "settings-nav";
    nav.setAttribute("aria-label", "Settings sections");
    tabs.parentNode.insertBefore(body, tabs);
    body.appendChild(nav);
    body.appendChild(form);

    tabs.classList.add("settings-nav-tabs");
    tabs.removeAttribute("role");
    nav.appendChild(tabs);

    const known = new Set();
    for (const g of GROUPS) {
      const present = g.items.filter(([id]) => document.getElementById("settingsTab-" + id));
      if (!present.length) continue;
      const group = document.createElement("div");
      group.className = "settings-nav-group";
      const label = document.createElement("div");
      label.className = "settings-nav-label";
      label.textContent = g.label;
      group.appendChild(label);
      for (const [id, text] of present) {
        const b = document.getElementById("settingsTab-" + id);
        b.textContent = text;
        b.classList.add("settings-nav-item");
        group.appendChild(b);
        known.add(id);
      }
      tabs.appendChild(group);
    }
    // Any tab not in the groups still gets a place.
    Array.from(tabs.querySelectorAll(":scope > [data-settings-tab]")).forEach((b) => {
      if (!known.has(b.dataset.settingsTab)) tabs.appendChild(b);
    });

    // Headings for each panel.
    document.querySelectorAll("#settingsContent > .settings-panel").forEach((panel) => {
      const id = panel.id.replace("settingsPanel-", "");
      const h = HEADINGS[id];
      if (!h || panel.querySelector(":scope > .settings-panel-head")) return;
      const head = document.createElement("div");
      head.className = "settings-panel-head";
      const t = document.createElement("h4");
      t.textContent = h[0];
      const s = document.createElement("p");
      s.textContent = h[1];
      head.appendChild(t);
      head.appendChild(s);
      panel.insertBefore(head, panel.firstChild);
    });

    // One source of truth for which section is shown: every tab and every panel, including Phone.
    const previous = selectSettingsTab;
    selectSettingsTab = function (tab) {
      const all = Array.from(document.querySelectorAll("#settingsModal [data-settings-tab]"));
      if (!all.some((b) => b.dataset.settingsTab === tab)) tab = "profile";
      previous(tab === "phone" ? "profile" : tab);
      for (const b of all) {
        const active = b.dataset.settingsTab === tab;
        b.setAttribute("aria-selected", String(active));
        b.tabIndex = active ? 0 : -1;
      }
      document.querySelectorAll("#settingsModal .settings-panel").forEach((p) => {
        p.classList.toggle("hidden", p.id !== "settingsPanel-" + tab);
      });
      const content = document.getElementById("settingsContent");
      if (content) content.scrollTop = 0;
      try { sessionStorage.setItem("nova_settings_tab", tab); } catch (_) {}
      if (tab === "phone" && window.loadPhonePin) window.loadPhonePin();
      const current = document.getElementById("settingsTab-" + tab);
      if (current && nav.scrollWidth > nav.clientWidth) {
        const left = current.offsetLeft - nav.clientWidth / 2 + current.offsetWidth / 2;
        nav.scrollTo({ left: Math.max(0, left), behavior: "smooth" });
      }
    };

    // Keyboard: up/down move through the sidebar list.
    tabs.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const items = Array.from(tabs.querySelectorAll("[data-settings-tab]"));
      const i = items.indexOf(document.activeElement);
      if (i < 0) return;
      e.preventDefault();
      const next = items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length];
      selectSettingsTab(next.dataset.settingsTab);
      next.focus();
    });

    // If settings was last left on Phone, restore it.
    let saved = "profile";
    try { saved = sessionStorage.getItem("nova_settings_tab") || "profile"; } catch (_) {}
    if (saved === "phone") selectSettingsTab("phone");
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", build);
  else build();
})();
