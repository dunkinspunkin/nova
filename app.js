const state = {
  sessionId: null,
  profile: { name: "Shin Ryujin", gender: "Female (she/her)", birthday: "December 26", age: "", user_name: "Kismet" },
  voice: { tts_engine: "supertonic", tts_voice: "F1", tts_speed: 1.0 },
  voiceReplyEnabled: localStorage.getItem("nova_voice_reply") === "1",
  streaming: false,
  abortController: null,
  recording: false,
  mediaRecorder: null,
  audioChunks: [],
  currentAudio: null,
  currentAudioUrl: null,
  pendingScreen: null,
  pendingAttachment: null,
};

const $ = (id) => document.getElementById(id);

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Only the backend's verified image metadata can authorize assistant images.
function verifiedAssistantImages(events = []) {
  const out = [];
  const seen = new Set();
  for (const ev of events || []) {
    if (!ev || !Array.isArray(ev.verified_images)) continue;
    for (const im of ev.verified_images) {
      if (!im || im.tool_origin !== true) continue;
      if (!["capture_screen", "cached_screen", "live_screen", "generate_image", "image_to_aseprite", "watch_video", "mcp_call_tool", "mcp_list_tools"].includes(im.source)) continue;
      if (im.source === "live_screen") continue;
      const pattern = (im.source === "generate_image" || im.source === "image_to_aseprite" || im.source === "watch_video" || im.source === "mcp_call_tool" || im.source === "mcp_list_tools")
        ? /^\/api\/files\/generated\/[A-Za-z0-9_-][A-Za-z0-9._-]*$/
        : /^\/api\/files\/captures\/[A-Za-z0-9_-][A-Za-z0-9._-]*$/;
      if (!pattern.test(im.url || "") || seen.has(im.url)) continue;
      seen.add(im.url);
      out.push(im);
    }
  }
  return out;
}

function assistantImageUrls(events = []) {
  return new Set(verifiedAssistantImages(events).map((im) => im.url));
}

function sanitizeAssistantImages(content, allowed) {
  if (!content) return content || "";
  const clean = (part) => part
    .replace(/!\[[^\]\n]*\]\(\s*<?([^)\n]*?)>?\s*\)/g, (m, url) => allowed.has(url.trim()) ? m : "")
    .replace(/<img\b[^>]*>/gi, "")
    .replace(/!\[[^\]\n]*(?:\](?:\([^)\n]*)?)?$/, "");
  const parts = String(content).split(/(```[\s\S]*?```)/g);
  return parts.map((p, i) => i % 2 ? p : clean(p)).join("");
}

// Verified images render as separate cards, so model-written text never creates assistant images.
function renderAssistantMarkdown(content) {
  const parts = String(content || "").split(/(```[\s\S]*?```)/g);
  const text = parts.map((p, i) => i % 2 ? p : p
    .replace(/!\[[^\]\n]*\]\([\s\S]*?\)/g, (m) => m.includes("\n") ? m : "")
    .replace(/<img\b[^>]*>/gi, "")).join("");
  return renderMarkdown(text);
}

function captureAgeLabel(ts) {
  const sec = Math.max(0, Math.floor(Date.now() / 1000 - Number(ts)));
  if (sec < 60) return "from just now";
  const min = Math.floor(sec / 60);
  if (min < 60) return "from " + min + " min ago";
  const hr = Math.floor(min / 60);
  if (hr < 24) return "from " + hr + " hr ago";
  return "from " + Math.floor(hr / 24) + " d ago";
}

function updateCaptureAges() {
  document.querySelectorAll("[data-captured-at]").forEach((el) => {
    el.textContent = captureAgeLabel(el.dataset.capturedAt);
  });
}
setInterval(updateCaptureAges, 30000);

function renderVerifiedImages(wrap, bubble, events) {
  const images = verifiedAssistantImages(events);
  for (const kind of ["screen", "generated"]) {
    const selected = images.filter((im) => (im.source === "generate_image" || im.source === "image_to_aseprite" || im.source === "mcp_call_tool" || im.source === "mcp_list_tools") === (kind === "generated"));
    let box = wrap.querySelector(":scope > .verified-images-" + kind);
    const signature = JSON.stringify(selected);
    if (box && box.dataset.signature === signature) continue;
    if (box) box.remove();
    if (!selected.length) continue;
    box = document.createElement("div");
    box.className = "verified-images verified-images-" + kind;
    box.dataset.signature = signature;
    for (const im of selected) {
      const pixelart = im.source === "image_to_aseprite";
      const videoFrame = im.source === "watch_video";
      const mcpView = im.source === "mcp_call_tool" || im.source === "mcp_list_tools";
      const generated = im.source === "generate_image" || pixelart || videoFrame || mcpView;
      const live = im.source === "live_screen";
      const cached = im.source === "cached_screen" || live;
      const card = document.createElement(cached ? "details" : "figure");
      card.className = "verified-image " + (pixelart ? "generated-image-card pixelart-card" : generated ? "generated-image-card" : live ? "cached-screen-card live-screen-card" : cached ? "cached-screen-card" : "screen-capture-card");
      const label = document.createElement(cached ? "summary" : "figcaption");
      label.className = "verified-image-label";
      label.textContent = mcpView ? "App view" : videoFrame ? "Video frame" : pixelart ? "Pixel art preview" : generated ? "Generated image" : live ? "Live screen" : cached ? "Captured screen" : "Screen capture";
      if (live) {
        label.appendChild(document.createTextNode(" \u00b7 updated just now"));
      } else if (cached && Number(im.captured_at) > 0) {
        label.appendChild(document.createTextNode(" \u00b7 "));
        const age = document.createElement("span");
        age.dataset.capturedAt = String(im.captured_at);
        age.textContent = captureAgeLabel(im.captured_at);
        age.title = new Date(Number(im.captured_at) * 1000).toLocaleString();
        label.appendChild(age);
      }
      const link = document.createElement("a");
      link.className = "chat-img-link";
      link.href = im.url;
      link.target = "_blank";
      link.rel = "noopener";
      link.title = "Open full size";
      const img = document.createElement("img");
      img.className = "chat-img";
      img.src = im.url;
      img.alt = videoFrame ? "Video frame" : pixelart ? "Pixel art preview" : generated ? "Generated image" : cached ? "Captured screen" : "Screen capture";
      img.loading = "lazy";
      link.appendChild(img);
      card.appendChild(label);
      card.appendChild(link);
      box.appendChild(card);
    }
    if (kind === "screen") wrap.insertBefore(box, bubble);
    else wrap.insertBefore(box, bubble.nextSibling);
  }
}

// ---- Markdown (small, self-contained, HTML-escaped before any tags are added) ----
function mdInline(src) {
  const codes = [];
  let s = String(src).replace(/\x60([^\x60\n]+)\x60/g, (_, c) => {
    codes.push(c);
    return "\u0000C" + (codes.length - 1) + "\u0000";
  });
  // Images: only local /api/files or http(s). Assistant images are stripped earlier unless verified.
  const seenImg = new Set();
  s = s.replace(/!\[([^\]\n]*)\]\((\/api\/files\/[A-Za-z0-9._\/-]+|https?:\/\/[^\s)]+)\)/g, (m, alt, url) => {
    if (seenImg.has(url)) return "";
    seenImg.add(url);
    return '<a class="chat-img-link" href="' + url + '" target="_blank" rel="noopener"><img class="chat-img" src="' + url + '" alt="' + alt + '" loading="lazy" /></a>';
  });
  // Links [text](url)
  s = s.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  // Bare URLs (not already inside an attribute or tag)
  s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)]+[^\s<).,;:!?])/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>');
  // Bold + italic
  s = s.replace(/\*\*\*([^\s*](?:[^*]*?[^\s*])?)\*\*\*/g, "<strong><em>$1</em></strong>");
  s = s.replace(/\*\*([\s\S]+?)\*\*/g, (m, inner) => /\S/.test(inner) ? "<strong>" + inner + "</strong>" : m);
  s = s.replace(/(^|[^\w_])__([\s\S]+?)__(?!\w)/g, (m, pre, inner) => /\S/.test(inner) ? pre + "<strong>" + inner + "</strong>" : m);
  // Italic: single * not part of ** and not surrounded by spaces oddly; _ only at word boundaries
  s = s.replace(/(^|[^*\w])\*(?!\s)([^*\n]+?)(?<!\s)\*(?![*\w])/g, "$1<em>$2</em>");
  s = s.replace(/(^|[^\w_])_(?!\s)([^_\n]+?)(?<!\s)_(?!\w)/g, "$1<em>$2</em>");
  // Stray leftover emphasis markers that never closed are left as-is only if unmatched; drop orphan ** pairs markers
  s = s.replace(/\u0000C(\d+)\u0000/g, (_, i) => "<code>" + codes[Number(i)] + "</code>");
  return s;
}

function renderMarkdown(md) {
  if (!md) return "";
  const codeBlocks = [];
  let text = String(md).replace(/\r\n?/g, "\n");
  text = text.replace(/\x60\x60\x60([a-zA-Z0-9_+#-]*)[^\n]*\n?([\s\S]*?)(?:\x60\x60\x60|$)/g, (_, lang, code) => {
    codeBlocks.push(code.replace(/\n$/, ""));
    return "\n\n\u0000B" + (codeBlocks.length - 1) + "\u0000\n\n";
  });
  text = escapeHtml(text);
  const lines = text.split("\n");
  const out = [];
  let para = [];
  const flushPara = () => {
    if (para.length) {
      out.push("<p>" + para.map(mdInline).join("<br>") + "</p>");
      para = [];
    }
  };

  const listRe = /^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$/;
  // Parse a list starting at index i; returns [html, nextIndex]
  function parseList(i, indent) {
    const first = lines[i].match(listRe);
    const ordered = /\d/.test(first[2]);
    const startNum = ordered ? parseInt(first[2], 10) : 1;
    const items = [];
    while (i < lines.length) {
      const m = lines[i].match(listRe);
      if (!m) {
        // continuation line of an item (indented text) or blank line inside list
        if (!lines[i].trim()) {
          let j = i + 1;
          while (j < lines.length && !lines[j].trim()) j++;
          const nm = j < lines.length ? lines[j].match(listRe) : null;
          if (nm && nm[1].length >= indent && items.length) { i = j; continue; }
        } else if (items.length && /^\s{2,}\S/.test(lines[i]) && !/^\s*\u0000B\d+\u0000/.test(lines[i])) {
          items[items.length - 1].text.push(lines[i].trim());
          i++;
          continue;
        }
        break;
      }
      const ind = m[1].replace(/\t/g, "    ").length;
      if (ind < indent) break;
      if (ind > indent + 1 && items.length) {
        const [sub, next] = parseList(i, ind);
        items[items.length - 1].sub += sub;
        i = next;
        continue;
      }
      const isOrdered = /\d/.test(m[2]);
      if (isOrdered !== ordered && ind <= indent + 1 && items.length) break;
      items.push({ text: [m[3]], sub: "" });
      i++;
    }
    const tag = ordered ? "ol" : "ul";
    const startAttr = ordered && startNum !== 1 ? ' start="' + startNum + '"' : "";
    const html = "<" + tag + startAttr + ">" + items.map((it) => "<li>" + it.text.map(mdInline).join("<br>") + it.sub + "</li>").join("") + "</" + tag + ">";
    return [html, i];
  }

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (/^\u0000B\d+\u0000$/.test(trimmed)) {
      flushPara();
      out.push(trimmed);
      i++;
    } else if (!trimmed) {
      flushPara();
      i++;
    } else if (/^#{1,6}\s+/.test(trimmed)) {
      flushPara();
      const level = trimmed.match(/^#+/)[0].length;
      const tag = "h" + Math.min(6, level + 1);
      out.push("<" + tag + ">" + mdInline(trimmed.replace(/^#{1,6}\s+/, "").replace(/\s+#+$/, "")) + "</" + tag + ">");
      i++;
    } else if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      flushPara();
      out.push("<hr>");
      i++;
    } else if (/^&gt;\s?/.test(trimmed)) {
      flushPara();
      const q = [];
      while (i < lines.length && /^&gt;\s?/.test(lines[i].trim())) {
        q.push(lines[i].trim().replace(/^&gt;\s?/, ""));
        i++;
      }
      out.push("<blockquote>" + q.map(mdInline).join("<br>") + "</blockquote>");
    } else if (listRe.test(line)) {
      flushPara();
      const m = line.match(listRe);
      const [html, next] = parseList(i, m[1].replace(/\t/g, "    ").length);
      out.push(html);
      i = next;
    } else {
      para.push(trimmed);
      i++;
    }
  }
  flushPara();
  let html = out.join("\n");
  html = html.replace(/\u0000B(\d+)\u0000/g, (_, idx) => {
    const safe = escapeHtml(codeBlocks[Number(idx)]);
    return '<pre><button class="copy-code-btn" type="button">Copy</button><code>' + safe + "</code></pre>";
  });
  return html;
}

function attachCopyHandlers(container) {
  container.querySelectorAll(".copy-code-btn").forEach((btn) => {
    if (btn.dataset.bound) return;
    btn.dataset.bound = "1";
    btn.addEventListener("click", async () => {
      const code = btn.nextElementSibling?.textContent || "";
      try {
        await navigator.clipboard.writeText(code);
        btn.textContent = "Copied";
        setTimeout(() => (btn.textContent = "Copy"), 1200);
      } catch {}
    });
  });
}

function scrollToBottom() {
  const feed = $("chatFeed");
  feed.scrollTop = feed.scrollHeight;
}

function setVoiceFab(mode) {
  const btn = $("voiceFab");
  if (!btn) return;
  if (mode === "hidden") {
    btn.classList.add("hidden");
    btn.classList.remove("paused");
    return;
  }
  const paused = mode === "paused";
  btn.classList.remove("hidden");
  btn.classList.toggle("paused", paused);
  const label = paused ? "Resume Shin Ryujin" : "Pause Shin Ryujin";
  btn.title = label;
  btn.setAttribute("aria-label", label);
  btn.setAttribute("aria-pressed", paused ? "true" : "false");
}

function toggleVoiceFab() {
  const audio = state.currentAudio;
  if (!audio) return;
  if (audio.paused) {
    const p = audio.play();
    if (p && typeof p.catch === "function") p.catch(() => {});
  } else {
    audio.pause();
  }
}

// Bounded LRU cache of synthesized message audio, keyed by engine|voice|speed|text.
// Replaying a message reuses the same audio instead of re-synthesizing (which can change intonation).
const TTS_CACHE_MAX = 40;
const ttsAudioCache = new Map();
const deferredTtsRevokes = new Set();

function ttsCacheKey(text) {
  const v = state.voice || {};
  const engine = v.tts_engine || "supertonic";
  const voice = v.tts_voice || "";
  const speed = v.tts_speed ?? 1.0;
  return engine + "|" + voice + "|" + speed + "|" + String(text).trim();
}

function isCachedTtsUrl(url) {
  if (!url) return false;
  for (const entry of ttsAudioCache.values()) {
    if (entry.url === url) return true;
  }
  return false;
}

function revokeTtsUrlWhenIdle(url) {
  if (!url) return;
  if (url === state.currentAudioUrl) {
    deferredTtsRevokes.add(url);
    return;
  }
  URL.revokeObjectURL(url);
}

function flushDeferredTtsRevokes() {
  for (const url of Array.from(deferredTtsRevokes)) {
    if (url === state.currentAudioUrl) continue;
    deferredTtsRevokes.delete(url);
    if (!isCachedTtsUrl(url)) URL.revokeObjectURL(url);
  }
}

function ttsCacheGet(key) {
  const hit = ttsAudioCache.get(key);
  if (!hit) return null;
  ttsAudioCache.delete(key);
  ttsAudioCache.set(key, hit);
  return hit;
}

function ttsCachePut(key, blob) {
  const existing = ttsAudioCache.get(key);
  if (existing) return existing;
  const entry = { url: URL.createObjectURL(blob), blob };
  ttsAudioCache.set(key, entry);
  while (ttsAudioCache.size > TTS_CACHE_MAX) {
    const oldestKey = ttsAudioCache.keys().next().value;
    const oldest = ttsAudioCache.get(oldestKey);
    ttsAudioCache.delete(oldestKey);
    if (oldest) revokeTtsUrlWhenIdle(oldest.url);
  }
  return entry;
}

function stopPlayback() {
  const audio = state.currentAudio;
  state.currentAudio = null;
  if (audio) {
    try { audio.pause(); } catch {}
  }
  setVoiceFab("hidden");
  if (state.currentAudioUrl) {
    // Cached TTS audio keeps its Object URL so replays stay instant and identical.
    if (!isCachedTtsUrl(state.currentAudioUrl)) {
      URL.revokeObjectURL(state.currentAudioUrl);
    }
    state.currentAudioUrl = null;
  }
  flushDeferredTtsRevokes();
  document.querySelectorAll(".play-audio-btn.playing, .play-audio-btn.loading").forEach((b) => {
    b.classList.remove("playing", "loading");
    setPlayBtnState(b, "idle");
  });
}

async function speakText(text, btnEl = null) {
  if (!text || !text.trim()) return;
  stopVoicePreview();
  stopPlayback();
  if (btnEl) {
    btnEl.classList.add("playing", "loading");
    setPlayBtnState(btnEl, "loading");
  }
  try {
    const cacheKey = ttsCacheKey(text);
    let cached = ttsCacheGet(cacheKey);
    if (!cached) {
      const r = await fetch("/api/voice/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          voice: state.voice.tts_voice,
          speed: state.voice.tts_speed,
        }),
      });
      if (!r.ok) throw new Error(`TTS HTTP ${r.status}`);
      const blob = await r.blob();
      cached = ttsCachePut(cacheKey, blob);
    }
    const url = cached.url;
    const audio = new Audio(url);
    state.currentAudio = audio;
    state.currentAudioUrl = url;
    if (btnEl) {
      btnEl.classList.remove("loading");
      setPlayBtnState(btnEl, "playing");
    }
    audio.onplay = () => {
      if (state.currentAudio === audio) setVoiceFab("playing");
    };
    audio.onpause = () => {
      if (state.currentAudio === audio && !audio.ended) setVoiceFab("paused");
    };
    audio.onended = () => {
      if (state.currentAudio === audio) stopPlayback();
    };
    audio.onerror = () => {
      if (state.currentAudio === audio) stopPlayback();
    };
    await audio.play();
    if (state.currentAudio === audio && !audio.paused && !audio.ended) setVoiceFab("playing");
  } catch (err) {
    stopPlayback();
    console.warn("TTS playback failed:", err);
  }
}

const PLAY_ICONS = {
  idle: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5L8 5.5z" fill="currentColor"/></svg>',
  loading: '<svg viewBox="0 0 24 24" aria-hidden="true" class="spin"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2.4" stroke-dasharray="30 20" stroke-linecap="round"/></svg>',
  playing: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="6.5" width="11" height="11" rx="2" fill="currentColor"/></svg>',
};

function setMicButtonState(btn, mode) {
  if (!btn) return;
  btn.classList.toggle("recording", mode === "recording");
  btn.classList.toggle("busy", mode === "busy");
  const label = mode === "recording" ? "Stop dictation" : mode === "busy" ? "Finishing dictation" : "Dictate a message";
  btn.title = label;
  btn.setAttribute("aria-label", label);
}

function applySidebarCollapsed(collapsed) {
  document.body.classList.toggle("sidebar-collapsed", !!collapsed);
  const btn = $("sidebarCollapseBtn");
  if (btn) {
    btn.title = collapsed ? "Show sidebar" : "Hide sidebar";
    btn.setAttribute("aria-label", btn.title);
    btn.setAttribute("aria-expanded", collapsed ? "false" : "true");
  }
  const expand = $("sidebarExpandBtn");
  if (expand) expand.classList.toggle("hidden", !collapsed);
}

function setSidebarCollapsed(collapsed) {
  localStorage.setItem("nova_sidebar_collapsed", collapsed ? "1" : "0");
  applySidebarCollapsed(collapsed);
}

function setPlayBtnState(btn, mode) {
  if (!btn) return;
  btn.innerHTML = PLAY_ICONS[mode] || PLAY_ICONS.idle;
  const label = mode === "playing" ? "Stop speaking" : mode === "loading" ? "Preparing voice" : "Play this reply";
  btn.title = label;
  btn.setAttribute("aria-label", label);
}

