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
  style.textContent += "\n#settingsModal #sharedProfiles{--pf-pad:20px;display:flex;flex-direction:column;gap:16px;margin-top:4px;min-width:0;width:100%;box-sizing:border-box}\n#settingsModal #sharedProfiles [hidden]{display:none!important}\n#settingsModal #sharedProfiles .shared-profiles-title{min-height:24px;align-items:center}\n#settingsModal #sharedProfiles .shared-profiles-title h4{font-size:16px;font-weight:650;line-height:24px;margin:0;color:var(--text,#eceef2)}\n#settingsModal #sharedProfiles .shared-profiles-status{font-size:12px;line-height:18px;color:var(--muted,#8e96a8);opacity:1}\n#settingsModal #sharedProfiles .shared-profile,#settingsModal #sharedProfiles .shared-profile-permission{box-sizing:border-box;width:100%;margin:0;padding:var(--pf-pad);border:1px solid var(--border,#343844);border-radius:12px;background:var(--surface,#15171c);min-width:0}\n#settingsModal #sharedProfiles .shared-profile{display:flex;flex-direction:column;gap:16px}\n#settingsModal #sharedProfiles .shared-profile-header{display:flex;align-items:center;gap:10px;min-width:0}\n#settingsModal #sharedProfiles .shared-profile-avatar{display:inline-flex;align-items:center;justify-content:center;flex:0 0 30px;width:30px;height:30px;border-radius:50%;background:rgba(108,140,255,.14);color:var(--accent,#6c8cff);font-size:13px;font-weight:650;line-height:1}\n#settingsModal #sharedProfiles .shared-profile h5{margin:0;padding:0;font-size:15px;font-weight:600;line-height:22px;color:var(--text,#eceef2);overflow-wrap:anywhere}\n#settingsModal #sharedProfiles .shared-profile-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;min-width:0;margin:0;padding:0}\n#settingsModal #sharedProfiles .shared-profile .shared-profile-fixed,#settingsModal #sharedProfiles .shared-profile-custom{display:flex;flex-direction:column;gap:6px;min-width:0;margin:0;padding:0}\n#settingsModal #sharedProfiles .shared-profile label{margin:0;text-align:left}\n#settingsModal #sharedProfiles .shared-profile .shared-profile-fixed>span:first-child,\n#settingsModal #sharedProfiles .shared-profile .shared-profile-custom-name>span:first-child{display:block;margin:0;padding:0;font-size:12.5px;font-weight:500;line-height:22px;color:var(--muted,#8e96a8);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n#settingsModal #sharedProfiles .shared-profile .shared-profile-fixed>span:first-child{height:22px;box-sizing:border-box}\n#settingsModal #sharedProfiles .shared-profile input{display:block;width:100%;min-width:0;box-sizing:border-box;height:40px;min-height:40px;margin:0;padding:8px 12px;border:1px solid var(--border,#343844);border-radius:9px;background:var(--bg,#0e0f12);color:var(--text,#eceef2);font-family:inherit;font-size:14px;line-height:22px}\n#settingsModal #sharedProfiles .shared-profile input::placeholder{color:var(--muted,#8e96a8);opacity:.8}\n#settingsModal #sharedProfiles .shared-profile-labelbar{display:flex;align-items:center;gap:4px;height:22px;min-width:0}\n#settingsModal #sharedProfiles .shared-profile .shared-profile-custom-name{display:block;flex:1 1 auto;min-width:0;padding:0;cursor:pointer}\n#settingsModal #sharedProfiles .shared-profile input.shared-custom-label{flex:1 1 auto;height:22px;min-height:22px;padding:0 6px;font-size:12.5px;line-height:20px;border-radius:5px}\n#settingsModal #sharedProfiles .shared-profile-actions{display:flex;align-items:center;gap:2px;flex:0 0 auto;opacity:0;pointer-events:none;transition:opacity .12s ease}\n@media(hover:hover){#settingsModal #sharedProfiles .shared-profile-custom:hover .shared-profile-actions{opacity:1;pointer-events:auto}}\n#settingsModal #sharedProfiles .shared-profile-custom:focus-within .shared-profile-actions,\n#settingsModal #sharedProfiles .shared-profile-custom.is-active .shared-profile-actions{opacity:1;pointer-events:auto}\n#settingsModal #sharedProfiles button.shared-profile-icon{display:inline-flex;align-items:center;justify-content:center;flex:0 0 22px;width:22px;height:22px;min-width:0;min-height:0;margin:0;padding:0;border:0;border-radius:5px;background:transparent;color:var(--muted,#8e96a8);box-shadow:none;cursor:pointer}\n#settingsModal #sharedProfiles .shared-profile-icon svg{width:13px;height:13px;display:block;pointer-events:none}\n#settingsModal #sharedProfiles button.shared-profile-rename:hover{background:var(--surface-2,#1c1f26);color:var(--text,#eceef2)}\n#settingsModal #sharedProfiles button.shared-profile-remove:hover{background:rgba(255,123,123,.12);color:#ff7b7b}\n#settingsModal #sharedProfiles button.shared-profile-add{display:flex;align-items:center;justify-content:center;align-self:stretch;width:100%;min-width:0;box-sizing:border-box;height:40px;min-height:40px;margin:0;padding:8px 12px;border:1px dashed var(--border,#343844);border-radius:9px;background:transparent;color:var(--muted,#8e96a8);font:inherit;font-size:13px;font-weight:500;box-shadow:none;cursor:pointer}\n#settingsModal #sharedProfiles button.shared-profile-add:hover{border-color:var(--accent,#6c8cff);color:var(--accent,#6c8cff);background:rgba(108,140,255,.06)}\n#settingsModal #sharedProfiles .shared-profile-draft{display:flex;flex-direction:column;gap:12px;padding:14px;border:1px dashed var(--border,#343844);border-radius:10px;min-width:0;box-sizing:border-box}\n#settingsModal #sharedProfiles .shared-profile-draft-buttons{display:flex;justify-content:flex-end;gap:8px}\n#settingsModal #sharedProfiles .shared-profile-draft-buttons button{width:auto;min-height:34px;margin:0;padding:6px 14px;border:1px solid var(--border,#343844);border-radius:8px;background:transparent;color:var(--text,#eceef2);font:inherit;font-size:13px;cursor:pointer}\n#settingsModal #sharedProfiles .shared-profile-draft-buttons .shared-profile-draft-save{background:var(--accent,#6c8cff);border-color:var(--accent,#6c8cff);color:#fff;font-weight:600}\n#settingsModal #sharedProfiles .shared-profile-draft-error{font-size:12px;color:#ff7b7b}\n#settingsModal #sharedProfiles button:focus-visible{outline:2px solid var(--accent,#6c8cff);outline-offset:2px}\n#settingsModal #sharedProfiles .shared-profile-permission{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:4px 16px}\n#settingsModal #sharedProfiles .shared-profile-permission-field{display:contents}\n#settingsModal #sharedProfiles .shared-profile-permission-field label{grid-column:1;grid-row:1;width:auto;margin:0;padding:0;font-size:14px;font-weight:600;line-height:22px;color:var(--text,#eceef2);align-self:end}\n#settingsModal #sharedProfiles .shared-profile-permission-help{grid-column:1;grid-row:2;margin:0;font-size:12px;line-height:18px;opacity:1;color:var(--muted,#8e96a8);align-self:start}\n#settingsModal #sharedProfiles .shared-profile-permission select{grid-column:2;grid-row:1/3;width:200px;min-width:0;max-width:100%;height:40px;min-height:40px;box-sizing:border-box;margin:0;padding:8px 12px;border:1px solid var(--border,#343844);border-radius:9px;background:var(--bg,#0e0f12);color:var(--text,#eceef2);font-family:inherit;font-size:13px}\n@media(max-width:600px){\n#settingsModal #sharedProfiles{--pf-pad:16px;gap:12px}\n#settingsModal #sharedProfiles .shared-profile,#settingsModal #sharedProfiles .shared-profile-permission{gap:16px}\n#settingsModal #sharedProfiles .shared-profile-grid{grid-template-columns:minmax(0,1fr);gap:16px}\n#settingsModal #sharedProfiles .shared-profile-permission{grid-template-columns:minmax(0,1fr);gap:4px}\n#settingsModal #sharedProfiles .shared-profile-permission-field label{grid-column:1;grid-row:1;width:auto}\n#settingsModal #sharedProfiles .shared-profile-permission-help{grid-column:1;grid-row:2}\n#settingsModal #sharedProfiles .shared-profile-permission select{grid-column:1;grid-row:3;width:100%;margin-top:8px}\n#settingsModal #sharedProfiles button.shared-profile-icon{flex-basis:26px;width:26px;height:22px}\n}\n";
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

  function iconButton(cls, title, paths) {
    const b = el("button", "shared-profile-icon " + cls);
    b.type = "button";
    b.title = title;
    b.setAttribute("aria-label", title);
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.8");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    paths.forEach(d => {
      const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
      p.setAttribute("d", d);
      svg.appendChild(p);
    });
    b.appendChild(svg);
    return b;
  }

  function render() {
    root.querySelectorAll(".shared-profile").forEach(n => n.remove());
    ["owner", "her"].forEach(who => {
      const spec = specs[who], p = data[who];
      const section = el("section", "shared-profile");
      section.dataset.profile = who;
      const header = el("div", "shared-profile-header");
      const initial = (p.name || (who === "owner" ? "Y" : "S")).trim().charAt(0).toUpperCase() || (who === "owner" ? "Y" : "S");
      const avatar = el("span", "shared-profile-avatar", initial);
      avatar.setAttribute("aria-hidden", "true");
      header.append(avatar, el("h5", "", spec.title));
      section.appendChild(header);
      const grid = el("div", "shared-profile-grid");
      spec.fields.forEach(([key, label]) => {
        const lab = el("label", "shared-profile-fixed");
        lab.appendChild(el("span", "", label));
        const i = input(p[key], "", spec.title + " " + label, v => {
          p[key] = v;
          if (key === "name") avatar.textContent = v.trim().charAt(0).toUpperCase() || (who === "owner" ? "Y" : "S");
        }, who);
        i.id = "shared-" + who + "-" + key;
        lab.htmlFor = i.id;
        lab.appendChild(i);
        grid.appendChild(lab);
      });
      section.appendChild(grid);
      p.custom.forEach((c, idx) => {
        const row = el("div", "shared-profile-custom");
        const bar = el("div", "shared-profile-labelbar");
        const lab = el("label", "shared-profile-custom-name");
        const text = el("span", "", c.label || "Untitled field");
        lab.appendChild(text);
        const l = input(c.label, "Label", spec.title + " custom label", v => { c.label = v; }, who);
        l.className = "shared-custom-label";
        l.maxLength = 80;
        l.hidden = true;
        const v = input(c.value, "Value", spec.title + " " + (c.label || "custom value"), val => { c.value = val; }, who);
        v.className = "shared-custom-value";
        v.id = "shared-" + who + "-custom-" + idx;
        v.maxLength = 500;
        lab.htmlFor = v.id;
        text.title = c.label;

        const actions = el("div", "shared-profile-actions");
        const edit = iconButton("shared-profile-rename", "Rename field", ["M12 20h9", "M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"]);
        const rm = iconButton("shared-profile-remove", "Remove custom field", ["M18 6 6 18", "M6 6l12 12"]);
        let renaming = false;
        let previous = c.label;

        function finishRename(focusValue) {
          if (!renaming) return;
          renaming = false;
          if (!c.label.trim() && previous) {
            c.label = previous;
            l.value = previous;
            changed(who, true);
          }
          text.textContent = c.label || "Untitled field";
          text.title = c.label;
          v.setAttribute("aria-label", spec.title + " " + (c.label || "custom value"));
          l.hidden = true;
          lab.hidden = false;
          actions.hidden = false;
          flush(who);
          if (focusValue) v.focus();
        }
        edit.addEventListener("click", () => {
          renaming = true;
          previous = c.label;
          l.value = c.label;
          lab.hidden = true;
          actions.hidden = true;
          l.hidden = false;
          l.focus();
          l.select();
        });
        l.addEventListener("blur", () => finishRename(false));
        l.addEventListener("keydown", e => {
          if (e.key === "Enter" || e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            if (e.key === "Escape" && c.label !== previous) {
              c.label = previous;
              l.value = previous;
              changed(who, true);
            }
            finishRename(true);
          }
        });
        rm.addEventListener("click", () => {
          p.custom.splice(p.custom.indexOf(c), 1);
          changed(who, true);
          render();
        });
        row.addEventListener("pointerdown", () => {
          root.querySelectorAll(".shared-profile-custom.is-active").forEach(n => {
            if (n !== row) n.classList.remove("is-active");
          });
          row.classList.add("is-active");
        });
        actions.append(edit, rm);
        bar.append(lab, l, actions);
        row.append(bar, v);
        grid.appendChild(row);
      });

      const add = el("button", "btn-ghost shared-profile-add", "+ Add field");
      add.type = "button";
      const openAdd = () => {
        if (p.custom.length >= 50) return;
        const draft = el("div", "shared-profile-draft");
        const fields = el("div", "shared-profile-grid");
        function draftField(label, placeholder, max, suffix) {
          const wrap = el("label", "shared-profile-fixed");
          wrap.appendChild(el("span", "", label));
          const i = el("input", "shared-draft-" + suffix);
          i.type = "text";
          i.placeholder = placeholder;
          i.maxLength = max;
          i.autocomplete = "off";
          i.id = "shared-" + who + "-draft-" + suffix;
          wrap.htmlFor = i.id;
          wrap.appendChild(i);
          fields.appendChild(wrap);
          return i;
        }
        const name = draftField("Label", "Field name", 80, "label");
        const value = draftField("Value", "Field value", 500, "value");
        const error = el("div", "shared-profile-draft-error");
        error.setAttribute("role", "alert");
        error.hidden = true;
        const buttons = el("div", "shared-profile-draft-buttons");
        const cancel = el("button", "shared-profile-draft-cancel", "Cancel");
        const save = el("button", "shared-profile-draft-save", "Add field");
        cancel.type = save.type = "button";
        function cancelAdd() {
          draft.remove();
          add.hidden = false;
          add.focus();
        }
        function saveAdd() {
          if (!name.value.trim()) {
            error.textContent = "Enter a label for this field.";
            error.hidden = false;
            name.focus();
            return;
          }
          if (p.custom.length >= 50) return;
          p.custom.push({ label: name.value.trim(), value: value.value });
          changed(who, true);
          render();
          const saved = root.querySelector("#shared-" + who + "-custom-" + (p.custom.length - 1));
          if (saved) saved.focus();
        }
        cancel.addEventListener("click", cancelAdd);
        save.addEventListener("click", saveAdd);
        name.addEventListener("input", () => { error.hidden = true; });
        draft.addEventListener("keydown", e => {
          if (e.key === "Enter" || e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            if (e.key === "Escape") cancelAdd();
            else if (e.target === name) value.focus();
            else if (e.target === value) saveAdd();
          }
        });
        buttons.append(cancel, save);
        draft.append(fields, error, buttons);
        add.hidden = true;
        section.appendChild(draft);
        name.focus();
      };
      add.addEventListener("click", openAdd);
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

  document.addEventListener("pointerdown", e => {
    root.querySelectorAll(".shared-profile-custom.is-active").forEach(n => {
      if (!n.contains(e.target)) n.classList.remove("is-active");
    });
  });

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
      ? "Shin Ryujin can update both profiles from chat."
      : "Only you can edit your profile from chat. Shin Ryujin can always update her own profile from conversation.";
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
