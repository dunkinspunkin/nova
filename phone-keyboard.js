(function () {
  const root = document.documentElement;
  const vv = window.visualViewport;
  const feed = document.getElementById("chatFeed");
  const input = document.getElementById("chatInput");
  let width = window.innerWidth;
  let baseHeight = Math.max(window.innerHeight, vv ? vv.height : 0);
  let keyboardOpen = false;
  let frame = 0;

  function resetScroll() {
    if (window.scrollY || window.scrollX) window.scrollTo(0, 0);
    if (root.scrollTop) root.scrollTop = 0;
    if (document.body.scrollTop) document.body.scrollTop = 0;
  }

  function update() {
    frame = 0;
    // Leave pinch-zoomed pages alone.
    if (vv && vv.scale > 1.01) return;
    resetScroll();
    const height = vv ? vv.height : window.innerHeight;
    const top = vv ? vv.offsetTop : 0;
    const active = document.activeElement;
    const editing = !!active && active.matches("input, textarea, [contenteditable='true']");
    if (Math.abs(window.innerWidth - width) > 60) {
      width = window.innerWidth;
      baseHeight = Math.max(window.innerHeight, height);
    }
    if (height > baseHeight || (!editing && height >= baseHeight - 120)) {
      baseHeight = Math.max(height, window.innerHeight);
    }
    const open = baseHeight - height > 120;
    root.style.setProperty("--phone-viewport-height", height + "px");
    root.style.setProperty("--phone-viewport-top", top + "px");
    root.classList.toggle("phone-keyboard-open", open);
    if (open && !keyboardOpen && feed && active === input) {
      feed.scrollTop = feed.scrollHeight;
      requestAnimationFrame(function () { feed.scrollTop = feed.scrollHeight; });
    }
    keyboardOpen = open;
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(update);
  }
  function afterFocus() {
    schedule();
    setTimeout(schedule, 150);
    setTimeout(schedule, 400);
  }
  if (vv) {
    vv.addEventListener("resize", schedule);
    vv.addEventListener("scroll", schedule);
  }
  window.addEventListener("resize", schedule);
  window.addEventListener("orientationchange", function () {
    width = -1000;
    keyboardOpen = false;
    afterFocus();
  });
  window.addEventListener("scroll", resetScroll, { passive: true });
  document.addEventListener("focusin", afterFocus);
  document.addEventListener("focusout", afterFocus);
  update();
})();