function updateVoiceToggleUI() {
  const btn = $("voiceToggleBtn");
  const on = state.voiceReplyEnabled;
  const label = btn.querySelector(".voice-pill-label");
  if (label) label.textContent = on ? "Voice: On" : "Voice: Off";
  else btn.textContent = on ? "Voice: On" : "Voice: Off";
  btn.classList.toggle("active", on);
  btn.setAttribute("aria-pressed", on ? "true" : "false");
  btn.title = on ? "Voice replies are on. Click to turn off." : "Voice replies are off. Click to turn on.";
}

function applyProfileUI(p) {
  state.profile = p;
  $("aiName").textContent = p.name || "Shin Ryujin";
  document.title = p.name || "Shin Ryujin";
  applyDoneBadge();
  const welcome = $("welcomeTitle");
  if (welcome && window.NovaPurpose) window.NovaPurpose.renderWelcome();
}

let headerHealth = "connecting";
let headerWorking = false;
let headerTrackedRequests = 0;
let activityPolling = false;

function renderHeaderStatus() {
  const dot = $("statusDot");
  const lbl = $("statusLabel");
  const call = window.__novaCall;
  const localWorking = !!state.streaming || headerTrackedRequests > 0 ||
    !!(call && call.active && (!call.ready || call.state === "thinking"));
  let mode, label, text;
  if (headerHealth === "disconnected") {
    mode = "offline"; label = "Offline"; text = "Disconnected";
  } else if (headerHealth === "loading" || headerWorking || localWorking) {
    mode = "loading"; label = "Working…"; text = "Working…";
  } else if (headerHealth === "online") {
    mode = "online"; label = "Online"; text = "Online";
  } else if (headerHealth === "connecting") {
    mode = ""; label = "Working…"; text = "Connecting...";
  } else {
    mode = "offline"; label = "Offline"; text = "Model offline";
  }
  const cls = "status-dot" + (mode ? " " + mode : "");
  if (dot.className !== cls) dot.className = cls;
  if (dot.title !== label) {
    dot.title = label;
    dot.setAttribute("aria-label", label);
  }
  if (lbl.textContent !== text) lbl.textContent = text;
}

async function pollHealth() {
  try {
    const r = await fetch("/api/health");
    if (!r.ok) throw new Error("Backend unavailable");
    const data = await r.json();
    if (data.profile) applyProfileUI(data.profile);
    if (data.voice) state.voice = data.voice;
    if (data.llm?.online) headerHealth = "online";
    else if (data.llm?.status === "loading" || data.llm?.status === "loading model") headerHealth = "loading";
    else headerHealth = "offline";
    if (typeof data.working === "boolean") headerWorking = data.working;
  } catch {
    headerHealth = "disconnected";
    headerWorking = false;
  }
  renderHeaderStatus();
}

async function pollHeaderActivity() {
  renderHeaderStatus();
  if (activityPolling || document.visibilityState !== "visible") return;
  activityPolling = true;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const r = await fetch("/api/activity", { cache: "no-store", signal: controller.signal });
    if (!r.ok) throw new Error("Backend unavailable");
    const data = await r.json();
    headerWorking = !!data.working;
    if (headerHealth === "disconnected") pollHealth();
  } catch {
    headerHealth = "disconnected";
    headerWorking = false;
  } finally {
    clearTimeout(timer);
    activityPolling = false;
    renderHeaderStatus();
  }
}

(() => {
  const original = window.fetch;
  window.fetch = function (input, init) {
    const url = typeof input === "string" ? input : (input && input.url) || String(input || "");
    const method = String((init && init.method) || (typeof input !== "string" && input && input.method) || "GET").toUpperCase();
    let path = "";
    try { path = new URL(url, location.href).pathname; } catch {}
    if (method !== "POST" || !/^\/api\/(voice\/(tts|stt)|upload|screen\/capture)$/.test(path)) {
      return original.apply(this, arguments);
    }
    headerTrackedRequests++;
    const finish = () => {
      headerTrackedRequests--;
      renderHeaderStatus();
    };
    try {
      const result = original.apply(this, arguments);
      Promise.resolve(result).then(finish, finish);
      return result;
    } catch (err) {
      finish();
      throw err;
    }
  };
  setInterval(pollHeaderActivity, 1500);
  setInterval(renderHeaderStatus, 250);
})();

function clearFeed() {
  const feed = $("chatFeed");
  feed.innerHTML = `
    <div id="emptyState" class="empty-state">
      <h2 id="welcomeTitle">What can I do for you today?</h2>
      <p>Ask me anything. I can chat, create images, write code, help with your PC, or take care of tasks for you.</p>
    </div>
  `;
  if (window.NovaPurpose) window.NovaPurpose.renderWelcome();
}

async function loadSessions() {
  const r = await fetch("/api/sessions");
  let sessions = await r.json();
  if (window.NovaPurpose) sessions = window.NovaPurpose.filter(sessions);
  if (!Array.isArray(sessions)) return;
  const list = $("sessionList");
  if (list.querySelector(".session-rename-input")) return; // don't interrupt an inline rename
  list.innerHTML = "";
  const groups = { Today: [], Yesterday: [], Earlier: [] };
  for (const s of sessions) groups[sessionDateGroup(s)].push(s);
  for (const name of ["Today", "Yesterday", "Earlier"]) {
    if (!groups[name].length) continue;
    const label = document.createElement("div");
    label.className = "session-group-label";
    label.textContent = name;
    list.appendChild(label);
    for (const s of groups[name]) list.appendChild(createSessionItem(s));
  }
}

function sessionDateGroup(s) {
  const raw = s.updated_at || s.created_at || "";
  const d = new Date(String(raw).replace(" ", "T"));
  if (isNaN(d.getTime())) return "Earlier";
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startYesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).getTime();
  if (d.getTime() >= startToday) return "Today";
  if (d.getTime() >= startYesterday) return "Yesterday";
  return "Earlier";
}

const ICON_PENCIL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M13.5 6.5l3 3" stroke="currentColor" stroke-width="1.8"/></svg>';
const ICON_TRASH = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function createSessionItem(s) {
  const el = document.createElement("div");
  el.className = "session-item" + (s.id === state.sessionId ? " active" : "");
  el.dataset.sessionId = s.id;
  el.tabIndex = 0;
  el.setAttribute("role", "button");
  const title = document.createElement("span");
  title.className = "session-title";
  title.textContent = s.title || "New Chat";
  title.title = s.title || "";
  const actions = document.createElement("span");
  actions.className = "session-actions";
  const ren = document.createElement("button");
  ren.type = "button";
  ren.className = "session-act session-rename";
  ren.title = "Rename chat";
  ren.setAttribute("aria-label", "Rename chat");
  ren.innerHTML = ICON_PENCIL;
  const del = document.createElement("button");
  del.type = "button";
  del.className = "session-act session-del";
  del.title = "Delete chat";
  del.setAttribute("aria-label", "Delete chat");
  del.innerHTML = ICON_TRASH;
  actions.append(ren, del);
  el.append(title, actions);

  const open = () => { if (!el.classList.contains("renaming") && !el.classList.contains("confirming")) selectSession(s.id); };
  el.addEventListener("click", (e) => { if (!e.target.closest(".session-actions, .session-confirm, .session-rename-input")) open(); });
  el.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target === el) open(); });
  ren.addEventListener("click", (e) => { e.stopPropagation(); startSessionRename(el, s); });
  del.addEventListener("click", (e) => { e.stopPropagation(); startSessionDeleteConfirm(el, s); });
  return el;
}

function startSessionRename(el, s) {
  if (el.classList.contains("renaming")) return;
  el.classList.remove("confirming");
  el.querySelector(".session-confirm")?.remove();
  el.classList.add("renaming");
  const title = el.querySelector(".session-title");
  const input = document.createElement("input");
  input.type = "text";
  input.className = "session-rename-input";
  input.value = s.title || "";
  input.maxLength = 80;
  input.setAttribute("aria-label", "Chat name");
  title.replaceWith(input);
  input.focus();
  input.select();
  let finished = false;
  const finish = async (save) => {
    if (finished) return;
    finished = true;
    const value = input.value.trim();
    if (save && value && value !== s.title) {
      try {
        const r = await fetch("/api/sessions/" + s.id, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: value }),
        });
        if (!r.ok) throw new Error("HTTP " + r.status);
      } catch (err) {
        console.warn("Rename failed:", err);
      }
    }
    el.classList.remove("renaming");
    input.remove();
    await loadSessions();
  };
  input.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Enter") { e.preventDefault(); finish(true); }
    else if (e.key === "Escape") { e.preventDefault(); finish(false); }
  });
  input.addEventListener("blur", () => finish(true));
  input.addEventListener("click", (e) => e.stopPropagation());
}

function startSessionDeleteConfirm(el, s) {
  document.querySelectorAll(".session-item.confirming").forEach((other) => {
    if (other !== el) { other.classList.remove("confirming"); other.querySelector(".session-confirm")?.remove(); }
  });
  if (el.classList.contains("confirming")) return;
  el.classList.add("confirming");
  const box = document.createElement("span");
  box.className = "session-confirm";
  box.innerHTML = '<span class="session-confirm-text">Delete?</span><button type="button" class="session-confirm-yes">Delete</button><button type="button" class="session-confirm-no">Cancel</button>';
  el.appendChild(box);
  box.querySelector(".session-confirm-no").addEventListener("click", (e) => {
    e.stopPropagation();
    box.remove();
    el.classList.remove("confirming");
  });
  box.querySelector(".session-confirm-yes").addEventListener("click", async (e) => {
    e.stopPropagation();
    await fetch("/api/sessions/" + s.id, { method: "DELETE" });
    if (state.sessionId === s.id) {
      state.sessionId = null;
      clearFeed();
    }
    el.classList.remove("confirming");
    loadSessions();
  });
  box.querySelector(".session-confirm-yes").focus();
}

function toolEventsFor(list) {
  if (!list._toolEvents) list._toolEvents = [];
  return list._toolEvents;
}

function toolLabel(ev) {
  if (!ev.name) return "";
  if (ev.name === "watch_video" && ev.provider_label) return ev.provider_label;
  return ev.provider_label ? ev.name + " \u00b7 " + ev.provider_label : ev.name;
}

function renderToolGroup(list) {
  if (!list) return;
  let events = toolEventsFor(list).filter((ev) => ev && ev.name !== "cached_screen" && !ev.generated_file);
  if (events.some((ev) => ev.name === "file_task_report")) events = [];
  const wasOpen = !!list.querySelector("details.tool-group")?.open;
  list.innerHTML = "";
  if (!events.length) {
    if (list.parentNode) list.remove();
    return;
  }
  const names = [];
  for (const ev of events) { const label = toolLabel(ev); if (ev.name && !names.includes(label)) names.push(label); }
  const running = events.some((ev) => ev.running);
  const failed = events.some((ev) => !ev.running && ev.ok === false);
  const details = document.createElement("details");
  details.className = "tool-group" + (running ? " running" : failed ? " err" : " ok");
  details.open = wasOpen;
  const summary = document.createElement("summary");
  const verb = running ? "Using " : "Used ";
  const fileProgress = events.find((ev) => ev.id === "file_tasks" && ev.running && ev.message);
  const summaryLabel = fileProgress ? fileProgress.message : verb + names.join(events.some((ev) => ev.provider_label) && names.length > 1 ? ", " : " \u00b7 ");
  summary.innerHTML = '<span class="tool-group-dot" aria-hidden="true"></span><span class="tool-group-label">' + escapeHtml(summaryLabel) + (failed ? " (error)" : "") + '</span><svg class="tool-group-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  summary.title = "Show tool details";
  details.appendChild(summary);
  const body = document.createElement("div");
  body.className = "tool-group-body";
  for (const ev of events) {
    const row = document.createElement("div");
    row.className = "tool-detail-row";
    if (ev.id !== undefined) row.dataset.toolId = ev.id;
    const status = ev.running ? "running" : ev.ok === false ? "error" : "done";
    row.innerHTML = '<div class="tool-detail-head"><span class="tool-badge">' + escapeHtml(toolLabel(ev) || "tool") + (ev.cached ? ' (cached)' : '') + '</span><span class="tool-state ' + (ev.running ? "running" : ev.ok === false ? "err" : "ok") + '">' + status + '</span></div>'
      + '<div class="tool-detail"><div><strong>Args:</strong> ' + escapeHtml(JSON.stringify(ev.args || {})) + '</div>'
      + (ev.result !== undefined ? '<pre>' + escapeHtml(String(ev.result).slice(0, 2000)) + '</pre>' : "") + '</div>';
    body.appendChild(row);
  }
  details.appendChild(body);
  list.appendChild(details);
}

function upsertToolEvent(list, ev, running) {
  const events = toolEventsFor(list);
  const idx = events.findIndex((e) => e && ev.id !== undefined && e.id === ev.id);
  const next = { ...ev, running: !!running };
  if (idx >= 0) events[idx] = { ...events[idx], ...next };
  else events.push(next);
  renderToolGroup(list);
}

function renderGeneratedFiles(wrap, bubble, toolEvents) {
  const old = wrap.querySelector(":scope > .assistant-file-list");
  if (old) old.remove();
  const files = (toolEvents || []).filter((ev) => ev && ev.generated_file && ev.url);
  if (files.length) {
    const box = document.createElement("div");
    box.className = "user-attach-card user-attach-list assistant-file-list";
    for (const ev of files) {
      const link = document.createElement("a");
      link.className = "file-card-link";
      link.href = ev.url;
      link.target = "_blank";
      link.rel = "noopener";
      link.download = ev.filename || "";
      link.title = "Download " + (ev.filename || "file");
      link.appendChild(buildFileCard({
        name: ev.filename || "file", url: ev.url, size: ev.size,
        is_image: false, is_video: false,
      }, null));
      box.appendChild(link);
    }
    if (bubble.parentNode === wrap) bubble.after(box);
    else wrap.appendChild(box);
  }
}

function fileTaskReport(events) {
  return (events || []).find((ev) => ev && ev.name === "file_task_report" && Array.isArray(ev.items)) || null;
}

function openFileTaskImage(url, alt) {
  document.querySelectorAll(".file-task-lightbox").forEach((el) => el.remove());
  const overlay = document.createElement("div");
  overlay.className = "file-task-lightbox";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", alt || "Enlarged image");
  const img = document.createElement("img");
  img.src = url;
  img.alt = alt || "";
  const close = document.createElement("button");
  close.type = "button";
  close.className = "file-task-lightbox-close";
  close.textContent = "Close";
  const onKey = (e) => { if (e.key === "Escape") finish(); };
  function finish() {
    overlay.remove();
    document.removeEventListener("keydown", onKey);
  }
  overlay.appendChild(close);
  overlay.appendChild(img);
  overlay.addEventListener("click", (e) => { if (e.target !== img) finish(); });
  document.addEventListener("keydown", onKey);
  document.body.appendChild(overlay);
  close.focus();
}

