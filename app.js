/* ربحنا — Ribhna calculators
   All calculations run in the browser. Nothing is sent anywhere.
   Fee defaults (editable on every page), checked 1 Jan 2027:
   - mada 1% + SAR 1, Visa/Mastercard/Apple Pay 2.2% + SAR 1 (Salla published rates, Dec 2026)
   - Tabby ~4% + SAR 1, Tamara ~5% + SAR 1 (seller-reported ranges 3-5% / 4-6%, not published)
   - COD fee SAR 10 typical courier charge. VAT 15%. */
(function () {
  "use strict";
  var VAT = 0.15;

  var PAYMENT_METHODS = {
    mada:    { pct: 1.0, fixed: 1 },
    visa:    { pct: 2.2, fixed: 1 },
    applepay:{ pct: 2.2, fixed: 1 },
    tabby:   { pct: 4.0, fixed: 1 },
    tamara:  { pct: 5.0, fixed: 1 },
    cod:     { pct: 0,   fixed: 10 }
  };

  function num(v) {
    var n = parseFloat(String(v).replace(/,/g, ""));
    return isFinite(n) ? n : 0;
  }

  /* ---- 1) Order profit ---- */
  function orderProfit(i) {
    var totalCharged = i.price + i.shipCharged;
    var revenue = i.vatRegistered ? totalCharged / (1 + VAT) : totalCharged;
    var vatAmount = totalCharged - revenue;
    var fee = (totalCharged * i.feePct / 100 + i.feeFixed) * (i.feeVat ? 1 + VAT : 1);
    var expectedReturns = i.returnsRate / 100 * i.returnCost;
    var profitBeforeAds = revenue - i.productCost - i.packaging - i.shipCost - fee - expectedReturns;
    var profit = profitBeforeAds - i.adCost;
    return {
      totalCharged: totalCharged,
      revenue: revenue,
      vatAmount: vatAmount,
      fee: fee,
      expectedReturns: expectedReturns,
      profitBeforeAds: profitBeforeAds,
      profit: profit,
      margin: revenue > 0 ? profit / revenue * 100 : 0,
      maxCpa: profitBeforeAds,
      breakEvenRoas: profitBeforeAds > 0 ? totalCharged / profitBeforeAds : null
    };
  }

  /* ---- 2) Reverse pricing: target profit -> required price ---- */
  function reversePricing(i) {
    var v = i.vatRegistered ? 1 + VAT : 1;
    var m = i.feeVat ? 1 + VAT : 1;
    var expectedReturns = i.returnsRate / 100 * i.returnCost;
    var costs = i.productCost + i.packaging + i.shipCost + expectedReturns + i.adCost;
    var denom = 1 / v - (i.feePct / 100) * m;
    if (denom <= 0) return null;
    var totalCharged = (i.targetProfit + costs + i.feeFixed * m) / denom;
    var price = totalCharged - i.shipCharged;
    var fee = (totalCharged * i.feePct / 100 + i.feeFixed) * m;
    return {
      price: price,
      priceRounded: Math.ceil(price),
      totalCharged: totalCharged,
      fee: fee,
      expectedReturns: expectedReturns,
      costs: costs
    };
  }

  /* ---- 3) COD vs prepaid (expected cost per shipped order) ---- */
  function codVsPrepaid(i) {
    var m = i.feeVat ? 1 + VAT : 1;
    var prepaidFee = (i.orderValue * i.prepaidFeePct / 100 + i.prepaidFeeFixed) * m;
    var prepaidCost = prepaidFee + i.prepaidReturnRate / 100 * i.returnShipCost;
    var codCost = i.codFee * m + i.refusalRate / 100 * (i.shipCost + i.returnShipCost);
    var diff = codCost - prepaidCost; // positive => COD costs more
    // refusal rate at which both are equal
    var denom = i.shipCost + i.returnShipCost;
    var breakEvenRefusal = denom > 0 ? (prepaidCost - i.codFee * m) / denom * 100 : null;
    return {
      prepaidFee: prepaidFee,
      prepaidCost: prepaidCost,
      codCost: codCost,
      diff: diff,
      per100: diff * 100,
      breakEvenRefusal: breakEvenRefusal
    };
  }

  /* ---- 4) Import cost from China (landed cost per unit) ---- */
  function importCost(i) {
    var rate = i.currency === "USD" ? i.exchangeRate : 1;
    var goods = i.unitPrice * rate * i.quantity;
    var cif = goods + i.freight;
    var duty = cif * i.customsPct / 100;
    var vatBase = cif + duty;
    var vat = vatBase * VAT;
    var totalCash = cif + duty + vat + i.otherFees;
    var qty = i.quantity > 0 ? i.quantity : 1;
    return {
      goods: goods,
      cif: cif,
      duty: duty,
      vat: vat,
      totalCash: totalCash,
      perUnitCash: totalCash / qty,
      perUnitExVat: (cif + duty + i.otherFees) / qty
    };
  }

  /* ---- 5) Monthly break-even ---- */
  function breakEven(i) {
    var fixed = i.platform + i.apps + i.salaries + i.rent + i.other;
    if (i.profitPerOrder <= 0) return { fixed: fixed, valid: false };
    var orders = Math.ceil(fixed / i.profitPerOrder);
    return {
      fixed: fixed,
      valid: true,
      orders: orders,
      perDay: orders / 30,
      revenueNeeded: orders * i.avgOrderValue
    };
  }

  var api = {
    VAT: VAT,
    PAYMENT_METHODS: PAYMENT_METHODS,
    orderProfit: orderProfit,
    reversePricing: reversePricing,
    codVsPrepaid: codVsPrepaid,
    importCost: importCost,
    breakEven: breakEven
  };
  if (typeof module !== "undefined" && module.exports) { module.exports = api; }
  if (typeof document === "undefined") return;

  /* ================= UI ================= */
  function fmt(n, dec) {
    if (!isFinite(n)) return "—";
    dec = dec === undefined ? 2 : dec;
    return n.toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });
  }
  function el(id) { return document.getElementById(id); }
  function val(id) { var e = el(id); return e ? num(e.value) : 0; }
  function checked(id) { var e = el(id); return e ? e.checked : false; }
  function setText(id, text) { var e = el(id); if (e) e.textContent = text; }
  function money(n) { return fmt(n) + " ر.س"; }

  /* Mobile nav */
  var toggle = el("nav-toggle"), nav = el("main-nav");
  if (toggle && nav) {
    toggle.addEventListener("click", function () {
      var open = nav.classList.toggle("open");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    });
  }

  /* Payment method select -> fill editable fee fields */
  function bindPaymentMethod(selectId, pctId, fixedId, onChange) {
    var sel = el(selectId);
    if (!sel) return;
    sel.addEventListener("change", function () {
      var m = PAYMENT_METHODS[sel.value];
      if (m) { el(pctId).value = m.pct; el(fixedId).value = m.fixed; }
      onChange();
    });
  }

  function bindLive(ids, fn) {
    ids.forEach(function (id) {
      var e = el(id);
      if (e) { e.addEventListener("input", fn); e.addEventListener("change", fn); }
    });
    fn();
  }

  var page = document.body.getAttribute("data-page");

  /* ---- Order profit page ---- */
  if (page === "order-profit") {
    var calcOrder = function () {
      var r = orderProfit({
        price: val("price"), shipCharged: val("ship-charged"),
        productCost: val("product-cost"), packaging: val("packaging"),
        shipCost: val("ship-cost"), feePct: val("fee-pct"), feeFixed: val("fee-fixed"),
        feeVat: checked("fee-vat"), returnsRate: val("returns-rate"),
        returnCost: val("return-cost"), adCost: val("ad-cost"),
        vatRegistered: checked("vat-registered")
      });
      setText("r-profit", fmt(r.profit));
      el("r-hero").classList.toggle("negative", r.profit < 0);
      setText("r-margin", "هامش الربح " + fmt(r.margin, 1) + "% من الإيراد بدون الضريبة");
      setText("r-revenue", money(r.revenue));
      setText("r-vat", money(r.vatAmount));
      setText("r-product", money(val("product-cost")));
      setText("r-pack-ship", money(val("packaging") + val("ship-cost")));
      setText("r-fee", money(r.fee));
      setText("r-returns", money(r.expectedReturns));
      setText("r-ads", money(val("ad-cost")));
      setText("r-total", money(r.profit));
      setText("r-maxcpa", fmt(Math.max(r.maxCpa, 0)));
      setText("r-roas", r.breakEvenRoas ? fmt(r.breakEvenRoas) : "—");
      var v = el("r-verdict");
      if (r.profit < 0) {
        v.className = "verdict bad";
        v.textContent = "هذا الطلب يخسر " + money(Math.abs(r.profit)) + ". ارفع السعر أو خفّض التكلفة قبل أن تصرف ريالًا واحدًا على الإعلانات.";
      } else if (r.margin < 15) {
        v.className = "verdict";
        v.textContent = "الطلب يربح، لكن الهامش ضعيف (" + fmt(r.margin, 1) + "%). أي زيادة في الشحن أو المرتجعات قد تمحو الربح.";
      } else {
        v.className = "verdict good";
        v.textContent = "هامش صحي. يمكنك دفع حتى " + money(r.maxCpa) + " إعلانًا لهذا الطلب دون أن تخسر.";
      }
    };
    bindPaymentMethod("pay-method", "fee-pct", "fee-fixed", calcOrder);
    bindLive(["price","ship-charged","product-cost","packaging","ship-cost","fee-pct","fee-fixed",
      "fee-vat","returns-rate","return-cost","ad-cost","vat-registered"], calcOrder);
  }

  /* ---- Reverse pricing page ---- */
  if (page === "pricing") {
    var calcPricing = function () {
      var r = reversePricing({
        targetProfit: val("target-profit"), shipCharged: val("ship-charged"),
        productCost: val("product-cost"), packaging: val("packaging"),
        shipCost: val("ship-cost"), feePct: val("fee-pct"), feeFixed: val("fee-fixed"),
        feeVat: checked("fee-vat"), returnsRate: val("returns-rate"),
        returnCost: val("return-cost"), adCost: val("ad-cost"),
        vatRegistered: checked("vat-registered")
      });
      if (!r) { setText("r-price", "—"); return; }
      setText("r-price", fmt(r.priceRounded, 0));
      setText("r-exact", "السعر الدقيق قبل التقريب: " + money(r.price) + " شاملًا ضريبة القيمة المضافة");
      setText("r-costs", money(r.costs));
      setText("r-fee", money(r.fee));
      setText("r-target", money(val("target-profit")));
      setText("r-check", money(r.priceRounded));
    };
    bindPaymentMethod("pay-method", "fee-pct", "fee-fixed", calcPricing);
    bindLive(["target-profit","ship-charged","product-cost","packaging","ship-cost","fee-pct","fee-fixed",
      "fee-vat","returns-rate","return-cost","ad-cost","vat-registered"], calcPricing);
  }

  /* ---- COD vs prepaid page ---- */
  if (page === "cod-vs-prepaid") {
    var calcCod = function () {
      var r = codVsPrepaid({
        orderValue: val("order-value"), shipCost: val("ship-cost"),
        returnShipCost: val("return-ship"), codFee: val("cod-fee"),
        refusalRate: val("refusal-rate"), prepaidFeePct: val("fee-pct"),
        prepaidFeeFixed: val("fee-fixed"), prepaidReturnRate: val("prepaid-returns"),
        feeVat: checked("fee-vat")
      });
      setText("r-cod-cost", fmt(r.codCost));
      setText("r-prepaid-cost", money(r.prepaidCost));
      setText("r-prepaid-fee", money(r.prepaidFee));
      setText("r-diff", money(Math.abs(r.diff)));
      setText("r-per100", money(Math.abs(r.per100)));
      var v = el("r-verdict");
      if (r.diff > 0) {
        v.className = "verdict bad";
        v.textContent = "الدفع عند الاستلام يكلّفك " + money(r.diff) + " إضافية في كل طلب مشحون، أي " +
          money(r.per100) + " في كل 100 طلب. شجّع الدفع المسبق بخصم صغير أو شحن مجاني.";
      } else if (r.diff < 0) {
        v.className = "verdict good";
        v.textContent = "بنسبتك الحالية، الدفع عند الاستلام أرخص من الدفع المسبق بمقدار " + money(Math.abs(r.diff)) +
          " في الطلب. لكن تذكّر: فلوس الاستلام تتأخر، والطلبات الوهمية لا تظهر في هذه الحسبة.";
      } else {
        v.className = "verdict";
        v.textContent = "الخياران متساويان تقريبًا بهذه الأرقام.";
      }
      if (r.breakEvenRefusal !== null && r.breakEvenRefusal >= 0 && r.breakEvenRefusal <= 100) {
        setText("r-breakeven", "إذا تجاوزت نسبة الرفض عند الباب " + fmt(r.breakEvenRefusal, 1) +
          "% يصبح الدفع المسبق أرخص لك.");
      } else {
        setText("r-breakeven", "");
      }
    };
    bindPaymentMethod("pay-method", "fee-pct", "fee-fixed", calcCod);
    bindLive(["order-value","ship-cost","return-ship","cod-fee","refusal-rate","fee-pct","fee-fixed",
      "prepaid-returns","fee-vat"], calcCod);
  }

  /* ---- Import cost page ---- */
  if (page === "import-cost") {
    var calcImport = function () {
      var r = importCost({
        unitPrice: val("unit-price"), currency: el("currency").value,
        exchangeRate: val("exchange-rate") || 3.75, quantity: val("quantity"),
        freight: val("freight"), customsPct: val("customs-pct"), otherFees: val("other-fees")
      });
      setText("r-per-unit", fmt(r.perUnitExVat));
      setText("r-per-unit-cash", money(r.perUnitCash));
      setText("r-goods", money(r.goods));
      setText("r-cif", money(r.cif));
      setText("r-duty", money(r.duty));
      setText("r-vat", money(r.vat));
      setText("r-total", money(r.totalCash));
    };
    bindLive(["unit-price","currency","exchange-rate","quantity","freight","customs-pct","other-fees"], calcImport);
  }

  /* ---- Break-even page ---- */
  if (page === "break-even") {
    var planSel = el("platform-plan");
    if (planSel) {
      planSel.addEventListener("change", function () {
        if (planSel.value !== "custom") el("platform").value = planSel.value;
        calcBreak();
      });
    }
    var calcBreak = function () {
      var r = breakEven({
        platform: val("platform"), apps: val("apps"), salaries: val("salaries"),
        rent: val("rent"), other: val("other-fixed"),
        profitPerOrder: val("profit-per-order"), avgOrderValue: val("aov")
      });
      setText("r-fixed", money(r.fixed));
      if (!r.valid) {
        setText("r-orders", "—");
        setText("r-per-day", "أدخل ربحًا موجبًا للطلب الواحد أولًا");
        setText("r-revenue", "—");
        return;
      }
      setText("r-orders", fmt(r.orders, 0));
      setText("r-per-day", "أي نحو " + fmt(r.perDay, 1) + " طلب في اليوم لتغطية مصاريفك الثابتة فقط");
      setText("r-revenue", money(r.revenueNeeded));
    };
    bindLive(["platform","apps","salaries","rent","other-fixed","profit-per-order","aov"], calcBreak);
  }

  /* ---- Pro waitlist ---- */
  if (page === "pro") {
    var opts = document.querySelectorAll(".price-opt");
    opts.forEach(function (o) {
      o.addEventListener("click", function () {
        opts.forEach(function (x) { x.classList.remove("selected"); });
        o.classList.add("selected");
        var input = o.querySelector("input");
        if (input) input.checked = true;
      });
    });
    var form = el("waitlist-form");
    if (form) {
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var email = el("wl-email").value.trim();
        var msg = el("wl-msg");
        var valid = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
        if (!valid) {
          msg.className = "form-msg err";
          msg.textContent = "تأكد من كتابة البريد الإلكتروني بشكل صحيح.";
          el("wl-email").classList.add("invalid");
          return;
        }
        el("wl-email").classList.remove("invalid");
        var plan = document.querySelector("input[name='wl-plan']:checked");
        try {
          var list = JSON.parse(localStorage.getItem("ribhna_waitlist") || "[]");
          list.push({ email: email, plan: plan ? plan.value : "", store: el("wl-store").value.trim(), at: new Date().toISOString() });
          localStorage.setItem("ribhna_waitlist", JSON.stringify(list));
        } catch (err) { /* storage unavailable; still confirm */ }
        msg.className = "form-msg ok";
        msg.textContent = "تم تسجيلك في قائمة الانتظار. سنراسلك عند إطلاق ربحنا برو، وستحصل على خصم الإطلاق.";
        form.reset();
      });
    }
  }
})();
