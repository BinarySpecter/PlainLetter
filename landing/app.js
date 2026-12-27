/* PlainLetter landing page interactions
   Configure the two constants below before running real traffic. */
const FORM_ENDPOINT = ""; // Paste your Formspree, Basin, or Netlify endpoint URL here.
const CONTACT_EMAIL = "letters@plainletter.app"; // Replace with the inbox you actually check.

(function () {
  "use strict";

  /* ---------- Theme toggle (light by default, manual dark choice saved) ---------- */
  const root = document.documentElement;
  const themeToggle = document.getElementById("themeToggle");
  const themeColorMeta = document.querySelector('meta[name="theme-color"]');

  try {
    const saved = localStorage.getItem("pl-theme");
    if (saved === "light" || saved === "dark") root.dataset.theme = saved;
  } catch (e) {
    /* localStorage can be blocked; the light default still works */
  }

  function effectiveDark() {
    return root.dataset.theme === "dark";
  }

  function syncThemeLabel() {
    const dark = effectiveDark();
    if (themeColorMeta) themeColorMeta.setAttribute("content", dark ? "#10140f" : "#fbfaf7");
    if (!themeToggle) return;
    themeToggle.textContent = dark ? "Switch to light mode" : "Switch to dark mode";
    themeToggle.setAttribute("aria-pressed", String(dark));
  }

  if (themeToggle) {
    syncThemeLabel();
    themeToggle.addEventListener("click", function () {
      const next = effectiveDark() ? "light" : "dark";
      root.dataset.theme = next;
      try {
        localStorage.setItem("pl-theme", next);
      } catch (e) {}
      syncThemeLabel();
    });
  }

  /* ---------- Sample tabs (accessible tab pattern) ---------- */
  const tabs = Array.prototype.slice.call(document.querySelectorAll('[role="tab"]'));
  const panels = Array.prototype.slice.call(document.querySelectorAll('[role="tabpanel"]'));

  function activateTab(tab, moveFocus) {
    tabs.forEach(function (t) {
      const selected = t === tab;
      t.setAttribute("aria-selected", String(selected));
      t.tabIndex = selected ? 0 : -1;
      t.classList.toggle("is-active", selected);
    });
    panels.forEach(function (p) {
      const show = p.id === tab.getAttribute("aria-controls");
      p.hidden = !show;
      p.classList.toggle("is-active", show);
    });
    if (moveFocus) tab.focus();
    document.dispatchEvent(
      new CustomEvent("pl:tabchange", {
        detail: {
          index: tabs.indexOf(tab),
          tab: tab,
          panel: document.getElementById(tab.getAttribute("aria-controls"))
        }
      })
    );
  }

  tabs.forEach(function (tab, index) {
    tab.addEventListener("click", function () {
      activateTab(tab, false);
    });
    tab.addEventListener("keydown", function (event) {
      let nextIndex = null;
      if (event.key === "ArrowRight") nextIndex = (index + 1) % tabs.length;
      else if (event.key === "ArrowLeft") nextIndex = (index - 1 + tabs.length) % tabs.length;
      else if (event.key === "Home") nextIndex = 0;
      else if (event.key === "End") nextIndex = tabs.length - 1;
      if (nextIndex !== null) {
        event.preventDefault();
        activateTab(tabs[nextIndex], true);
      }
    });
  });

  /* ---------- Intake form ---------- */
  const form = document.getElementById("letterForm");
  if (!form) return;

  const statusEl = document.getElementById("formStatus");
  const successEl = document.getElementById("formSuccess");
  const submitBtn = form.querySelector('button[type="submit"]');

  /* ---------- Source attribution ----------
     Fills hidden source_page / source_channel fields from ?source= (or
     ?source_page, ?utm_source) and falls back to the referring page. */
  function cleanSource(value) {
    if (!value) return "";
    return String(value).replace(/[\u0000-\u001f]/g, "").trim().slice(0, 200);
  }

  function captureSource() {
    let params;
    try {
      params = new URLSearchParams(window.location.search);
    } catch (e) {
      params = null;
    }
    const querySource = params
      ? params.get("source") || params.get("source_page") || params.get("utm_source") || ""
      : "";
    const queryChannel = params
      ? params.get("source_channel") || params.get("utm_medium") || ""
      : "";

    let sourcePage = cleanSource(querySource);
    let channel = cleanSource(queryChannel);

    if (!sourcePage && document.referrer) {
      try {
        const ref = new URL(document.referrer);
        if (ref.hostname && ref.hostname !== window.location.hostname) {
          sourcePage = cleanSource(ref.hostname + ref.pathname);
        } else if (ref.pathname) {
          sourcePage = cleanSource(ref.pathname);
        }
      } catch (e) {
        sourcePage = cleanSource(document.referrer);
      }
    }

    if (!channel) {
      if (querySource) channel = "organic";
      else if (document.referrer) channel = "referral";
      else channel = "direct";
    }

    const sourceField = form.querySelector('input[name="source_page"]');
    if (sourceField) sourceField.value = sourcePage || "direct";
    const channelField = form.querySelector('input[name="source_channel"]');
    if (channelField) channelField.value = channel;
  }
  captureSource();

  function setError(fieldId, message) {
    const errorEl = document.getElementById(fieldId + "-error");
    const input = document.getElementById(fieldId);
    if (errorEl) {
      errorEl.textContent = message || "";
      errorEl.hidden = !message;
    }
    if (input) {
      if (message) {
        input.setAttribute("aria-invalid", "true");
        if (errorEl) input.setAttribute("aria-describedby", errorEl.id);
      } else {
        input.removeAttribute("aria-invalid");
      }
    }
  }

  function showStatus(message, kind) {
    if (!statusEl) return;
    statusEl.hidden = false;
    statusEl.className = "form-status" + (kind === "info" ? " is-info" : "");
    statusEl.innerHTML = message;
  }

  function hideStatus() {
    if (statusEl) {
      statusEl.hidden = true;
      statusEl.textContent = "";
    }
  }

  function validate() {
    let firstInvalid = null;
    const name = document.getElementById("name");
    const email = document.getElementById("email");
    const whose = document.getElementById("whose");
    const letterType = document.getElementById("letterType");
    const language = document.getElementById("language");
    const file = document.getElementById("letterFile");
    const consent = document.getElementById("consent");

    ["name", "email", "whose", "letterType", "language", "letterFile", "consent"].forEach(function (id) {
      setError(id, "");
    });

    if (!name.value.trim()) {
      setError("name", "Please enter your name.");
      firstInvalid = firstInvalid || name;
    }
    const emailValue = email.value.trim();
    if (!emailValue || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailValue)) {
      setError("email", "Please enter a valid email address.");
      firstInvalid = firstInvalid || email;
    }
    if (!whose.value) {
      setError("whose", "Choose who the letter is about.");
      firstInvalid = firstInvalid || whose;
    }
    if (!letterType.value) {
      setError("letterType", "Choose a letter type, or pick Not sure.");
      firstInvalid = firstInvalid || letterType;
    }
    if (!language.value) {
      setError("language", "Choose a language for your summary.");
      firstInvalid = firstInvalid || language;
    }
    if (!file.files || file.files.length === 0) {
      setError("letterFile", "Attach a photo or PDF of the letter.");
      firstInvalid = firstInvalid || file;
    } else if (file.files[0].size > 10 * 1024 * 1024) {
      setError("letterFile", "That file is over 10 MB. Please upload a smaller photo or PDF.");
      firstInvalid = firstInvalid || file;
    } else {
      const allowed = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "application/pdf"];
      const type = (file.files[0].type || "").toLowerCase();
      if (type && allowed.indexOf(type) === -1) {
        setError("letterFile", "Use a JPG, PNG, WebP, or PDF file.");
        firstInvalid = firstInvalid || file;
      }
    }
    if (!consent.checked) {
      setError("consent", "Please agree so we can prepare your summary.");
      firstInvalid = firstInvalid || consent;
    }
    return firstInvalid;
  }

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    hideStatus();

    /* Honeypot: silently accept bot submissions */
    const honey = form.querySelector('input[name="_gotcha"]');
    if (honey && honey.value) return;

    const firstInvalid = validate();
    if (firstInvalid) {
      firstInvalid.focus();
      return;
    }

    const endpoint = (typeof FORM_ENDPOINT === "string" ? FORM_ENDPOINT : "").trim();
    const configured = endpoint && endpoint.indexOf("your-form-id") === -1 && /^https?:\/\//i.test(endpoint);

    if (!configured) {
      showStatus(
        "This form is not connected yet. Set FORM_ENDPOINT in app.js to your Formspree or Netlify endpoint, or email your letter to <a href=\"mailto:" +
          CONTACT_EMAIL +
          "\">" +
          CONTACT_EMAIL +
          "</a>.",
        "info"
      );
      return;
    }

    const data = new FormData(form);
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Sending...";
    }

    fetch(endpoint, {
      method: "POST",
      body: data,
      headers: { Accept: "application/json" }
    })
      .then(function (response) {
        if (!response.ok) throw new Error("Request failed");
        form.hidden = true;
        if (successEl) {
          successEl.hidden = false;
          successEl.setAttribute("tabindex", "-1");
          successEl.focus();
        }
      })
      .catch(function () {
        showStatus(
          "Something went wrong while sending. Please try again, or email your letter to <a href=\"mailto:" +
            CONTACT_EMAIL +
            "\">" +
            CONTACT_EMAIL +
            "</a> directly.",
          "err"
        );
      })
      .finally(function () {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = "Send a letter";
        }
      });
  });

  /* Clear an error as soon as the field is corrected */
  ["name", "email", "whose", "letterType", "language", "letterFile", "consent"].forEach(function (id) {
    const input = document.getElementById(id);
    if (!input) return;
    const evt = input.type === "file" || input.tagName === "SELECT" ? "change" : "input";
    input.addEventListener(evt, function () {
      setError(id, "");
    });
  });
})();