function renderFileTaskReport(wrap, bubble, content, events) {
  const report = fileTaskReport(events);
  if (!report || !bubble) return;
  const old = wrap.querySelector(":scope > .file-task-report");
  if (old) old.remove();
  wrap.classList.add("file-task-message");
  clearTypingIndicator(bubble);
  bubble.textContent = content || "";

  renderGeneratedFiles(wrap, bubble, events);
  const files = wrap.querySelector(":scope > .assistant-file-list");
  if (files) {
    files.classList.add("file-task-top-file");
    wrap.insertBefore(files, wrap.firstChild);
  }

  const root = document.createElement("div");
  root.className = "file-task-report";
  const details = document.createElement("details");
  details.className = "file-task-answers";
  details.open = false;
  const title = document.createElement("summary");
  title.textContent = `Answers (${report.items.length})`;
  details.appendChild(title);

  const groups = new Map();
  for (const it of report.items) {
    const key = it.section || "";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(it);
  }
  const images = [];
  let groupIndex = 0;
  for (const [section, items] of groups) {
    const group = document.createElement("details");
    group.className = "file-task-section";
    group.open = groupIndex === 0 || groups.size === 1;
    groupIndex++;
    const head = document.createElement("summary");
    head.textContent = section || "Answers";
    const count = document.createElement("span");
    count.className = "file-task-count";
    count.textContent = String(items.length);
    head.appendChild(count);
    group.appendChild(head);

    for (const it of items) {
      const row = document.createElement("div");
      row.className = "file-task-item";
      const q = document.createElement("div");
      q.className = "file-task-question";
      const num = document.createElement("span");
      num.className = "file-task-num";
      num.textContent = `${it.num}.`;
      const qt = document.createElement("span");
      qt.textContent = it.prompt || "";
      q.append(num, qt);
      if (it.status && it.status !== "Done") {
        const badge = document.createElement("span");
        const good = it.status === "Pass" || it.status === "Refused, as expected" || it.status === "Asked for clarification";
        badge.className = "file-task-status " + (good ? "good" : "warn");
        badge.textContent = it.status;
        q.appendChild(badge);
      }
      row.appendChild(q);

      const ans = document.createElement("div");
      ans.className = "file-task-answer";
      const answer = String(it.answer || "");
      const parts = answer.split(/(```[\s\S]*?```)/g);
      for (const part of parts) {
        if (!part.trim()) continue;
        const code = part.match(/^```([^\n`]*)\n([\s\S]*?)```$/);
        if (code) {
          const body = code[2].replace(/\n$/, "");
          const lines = body.split("\n");
          const pre = document.createElement("pre");
          const c = document.createElement("code");
          const preview = lines.length > 7;
          c.textContent = preview ? lines.slice(0, 6).join("\n") : body;
          pre.appendChild(c);
          ans.appendChild(pre);
          if (preview) {
            const more = document.createElement("button");
            more.type = "button";
            more.className = "file-task-more";
            more.textContent = `Show full code (${lines.length} lines)`;
            more.addEventListener("click", () => {
              const expanded = more.dataset.expanded === "1";
              c.textContent = expanded ? lines.slice(0, 6).join("\n") : body;
              more.dataset.expanded = expanded ? "0" : "1";
              more.textContent = expanded ? `Show full code (${lines.length} lines)` : "Show less";
            });
            ans.appendChild(more);
          }
        } else {
          const div = document.createElement("div");
          div.className = "file-task-text";
          let text = part.trim();
          // Show search sources as short, readable links.
          text = text.replace(/(^|\s)(https?:\/\/[^\s<>()]+)/g, (whole, before, url) => {
            const clean = url.replace(/[.,;]+$/, "");
            const tail = url.slice(clean.length);
            let label = clean;
            try {
              const u = new URL(clean);
              label = u.hostname.replace(/^www\./, "");
            } catch (_) {}
            return `${before}[${label}](${clean})${tail}`;
          });
          div.innerHTML = renderAssistantMarkdown(text);
          ans.appendChild(div);
        }
      }
      if (it.audio && /^\/api\/files\/generated\/[A-Za-z0-9._-]+$/.test(it.audio)) {
        const audio = document.createElement("audio");
        audio.controls = true;
        audio.preload = "none";
        audio.src = it.audio;
        audio.className = "file-task-audio";
        ans.appendChild(audio);
      }
      row.appendChild(ans);
      group.appendChild(row);
      for (const url of it.images || []) {
        if (/^\/api\/files\/generated\/[A-Za-z0-9._-]+$/.test(url)) {
          images.push({ url, label: it.prompt || "Image" });
        }
      }
    }
    if (!section) {
      group.open = true;
      head.classList.add("hidden");
    }
    details.appendChild(group);
  }
  root.appendChild(details);

  if (images.length) {
    const gallery = document.createElement("div");
    gallery.className = "file-task-gallery";
    const label = document.createElement("div");
    label.className = "file-task-gallery-title";
    label.textContent = `Images (${images.length})`;
    gallery.appendChild(label);
    const grid = document.createElement("div");
    grid.className = "file-task-grid";
    for (const im of images) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "file-task-thumb";
      button.title = im.label + " — click to enlarge";
      button.setAttribute("aria-label", "Enlarge: " + im.label);
      const img = document.createElement("img");
      img.src = im.url;
      img.alt = im.label;
      img.loading = "lazy";
      button.appendChild(img);
      button.addEventListener("click", () => openFileTaskImage(im.url, im.label));
      grid.appendChild(button);
    }
    gallery.appendChild(grid);
    root.appendChild(gallery);
  }
  bubble.after(root);
}

function scrollToFileTask(wrap) {
  const feed = $("chatFeed");
  if (!feed || !wrap) return;
  const align = () => {
    if (!wrap.isConnected) return;
    const top = wrap.getBoundingClientRect().top - feed.getBoundingClientRect().top + feed.scrollTop;
    feed.scrollTop = Math.max(0, top - 12);
  };
  align();
  let cancelled = false;
  const events = ["wheel", "touchstart", "pointerdown", "keydown"];
  const cleanup = () => {
    if (cancelled) return;
    cancelled = true;
    for (const e of events) feed.removeEventListener(e, cleanup, true);
  };
  for (const e of events) feed.addEventListener(e, cleanup, { passive: true, capture: true });
  const again = () => { if (!cancelled) align(); };
  requestAnimationFrame(() => requestAnimationFrame(again));
  for (const delay of [150, 500, 1200, 2500]) setTimeout(again, delay);
  for (const img of wrap.querySelectorAll(".file-task-report img")) img.addEventListener("load", again, { once: true });
  setTimeout(cleanup, 3000);
}

function appendMessage(role, content, toolEvents = []) {
  const empty = $("emptyState");
  if (empty) empty.remove();

  const wrap = document.createElement("div");
  wrap.className = `msg ${role}`;

  let toolList = null;
  if (role === "assistant") {
    toolList = document.createElement("div");
    toolList.className = "tool-list";
    toolList._toolEvents = (toolEvents || []).filter((ev) => ev && ev.name !== "cached_screen").map((ev) => ({ ...ev }));
    if (toolList._toolEvents.length) {
      wrap.appendChild(toolList);
      renderToolGroup(toolList);
    }
  }

  const bubble = document.createElement("div");
  bubble.className = "bubble";
    if (role === "user") {
    // Screen shares render as a small pill, never as a full-size image in the user's bubble.
    const shared = [];
    const textOnly = String(content || "").replace(/!\[Screen capture\]\((\/api\/files\/captures\/[A-Za-z0-9._-]+)\)/g, (_, u) => { shared.push(u); return ""; }).trim();
    bubble.textContent = textOnly;
    for (const ev of toolEvents || []) {
      if (ev && ev.name === "live_screen" && ev.url && !shared.includes(ev.url)) shared.push(ev.url);
    }
    const userAtts = (toolEvents || []).filter((ev) => ev && ev.name === "attachment" && ev.url);
    if (userAtts.length) {
      const box = document.createElement("div");
      box.className = "user-attach-card user-attach-list";
      for (const ev of userAtts) {
        const link = document.createElement("a");
        link.className = "file-card-link";
        link.href = ev.url;
        link.target = "_blank";
        link.rel = "noopener";
        link.title = "Open " + (ev.filename || "file");
        link.appendChild(buildFileCard({
          name: ev.filename || ev.upload_id || "file", url: ev.url, size: ev.size,
          is_image: ev.is_image !== false, is_video: !!ev.is_video,
          thumbnail_url: ev.thumbnail_url, duration: ev.duration,
        }, null));
        box.appendChild(link);
      }
      wrap.appendChild(box);
    }
    if (shared.length) {
      const pills = document.createElement("div");
      pills.className = "verified-images verified-images-screen user-screen-pills";
      for (const u of shared) {
        const liveEv = (toolEvents || []).find((ev) => ev && ev.name === "live_screen" && ev.url === u);
        const card = document.createElement("details");
        card.className = "verified-image cached-screen-card" + (liveEv ? " live-screen-card" : "");
        const label = document.createElement("summary");
        label.className = "verified-image-label";
        label.textContent = liveEv ? "Live screen \u00b7 updated just now" : "Screen capture";
        const link = document.createElement("a");
        link.className = "chat-img-link";
        link.href = u;
        link.target = "_blank";
        link.rel = "noopener";
        link.title = "Open full size";
        const img = document.createElement("img");
        img.className = "chat-img";
        img.alt = liveEv ? "Live screen" : "Screen capture";
        img.src = u;
        img.loading = "lazy";
        link.appendChild(img);
        card.appendChild(label);
        card.appendChild(link);
        pills.appendChild(card);
      }
      wrap.appendChild(pills);
    }
  } else {
    content = sanitizeAssistantImages(content, assistantImageUrls(toolEvents));
    bubble.innerHTML = renderAssistantMarkdown(content);
    attachCopyHandlers(bubble);
  }
  if (!(role === "user" && !bubble.textContent && wrap.querySelector(".user-attach-card"))) {
    wrap.appendChild(bubble);
  }
  if (role === "assistant") renderCodeCards(wrap, toolEvents);
  if (role === "assistant") renderPcCards(wrap, toolEvents);
  if (role === "assistant" && window.renderGmailCards) renderGmailCards(wrap, toolEvents);
  if (role === "assistant" && window.renderCareerCards) renderCareerCards(wrap, toolEvents);
  if (role === "user" && wrap.querySelector(".user-screen-pills")) wrap.appendChild(wrap.querySelector(".user-screen-pills"));
  if (role === "assistant") renderVerifiedImages(wrap, bubble, toolEvents);
  if (role === "assistant") renderGeneratedFiles(wrap, bubble, toolEvents);
  if (role === "assistant" && fileTaskReport(toolEvents)) renderFileTaskReport(wrap, bubble, content, toolEvents);
  if (role === "assistant") {
    for (const ev of toolEvents || []) {
      if (ev && ev.name === "read_aloud" && /^\/api\/files\/generated\/[A-Za-z0-9._-]+$/.test(ev.audio || "")) {
        const audio = document.createElement("audio");
        audio.controls = true;
        audio.preload = "none";
        audio.src = ev.audio;
        wrap.appendChild(audio);
      }
    }
  }

  let playBtn = null;
  if (role === "assistant") {
    const actions = document.createElement("div");
    actions.className = "msg-actions";
    playBtn = document.createElement("button");
    playBtn.type = "button";
    playBtn.className = "msg-act play-audio-btn";
    playBtn.setAttribute("aria-label", "Play this reply");
    playBtn.dataset.text = content || "";
    setPlayBtnState(playBtn, "idle");
    if (!content) playBtn.classList.add("hidden");
    playBtn.addEventListener("click", () => {
      if (playBtn.classList.contains("playing")) {
        stopPlayback();
      } else {
        speakText(playBtn.dataset.text, playBtn);
      }
    });
    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "msg-act copy-msg-btn";
    copyBtn.title = "Copy";
    copyBtn.setAttribute("aria-label", "Copy reply");
    copyBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8.5" y="8.5" width="11" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
    copyBtn.addEventListener("click", async () => {
      const text = cleanMessageText(wrap, bubble);
      if (!text) return;
      let ok = false;
      try {
        await navigator.clipboard.writeText(text);
        ok = true;
      } catch (_) {
        try {
          const ta = document.createElement("textarea");
          ta.value = text;
          ta.style.position = "fixed";
          ta.style.opacity = "0";
          document.body.appendChild(ta);
          ta.select();
          ok = document.execCommand("copy");
          ta.remove();
        } catch (_) {}
      }
      copyBtn.classList.toggle("done", ok);
      copyBtn.title = ok ? "Copied" : "Copy failed";
      setTimeout(() => { copyBtn.classList.remove("done"); copyBtn.title = "Copy"; }, 1200);
    });
    const regenBtn = document.createElement("button");
    regenBtn.type = "button";
    regenBtn.className = "msg-act regen-btn";
    regenBtn.title = "Regenerate";
    regenBtn.setAttribute("aria-label", "Regenerate reply");
    regenBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M19.8 4.5v4.2h-4.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    regenBtn.addEventListener("click", () => regenerateLastReply());
    actions.appendChild(playBtn);
    actions.appendChild(copyBtn);
    actions.appendChild(regenBtn);
    wrap.appendChild(actions);
    updateRegenerateButtons();
  }

  $("chatFeed").appendChild(wrap);
  scrollToBottom();
  return { wrap, bubble, toolList, playBtn };
}


function cleanMessageText(wrap, bubble) {
  const clone = bubble.cloneNode(true);
  clone.querySelectorAll(".copy-code-btn, .typing-dots").forEach((n) => n.remove());
  clone.querySelectorAll("pre").forEach((pre) => pre.appendChild(document.createTextNode("\n")));
  clone.querySelectorAll("li").forEach((li) => li.appendChild(document.createTextNode("\n")));
  clone.querySelectorAll("p, h1, h2, h3, h4, h5, h6, blockquote").forEach((n) => n.appendChild(document.createTextNode("\n\n")));
  clone.querySelectorAll("br").forEach((br) => br.replaceWith(document.createTextNode("\n")));
  const holder = document.createElement("div");
  holder.style.position = "fixed";
  holder.style.left = "-9999px";
  holder.appendChild(clone);
  document.body.appendChild(holder);
  const text = clone.innerText || clone.textContent || "";
  holder.remove();
  return text.replace(/\n{3,}/g, "\n\n").trim();
}

function updateRegenerateButtons() {
  const msgs = Array.from($("chatFeed").querySelectorAll(":scope > .msg.assistant"));
  msgs.forEach((m, i) => {
    const btn = m.querySelector(".regen-btn");
    if (btn) btn.classList.toggle("hidden", i !== msgs.length - 1);
  });
}

function regenerateLastReply() {
  if (state.streaming || state.dictation || !state.sessionId) return;
  const feed = $("chatFeed");
  const assistants = Array.from(feed.querySelectorAll(":scope > .msg.assistant"));
  const last = assistants[assistants.length - 1];
  if (!last) return;
  let userNode = last.previousElementSibling;
  while (userNode && !(userNode.classList && userNode.classList.contains("msg"))) userNode = userNode.previousElementSibling;
  if (!userNode || !userNode.classList.contains("user")) return;
  const bubble = userNode.querySelector(".bubble");
  const text = (bubble ? bubble.textContent : "").trim() || (userNode.querySelector(".user-screen-pills") ? "I shared my screen. Work out what I need help with and help me with it." : "");
  if (!text && !userNode.querySelector(".user-attach-card")) return;
  stopPlayback();
  last.remove();
  sendMessage({ regenerate: true, text, userNode });
}

let doneViewedSession = null;

async function selectSession(sid) {
  state.sessionId = sid;
  doneViewedSession = null;
  if (window.NovaPurpose) window.NovaPurpose.syncToSession(sid);
  await loadSessions();
  const r = await fetch(`/api/sessions/${sid}/messages`);
  const msgs = await r.json();
  const feed = $("chatFeed");
  feed.innerHTML = "";
  if (state.sessionId === sid && r.ok) {
    doneViewedSession = sid;
    setTimeout(() => syncDoneNotifications(), 0);
  }
  if (!msgs.length) {
    clearFeed();
    return;
  }
  for (const m of msgs) {
    const rendered = appendMessage(m.role, m.content, m.tool_events || []);
    if (m.profile_update && window.renderProfileUpdate) renderProfileUpdate(rendered.wrap, m.profile_update);
  }
  updateRegenerateButtons();
  const lastFileTask = feed.lastElementChild;
  if (lastFileTask && lastFileTask.classList.contains("file-task-message")) scrollToFileTask(lastFileTask);
  if (msgs.length && msgs[msgs.length - 1].role === "user") {
    try {
      const info = await getFileTaskStatus(sid);
      if (info.exists && info.running && state.sessionId === sid) {
        const pending = appendMessage("assistant", info.progress || "Still working on the document...");
        watchFileTask(sid, pending);
      }
    } catch (_) {}
  }
}

function formatVideoDuration(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`;
}

function isVideoFile(file) {
  if (!file) return false;
  return /^video\//.test(file.type || "") || /\.(mp4|mov|mkv|webm|avi|m4v)$/i.test(file.name || "");
}

function formatFileSize(size) {
  if (size === null || size === undefined || size === "" || !Number.isFinite(Number(size))) return "";
  const n = Number(size);
  if (n < 1000) return n + " B";
  if (n < 1000 * 1000) return (n / 1000).toFixed(n < 100000 ? 1 : 0).replace(/\.0$/, "") + "kB";
  if (n < 1000 * 1000 * 1000) return (n / 1000000).toFixed(1).replace(/\.0$/, "") + "MB";
  return (n / 1000000000).toFixed(1).replace(/\.0$/, "") + "GB";
}

function fileTypeIcon(name, isVideo) {
  const ext = ((String(name || "").match(/\.([A-Za-z0-9]+)$/) || [])[1] || "").toLowerCase();
  let color = "#64748b", label = ext ? ext.slice(0, 4).toUpperCase() : "FILE";
  if (ext === "pdf") color = "#e5484d";
  else if (/^(py|js|ts|tsx|jsx|kt|java|c|cpp|h|cs|html|css|json|xml|yaml|yml|sh|ps1|sql|go|rs|rb|php)$/.test(ext)) color = "#3b82f6";
  else if (/^(zip|rar|7z|tar|gz)$/.test(ext)) color = "#d97706";
  else if (/^(mp3|wav|ogg|m4a|flac|aac)$/.test(ext)) color = "#a855f7";
  else if (isVideo || /^(mp4|mov|mkv|webm|avi|m4v)$/.test(ext)) color = "#db2777";
  else if (/^(xls|xlsx|csv|tsv|ods)$/.test(ext)) color = "#16a34a";
  else if (/^(png|jpg|jpeg|webp|gif|bmp|svg)$/.test(ext)) color = "#0d9488";
  else if (/^(doc|docx|txt|md|rtf|odt|ppt|pptx)$/.test(ext)) color = "#6366f1";
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 32 40");
  svg.setAttribute("class", "file-card-icon");
  svg.setAttribute("aria-hidden", "true");
  // Only fixed markup and a controlled extension label go into this SVG.
  svg.innerHTML = `<path d="M5 1h15l11 11v25a2 2 0 0 1-2 2H5a3 3 0 0 1-3-3V4a3 3 0 0 1 3-3z" fill="#59606e"/>` +
    `<path d="M20 1v11h11z" fill="#8b93a3"/>` +
    `<rect x="0" y="21" width="29" height="13" rx="2.5" fill="${color}"/>`;
  const t = document.createElementNS(ns, "text");
  t.setAttribute("x", "14.5"); t.setAttribute("y", "30.5");
  t.setAttribute("text-anchor", "middle"); t.setAttribute("font-size", label.length > 3 ? "7.5" : "9");
  t.setAttribute("font-weight", "700"); t.setAttribute("fill", "#fff");
  t.setAttribute("font-family", "Segoe UI, Arial, sans-serif");
  t.textContent = label;
  svg.appendChild(t);
  return svg;
}

function buildFileCard(att, onRemove) {
  const card = document.createElement("div");
  card.className = "file-card";
  const name = att.name || "file";
  const preview = document.createElement("div");
  preview.className = "file-card-preview";
  const thumb = att.is_video ? att.thumbnail_url : (att.is_image !== false ? att.url : "");
  if (thumb) {
    const img = document.createElement("img");
    img.className = "file-card-thumb";
    img.alt = "";
    img.addEventListener("error", () => { img.remove(); preview.appendChild(fileTypeIcon(name, att.is_video)); }, { once: true });
    img.src = thumb;
    preview.appendChild(img);
  } else {
    preview.appendChild(fileTypeIcon(name, att.is_video));
  }
  const info = document.createElement("div");
  info.className = "file-card-info";
  const title = document.createElement("div");
  title.className = "file-card-name";
  title.textContent = att.status ? att.status : name;
  title.title = name;
  const sub = document.createElement("div");
  sub.className = "file-card-size";
  let subText = att.detail || (att.status ? name : formatFileSize(att.size));
  if (!att.status && att.is_video && att.duration !== undefined && att.duration !== null && Number.isFinite(Number(att.duration))) {
    subText += (subText ? " · " : "") + formatVideoDuration(att.duration);
  }
  sub.textContent = subText;
  info.appendChild(title);
  info.appendChild(sub);
  card.appendChild(preview);
  card.appendChild(info);
  if (onRemove) {
    const x = document.createElement("button");
    x.type = "button";
    x.className = "file-card-remove";
    x.title = "Remove " + name;
    x.setAttribute("aria-label", "Remove " + name);
    x.textContent = "×";
    x.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); onRemove(); });
    card.appendChild(x);
  }
  return card;
}

let attachmentWaitingToSend = false;
let attachmentErrors = [];
let attachmentUploading = [];
let attachmentQueue = Promise.resolve();

function pendingAttachmentList(first = state.pendingAttachment) {
  return first ? [first, ...(first.moreAttachments || [])] : [];
}

function setPendingAttachmentList(list) {
  if (!list.length) { state.pendingAttachment = null; return; }
  const clean = list.map((x) => { const c = { ...x }; delete c.moreAttachments; return c; });
  if (clean.length > 1) clean[0].moreAttachments = clean.slice(1);
  state.pendingAttachment = clean[0];
}

function renderPendingAttachments() {
  const bar = $("attachPreviewBar");
  if (!bar) return;
  bar.innerHTML = "";
  const list = pendingAttachmentList();
  list.forEach((att, i) => {
    bar.appendChild(buildFileCard(att, () => {
      const next = pendingAttachmentList();
      next.splice(i, 1);
      setPendingAttachmentList(next);
      renderPendingAttachments();
    }));
  });
  for (const u of attachmentUploading) {
    bar.appendChild(buildFileCard({ name: u.name || "file", is_image: false, status: "Uploading..." }, null));
  }
  for (const err of attachmentErrors) {
    const c = buildFileCard({ name: err.name, is_image: false, status: err.title, detail: err.message }, () => {
      attachmentErrors = attachmentErrors.filter((e) => e !== err);
      renderPendingAttachments();
    });
    c.classList.add("file-card-error");
    bar.appendChild(c);
  }
  bar.classList.toggle("hidden", !bar.childElementCount);
}

// Replace any chat image that fails to load with a plain, honest message.
document.addEventListener("error", (e) => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement) || !img.classList.contains("chat-img")) return;
  const fallback = document.createElement("span");
  fallback.className = "image-unavailable";
  fallback.textContent = "Image unavailable";
  img.replaceWith(fallback);
}, true);

function clearPendingAttachment() {
  state.pendingAttachment = null;
  attachmentErrors = [];
  renderPendingAttachments();
}

function uploadAttachmentFile(file) {
  if (!file) return Promise.resolve();
  const p = { name: file.name || "pasted-image.png" };
  attachmentUploading.push(p);
  renderPendingAttachments();
  const run = async () => {
    const fail = (title, message) => attachmentErrors.push({ name: p.name, title, message });
    try {
      const videoFile = isVideoFile(file);
      if (videoFile && file.size > 2 * 1024 * 1024 * 1024) {
        fail("Video not attached", "That video is too large (2 GB max). Please trim it or attach a smaller file.");
        return;
      }
      if (pendingAttachmentList().length >= 10) {
        fail("File not attached", "You can attach up to 10 files to one message.");
        return;
      }
      const fd = new FormData();
      fd.append("file", file, p.name);
      const resp = await fetch("/api/upload", { method: "POST", body: fd });
      if (!resp.ok) {
        let detail = "";
        try { detail = (await resp.json()).detail || ""; } catch {}
        throw new Error(detail || "HTTP " + resp.status);
      }
      const info = await resp.json();
      if (videoFile && !info.is_video) {
        fail("Video not attached", info.video_error || `${file.name} can't be read as a video.`);
        return;
      }
      if (!Number.isFinite(Number(info.size))) info.size = file.size;
      setPendingAttachmentList([...pendingAttachmentList(), info]);
    } catch (err) {
      fail("Upload failed", String(err && err.message || err));
    } finally {
      attachmentUploading = attachmentUploading.filter((x) => x !== p);
      renderPendingAttachments();
    }
  };
  attachmentQueue = attachmentQueue.then(run, run);
  return attachmentQueue;
}

