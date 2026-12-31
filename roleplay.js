/* Roleplay Mode: character cards, lorebook, rulebook, RP controls, manual scene image. Only active in Roleplay chats. */
(function () {
  const RP = {};
  window.NovaRoleplay = RP;
  const $ = (id) => document.getElementById(id);
  const api = (path, opts) => fetch(path, opts).then(async (r) => {
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.detail || ("HTTP " + r.status));
    return data;
  });
  const jbody = (method, obj) => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(obj || {}) });

  let chars = [];
  let lore = [];
  let rpState = null;
  let msgs = [];
  let busy = false;
  let refreshTimer = null;

  const sessionPurpose = new Map();
  function purposeNow() {
    const np = window.NovaPurpose;
    if (!np) return "general";
    const s = typeof state !== "undefined" ? state.sessionId : null;
    if (s && np.known && np.known.get(s)) return np.known.get(s);
    if (s && sessionPurpose.has(s)) return sessionPurpose.get(s);
    if (s) return "unknown";
    return np.active || "general";
  }
  const sid = () => (typeof state !== "undefined" ? state.sessionId : null);
  const isRP = () => purposeNow() === "roleplay";
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function build() {
    if ($("rpBar")) return;
    const composer = document.querySelector(".composer-wrap");
    if (!composer) return;
    const bar = document.createElement("div");
    bar.id = "rpBar";
    bar.className = "rp-bar hidden";
    bar.innerHTML = '<button type="button" class="rp-chip" id="rpCharBtn" title="Character">Character</button>'
      + '<button type="button" class="rp-btn" id="rpContinueBtn" title="Continue her last reply">Continue</button>'
      + '<button type="button" class="rp-btn" id="rpSceneBtn" title="Draw the current scene">Scene</button>'
      + '<button type="button" class="rp-btn" id="rpPanelBtn" title="Roleplay settings">RP</button>';
    composer.insertBefore(bar, composer.firstChild);

    const panel = document.createElement("div");
    panel.id = "rpPanel";
    panel.className = "rp-panel hidden";
    panel.innerHTML = '<div class="rp-panel-card" role="dialog" aria-label="Roleplay">'
      + '<div class="rp-panel-head"><div class="rp-tabs">'
      + '<button type="button" data-tab="chars" class="active">Characters</button>'
      + '<button type="button" data-tab="lore">Lorebook</button>'
      + '<button type="button" data-tab="note">Author\'s Note</button>'
      + '<button type="button" data-tab="rules">Rulebook</button>'
      + '</div><button type="button" class="rp-close" id="rpClose" aria-label="Close">&times;</button></div>'
      + '<div class="rp-panel-body">'
      + '<section data-pane="chars"></section>'
      + '<section data-pane="lore" class="hidden"></section>'
      + '<section data-pane="note" class="hidden"></section>'
      + '<section data-pane="rules" class="hidden"></section>'
      + '</div></div>';
    document.body.appendChild(panel);

    $("rpCharBtn").onclick = () => openPanel("chars");
    $("rpPanelBtn").onclick = () => openPanel("chars");
    $("rpClose").onclick = closePanel;
    panel.addEventListener("click", (e) => { if (e.target === panel) closePanel(); });
    panel.querySelectorAll(".rp-tabs button").forEach((b) => b.onclick = () => showTab(b.dataset.tab));
    $("rpContinueBtn").onclick = continueReply;
    $("rpSceneBtn").onclick = sceneImage;

    document.addEventListener("click", (e) => {
      const b = e.target.closest && e.target.closest(".regen-btn");
      if (!b || !isRP()) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      regenerate();
    }, true);

    const feed = $("chatFeed");
    if (feed) new MutationObserver(scheduleRefresh).observe(feed, { childList: true, subtree: false });
    const np = window.NovaPurpose;
    if (np && np.select) {
      const orig = np.select;
      np.select = function () { const r = orig.apply(this, arguments); scheduleRefresh(); return r; };
    }
    scheduleRefresh();
    // The feed can be re-rendered in place when a reply or regenerate finishes, without a
    // child-list change, so re-decorate when a rendered message has no RP id yet.
    setInterval(() => {
      if (!document.body.classList.contains("rp-mode") || busy) return;
      if (typeof state !== "undefined" && state.streaming) return;
      if (document.querySelector(".rp-editor")) return;
      const nodes = feedMsgs();
      if (nodes.length && nodes.some((n) => !n.dataset.rpId)) scheduleRefresh();
    }, 700);
  }

  function scheduleRefresh() {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(refresh, 150);
  }

  async function refresh() {
    const bar = $("rpBar");
    if (!bar) return;
    let on = isRP();
    if (!on && purposeNow() === "unknown" && sid()) {
      const sess = await api("/api/roleplay/session/" + encodeURIComponent(sid())).catch(() => null);
      sessionPurpose.set(sid(), sess && sess.is_roleplay ? "roleplay" : "general");
      on = isRP();
    }
    bar.classList.toggle("hidden", !on);
    document.body.classList.toggle("rp-mode", on);
    if (!on) { clearDecorations(); return; }
    try { chars = await api("/api/roleplay/characters"); } catch (_) {}
    if (sid()) {
      try {
        if (purposeNow() === "unknown") {
        }
        rpState = await api("/api/roleplay/session/" + encodeURIComponent(sid()));
        msgs = await api("/api/sessions/" + encodeURIComponent(sid()) + "/messages");
      } catch (_) { rpState = null; msgs = []; }
    } else {
      rpState = null; msgs = [];
    }
    paintCharChip();
    decorate();
  }
  RP.refresh = refresh;

  function paintCharChip() {
    const b = $("rpCharBtn");
    const c = rpState && chars.find((x) => x.id === rpState.character_id);
    b.textContent = c ? c.name : (chars.length ? "Pick character" : "Create your first character");
    b.classList.toggle("rp-empty", !c);
  }

  function feedMsgs() {
    return Array.from($("chatFeed").querySelectorAll(":scope > .msg"));
  }

  function clearDecorations() {
    document.querySelectorAll(".rp-edit, .rp-swipe, .rp-scene-img, .rp-editor").forEach((n) => n.remove());
    document.querySelectorAll(".bubble.hidden").forEach((n) => n.classList.remove("hidden"));
  }

  function decorate() {
    if (busy) return;
    clearDecorations();
    const nodes = feedMsgs();
    if (!nodes.length || nodes.length !== msgs.length) return;
    nodes.forEach((node, i) => {
      const m = msgs[i];
      const role = node.classList.contains("user") ? "user" : "assistant";
      if (!m || role !== m.role) return;
      node.dataset.rpId = m.id;
      for (const ev of m.tool_events || []) {
        if (ev && ev.name === "rp_scene" && ev.url) addSceneImg(node, ev.url);
      }
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "rp-edit";
      edit.title = "Edit";
      edit.setAttribute("aria-label", "Edit message");
      edit.textContent = "Edit";
      edit.onclick = () => startEdit(node, m);
      const actions = m.role === "assistant" ? node.querySelector(".msg-actions") : null;
      if (actions) actions.appendChild(edit); else node.appendChild(edit);
    });
    const info = rpState && rpState.alternates_info;
    const lastNode = nodes[nodes.length - 1];
    if (info && info.count > 1 && lastNode && lastNode.classList.contains("assistant") && String(info.message_id) === lastNode.dataset.rpId) {
      const sw = document.createElement("div");
      sw.className = "rp-swipe";
      sw.innerHTML = '<button type="button" class="rp-swipe-prev" aria-label="Previous reply">&lsaquo;</button><span>' + (info.index + 1) + '/' + info.count + '</span><button type="button" class="rp-swipe-next" aria-label="Next reply">&rsaquo;</button>';
      sw.querySelector(".rp-swipe-prev").onclick = () => swipe(-1);
      sw.querySelector(".rp-swipe-next").onclick = () => swipe(1);
      lastNode.appendChild(sw);
    }
  }

  function addSceneImg(node, url) {
    const a = document.createElement("a");
    a.className = "rp-scene-img";
    a.dataset.url = url;
    a.href = url; a.target = "_blank"; a.rel = "noopener";
    const img = document.createElement("img");
    img.src = url; img.alt = "Scene"; img.loading = "lazy";
    a.appendChild(img);
    node.appendChild(a);
  }

  function setBubble(node, role, content) {
    const bubble = node.querySelector(".bubble");
    if (!bubble) return;
    if (role === "user") bubble.textContent = content;
    else { bubble.innerHTML = renderAssistantMarkdown(content); attachCopyHandlers(bubble); }
    const play = node.querySelector(".play-audio-btn");
    if (play) play.dataset.text = content;
  }

  function startEdit(node, m) {
    if (node.querySelector(".rp-editor")) return;
    const bubble = node.querySelector(".bubble");
    const ed = document.createElement("div");
    ed.className = "rp-editor";
    ed.innerHTML = '<textarea rows="4"></textarea><div class="rp-editor-actions"><button type="button" class="rp-btn rp-save">Save</button><button type="button" class="rp-btn rp-cancel">Cancel</button></div>';
    const ta = ed.querySelector("textarea");
    ta.value = m.content || "";
    ed.querySelector(".rp-cancel").onclick = () => { ed.remove(); if (bubble) bubble.classList.remove("hidden"); };
    ed.querySelector(".rp-save").onclick = async () => {
      try {
        const out = await api("/api/roleplay/messages/" + m.id, jbody("PATCH", { content: ta.value, session_id: sid() }));
        m.content = out.content;
        setBubble(node, m.role, out.content);
      } catch (e) { alert(e.message); return; }
      ed.remove(); if (bubble) bubble.classList.remove("hidden");
    };
    if (bubble) bubble.classList.add("hidden");
    node.insertBefore(ed, bubble ? bubble.nextSibling : null);
    ta.focus();
  }

  async function swipe(dir) {
    if (busy || !sid()) return;
    try {
      const out = await api("/api/roleplay/swipe", jbody("POST", { session_id: sid(), direction: dir }));
      const node = feedMsgs().find((n) => n.dataset.rpId === String(out.message_id));
      if (node) setBubble(node, "assistant", out.content);
      if (rpState) rpState.alternates_info = { message_id: out.message_id, index: out.index, count: out.count };
      const label = node && node.querySelector(".rp-swipe span");
      if (label) label.textContent = (out.index + 1) + "/" + out.count;
      const m = msgs.find((x) => x.id === out.message_id);
      if (m) m.content = out.content;
    } catch (e) { console.warn(e); }
  }

  function setBusy(on) {
    busy = on;
    ["rpContinueBtn", "rpSceneBtn"].forEach((id) => { const b = $(id); if (b) b.disabled = on; });
  }

  function regenerate() {
    if (busy || (typeof state !== "undefined" && state.streaming) || !sid()) return;
    const nodes = feedMsgs();
    const last = nodes[nodes.length - 1];
    if (!last || !last.classList.contains("assistant")) return;
    if (typeof regenerateLastReply === "function") regenerateLastReply();
  }

  async function streamPost(url, body, onToken) {
    const resp = await fetch(url, jbody("POST", body));
    if (!resp.ok) throw new Error("HTTP " + resp.status);
    const reader = resp.body.getReader();
    const dec = new TextDecoder();
    let buf = "", done = null;
    while (true) {
      const { value, done: end } = await reader.read();
      if (end) break;
      buf += dec.decode(value, { stream: true });
      let k;
      while ((k = buf.indexOf("\n\n")) >= 0) {
        const line = buf.slice(0, k).trim();
        buf = buf.slice(k + 2);
        if (!line.startsWith("data:")) continue;
        const ev = JSON.parse(line.slice(5));
        if (ev.type === "token") onToken(ev.text);
        else if (ev.type === "done") done = ev;
        else if (ev.type === "error") throw new Error(ev.message);
      }
    }
    return done;
  }

  async function continueReply() {
    if (busy || !sid()) return;
    const nodes = feedMsgs();
    const last = nodes[nodes.length - 1];
    if (!last || !last.classList.contains("assistant")) return;
    setBusy(true);
    const bubble = last.querySelector(".bubble");
    const before = (msgs[msgs.length - 1] || {}).content || "";
    let acc = "";
    try {
      const done = await streamPost("/api/roleplay/continue", { session_id: sid() }, (t) => {
        acc += t;
        if (bubble) bubble.innerHTML = renderAssistantMarkdown(before + "\n\n" + acc);
        scrollToBottom();
      });
      if (done && bubble) setBubble(last, "assistant", done.content);
    } catch (e) {
      if (bubble) setBubble(last, "assistant", before);
    }
    setBusy(false);
    refresh();
  }

  async function sceneImage() {
    if (busy || !sid()) return;
    setBusy(true);
    const btn = $("rpSceneBtn");
    const label = btn.textContent;
    btn.textContent = "Drawing...";
    try {
      await api("/api/roleplay/scene", jbody("POST", { session_id: sid() }));
    } catch (e) {
      alert(e.message);
    }
    btn.textContent = label;
    setBusy(false);
    refresh();
  }

  function openPanel(tab) {
    $("rpPanel").classList.remove("hidden");
    showTab(tab || "chars");
  }
  function closePanel() { $("rpPanel").classList.add("hidden"); }
  async function showTab(tab) {
    const p = $("rpPanel");
    p.querySelectorAll(".rp-tabs button").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
    p.querySelectorAll("[data-pane]").forEach((s) => s.classList.toggle("hidden", s.dataset.pane !== tab));
    if (tab === "chars") await renderChars();
    if (tab === "lore") await renderLore();
    if (tab === "note") renderNote();
    if (tab === "rules") await renderRules();
  }
  const pane = (name) => $("rpPanel").querySelector('[data-pane="' + name + '"]');

  async function renderChars() {
    try { chars = await api("/api/roleplay/characters"); } catch (_) { chars = []; }
    const box = pane("chars");
    const active = rpState && rpState.character_id;
    let html = '<div class="rp-row rp-actions-top"><button type="button" class="rp-btn rp-primary" id="rpNewChar">+ New character</button><label class="rp-btn rp-import">Import card<input type="file" id="rpImport" accept=".json,.png,application/json,image/png" hidden></label></div>';
    if (!chars.length) {
      html += '<p class="rp-empty-state">Create your first character</p>';
    } else {
      html += '<ul class="rp-list">' + chars.map((c) => '<li class="' + (c.id === active ? "active" : "") + '" data-id="' + c.id + '">'
        + (c.avatar ? '<img class="rp-avatar" src="' + esc(c.avatar) + '" alt="">' : '<span class="rp-avatar rp-avatar-empty">' + esc((c.name || "?").slice(0, 1)) + '</span>')
        + '<span class="rp-name">' + esc(c.name) + '</span>'
        + '<button type="button" class="rp-btn rp-use">' + (c.id === active ? "Active" : "Use") + '</button>'
        + '<button type="button" class="rp-btn rp-editc">Edit</button>'
        + '<button type="button" class="rp-btn rp-delc" aria-label="Delete">&times;</button></li>').join("") + '</ul>';
      if (active) html += '<div class="rp-row"><button type="button" class="rp-btn" id="rpNoChar">No character</button></div>';
    }
    html += '<label class="rp-field">Your character\'s name in this chat<input type="text" id="rpUserPersona" placeholder="Kismet" value="' + esc((rpState && rpState.user_persona) || "") + '"></label>';
    box.innerHTML = html;
    $("rpNewChar").onclick = () => renderCharEditor(null);
    $("rpImport").onchange = async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      const fd = new FormData();
      fd.append("file", f);
      try { await api("/api/roleplay/characters/import", { method: "POST", body: fd }); } catch (err) { alert(err.message); }
      renderChars();
    };
    box.querySelectorAll(".rp-list li").forEach((li) => {
      const id = li.dataset.id;
      li.querySelector(".rp-use").onclick = () => pickChar(id);
      li.querySelector(".rp-editc").onclick = () => renderCharEditor(id);
      li.querySelector(".rp-delc").onclick = async () => {
        if (!confirm("Delete this character?")) return;
        await api("/api/roleplay/characters/" + id, { method: "DELETE" });
        renderChars(); refresh();
      };
    });
    const none = $("rpNoChar");
    if (none) none.onclick = () => pickChar("");
    $("rpUserPersona").onchange = async (e) => {
      try { await ensureSession(); } catch (_) { return; }
      rpState = await api("/api/roleplay/session/" + encodeURIComponent(sid()), jbody("PUT", { user_persona: e.target.value }));
    };
    paintCharChip();
  }

  async function ensureSession() {
    if (sid()) return sid();
    const sess = await api("/api/sessions", jbody("POST", { title: "New Roleplay Chat", purpose: "roleplay" }));
    state.sessionId = sess.id;
    if (window.NovaPurpose) window.NovaPurpose.known.set(sess.id, "roleplay");
    if (typeof loadSessions === "function") await loadSessions();
    return sess.id;
  }

  async function pickChar(id) {
    try { await ensureSession(); } catch (e) { alert(e.message); return; }
    rpState = await api("/api/roleplay/session/" + encodeURIComponent(sid()), jbody("PUT", { character_id: id }));
    if (rpState.greeting_added && typeof selectSession === "function") await selectSession(sid());
    renderChars();
    refresh();
  }

  function renderCharEditor(id) {
    const c = (id && chars.find((x) => x.id === id)) || {};
    const box = pane("chars");
    box.innerHTML = '<div class="rp-editor-card" id="rpCharEditor">'
      + '<label class="rp-field">Name<input type="text" id="rpFName" value="' + esc(c.name) + '"></label>'
      + '<label class="rp-field">Persona<textarea id="rpFPersona" rows="4">' + esc(c.persona) + '</textarea></label>'
      + '<label class="rp-field">Scenario<textarea id="rpFScenario" rows="3">' + esc(c.scenario) + '</textarea></label>'
      + '<label class="rp-field">Greeting<textarea id="rpFGreeting" rows="3">' + esc(c.greeting) + '</textarea></label>'
      + '<label class="rp-field">Example dialogue<textarea id="rpFExample" rows="3">' + esc(c.example_dialogue) + '</textarea></label>'
      + '<label class="rp-field">Your character\'s name (optional)<input type="text" id="rpFUser" placeholder="Kismet" value="' + esc(c.user_persona) + '"></label>'
      + '<label class="rp-field">Avatar (optional)<input type="file" id="rpFAvatar" accept="image/*"></label>'
      + (c.avatar ? '<img class="rp-avatar rp-avatar-lg" src="' + esc(c.avatar) + '" alt="">' : "")
      + '<div class="rp-row"><button type="button" class="rp-btn rp-primary" id="rpFSave">Save</button><button type="button" class="rp-btn" id="rpFBack">Back</button></div></div>';
    let avatarData = null;
    $("rpFAvatar").onchange = (e) => {
      const f = e.target.files[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => { avatarData = r.result; };
      r.readAsDataURL(f);
    };
    $("rpFBack").onclick = () => renderChars();
    $("rpFSave").onclick = async () => {
      const body = {
        name: $("rpFName").value, persona: $("rpFPersona").value, scenario: $("rpFScenario").value,
        greeting: $("rpFGreeting").value, example_dialogue: $("rpFExample").value, user_persona: $("rpFUser").value,
      };
      if (avatarData) body.avatar = avatarData;
      try {
        if (id) await api("/api/roleplay/characters/" + id, jbody("PUT", body));
        else await api("/api/roleplay/characters", jbody("POST", body));
      } catch (e) { alert(e.message); return; }
      renderChars(); refresh();
    };
    $("rpFName").focus();
  }

  async function renderLore() {
    try { lore = await api("/api/roleplay/lorebook"); } catch (_) { lore = []; }
    const box = pane("lore");
    let html = '<div class="rp-row rp-actions-top"><button type="button" class="rp-btn rp-primary" id="rpNewLore">+ New entry</button></div>';
    if (!lore.length) html += '<p class="rp-empty-state">No lorebook entries yet</p>';
    else html += '<ul class="rp-list">' + lore.map((e) => '<li data-id="' + e.id + '">'
      + '<span class="rp-name"><b>' + esc(e.title || e.keywords.join(", ")) + '</b><small>' + esc(e.category) + ' &middot; ' + esc(e.keywords.join(", ")) + '</small></span>'
      + '<button type="button" class="rp-btn rp-editl">Edit</button>'
      + '<button type="button" class="rp-btn rp-dell" aria-label="Delete">&times;</button></li>').join("") + '</ul>';
    box.innerHTML = html;
    $("rpNewLore").onclick = () => renderLoreEditor(null);
    box.querySelectorAll(".rp-list li").forEach((li) => {
      li.querySelector(".rp-editl").onclick = () => renderLoreEditor(li.dataset.id);
      li.querySelector(".rp-dell").onclick = async () => {
        if (!confirm("Delete this entry?")) return;
        await api("/api/roleplay/lorebook/" + li.dataset.id, { method: "DELETE" });
        renderLore();
      };
    });
  }

  function renderLoreEditor(id) {
    const e = (id && lore.find((x) => x.id === id)) || {};
    const box = pane("lore");
    const cats = ["character", "location", "relationship", "other"];
    box.innerHTML = '<div class="rp-editor-card" id="rpLoreEditor">'
      + '<label class="rp-field">Title<input type="text" id="rpLTitle" value="' + esc(e.title) + '"></label>'
      + '<label class="rp-field">Keywords (comma separated)<input type="text" id="rpLKeys" value="' + esc((e.keywords || []).join(", ")) + '"></label>'
      + '<label class="rp-field">Note<textarea id="rpLNote" rows="4">' + esc(e.note) + '</textarea></label>'
      + '<label class="rp-field">Type<select id="rpLCat">' + cats.map((c) => '<option value="' + c + '"' + (e.category === c ? " selected" : "") + '>' + c + '</option>').join("") + '</select></label>'
      + '<label class="rp-field">Only for character<select id="rpLChar"><option value="">Any character</option>' + chars.map((c) => '<option value="' + c.id + '"' + (e.character_id === c.id ? " selected" : "") + '>' + esc(c.name) + '</option>').join("") + '</select></label>'
      + '<div class="rp-row"><button type="button" class="rp-btn rp-primary" id="rpLSave">Save</button><button type="button" class="rp-btn" id="rpLBack">Back</button></div></div>';
    $("rpLBack").onclick = () => renderLore();
    $("rpLSave").onclick = async () => {
      const body = { title: $("rpLTitle").value, keywords: $("rpLKeys").value, note: $("rpLNote").value, category: $("rpLCat").value, character_id: $("rpLChar").value };
      try {
        if (id) await api("/api/roleplay/lorebook/" + id, jbody("PUT", body));
        else await api("/api/roleplay/lorebook", jbody("POST", body));
      } catch (err) { alert(err.message); return; }
      renderLore();
    };
  }

  function renderNote() {
    const box = pane("note");
    const st = rpState || {};
    box.innerHTML = '<label class="rp-field">Author\'s Note<textarea id="rpNote" rows="4" placeholder="e.g. Keep the tone tense and slow.">' + esc(st.authors_note) + '</textarea></label>'
      + '<label class="rp-field">Depth (messages from the end)<input type="number" id="rpDepth" min="0" max="10" value="' + esc(st.authors_depth == null ? 2 : st.authors_depth) + '"></label>'
      + '<p class="rp-hint">Tip: type (OOC: ...) in a message to steer without it being part of the story.</p>'
      + '<div class="rp-row"><button type="button" class="rp-btn rp-primary" id="rpNoteSave">Save</button></div>';
    $("rpNoteSave").onclick = async () => {
      try { await ensureSession(); } catch (e) { alert(e.message); return; }
      rpState = await api("/api/roleplay/session/" + encodeURIComponent(sid()), jbody("PUT", { authors_note: $("rpNote").value, authors_depth: $("rpDepth").value }));
      closePanel();
    };
  }

  async function renderRules() {
    const box = pane("rules");
    const data = await api("/api/roleplay/rulebook");
    box.innerHTML = '<label class="rp-field">Master Roleplay Rulebook<textarea id="rpRules" rows="16" class="rp-rules">' + esc(data.text) + '</textarea></label>'
      + '<div class="rp-row"><button type="button" class="rp-btn rp-primary" id="rpRulesSave">Save</button><button type="button" class="rp-btn" id="rpRulesReset">Reset to default</button></div>';
    $("rpRulesSave").onclick = async () => {
      await api("/api/roleplay/rulebook", jbody("PUT", { text: $("rpRules").value }));
      closePanel();
    };
    $("rpRulesReset").onclick = async () => {
      if (!confirm("Reset the rulebook to the default?")) return;
      const d = await api("/api/roleplay/rulebook/reset", { method: "POST" });
      $("rpRules").value = d.text;
    };
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", build);
  else build();
})();
