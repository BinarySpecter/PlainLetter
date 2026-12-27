/* PlainLetter landing motion.
   Loaded only by landing/index.html after app.js. No libraries, no scroll
   listeners. Everything is additive: without JavaScript or with reduced
   motion, the page shows its final, readable state. */

(function () {
  "use strict";

  const root = document.documentElement;
  const reduceMq = window.matchMedia("(prefers-reduced-motion: reduce)");
  const pinMq = window.matchMedia("(min-width: 1024px) and (min-height: 700px)");
  const EASE = "cubic-bezier(0.16, 1, 0.3, 1)";
  const SPRING = "cubic-bezier(0.34, 1.56, 0.64, 1)";

  let cleanups = [];
  let running = [];
  let started = false;

  function addCleanup(fn) {
    cleanups.push(fn);
  }

  function track(anim) {
    running.push(anim);
    return anim;
  }

  function stopAll() {
    running.forEach(function (anim) {
      try {
        anim.cancel();
      } catch (e) {}
    });
    running = [];
  }

  function on(target, type, handler, options) {
    target.addEventListener(type, handler, options);
    addCleanup(function () {
      target.removeEventListener(type, handler, options);
    });
  }

  /* ---------- Hero demo: scan, slide, stagger, chip ---------- */
  function setupDemo() {
    const stage = document.querySelector(".stage");
    if (!stage || typeof stage.animate !== "function") return;

    const chip = stage.querySelector(".person-chip");
    let demoAnims = [];
    let inView = false;
    let played = false;

    function clearDemoAnims() {
      demoAnims.forEach(function (anim) {
        try {
          anim.cancel();
        } catch (e) {}
      });
      demoAnims = [];
    }

    function activePanel() {
      return stage.querySelector(".stage-panel.is-active") || stage.querySelector(".stage-panel");
    }

    function replay(panel) {
      if (!panel || reduceMq.matches) return;
      clearDemoAnims();

      const paper = panel.querySelector(".paper");
      const scan = panel.querySelector(".paper-scan");
      const summary = panel.querySelector(".summary");

      if (paper && scan) {
        const distance = Math.max(48, paper.offsetHeight - 20);
        const scanAnim = scan.animate(
          [
            { transform: "translate3d(0, 2px, 0)", opacity: 0 },
            { opacity: 1, offset: 0.1 },
            { opacity: 1, offset: 0.82 },
            { transform: "translate3d(0, " + distance + "px, 0)", opacity: 0 }
          ],
          { duration: 780, easing: "cubic-bezier(0.22, 0.61, 0.36, 1)", fill: "both" }
        );
        demoAnims.push(scanAnim);
      }

      if (summary) {
        demoAnims.push(
          summary.animate(
            [
              { opacity: 0, transform: "translate3d(18px, 20px, 0) scale(0.978)" },
              { opacity: 1, transform: "translate3d(0, 0, 0) scale(1)" }
            ],
            { duration: 560, delay: 200, easing: EASE, fill: "both" }
          )
        );
      }

      const rows = panel.querySelectorAll("[data-sum]");
      rows.forEach(function (row, index) {
        demoAnims.push(
          row.animate(
            [
              { opacity: 0, transform: "translate3d(0, 10px, 0)" },
              { opacity: 1, transform: "translate3d(0, 0, 0)" }
            ],
            { duration: 380, delay: 330 + index * 70, easing: EASE, fill: "both" }
          )
        );
      });

      if (chip) {
        demoAnims.push(
          chip.animate(
            [
              { opacity: 0, transform: "translate3d(0, 8px, 0) scale(0.86) rotate(-3deg)" },
              { opacity: 1, transform: "translate3d(0, 0, 0) scale(1) rotate(0deg)" }
            ],
            { duration: 430, delay: 760, easing: SPRING, fill: "both" }
          )
        );
      }
    }

    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (entry) {
            inView = entry.isIntersecting;
            if (inView && !played) {
              played = true;
              replay(activePanel());
            }
          });
        },
        { threshold: 0.25 }
      );
      io.observe(stage);
      addCleanup(function () {
        io.disconnect();
      });
    } else {
      inView = true;
      played = true;
      replay(activePanel());
    }

    on(document, "pl:tabchange", function (event) {
      const panel = event.detail && event.detail.panel;
      if (!panel || !inView) return;
      played = true;
      replay(panel);
    });

    addCleanup(clearDemoAnims);
  }

  /* ---------- Below-fold scroll reveals ---------- */
  function setupReveals() {
    const targets = Array.prototype.slice.call(document.querySelectorAll("[data-reveal]"));
    if (!targets.length) return;

    if (!("IntersectionObserver" in window)) {
      targets.forEach(function (el) {
        el.classList.add("is-in");
      });
      return;
    }

    const io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-in");
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -8% 0px" }
    );

    targets.forEach(function (el) {
      io.observe(el);
    });
    addCleanup(function () {
      io.disconnect();
    });
  }

  /* ---------- How it works: sticky sequence on desktop only ---------- */
  function setupHow() {
    const section = document.querySelector(".how");
    if (!section) return;

    const steps = Array.prototype.slice.call(section.querySelectorAll("[data-how-step]"));
    const states = Array.prototype.slice.call(section.querySelectorAll("[data-how-state]"));
    const artifact = section.querySelector(".how-artifact");
    let stepObserver = null;

    function setState(index) {
      states.forEach(function (state) {
        state.hidden = Number(state.getAttribute("data-how-state")) !== index;
      });
      steps.forEach(function (step, i) {
        step.classList.toggle("is-active", i === index - 1);
      });
      if (artifact) artifact.setAttribute("data-state", String(index));
    }

    function disconnectSteps() {
      if (stepObserver) {
        stepObserver.disconnect();
        stepObserver = null;
      }
    }

    function applyPin() {
      disconnectSteps();
      if (!pinMq.matches) {
        section.classList.remove("has-pin");
        setState(3);
        return;
      }
      section.classList.add("has-pin");
      setState(1);
      if (!("IntersectionObserver" in window) || !steps.length) return;
      stepObserver = new IntersectionObserver(
        function () {
          const line = window.innerHeight * 0.42;
          let inside = 0;
          let nearest = 1;
          let nearestDistance = Infinity;
          steps.forEach(function (step, i) {
            const box = step.getBoundingClientRect();
            if (box.top <= line && box.bottom > line) inside = i + 1;
            const distance = Math.abs(box.top + box.height / 2 - line);
            if (distance < nearestDistance) {
              nearestDistance = distance;
              nearest = i + 1;
            }
          });
          setState(inside || nearest);
        },
        { rootMargin: "-41% 0px -57% 0px", threshold: 0 }
      );
      steps.forEach(function (step) {
        stepObserver.observe(step);
      });
    }

    applyPin();

    if (typeof pinMq.addEventListener === "function") {
      on(pinMq, "change", applyPin);
    } else if (typeof pinMq.addListener === "function") {
      pinMq.addListener(applyPin);
      addCleanup(function () {
        pinMq.removeListener(applyPin);
      });
    }

    addCleanup(function () {
      disconnectSteps();
      section.classList.remove("has-pin");
      setState(3);
    });
  }

  function init() {
    if (started || reduceMq.matches) return;
    started = true;
    root.classList.add("js-motion");
    setupDemo();
    setupReveals();
    setupHow();
  }

  function teardown() {
    if (!started) return;
    started = false;
    root.classList.remove("js-motion");
    stopAll();
    const toRun = cleanups;
    cleanups = [];
    toRun.forEach(function (fn) {
      try {
        fn();
      } catch (e) {}
    });
  }

  init();

  const onReduceChange = function (event) {
    if (event.matches) {
      teardown();
    } else {
      init();
    }
  };

  if (typeof reduceMq.addEventListener === "function") {
    reduceMq.addEventListener("change", onReduceChange);
  } else if (typeof reduceMq.addListener === "function") {
    reduceMq.addListener(onReduceChange);
  }
})();