function setupAttachmentControls() {
  const btn = $("attachBtn");
  const input = $("attachInput");
  if (!btn || !input) return;
  btn.addEventListener("click", () => input.click());
  input.addEventListener("change", () => {
    const files = Array.from(input.files || []);
    input.value = "";
    files.forEach((f) => uploadAttachmentFile(f));
  });
  const chatInput = $("chatInput");
  chatInput.addEventListener("paste", (e) => {
    const items = Array.from((e.clipboardData && e.clipboardData.items) || []);
    const files = items.filter((it) => it.kind === "file" && (/^image\//.test(it.type) || /^video\//.test(it.type)))
      .map((it) => it.getAsFile()).filter(Boolean);
    if (!files.length) return;
    e.preventDefault();
    files.forEach((f) => uploadAttachmentFile(f));
  });
  const dropOverlay = document.createElement("div");
  dropOverlay.id = "fileDropOverlay";
  dropOverlay.setAttribute("aria-hidden", "true");
  const dropPill = document.createElement("div");
  dropPill.className = "file-drop-pill";
  dropPill.textContent = "Drop files to add to chat";
  dropOverlay.appendChild(dropPill);
  dropOverlay.setAttribute("popover", "manual");
  document.body.appendChild(dropOverlay);
  let dragDepth = 0;
  let dropCancelled = false;
  let dropActive = false;
  let dropLastSeen = 0;
  let dropTimer = null;
  const hasFiles = (e) => !!e.dataTransfer && Array.from(e.dataTransfer.types || []).includes("Files");
  const hideDropOverlay = () => {
    dragDepth = 0;
    dropActive = false;
    clearTimeout(dropTimer);
    dropTimer = null;
    dropOverlay.classList.remove("visible");
    if (dropOverlay.hidePopover && dropOverlay.matches(":popover-open")) dropOverlay.hidePopover();
    dropOverlay.setAttribute("aria-hidden", "true");
  };
  const watchDrop = () => {
    // Native drags don't always deliver Escape or a final drag event to the page.
    if (!dropActive) return;
    const idle = Date.now() - dropLastSeen;
    if (idle > 2000) { hideDropOverlay(); return; }
    dropTimer = setTimeout(watchDrop, 2000 - idle + 50);
  };
  const showDropOverlay = () => {
    dropLastSeen = Date.now();
    if (dropCancelled) return;
    if (!dropActive) {
      dropActive = true;
      if (dropOverlay.showPopover && !dropOverlay.matches(":popover-open")) dropOverlay.showPopover();
      dropOverlay.classList.add("visible");
      dropOverlay.setAttribute("aria-hidden", "false");
      dropTimer = setTimeout(watchDrop, 2050);
    }
  };
  const resetDrop = () => { hideDropOverlay(); dropCancelled = false; };
  window.addEventListener("dragenter", (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    if (!dropActive && !dropCancelled) dragDepth = 0;
    dragDepth++;
    showDropOverlay();
  });
  window.addEventListener("dragover", (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = dropCancelled ? "none" : "copy";
    showDropOverlay();
  });
  window.addEventListener("dragleave", (e) => {
    if (!dropActive && !dropCancelled && !hasFiles(e)) return;
    dragDepth = Math.max(0, dragDepth - 1);
    const related = e.relatedTarget;
    if (related && document.documentElement.contains(related)) return;
    const outside = e.clientX <= 0 || e.clientY <= 0 ||
      e.clientX >= window.innerWidth || e.clientY >= window.innerHeight;
    if (dragDepth === 0 || outside) resetDrop();
  });
  window.addEventListener("drop", (e) => {
    const cancelled = dropCancelled;
    resetDrop();
    const files = Array.from((e.dataTransfer && e.dataTransfer.files) || []);
    if (!files.length) return;
    e.preventDefault();
    if (!cancelled) files.forEach((f) => uploadAttachmentFile(f));
  });
  window.addEventListener("dragend", resetDrop);
  window.addEventListener("keydown", (e) => {
    if ((e.key === "Escape" || e.key === "Esc") && dropActive) {
      e.preventDefault();
      e.stopImmediatePropagation();
      hideDropOverlay();
      dropCancelled = true;
      dropLastSeen = Date.now();
    }
  }, true);
  // Once normal pointer input resumes, the native drag is over.
  window.addEventListener("mousemove", () => { if (dropActive || dropCancelled) resetDrop(); }, true);
  window.addEventListener("pointerdown", () => { if (dropActive || dropCancelled) resetDrop(); }, true);
  window.addEventListener("blur", () => {
    if (dropCancelled) dropCancelled = false;
  });
}
setupAttachmentControls();

function clearPendingScreen() {
  state.pendingScreen = null;
  $("screenPreviewBar").classList.add("hidden");
  $("screenPreviewImg").src = "";
  $("screenPreviewMeta").textContent = "";
}

async function captureAndAttachScreen() {
  const btn = $("screenBtn");
  btn.disabled = true;
  try {
    const r = await fetch("/api/screen/capture", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ monitor: 1 }),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const info = await r.json();
    state.pendingScreen = info;
    if (state.streaming || state.dictation) {
      // A reply is still streaming: keep the capture attached so it can be sent after
      $("screenPreviewImg").src = info.url;
      $("screenPreviewMeta").textContent = `${info.active_window || "Desktop"} (${info.width}x${info.height}, ${info.ocr_line_count} text lines)`;
      $("screenPreviewBar").classList.remove("hidden");
      $("chatInput").focus();
      return;
    }
    await sendMessage();
  } catch (err) {
    alert(`Screen capture failed: ${err.message}`);
  } finally {
    btn.disabled = false;
  }
}


function joinDictation(base, text) {
  if (!text) return base;
  if (!base) return text;
  return base + (/\s$/.test(base) ? "" : " ") + text;
}

function dictationWav(chunks) {
  const size = chunks.reduce((n, c) => n + c.byteLength, 0);
  const out = new ArrayBuffer(44 + size);
  const view = new DataView(out);
  const bytes = new Uint8Array(out);
  const tag = (o, s) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };
  tag(0, "RIFF"); view.setUint32(4, 36 + size, true); tag(8, "WAVE");
  tag(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
  view.setUint16(22, 1, true); view.setUint32(24, 16000, true);
  view.setUint32(28, 32000, true); view.setUint16(32, 2, true);
  view.setUint16(34, 16, true); tag(36, "data"); view.setUint32(40, size, true);
  let offset = 44;
  for (const c of chunks) { bytes.set(new Uint8Array(c), offset); offset += c.byteLength; }
  return new Blob([out], { type: "audio/wav" });
}

function positionDictationMirror(d) {
  if (!d.mirror) return;
  const input = $("chatInput");
  const composer = input.parentElement;
  const c = composer.getBoundingClientRect();
  const r = input.getBoundingClientRect();
  const cs = getComputedStyle(input);
  const m = d.mirror;
  for (const key of ["fontFamily", "fontSize", "fontWeight", "fontStyle", "lineHeight", "letterSpacing",
                     "wordSpacing", "textAlign", "textIndent", "paddingTop", "paddingRight",
                     "paddingBottom", "paddingLeft"]) {
    m.style[key] = cs[key];
  }
  m.style.left = (r.left - c.left - composer.clientLeft) + "px";
  m.style.top = (r.top - c.top - composer.clientTop) + "px";
  m.style.width = input.clientWidth + "px";
  m.style.height = input.clientHeight + "px";
  m.scrollTop = input.scrollTop;
}

function renderDictation(d, committed, partial) {
  const input = $("chatInput");
  const prefix = committed ? joinDictation(d.base, committed) : d.base;
  const full = joinDictation(d.base, [committed, partial].filter(Boolean).join(" "));
  input.value = full;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.scrollTop = input.scrollHeight;
  if (!d.mirror) return;
  d.mirror.replaceChildren();
  if (partial) {
    d.mirror.append(document.createTextNode(prefix));
    const span = document.createElement("span");
    span.className = "dictation-partial";
    span.textContent = full.slice(prefix.length);
    d.mirror.append(span);
  } else {
    d.mirror.textContent = full;
  }
  if (full.endsWith("\n")) d.mirror.append(document.createTextNode("\u200b"));
  input.classList.toggle("dictation-mirrored", !!full);
  d.mirror.classList.toggle("hidden", !full);
  positionDictationMirror(d);
}

function releaseDictationMic(d) {
  if (d.node) {
    d.node.port.onmessage = null;
    d.node.disconnect();
    d.node = null;
  }
  if (d.source) { d.source.disconnect(); d.source = null; }
  if (d.sink) { d.sink.disconnect(); d.sink = null; }
  if (d.stream) {
    d.stream.getTracks().forEach((t) => { t.onended = null; t.stop(); });
    d.stream = null;
  }
  if (d.ctx) {
    const ctx = d.ctx;
    d.ctx = null;
    if (ctx.state !== "closed") ctx.close().catch(() => {});
  }
}

function endDictation(d, errorMessage = "") {
  if (state.dictation !== d) return;
  clearTimeout(d.timer);
  clearTimeout(d.connectTimer);
  clearTimeout(d.reconnectTimer);
  if (d.fallbackAbort) d.fallbackAbort.abort();
  releaseDictationMic(d);
  if (d.ws) {
    d.ws.onopen = d.ws.onmessage = d.ws.onerror = d.ws.onclose = null;
    if (d.ws.readyState === WebSocket.OPEN || d.ws.readyState === WebSocket.CONNECTING) {
      try { d.ws.close(); } catch (_) {}
    }
  }
  if (d.cleanupView) d.cleanupView();
  const input = $("chatInput");
  input.classList.remove("dictation-mirrored", "dictating");
  input.placeholder = d.placeholder;
  input.readOnly = d.readOnly;
  if (d.mirror) d.mirror.remove();
  state.dictation = null;
  state.recording = false;
  const btn = $("micBtn");
  btn.classList.remove("recording");
  btn.setAttribute("aria-pressed", "false");
  btn.disabled = false;
  setMicButtonState(btn, "idle");
  input.focus();
  input.setSelectionRange(input.value.length, input.value.length);
  if (errorMessage) alert(errorMessage);
}

async function flushDictationMic(d) {
  if (d.flushing) return d.flushing;
  d.flushing = (async () => {
    if (d.node && d.ctx && d.ctx.state === "running") {
      const previous = d.node.port.onmessage;
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, 400);
        d.node.port.onmessage = (e) => {
          if (e.data === "flushed") {
            clearTimeout(timer);
            resolve();
          } else {
            previous(e);
          }
        };
        d.node.port.postMessage("flush");
      });
    }
    releaseDictationMic(d);
    d.audioFlushed = true;
    if (d.wakeFallback) d.wakeFallback();
  })();
  return d.flushing;
}

function detachDictationSocket(d) {
  clearTimeout(d.connectTimer);
  const ws = d.ws;
  d.ws = null;
  if (ws) {
    ws.onopen = ws.onmessage = ws.onerror = ws.onclose = null;
    try { ws.close(); } catch (_) {}
  }
}

function dictationHasAudio(chunks) {
  for (const chunk of chunks) {
    const samples = new Int16Array(chunk);
    for (let i = 0; i < samples.length; i++) {
      if (Math.abs(samples[i]) > 16) return true;
    }
  }
  return false;
}

function dictationQuiet(chunk) {
  const samples = new Int16Array(chunk);
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += (samples[i] / 32768) ** 2;
  return !samples.length || Math.sqrt(sum / samples.length) < 0.008;
}

function recoverDictation(d, reason) {
  if (state.dictation !== d || d.fallingBack) return;
  console.warn("Live dictation connection:", reason);
  detachDictationSocket(d);
  if (!d.reconnects) {
    d.reconnects = 1;
    d.reconnectTimer = setTimeout(() => connectDictation(d), 300);
    return;
  }
  fallbackDictation(d, reason);
}

function connectDictation(d) {
  if (state.dictation !== d || d.fallingBack) return;
  const url = new URL("/api/voice/stt/stream", location.href);
  url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
  let ws;
  try {
    ws = new WebSocket(url.href);
  } catch (err) {
    recoverDictation(d, err.message);
    return;
  }
  ws.binaryType = "arraybuffer";
  d.ws = ws;
  let sent = 0;
  let stopSent = false;
  const fail = (reason) => {
    if (state.dictation === d && d.ws === ws && !d.fallingBack) recoverDictation(d, reason);
  };
  d.connectTimer = setTimeout(() => fail("Connection timed out"), 3000);
  d.sendAudio = () => {
    if (d.ws !== ws || ws.readyState !== WebSocket.OPEN) return;
    try {
      while (sent < d.chunks.length) ws.send(d.chunks[sent++]);
      if (d.stopRequested && d.audioFlushed && !stopSent) {
        stopSent = true;
        ws.send("stop");
      }
    } catch (err) {
      fail(err.message);
    }
  };
  ws.onopen = () => {
    if (state.dictation !== d || d.ws !== ws) return;
    clearTimeout(d.connectTimer);
    d.sendAudio();
  };
  ws.onmessage = (e) => {
    if (state.dictation !== d || d.ws !== ws || d.fallingBack) return;
    try {
      const data = JSON.parse(e.data);
      if (data.type === "partial") {
        const committed = data.committed || "";
        const partial = data.partial || "";
        if (committed || partial || !d.reconnects) renderDictation(d, committed, partial);
      } else if (data.type === "final") {
        const text = (data.text || "").trim();
        if (text) renderDictation(d, text, "");
        endDictation(d);
      } else if (data.type === "error") {
        fallbackDictation(d, data.message || "Unknown transcription error");
      }
    } catch (err) {
      fallbackDictation(d, err.message);
    }
  };
  ws.onerror = () => fail("WebSocket connection failed");
  ws.onclose = () => fail("Connection to local speech recognition closed");
}

async function fallbackDictation(d, reason) {
  if (state.dictation !== d || d.fallingBack) return;
  d.fallingBack = true;
  console.warn("Live dictation HTTP fallback:", reason);
  clearTimeout(d.timer);
  clearTimeout(d.reconnectTimer);
  detachDictationSocket(d);

  let start = 0;
  let processed = 0;
  let committed = "";
  let failures = 0;
  while (state.dictation === d) {
    const finishing = d.stopRequested && d.audioFlushed;
    const end = d.chunks.length;
    if (end > processed) {
      const chunks = d.chunks.slice(start, end);
      try {
        let text = "";
        if (dictationHasAudio(chunks)) {
          const form = new FormData();
          form.append("audio", dictationWav(chunks), "recording.wav");
          const controller = new AbortController();
          d.fallbackAbort = controller;
          const timeout = setTimeout(() => controller.abort(), 20000);
          try {
            const r = await fetch("/api/voice/stt?live=true", {
              method: "POST", body: form, signal: controller.signal,
            });
            if (!r.ok) throw new Error("STT HTTP " + r.status);
            text = ((await r.json()).text || "").trim();
          } finally {
            clearTimeout(timeout);
          }
        }
        if (state.dictation !== d) return;
        failures = 0;
        processed = end;
        const full = [committed, text].filter(Boolean).join(" ");
        if (full) renderDictation(d, finishing ? full : committed, finishing ? "" : text);
        // Limit upload size, preferably committing during a pause.
        if (!finishing && ((end - start >= 60 && dictationQuiet(chunks[chunks.length - 1])) || end - start >= 150)) {
          committed = full || committed;
          start = end;
        }
      } catch (err) {
        if (state.dictation !== d) return;
        failures++;
        if (finishing || failures >= 3) {
          endDictation(d, "Microphone transcription failed: " + err.message + ". The text already transcribed is still in the message box.");
          return;
        }
      }
    }
    if (state.dictation !== d) return;
    if (finishing) {
      endDictation(d);
      return;
    }
    if (d.stopRequested && d.audioFlushed) continue;
    await new Promise((resolve) => {
      const timer = setTimeout(done, 900);
      function done() {
        clearTimeout(timer);
        d.wakeFallback = null;
        resolve();
      }
      d.wakeFallback = done;
    });
  }
}

async function loadDictationWorklet(ctx) {
  if (!ctx.audioWorklet) throw new Error("This browser does not support live audio capture");
  const version = document.querySelector('meta[name="nova-ui-version"]')?.content || "20261229-live-dictation-fix";
  const url = new URL("./dictation-worklet.js?v=" + encodeURIComponent(version), location.href);
  try {
    await ctx.audioWorklet.addModule(url.href);
  } catch (err) {
    console.warn("Dictation worklet download failed; retrying with a blob module", err);
    const response = await fetch(url.href, { cache: "no-store" });
    if (!response.ok) throw new Error("Audio capture module HTTP " + response.status);
    const blobUrl = URL.createObjectURL(new Blob([await response.text()], { type: "text/javascript" }));
    try {
      await ctx.audioWorklet.addModule(blobUrl);
    } finally {
      URL.revokeObjectURL(blobUrl);
    }
  }
}

async function toggleMicRecording() {
  const btn = $("micBtn");
  const input = $("chatInput");
  const active = state.dictation;
  if (active) {
    if (!state.recording) return;
    state.recording = false;
    active.stopRequested = true;
    btn.classList.remove("recording");
    setMicButtonState(btn, "busy");
    btn.disabled = true;
    await flushDictationMic(active);
    if (state.dictation !== active || active.fallingBack) return;
    active.timer = setTimeout(() => fallbackDictation(active, "Transcription timed out"), 30000);
    if (active.ws && active.sendAudio) active.sendAudio();
    return;
  }

  const d = {
    base: input.value,
    readOnly: input.readOnly,
    placeholder: input.placeholder,
    chunks: [],
    stopRequested: false,
    reconnects: 0,
  };
  state.dictation = d;
  btn.disabled = true;
  try {
    if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error("Open Shin Ryujin through http://127.0.0.1:9000 or its secure HTTPS link to use the microphone.");
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    d.ctx = new AudioCtx();
    d.ctx.resume().catch(() => {});
    try {
      d.stream = await window.novaMic.getMic(
        { channelCount: { ideal: 1 }, echoCancellation: true, noiseSuppression: true, autoGainControl: true }, "dictation"
      );
    } catch (err) {
      if (err.name === "NotAllowedError" || err.name === "SecurityError") {
        throw new Error("Permission was denied. Allow microphone access for Shin Ryujin in your browser's site settings and in Windows microphone privacy settings, then click Mic again.");
      }
      if (err.name === "NotFoundError") throw new Error("No microphone was found. Connect a microphone and click Mic again.");
      throw err;
    }
    const stream = d.stream;
    await loadDictationWorklet(d.ctx);
    if (d.ctx.state !== "running") await d.ctx.resume();

    d.source = d.ctx.createMediaStreamSource(stream);
    d.node = new AudioWorkletNode(d.ctx, "nova-dictation");
    d.sink = d.ctx.createGain();
    d.sink.gain.value = 0;
    d.node.port.onmessage = (e) => {
      if (!(e.data instanceof ArrayBuffer) || state.dictation !== d) return;
      d.chunks.push(e.data);
      if (d.ws && d.sendAudio) d.sendAudio();
    };
    connectDictation(d);
    d.source.connect(d.node);
    d.node.connect(d.sink);
    d.sink.connect(d.ctx.destination);

    d.mirror = document.createElement("div");
    d.mirror.className = "dictation-mirror hidden";
    d.mirror.setAttribute("aria-hidden", "true");
    input.parentElement.appendChild(d.mirror);
    const sync = () => positionDictationMirror(d);
    input.addEventListener("scroll", sync);
    window.addEventListener("resize", sync);
    const observer = new ResizeObserver(sync);
    observer.observe(input);
    d.cleanupView = () => {
      observer.disconnect();
      input.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
    };
    input.readOnly = true;
    input.classList.add("dictating");
    input.placeholder = "Listening...";
    state.recording = true;
    btn.classList.add("recording");
    btn.setAttribute("aria-pressed", "true");
    btn.disabled = false;
    setMicButtonState(btn, "recording");
    stream.getAudioTracks().forEach((t) => {
      t.onended = () => { if (state.dictation === d && state.recording) toggleMicRecording(); };
    });
  } catch (err) {
    endDictation(d, "Microphone access failed: " + err.message);
  }
}

// Typing indicator shown in the empty assistant bubble until the first content arrives
function showTypingIndicator(bubble) {
  bubble.classList.add("typing");
  bubble.innerHTML = '<span class="typing-dots" aria-label="Shin Ryujin is typing"><span></span><span></span><span></span></span>';
}

function clearTypingIndicator(bubble) {
  if (bubble.classList.contains("typing")) {
    bubble.classList.remove("typing");
    bubble.innerHTML = "";
  }
}

const fileTaskWatchers = new Map();

