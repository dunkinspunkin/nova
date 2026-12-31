(function () {
  const panel = document.getElementById("settingsPanel-profile");
  const modal = document.getElementById("settingsModal");
  if (!panel || !modal) return;
  const phone = document.documentElement.dataset.phoneProfiles === "1";
  const $ = (id) => document.getElementById(id);

  const style = document.createElement("style");
  style.textContent = 
    ".shared-profiles{display:flex;flex-direction:column;gap:14px;margin-top:4px}" +
    ".shared-profiles-title{display:flex;align-items:center;justify-content:space-between;gap:10px}" +
    ".shared-profiles-title h4,.shared-profile h5{margin:0}" +
    ".shared-profile h5{font-size:15px;font-weight:650;margin-bottom:12px}" +
    ".shared-profile{border:1px solid var(--border,#343844);border-radius:12px;padding:14px;min-width:0}" +
    ".shared-profile-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}" +
    ".shared-profile label{display:flex;flex-direction:column;gap:5px;font-size:13px;min-width:0}" +
    ".shared-profile-custom{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.2fr) 40px;gap:8px;margin-top:10px}" +
    "#settingsModal .shared-profile input{width:100%;min-width:0;box-sizing:border-box}" +
    ".shared-profile-add{margin-top:12px}" +
    ".shared-profile-remove{border:1px solid var(--border,#343844);background:transparent;color:inherit;border-radius:8px;cursor:pointer;font-size:20px;padding:0}" +
    ".shared-profiles-status{font-size:12px;font-weight:400;opacity:.75}" +
    ".phone-settings-shortcuts{display:flex;flex-direction:column;gap:0;margin:4px 16px 12px;border:1px solid var(--border,#343844);border-radius:12px;overflow:hidden;flex:0 0 auto}" +
    ".phone-settings-row{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:40px;padding:4px 12px;box-sizing:border-box;background:transparent;color:inherit;border:0;width:100%;text-align:left;font:inherit;font-size:14px}" +
    ".phone-settings-row+.phone-settings-row{border-top:1px solid var(--border,#343844)}" +
    "button.phone-settings-row{cursor:pointer}" +
    ".phone-settings-row .voice-pill{height:30px!important;flex:0 0 auto}" +
    ".phone-settings-row .phone-settings-arrow{opacity:.65;font-size:20px;line-height:1}" +
    "@media(max-width:380px){.shared-profile-grid{grid-template-columns:minmax(0,1fr)}.shared-profile-custom{grid-template-columns:minmax(0,1fr) minmax(0,1fr) 36px;gap:6px}}";
  document.head.appendChild(style);

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  if (phone) {
    const shortcuts = el("div", "phone-settings-shortcuts");
    shortcuts.id = "phoneSettingsShortcuts";
    const voice = $("voiceToggleBtn");
    if (voice) {
      const row = el("div", "phone-settings-row");
      row.append(el("span", "", "Voice"), voice);
      shortcuts.appendChild(row);
    }
    [["memoryBtn", "Memory", "memoryDrawer"], ["remindersBtn", "Reminders", "remindersDrawer"]].forEach(([id, label]) => {
      const btn = $(id);
      if (!btn) return;
      btn.className = "phone-settings-row";
      btn.type = "button";
      btn.replaceChildren(el("span", "", label), el("span", "phone-settings-arrow", "›"));
      btn.addEventListener("click", () => {
        if (typeof closeSettings === "function") closeSettings();
        else modal.classList.add("hidden");
      }, true);
      shortcuts.appendChild(btn);
    });
    const placeShortcuts = () => {
      const body = modal.querySelector(".settings-body") || $("profileForm");
      if (body.previousElementSibling !== shortcuts) body.parentNode.insertBefore(shortcuts, body);
    };
    placeShortcuts();
    document.addEventListener("DOMContentLoaded", placeShortcuts, { once: true });
  }

  const specs = {
    owner: { title: "Your Profile", fields: [["name","Name"],["age","Age"],["height","Height"],["weight","Weight"]] },
    her: { title: "Her Profile (Shin Ryujin)", fields: [["name","Name"],["age","Age"],["birthday","Birthday"]] }
  };
  const legacy = panel.querySelector(".settings-grid");
  if (legacy) {
    legacy.classList.add("hidden");
    legacy.querySelectorAll("input").forEach(i => { i.required = false; });
  }
  const root = el("div", "shared-profiles");
  root.id = "sharedProfiles";
  const title = el("div", "shared-profiles-title");
  const status = el("span", "shared-profiles-status");
  status.id = "sharedProfilesStatus";
  status.setAttribute("role", "status");
  title.append(el("h4", "", "Profiles"), status);
  root.appendChild(title);
  panel.appendChild(root);
  const placeProfiles = () => {
    const head = panel.querySelector(":scope > .settings-panel-head");
    if (head) head.style.display = "none";
    if (panel.firstChild !== root) panel.insertBefore(root, panel.firstChild);
    root.style.marginBottom = "16px";
    const tab = $("settingsTab-profile");
    if (tab) {
      const walker = document.createTreeWalker(tab, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        if (walker.currentNode.textContent.trim() === "Profile") walker.currentNode.textContent = "Profiles";
      }
    }
  };
  placeProfiles();
  document.addEventListener("DOMContentLoaded", placeProfiles, { once: true });

  let data = null;
  let loadSeq = 0;
  const timers = {};
  const dirty = new Set();
  const versions = { owner: 0, her: 0 };
  let chain = Promise.resolve();

  function setStatus(t, error) {
    status.textContent = t;
    status.style.color = error ? "#ff7b7b" : "";
  }

  function syncLegacyInputs() {
    if (!data) return;
    const birthday = data.owner.custom.find(c => c.label.trim().toLowerCase() === "birthday");
    const values = {
      profName: data.her.name,
      profAge: data.her.age,
      profBirthday: data.her.birthday,
      profUserName: data.owner.name
    };
    Object.entries(values).forEach(([id, value]) => { if ($(id)) $(id).value = value; });
  }

  function flush(who) {
    clearTimeout(timers[who]);
    delete timers[who];
    if (!dirty.has(who) || !data) return chain;
    dirty.delete(who);
    const body = JSON.stringify(data[who]);
    const version = versions[who];
    setStatus("Saving…");
    chain = chain.then(async () => {
      try {
        const r = await fetch("/api/profiles/" + who, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: body,
          keepalive: true
        });
        if (!r.ok) throw new Error("HTTP " + r.status);
        await r.json();
        if (!dirty.size) setStatus("Saved");
      } catch (e) {
        dirty.add(who);
        setStatus("Couldn't save. Edit a field or close it to retry.", true);
      }
    });
    return chain;
  }

  function changed(who, immediate) {
    versions[who]++;
    dirty.add(who);
    clearTimeout(timers[who]);
    if (immediate) flush(who);
    else timers[who] = setTimeout(() => flush(who), 200);
  }
  function flushAll() { ["owner","her"].forEach(flush); return chain; }

  window.addEventListener("submit", e => {
    if (e.target && e.target.id === "profileForm") {
      flushAll();
      syncLegacyInputs();
    }
  }, true);
  window.flushSharedProfiles = flushAll;

  function input(value, placeholder, label, onChange, who) {
    const i = el("input");
    i.type = "text";
    i.value = value || "";
    i.placeholder = placeholder || "";
    i.autocomplete = "off";
    i.setAttribute("aria-label", label);
    i.addEventListener("input", () => { onChange(i.value); changed(who, false); });
    i.addEventListener("change", () => flush(who));
    i.addEventListener("keydown", e => {
      if (e.key === "Enter") { e.preventDefault(); flush(who); }
    });
    return i;
  }

  function render() {
    root.querySelectorAll(".shared-profile").forEach(n => n.remove());
    ["owner", "her"].forEach(who => {
      const spec = specs[who], p = data[who];
      const section = el("section", "shared-profile");
      section.dataset.profile = who;
      section.appendChild(el("h5", "", spec.title));
      const grid = el("div", "shared-profile-grid");
      spec.fields.forEach(([key, label]) => {
        const lab = el("label");
        lab.appendChild(el("span", "", label));
        const i = input(p[key], "", spec.title + " " + label, v => { p[key] = v; }, who);
        i.id = "shared-" + who + "-" + key;
        lab.htmlFor = i.id;
        lab.appendChild(i);
        grid.appendChild(lab);
      });
      section.appendChild(grid);
      const custom = el("div");
      section.appendChild(custom);
      p.custom.forEach((c, idx) => {
        const row = el("div", "shared-profile-custom");
        const l = input(c.label, "Label", spec.title + " custom label", v => { c.label = v; }, who);
        l.className = "shared-custom-label";
        l.maxLength = 80;
        const v = input(c.value, "Value", spec.title + " custom value", val => { c.value = val; }, who);
        v.className = "shared-custom-value";
        v.maxLength = 500;
        const rm = el("button", "shared-profile-remove", "×");
        rm.type = "button";
        rm.title = "Remove field";
        rm.setAttribute("aria-label", "Remove custom field");
        rm.addEventListener("click", () => {
          p.custom.splice(p.custom.indexOf(c), 1);
          changed(who, true);
          render();
        });
        row.append(l, v, rm);
        custom.appendChild(row);
      });
      const add = el("button", "btn-ghost shared-profile-add", "+ Add field");
      add.type = "button";
      add.addEventListener("click", () => {
        if (p.custom.length >= 50) return;
        p.custom.push({ label: "", value: "" });
        changed(who, true);
        render();
        const labels = root.querySelectorAll('[data-profile="' + who + '"] .shared-custom-label');
        if (labels.length) labels[labels.length - 1].focus();
      });
      section.appendChild(add);
      root.appendChild(section);
    });
  }

  async function load() {
    const seq = ++loadSeq;
    try {
      await flushAll();
      if (dirty.size) return;
      const before = versions.owner + ":" + versions.her;
      const r = await fetch("/api/profiles", { cache: "no-store" });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const next = await r.json();
      if (seq !== loadSeq || dirty.size || before !== versions.owner + ":" + versions.her) return;
      data = next;
      setStatus("Saved automatically");
      render();
    } catch (e) {
      setStatus("Couldn't load profiles.", true);
    }
  }

  let wasOpen = !modal.classList.contains("hidden");
  new MutationObserver(() => {
    const open = !modal.classList.contains("hidden");
    if (open === wasOpen) return;
    wasOpen = open;
    if (open) load();
    else flushAll();
  }).observe(modal, { attributes: true, attributeFilter: ["class"] });
  window.addEventListener("pagehide", flushAll);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushAll();
    else if (!modal.classList.contains("hidden") && !dirty.size && !root.contains(document.activeElement)) load();
  });
  if (wasOpen) load();
})();
