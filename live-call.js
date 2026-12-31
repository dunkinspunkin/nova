// Shin Ryujin live audio / video calls. Self-contained; talks to /api/call/stream.
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const call = {
    active: false, ws: null, ready: false, sessionId: null,
    micStream: null, camStream: null, ctx: null, playCtx: null,
    node: null, source: null, muted: false, cameraOn: false, screenShare: true, looking: false,
    startedAt: 0, timer: null, frameTimer: null, endedByUser: false,
    reconnects: 0, state: "idle", turn: 0, queue: [], playingSources: [],
    nextPlayTime: 0, playing: false, userEnded: false, captionUser: "", captionNova: "",
    stats: { latencies: [], bargeIns: [], tracksStopped: null },
    micChoice: null, micLabel: "", analyser: null, meterBuf: null, meterRaf: 0,
    meterPeak: 0, meterMax: 0, clipUntil: 0, switchingMic: false,
  };
  window.__novaCall = call;

  function wsUrl() {
    const u = new URL("/api/call/stream", location.href);
    u.protocol = location.protocol === "https:" ? "wss:" : "ws:";
    return u.href;
  }

  function setState(s) {
    call.state = s;
    const labels = { listening: "Listening", hearing: "Hearing you", thinking: "Thinking", speaking: "Speaking", reconnecting: "Reconnecting...", idle: "" };
    const el = $("callState");
    if (el) el.textContent = call.muted && (s === "listening") ? "Muted" : (labels[s] || s);
    const orb = $("callOrb");
    if (orb) orb.dataset.state = s;
  }

  function setCaption(who, text) {
    const el = $(who === "user" ? "callCaptionUser" : "callCaptionNova");
    if (!el) return;
    el.textContent = text ? (who === "user" ? "You: " : "Shin Ryujin: ") + text : "";
    el.classList.toggle("hidden", !text);
  }

  function showError(msg) {
    const el = $("callError");
    if (!el) return;
    el.textContent = msg || "";
    el.classList.toggle("hidden", !msg);
  }

  function fmtTime(sec) {
    const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
  }

  async function loadWorklet(ctx) {
    if (ctx.__novaWorklet) return;
    const url = new URL("./dictation-worklet.js", location.href);
    await ctx.audioWorklet.addModule(url.href);
    ctx.__novaWorklet = true;
  }

  function micErrorText(err) {
    if (err && err.novaMic) return err.message;
    if (err && (err.name === "NotAllowedError" || err.name === "SecurityError")) return "Microphone permission was denied. Allow microphone access for Shin Ryujin in the browser site settings and in Windows privacy settings, then start the call again.";
    if (err && err.name === "NotFoundError") return "No microphone was found. Connect a microphone and start the call again.";
    if (err && err.name === "NotReadableError") return "The microphone is busy or unavailable. Close other apps using it and try again.";
    return "Could not start the microphone: " + (err && err.message ? err.message : err);
  }

  function camErrorText(err) {
    if (err && (err.name === "NotAllowedError" || err.name === "SecurityError")) return "Camera permission was denied. The audio call continues. Allow camera access for Shin Ryujin to use video.";
    if (err && (err.name === "NotFoundError" || err.name === "OverconstrainedError")) return "No camera was found. The audio call continues.";
    if (err && err.name === "NotReadableError") return "The camera is busy in another app or unavailable. The audio call continues.";
    return "Could not start the camera: " + (err && err.message ? err.message : err) + ". The audio call continues.";
  }

  const MIC_AUDIO = { channelCount: { ideal: 1 }, echoCancellation: true, noiseSuppression: false, autoGainControl: true };

  async function refreshCallMicList() {
    const sel = $("callMicSelect");
    if (!sel || !window.novaMic || !window.novaMic.status) return;
    try {
      const cfg = await window.novaMic.status();
      const def = window.novaMic.defaultMic || "Microphone (USB2.0 Microphone)";
      let names = (cfg.devices || []).map((d) => d.name).filter((n) => !window.novaMic.isBrio(n));
      const wanted = call.micChoice || cfg.selected || def;
      if (!names.includes(def)) names.unshift(def);
      if (!names.includes(wanted)) names.push(wanted);
      const connected = new Set((cfg.devices || []).map((d) => d.name));
      sel.innerHTML = "";
      for (const name of names) {
        const o = document.createElement("option");
        o.value = name;
        o.textContent = name + (connected.has(name) ? "" : " (not connected)");
        sel.appendChild(o);
      }
      sel.value = wanted;
    } catch {}
  }

  function startMeter() {
    stopMeter();
    if (!call.ctx || !call.source) return;
    try {
      call.analyser = call.ctx.createAnalyser();
      call.analyser.fftSize = 1024;
      call.source.connect(call.analyser);
      call.meterBuf = new Float32Array(call.analyser.fftSize);
    } catch { call.analyser = null; return; }
    call.meterMax = 0;
    const fill = $("callMicMeterFill");
    const clip = $("callMicClip");
    const tick = () => {
      if (!call.analyser || !call.active) return;
      call.analyser.getFloatTimeDomainData(call.meterBuf);
      let peak = 0, sum = 0, clipped = 0;
      for (let i = 0; i < call.meterBuf.length; i++) {
        const v = call.meterBuf[i];
        const a = Math.abs(v);
        if (a > peak) peak = a;
        if (a >= 0.98) clipped++;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / call.meterBuf.length);
      const db = 20 * Math.log10(rms + 1e-9);
      const pct = Math.max(0, Math.min(100, ((db + 60) / 60) * 100));
      call.meterPeak = peak;
      if (peak > call.meterMax) call.meterMax = peak;
      call.stats.meterLevel = Math.round(pct);
      call.stats.meterPeak = Math.round(peak * 1000) / 1000;
      if (fill) fill.style.width = pct.toFixed(1) + "%";
      const now = performance.now();
      if (clipped >= 2 || peak >= 0.99) call.clipUntil = now + 1200;
      if (clip) clip.classList.toggle("on", now < call.clipUntil);
      call.meterRaf = requestAnimationFrame(tick);
    };
    call.meterRaf = requestAnimationFrame(tick);
  }

  function stopMeter() {
    if (call.meterRaf) cancelAnimationFrame(call.meterRaf);
    call.meterRaf = 0;
    try { if (call.analyser) call.analyser.disconnect(); } catch {}
    call.analyser = null;
    const fill = $("callMicMeterFill");
    if (fill) fill.style.width = "0%";
    const clip = $("callMicClip");
    if (clip) clip.classList.remove("on");
  }

  function watchMicTrack(stream) {
    stream.getAudioTracks().forEach((t) => {
      t.onended = () => { if (call.active && !call.switchingMic) { showError("The microphone was disconnected. The call ended."); endCall(); } };
    });
  }

  async function switchCallMic(name) {
    if (!call.active || !name || call.switchingMic) return;
    if (window.novaMic.isBrio && window.novaMic.isBrio(name)) { await refreshCallMicList(); return; }
    call.switchingMic = true;
    const previous = call.micChoice;
    try {
      const stream = await window.novaMic.getMic(MIC_AUDIO, "live call", name);
      if (!call.active) { stream.getTracks().forEach((t) => t.stop()); return; }
      stopMeter();
      try { if (call.source) call.source.disconnect(); } catch {}
      if (call.micStream) call.micStream.getTracks().forEach((t) => { t.onended = null; t.stop(); });
      call.micStream = stream;
      stream.getAudioTracks().forEach((t) => { t.enabled = !call.muted; });
      call.source = call.ctx.createMediaStreamSource(stream);
      call.source.connect(call.node);
      watchMicTrack(stream);
      call.micChoice = name;
      call.micLabel = stream.getAudioTracks()[0].label;
      call.stats.micSettings = stream.getAudioTracks()[0].getSettings();
      startMeter();
      showError("");
    } catch (err) {
      call.micChoice = previous;
      showError(micErrorText(err));
    } finally {
      call.switchingMic = false;
      refreshCallMicList();
    }
  }

  async function startCall() {
    if (call.active) return;
    if (typeof state !== "undefined" && state.dictation) {
      showOverlayEarly();
      showError("Stop dictation before starting a call.");
      return;
    }
    if (typeof stopPlayback === "function") { try { stopPlayback(); } catch {} }
    call.active = true;
    call.userEnded = false;
    call.reconnects = 0;
    call.muted = false;
    call.cameraOn = false;
    call.screenShare = true;
    call.looking = false;
    call.stats = { latencies: [], bargeIns: [], tracksStopped: null, audioChunksSent: 0, framesSent: 0 };
    showOverlay();
    showError("");
    setState("listening");
    $("callState").textContent = "Connecting...";
    try {
      if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw Object.assign(new Error("Open Shin Ryujin through http://127.0.0.1:9000 or its HTTPS link to use calls."), { name: "SecurityError" });
      }
      call.micChoice = null;
      await refreshCallMicList();
      const micStream = await window.novaMic.getMic(MIC_AUDIO, "live call");
      if (!call.active) { micStream.getTracks().forEach((t) => t.stop()); return; }
      call.micStream = micStream;
      call.micLabel = micStream.getAudioTracks()[0] ? micStream.getAudioTracks()[0].label : "";
      call.stats.micSettings = micStream.getAudioTracks()[0] ? micStream.getAudioTracks()[0].getSettings() : null;
    } catch (err) {
      if (!call.active) return;
      showError(micErrorText(err));
      setState("idle");
      $("callState").textContent = "Call not started";
      releaseMedia();
      call.active = false;
      return;
    }
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      call.ctx = new AudioCtx();
      await loadWorklet(call.ctx);
      if (call.ctx.state !== "running") await call.ctx.resume();
      call.source = call.ctx.createMediaStreamSource(call.micStream);
      call.node = new AudioWorkletNode(call.ctx, "nova-dictation");
      const sink = call.ctx.createGain();
      sink.gain.value = 0;
      call.node.port.onmessage = (e) => {
        if (!(e.data instanceof ArrayBuffer) || !call.ws || call.ws.readyState !== 1 || !call.ready) return;
        const pcm = new Uint8Array(e.data);
        const out = new Uint8Array(pcm.length + 1);
        out[0] = 0;
        out.set(pcm, 1);
        call.ws.send(out);
        call.stats.audioChunksSent++;
      };
      call.source.connect(call.node);
      call.node.connect(sink);
      sink.connect(call.ctx.destination);
      watchMicTrack(call.micStream);
      startMeter();
      call.playCtx = new AudioCtx();
      call.playCtx.resume().catch(() => {});
    } catch (err) {
      showError("Could not start audio: " + err.message);
      releaseMedia();
      call.active = false;
      return;
    }
    call.startedAt = Date.now();
    call.timer = setInterval(() => { $("callTimer").textContent = fmtTime((Date.now() - call.startedAt) / 1000); }, 500);
    $("callTimer").textContent = "00:00";
    connect();
    updateButtons();
    const badge = $("callLiveBadge");
    if (badge) badge.classList.remove("hidden");
  }

  function showOverlayEarly() { $("callOverlay").classList.remove("hidden"); }
  function showOverlay() {
    $("callOverlay").classList.remove("hidden");
    setCaption("user", "");
    setCaption("nova", "");
    $("callVideoWrap").classList.add("hidden");
    document.body.classList.add("in-call");
  }

  function connect() {
    const ws = new WebSocket(wsUrl());
    ws.binaryType = "arraybuffer";
    call.ws = ws;
    call.ready = false;
    ws.onopen = () => {
      const sid = (typeof state !== "undefined" && state.sessionId) ? state.sessionId : call.sessionId;
      ws.send(JSON.stringify({ type: "start", session_id: sid || null, save_transcript: true }));
      if (call.muted) ws.send(JSON.stringify({ type: "mute", muted: true }));
      if (call.cameraOn) ws.send(JSON.stringify({ type: "camera", on: true }));
      ws.send(JSON.stringify({ type: "screen_share", on: call.screenShare }));
    };
    ws.onmessage = (e) => {
      if (typeof e.data === "string") {
        let msg;
        try { msg = JSON.parse(e.data); } catch { return; }
        onControl(msg);
      } else {
        onAudioChunk(e.data);
      }
    };
    ws.onclose = () => {
      if (call.ws !== ws) return;
      call.ready = false;
      if (!call.active || call.userEnded) return;
      stopCallAudio();
      if (call.reconnects < 20) {
        call.reconnects++;
        setState("reconnecting");
        showError("Connection to Shin Ryujin was lost. Reconnecting...");
        setTimeout(() => { if (call.active && !call.userEnded) connect(); }, 1000);
      } else {
        showError("Could not reconnect to Shin Ryujin. End the call and try again.");
      }
    };
    ws.onerror = () => {};
  }

  function onControl(msg) {
    switch (msg.type) {
      case "ready":
        call.ready = true;
        call.reconnects = 0;
        if (msg.session_id) {
          call.sessionId = msg.session_id;
          if (typeof state !== "undefined" && !state.sessionId) state.sessionId = msg.session_id;
        }
        showError("");
        setState("listening");
        break;
      case "state":
        if (msg.state === "listening" && call.playing) break;
        setState(msg.state);
        break;
      case "speech_start":
        call.captionUser = "";
        break;
      case "partial":
        setCaption("user", msg.text || "");
        break;
      case "user":
        call.captionUser = msg.text;
        setCaption("user", msg.text);
        setCaption("nova", "");
        break;
      case "assistant_delta":
        if (msg.turn !== undefined && msg.turn < call.turn) break;
        setCaption("nova", msg.text || "");
        break;
      case "assistant_done":
        if (msg.text) setCaption("nova", msg.text);
        break;
      case "latency":
        call.stats.latencies.push(msg.first_audio_s);
        break;
      case "screen_share":
        call.screenShare = !!msg.on;
        updateButtons();
        break;
      case "screen_capture":
        call.looking = !!msg.active;
        if (!msg.active) {
          const seen = Date.now();
          call.lookedAt = seen;
          setTimeout(() => { if (call.lookedAt === seen) { call.looking = false; updateButtons(); } }, 1500);
          call.looking = true;
        }
        updateButtons();
        break;
      case "ended_by_chat":
        endCall();
        break;
      case "barge_in":
        call.stats.bargeIns.push(performance.now());
        call.turn = msg.turn;
        stopCallAudio();
        break;
      case "need_frame":
        sendFrame();
        break;
      case "error":
        showError(msg.message || "Something went wrong.");
        break;
    }
  }

  function onAudioChunk(buf) {
    const bytes = new Uint8Array(buf);
    if (bytes[0] !== 1) return;
    const hlen = bytes[1] | (bytes[2] << 8) | (bytes[3] << 16) | (bytes[4] << 24);
    let header = {};
    try { header = JSON.parse(new TextDecoder().decode(bytes.subarray(5, 5 + hlen))); } catch {}
    if (header.turn !== undefined && header.turn < call.turn) return;
    if (header.turn !== undefined) call.turn = header.turn;
    const wav = bytes.slice(5 + hlen).buffer;
    const ctx = call.playCtx;
    if (!ctx) return;
    ctx.decodeAudioData(wav).then((audio) => {
      if (header.turn !== undefined && header.turn < call.turn) return;
      if (!call.active) return;
      const src = ctx.createBufferSource();
      src.buffer = audio;
      src.connect(ctx.destination);
      const now = ctx.currentTime;
      const start = Math.max(now + 0.02, call.nextPlayTime);
      src.start(start);
      call.nextPlayTime = start + audio.duration;
      call.playingSources.push(src);
      if (!call.playing) {
        call.playing = true;
        call.playStartedAt = performance.now();
        sendJson({ type: "playback", playing: true });
        setState("speaking");
      }
      src.onended = () => {
        call.playingSources = call.playingSources.filter((s) => s !== src);
        if (!call.playingSources.length && call.playing && ctx.currentTime >= call.nextPlayTime - 0.05) {
          call.playing = false;
          sendJson({ type: "playback", playing: false });
          if (call.state === "speaking") setState("listening");
        }
      };
    }).catch(() => {});
  }

  function stopCallAudio() {
    for (const s of call.playingSources) { try { s.stop(); } catch {} }
    call.playingSources = [];
    call.nextPlayTime = 0;
    if (call.playing) {
      call.playing = false;
      sendJson({ type: "playback", playing: false });
    }
  }

  function sendJson(obj) {
    if (call.ws && call.ws.readyState === 1) call.ws.send(JSON.stringify(obj));
  }

  function updateButtons() {
    const m = $("callMuteBtn");
    if (m) { m.setAttribute("aria-pressed", String(call.muted)); m.classList.toggle("active", call.muted); m.querySelector("span").textContent = call.muted ? "Unmute" : "Mute"; }
    const c = $("callCamBtn");
    if (c) { c.setAttribute("aria-pressed", String(call.cameraOn)); c.classList.toggle("active", call.cameraOn); c.querySelector("span").textContent = call.cameraOn ? "Camera off" : "Camera on"; }
    const mic = $("callMicBadge");
    if (mic) { mic.classList.toggle("muted", call.muted); mic.querySelector("span:last-child").textContent = call.muted ? "Mic muted" : "Mic live"; }
    const cam = $("callCamBadge");
    if (cam) cam.classList.toggle("hidden", !call.cameraOn);
    const sb = $("callScreenBtn");
    if (sb) { sb.setAttribute("aria-pressed", String(call.screenShare)); sb.classList.toggle("active", call.screenShare); sb.querySelector("span").textContent = call.screenShare ? "Share screen: on" : "Share screen: off"; }
    const sbadge = $("callScreenBadge");
    if (sbadge) sbadge.classList.toggle("hidden", !call.screenShare);
    const lb = $("callLookBadge");
    if (lb) lb.classList.toggle("hidden", !call.looking);
  }

  function toggleScreenShare() {
    call.screenShare = !call.screenShare;
    sendJson({ type: "screen_share", on: call.screenShare });
    updateButtons();
  }

  function toggleMute() {
    if (!call.active) return;
    call.muted = !call.muted;
    if (call.micStream) call.micStream.getAudioTracks().forEach((t) => { t.enabled = !call.muted; });
    sendJson({ type: "mute", muted: call.muted });
    updateButtons();
    setState(call.state);
  }

  async function toggleCamera() {
    if (!call.active) return;
    if (call.cameraOn) { stopCamera(); return; }
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const brio = devices.find((d) => d.kind === "videoinput" && /logitech\s+brio/i.test(d.label));
      if (!brio) throw Object.assign(new Error("Logitech BRIO camera was not found."), { name: "NovaCameraError" });
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { deviceId: { exact: brio.deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      stream.getAudioTracks().forEach((t) => { t.stop(); stream.removeTrack(t); });
      if (!call.active || call.cameraOn) { stream.getTracks().forEach((t) => t.stop()); return; }
      if (!stream.getVideoTracks().length || stream.getVideoTracks().some((t) => !/logitech\s+brio/i.test(t.label))) {
        stream.getTracks().forEach((t) => t.stop());
        throw Object.assign(new Error("The browser did not open the Logitech BRIO camera."), { name: "NovaCameraError" });
      }
      call.camStream = stream;
    } catch (err) {
      if (call.active) showError(err.name === "NovaCameraError" ? err.message + " The audio call continues." : camErrorText(err));
      return;
    }
    call.cameraOn = true;
    showError("");
    const v = $("callVideo");
    v.srcObject = call.camStream;
    v.muted = true;
    try { await v.play(); } catch {}
    $("callVideoWrap").classList.remove("hidden");
    call.camStream.getVideoTracks().forEach((t) => {
      t.onended = () => { if (call.cameraOn) { stopCamera(); showError("The camera was disconnected or stopped. The audio call continues."); } };
      t.onmute = () => {};
    });
    sendJson({ type: "camera", on: true });
    clearInterval(call.frameTimer);
    call.frameTimer = setInterval(sendFrame, 1000);
    setTimeout(sendFrame, 250);
    updateButtons();
  }

  function stopCamera() {
    call.cameraOn = false;
    clearInterval(call.frameTimer);
    call.frameTimer = null;
    if (call.camStream) { call.camStream.getTracks().forEach((t) => { t.onended = null; t.stop(); }); call.camStream = null; }
    const v = $("callVideo");
    if (v) v.srcObject = null;
    $("callVideoWrap").classList.add("hidden");
    sendJson({ type: "camera", on: false });
    updateButtons();
  }

  function sendFrame() {
    if (!call.cameraOn || !call.ws || call.ws.readyState !== 1 || !call.ready) return;
    const v = $("callVideo");
    if (!v || !v.videoWidth) return;
    const scale = Math.min(1, 768 / v.videoWidth);
    const c = call.canvas || (call.canvas = document.createElement("canvas"));
    c.width = Math.round(v.videoWidth * scale);
    c.height = Math.round(v.videoHeight * scale);
    c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
    c.toBlob(async (blob) => {
      if (!blob || !call.cameraOn || !call.ws || call.ws.readyState !== 1) return;
      const data = new Uint8Array(await blob.arrayBuffer());
      const out = new Uint8Array(data.length + 1);
      out[0] = 2;
      out.set(data, 1);
      try { call.ws.send(out); call.stats.framesSent++; } catch {}
    }, "image/jpeg", 0.82);
  }

  function releaseMedia() {
    const tracks = [];
    if (call.micStream) tracks.push(...call.micStream.getTracks());
    if (call.camStream) tracks.push(...call.camStream.getTracks());
    tracks.forEach((t) => { t.onended = null; t.stop(); });
    call.stats.tracksStopped = tracks.length ? tracks.every((t) => t.readyState === "ended") : true;
    call.stats.releasedTracks = tracks.map((t) => t.kind + ":" + t.readyState);
    call.micStream = null;
    call.camStream = null;
    stopMeter();
    try { if (call.node) { call.node.port.onmessage = null; call.node.disconnect(); } } catch {}
    try { if (call.source) call.source.disconnect(); } catch {}
    if (call.ctx) { call.ctx.close().catch(() => {}); call.ctx = null; }
    if (call.playCtx) { call.playCtx.close().catch(() => {}); call.playCtx = null; }
    call.node = null;
    call.source = null;
  }

  async function endCall() {
    if (!call.active && $("callOverlay").classList.contains("hidden")) return;
    call.userEnded = true;
    call.active = false;
    stopCallAudio();
    clearInterval(call.timer);
    clearInterval(call.frameTimer);
    call.frameTimer = null;
    call.cameraOn = false;
    call.looking = false;
    sendJson({ type: "end" });
    const ws = call.ws;
    call.ws = null;
    if (ws) { try { ws.close(); } catch {} }
    releaseMedia();
    const v = $("callVideo");
    if (v) v.srcObject = null;
    $("callOverlay").classList.add("hidden");
    document.body.classList.remove("in-call");
    const badge = $("callLiveBadge");
    if (badge) badge.classList.add("hidden");
    // Put the call transcript into the chat.
    if (call.sessionId && typeof selectSession === "function") {
      try { await selectSession(call.sessionId); } catch {}
    }
    if (typeof loadSessions === "function") { try { loadSessions(); } catch {} }
  }

  async function refreshCameraList() {
    const sel = $("callCameraSelect");
    if (!sel || !navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
    try {
      const devs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput");
      const brio = devs.find((d) => /logitech\s+brio/i.test(d.label));
      sel.innerHTML = "";
      const o = document.createElement("option");
      o.value = brio ? brio.deviceId : "";
      o.textContent = brio ? brio.label + " (video only)" : "Logitech BRIO (not connected)";
      sel.appendChild(o);
      sel.value = o.value;
    } catch {}
  }

  function init() {
    const btn = $("callBtn");
    if (!btn) return;
    btn.addEventListener("click", startCall);
    $("callEndBtn").addEventListener("click", endCall);
    $("callMuteBtn").addEventListener("click", toggleMute);
    $("callCamBtn").addEventListener("click", toggleCamera);
  $("callScreenBtn").addEventListener("click", toggleScreenShare);
    $("callCloseBtn").addEventListener("click", endCall);
    const sel = $("callCameraSelect");
    if (sel) {
      sel.addEventListener("change", () => { localStorage.setItem("nova.call.cameraId", sel.value); });
      refreshCameraList();
      if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener("devicechange", refreshCameraList);
    }
    const micSel = $("callMicSelect");
    if (micSel) {
      micSel.addEventListener("change", () => { if (call.active) switchCallMic(micSel.value); });
      refreshCallMicList();
      if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener("devicechange", refreshCallMicList);
    }
    const mic = $("micBtn");
    if (mic) {
      mic.addEventListener("click", (e) => {
        if (call.active) { e.stopImmediatePropagation(); e.preventDefault(); }
      }, true);
    }
    window.addEventListener("beforeunload", () => { if (call.active) releaseMedia(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && call.active) endCall(); });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