async function getFileTaskStatus(sid) {
  const r = await fetch(`/api/sessions/${encodeURIComponent(sid)}/file-task`, { cache: "no-store" });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

async function watchFileTask(sid, asst, retryPayload = null, controller = null) {
  const token = {};
  fileTaskWatchers.set(sid, token);
  let failures = 0;
  try {
    while (fileTaskWatchers.get(sid) === token) {
      if (controller && controller.userStopped) return;
      let info = null;
      try {
        info = await getFileTaskStatus(sid);
        failures = 0;
      } catch (_) {
        failures += 1;
      }
      if (fileTaskWatchers.get(sid) !== token) return;
      if (controller && controller.userStopped) return;
      if (failures >= 12) {
        clearTypingIndicator(asst.bubble);
        asst.bubble.innerHTML = renderMarkdown("**Error:** Lost connection to Shin Ryujin. Retry to check for the finished file.");
        if (retryPayload) addRetryButton(asst.wrap, { ...retryPayload, fileTaskSid: sid });
        return;
      }
      if (info && (!info.exists || !info.running)) {
        if (state.sessionId === sid) await selectSession(sid);
        return;
      }
      if (info && asst.wrap.isConnected && state.sessionId === sid) {
        clearTypingIndicator(asst.bubble);
        asst.bubble.textContent = info.progress || "Still working on the document...";
      } else if (state.sessionId !== sid || !asst.wrap.isConnected) {
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  } finally {
    if (fileTaskWatchers.get(sid) === token) fileTaskWatchers.delete(sid);
  }
}

async function sendMessage(opts = null) {
  if (state.streaming) return;
  if (state.dictation) {
    // Finish dictation first so the user can review the final text before sending.
    if (state.recording) toggleMicRecording();
    return;
  }
  const input = $("chatInput");
  const regen = !!(opts && opts.regenerate);
  let text = regen ? String(opts.text || "").trim() : input.value.trim();
  const screenCtx = regen ? null : state.pendingScreen;
  if (!text && screenCtx) {
    text = "I shared my screen. Work out what I need help with and help me with it.";
  }
  if (!regen && attachmentUploading.length) {
    if (attachmentWaitingToSend) return;
    attachmentWaitingToSend = true;
    try { await attachmentQueue; } finally { attachmentWaitingToSend = false; }
    if (state.streaming) return;
  }
  const attachCtx = regen ? (opts.attachCtx || null) : state.pendingAttachment;
  const regenAttachmentOnly = regen && !!(opts.userNode && opts.userNode.querySelector(".user-attach-card"));
  if (!text && !attachCtx && !regenAttachmentOnly) return;

  if (!regen && window.testSheetCommand && await window.testSheetCommand(text, attachCtx)) return;
  if (regen && window.testSheetRun && window.testSheetRun.running &&
      (window.testSheetRun.sessions || []).includes(state.sessionId)) return;

  stopPlayback();
  let userNode;
  if (regen) {
    userNode = opts.userNode || null;
  } else {
    input.value = "";
    input.style.height = "auto";
    clearPendingScreen();
    clearPendingAttachment();
  }

  const userDisplay = screenCtx?.url ? `${text}\n\n![Screen capture](${screenCtx.url})` : text;
  const liveOn = liveShare.on;
  if (!regen) {
    userNode = appendMessage("user", userDisplay, pendingAttachmentList(attachCtx).filter((x) => x && x.url).map((x) => ({
      name: "attachment", ok: true, upload_id: x.id, url: x.url, filename: x.name, is_image: x.is_image !== false, is_video: !!x.is_video, duration: x.duration, thumbnail_url: x.thumbnail_url, size: x.size,
    })));
  }

  const asst = appendMessage("assistant", "");
  showTypingIndicator(asst.bubble);
  let rawText = "";
  let fileProgressText = "";
  let sawDone = false;
  let sawError = false;
  let timedOut = false;
  let fileTaskSid = null;
  let recoveredFileTask = false;
  const retryPayload = { text, screenCtx, liveOn, regenerate: regen, userNode, attachCtx };
  const liveImageEvents = [];
  const renderAssistant = () => sanitizeAssistantImages(rawText, assistantImageUrls(liveImageEvents));

  state.streaming = true;
  state.abortController = new AbortController();
  const activeController = state.abortController;
  let idleTimer = null;
  const armIdleTimer = () => {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => { timedOut = true; state.abortController?.abort(); }, 120000);
  };
  armIdleTimer();
  $("sendBtn").classList.add("hidden");
  $("stopBtn").classList.remove("hidden");

  try {
    const resp = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(window.NovaPurpose ? window.NovaPurpose.decorate({
        session_id: state.sessionId,
        message: text,
        screen_context: screenCtx || null,
        attachment_id: attachCtx ? attachCtx.id : null,
        attachment_ids: attachCtx && attachCtx.moreAttachments ? pendingAttachmentList(attachCtx).map((x) => x.id) : null,
        live_screen: liveOn,
        live_client_id: liveOn ? liveShare.clientId : null,
        regenerate: regen,
        resume_file_task: !!(opts && opts.resumeFileTask),
      }) : {
        session_id: state.sessionId,
        message: text,
        screen_context: screenCtx || null,
        attachment_id: attachCtx ? attachCtx.id : null,
        attachment_ids: attachCtx && attachCtx.moreAttachments ? pendingAttachmentList(attachCtx).map((x) => x.id) : null,
        live_screen: liveOn,
        live_client_id: liveOn ? liveShare.clientId : null,
        regenerate: regen,
        resume_file_task: !!(opts && opts.resumeFileTask),
      }),
      signal: state.abortController.signal,
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);

    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      armIdleTimer();
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split("\n\n");
      buffer = parts.pop() || "";

      for (const part of parts) {
        const line = part.split("\n").find((l) => l.startsWith("data:"));
        if (!line) continue;
        let ev;
        try { ev = JSON.parse(line.slice(5).trim()); } catch { continue; }

        if (ev.type === "session") {
          state.sessionId = ev.session_id;
          if (window.NovaPurpose) window.NovaPurpose.afterSend(ev.session_id);
          if (ev.file_task_job) {
            const controller = activeController;
            controller.fileTaskSession = ev.session_id;
            controller.fileTaskJob = ev.file_task_job;
          }
        } else if (ev.type === "token") {
          if (fileTaskSid) {
            continue;
          } else {
            rawText += ev.text;
          }
          clearTypingIndicator(asst.bubble);
          asst.bubble.innerHTML = renderAssistantMarkdown(renderAssistant());
          attachCopyHandlers(asst.bubble);
          scrollToBottom();
        } else if (ev.type === "image") {
          if (ev.tool_origin === true && ev.url && assistantImageUrls(liveImageEvents).has(ev.url)) {
            renderVerifiedImages(asst.wrap, asst.bubble, liveImageEvents);
            scrollToBottom();
          }
        } else if (ev.type === "cached_screen" || ev.type === "live_screen") {
          if (ev.event) liveImageEvents.push(ev.event);
          if (ev.type === "live_screen" && ev.event && ev.event.url && userNode && !userNode.wrap.querySelector(".user-screen-pills")) {
            appendUserScreenPill(userNode.wrap, ev.event.url, true);
          }
          renderVerifiedImages(asst.wrap, asst.bubble, liveImageEvents);
          scrollToBottom();
        } else if (ev.type === "tool_start") {
          if (!asst.toolList.parentNode) asst.wrap.insertBefore(asst.toolList, asst.bubble);
          upsertToolEvent(asst.toolList, ev, true);
          scrollToBottom();
        } else if (ev.type === "tool_progress") {
          if (ev.id === "file_tasks") {
            fileTaskSid = activeController.fileTaskSession || state.sessionId;
            retryPayload.fileTaskSid = fileTaskSid;
            fileProgressText = ev.message || "";
            rawText = fileProgressText;
            clearTypingIndicator(asst.bubble);
            asst.bubble.textContent = rawText;
            scrollToBottom();
            continue;
          }
          if (!asst.toolList.parentNode) asst.wrap.insertBefore(asst.toolList, asst.bubble);
          upsertToolEvent(asst.toolList, ev, true);
          scrollToBottom();
        } else if (ev.type === "tool_result") {
          liveImageEvents.push(ev);
          renderVerifiedImages(asst.wrap, asst.bubble, liveImageEvents);
          if (!asst.toolList.parentNode) asst.wrap.insertBefore(asst.toolList, asst.bubble);
          upsertToolEvent(asst.toolList, ev, false);
          scrollToBottom();
        } else if (ev.type === "profile_updated") {
          window.dispatchEvent(new Event("shared-profiles-changed"));
        } else if (ev.type === "done") {
          sawDone = true;
          if (ev.profile_update && window.renderProfileUpdate) {
            renderProfileUpdate(asst.wrap, ev.profile_update);
            window.dispatchEvent(new Event("shared-profiles-changed"));
          }
          if (ev.session_id && state.sessionId === ev.session_id) doneViewedSession = ev.session_id;
          const undoEvent = (ev.tool_events || []).find((e) => e && e.name === "undo_code" && e.ok);
          if (undoEvent) {
            let previousNode = asst.wrap.previousElementSibling;
            while (previousNode && !previousNode.matches(".msg.assistant")) previousNode = previousNode.previousElementSibling;
            const previousBubble = previousNode && previousNode.querySelector(".bubble");
            if (previousBubble) {
              previousBubble.innerHTML = renderAssistantMarkdown(undoEvent.replacement_content || "");
              attachCopyHandlers(previousBubble);
              if (previousNode._playBtn) previousNode._playBtn.dataset.text = undoEvent.replacement_content || "";
              const play = previousNode.querySelector("[data-text]");
              if (play) play.dataset.text = undoEvent.replacement_content || "";
            }
          }
          const isFileTask = !!fileTaskReport(ev.tool_events) || (Array.isArray(ev.tool_events) && ev.tool_events.some((e) => e && e.generated_file))
            || toolEventsFor(asst.toolList).some((e) => e && e.id === "file_tasks");
          if (isFileTask) {
            ev = { ...ev, replace: true };
            asst.toolList._toolEvents = Array.isArray(ev.tool_events) ? ev.tool_events : [];
            renderToolGroup(asst.toolList);
          }
          for (const rejected of (ev.tool_events || [])) {
            if (!rejected || !rejected.ok || !["reject_change", "gift_reject"].includes(rejected.name)) continue;
            const rejectedId = rejected.args && rejected.args.pending_id;
            if (!rejectedId) continue;
            document.querySelectorAll(".code-diff-card").forEach((card) => {
              if (card.dataset.pendingId !== String(rejectedId)) return;
              card.dataset.status = "rejected";
              card.querySelectorAll(".code-apply-btn, .code-reject-btn").forEach((btn) => { btn.disabled = true; btn.classList.add("hidden"); });
              const state = card.querySelector(".code-diff-status");
              if (state) state.textContent = "Rejected";
            });
          }
          const doneEvents = Array.isArray(ev.tool_events) ? ev.tool_events : liveImageEvents;
          renderCodeCards(asst.wrap, doneEvents);
          renderPcCards(asst.wrap, doneEvents);
          if (window.renderCareerCards) renderCareerCards(asst.wrap, doneEvents);
          if (window.renderGmailCards) renderGmailCards(asst.wrap, doneEvents);
          renderVerifiedImages(asst.wrap, asst.bubble, doneEvents);
          if (doneEvents.some((e) => e && e.generated_file)) renderGeneratedFiles(asst.wrap, asst.bubble, doneEvents);
          const allowed = assistantImageUrls(doneEvents);
          const evText = sanitizeAssistantImages(ev.content || "", allowed).trim();
          rawText = sanitizeAssistantImages(rawText, allowed);
          if (evText) {
            if (ev.replace) {
              // The backend sends complete saved image text, but live screen captures may only exist as image events.
              const screens = Array.from(rawText.matchAll(/!\[[^\]\n]*\]\((\/api\/files\/captures\/[A-Za-z0-9._-]+)\)/g));
              rawText = evText;
              for (const m of screens) {
                if (!rawText.includes(m[1])) rawText = m[0] + String.fromCharCode(10, 10) + rawText;
              }
            } else if (!rawText.trim()) {
              rawText = evText;
            } else if (!rawText.includes(evText)) {
              const screens = Array.from(rawText.matchAll(/!\[[^\]\n]*\]\((\/api\/files\/captures\/[A-Za-z0-9._-]+)\)/g));
              rawText = evText;
              for (const m of screens) {
                if (!rawText.includes(m[1])) rawText = m[0] + String.fromCharCode(10, 10) + rawText;
              }
            }
            clearTypingIndicator(asst.bubble);
            asst.bubble.innerHTML = renderAssistantMarkdown(rawText);
            attachCopyHandlers(asst.bubble);
            scrollToBottom();
          }
          if (fileTaskReport(doneEvents)) {
            renderFileTaskReport(asst.wrap, asst.bubble, ev.content || rawText, doneEvents);
            scrollToFileTask(asst.wrap);
          }
          const finalContent = evText || rawText;
          const speakable = finalContent.replace(/!\[[^\]]*\]\([^)]+\)/g, "").trim();
          if (speakable && asst.playBtn) {
            asst.playBtn.dataset.text = speakable;
            asst.playBtn.classList.remove("hidden");
            if (state.voiceReplyEnabled) {
              speakText(speakable, asst.playBtn);
            }
          }
        } else if (ev.type === "error") {
          sawError = true;
          if (state.sessionId) doneViewedSession = state.sessionId;
          rawText += `\n\n**Error:** ${ev.message}`;
          clearTypingIndicator(asst.bubble);
          asst.bubble.innerHTML = renderAssistantMarkdown(rawText);
          if (ev.retry !== false) addRetryButton(asst.wrap, retryPayload);
        }
      }
    }
    if (fileTaskSid && !sawDone && !sawError && !activeController.userStopped) {
      recoveredFileTask = true;
    }
  } catch (err) {
    clearTypingIndicator(asst.bubble);
    if (fileTaskSid && !activeController.userStopped) {
      recoveredFileTask = true;
    } else if (timedOut) {
      asst.bubble.innerHTML = renderMarkdown("**Error:** Shin Ryujin took too long to answer (no response for 2 minutes).");
      addRetryButton(asst.wrap, retryPayload);
    } else if (err.name !== "AbortError") {
      asst.bubble.innerHTML = renderMarkdown(`**Error:** ${err.message}`);
      addRetryButton(asst.wrap, retryPayload);
    }
  } finally {
    if (recoveredFileTask) {
      if (idleTimer) clearTimeout(idleTimer);
      await watchFileTask(fileTaskSid, asst, retryPayload, activeController);
    }
    if (idleTimer) clearTimeout(idleTimer);
    clearTypingIndicator(asst.bubble);
    if (!sawDone && !sawError && !timedOut && !asst.bubble.textContent.trim()) {
      asst.bubble.innerHTML = renderMarkdown("**Error:** The reply stopped before Shin Ryujin answered.");
      addRetryButton(asst.wrap, retryPayload);
    }
    state.streaming = false;
    state.abortController = null;
    $("stopBtn").classList.add("hidden");
    $("sendBtn").classList.remove("hidden");
    await loadSessions();
    if (!$("memoryDrawer").classList.contains("hidden")) loadMemories();
    if (!$("remindersDrawer").classList.contains("hidden")) loadReminders();
  }
}

// Memory drawer
async function loadMemories() {
  const r = await fetch("/api/memories");
  const items = await r.json();
  const list = $("memoryList");
  list.innerHTML = "";
  if (!items.length) {
    list.innerHTML = '<div class="card-meta" style="padding:8px">No saved memories yet.</div>';
    return;
  }
  for (const m of items) {
    const el = document.createElement("div");
    el.className = "card-item";
    el.innerHTML = `
      <div>
        <div>${escapeHtml(m.content)}</div>
        <div class="card-meta">#${m.id} &middot; ${escapeHtml(m.category)}</div>
      </div>
      <button class="card-del" title="Delete">&times;</button>
    `;
    el.querySelector(".card-del").addEventListener("click", async () => {
      await fetch(`/api/memories/${m.id}`, { method: "DELETE" });
      loadMemories();
    });
    list.appendChild(el);
  }
}

// Reminders drawer
async function loadReminders() {
  const r = await fetch("/api/reminders");
  const items = await r.json();
  const list = $("reminderList");
  list.innerHTML = "";
  if (!items.length) {
    list.innerHTML = '<div class="card-meta" style="padding:8px">No reminders yet.</div>';
    return;
  }
  for (const rem of items) {
    const el = document.createElement("div");
    el.className = "card-item";
    el.innerHTML = `
      <div>
        <div>${escapeHtml(rem.text)}</div>
        <div class="card-meta">#${rem.id} &middot; ${escapeHtml(rem.due_at.replace("T", " "))} &middot; ${escapeHtml(rem.status)}</div>
      </div>
      <button class="card-del" title="Cancel">&times;</button>
    `;
    el.querySelector(".card-del").addEventListener("click", async () => {
      await fetch(`/api/reminders/${rem.id}`, { method: "DELETE" });
      loadReminders();
    });
    list.appendChild(el);
  }
}

function toggleDrawer(id) {
  const other = id === "memoryDrawer" ? "remindersDrawer" : "memoryDrawer";
  $(other).classList.add("hidden");
  const el = $(id);
  el.classList.toggle("hidden");
  if (!el.classList.contains("hidden")) {
    if (id === "memoryDrawer") loadMemories();
    if (id === "remindersDrawer") loadReminders();
  }
}

// Event bindings
$("newChatBtn").addEventListener("click", () => {
  stopPlayback();
  state.sessionId = null;
  clearPendingScreen();
  clearFeed();
  loadSessions();
  $("chatInput").focus();
});

$("sendBtn").addEventListener("click", sendMessage);
$("stopBtn").addEventListener("click", () => {
  const controller = state.abortController;
  if (controller) {
    controller.userStopped = true;
    if (controller.fileTaskSession) {
      fetch(`/api/sessions/${encodeURIComponent(controller.fileTaskSession)}/file-task/stop?job_id=${encodeURIComponent(controller.fileTaskJob)}`, { method: "POST" }).catch(() => {});
    }
    controller.abort();
  }
});
$("screenBtn").addEventListener("click", toggleLiveShare);
if ($("liveShareStopBtn")) $("liveShareStopBtn").addEventListener("click", (e) => { e.stopPropagation(); stopLiveShare(); });
$("clearScreenBtn").addEventListener("click", clearPendingScreen);
const voiceFabBtn = $("voiceFab");
if (voiceFabBtn) voiceFabBtn.addEventListener("click", toggleVoiceFab);
$("micBtn").addEventListener("click", toggleMicRecording);

$("voiceToggleBtn").addEventListener("click", () => {
  state.voiceReplyEnabled = !state.voiceReplyEnabled;
  localStorage.setItem("nova_voice_reply", state.voiceReplyEnabled ? "1" : "0");
  if (!state.voiceReplyEnabled) stopPlayback();
  updateVoiceToggleUI();
});

$("chatInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
});
$("chatInput").addEventListener("input", (e) => {
  e.target.style.height = "auto";
  e.target.style.height = Math.min(e.target.scrollHeight, 180) + "px";
});

$("memoryBtn").addEventListener("click", () => toggleDrawer("memoryDrawer"));
$("remindersBtn").addEventListener("click", () => toggleDrawer("remindersDrawer"));
document.querySelectorAll(".close-drawer").forEach((btn) => {
  btn.addEventListener("click", () => $(btn.dataset.target).classList.add("hidden"));
});

$("addMemoryForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const content = $("memContent").value.trim();
  if (!content) return;
  await fetch("/api/memories", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content, category: $("memCategory").value }),
  });
  $("memContent").value = "";
  loadMemories();
});

$("addReminderForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = $("remText").value.trim();
  const mins = parseFloat($("remMinutes").value || "5");
  if (!text) return;
  await fetch("/api/reminders", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, in_minutes: isNaN(mins) ? 5 : mins }),
  });
  $("remText").value = "";
  $("remMinutes").value = "";
  loadReminders();
});

// Settings modal
function fillVoiceSelect(engine, selected) {
  const sel = $("voiceSelect");
  sel.innerHTML = "";
  const defaults = { supertonic: ["F1", "F2", "F4"], kokoro: ["af_heart"], pocket: ["azelma"] };
  const voices = (state.voiceCatalog && state.voiceCatalog[engine]) || defaults[engine] || defaults.supertonic;
  for (const vn of voices) {
    const opt = document.createElement("option");
    opt.value = vn;
    opt.textContent = vn;
    sel.appendChild(opt);
  }
  if (selected && voices.includes(selected)) sel.value = selected;
  const label = $("voiceSelectLabel");
  const engineNames = { supertonic: "Supertonic 3", kokoro: "Kokoro TTS", pocket: "Pocket TTS" };
  if (label) label.textContent = "Voice (" + (engineNames[engine] || "Supertonic 3") + ")";
}

