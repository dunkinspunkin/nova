// --- Local Gmail: Settings > Email, draft cards, delete confirmation cards ---
(function () {
  const $ = (id) => document.getElementById(id);

  async function api(path, opts) {
    const r = await fetch(path, Object.assign({ cache: "no-store" }, opts || {}));
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.detail || d.message || ("HTTP " + r.status));
    return d;
  }
  const jsonOpts = (method, body) => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) });

  function setStatus(el, msg, bad) {
    if (!el) return;
    el.textContent = msg || "";
    el.classList.toggle("hidden", !msg);
    el.style.color = bad ? "#ff8a8a" : "";
  }

  async function loadGmailSettings() {
    try {
      const s = await api("/api/gmail/settings");
      renderAccounts(s);
      const poll = $("gmailPoll");
      if (poll) poll.value = String(s.poll_minutes || 0);
      const em = $("gmailEmail");
      if (em && !em.value) em.value = s.accounts.length ? "" : (s.suggested_email || "");
      const lbl = $("gmailEmailLabel");
      if (lbl) lbl.textContent = s.accounts.length ? "Add another account (email address)" : "Email address";
    } catch (e) {
      setStatus($("gmailStatus"), "Couldn't load email settings: " + e.message, true);
    }
  }

  function renderAccounts(s) {
    const list = $("gmailAccounts");
    if (!list) return;
    list.innerHTML = "";
    if (!s.accounts.length) {
      const e = document.createElement("div");
      e.className = "mcp-empty";
      e.textContent = "No email account connected yet.";
      list.appendChild(e);
      return;
    }
    for (const a of s.accounts) {
      const row = document.createElement("div");
      row.className = "mcp-item gmail-account-row";
      row.style.cssText = "display:flex;gap:8px;align-items:center;flex-wrap:wrap;";
      const name = document.createElement("span");
      name.textContent = a.email + (a.has_password ? "" : " (no app password)");
      name.style.flex = "1";
      row.appendChild(name);
      const tag = document.createElement("span");
      tag.className = "mcp-note";
      tag.textContent = a.default ? "Default" : "";
      row.appendChild(tag);
      if (!a.default) {
        const b = document.createElement("button");
        b.type = "button"; b.className = "btn-ghost btn-xs"; b.textContent = "Make default";
        b.onclick = async () => { renderAccounts(await api("/api/gmail/default", jsonOpts("PUT", { email: a.email }))); };
        row.appendChild(b);
      }
      const t = document.createElement("button");
      t.type = "button"; t.className = "btn-ghost btn-xs"; t.textContent = "Test";
      t.onclick = async () => {
        setStatus($("gmailStatus"), "Testing " + a.email + "...");
        try { const r = await api("/api/gmail/test", jsonOpts("POST", { email: a.email })); setStatus($("gmailStatus"), r.message, !r.ok); }
        catch (e) { setStatus($("gmailStatus"), e.message, true); }
      };
      row.appendChild(t);
      const rm = document.createElement("button");
      rm.type = "button"; rm.className = "btn-ghost btn-xs"; rm.textContent = "Remove";
      rm.onclick = async () => { renderAccounts(await api("/api/gmail/accounts/" + encodeURIComponent(a.email), { method: "DELETE" })); setStatus($("gmailStatus"), "Removed " + a.email + "."); };
      row.appendChild(rm);
      list.appendChild(row);
    }
  }

  function wireSettings() {
    const save = $("gmailSaveBtn");
    if (!save) return;
    save.onclick = async () => {
      const email = ($("gmailEmail").value || "").trim();
      const pw = $("gmailAppPassword").value || "";
      try {
        const s = await api("/api/gmail/accounts", jsonOpts("POST", { email, app_password: pw }));
        $("gmailAppPassword").value = "";
        $("gmailEmail").value = "";
        renderAccounts(s);
        setStatus($("gmailStatus"), "Saved " + email.toLowerCase() + ". Click Test to check the connection.");
        loadGmailSettings();
      } catch (e) { setStatus($("gmailStatus"), e.message, true); }
    };
    $("gmailPollSave").onclick = async () => {
      try { const s = await api("/api/gmail/poll", jsonOpts("PUT", { poll_minutes: parseInt($("gmailPoll").value || "0", 10) })); setStatus($("gmailStatus"), s.poll_minutes ? ("New-mail checks every " + s.poll_minutes + " min.") : "New-mail notifications off."); }
      catch (e) { setStatus($("gmailStatus"), e.message, true); }
    };
    const orig = selectSettingsTab;
    selectSettingsTab = function (tab, ...args) {
      const r = orig(tab, ...args);
      if (tab === "email" && !$("settingsModal").classList.contains("hidden")) loadGmailSettings();
      return r;
    };
    const openBtn = $("settingsBtn");
    if (openBtn) openBtn.addEventListener("click", () => { const p = $("settingsPanel-email"); if (p && !p.classList.contains("hidden")) loadGmailSettings(); });
  }

  // ---------- cards ----------
  function field(label, value, editable) {
    const row = document.createElement("label");
    row.className = "gmail-field";
    const s = document.createElement("span");
    s.textContent = label;
    const inp = document.createElement("input");
    inp.type = "text"; inp.value = value || ""; inp.readOnly = !editable; inp.dataset.field = label.toLowerCase();
    row.appendChild(s); row.appendChild(inp);
    return row;
  }

  function buildDraftCard(d) {
    const card = document.createElement("div");
    card.className = "code-diff-card gmail-draft-card";
    card.dataset.draftId = d.draft_id;
    const title = document.createElement("div");
    title.className = "code-diff-title";
    const fromAccount = String(d.account || "").trim();
    title.textContent = (d.kind === "reply" ? "Draft reply" : "Draft email") + (fromAccount ? " (from " + fromAccount + ")" : "");
    card.appendChild(title);
    const fields = document.createElement("div");
    fields.className = "gmail-fields";
    if (fromAccount) {
      const fromRow = document.createElement("div");
      fromRow.className = "gmail-from-row";
      fromRow.textContent = "From: " + fromAccount;
      fields.appendChild(fromRow);
    }
    fields.appendChild(field("To", d.to));
    fields.appendChild(field("Cc", d.cc));
    fields.appendChild(field("Subject", d.subject));
    const body = document.createElement("textarea");
    body.className = "gmail-body"; body.readOnly = true; body.value = d.body || ""; body.rows = Math.min(16, Math.max(5, String(d.body || "").split("\n").length + 1));
    fields.appendChild(body);
    card.appendChild(fields);
    const actions = document.createElement("div");
    actions.className = "code-diff-actions";
    const mk = (txt, cls) => { const b = document.createElement("button"); b.type = "button"; b.className = cls; b.textContent = txt; actions.appendChild(b); return b; };
    const sendBtn = mk("Send", "btn-primary");
    const editBtn = mk("Edit", "btn-ghost");
    const saveBtn = mk("Save to Drafts", "btn-ghost");
    const discardBtn = mk("Discard", "btn-ghost");
    const status = document.createElement("span");
    status.className = "code-diff-status";
    actions.appendChild(status);
    card.appendChild(actions);

    let editing = false;
    const inputs = () => Array.from(fields.querySelectorAll("input"));
    function setEditable(on) {
      editing = on;
      inputs().forEach((i) => { i.readOnly = !on; });
      body.readOnly = !on;
      editBtn.textContent = on ? "Done editing" : "Edit";
      card.classList.toggle("editing", on);
    }
    function values() {
      const v = {};
      inputs().forEach((i) => { v[i.dataset.field] = i.value; });
      v.body = body.value;
      return v;
    }
    function fill(x) {
      if (!x) return;
      inputs().forEach((i) => { const k = i.dataset.field; if (k in x) i.value = x[k] || ""; });
      if ("body" in x) body.value = x.body || "";
    }
    function setState(st, msg) {
      const done = st && st !== "draft" && st !== "saved";
      sendBtn.disabled = done; discardBtn.disabled = done; saveBtn.disabled = done || st === "saved"; editBtn.disabled = done;
      if (done) setEditable(false);
      if (st === "superseded") status.textContent = msg || "Replaced by a newer draft.";
      else if (st === "sent") status.textContent = msg || "Sent.";
      else if (st === "discarded") status.textContent = msg || "Discarded.";
      else if (st === "saved") status.textContent = msg || "Saved to Gmail Drafts.";
      else status.textContent = msg || "";
    }
    setState(d.status || "draft");
    fetch("/api/gmail/drafts/" + encodeURIComponent(d.draft_id), { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((x) => { if (x) { if (!editing) fill(x); setState(x.status); } })
      .catch(() => {});

    let busy = false;
    async function act(path, method, payload, pendingText) {
      if (busy) return null;
      busy = true;
      sendBtn.disabled = true;
      status.textContent = pendingText;
      try {
        const r = await api(path, jsonOpts(method, payload));
        return r;
      } catch (e) {
        status.textContent = "Failed: " + e.message;
        sendBtn.disabled = false;
        return null;
      } finally { busy = false; }
    }
    const base = "/api/gmail/drafts/" + encodeURIComponent(d.draft_id);
    sendBtn.addEventListener("click", async () => {
      const r = await act(base + "/send", "POST", values(), "Sending...");
      if (!r) return;
      if (r.draft) fill(r.draft);
      setState(r.status, r.message);
      if (!r.ok && r.status === "draft") sendBtn.disabled = false;
    });
    editBtn.addEventListener("click", async () => {
      if (!editing) { setEditable(true); return; }
      const r = await act(base, "PUT", values(), "Saving changes...");
      if (r) { fill(r); setEditable(false); setState(r.status, "Changes saved."); }
      else sendBtn.disabled = false;
    });
    saveBtn.addEventListener("click", async () => {
      const r = await act(base + "/save", "POST", values(), "Saving to Gmail Drafts...");
      if (!r) return;
      setState(r.status || "draft", r.message);
      if (!r.ok) sendBtn.disabled = false;
    });
    discardBtn.addEventListener("click", async () => {
      const r = await act(base + "/discard", "POST", {}, "Discarding...");
      if (!r) return;
      setState(r.status, r.message);
    });
    return card;
  }

  function buildPendingCard(p) {
    const card = document.createElement("div");
    card.className = "code-diff-card gmail-confirm-card";
    card.dataset.pendingId = p.pending_id;
    const title = document.createElement("div");
    title.className = "code-diff-title";
    title.textContent = p.title || "Confirm";
    card.appendChild(title);
    const meta = document.createElement("div");
    meta.className = "code-diff-meta";
    meta.textContent = p.summary || "";
    card.appendChild(meta);
    const actions = document.createElement("div");
    actions.className = "code-diff-actions";
    const ok = document.createElement("button"); ok.type = "button"; ok.className = "btn-primary"; ok.textContent = "Move to Trash";
    const no = document.createElement("button"); no.type = "button"; no.className = "btn-ghost"; no.textContent = "Reject";
    const status = document.createElement("span"); status.className = "code-diff-status";
    actions.appendChild(ok); actions.appendChild(no); actions.appendChild(status);
    card.appendChild(actions);
    function setState(st, msg) {
      const done = st !== "pending";
      ok.disabled = done; no.disabled = done;
      if (done) { ok.classList.add("hidden"); no.classList.add("hidden"); }
      status.textContent = msg || (st === "approved" ? "Moved to Trash." : st === "rejected" ? "Rejected. Nothing was deleted." : st === "expired" ? "Expired." : "");
    }
    setState(p.status || "pending");
    if ((p.status || "pending") === "pending") {
      fetch("/api/gmail/pending/" + encodeURIComponent(p.pending_id), { cache: "no-store" }).then((r) => r.json()).then((x) => { if (x && x.status !== "pending") setState(x.status); }).catch(() => {});
    }
    async function decide(a) {
      ok.disabled = true; no.disabled = true;
      try {
        const r = await api("/api/gmail/pending/" + encodeURIComponent(p.pending_id) + "/" + a, { method: "POST" });
        setState(r.status, r.message);
      } catch (e) { ok.disabled = false; no.disabled = false; status.textContent = "Failed: " + e.message; }
    }
    ok.addEventListener("click", () => decide("approve"));
    no.addEventListener("click", () => decide("reject"));
    return card;
  }

  window.renderGmailCards = function (wrap, toolEvents) {
    if (!wrap) return;
    wrap.querySelectorAll(".gmail-draft-card, .gmail-confirm-card").forEach((c) => c.remove());
    for (const e of toolEvents || []) {
      if (e && e.gmail_draft && e.gmail_draft.draft_id) wrap.appendChild(buildDraftCard(e.gmail_draft));
      if (e && e.gmail_pending && e.gmail_pending.pending_id) wrap.appendChild(buildPendingCard(e.gmail_pending));
    }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wireSettings);
  else wireSettings();
})();
