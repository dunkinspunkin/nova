// One-message-at-a-time test sheet viewer.
(() => {
  let current = null;
  let polling = false;
  let starting = false;
  let followedSession = null;
  let lastSessionList = "";
  let timer = null;
  let dismissed = null;

  const feed = () => $("chatFeed");
  const duration = (sec) => {
    const n = Math.max(0, Math.floor(sec || 0));
    return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`;
  };

  const bar = document.createElement("div");
  bar.id = "testSheetBar";
  bar.className = "test-sheet-bar hidden";
  const label = document.createElement("div");
  label.className = "test-sheet-label";
  label.setAttribute("role", "status");
  const view = document.createElement("button");
  view.type = "button";
  view.className = "btn-ghost btn-xs hidden";
  view.textContent = "View test chat";
  const stop = document.createElement("button");
  stop.type = "button";
  stop.id = "testSheetStop";
  stop.className = "btn-ghost btn-xs";
  stop.textContent = "Stop";
  const close = document.createElement("button");
  close.type = "button";
  close.className = "btn-icon hidden";
  close.setAttribute("aria-label", "Hide test status");
  close.textContent = "×";
  bar.append(label, view, stop, close);
  const composer = document.querySelector("footer.composer-wrap");
  if (composer) composer.parentNode.insertBefore(bar, composer);

  const settings = document.createElement("div");
  settings.className = "test-sheet-settings";
  settings.innerHTML = `
    <div class="test-sheet-settings-title">Test sheet</div>
    <div class="mcp-note">Sends each Shin Ryujin test prompt as a separate message in a new chat and returns a PDF report card. You can also type "run the test sheet" in chat, with a PDF, DOCX, or text sheet attached.</div>
    <button type="button" id="runTestSheetBtn" class="btn-primary">Run test sheet</button>
    <div id="testSheetSettingsError" class="mcp-note" role="alert"></div>`;
  const profile = $("settingsPanel-profile");
  if (profile) profile.appendChild(settings);

  function removeLive() {
    feed()?.querySelectorAll(":scope > .test-sheet-live").forEach((n) => n.remove());
  }

  function showError(message) {
    bar.classList.remove("hidden");
    label.textContent = message;
    stop.classList.add("hidden");
    close.classList.remove("hidden");
    const err = $("testSheetSettingsError");
    if (err) err.textContent = message;
  }

  async function sync(run) {
    const sid = run.session_id;
    if (!sid) return;
    const watching = state.sessionId === sid ||
      (followedSession && state.sessionId === followedSession) ||
      (run.sessions || []).includes(state.sessionId) && state.sessionId === followedSession;
    const listKey = (run.sessions || []).join(",");
    if (listKey !== lastSessionList) {
      lastSessionList = listKey;
      await loadSessions();
    }
    if (!watching) return;

    const r = await fetch(`/api/sessions/${encodeURIComponent(sid)}/messages`, { cache: "no-store" });
    if (!r.ok) return;
    const msgs = await r.json();
    if (!Array.isArray(msgs)) return;

    if (state.sessionId !== sid) {
      // Don't pull the user back if they switched chats while the request was loading.
      if (state.sessionId !== followedSession) return;
      state.sessionId = sid;
      feed().innerHTML = "";
    } else if (state.sessionId !== sid) {
      return;
    }
    followedSession = sid;
    if (state.sessionId !== sid) return;

    const f = feed();
    const nearBottom = f.scrollHeight - f.scrollTop - f.clientHeight < 140;
    let saved = Array.from(f.children).filter((n) => n.matches(".msg") && !n.classList.contains("test-sheet-live"));
    if (saved.length > msgs.length) {
      f.innerHTML = "";
      saved = [];
    }
    const undoKey = msgs.flatMap((m) => (m.tool_events || [])
      .filter((e) => e && e.name === "undo_code" && e.ok)
      .map((e) => String(e.message_id) + ":" + String(e.id || ""))).join(",");
    const undoState = sid + "|" + undoKey;
    if (undoKey && f.dataset.testUndoState !== undoState && saved.length) {
      f.innerHTML = "";
      saved = [];
    }
    f.dataset.testUndoState = undoState;
    if (saved.length < msgs.length) {
      removeLive();
      for (const m of msgs.slice(saved.length)) {
        const node = appendMessage(m.role, m.content, m.tool_events || []);
        if (fileTaskReport(m.tool_events || [])) {
          const details = node.wrap.querySelector(".file-task-answers");
          if (details) details.open = false;
          loadSessions();
          scrollToFileTask(node.wrap);
        }
      }
      updateRegenerateButtons();
    }

    const waiting = run.running && msgs.length > 0 &&
      msgs[msgs.length - 1].role === "user";
    let live = f.querySelector(":scope > .test-sheet-live");
    if (waiting) {
      if (!live) {
        const node = appendMessage("assistant", "");
        node.wrap.classList.add("test-sheet-live");
        live = node.wrap;
      }
      const bubble = live.querySelector(".bubble");
      const text = run.live_text || "";
      const key = text || run.live_status || "typing";
      if (bubble && bubble.dataset.testLive !== key) {
        bubble.dataset.testLive = key;
        if (text) {
          clearTypingIndicator(bubble);
          bubble.textContent = text.replace(/!\[[^\]]*\]\([^)]*\)/g, "").trim();
        } else if (run.live_status) {
          clearTypingIndicator(bubble);
          bubble.textContent = run.live_status;
        } else {
          showTypingIndicator(bubble);
        }
      }
    } else {
      removeLive();
    }

    const hasReport = !run.running && msgs.length && fileTaskReport(msgs[msgs.length - 1].tool_events || []);
    if (!hasReport && (nearBottom || saved.length === 0)) scrollToBottom();
  }

  async function render(run) {
    if (!run || !run.exists) {
      current = null;
      window.testSheetRun = null;
      $("runTestSheetBtn").disabled = false;
      return;
    }
    const isNew = !current || current.id !== run.id;
    current = run;
    window.testSheetRun = run;
    if (isNew && run.running && !followedSession) {
      followedSession = state.sessionId && (run.sessions || []).includes(state.sessionId)
        ? state.sessionId : null;
    }
    $("runTestSheetBtn").disabled = !!run.running;

    if (dismissed !== run.id || run.running) {
      bar.classList.remove("hidden");
      if (run.running) {
        const count = run.index ? `${run.index} of ${run.total}` : `0 of ${run.total}`;
        label.textContent = `Test sheet · ${count} · ${run.phase} · ${duration(run.elapsed)}`;
      } else {
        label.textContent = `Test sheet ${run.phase === "Stopped" ? "stopped" : "finished"} · ${run.passed} of ${run.total} passed · ${duration(run.elapsed)}`;
        if (run.error) label.textContent += ` · ${run.error}`;
        if (run.phase === "Stopped") label.textContent = `Test sheet stopped · ${run.passed} of ${run.total} passed · ${duration(run.elapsed)}`;
      }
      stop.classList.toggle("hidden", !run.running);
      close.classList.toggle("hidden", !!run.running);
      view.classList.toggle("hidden", state.sessionId === run.session_id);
      if (run.running && stop.dataset.stopping !== run.id) {
        stop.disabled = false;
        stop.textContent = "Stop";
      }
    }
    if (run.running || run._final) await sync(run);
  }

  async function poll() {
    if (polling) return;
    polling = true;
    clearTimeout(timer);
    try {
      const r = await fetch("/api/test-sheet", { cache: "no-store" });
      if (r.ok) {
        const run = await r.json();
        if (run.exists) {
          const wasRunning = !!(current && current.id === run.id && current.running);
          if (!current && !run.running) {
            // Don't show an old completed run when the window opens.
            current = run;
            dismissed = run.id;
          } else {
            if (!run.running && wasRunning) run._final = true;
            await render(run);
            if (!run.running && !wasRunning) {
              view.classList.toggle("hidden", !run.session_id || state.sessionId === run.session_id);
            }
          }
        }
      }
    } catch (_) {
      // Keep the last visible status during a temporary disconnect.
    } finally {
      polling = false;
      timer = setTimeout(poll, current && current.running ? 700 : 4000);
    }
  }

  async function start(attachmentId = null) {
    if (starting) return false;
    if (state.streaming) {
      showError("Wait for Shin Ryujin to finish her current reply before starting the test sheet.");
      return false;
    }
    starting = true;
    $("testSheetSettingsError").textContent = "";
    try {
      const r = await fetch("/api/test-sheet/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ attachment_id: attachmentId || null }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(typeof data.detail === "string" ? data.detail : `HTTP ${r.status}`);
      closeSettings();
      dismissed = null;
      stop.dataset.stopping = "";
      followedSession = data.session_id;
      lastSessionList = "";
      state.sessionId = data.session_id;
      clearFeed();
      current = data;
      window.testSheetRun = data;
      await render(data);
      clearTimeout(timer);
      timer = setTimeout(poll, 300);
      return true;
    } catch (e) {
      showError(`Couldn't start the test sheet: ${e.message}`);
      return false;
    } finally {
      starting = false;
    }
  }

  stop.addEventListener("click", async () => {
    if (!current || !current.running) return;
    stop.disabled = true;
    stop.textContent = "Stopping...";
    stop.dataset.stopping = current.id;
    try {
      const r = await fetch("/api/test-sheet/stop", { method: "POST" });
      const data = await r.json();
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      data._final = true;
      await render(data);
    } catch (e) {
      stop.disabled = false;
      stop.textContent = "Stop";
      stop.dataset.stopping = "";
      label.textContent = `Couldn't stop the test sheet: ${e.message}`;
    }
    poll();
  });
  close.addEventListener("click", () => {
    dismissed = current ? current.id : null;
    bar.classList.add("hidden");
  });
  view.addEventListener("click", async () => {
    if (!current) return;
    await selectSession(current.session_id);
    followedSession = current.session_id;
    view.classList.add("hidden");
    if (current.running) await sync(current);
  });
  $("runTestSheetBtn").addEventListener("click", () => start(null));

  window.testSheetCommand = async (text, attachment) => {
    const command = /^\s*(?:(?:hey|ok|okay)[,\s]+)?(?:(?:shin\s+ryujin|ryujin|shin\s+ryujin|ryujin|nova)[,\s]+)?(?:please\s+)?(?:(?:can|could)\s+(?:you|u)\s+)?(?:run|start|begin)\s+(?:the\s+|this\s+|my\s+|that\s+)?test(?:ing)?[\s-]*sheet(?:\s+(?:one\s+(?:message\s+)?at\s+a\s+time|message\s+by\s+message|one\s+by\s+one))?(?:\s+please)?[\s.!?]*$/i;
    if (command.test(text)) {
      const ok = await start(attachment ? attachment.id : null);
      if (ok) {
        const input = $("chatInput");
        input.value = "";
        input.style.height = "auto";
        clearPendingAttachment();
      }
      return true;
    }
    if (current && current.running && (current.sessions || []).includes(state.sessionId)) {
      label.textContent = "This chat is running the test sheet. Stop the test before sending another message here.";
      return true;
    }
    return false;
  };

  timer = setTimeout(poll, 800);
})();
