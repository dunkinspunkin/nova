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
    ".shared-profile-permission{border:1px solid var(--border,#343844);border-radius:12px;padding:12px 14px;display:flex;flex-direction:column;gap:8px;min-width:0}" +
    ".shared-profile-permission-field{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}" +
    ".shared-profile-permission-field label{font-size:14px;font-weight:600}" +
    "#settingsModal .shared-profile-permission select{min-width:0;max-width:100%;min-height:38px;padding:6px 10px;border:1px solid var(--border,#343844);border-radius:8px;background:var(--surface,#1d2028);color:inherit;font:inherit;font-size:14px}" +
    ".shared-profile-permission-help{font-size:12px;line-height:1.4;opacity:.75}" +
    ".profile-update-note{display:flex;align-items:center;flex-wrap:wrap;gap:6px 10px;max-width:100%;box-sizing:border-box;align-self:flex-start;font-size:12px;line-height:1.4;padding:5px 10px;border:1px solid var(--border,#343844);border-radius:8px;color:inherit}" +
    ".profile-update-text{overflow-wrap:anywhere;min-width:0;opacity:.85}" +
    ".profile-update-undo{border:0;background:transparent;color:var(--accent,#a78bfa);font:inherit;font-weight:600;cursor:pointer;padding:2px 0;text-decoration:underline}" +
    ".profile-update-undo:disabled{opacity:.5;cursor:default}" +
    ".profile-update-error{flex-basis:100%;color:#ff7b7b}" +
    "@media(max-width:480px){.shared-profile-permission-field label,.shared-profile-permission-field #profileEditPermission{width:100%;box-sizing:border-box}.shared-profile-permission-field{gap:8px}}" +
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
      refreshLive();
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

  // Profile editing permission and live synchronization.
  const permissionBox = el("div", "shared-profile-permission");
  const permissionLabel = el("label", "", "Who can edit profiles");
  permissionLabel.htmlFor = "profileEditPermission";
  const permissionSelect = el("select");
  permissionSelect.id = "profileEditPermission";
  [["owner", "Owner only"], ["shared", "Owner and Shin Ryujin"]].forEach(([value, label]) => {
    const option = el("option", "", label);
    option.value = value;
    permissionSelect.appendChild(option);
  });
  const permissionHelp = el("div", "shared-profile-permission-help");
  const permissionField = el("div", "shared-profile-permission-field");
  permissionField.append(permissionLabel, permissionSelect);
  permissionBox.append(permissionField, permissionHelp);
  title.after(permissionBox);

  let savedPermission = "owner";
  let permissionSaving = false;
  let syncing = false;
  let syncAgain = false;

  function showPermission(mode) {
    savedPermission = mode === "shared" ? "shared" : "owner";
    permissionSelect.value = savedPermission;
    permissionHelp.textContent = savedPermission === "shared"
      ? "Shin Ryujin can update profiles when you ask or when you mention a new fact in chat."
      : "Only you can edit these profiles. Shin Ryujin can read them.";
  }
  showPermission("owner");

  permissionSelect.addEventListener("change", async () => {
    const next = permissionSelect.value;
    permissionSaving = true;
    permissionSelect.disabled = true;
    try {
      await flushAll();
      const r = await fetch("/api/profile-editing", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: next })
      });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const out = await r.json();
      showPermission(out.mode);
      setStatus("Saved");
    } catch (e) {
      showPermission(savedPermission);
      setStatus("Couldn't save who can edit profiles.", true);
    } finally {
      permissionSaving = false;
      permissionSelect.disabled = false;
    }
  });

  async function refreshLive() {
    if (syncing) { syncAgain = true; return; }
    syncing = true;
    try {
      const before = versions.owner + ":" + versions.her;
      const r = await fetch("/api/profile-editing", { cache: "no-store" });
      if (!r.ok) return;
      const next = await r.json();
      if (!permissionSaving) showPermission(next.mode);
      if (dirty.size || before !== versions.owner + ":" + versions.her) return;
      await chain;
      if (dirty.size || before !== versions.owner + ":" + versions.her) return;
      if (JSON.stringify(data) !== JSON.stringify(next.profiles)) {
        ++loadSeq;
        const active = document.activeElement;
        // Keep the user's place if they are currently editing another field.
        if (data && active && root.contains(active) && active.tagName === "INPUT") {
          const oldData = data;
          const ownerChanged = JSON.stringify(oldData.owner) !== JSON.stringify(next.profiles.owner);
          const herChanged = JSON.stringify(oldData.her) !== JSON.stringify(next.profiles.her);
          if (ownerChanged || herChanged) {
            data = next.profiles;
            render();
          }
        } else {
          data = next.profiles;
          render();
        }
        syncLegacyInputs();
        setStatus("Saved automatically");
      }
    } catch (_) {
      // The next refresh will try again.
    } finally {
      syncing = false;
      if (syncAgain) {
        syncAgain = false;
        setTimeout(refreshLive, 0);
      }
    }
  }

  function renderNote(wrap, update) {
    if (!wrap || !update || !update.id) return;
    wrap.querySelectorAll(":scope > .profile-update-note").forEach(n => n.remove());
    const note = el("div", "profile-update-note");
    note.dataset.updateId = update.id;
    const text = el("span", "profile-update-text");
    const parts = (update.changes || []).map(c => {
      const label = (c.who === "her" ? "Her " : "") + c.label;
      return c.removed ? label + " removed" : label + " → " + c.value;
    });
    text.textContent = (update.undone ? "Profile update undone: " : "Profile updated: ") + parts.join("; ");
    note.appendChild(text);
    if (!update.undone) {
      const button = el("button", "profile-update-undo", "Undo");
      button.type = "button";
      button.addEventListener("click", async () => {
        button.disabled = true;
        try {
          await flushAll();
          if (dirty.size) throw new Error("Couldn't save your current profile edits.");
          const r = await fetch("/api/profile-updates/" + encodeURIComponent(update.id) + "/undo", { method: "POST" });
          const out = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(out.detail || "Couldn't undo this update.");
          document.querySelectorAll(".profile-update-note").forEach(n => {
            if (n.dataset.updateId === update.id) renderNote(n.parentElement, out);
          });
          await refreshLive();
        } catch (e) {
          button.disabled = false;
          let err = note.querySelector(".profile-update-error");
          if (!err) {
            err = el("span", "profile-update-error");
            note.appendChild(err);
          }
          err.textContent = e.message || "Couldn't undo this update.";
        }
      });
      note.appendChild(button);
    }
    const actions = wrap.querySelector(":scope > .msg-actions");
    if (actions) wrap.insertBefore(note, actions);
    else wrap.appendChild(note);
  }
  window.renderProfileUpdate = renderNote;
  window.addEventListener("shared-profiles-changed", refreshLive);

  setInterval(() => {
    if (!modal.classList.contains("hidden") && document.visibilityState !== "hidden" && !dirty.size) refreshLive();
  }, 2500);

  if (wasOpen) load();
})();