async function openSettings() {
  const [profResp, voiceResp] = await Promise.all([
    fetch("/api/profile"),
    fetch("/api/voice/config"),
  ]);
  const p = await profResp.json();
  const v = await voiceResp.json();

  $("profName").value = p.name || "";
  $("profBirthday").value = p.birthday || "";
  $("profAge").value = p.age || "";
  $("profUserName").value = p.user_name || "";

  state.voiceCatalog = {
    supertonic: Array.isArray(v.supertonic_voices) && v.supertonic_voices.length ? v.supertonic_voices : ["F1", "F2", "F4"],
    pocket: Array.isArray(v.pocket_voices) && v.pocket_voices.length ? v.pocket_voices : ["azelma"],
    kokoro: Array.isArray(v.kokoro_voices) && v.kokoro_voices.length ? v.kokoro_voices : ["af_heart"],
  };
  const engine = ["supertonic", "pocket", "kokoro"].includes(v.tts_engine) ? v.tts_engine : "supertonic";
  $("engineSelect").value = engine;
  fillVoiceSelect(engine, engineVoiceFor(engine, v));
  $("voiceSpeed").value = v.tts_speed ?? 1.0;
  updateVoiceSpeedLabel();
  $("testVoiceError").classList.add("hidden");
  let initialSettingsTab = "profile";
  try { initialSettingsTab = sessionStorage.getItem("nova_settings_tab") || "profile"; } catch (_) {}
  selectSettingsTab(initialSettingsTab);
  if ($("reminderSpeakToggle")) $("reminderSpeakToggle").checked = v.reminder_speak !== false;
  if ($("doneNotifyToggle")) {
    try {
      const nr = await fetch("/api/notifications/settings", { cache: "no-store" });
      if (nr.ok) {
        const nd = await nr.json();
        $("doneNotifyToggle").checked = nd.enabled !== false;
        $("doneNotifyToggle").dataset.initial = String(nd.enabled !== false);
      }
    } catch (_) {}
  }
  if ($("codeRootsInput")) {
    try {
      const cr = await fetch("/api/code/settings", { cache: "no-store" });
      if (cr.ok) {
        const cd = await cr.json();
        $("codeRootsInput").value = (cd.allowed_roots || []).join("\n");
        $("codeRootsInput").dataset.initial = $("codeRootsInput").value;
      }
    } catch (_) {}
  }
  if ($("reminderPopupPosition")) $("reminderPopupPosition").value = v.reminder_popup_position === "top-left" ? "top-left" : "top-right";

  loadMcpStatus();
  loadMonitorOptions();
  loadSavedAccounts();
  $("settingsModal").classList.remove("hidden");
  if (!$("settingsPanel-skills").classList.contains("hidden")) loadSkillsSettings();
  if (!$("settingsPanel-projects").classList.contains("hidden")) loadProjectsSettings();
}

function closeSettings() {
  stopVoicePreview();
  $("settingsModal").classList.add("hidden");
}


function engineVoiceFor(engine, v) {
  if (engine === "kokoro") return v.kokoro_voice || "af_heart";
  if (engine === "pocket") return v.pocket_voice || "azelma";
  return v.supertonic_voice || "F1";
}

let previewAudio = null;
let previewAudioUrl = null;
let previewAbort = null;
let previewSeq = 0;

function setVoicePreviewBusy(busy) {
  const btn = $("testVoiceBtn");
  if (!btn) return;
  btn.disabled = busy;
  $("testVoiceText").textContent = busy ? "Playing..." : "Test Voice";
}

function stopVoicePreview() {
  setVoicePreviewBusy(false);
  previewSeq += 1;
  if (previewAbort) {
    try { previewAbort.abort(); } catch {}
    previewAbort = null;
  }
  if (previewAudio) {
    try { previewAudio.pause(); } catch {}
    previewAudio = null;
  }
  if (previewAudioUrl) {
    URL.revokeObjectURL(previewAudioUrl);
    previewAudioUrl = null;
  }
}

async function previewSelectedVoice() {
  stopPlayback();
  stopVoicePreview();
  const seq = previewSeq;
  const engineSel = $("engineSelect").value;
  const engine = ["supertonic", "pocket", "kokoro"].includes(engineSel) ? engineSel : "supertonic";
  const voice = $("voiceSelect").value;
  const speed = parseFloat($("voiceSpeed").value || "1.0");
  const controller = new AbortController();
  previewAbort = controller;
  setVoicePreviewBusy(true);
  $("testVoiceError").classList.add("hidden");
  try {
    const r = await fetch("/api/voice/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: "Hello, how are you?",
        engine,
        voice,
        speed: isNaN(speed) ? 1.0 : speed,
      }),
      signal: controller.signal,
    });
    if (!r.ok) throw new Error("TTS HTTP " + r.status);
    const blob = await r.blob();
    if (seq !== previewSeq) return;
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    previewAudio = audio;
    previewAudioUrl = url;
    previewAbort = null;
    audio.onended = () => {
      if (previewAudio === audio) stopVoicePreview();
    };
    audio.onerror = () => {
      if (previewAudio === audio) stopVoicePreview();
    };
    await audio.play();
  } catch (err) {
    if (seq !== previewSeq) return;
    stopVoicePreview();
    if (err && err.name === "AbortError") return;
    console.warn("Voice preview failed:", err);
    $("testVoiceError").textContent = "Could not play the voice sample. Try again.";
    $("testVoiceError").classList.remove("hidden");
  }
}

$("engineSelect").addEventListener("change", () => {
  const sel = $("engineSelect").value;
  const engine = ["supertonic", "pocket", "kokoro"].includes(sel) ? sel : "supertonic";
  fillVoiceSelect(engine, engineVoiceFor(engine, state.voice || {}));
  previewSelectedVoice();
});

$("voiceSelect").addEventListener("change", () => {
  previewSelectedVoice();
});

function updateVoiceSpeedLabel() {
  const slider = $("voiceSpeed");
  const value = parseFloat(slider.value || "1.0");
  const text = String(Number(value.toFixed(2)));
  const label = (text.includes(".") ? text : text + ".0") + "x";
  $("voiceSpeedValue").textContent = label;
  slider.setAttribute("aria-valuetext", label);
  slider.style.setProperty("--speed-fill", ((value - 0.5) / 1.5 * 100) + "%");
}
$("voiceSpeed").addEventListener("input", updateVoiceSpeedLabel);
$("testVoiceBtn").addEventListener("click", () => {
  if (!$("testVoiceBtn").disabled) previewSelectedVoice();
});

const settingsTabs = Array.from(document.querySelectorAll("[data-settings-tab]"));
function selectSettingsTab(tab) {
  if (!settingsTabs.some((b) => b.dataset.settingsTab === tab)) tab = "profile";
  for (const b of settingsTabs) {
    const active = b.dataset.settingsTab === tab;
    b.setAttribute("aria-selected", String(active));
    b.tabIndex = active ? 0 : -1;
    const _sp = $("settingsPanel-" + b.dataset.settingsTab); if (_sp) _sp.classList.toggle("hidden", !active);
  }
  $("settingsContent").scrollTop = 0;
  try { sessionStorage.setItem("nova_settings_tab", tab); } catch (_) {}
}
settingsTabs.forEach((b, i) => {
  b.addEventListener("click", () => selectSettingsTab(b.dataset.settingsTab));
  b.addEventListener("keydown", (e) => {
    let next = -1;
    if (e.key === "ArrowRight") next = (i + 1) % settingsTabs.length;
    else if (e.key === "ArrowLeft") next = (i - 1 + settingsTabs.length) % settingsTabs.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = settingsTabs.length - 1;
    if (next < 0) return;
    e.preventDefault();
    selectSettingsTab(settingsTabs[next].dataset.settingsTab);
    settingsTabs[next].focus();
  });
});
$("profileForm").addEventListener("invalid", (e) => {
  const panel = e.target.closest(".settings-panel");
  if (panel && panel.classList.contains("hidden")) {
    selectSettingsTab(panel.id.replace("settingsPanel-", ""));
    e.target.focus();
  }
}, true);

$("settingsBtn").addEventListener("click", openSettings);
$("closeSettingsBtn").addEventListener("click", closeSettings);
$("cancelSettingsBtn").addEventListener("click", closeSettings);
$("settingsModal").addEventListener("click", (e) => {
  if (e.target === $("settingsModal")) closeSettings();
});

$("profileForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (window.saveCareerChanges && !(await window.saveCareerChanges())) return;
  const [pResp, vResp] = await Promise.all([
    fetch("/api/profile", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: $("profName").value,
        birthday: $("profBirthday").value,
        age: $("profAge").value,
        user_name: $("profUserName").value,
      }),
    }),
    fetch("/api/voice/config", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tts_engine: $("engineSelect").value,
        tts_voice: $("voiceSelect").value,
        tts_speed: parseFloat($("voiceSpeed").value || "1.0"),
        reminder_speak: $("reminderSpeakToggle") ? $("reminderSpeakToggle").checked : true,
        reminder_popup_position: $("reminderPopupPosition") ? $("reminderPopupPosition").value : "top-right",
      }),
    }),
  ]);
  const notifyToggle = $("doneNotifyToggle");
  if (notifyToggle && notifyToggle.dataset.initial !== undefined && String(notifyToggle.checked) !== notifyToggle.dataset.initial) {
    const enabled = notifyToggle.checked;
    try {
      const nr = await fetch("/api/notifications/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
      if (!nr.ok) throw new Error("HTTP " + nr.status);
      notifyToggle.dataset.initial = String(enabled);
    } catch (_) {
      alert("Could not save the notification setting. Please try again.");
    }
  }
  const rootsInput = $("codeRootsInput");
  if (rootsInput && rootsInput.dataset.initial !== undefined && rootsInput.value !== rootsInput.dataset.initial) {
    try {
      const rr = await fetch("/api/code/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ allowed_roots: rootsInput.value.split(/\r?\n/).map((x) => x.trim()).filter(Boolean) }),
      });
      if (!rr.ok) {
        const err = await rr.json().catch(() => ({}));
        throw new Error(err.detail || ("HTTP " + rr.status));
      }
      rootsInput.dataset.initial = rootsInput.value;
    } catch (e) {
      alert("Could not save the code tools folders: " + e.message);
    }
  }
  const updated = await pResp.json();
  state.voice = await vResp.json();
  applyProfileUI(updated);
  closeSettings();
});


// Phase 3: Creative MCPs status & controls
function _mcpBadgeText(s) {
  if (s.status === "connected") return "Connected (" + s.tool_count + " tools)";
  if (s.status === "not_installed") return "Not installed";
  if (s.status === "disabled") return "Disabled";
  if (s.status === "error") return "Error";
  if (s.status === "connecting") return "Connecting...";
  return "Disconnected";
}

const openMcpGuides = new Set();
function renderMcpList(servers) {
  const list = $("mcpList");
  if (!list) return;
  list.innerHTML = "";
  if (!Array.isArray(servers) || !servers.length) {
    list.innerHTML = '<div class="mcp-empty">No MCP servers configured.</div>';
    return;
  }
  for (const s of servers) {
    const row = document.createElement("div");
    row.className = "mcp-row";

    const top = document.createElement("div");
    top.className = "mcp-row-top";

    const info = document.createElement("div");
    info.className = "mcp-info";

    const nameEl = document.createElement("span");
    nameEl.className = "mcp-name";
    nameEl.textContent = s.name;

    const badge = document.createElement("span");
    badge.className = "mcp-badge mcp-" + s.status;
    badge.textContent = _mcpBadgeText(s);

    info.appendChild(nameEl);
    info.appendChild(badge);

    const actions = document.createElement("div");
    actions.className = "mcp-actions";

    const toggleLabel = document.createElement("label");
    toggleLabel.className = "mcp-toggle";
    toggleLabel.title = s.enabled ? "Disable server" : "Enable server";
    const toggleInput = document.createElement("input");
    toggleInput.type = "checkbox";
    toggleInput.setAttribute("role", "switch");
    toggleInput.setAttribute("aria-label", "Enable " + s.name);
    toggleInput.checked = Boolean(s.enabled);
    toggleInput.addEventListener("change", async () => {
      toggleInput.disabled = true;
      try {
        await fetch("/api/mcp/" + encodeURIComponent(s.id) + "/toggle", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ enabled: toggleInput.checked }),
        });
      } finally {
        await loadMcpStatus();
      }
    });
    const enabledText = document.createElement("span");
    enabledText.textContent = "Enabled";
    toggleLabel.appendChild(enabledText);
    toggleLabel.appendChild(toggleInput);

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn-ghost btn-xs";
    if (!s.installed || !s.enabled) {
      btn.textContent = "Connect";
      btn.disabled = true;
    } else if (s.connected) {
      btn.textContent = "Disconnect";
      btn.addEventListener("click", async () => {
        btn.disabled = true;
        btn.textContent = "...";
        try {
          await fetch("/api/mcp/" + encodeURIComponent(s.id) + "/disconnect", { method: "POST" });
        } finally {
          await loadMcpStatus();
        }
      });
    } else {
      btn.textContent = "Connect";
      btn.addEventListener("click", async () => {
        btn.disabled = true;
        btn.textContent = "Connecting...";
        badge.className = "mcp-badge mcp-connecting";
        badge.textContent = "Connecting...";
        try {
          await fetch("/api/mcp/" + encodeURIComponent(s.id) + "/connect", { method: "POST" });
        } finally {
          await loadMcpStatus();
        }
      });
    }

    actions.appendChild(toggleLabel);
    actions.appendChild(btn);
    top.appendChild(info);
    top.appendChild(actions);
    row.appendChild(top);

    if (s.last_error) {
      const err = document.createElement("div");
      err.className = "mcp-note mcp-note-error";
      err.textContent = s.last_error;
      row.appendChild(err);
    }
    if (s.note) {
      const guide = document.createElement("details");
      guide.className = "mcp-guide";
      guide.open = openMcpGuides.has(s.id);
      guide.innerHTML = '<summary><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 11v6M12 7.5v.1" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg><span>Setup guide</span><svg class="mcp-guide-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></summary>';
      const sub = document.createElement("div");
      sub.className = "mcp-note";
      sub.textContent = s.note;
      guide.appendChild(sub);
      guide.addEventListener("toggle", () => {
        if (!guide.isConnected) return;
        if (guide.open) openMcpGuides.add(s.id);
        else openMcpGuides.delete(s.id);
      });
      row.appendChild(guide);
    }

    list.appendChild(row);
  }
}

async function loadMcpStatus() {
  const list = $("mcpList");
  if (!list) return;
  try {
    const resp = await fetch("/api/mcp/status");
    const data = await resp.json();
    renderMcpList(data.servers || []);
  } catch (err) {
    list.innerHTML = '<div class="mcp-note mcp-note-error">Failed to load MCP status.</div>';
  }
}

const refreshMcpBtn = $("refreshMcpBtn");
if (refreshMcpBtn) {
  refreshMcpBtn.addEventListener("click", loadMcpStatus);
}


(function () {
  const collapse = $("sidebarCollapseBtn");
  const expand = $("sidebarExpandBtn");
  applySidebarCollapsed(localStorage.getItem("nova_sidebar_collapsed") === "1");
  if (collapse) collapse.addEventListener("click", () => setSidebarCollapsed(true));
  if (expand) expand.addEventListener("click", () => setSidebarCollapsed(false));
})();

// Init
updateVoiceToggleUI();
pollHealth();
loadSessions();
setInterval(pollHealth, 10000);

// Mobile sidebar drawer (<= 768px). No effect on desktop layout.
(function () {
  const menuBtn = $("mobileMenuBtn");
  const backdrop = $("sidebarBackdrop");
  const mobileNew = $("mobileNewChatBtn");
  if (!menuBtn || !backdrop) return;
  const mq = window.matchMedia("(max-width: 768px)");
  function setOpen(open) {
    document.body.classList.toggle("sidebar-open", open);
    menuBtn.setAttribute("aria-expanded", open ? "true" : "false");
  }
  function closeSidebar() { setOpen(false); }
  menuBtn.addEventListener("click", () => {
    setOpen(!document.body.classList.contains("sidebar-open"));
  });
  backdrop.addEventListener("click", closeSidebar);
  $("newChatBtn").addEventListener("click", closeSidebar);
  if (mobileNew) mobileNew.addEventListener("click", () => $("newChatBtn").click());
  $("sessionList").addEventListener("click", (e) => {
    if (!mq.matches) return;
    if (e.target.closest(".session-del")) return;
    if (e.target.closest(".session-item")) closeSidebar();
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeSidebar(); });
  const onChange = () => { if (!mq.matches) closeSidebar(); };
  if (mq.addEventListener) mq.addEventListener("change", onChange); else mq.addListener(onChange);
})();

// Reminder alerts + active countdown pills (reminders-v1)
const reminderUI = {
  pending: [],
  clockOffsetMs: 0,
  alerts: new Map(),
  source: null,
};

function parseLocalIso(s) {
  const t = Date.parse(String(s || "").replace(" ", "T"));
  return isNaN(t) ? null : t;
}

function formatCountdown(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = h ? String(m).padStart(2, "0") : String(m);
  return (h ? h + ":" : "") + mm + ":" + String(s).padStart(2, "0");
}

async function refreshPendingReminders() {
  try {
    const r = await fetch("/api/reminders/pending");
    if (!r.ok) return;
    const data = await r.json();
    const serverNow = parseLocalIso(data.now);
    if (serverNow !== null) reminderUI.clockOffsetMs = serverNow - Date.now();
    reminderUI.pending = Array.isArray(data.pending) ? data.pending : [];
    renderReminderPills();
  } catch (err) {
    console.warn("Reminder refresh failed:", err);
  }
}

function renderReminderPills() {
  const box = $("reminderPills");
  if (!box) return;
  const now = Date.now() + reminderUI.clockOffsetMs;
  const ids = new Set();
  for (const rem of reminderUI.pending) {
    ids.add(String(rem.id));
    let pill = box.querySelector('[data-reminder-id="' + rem.id + '"]');
    if (!pill) {
      pill = document.createElement("div");
      pill.className = "reminder-pill";
      pill.dataset.reminderId = String(rem.id);
      pill.innerHTML = '<span class="reminder-pill-time"></span><span class="reminder-pill-text"></span><button class="reminder-pill-cancel" type="button" title="Cancel reminder" aria-label="Cancel reminder">&times;</button>';
      pill.querySelector(".reminder-pill-text").textContent = rem.text;
      pill.querySelector(".reminder-pill-cancel").addEventListener("click", async () => {
        try {
          await fetch("/api/reminders/" + rem.id, { method: "DELETE" });
        } finally {
          reminderUI.pending = reminderUI.pending.filter((x) => x.id !== rem.id);
          renderReminderPills();
          if (!$("remindersDrawer").classList.contains("hidden")) loadReminders();
        }
      });
      box.appendChild(pill);
    }
    const due = parseLocalIso(rem.due_at);
    pill.querySelector(".reminder-pill-time").textContent = due === null ? "" : formatCountdown(due - now);
    pill.title = rem.text + " at " + String(rem.due_at).replace("T", " ");
  }
  box.querySelectorAll(".reminder-pill").forEach((el) => {
    if (!ids.has(el.dataset.reminderId)) el.remove();
  });
}

function showReminderAlert(rem) {
  const box = $("reminderAlerts");
  if (!box || !rem || rem.delivery === "desktop") return;
  const key = String(rem.id);
  if (reminderUI.alerts.has(key)) return;
  const el = document.createElement("div");
  el.className = "reminder-alert";
  el.dataset.reminderId = key;
  el.setAttribute("role", "alertdialog");
  el.innerHTML = '<div class="reminder-alert-icon" aria-hidden="true">&#9200;</div>' +
    '<div class="reminder-alert-body"><div class="reminder-alert-title">Reminder</div><div class="reminder-alert-text"></div></div>' +
    '<div class="reminder-alert-actions"><button type="button" class="reminder-btn-snooze">Snooze 5m</button><button type="button" class="reminder-btn-dismiss">Dismiss</button></div>';
  el.querySelector(".reminder-alert-text").textContent = rem.text;
  const sub = document.createElement("div");
  sub.className = "reminder-alert-sub";
  if (rem.alert_line && rem.alert_line !== rem.text) sub.textContent = rem.alert_line;
  el.querySelector(".reminder-alert-body").appendChild(sub);
  const remove = () => {
    reminderUI.alerts.delete(key);
    el.remove();
  };
  el.querySelector(".reminder-btn-dismiss").addEventListener("click", async () => {
    try { await fetch("/api/reminders/" + rem.id + "/dismiss", { method: "POST" }); } catch {}
    remove();
    if (!$("remindersDrawer").classList.contains("hidden")) loadReminders();
  });
  el.querySelector(".reminder-btn-snooze").addEventListener("click", async () => {
    try { await fetch("/api/reminders/" + rem.id + "/snooze", { method: "POST" }); } catch {}
    remove();
    refreshPendingReminders();
    if (!$("remindersDrawer").classList.contains("hidden")) loadReminders();
  });
  reminderUI.alerts.set(key, el);
  box.appendChild(el);
}

