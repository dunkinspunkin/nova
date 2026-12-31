// Shared microphone selection for Shin Ryujin dictation and live calls.
(function () {
  "use strict";
  const DEFAULT_MIC = "Microphone (USB2.0 Microphone)";
  const debug = { last: null };
  window.__novaMicDebug = debug;

  function isBrio(name) { return /brio/i.test(String(name || "")); }
  // Chrome appends the USB vendor and product IDs to some device labels.
  function matches(label, wanted) {
    if (label === wanted) return true;
    if (typeof label !== "string" || !label.startsWith(wanted + " (")) return false;
    const suffix = label.slice(wanted.length + 1);
    if (wanted === DEFAULT_MIC) return suffix.toLowerCase() === "(0bda:4937)";
    return /^\([0-9a-f]{4}:[0-9a-f]{4}\)$/i.test(suffix);
  }
  function fail(message) {
    const e = new Error(message);
    e.name = "NovaMicrophoneError";
    e.novaMic = true;
    return e;
  }
  function report(mode, device, ok) {
    debug.last = { mode, device, ok, time: new Date().toISOString() };
    console.info("[Shin Ryujin microphone]", debug.last);
    fetch("/api/voice/microphone/log", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode, device, ok }),
    }).catch(() => {});
  }
  async function status() {
    const r = await fetch("/api/voice/microphone", { cache: "no-store" });
    if (!r.ok) throw fail("Could not load Shin Ryujin's microphone setting. Please try again.");
    return r.json();
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // Windows and Chrome can briefly drop a USB mic from the device list (for example
  // right after another app or an earlier recording released it), so look again a few times
  // before saying it is not connected.
  async function findWanted(wanted) {
    let cfg = null, inputs = [], dev = null;
    for (let attempt = 0; attempt < 6; attempt++) {
      cfg = await status();
      const devices = await navigator.mediaDevices.enumerateDevices();
      inputs = devices.filter((d) => d.kind === "audioinput");
      dev = inputs.find((d) => matches(d.label, wanted) && d.deviceId && d.deviceId !== "default" && d.deviceId !== "communications");
      if (cfg.available && dev) break;
      if (attempt < 5) await sleep(400);
    }
    return { cfg, inputs, dev };
  }

  async function getMic(options, mode, preferred) {
    const phoneRemote = document.documentElement.dataset.phoneApp === "1" && !/^(127\.0\.0\.1|localhost)$/.test(location.hostname);
    if (phoneRemote) {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: options || true, video: false });
      const label = (stream.getAudioTracks()[0] && stream.getAudioTracks()[0].label) || "phone microphone";
      report(mode, label, true);
      return stream;
    }
    let wanted = DEFAULT_MIC;
    let stream = null;
    try {
      const first = await status();
      wanted = first.selected || DEFAULT_MIC;
      if (preferred) wanted = preferred;
      if (isBrio(wanted)) throw fail("Shin Ryujin does not use the Logitech Brio microphone. Choose another microphone in Settings > Voice.");
      const missing = wanted + " is not connected or available. Connect it and try again. Shin Ryujin will not use another microphone.";
      let { cfg, inputs, dev } = await findWanted(wanted);
      if (!cfg.available) throw fail(missing);
      if (!dev) {
        if (inputs.length && inputs.every((d) => !d.label)) {
          throw fail("Shin Ryujin needs permission to identify " + wanted + ". Allow microphone access for Shin Ryujin in the browser site settings, then try again. No other microphone was used.");
        }
        throw fail(wanted + " is connected in Windows, but this browser window does not list it yet. Close and reopen Shin Ryujin, then start the call again. Shin Ryujin will not use another microphone.");
      }
      for (let attempt = 0; ; attempt++) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: { ...options, deviceId: { exact: dev.deviceId } },
            video: false,
          });
          break;
        } catch (openErr) {
          const busy = openErr && (openErr.name === "NotReadableError" || openErr.name === "AbortError");
          const gone = openErr && (openErr.name === "OverconstrainedError" || openErr.name === "NotFoundError");
          if (attempt < 3 && (busy || gone)) {
            await sleep(500);
            if (gone) {
              const again = await findWanted(wanted);
              if (again.dev) dev = again.dev;
            }
            continue;
          }
          throw openErr;
        }
      }
      const tracks = stream.getAudioTracks();
      if (!tracks.length || tracks.some((t) => !matches(t.label, wanted) || isBrio(t.label) ||
          (t.getSettings().deviceId && t.getSettings().deviceId !== dev.deviceId))) {
        throw fail("The browser did not open " + wanted + ". Recording was stopped, and no other microphone was used.");
      }
      report(mode, tracks[0].label, true);
      refresh();
      return stream;
    } catch (err) {
      if (stream) stream.getTracks().forEach((t) => t.stop());
      if (err && !err.novaMic) {
        const detail = err && err.message ? " (" + err.message + ")" : "";
        if (err.name === "NotReadableError" || err.name === "AbortError") {
          err = fail(wanted + " is busy or could not be started" + detail + ". Close other apps or tabs using it, then try again. Shin Ryujin will not use another microphone.");
        } else if (err.name === "NotAllowedError" || err.name === "SecurityError") {
          err = fail("Microphone permission was denied" + detail + ". Allow microphone access for Shin Ryujin in the browser site settings and in Windows privacy settings, then try again.");
        } else if (err.name === "OverconstrainedError" || err.name === "NotFoundError") {
          err = fail(wanted + " is not connected or available" + detail + ". Connect it and try again. Shin Ryujin will not use another microphone.");
        }
      }
      report(mode, wanted + ": " + (err && err.name ? err.name + ": " : "") + (err && err.message ? err.message : err), false);
      throw err;
    }
  }

  let pending = false;
  async function refresh(reset) {
    const sel = document.getElementById("micDeviceSelect");
    const note = document.getElementById("micDeviceStatus");
    if (!sel || !note) return;
    if (reset) pending = false;
    try {
      const cfg = await status();
      let devices = (cfg.devices || []).map((d) => d.name);
      if (!devices.includes(DEFAULT_MIC)) devices.unshift(DEFAULT_MIC);
      devices = devices.filter((n) => !isBrio(n));
      const value = pending && sel.value ? sel.value : (cfg.selected || DEFAULT_MIC);
      if (!devices.includes(value)) devices.push(value);
      const connected = new Set((cfg.devices || []).map((d) => d.name));
      sel.innerHTML = "";
      for (const name of devices) {
        const o = document.createElement("option");
        o.value = name;
        o.textContent = name + (connected.has(name) ? "" : " (not connected)");
        sel.appendChild(o);
      }
      sel.value = value;
      updateNote(connected);
    } catch (err) {
      note.textContent = err.message || "Could not load microphones.";
    }
  }
  let lastConnected = new Set();
  function updateNote(connected) {
    if (connected) lastConnected = connected;
    const sel = document.getElementById("micDeviceSelect");
    const note = document.getElementById("micDeviceStatus");
    if (!sel || !note || !sel.value) return;
    if (!lastConnected.has(sel.value)) {
      note.textContent = sel.value + " is not connected. Dictation and calls will wait until it is connected; Shin Ryujin will not use the camera microphone.";
    } else {
      note.textContent = "Shin Ryujin uses this microphone for dictation and live calls. Changes apply to the next recording or call. The Logitech Brio is used for video only.";
    }
  }

  async function save() {
    const sel = document.getElementById("micDeviceSelect");
    const note = document.getElementById("micDeviceStatus");
    if (!sel || !sel.value) return;
    try {
      const r = await fetch("/api/voice/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mic_device: sel.value }),
      });
      if (!r.ok) {
        const data = await r.json().catch(() => ({}));
        throw new Error(data.detail || ("HTTP " + r.status));
      }
      pending = false;
      await refresh(true);
      if (note && lastConnected.has(sel.value)) note.textContent = "Saved. " + note.textContent;
    } catch (err) {
      pending = false;
      await refresh(true);
      if (note) note.textContent = "Could not save the microphone: " + err.message;
    }
  }

  function init() {
    const sel = document.getElementById("micDeviceSelect");
    if (sel) sel.addEventListener("change", save);
    const modal = document.getElementById("settingsModal");
    if (modal) {
      new MutationObserver(() => {
        if (!modal.classList.contains("hidden")) refresh(true);
      }).observe(modal, { attributes: true, attributeFilter: ["class"] });
    }
    const tab = document.getElementById("settingsTab-voice");
    if (tab) tab.addEventListener("click", () => refresh());
    if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
      navigator.mediaDevices.addEventListener("devicechange", () => refresh());
    }
    refresh(true);
  }
  window.novaMic = { getMic, status, isBrio, defaultMic: DEFAULT_MIC };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
