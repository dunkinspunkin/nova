// --- Career: Settings > Career profile, job cards, tailored document cards, tracker, apply confirm cards ---
(function () {
  const $ = (id) => document.getElementById(id);
  async function api(path, opts) {
    const r = await fetch(path, Object.assign({ cache: "no-store" }, opts || {}));
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.detail || d.message || ("HTTP " + r.status));
    return d;
  }
  const jsonOpts = (method, body) => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) });
  const LIST_FIELDS = ["tools", "skills", "methodologies", "achievements", "education"];

  function setStatus(msg, bad) {
    const el = $("careerStatus");
    if (!el) return;
    el.textContent = msg || "";
    el.classList.toggle("hidden", !msg);
    el.style.color = bad ? "#ff8a8a" : "";
  }

  function expToText(exp) {
    return (exp || []).map((e) => {
      const head = [e.title || "", e.company || ""].join(" | ") + (e.note ? " (" + e.note + ")" : "") + " | " + (e.start || "") + " - " + (e.end || "");
      return head + "\n" + (e.bullets || []).map((b) => "- " + b).join("\n");
    }).join("\n\n");
  }
  function textToExp(txt) {
    return String(txt || "").split(/\n\s*\n/).map((block) => {
      const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
      if (!lines.length) return null;
      const parts = lines[0].split("|").map((p) => p.trim());
      let title = parts[0] || "";
      let note = "";
      const nm = title.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
      let company = parts[1] || "";
      const cm = company.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
      if (cm) { company = cm[1]; note = cm[2]; }
      if (nm && !cm) { title = nm[1]; note = nm[2]; }
      const dates = (parts[2] || "").split(/\s+-\s+/);
      return { title, company, note, start: (dates[0] || "").trim(), end: (dates[1] || "").trim(), bullets: lines.slice(1).map((l) => l.replace(/^[-•*]\s*/, "")) };
    }).filter(Boolean);
  }

  let careerBaseline = null;
  let careerLoadSeq = 0;
  const careerRaw = () => Object.fromEntries(Array.from(document.querySelectorAll('#settingsPanel-career [id^="career_"]')).map((el) => [el.id.slice(7), el.value]));
  function careerBody(raw) {
    const body = {};
    ["name", "preferred_name", "location", "email", "phone", "linkedin", "headline", "summary"].forEach((k) => { if (k in raw) body[k] = raw[k].trim(); });
    LIST_FIELDS.forEach((k) => { if (k in raw) body[k] = raw[k].split("\n").map((s) => s.trim()).filter(Boolean); });
    if ("experience" in raw) body.experience = textToExp(raw.experience);
    return body;
  }
  window.saveCareerChanges = async function () {
    if (!careerBaseline) return true;
    const now = careerRaw();
    const parsed = careerBody(now);
    const changed = Object.fromEntries(Object.keys(parsed).filter((k) => now[k] !== careerBaseline[k]).map((k) => [k, parsed[k]]));
    if (!Object.keys(changed).length) return true;
    try {
      await api("/api/career/profile", jsonOpts("PUT", changed));
      careerBaseline = now;
      setStatus("Career profile saved.");
      return true;
    } catch (e) {
      // Show the Career tab without reloading and losing the unsaved edits.
      document.querySelectorAll("[data-settings-tab]").forEach((b) => {
        const active = b.dataset.settingsTab === "career";
        b.setAttribute("aria-selected", String(active));
        b.tabIndex = active ? 0 : -1;
        const panel = $("settingsPanel-" + b.dataset.settingsTab);
        if (panel) panel.classList.toggle("hidden", !active);
      });
      try { sessionStorage.setItem("nova_settings_tab", "career"); } catch (_) {}
      setStatus("Couldn't save career profile: " + e.message, true);
      return false;
    }
  };

  async function loadCareer() {
    const seq = ++careerLoadSeq;
    try {
      const d = await api("/api/career/profile");
      if (seq !== careerLoadSeq) return;
      const p = d.profile;
      const src = $("careerSource");
      if (!p) {
        if (src) src.textContent = "No career profile yet. Click Rebuild from newest resume.";
        return;
      }
      if (src) src.textContent = "Source: " + (p.source_file || "unknown") + (p.edited ? " (edited by you)" : "");
      ["name", "preferred_name", "location", "email", "phone", "linkedin", "headline", "summary"].forEach((k) => { const el = $("career_" + k); if (el) el.value = p[k] || ""; });
      LIST_FIELDS.forEach((k) => { const el = $("career_" + k); if (el) el.value = (p[k] || []).join("\n"); });
      const ex = $("career_experience");
      if (ex) ex.value = expToText(p.experience);
      careerBaseline = careerRaw();
      if (($("careerStatus") || {}).textContent && $("careerStatus").textContent.startsWith("Couldn't load career profile:")) setStatus("");
      renderTrackerSettings(d.tracker || []);
    } catch (e) { if (seq === careerLoadSeq) setStatus("Couldn't load career profile: " + e.message, true); }
  }

  function renderTrackerSettings(rows) {
    const box = $("careerTracker");
    if (!box) return;
    box.innerHTML = "";
    if (!rows.length) { box.innerHTML = '<div class="mcp-empty">No applications tracked yet.</div>'; return; }
    box.appendChild(trackerTable(rows));
  }

  function trackerTable(rows) {
    const t = document.createElement("table");
    t.className = "career-table";
    const head = t.insertRow();
    ["Company", "Role", "Applied", "Status", "Follow-up", "Notes"].forEach((h) => { const th = document.createElement("th"); th.textContent = h; head.appendChild(th); });
    rows.forEach((r) => {
      const tr = t.insertRow();
      [r.company, r.role, r.date_applied, r.status, r.follow_up_date, r.notes].forEach((v, i) => {
        const td = tr.insertCell();
        if (i === 0 && r.url) { const a = document.createElement("a"); a.href = r.url; a.target = "_blank"; a.rel = "noopener"; a.textContent = v || ""; td.appendChild(a); }
        else td.textContent = v || "";
      });
    });
    return t;
  }

  function wireSettings() {
    const save = $("careerSaveBtn");
    if (!save) return;
    save.onclick = async () => {
      const raw = careerRaw();
      const body = careerBody(raw);
      try { await api("/api/career/profile", jsonOpts("PUT", body)); careerBaseline = raw; setStatus("Career profile saved."); }
      catch (e) { setStatus(e.message, true); }
    };
    $("careerRebuildBtn").onclick = async () => {
      if (!confirm("Rebuild the career profile from your newest resume? Edits you made here will be replaced.")) return;
      try { await api("/api/career/profile/rebuild", jsonOpts("POST")); await loadCareer(); setStatus("Rebuilt from your newest resume."); }
      catch (e) { setStatus(e.message, true); }
    };
    // Cancel, X, Escape and backdrop clicks all close Settings; discard unsaved career edits for each.
    const settingsModal = $("settingsModal");
    if (settingsModal) {
      let wasOpen = !settingsModal.classList.contains("hidden");
      new MutationObserver(() => {
        const isOpen = !settingsModal.classList.contains("hidden");
        if (wasOpen && !isOpen) {
          careerBaseline = null;
          careerLoadSeq++;
          Object.keys(careerRaw()).forEach((k) => { $("career_" + k).value = ""; });
          setStatus("");
        }
        wasOpen = isOpen;
      }).observe(settingsModal, { attributes: true, attributeFilter: ["class"] });
    }
    if (typeof selectSettingsTab === "function") {
      const orig = selectSettingsTab;
      selectSettingsTab = function (tab, ...args) {
        const r = orig(tab, ...args);
        if (tab === "career") loadCareer();
        return r;
      };
    }
  }

  function mkBtn(parent, txt, cls) { const b = document.createElement("button"); b.type = "button"; b.className = cls; b.textContent = txt; parent.appendChild(b); return b; }

  function buildDocsCard(d) {
    const card = document.createElement("div");
    card.className = "code-diff-card career-docs-card";
    const title = document.createElement("div");
    title.className = "code-diff-title";
    title.textContent = "Tailored documents" + (d.job && d.job.title ? ": " + d.job.title + (d.job.company ? " at " + d.job.company : "") : "") + (d.style && d.style !== "normal" ? " (" + d.style + ")" : "");
    card.appendChild(title);
    const pdf = (d.files || []).find((f) => /Resume_tailored\.pdf$/.test(f.name));
    if (pdf) {
      const fr = document.createElement("iframe");
      fr.className = "career-preview";
      fr.src = pdf.url;
      fr.title = "Resume preview";
      card.appendChild(fr);
    }
    const links = document.createElement("div");
    links.className = "career-links";
    (d.files || []).forEach((f) => { const a = document.createElement("a"); a.href = f.url; a.target = "_blank"; a.rel = "noopener"; a.textContent = f.label; links.appendChild(a); });
    card.appendChild(links);
    if (d.folder) { const m = document.createElement("div"); m.className = "code-diff-status"; m.textContent = "Saved in " + d.folder; card.appendChild(m); }
    if (d.gaps && d.gaps.length) { const g = document.createElement("div"); g.className = "code-diff-status"; g.textContent = "Gaps: " + d.gaps.join(", "); card.appendChild(g); }
    const fc = document.createElement("div");
    fc.className = "code-diff-status";
    fc.textContent = (d.fact_flags && d.fact_flags.length) ? "Fact check flagged: " + d.fact_flags.join("; ") : "Fact check: every claim matches your profile.";
    card.appendChild(fc);
    return card;
  }

  function buildTrackerCard(rows) {
    const card = document.createElement("div");
    card.className = "code-diff-card career-tracker-card";
    const title = document.createElement("div");
    title.className = "code-diff-title";
    title.textContent = "Application tracker";
    card.appendChild(title);
    if (!rows.length) { const e = document.createElement("div"); e.className = "code-diff-status"; e.textContent = "No applications tracked yet."; card.appendChild(e); }
    else card.appendChild(trackerTable(rows));
    return card;
  }

  function buildJobsCard(jobs) {
    const card = document.createElement("div");
    card.className = "code-diff-card career-jobs-card";
    const title = document.createElement("div");
    title.className = "code-diff-title";
    title.textContent = "Job search results";
    card.appendChild(title);
    const t = document.createElement("table");
    t.className = "career-table";
    const head = t.insertRow();
    ["#", "Title", "Company", "Location", "Posted", "Salary", "Source"].forEach((h) => { const th = document.createElement("th"); th.textContent = h; head.appendChild(th); });
    jobs.forEach((j, i) => {
      const tr = t.insertRow();
      tr.insertCell().textContent = String(i + 1);
      const td = tr.insertCell();
      const a = document.createElement("a"); a.href = j.url; a.target = "_blank"; a.rel = "noopener"; a.textContent = j.title || j.url; td.appendChild(a);
      [j.company, j.location, j.posted, j.salary, j.source].forEach((v) => { tr.insertCell().textContent = v || ""; });
    });
    card.appendChild(t);
    return card;
  }

  function buildApplyCard(p) {
    const card = document.createElement("div");
    card.className = "code-diff-card career-apply-card";
    card.dataset.pendingId = p.pending_id;
    const title = document.createElement("div");
    title.className = "code-diff-title";
    title.textContent = "Application filled, not submitted" + (p.role ? ": " + p.role : "") + (p.company ? " at " + p.company : "");
    card.appendChild(title);
    const ul = document.createElement("ul");
    (p.filled || []).forEach((f) => { const li = document.createElement("li"); li.textContent = f.field + ": " + f.value; ul.appendChild(li); });
    if (p.uploaded) { const li = document.createElement("li"); li.textContent = "Resume uploaded: " + p.uploaded; ul.appendChild(li); }
    card.appendChild(ul);
    if (p.unfilled && p.unfilled.length) { const u = document.createElement("div"); u.className = "code-diff-status"; u.textContent = "Left for you: " + p.unfilled.join(", "); card.appendChild(u); }
    const actions = document.createElement("div");
    actions.className = "code-diff-actions";
    const approve = mkBtn(actions, "Approve and submit", "btn-primary");
    const reject = mkBtn(actions, "Reject", "btn-ghost");
    const status = document.createElement("span");
    status.className = "code-diff-status";
    actions.appendChild(status);
    card.appendChild(actions);
    function setState(st, msg) {
      card.dataset.status = st;
      if (st !== "pending") { approve.disabled = true; reject.disabled = true; }
      status.textContent = msg || (st === "pending" ? "Nothing is submitted until you click Approve." : st);
    }
    setState(p.status || "pending", p.status && p.status !== "pending" ? p.message : "");
    fetch("/api/career/apply/" + encodeURIComponent(p.pending_id), { cache: "no-store" }).then((r) => r.json()).then((x) => { if (x && x.status && x.status !== "pending") setState(x.status, x.message); }).catch(() => {});
    async function decide(action) {
      approve.disabled = true; reject.disabled = true;
      status.textContent = action === "approve" ? "Submitting..." : "Cancelling...";
      try { const x = await api("/api/career/apply/" + encodeURIComponent(p.pending_id) + "/" + action, jsonOpts("POST")); setState(x.status || action, x.message); }
      catch (e) { status.textContent = e.message; }
    }
    approve.onclick = () => decide("approve");
    reject.onclick = () => decide("reject");
    return card;
  }

  function buildEmailCard(d) {
    const card = document.createElement("div");
    card.className = "code-diff-card career-email-card";
    const title = document.createElement("div");
    title.className = "code-diff-title";
    title.textContent = "Email draft (not sent, Gmail not connected)";
    card.appendChild(title);
    const s = document.createElement("div"); s.textContent = "Subject: " + d.subject; card.appendChild(s);
    const pre = document.createElement("pre"); pre.className = "career-email-body"; pre.textContent = d.body; card.appendChild(pre);
    return card;
  }

  window.renderCareerCards = function (wrap, toolEvents) {
    if (!wrap) return;
    wrap.querySelectorAll(".career-docs-card, .career-tracker-card, .career-jobs-card, .career-apply-card, .career-email-card").forEach((c) => c.remove());
    for (const e of toolEvents || []) {
      if (!e) continue;
      if (e.career_docs) wrap.appendChild(buildDocsCard(e.career_docs));
      if (e.career_tracker) wrap.appendChild(buildTrackerCard(e.career_tracker));
      if (e.career_jobs && e.career_jobs.length) wrap.appendChild(buildJobsCard(e.career_jobs));
      if (e.career_apply && e.career_apply.pending_id) wrap.appendChild(buildApplyCard(e.career_apply));
      if (e.career_email) wrap.appendChild(buildEmailCard(e.career_email));
    }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wireSettings);
  else wireSettings();
})();