async function syncReminderAlerts() {
  try {
    const r = await fetch("/api/reminders/alerts");
    if (!r.ok) return;
    const data = await r.json();
    const alerts = Array.isArray(data.alerts) ? data.alerts : [];
    const live = new Set(alerts.map((a) => String(a.id)));
    for (const a of alerts) {
      showReminderAlert(a);
      const el = reminderUI.alerts.get(String(a.id));
      const sub = el && el.querySelector(".reminder-alert-sub");
      if (sub && a.alert_line && a.alert_line !== a.text && sub.textContent !== a.alert_line) sub.textContent = a.alert_line;
    }
    for (const [key, el] of Array.from(reminderUI.alerts.entries())) {
      if (!live.has(key)) {
        reminderUI.alerts.delete(key);
        el.remove();
      }
    }
  } catch (err) {
    console.warn("Reminder alert sync failed:", err);
  }
}

function connectReminderEvents() {
  if (!window.EventSource) return;
  try {
    const es = new EventSource("/api/reminders/events");
    reminderUI.source = es;
    es.onmessage = (e) => {
      let ev = null;
      try { ev = JSON.parse(e.data); } catch { return; }
      if (!ev) return;
      if (ev.type === "fired" && ev.reminder) showReminderAlert(ev.reminder);
      if (ev.type === "line") {
        const el = reminderUI.alerts.get(String(ev.id));
        const sub = el && el.querySelector(".reminder-alert-sub");
        if (sub && ev.line) sub.textContent = ev.line;
      }
      if (ev.type === "hello") {
        syncReminderAlerts();
        refreshPendingReminders();
        return;
      }
      refreshPendingReminders();
      if (ev.type === "dismissed" || ev.type === "snoozed") syncReminderAlerts();
      if (!$("remindersDrawer").classList.contains("hidden")) loadReminders();
    };
    es.onerror = () => {
      // EventSource reconnects on its own; resync state in case an event was missed.
      setTimeout(() => { syncReminderAlerts(); refreshPendingReminders(); }, 3000);
    };
  } catch (err) {
    console.warn("Reminder event stream failed:", err);
  }
}

syncReminderAlerts();
refreshPendingReminders();
if (window.NovaPhone && window.NovaPhone.ready) window.NovaPhone.ready.then(connectReminderEvents);
else connectReminderEvents();
setInterval(renderReminderPills, 1000);
setInterval(refreshPendingReminders, 3000);
setInterval(syncReminderAlerts, 10000);

// Keep long-running Shin Ryujin windows current without discarding drafts.
(() => {
  const current = document.querySelector('meta[name="nova-ui-version"]')?.content;
  if (!current) return;
  let checking = false;
  async function checkUIVersion() {
    if (checking) return;
    checking = true;
    try {
      const r = await fetch("/api/ui-version", { cache: "no-store" });
      if (!r.ok) return;
      const data = await r.json();
      if (!data.version || data.version === current) return;
      const input = $("chatInput");
      if (state.dictation || state.recording || state.streaming || state.pendingScreen ||
          state.currentAudio || (input && input.value) ||
          document.querySelector(".drawer:not(.hidden), .modal-backdrop:not(.hidden)") ||
          document.querySelector(".typing")) return;
      location.reload();
    } catch (_) {
      // Shin Ryujin may be restarting; try again later.
    } finally {
      checking = false;
    }
  }
  setInterval(checkUIVersion, 15000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) checkUIVersion();
  });
  window.addEventListener("focus", checkUIVersion);
})();


// ---- Live Screen Share ----
const liveShare = {
  on: false,
  clientId: sessionStorage.getItem("nova_live_client") || "",
  timer: null,
  monitor: localStorage.getItem("nova_screen_monitor") || "follow",
};
if (!liveShare.clientId) {
  liveShare.clientId = "c" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  sessionStorage.setItem("nova_live_client", liveShare.clientId);
}

function renderLiveShareUI() {
  const btn = $("screenBtn");
  const badge = $("liveShareBadge");
  if (!btn || !badge) return;
  btn.classList.toggle("live-on", liveShare.on);
  btn.setAttribute("aria-pressed", liveShare.on ? "true" : "false");
  btn.setAttribute("aria-label", liveShare.on ? "Stop live screen sharing" : "Share your screen live");
  btn.title = liveShare.on ? "Stop live screen sharing" : "Start live screen sharing";
  badge.classList.toggle("hidden", !liveShare.on);
}

async function livePost(path, body) {
  const r = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    keepalive: true,
  });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}

async function startLiveShare() {
  try {
    await livePost("/api/screen/live/start", { client_id: liveShare.clientId, monitor: liveShare.monitor });
  } catch (err) {
    alert("Couldn't start screen sharing: " + err.message);
    return;
  }
  liveShare.on = true;
  sessionStorage.setItem("nova_live_on", "1");
  renderLiveShareUI();
  if (liveShare.timer) clearInterval(liveShare.timer);
  liveShare.timer = setInterval(liveHeartbeat, 3000);
}

async function stopLiveShare() {
  liveShare.on = false;
  sessionStorage.removeItem("nova_live_on");
  renderLiveShareUI();
  if (liveShare.timer) { clearInterval(liveShare.timer); liveShare.timer = null; }
  try { await livePost("/api/screen/live/stop", { client_id: liveShare.clientId }); } catch (_) {}
}

function toggleLiveShare() {
  if (liveShare.on) stopLiveShare();
  else startLiveShare();
}

async function liveHeartbeat() {
  if (!liveShare.on) return;
  try {
    await livePost("/api/screen/live/heartbeat", { client_id: liveShare.clientId, monitor: liveShare.monitor });
  } catch (_) {}
}

window.addEventListener("pagehide", () => {
  if (!liveShare.on) return;
  try {
    navigator.sendBeacon("/api/screen/live/stop", new Blob([JSON.stringify({ client_id: liveShare.clientId })], { type: "application/json" }));
  } catch (_) {}
});

async function loadMonitorOptions() {
  const sel = $("screenMonitorSelect");
  if (!sel) return;
  try {
    const r = await fetch("/api/screen/monitors");
    const data = await r.json();
    sel.innerHTML = "";
    const follow = document.createElement("option");
    follow.value = "follow";
    follow.textContent = "Follow active window";
    sel.appendChild(follow);
    for (const m of data.monitors || []) {
      const o = document.createElement("option");
      o.value = String(m.index);
      o.textContent = "Monitor " + m.index + " (" + m.width + "x" + m.height + (m.primary ? ", primary" : "") + ")";
      sel.appendChild(o);
    }
    sel.value = liveShare.monitor;
    if (sel.selectedIndex < 0) sel.value = "follow";
  } catch (_) {}
}

if ($("screenMonitorSelect")) {
  $("screenMonitorSelect").addEventListener("change", () => {
    liveShare.monitor = $("screenMonitorSelect").value || "follow";
    localStorage.setItem("nova_screen_monitor", liveShare.monitor);
    if (liveShare.on) liveHeartbeat();
  });
}

function addRetryButton(wrap, payload) {
  if (!wrap || wrap.querySelector(".retry-btn")) return;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "retry-btn";
  btn.textContent = "Retry";
  btn.addEventListener("click", () => {
    if (state.streaming) return;
    wrap.remove();
    if (payload.fileTaskSid && state.sessionId === payload.fileTaskSid) {
      sendMessage({ resumeFileTask: true, regenerate: true, text: payload.text, userNode: payload.userNode });
      return;
    }
    if (payload.regenerate) {
      sendMessage({ regenerate: true, text: payload.text, userNode: payload.userNode });
      return;
    }
    const input = $("chatInput");
    input.value = payload.text || "";
    if (payload.screenCtx) state.pendingScreen = payload.screenCtx;
    if (payload.attachCtx) {
      state.pendingAttachment = payload.attachCtx;
      renderPendingAttachments();
    }
    sendMessage();
  });
  wrap.appendChild(btn);
}

// Resume live sharing after a reload of the same open page (sessionStorage clears when the page closes).
if (sessionStorage.getItem("nova_live_on") === "1") {
  startLiveShare();
} else {
  renderLiveShareUI();
}

function appendUserScreenPill(wrap, url, live) {
  if (!wrap || wrap.querySelector(".user-screen-pills")) return;
  const pills = document.createElement("div");
  pills.className = "verified-images verified-images-screen user-screen-pills";
  const card = document.createElement("details");
  card.className = "verified-image cached-screen-card" + (live ? " live-screen-card" : "");
  const label = document.createElement("summary");
  label.className = "verified-image-label";
  label.textContent = live ? "Live screen \u00b7 updated just now" : "Screen capture";
  const link = document.createElement("a");
  link.className = "chat-img-link";
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener";
  const img = document.createElement("img");
  img.className = "chat-img";
  img.src = url;
  img.alt = live ? "Live screen" : "Screen capture";
  img.loading = "lazy";
  link.appendChild(img);
  card.appendChild(label);
  card.appendChild(link);
  pills.appendChild(card);
  wrap.appendChild(pills);
}

// Center the title within the chat pane and keep it clear of header controls.
(() => {
  const bar = document.querySelector(".topbar");
  const brand = bar && bar.querySelector(".brand");
  if (!brand) return;
  const actions = bar.querySelector(".topbar-actions");
  const leftControls = [$("mobileMenuBtn"), $("sidebarExpandBtn")];
  let pending = false;
  const visible = (el) => !!el && el.getClientRects().length > 0;

  function measure() {
    const rect = bar.getBoundingClientRect();
    const cs = getComputedStyle(bar);
    const stacked = bar.classList.contains("topbar-stacked");
    let left = rect.left + parseFloat(cs.paddingLeft);
    let right = rect.right - parseFloat(cs.paddingRight);
    for (const el of leftControls) {
      if (visible(el)) left = Math.max(left, el.getBoundingClientRect().right + 8);
    }
    const rightControls = [actions];
    for (const el of rightControls) {
      if (visible(el)) right = Math.min(right, el.getBoundingClientRect().left - 8);
    }
    const center = (rect.left + rect.right) / 2;
    return { rect, cs, stacked, left, right, center, symmetric: Math.max(0, 2 * Math.min(center - left, right - center)) };
  }

  function layout() {
    pending = false;
    const mobile = window.matchMedia("(max-width: 768px)").matches;
    bar.classList.toggle("topbar-stacked", mobile);
    bar.classList.remove("topbar-dense");
    brand.classList.remove("brand-compact");
    brand.style.maxWidth = "none";
    let width = brand.getBoundingClientRect().width;
    let a = measure();
    if (!mobile && width > a.symmetric) {
      bar.classList.add("topbar-dense");
      a = measure();
    }
    if (width > a.symmetric) {
      brand.classList.add("brand-compact");
      width = brand.getBoundingClientRect().width;
    }
    if (!mobile && width > a.symmetric && a.symmetric < Math.min(width, 110)) {
      bar.classList.add("topbar-stacked");
      bar.classList.remove("topbar-dense");
      a = measure();
      brand.classList.remove("brand-compact");
      width = brand.getBoundingClientRect().width;
      if (width > a.symmetric) {
        brand.classList.add("brand-compact");
        width = brand.getBoundingClientRect().width;
      }
    }
    let x = a.center;
    let available = a.symmetric;
    if (width > a.symmetric && a.symmetric < Math.min(width, 90)) {
      available = Math.max(0, a.right - a.left);
      const used = Math.min(width, available);
      x = Math.max(a.left + used / 2, Math.min(a.center, a.right - used / 2));
    }
    brand.style.maxWidth = Math.floor(available) + "px";
    brand.style.left = (x - a.rect.left - bar.clientLeft) + "px";
    const y = a.stacked
      ? parseFloat(a.cs.paddingTop) + 20
      : (a.rect.height - bar.clientTop - (parseFloat(a.cs.borderBottomWidth) || 0)) / 2;
    brand.style.top = y + "px";
  }

  function schedule() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(layout);
  }
  const resize = new ResizeObserver(schedule);
  resize.observe(bar);
  resize.observe(actions);
  new MutationObserver(schedule).observe(brand, { childList: true, characterData: true, subtree: true });
  new MutationObserver(schedule).observe(actions, { childList: true, characterData: true, subtree: true });
  for (const el of leftControls) {
    new MutationObserver(schedule).observe(el, { attributes: true, attributeFilter: ["class"] });
  }
  window.addEventListener("resize", schedule);
  layout();
})();


// ---- Completion notifications ----
let doneUnread = 0;
let doneUnreadItems = [];

function applyDoneBadge() {
  const base = (state.profile && state.profile.name) || "Shin Ryujin";
  const title = doneUnread > 0 ? "(" + doneUnread + ") " + base : (document.title.replace(/^\(\d+\)\s+/, "") || base);
  if (document.title !== title) document.title = title;
  let badge = $("doneUnreadBadge");
  if (!badge && doneUnread > 0) {
    badge = document.createElement("button");
    badge.type = "button";
    badge.id = "doneUnreadBadge";
    badge.className = "done-unread-badge";
    badge.addEventListener("click", async () => {
        const latest = doneUnreadItems[doneUnreadItems.length - 1];
        if (latest && latest.session_id && !state.streaming) await selectSession(latest.session_id);
        reportDoneFocus();
        syncDoneNotifications();
      });
    document.body.appendChild(badge);
  }
  if (badge) {
    badge.hidden = doneUnread === 0;
    badge.textContent = doneUnread === 1 ? "1 new reply" : doneUnread + " new replies";
  }
}

const doneClientId = "n" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

function reportDoneFocus() {
  const visible = document.visibilityState === "visible" && !document.hidden;
  return fetch("/api/notifications/focus", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: doneClientId,
      visible,
      focused: visible && document.hasFocus(),
      standalone: window.matchMedia("(display-mode: standalone)").matches,
    }),
    keepalive: true,
  }).catch(() => {});
}

let doneSyncing = false;
async function syncDoneNotifications() {
  if (doneSyncing) return;
  doneSyncing = true;
  try {
    const r = await fetch("/api/notifications/state", { cache: "no-store" });
    if (!r.ok) return;
    let data = await r.json();
    let items = Array.isArray(data.unread_items) ? data.unread_items : [];
    // Clear only the replies for the chat that is actually open and visible.
    if (state.sessionId && !state.streaming && document.visibilityState === "visible" &&
        doneViewedSession === state.sessionId &&
        (!$("callOverlay") || $("callOverlay").classList.contains("hidden"))) {
      const viewed = items.filter((item) => item.session_id === state.sessionId);
      if (viewed.length) {
        const read = await fetch("/api/notifications/read", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ session_id: state.sessionId, ids: viewed.map((item) => item.id) }),
        });
        if (read.ok) {
          data = await read.json();
          items = Array.isArray(data.unread_items) ? data.unread_items : [];
        }
      }
    }
    doneUnreadItems = items;
    const unread = Number(data.unread || 0);
    if (unread !== doneUnread) {
      doneUnread = unread;
      applyDoneBadge();
    }
    const nav = data.navigation;
    if (nav && !state.streaming && !state.dictation) {
      await fetch("/api/notifications/ack", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nonce: nav.nonce }),
      });
      if (nav.session_id) {
        if ($("settingsModal") && !$("settingsModal").classList.contains("hidden")) closeSettings();
        await selectSession(nav.session_id);
        const feed = $("chatFeed");
        if (feed) feed.scrollTop = feed.scrollHeight;
      }
      reportDoneFocus();
    }
  } catch (_) {
    // Shin Ryujin may be restarting.
  } finally {
    doneSyncing = false;
  }
}

window.addEventListener("focus", () => reportDoneFocus());
window.addEventListener("blur", () => reportDoneFocus());
document.addEventListener("visibilitychange", () => {
  reportDoneFocus();
  if (!document.hidden) syncDoneNotifications();
});
window.addEventListener("pagehide", () => {
  fetch("/api/notifications/focus", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: doneClientId, closed: true }),
    keepalive: true,
  }).catch(() => {});
});
reportDoneFocus();
syncDoneNotifications();
setInterval(reportDoneFocus, 15000);
setInterval(syncDoneNotifications, 1000);


async function loadSavedAccounts() {
  const listEl = $("acctList");
  if (!listEl) return;
  try {
    const resp = await fetch("/api/accounts");
    const data = await resp.json();
    const accts = Array.isArray(data.accounts) ? data.accounts : [];
    if (!accts.length) {
      listEl.innerHTML = '<div class="mcp-empty">No saved logins yet.</div>';
      return;
    }
    listEl.innerHTML = "";
    for (const a of accts) {
      const row = document.createElement("div");
      row.className = "mcp-item";
      row.style.display = "flex";
      row.style.justifyContent = "space-between";
      row.style.alignItems = "center";
      row.style.padding = "6px 8px";
      const left = document.createElement("div");
      const strong = document.createElement("strong");
      strong.textContent = a.label || a.site;
      const meta = document.createElement("span");
      meta.className = "mcp-note";
      meta.style.marginLeft = "8px";
      meta.textContent = a.username + (a.auto_created ? " · auto-created" : "") + (a.created_at ? " · " + a.created_at : "") + (a.has_password ? " · password saved" : "");
      left.appendChild(strong);
      left.appendChild(meta);
      const del = document.createElement("button");
      del.type = "button";
      del.className = "btn-ghost btn-xs";
      del.textContent = "Remove";
      del.addEventListener("click", async () => {
        await fetch("/api/accounts/" + encodeURIComponent(a.site), { method: "DELETE" });
        loadSavedAccounts();
      });
      row.appendChild(left);
      row.appendChild(del);
      listEl.appendChild(row);
    }
  } catch (_) {
    listEl.innerHTML = '<div class="mcp-empty">Could not load saved logins.</div>';
  }
}

if ($("saveAccountBtn")) {
  $("saveAccountBtn").addEventListener("click", async () => {
    const site = ($("acctSite")?.value || "").trim();
    const username = ($("acctUser")?.value || "").trim();
    const password = $("acctPass")?.value || "";
    const st = $("acctStatus");
    if (!site || !username || !password) {
      if (st) { st.textContent = "Enter site, username, and password."; st.classList.remove("hidden"); }
      return;
    }
    try {
      const resp = await fetch("/api/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ site, username, password }),
      });
      if (!resp.ok) throw new Error("Save failed");
      if ($("acctPass")) $("acctPass").value = "";
      if (st) { st.textContent = "Saved to Windows Credential Manager."; st.classList.remove("hidden"); }
      loadSavedAccounts();
    } catch (_) {
      if (st) { st.textContent = "Could not save login."; st.classList.remove("hidden"); }
    }
  });
}


// --- Code tools: diff-before-apply cards ---
function renderCodeCards(wrap, toolEvents) {
  if (!wrap) return;
  wrap.querySelectorAll(".code-diff-card").forEach((c) => c.remove());
  const pend = (toolEvents || []).filter((e) => e && e.code_pending && e.code_pending.pending_id);
  for (const e of pend) wrap.appendChild(buildCodeCard(e.code_pending));
}

