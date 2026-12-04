// SUMAH storefront script: cart (localStorage), product variants, checkout, platform forms.
// No framework, no build step. Prices and totals always come from the server.
(() => {
  "use strict";
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const KEY = "sumah-cart:" + location.host;
  const ICONS = {
    truck: "M3 7h11v8H3zM14 10h4l3 3v2h-7zM7 18.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM17 18.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z",
    shield: "M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6zM9 12l2 2 4-4",
    cash: "M3 7h18v10H3zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM6 10v.01M18 14v.01",
    star: "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z",
    clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
    phone: "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2",
  };

  const api = async (path, body) => {
    const res = await fetch(path, {
      method: body === undefined ? "GET" : "POST",
      headers: { "Content-Type": "application/json", "X-Requested-With": "sumah" },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "same-origin",
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((data.error && data.error.message) || "تعذّر إكمال الطلب. حاول مرة أخرى.");
    return data;
  };

  const toast = (text) => {
    const el = document.createElement("div");
    el.className = "toast";
    el.setAttribute("role", "status");
    el.textContent = text;
    document.body.append(el);
    setTimeout(() => el.remove(), 2600);
  };

  // ---------- icons ----------
  $$("[data-icon]").forEach((el) => {
    const d = ICONS[el.dataset.icon] || ICONS.star;
    el.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  });

  // ---------- cart state ----------
  const cart = {
    read() {
      try {
        const lines = JSON.parse(localStorage.getItem(KEY) || "[]");
        return Array.isArray(lines) ? lines.filter((l) => l && l.variantId && l.quantity > 0) : [];
      } catch {
        return [];
      }
    },
    write(lines) {
      localStorage.setItem(KEY, JSON.stringify(lines));
      renderCount();
    },
    add(variantId, quantity) {
      const lines = cart.read();
      const line = lines.find((l) => l.variantId === variantId);
      if (line) line.quantity = Math.min(100, line.quantity + quantity);
      else lines.push({ variantId, quantity });
      cart.write(lines);
    },
    set(variantId, quantity) {
      cart.write(cart.read().map((l) => (l.variantId === variantId ? { ...l, quantity } : l)).filter((l) => l.quantity > 0));
    },
    clear() {
      localStorage.removeItem(KEY);
      renderCount();
    },
  };

  function renderCount() {
    const count = cart.read().reduce((sum, l) => sum + l.quantity, 0);
    $$("[data-cart-count]").forEach((el) => {
      el.textContent = String(count);
      el.hidden = count === 0;
    });
  }

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const currency = document.body.dataset.currency || "IQD";
  const fmt = (minor) => {
    if (currency === "USD") return "$" + (minor / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return minor.toLocaleString("en-US") + " د.ع";
  };

  const lineHtml = (l, editable) => `
    <div class="line">
      ${l.image ? `<img src="${esc(l.image)}" alt="">` : `<span class="ph"></span>`}
      <div class="line-info"><strong>${esc(l.productTitle)}</strong>
        ${l.variantTitle ? `<span class="muted small">${esc(l.variantTitle)}</span>` : ""}
        ${editable ? `<div class="line-qty"><button type="button" data-set="${l.variantId}" data-q="${l.quantity - 1}" aria-label="أقل">−</button><span>${l.quantity}</span><button type="button" data-set="${l.variantId}" data-q="${l.quantity + 1}" aria-label="أكثر">+</button><button type="button" class="remove" data-set="${l.variantId}" data-q="0">حذف</button></div>` : `<span class="muted small">× ${l.quantity}</span>`}
        ${l.ok ? "" : `<span class="warn">الكمية المتوفرة ${l.available} فقط</span>`}
      </div>
      <strong>${fmt(l.lineTotal)}</strong>
    </div>`;

  // ---------- drawer ----------
  const drawer = $("[data-cart]");
  async function renderDrawer() {
    const lines = cart.read();
    const body = $("[data-cart-lines]");
    if (!lines.length) {
      body.innerHTML = `<p class="muted">السلة فارغة.</p>`;
      $("[data-cart-subtotal]").textContent = "—";
      return;
    }
    try {
      const q = await api("/api/v1/store/quote", { lines });
      // Drop lines the server no longer recognises.
      if (q.lines.length !== lines.length) cart.write(q.lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity })));
      body.innerHTML = q.lines.map((l) => lineHtml(l, true)).join("") || `<p class="muted">السلة فارغة.</p>`;
      $("[data-cart-subtotal]").textContent = fmt(q.subtotal);
    } catch (e) {
      body.innerHTML = `<p class="form-error">${esc(e.message)}</p>`;
    }
  }
  const openDrawer = () => {
    if (!drawer) return;
    drawer.hidden = false;
    document.body.style.overflow = "hidden";
    renderDrawer();
    $(".icon-btn", drawer)?.focus();
  };
  const closeDrawer = () => {
    if (!drawer) return;
    drawer.hidden = true;
    document.body.style.overflow = "";
  };
  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-cart-open],[data-cart-close],[data-set]");
    if (!t) return;
    if (t.matches("[data-cart-open]")) openDrawer();
    else if (t.matches("[data-cart-close]")) closeDrawer();
    else {
      cart.set(t.dataset.set, Math.max(0, Math.min(100, Number(t.dataset.q))));
      if (drawer && !drawer.hidden) renderDrawer();
      if ($("[data-checkout]")) refreshSummary();
    }
  });
  document.addEventListener("keydown", (e) => e.key === "Escape" && closeDrawer());

  // ---------- product page ----------
  const productForm = $("[data-product]");
  if (productForm) {
    const data = JSON.parse($("#product-data").textContent);
    const qtyInput = $("input[name=qty]", productForm);
    const selected = () => $$("fieldset.opt", productForm).map((fs) => $("input:checked", fs)?.value);
    const current = () => {
      const values = selected();
      return data.variants.find((v) => v.values.length === values.length && v.values.every((x, i) => x === values[i]));
    };
    const update = () => {
      const v = current();
      const stock = $("[data-stock]");
      const add = $("[data-add]");
      if (!v) {
        stock.textContent = "غير متوفر بهذه الخيارات";
        stock.className = "stock out";
        add.disabled = true;
        return;
      }
      $("[data-price]").textContent = v.price;
      $("[data-compare]").textContent = v.compare || "";
      const out = v.available <= 0;
      stock.textContent = out ? "نفدت الكمية" : v.available <= 5 ? `متبقي ${v.available} فقط` : "متوفر";
      stock.className = "stock" + (out ? " out" : "");
      add.disabled = out || add.hasAttribute("data-closed");
    };
    if ($("[data-add]").disabled) $("[data-add]").setAttribute("data-closed", "");
    productForm.addEventListener("change", update);
    $$("[data-qty]", productForm).forEach((b) =>
      b.addEventListener("click", () => {
        qtyInput.value = String(Math.max(1, Math.min(100, Number(qtyInput.value || 1) + Number(b.dataset.qty))));
      }),
    );
    productForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const v = current();
      if (!v) return;
      cart.add(v.id, Math.max(1, Math.min(100, Number(qtyInput.value) || 1)));
      toast("تمت الإضافة إلى السلة");
      openDrawer();
    });
    update();
    $$("[data-thumb]").forEach((b) => b.addEventListener("click", () => ($("[data-gallery-main]").src = b.dataset.thumb)));
  }

  // ---------- checkout ----------
  const checkoutRoot = $("[data-checkout]");
  let promoCode = "";
  let lastTotal = 0;

  // ---------- eWAY instalments (demo: the plan is shown and noted on the order; no money moves) ----------
  // Pricing ladder (2–12 months): up to 3 months interest-free, then a monthly rate rising with length.
  const EWAY_MIN = 2;
  const EWAY_MAX = 12;
  const ewayRate = (months) => (months <= 3 ? 0 : months <= 6 ? 0.015 : months <= 9 ? 0.0175 : 0.02);
  let ewayMonths = 3;
  const roundUp = (minor) => (currency === "USD" ? Math.ceil(minor) : Math.ceil(minor / 250) * 250);
  const ewayPlan = (total, months) => {
    const rate = ewayRate(months);
    const fee = Math.round(total * rate * months);
    const each = roundUp((total + fee) / months);
    return { months, rate, fee, each, payable: each * months };
  };
  const monthsLabel = (m) => (m === 2 ? "شهران" : m <= 10 ? `${m} أشهر` : `${m} شهراً`);
  const ewayScheduleHtml = (plan) => {
    const rows = [];
    for (let i = 0; i < plan.months; i++) {
      const d = new Date();
      d.setMonth(d.getMonth() + i);
      const when = i === 0 ? "اليوم" : d.toLocaleDateString("ar-IQ-u-nu-latn", { day: "numeric", month: "long" });
      if (i < 3 || i === plan.months - 1) rows.push(`<li><span>${when}</span><b>${fmt(plan.each)}</b></li>`);
      else if (i === 3 && plan.months > 4) rows.push(`<li class="more"><span>…</span><span>${plan.months - 4} أقساط أخرى</span></li>`);
    }
    const pct = String(+(plan.rate * 100).toFixed(2));
    return `<ol class="eway-steps">${rows.join("")}</ol>
      <div class="row"><span>${plan.rate ? `الرسوم (${pct}٪ شهرياً)` : "الرسوم"}</span><span>${plan.rate ? fmt(plan.fee) : "بدون فوائد"}</span></div>
      <div class="row total"><span>المجموع على ${monthsLabel(plan.months)}</span><strong>${fmt(plan.payable)}</strong></div>`;
  };
  function renderEway() {
    const box = $("[data-eway-plans]");
    if (!box || !lastTotal) return;
    const plan = ewayPlan(lastTotal, ewayMonths);
    const longest = ewayPlan(lastTotal, EWAY_MAX);
    $("[data-eway-teaser]").textContent = `من ${fmt(longest.each)} شهرياً · شهران و٣ أشهر بدون فوائد`;
    $("[data-eway-months-out]").textContent = monthsLabel(ewayMonths);
    const range = $("[data-eway-range]");
    range.value = String(ewayMonths);
    range.style.setProperty("--fill", `${((ewayMonths - EWAY_MIN) / (EWAY_MAX - EWAY_MIN)) * 100}%`);
    $("[data-eway-quote]").innerHTML = `<div><small>القسط الشهري</small><b>${fmt(plan.each)}</b></div>
      <div><small>تدفع اليوم</small><b>${fmt(plan.each)}</b></div>
      <div><small>${plan.rate ? "الرسوم الشهرية" : "الفوائد"}</small><b class="${plan.rate ? "" : "free"}">${plan.rate ? String(+(plan.rate * 100).toFixed(2)) + "٪" : "بدون"}</b></div>`;
    $("[data-eway-schedule]").innerHTML = ewayScheduleHtml(plan);
  }
  const ewayRange = $("[data-eway-range]");
  if (ewayRange)
    ewayRange.addEventListener("input", () => {
      ewayMonths = Math.min(EWAY_MAX, Math.max(EWAY_MIN, Number(ewayRange.value) || 3));
      renderEway();
    });
  async function refreshSummary() {
    const lines = cart.read();
    const target = $("[data-summary-lines]");
    if (!lines.length) {
      target.innerHTML = `<p class="muted">السلة فارغة. <a href="/products">تسوّق الآن</a></p>`;
      $("[data-submit]").disabled = true;
      return;
    }
    const governorate = $("select[name=governorate]").value || undefined;
    try {
      const q = await api("/api/v1/store/quote", { lines, promoCode: promoCode || undefined, governorate });
      target.innerHTML = q.lines.map((l) => lineHtml(l, true)).join("");
      $("[data-sum-subtotal]").textContent = fmt(q.subtotal);
      $("[data-sum-discount]").textContent = q.discount ? "−" + fmt(q.discount) : "—";
      $("[data-sum-delivery]").textContent = governorate ? fmt(q.deliveryFee) : "اختر المحافظة";
      $("[data-sum-total]").textContent = fmt(q.total);
      lastTotal = q.total;
      renderEway();
      $("[data-promo-msg]").textContent = q.promo ? q.promo.message : "";
      $("[data-submit]").disabled = !q.acceptingOrders || q.lines.some((l) => !l.ok);
    } catch (e) {
      target.innerHTML = `<p class="form-error">${esc(e.message)}</p>`;
    }
  }
  if (checkoutRoot) {
    const form = $("[data-checkout-form]");
    const error = $("[data-error]", form);
    let key = sessionStorage.getItem(KEY + ":key") || crypto.randomUUID();
    sessionStorage.setItem(KEY + ":key", key);
    $("select[name=governorate]").addEventListener("change", refreshSummary);
    $("[data-promo-apply]").addEventListener("click", () => {
      promoCode = $("[data-promo]").value.trim();
      refreshSummary();
    });
    const submit = $("[data-submit]");
    const COD_LABEL = "تأكيد الطلب — الدفع عند الاستلام";
    const isEway = () => form.elements.payment && form.elements.payment.value === "eway";
    const syncPayment = () => {
      const plans = $("[data-eway-plans]");
      if (plans) plans.hidden = !isEway();
      submit.textContent = isEway() ? "متابعة مع eWAY" : COD_LABEL;
    };
    $$("input[name=payment]", form).forEach((r) => r.addEventListener("change", syncPayment));

    const placeOrder = async (extraNote) => {
      const fd = new FormData(form);
      submit.disabled = true;
      submit.textContent = "جارٍ إرسال الطلب…";
      try {
        const notes = [fd.get("notes") || "", extraNote || ""].filter(Boolean).join("\n");
        const res = await api("/api/v1/store/checkout", {
          customerName: fd.get("customerName"),
          phone: fd.get("phone"),
          governorate: fd.get("governorate"),
          address: fd.get("address"),
          notes,
          lines: cart.read(),
          promoCode: promoCode || undefined,
          idempotencyKey: key,
        });
        cart.clear();
        sessionStorage.removeItem(KEY + ":key");
        location.href = res.trackingUrl;
      } catch (err) {
        error.textContent = err.message;
        error.hidden = false;
        submit.disabled = false;
        syncPayment();
        refreshSummary();
        throw err;
      }
    };

    // eWAY sheet: phone → code → review → approved → order placed with the plan noted.
    const sheet = $("[data-eway-sheet]");
    const step = (name) => $$("[data-eway-step]", sheet).forEach((el) => (el.hidden = el.dataset.ewayStep !== name));
    const currentPlan = () => ewayPlan(lastTotal, ewayMonths);
    const openSheet = () => {
      const plan = currentPlan();
      $("[data-eway-summary]", sheet).innerHTML = `${fmt(lastTotal)} على ${monthsLabel(plan.months)} — <b>${fmt(plan.each)}</b> شهرياً${plan.rate ? "" : " بدون فوائد"}`;
      $("[data-eway-phone]", sheet).value = new FormData(form).get("phone") || "";
      step("phone");
      sheet.hidden = false;
      $("[data-eway-phone]", sheet).focus();
    };
    if (sheet) {
      $$("[data-eway-close]", sheet).forEach((b) => b.addEventListener("click", () => (sheet.hidden = true)));
      sheet.addEventListener("keydown", (e) => e.key === "Escape" && (sheet.hidden = true));
      $$("[data-eway-next]", sheet).forEach((b) =>
        b.addEventListener("click", () => {
          const next = b.dataset.ewayNext;
          if (next === "otp") {
            const phone = $("[data-eway-phone]", sheet).value.trim();
            if (!/^(\+?964|0)?7\d{9}$/.test(phone.replace(/\s/g, ""))) return toast("اكتب رقم هاتف عراقي صحيح");
            $("[data-eway-phone-echo]", sheet).textContent = phone;
            step("otp");
            $("[data-eway-otp]", sheet).focus();
          } else if (next === "check") {
            if (!/^\d{4}$/.test($("[data-eway-otp]", sheet).value)) return toast("أدخل الرمز المكوّن من ٤ أرقام");
            step("check");
            setTimeout(() => {
              $("[data-eway-final]", sheet).innerHTML = ewayScheduleHtml(currentPlan());
              step("approved");
            }, 1400);
          }
        }),
      );
      $("[data-eway-pay]", sheet).addEventListener("click", async (e) => {
        const btn = e.currentTarget;
        const plan = currentPlan();
        btn.disabled = true;
        btn.textContent = "جارٍ إكمال الطلب…";
        try {
          await placeOrder(
            `الدفع: eWAY أقساط (تجريبي) — ${monthsLabel(plan.months)} × ${fmt(plan.each)}، المجموع ${fmt(plan.payable)}. الهاتف: ${$("[data-eway-phone]", sheet).value.trim()}`,
          );
        } catch {
          sheet.hidden = true;
          btn.disabled = false;
          btn.textContent = "ادفع القسط الأول وأكمل الطلب";
        }
      });
    }

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      error.hidden = true;
      if (!form.reportValidity()) return;
      if (isEway() && sheet) return openSheet();
      placeOrder().catch(() => {});
    });
    refreshSummary();
  }

  // ---------- platform forms ----------
  const formJson = (form) => Object.fromEntries(new FormData(form).entries());
  const signup = $("[data-signup]");
  signup?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const error = $("[data-error]", signup);
    error.hidden = true;
    try {
      const res = await api("/api/v1/platform/signup", formJson(signup));
      location.href = res.adminUrl;
    } catch (err) {
      error.textContent = err.message;
      error.hidden = false;
    }
  });
  const portal = $("[data-portal-login]");
  portal?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const error = $("[data-error]", portal);
    error.hidden = true;
    try {
      const res = await api("/api/v1/platform/login", formJson(portal));
      location.href = res.next;
    } catch (err) {
      error.textContent = err.message;
      error.hidden = false;
    }
  });

  // Current-page highlight for header and mobile nav, and the mobile search shortcut.
  const here = location.pathname.startsWith("/c/") || location.pathname.startsWith("/p/") ? "/products" : location.pathname;
  $$("[data-nav]").forEach((a) => a.dataset.nav === here && a.setAttribute("aria-current", "page"));
  $$("[data-search-focus]").forEach((b) =>
    b.addEventListener("click", () => {
      const input = $("[data-search]");
      if (!input || getComputedStyle(input.closest("form")).display === "none") location.href = "/products";
      else {
        input.scrollIntoView({ block: "center" });
        input.focus();
      }
    }),
  );
  $$("[data-autosubmit]").forEach((el) => el.addEventListener("change", () => el.form.submit()));

  // ---------- home sections: slideshow, countdown, video ----------
  $$("[data-slides]").forEach((box) => {
    const track = $("[data-slides-track]", box);
    const dots = $$("[data-slides-dots] button", box);
    const count = track.children.length;
    const index = () => Math.round(Math.abs(track.scrollLeft) / Math.max(1, track.clientWidth));
    const go = (i) => {
      const dir = getComputedStyle(track).direction === "rtl" ? -1 : 1;
      track.scrollTo({ left: dir * ((i + count) % count) * track.clientWidth });
    };
    const mark = () => dots.forEach((d, i) => d.classList.toggle("on", i === index()));
    track.addEventListener("scroll", () => requestAnimationFrame(mark), { passive: true });
    dots.forEach((d, i) => d.addEventListener("click", () => go(i)));
    mark();
    if (box.hasAttribute("data-autoplay") && count > 1 && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      let paused = false;
      box.addEventListener("pointerenter", () => (paused = true));
      box.addEventListener("pointerleave", () => (paused = false));
      setInterval(() => !paused && !document.hidden && go(index() + 1), 5000);
    }
  });

  $$("[data-countdown]").forEach((box) => {
    const end = new Date(box.dataset.countdown).getTime();
    if (Number.isNaN(end)) return;
    const put = (k, v) => {
      const el = $(`[data-cd="${k}"]`, box);
      if (el) el.textContent = String(v).padStart(2, "0");
    };
    const tick = () => {
      let left = Math.max(0, Math.floor((end - Date.now()) / 1000));
      if (left === 0) box.classList.add("ended");
      put("d", Math.floor(left / 86400));
      left %= 86400;
      put("h", Math.floor(left / 3600));
      left %= 3600;
      put("m", Math.floor(left / 60));
      put("s", left % 60);
    };
    tick();
    setInterval(tick, 1000);
  });

  // YouTube loads only when the visitor presses play (privacy + speed).
  $$("[data-video]").forEach((box) =>
    $(".video-play", box)?.addEventListener("click", () => {
      const id = box.dataset.video;
      if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return;
      const frame = document.createElement("iframe");
      frame.src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`;
      frame.allow = "autoplay; encrypted-media; picture-in-picture";
      frame.allowFullscreen = true;
      frame.title = "فيديو";
      box.replaceChildren(frame);
    }),
  );

  // ---------- Studio preview (inside the dashboard iframe) ----------
  if ($("[data-preview]") && window.parent !== window) {
    document.documentElement.classList.add("studio");
    document.body.classList.add("studio");
    const SCROLL = "sumah-studio-scroll:" + new URLSearchParams(location.search).get("preview");
    const saved = Number(sessionStorage.getItem(SCROLL));
    if (saved) window.scrollTo(0, saved);
    addEventListener("scroll", () => sessionStorage.setItem(SCROLL, String(window.scrollY)), { passive: true });
    const send = (msg) => window.parent.postMessage({ source: "sumah-preview", ...msg }, location.origin);
    const mark = (id) => $$("[data-sid]").forEach((el) => el.classList.toggle("studio-on", el.dataset.sid === id));
    document.addEventListener(
      "click",
      (e) => {
        const sec = e.target.closest("[data-sid]");
        if (e.target.closest("a, button, summary")) e.preventDefault();
        if (!sec) return;
        e.preventDefault();
        mark(sec.dataset.sid);
        send({ type: "select", id: sec.dataset.sid });
      },
      true,
    );
    addEventListener("message", (e) => {
      if (e.origin !== location.origin || !e.data || e.data.source !== "sumah-studio") return;
      if (e.data.type === "focus") {
        mark(e.data.id);
        const el = $(`[data-sid="${CSS.escape(e.data.id || "")}"]`);
        if (el && e.data.scroll) el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    });
    send({ type: "ready" });
  }
  renderCount();
})();