function buildCodeCard(p) {
  const card = document.createElement("div");
  card.className = "code-diff-card";
  card.dataset.pendingId = p.pending_id;
  const title = document.createElement("div");
  title.className = "code-diff-title";
  const labels = { edit: "Proposed edit", create: "New file preview", delete: "Delete confirmation", move: "Proposed move", command: "Command confirmation", gift_edit: "Proposed gift app change" };
  title.textContent = (labels[p.kind] || "Proposed change") + ": " + (p.kind === "move" ? p.path + " -> " + p.dest : (p.kind === "command" ? p.command : p.path));
  card.appendChild(title);
  if (p.encoding) {
    const meta = document.createElement("div");
    meta.className = "code-diff-meta";
    meta.textContent = p.encoding;
    card.appendChild(meta);
  }
  const pre = document.createElement("pre");
  pre.className = "code-diff-body";
  const lines = String(p.diff || "").split("\n");
  for (const line of lines) {
    const span = document.createElement("span");
    span.className = "code-diff-line" + (p.kind === "edit" ? (line.startsWith("+") && !line.startsWith("+++") ? " add" : line.startsWith("-") && !line.startsWith("---") ? " del" : line.startsWith("@@") ? " hunk" : "") : "");
    span.textContent = line + "\n";
    pre.appendChild(span);
  }
  card.appendChild(pre);
  const actions = document.createElement("div");
  actions.className = "code-diff-actions";
  const status = document.createElement("span");
  status.className = "code-diff-status";
  const applyBtn = document.createElement("button");
  applyBtn.type = "button";
  applyBtn.className = "btn-primary code-apply-btn";
  applyBtn.textContent = p.kind === "delete" ? "Delete" : (p.kind === "gift_edit" ? "Approve" : "Apply");
  const rejectBtn = document.createElement("button");
  rejectBtn.type = "button";
  rejectBtn.className = "btn-ghost code-reject-btn";
  rejectBtn.textContent = p.kind === "delete" ? "Keep" : "Reject";
  actions.appendChild(applyBtn);
  actions.appendChild(rejectBtn);
  actions.appendChild(status);
  card.appendChild(actions);

  function setState(st, msg) {
    p.status = st;
    card.dataset.status = st;
    const done = st !== "pending";
    applyBtn.disabled = done;
    rejectBtn.disabled = done;
    if (done) { applyBtn.classList.add("hidden"); rejectBtn.classList.add("hidden"); }
    status.textContent = msg || (st === "pending" ? "" : st.charAt(0).toUpperCase() + st.slice(1));
  }
  setState(p.status || "pending");
  if ((p.status || "pending") === "pending") {
    fetch("/api/code/pending/" + encodeURIComponent(p.pending_id), { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d && d.status && d.status !== "pending") setState(d.status); })
      .catch(() => {});
  }

  async function decide(action) {
    applyBtn.disabled = true;
    rejectBtn.disabled = true;
    status.textContent = action === "apply" ? "Applying..." : "Rejecting...";
    try {
      const r = await fetch("/api/code/pending/" + encodeURIComponent(p.pending_id) + "/" + action, { method: "POST" });
      const d = await r.json().catch(() => ({}));
      setState(d.status || (r.ok ? (action === "apply" ? "applied" : "rejected") : "pending"), d.message ? "" : undefined);
      if (d.message) {
        const feed = $("chatFeed") || card.parentNode.parentNode;
        const node = appendMessage("assistant", d.message, d.tool_events || []);
        if (node && node.wrap) { /* appended by appendMessage */ }
        scrollToBottom();
      }
    } catch (e) {
      applyBtn.disabled = false;
      rejectBtn.disabled = false;
      status.textContent = "Failed: " + e.message;
    }
  }
  applyBtn.addEventListener("click", () => decide("apply"));
  rejectBtn.addEventListener("click", () => decide("reject"));
  return card;
}


// Web tools settings
let webSettingsInitial = null;
let webSettingsQueue = Promise.resolve(true);

function renderWebSettings(data, usageOnly = false) {
  for (const [id, p] of Object.entries(data.providers)) {
    const usage = $("web-usage-" + id);
    if (usage) usage.textContent = id === "firecrawl"
      ? p.credits + " credits used · " + p.calls + " calls this month"
      : p.calls + " calls this month";
    if (usageOnly) continue;
    $("web-cap-" + id).value = String(p.cap);
    const key = $("web-key-" + id);
    if (key) {
      key.value = "";
      key.placeholder = p.key_set ? "•••••••• Saved — enter a new key to replace" : "Not set (optional)";
    }
    const remove = document.querySelector('[data-web-remove="' + id + '"]');
    if (remove) remove.hidden = !p.key_set;
  }
  $("webMonth").textContent = "Usage for " + data.month + ". Resets on " + data.resets_on + ". Cached results do not use calls.";
  if (!usageOnly) {
    $("webCacheTtl").value = String(data.cache_ttl_hours);
    webSettingsInitial = JSON.parse(JSON.stringify(data));
  }
}

async function loadWebSettings(force = false) {
  try {
    const r = await fetch("/api/web-tools/settings", { cache: "no-store" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const data = await r.json();
    if (!force && webSettingsInitial && webSettingsChanges().dirty) {
      renderWebSettings(data, true);
      return;
    }
    // Avoid discarding typing that began while the initial request was loading.
    const typed = {};
    document.querySelectorAll('#settingsPanel-web input[type="password"]').forEach((i) => { if (i.value) typed[i.id] = i.value; });
    renderWebSettings(data);
    for (const [id, value] of Object.entries(typed)) $(id).value = value;
    $("webStatus").textContent = "";
  } catch (e) {
    $("webStatus").textContent = "Could not load Web tools: " + e.message;
  }
}

function webSettingsChanges() {
  const out = { body: {}, dirty: false, error: "" };
  if (!webSettingsInitial) return out;
  const caps = {}, keys = {};
  for (const [id, p] of Object.entries(webSettingsInitial.providers)) {
    const raw = $("web-cap-" + id).value.trim();
    const value = Number(raw);
    if (!raw || !Number.isInteger(value) || value < 0 || value > 1000000) {
      out.error = "Monthly caps must be whole numbers from 0 to 1,000,000.";
      out.dirty = true;
    } else if (value !== p.cap) caps[id] = value;
    const key = $("web-key-" + id);
    if (key && key.value.trim()) keys[id] = key.value.trim();
  }
  const ttlRaw = $("webCacheTtl").value.trim();
  const ttl = Number(ttlRaw);
  if (!ttlRaw || !Number.isFinite(ttl) || ttl < 6 || ttl > 24) {
    out.error = "Cache duration must be between 6 and 24 hours.";
    out.dirty = true;
  } else if (ttl !== webSettingsInitial.cache_ttl_hours) out.body.cache_ttl_hours = ttl;
  if (Object.keys(caps).length) out.body.monthly_caps = caps;
  if (Object.keys(keys).length) out.body.keys = keys;
  out.dirty = out.dirty || Object.keys(out.body).length > 0;
  return out;
}

async function putWebSettings(body, message) {
  const r = await fetch("/api/web-tools/settings", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(typeof data.detail === "string" ? data.detail : "HTTP " + r.status);
  renderWebSettings(data);
  $("webStatus").textContent = message;
}

function saveWebSettings() {
  const task = async () => {
    const changes = webSettingsChanges();
    if (!changes.dirty) return true;
    try {
      if (changes.error) throw new Error(changes.error);
      await putWebSettings(changes.body, "Web tools saved.");
      return true;
    } catch (e) {
      $("webStatus").textContent = e.message;
      selectSettingsTab("web");
      return false;
    }
  };
  webSettingsQueue = webSettingsQueue.then(task, task);
  return webSettingsQueue;
}

$("webSaveBtn").addEventListener("click", () => saveWebSettings());
document.querySelectorAll("[data-web-remove]").forEach((button) => {
  button.addEventListener("click", async () => {
    const id = button.dataset.webRemove;
    const pending = {};
    document.querySelectorAll("#settingsPanel-web input").forEach((i) => {
      if (i.type !== "password" || (i.id !== "web-key-" + id && i.value)) pending[i.id] = i.value;
    });
    try {
      await putWebSettings({ keys: { [id]: null } }, "Key removed.");
      for (const [k, v] of Object.entries(pending)) $(k).value = v;
    } catch (e) {
      $("webStatus").textContent = "Could not remove key: " + e.message;
    }
  });
});
$("settingsPanel-web").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.target.matches("input")) {
    e.preventDefault();
    saveWebSettings();
  }
});
const originalOpenWebSettings = openSettings;
openSettings = async function (...args) {
  const result = await originalOpenWebSettings(...args);
  loadWebSettings(true);
  return result;
};
const originalCloseWebSettings = closeSettings;
closeSettings = function (...args) {
  document.querySelectorAll('#settingsPanel-web input[type="password"]').forEach((i) => { i.value = ""; });
  webSettingsInitial = null;
  return originalCloseWebSettings(...args);
};
const originalSelectWebSettings = selectSettingsTab;
selectSettingsTab = function (tab, ...args) {
  const result = originalSelectWebSettings(tab, ...args);
  if (tab === "web" && !$("settingsModal").classList.contains("hidden")) loadWebSettings(false);
  if (tab === "skills" && !$("settingsModal").classList.contains("hidden")) loadSkillsSettings();
  if (tab === "projects" && !$("settingsModal").classList.contains("hidden")) loadProjectsSettings();
  return result;
};
$("profileForm").addEventListener("submit", async (e) => {
  if (!webSettingsInitial || !webSettingsChanges().dirty) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (await saveWebSettings()) $("profileForm").requestSubmit();
}, true);


// --- Supervised PC Control: confirmation cards ---
function renderPcCards(wrap, toolEvents) {
  if (!wrap) return;
  wrap.querySelectorAll(".pc-confirm-card").forEach((c) => c.remove());
  const pend = (toolEvents || []).filter((e) => e && e.pc_pending && e.pc_pending.pending_id);
  for (const e of pend) wrap.appendChild(buildPcCard(e.pc_pending));
}

function buildPcCard(p) {
  const card = document.createElement("div");
  card.className = "code-diff-card pc-confirm-card";
  card.dataset.pendingId = p.pending_id;
  const title = document.createElement("div");
  title.className = "code-diff-title";
  title.textContent = p.title || "PC Control Confirmation";
  card.appendChild(title);
  const meta = document.createElement("div");
  meta.className = "code-diff-meta";
  meta.textContent = p.summary || "";
  card.appendChild(meta);
  const pre = document.createElement("pre");
  pre.className = "code-diff-body";
  pre.textContent = p.details || "";
  card.appendChild(pre);
  const actions = document.createElement("div");
  actions.className = "code-diff-actions";
  const status = document.createElement("span");
  status.className = "code-diff-status";
  const approveBtn = document.createElement("button");
  approveBtn.type = "button";
  approveBtn.className = "btn-primary";
  approveBtn.textContent = "Approve";
  const rejectBtn = document.createElement("button");
  rejectBtn.type = "button";
  rejectBtn.className = "btn-ghost";
  rejectBtn.textContent = "Reject";
  actions.appendChild(approveBtn);
  actions.appendChild(rejectBtn);
  actions.appendChild(status);
  card.appendChild(actions);

  function setState(st, msg) {
    p.status = st;
    card.dataset.status = st;
    const done = st !== "pending";
    approveBtn.disabled = done;
    rejectBtn.disabled = done;
    if (done) { approveBtn.classList.add("hidden"); rejectBtn.classList.add("hidden"); }
    status.textContent = msg || (st === "pending" ? "" : st.charAt(0).toUpperCase() + st.slice(1));
  }
  setState(p.status || "pending");
  if ((p.status || "pending") === "pending") {
    fetch("/api/pc/pending/" + encodeURIComponent(p.pending_id), { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d && d.status && d.status !== "pending") setState(d.status); })
      .catch(() => {});
  }

  async function decide(action) {
    approveBtn.disabled = true;
    rejectBtn.disabled = true;
    status.textContent = action === "approve" ? "Running approved action..." : "Rejecting...";
    try {
      const r = await fetch("/api/pc/pending/" + encodeURIComponent(p.pending_id) + "/" + action, { method: "POST" });
      const d = await r.json().catch(() => ({}));
      setState(d.status || (r.ok ? (action === "approve" ? "approved" : "rejected") : "pending"), d.message ? "" : undefined);
      if (d.message) {
        appendMessage("assistant", d.message, d.tool_events || []);
        scrollToBottom();
      }
    } catch (e) {
      approveBtn.disabled = false;
      rejectBtn.disabled = false;
      status.textContent = "Failed: " + e.message;
    }
  }
  approveBtn.addEventListener("click", () => decide("approve"));
  rejectBtn.addEventListener("click", () => decide("reject"));
  return card;
}

// --- Settings: Approve-First Learned Skills ---
let skillsLoadSeq = 0;
async function loadSkillsSettings(message = "") {
  const draftEl = $("skillsDraftList");
  const appEl = $("skillsApprovedList");
  const stEl = $("skillsStatus");
  if (!draftEl || !appEl) return;
  const seq = ++skillsLoadSeq;
  try {
    const r = await fetch("/api/skills", { cache: "no-store" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const data = await r.json();
    if (seq !== skillsLoadSeq) return;
    renderSkillList(draftEl, data.drafts || [], true);
    renderSkillList(appEl, data.approved || [], false);
    if (stEl) stEl.textContent = message;
  } catch (e) {
    if (seq !== skillsLoadSeq) return;
    draftEl.innerHTML = "";
    appEl.innerHTML = "";
    if (stEl) stEl.textContent = (message ? message + " " : "") + "Could not load skills: " + e.message;
  }
}

function renderSkillList(container, items, isDraft) {
  container.innerHTML = "";
  if (!items.length) {
    const empty = document.createElement("div");
    empty.className = "mcp-empty";
    empty.textContent = isDraft
      ? "No draft skills yet. When Shin Ryujin learns a new skill, it shows up here for your approval."
      : "No approved skills yet. Skills you approve will appear here.";
    container.appendChild(empty);
    return;
  }
  const make = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = String(text);
    return el;
  };
  const asText = (v) => typeof v === "string" ? v : JSON.stringify(v, null, 2);
  for (const sk of items) {
    const title = sk.name || "Untitled skill";
    const row = make("div", "mcp-row skill-item");
    row.dataset.skillId = sk.id || "";
    const details = make("details", "skill-details");
    const summary = make("summary", "skill-summary");
    summary.appendChild(make("div", "mcp-name", title));
    const desc = String(sk.description || "").trim();
    const shortDesc = desc.length > 180 ? desc.slice(0, 177).trimEnd() + "..." : desc;
    summary.appendChild(make("div", "skill-item-desc", shortDesc || "No description."));
    const created = sk.created_at ? new Date(sk.created_at) : null;
    const dateText = created && !isNaN(created.getTime())
      ? created.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
      : "unknown";
    summary.appendChild(make("div", "mcp-note", "Created " + dateText));
    details.appendChild(summary);

    const content = make("div", "skill-content");
    if (desc.length > 180) content.appendChild(make("div", "skill-item-desc", desc));
    const steps = Array.isArray(sk.steps) ? sk.steps : [];
    if (steps.length) {
      content.appendChild(make("div", "mcp-title", "Steps"));
      const list = make("ol", "skill-steps");
      for (const step of steps) {
        let text;
        if (step && typeof step === "object" && !Array.isArray(step) && step.action) {
          const rest = Object.entries(step).filter(([k]) => k !== "action").map(([k, v]) =>
            k.replace(/_/g, " ") + ": " + (v !== null && typeof v === "object" ? (Array.isArray(v) ? v.map(x => typeof x === "object" ? JSON.stringify(x) : String(x)).join(", ") : JSON.stringify(v)) : String(v)));
          text = String(step.action).replace(/_/g, " ") + (rest.length ? " — " + rest.join("; ") : "");
        } else {
          text = asText(step);
        }
        list.appendChild(make("li", "", text));
      }
      content.appendChild(list);
    } else if (sk.content || (typeof sk.steps === "string" && sk.steps)) {
      content.appendChild(make("pre", "skill-content-text", asText(sk.content || sk.steps)));
    } else {
      content.appendChild(make("div", "mcp-note", "This skill has no saved steps."));
    }
    if (Array.isArray(sk.trigger_phrases) && sk.trigger_phrases.length) {
      content.appendChild(make("div", "skill-item-triggers", "Triggers: " + sk.trigger_phrases.join(", ")));
    }
    if (Array.isArray(sk.parameters) && sk.parameters.length) {
      content.appendChild(make("div", "skill-item-triggers", "Parameters: " + sk.parameters.map(p =>
        p && typeof p === "object" ? [p.name, p.description].filter(Boolean).join(": ") || JSON.stringify(p) : String(p)).join("; ")));
    }
    details.appendChild(content);
    row.appendChild(details);

    const btns = make("div", "skill-item-actions");
    async function act(approve) {
      if (!approve && !confirm('Delete skill "' + title + '"? This cannot be undone.')) return;
      btns.querySelectorAll("button").forEach(b => b.disabled = true);
      let error = "";
      try {
        const url = "/api/skills/" + encodeURIComponent(sk.id) + (approve ? "/approve" : "");
        const r = await fetch(url, { method: approve ? "POST" : "DELETE" });
        if (!r.ok) {
          const d = await r.json().catch(() => ({}));
          throw new Error(typeof d.detail === "string" ? d.detail : "HTTP " + r.status);
        }
      } catch (e) {
        error = "Could not " + (approve ? "approve" : "delete") + ' skill "' + title + '": ' + e.message;
      }
      await loadSkillsSettings(error);
    }
    if (isDraft) {
      const approveBtn = make("button", "btn-primary btn-xs", "Approve");
      approveBtn.type = "button";
      approveBtn.addEventListener("click", () => act(true));
      btns.appendChild(approveBtn);
    }
    const delBtn = make("button", "btn-ghost btn-xs", "Delete");
    delBtn.type = "button";
    delBtn.addEventListener("click", () => act(false));
    btns.appendChild(delBtn);
    row.appendChild(btns);
    container.appendChild(row);
  }
}

if ($("skillsRefreshBtn")) {
  $("skillsRefreshBtn").addEventListener("click", () => loadSkillsSettings());
}

// Projects list (COO-provided project knowledge)
async function loadProjectsSettings() {
  const box = $("projectsList");
  if (!box) return;
  box.textContent = "Loading...";
  try {
    const r = await fetch("/api/knowledge/projects", { cache: "no-store" });
    const d = await r.json();
    box.innerHTML = "";
    for (const p of d.projects || []) {
      const row = document.createElement("div");
      row.className = "mcp-card";
      row.style.cssText = "padding:8px 10px;margin-bottom:6px;";
      const name = document.createElement("div");
      name.style.fontWeight = "600";
      name.textContent = p.name;
      const st = document.createElement("div");
      st.className = "mcp-note";
      st.textContent = p.status || "";
      row.appendChild(name);
      row.appendChild(st);
      if (p.folder) {
        const f = document.createElement("div");
        f.className = "mcp-note";
        f.textContent = p.folder;
        row.appendChild(f);
        const b = document.createElement("button");
        b.type = "button";
        b.className = "btn-ghost btn-xs";
        b.textContent = "Rescan";
        b.addEventListener("click", async () => {
          b.disabled = true;
          try {
            const rr = await fetch("/api/knowledge/rescan/" + encodeURIComponent(p.slug), { method: "POST" });
            const dd = await rr.json();
            st.textContent = (dd.message || "").split(/\r?\n/)[0];
          } catch (e) {
            st.textContent = "Rescan failed.";
          }
          b.disabled = false;
        });
        row.appendChild(b);
      }
      box.appendChild(row);
    }
  } catch (e) {
    box.textContent = "Could not load projects.";
  }
}




// Open chat images in Shin Ryujin's own enlarged viewer instead of a browser tab.
document.addEventListener("click", (e) => {
  const link = e.target && e.target.closest ? e.target.closest("a.chat-img-link, a.file-card-link") : null;
  if (!link) return;
  const img = link.querySelector("img");
  const href = link.getAttribute("href") || "";
  const isImage = !!img || /\.(png|jpe?g|gif|webp|bmp)(?:$|\?)/i.test(href);
  if (!isImage) return;
  if (!href.startsWith("/api/files/") && !href.startsWith("blob:") && !href.startsWith("data:image/")) return;
  e.preventDefault();
  e.stopPropagation();
  openChatImageViewer(href, (img && img.alt) || "Image");
}, true);

function openChatImageViewer(url, alt) {
  document.querySelectorAll(".file-task-lightbox").forEach((el) => el.remove());
  const overlay = document.createElement("div");
  overlay.className = "file-task-lightbox";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", alt || "Enlarged image");
  const img = document.createElement("img");
  img.alt = alt || "";
  const note = document.createElement("div");
  note.className = "file-task-lightbox-missing";
  note.hidden = true;
  note.textContent = "This image is no longer available.";
  note.style.cssText = "color:#fff;font-size:18px;padding:24px;text-align:center;";
  img.addEventListener("error", () => {
    img.hidden = true;
    note.hidden = false;
  });
  img.src = url;
  const close = document.createElement("button");
  close.type = "button";
  close.className = "file-task-lightbox-close";
  close.textContent = "Close";
  const onKey = (ev) => { if (ev.key === "Escape") finish(); };
  function finish() {
    overlay.remove();
    document.removeEventListener("keydown", onKey);
  }
  overlay.appendChild(close);
  overlay.appendChild(img);
  overlay.appendChild(note);
  overlay.addEventListener("click", (ev) => { if (ev.target !== img) finish(); });
  document.addEventListener("keydown", onKey);
  document.body.appendChild(overlay);
  close.focus();
}
