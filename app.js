
(() => {
  "use strict";

  const c = window.ESTIMATE_CONFIG;
  const $ = id => document.getElementById(id);
  const yen = n => "¥" + Math.round(n).toLocaleString("ja-JP");
  const esc = s => String(s ?? "").replace(/[&<>"']/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;",
    '"': "&quot;", "'": "&#39;"
  }[ch]));

  const quantityOptionIds = [
    "expression", "hair", "top", "bottom",
    "shoes", "accessory", "full_outfit"
  ];

  $("site-title").textContent = c.siteName || "ILLUSTRATION ORDER";
  $("site-subtitle").textContent = c.subtitle || "かんたんお見積もり";

  // キャンペーン割引（設定は config.js の campaign）
  // enabled が false、または期間外の場合は表示しない。
  const campaign = c.campaign || {};
  const campaignAmount = Math.max(0, Number(campaign.amount || 0));
  const parseDateOnly = s => {
    if (!s) return null;
    const d = new Date(`${s}T00:00:00`);
    return Number.isNaN(d.getTime()) ? null : d;
  };
  const campaignStart = parseDateOnly(campaign.startDate);
  const campaignEnd = parseDateOnly(campaign.endDate);
  const todayOnly = new Date();
  todayOnly.setHours(0, 0, 0, 0);
  const campaignActive = campaign.enabled !== false
    && campaignAmount > 0
    && (!campaignStart || todayOnly >= campaignStart)
    && (!campaignEnd || todayOnly <= campaignEnd);
  const campaignName = campaign.name || "キャンペーン割引";

  if (campaignActive && $("campaign-banner")) {
    $("campaign-banner").textContent = campaign.label
      || `${campaign.endDate || ""}受付分まで ${yen(campaignAmount)}OFFキャンペーン中`;
    $("campaign-banner").hidden = false;
  }

  // 受付状況（availability.json）
  // 空き割合とstatusだけを表示する。読み込めない場合は欄自体を出さない。
  // freePoints は単純な月の空き点数ではなく、納期に余裕のある既存依頼を
  // 後ろの月へずらす調整をした後の「実効空き点数」。自動更新ジョブが
  // その調整込みで計算して入れる前提で、サイト側は必要点数との比較のみ行う。
  let availabilityMonths = null;
  let lastWorkPoints = 0;

  const availabilityStatus = ratio =>
    ratio >= 0.5 ? "空きあり" : ratio >= 0.2 ? "残りわずか" : "満枠";

  function renderEstimateAvailability() {
    const el = $("estimate-availability");
    if (!el) return;
    if (!availabilityMonths || !(lastWorkPoints > 0)) {
      el.hidden = true;
      el.textContent = "";
      return;
    }
    const pointsText = Number.isInteger(lastWorkPoints)
      ? String(lastWorkPoints)
      : lastWorkPoints.toFixed(1);
    const fit = availabilityMonths.find(
      m => Number(m.freePoints) >= lastWorkPoints
    );
    el.textContent = fit
      ? `この内容は約${pointsText}点分の作業量です。${fit.label}納品なら空きありです♡`
      : `この内容は約${pointsText}点分の作業量です。現在混み合っています。お気軽にご相談ください。`;
    el.hidden = false;
  }

  fetch("availability.json", { cache: "no-cache" })
    .then(res => {
      if (!res.ok) throw new Error(`availability ${res.status}`);
      return res.json();
    })
    .then(data => {
      const months = Array.isArray(data?.months) ? data.months : [];
      const valid = months
        .filter(m => m && typeof m.month === "string")
        .map(m => {
          const ratio = Math.min(1, Math.max(0, Number(m.freeRatio) || 0));
          const monthNumber = Number(m.month.slice(5, 7));
          return {
            month: m.month,
            label: typeof m.label === "string" && m.label
              ? m.label
              : `${monthNumber}月`,
            freeRatio: ratio,
            freePoints: Math.max(0, Number(m.freePoints) || 0),
            status: ["空きあり", "残りわずか", "満枠"].includes(m.status)
              ? m.status
              : availabilityStatus(ratio)
          };
        });
      if (!valid.length || !$("availability") || !$("availability-list")) return;
      availabilityMonths = valid;
      $("availability-list").innerHTML = valid.map(m => {
        const percent = Math.round(m.freeRatio * 100);
        const statusClass = m.status === "空きあり"
          ? "is-open"
          : m.status === "残りわずか" ? "is-low" : "is-full";
        return `
        <div class="availability-row">
          <span class="availability-month">${esc(m.label)}</span>
          <span class="availability-bar" role="img" aria-label="${esc(m.label)} 空き${percent}% ${esc(m.status)}">
            <span class="availability-fill ${statusClass}" style="width:${percent}%"></span>
          </span>
          <span class="availability-status ${statusClass}">空き${percent}%・${esc(m.status)}</span>
        </div>`;
      }).join("");
      $("availability").hidden = false;
      renderEstimateAvailability();
    })
    .catch(() => {
      availabilityMonths = null;
      if ($("availability")) $("availability").hidden = true;
      renderEstimateAvailability();
    });

  // 基本メニュー
  $("menu-list").innerHTML = c.menus.map((m, i) => `
    <label class="choice">
    <input type="radio" name="menu" value="${esc(m.id)}">
      <span class="choice-text">
        <span class="choice-name">${esc(m.name)}</span>
        <span class="desc">${esc(m.description || "")}</span>
      </span>
      <span class="price">${yen(m.price)}〜</span>
    </label>
  `).join("");

  // 固定料金オプション
  // config.js で group が同じオプションは排他（ラジオ）で、
  // グループの先頭に「なし」も選べる行を出す。
  const optionGroupLabels = {
    design: "キャラクターデザイン",
    background: "背景",
    single_background: "一枚絵用背景",
    decoration: "装飾"
  };
  const seenOptionGroups = new Set();
  $("option-list").innerHTML = (c.options || []).map(o => {
    if (quantityOptionIds.includes(o.id)) {
      return `
        <div class="choice quantity-choice">
          <span class="choice-text">
            <span class="choice-name">${esc(o.name)}</span>
            <span class="desc">${esc(o.description || "")}</span>
            <span class="desc">1点：${yen(o.price)}</span>
          </span>
          <div style="display:flex;align-items:center;gap:8px;flex-shrink:0">
            <button type="button" data-qty-action="minus"
              data-option-id="${esc(o.id)}"
              aria-label="${esc(o.name)}を1点減らす"
              style="min-width:36px;min-height:36px">−</button>
            <span data-qty-count="${esc(o.id)}"
              style="min-width:20px;text-align:center">0</span>
            <button type="button" data-qty-action="plus"
              data-option-id="${esc(o.id)}"
              aria-label="${esc(o.name)}を1点増やす"
              style="min-width:36px;min-height:36px">＋</button>
          </div>
        </div>
      `;
    }

    const input = o.group
      ? `<input type="radio" name="option-group-${esc(o.group)}"
           data-option-id="${esc(o.id)}" value="${esc(o.id)}">`
      : `<input type="checkbox" name="option"
           data-option-id="${esc(o.id)}" value="${esc(o.id)}">`;

    let noneRow = "";
    if (o.group && !seenOptionGroups.has(o.group)) {
      seenOptionGroups.add(o.group);
      const groupLabel = optionGroupLabels[o.group] || o.group;
      noneRow = `
        <label class="choice">
          <input type="radio" name="option-group-${esc(o.group)}" value="" checked>
          <span class="choice-text">
            <span class="choice-name">${esc(groupLabel)}：なし</span>
            <span class="desc">追加なし</span>
          </span>
          <span class="price">＋${yen(0)}</span>
        </label>
      `;
    }

    return noneRow + `
      <label class="choice">
        ${input}
        <span class="choice-text">
          <span class="choice-name">${esc(o.name)}</span>
          <span class="desc">${esc(o.description || "")}</span>
        </span>
        <span class="price">＋${yen(o.price)}</span>
      </label>
    `;
  }).join("");

  // リピーター割引・割合加算
  const repeat2 = (c.discounts || []).find(d => d.id === "repeat2");
  const repeat3 = (c.discounts || []).find(d => d.id === "repeat3");

  $("option-list").insertAdjacentHTML("afterend", `
    <section class="estimate-extra">
      <h3>リピーター割引</h3>
      <p>今回のご依頼が何回目か選択してください。</p>
      <label for="repeat-level">依頼回数</label>
      <select id="repeat-level">
        <option value="0">初回（割引なし）</option>
        <option value="2">2回目（${Number(repeat2?.value ?? 5)}%割引）</option>
        <option value="3">3回目以降（${Number(repeat3?.value ?? 10)}%割引）</option>
      </select>
      ${campaignActive ? `
      <h3>キャンペーン</h3>
      <label class="choice">
        <input type="checkbox" id="campaign-apply">
        <span class="choice-text">
          <span class="choice-name">キャンペーン適用（−${yen(campaignAmount)}）</span>
          <span class="desc">${esc(campaign.label || "")}</span>
          <span class="desc">${esc(campaign.description || "リピ割とは併用できません（大きい方の割引が適用されます）。")}</span>
        </span>
        <span class="price">−${yen(campaignAmount)}</span>
      </label>
      ` : ""}
      <h3>割合加算オプション</h3>
      <div id="percentage-list"></div>
    </section>
  `);

  $("percentage-list").innerHTML = (c.percentageOptions || []).map(o => {
    const hasRateRange = Number(o.maxRate) > Number(o.rate);
    const rateSelect = hasRateRange ? `
      <label>加算率
        <select class="percentage-rate" data-id="${esc(o.id)}" disabled>
          ${Array.from(
            { length: Math.round((Number(o.maxRate) - Number(o.rate)) * 100) + 1 },
            (_, i) => {
              const rate = Math.round((Number(o.rate) + i / 100) * 100) / 100;
              return `<option value="${rate}" ${rate === Number(o.rate) ? "selected" : ""}>${Math.round(rate * 100)}%</option>`;
            }
          ).join("")}
        </select>
      </label>
    ` : "";

    return `
      <label class="choice">
        <input type="checkbox" name="percentageOption" value="${esc(o.id)}">
        <span class="choice-text">
          <span class="choice-name">${esc(o.name)}</span>
          <span class="desc">${esc(o.description || "")}</span>
        </span>
        <span class="price">＋${Math.round(Number(o.rate) * 100)}%〜</span>
      </label>
      ${rateSelect}
    `;
  }).join("");

  // 支払い方法（手数料率は config.js の paymentMethods）
  const paymentMethods = (c.paymentMethods && c.paymentMethods.length)
    ? c.paymentMethods
    : [{ id: "direct", name: "直接振込（法人向け）", feeRate: 0, description: "手数料なし" }];
  const defaultPaymentId =
    (paymentMethods.find(m => Number(m.feeRate || 0) === 0) || paymentMethods[0]).id;
  const feeRateText = rate =>
    `${(Number(rate || 0) * 100).toFixed(2).replace(/\.?0+$/, "")}%`;

  $("payment-method-list").innerHTML = paymentMethods.map(m => `
    <label class="choice">
      <input type="radio" name="payment-method" value="${esc(m.id)}"
        ${m.id === defaultPaymentId ? "checked" : ""}>
      <span class="choice-text">
        <span class="choice-name">${esc(m.name)}</span>
        <span class="desc">${esc(m.description || "")}</span>
      </span>
      <span class="price">${Number(m.feeRate || 0) > 0 ? "手数料" + feeRateText(m.feeRate) : "手数料なし"}</span>
    </label>
  `).join("");

  $("notes-list").innerHTML = (c.notes || [])
    .map(n => `<li>${esc(n)}</li>`).join("");

  const pay = $("payment-date");
  const due = $("delivery-date");

  const daysBetween = (a, b) =>
    Math.round(
      (new Date(b + "T00:00:00Z") - new Date(a + "T00:00:00Z")) / 86400000
    );

  const calcRule = (base, r) => {
    let n = r.type === "percent"
      ? base * Number(r.value) / 100
      : Number(r.value);

    if (r.maxAmount != null && Number.isFinite(Number(r.maxAmount))) {
      n = Math.min(n, Number(r.maxAmount));
    }

    return Math.max(0, Math.round(n));
  };

  function getQuantity(id) {
    const el = document.querySelector(`[data-qty-count="${CSS.escape(id)}"]`);
    return el ? Math.max(0, Number(el.textContent) || 0) : 0;
  }

  // 実績公開日の表示切り替え
  const publicityDateWrap = $("publicity-date-wrap");
  const publicityDate = $("publicity-date");

  function updatePublicityDate() {
    const selected = document.querySelector(
      'input[name="request-publicity"]:checked'
    )?.value;

    const showDate = selected === "日付指定";
    publicityDateWrap.hidden = !showDate;
    publicityDate.required = showDate;

    if (!showDate) {
      publicityDate.value = "";
    }
  }

  function calculate() {
    const menu = c.menus.find(
  m => m.id === document.querySelector('input[name="menu"]:checked')?.value
) || null;
    const opts = (c.options || [])
      .filter(o => {
        if (quantityOptionIds.includes(o.id)) {
          return getQuantity(o.id) > 0;
        }
        return document.querySelector(
          `input[data-option-id="${CSS.escape(o.id)}"]`
        )?.checked;
      })
      .map(o => ({
        ...o,
        quantity: quantityOptionIds.includes(o.id) ? getQuantity(o.id) : 1,
        amount: Number(o.price || 0) *
          (quantityOptionIds.includes(o.id) ? getQuantity(o.id) : 1)
      }));

   const base = Number(menu?.price || 0)
  + opts.reduce((sum, o) => sum + o.amount, 0);
    const percentages = (c.percentageOptions || [])
      .filter(o => document.querySelector(
        `input[name="percentageOption"][value="${CSS.escape(o.id)}"]`
      )?.checked)
      .map(o => {
        const rateEl = document.querySelector(
          `.percentage-rate[data-id="${CSS.escape(o.id)}"]`
        );
        const rate = rateEl ? Number(rateEl.value) : Number(o.rate);
        return {
          rule: o,
          rate,
          amount: Math.round(base * rate)
        };
      });

    const percentageTotal = percentages.reduce((sum, p) => sum + p.amount, 0);
    const preRushTotal = base + percentageTotal;

    let lead = null;
    let error = "";
    let rush = null;
    let rushAmount = 0;
    const discounts = [];
    let repeatDiscount = null;
    let campaignAppliedAmount = 0;
    let campaignSuppressedByRepeat = false;

    if (pay.value && due.value) {
      lead = daysBetween(pay.value, due.value);

      if (lead < 0) {
        error = "納品希望日は支払い予定日と同じ日、またはそれ以降を選んでください。";
      } else {
        const matches = (c.rushRules || [])
          .filter(r => lead <= Number(r.withinDays))
          .sort((a, b) => Number(a.withinDays) - Number(b.withinDays));

        rush = matches[0] || null;
        if (rush) rushAmount = calcRule(preRushTotal, rush);

        const early = (c.discounts || []).find(d => d.id === "early");
        if (early && lead >= Number(early.minLeadDays || 0)) {
          discounts.push({
            rule: early,
            amount: calcRule(preRushTotal, early)
          });
        }

        const level = $("repeat-level").value;
        const repeatId = level === "2"
          ? "repeat2"
          : level === "3" ? "repeat3" : null;

        if (repeatId) {
          const rule = (c.discounts || []).find(d => d.id === repeatId);
          if (rule) {
            repeatDiscount = {
              rule,
              amount: calcRule(preRushTotal, rule)
            };
            discounts.push(repeatDiscount);
          }
        }
      }
    }

    $("date-message").textContent = error || (
      lead === null
        ? "日程を選ぶと、納期に応じた料金・割引を計算します。"
        : `支払い予定日から納品希望日まで：${lead}日`
    );

    // キャンペーン割引は手数料逆算の前に適用する。
    // リピ割とは併用せず、大きい方の割引だけを適用する。
    if (campaignActive && $("campaign-apply")?.checked && !error) {
      const rawCampaignAmount = Math.min(
        campaignAmount,
        preRushTotal + rushAmount
      );
      if (repeatDiscount && repeatDiscount.amount > rawCampaignAmount) {
        campaignSuppressedByRepeat = true;
      } else {
        if (repeatDiscount) {
          discounts.splice(discounts.indexOf(repeatDiscount), 1);
        }
        campaignAppliedAmount = rawCampaignAmount;
        discounts.push({
          rule: { id: "campaign", name: campaignName },
          amount: campaignAppliedAmount
        });
      }
    }

 const rows = [
  ...(menu ? [
    { label: `基本料金：${menu.name}`, amount: Number(menu.price || 0) }
  ] : []),
  ...opts.map(o => ({
        label: quantityOptionIds.includes(o.id)
          ? `オプション：${o.name} × ${o.quantity}点`
          : `オプション：${o.name}`,
        amount: o.amount
      })),
      ...percentages.map(p => ({
        label: `割合加算：${p.rule.name}（${Math.round(p.rate * 100)}%）`,
        amount: p.amount
      }))
    ];

    if (rush) {
      rows.push({
        label: `特急料金：${rush.name}`,
        amount: rushAmount,
        kind: "rush"
      });
    }

    discounts.forEach(d => rows.push({
      label: d.rule.id === "campaign" ? d.rule.name : `割引：${d.rule.name}`,
      amount: -d.amount,
      kind: "discount"
    }));

    if (campaignSuppressedByRepeat) {
      rows.push({
        label: `${campaignName}（リピ割の方が大きいため未適用）`,
        amount: 0,
        kind: "discount"
      });
    }

    const discountTotal = Math.min(
      discounts.reduce((sum, d) => sum + d.amount, 0),
      preRushTotal + rushAmount
    );

    // final = 制作費の総額（手数料を加算する前）
    const final = error
      ? null
      : Math.max(0, preRushTotal + rushAmount - discountTotal);

    // 支払い方法の手数料を逆算で加算する。
    // 請求額 = 総額 / (1 - 手数料率)（円未満は四捨五入）で、
    // 手数料を引かれた後の手取りが総額通りになる。
    const paymentMethod = paymentMethods.find(m =>
      m.id === document.querySelector('input[name="payment-method"]:checked')?.value
    ) || paymentMethods.find(m => m.id === defaultPaymentId) || paymentMethods[0];
    const feeRate = Math.min(Math.max(Number(paymentMethod?.feeRate || 0), 0), 0.99);
    const billed = final === null
      ? null
      : feeRate > 0 ? Math.round(final / (1 - feeRate)) : final;
    const feeAmount = billed === null ? null : billed - final;

    if (final !== null && rows.length) {
      rows.push({ label: "制作費（小計）", amount: final });
      rows.push({
        label: `支払手数料：${paymentMethod.name}（${feeRateText(feeRate)}）`,
        amount: feeAmount
      });
    }

    $("breakdown").innerHTML = rows.map(r => `
      <div class="line ${r.kind || ""}">
        <span>${esc(r.label)}</span>
        <strong>${r.amount < 0 ? "−" + yen(-r.amount) : yen(r.amount)}</strong>
      </div>
    `).join("");

    $("total").textContent = billed === null ? "日程を確認" : yen(billed);

    // 作業量の点数：基本料金＋固定額オプションの小計（base）から換算する。
    // 割合加算・割引・手数料は含めない。1点=1,750円、0.5点刻み。
    lastWorkPoints = menu && base > 0
      ? Math.round((base / 1750) * 2) / 2
      : 0;
    renderEstimateAvailability();

    // ご依頼内容の取得
    const size = $("request-size").value.trim() || "指定なし";

    const usages = Array.from(
      document.querySelectorAll('input[name="request-usage"]:checked')
    ).map(el => el.value);

    const styleChoice = document.querySelector(
      'input[name="request-style"]:checked'
    )?.value || "未選択";

    const publicity = document.querySelector(
      'input[name="request-publicity"]:checked'
    )?.value || "未選択";

    let publicityText = publicity;
    if (publicity === "日付指定") {
      publicityText = publicityDate.value
        ? `日付指定（${publicityDate.value}以降）`
        : "日付指定（公開可能日未入力）";
    }

    const summary = [
      "【イラスト依頼のお見積もり】",
     `メニュー：${menu ? `${menu.name}（${yen(menu.price)}）` : "選択なし（オプションのみ）"}`,
      ...opts.map(o =>
        `オプション：${o.name}${quantityOptionIds.includes(o.id) ? ` × ${o.quantity}点` : ""}（＋${yen(o.amount)}）`
      ),
      ...percentages.map(p =>
        `割合加算：${p.rule.name}（${Math.round(p.rate * 100)}%・＋${yen(p.amount)}）`
      ),
      `リピーター割引：${
        $("repeat-level").value === "2"
          ? "2回目"
          : $("repeat-level").value === "3" ? "3回目以降" : "初回（なし）"
      }${campaignAppliedAmount > 0 && repeatDiscount ? "（キャンペーン割引適用のため未適用）" : ""}`,
      `支払い予定日：${pay.value || "未指定"}`,
      `納品希望日：${due.value || "未指定"}`,
      ...(lead !== null && !error ? [`日程：${lead}日間`] : []),
      ...(rush && !error ? [`特急料金：${rush.name}（＋${yen(rushAmount)}）`] : []),
      ...discounts.map(d => d.rule.id === "campaign"
        ? `${d.rule.name}（−${yen(d.amount)}）`
        : `割引：${d.rule.name}（−${yen(d.amount)}）`),
      ...(campaignSuppressedByRepeat
        ? [`${campaignName}：リピ割の方が大きいため未適用`]
        : []),
      ...(final === null
        ? [`お見積もり合計：日程を確認してください`]
        : [
            `制作費：${yen(final)}`,
            `支払い方法：${paymentMethod.name}`,
            `支払手数料（${paymentMethod.name}・${feeRateText(feeRate)}）：＋${yen(feeAmount)}`,
            `お見積もり合計（請求額）：${yen(billed)}`
          ]),
      "",
      "【ご依頼内容】",
      `サイズ：${size}`,
      `使用用途：${usages.length ? usages.join("、") : "未選択"}`,
      `絵柄指定：${styleChoice}`,
      `実績公開：${publicityText}`,
      "",
      "【資料添付のお願い】",
      "お見積もりをご依頼いただく際は、参考画像・キャラクター資料・構図資料など、ご依頼内容が分かる資料の添付をお願いいたします。",
      "",
      ...(c.notes || [])
    ].join("\n");

    $("copy-button").dataset.summary = summary;
  }

  // 数量ボタン
  $("option-list").addEventListener("click", event => {
    const button = event.target.closest("[data-qty-action]");
    if (!button) return;

    const count = document.querySelector(
      `[data-qty-count="${CSS.escape(button.dataset.optionId)}"]`
    );
    if (!count) return;

    let quantity = Number(count.textContent) || 0;
    quantity = button.dataset.qtyAction === "plus"
      ? quantity + 1
      : Math.max(0, quantity - 1);

    count.textContent = quantity;
    calculate();
  });

  // 割合加算の選択と加算率
  document.querySelectorAll('input[name="percentageOption"]').forEach(input => {
    input.addEventListener("change", () => {
      const select = document.querySelector(
        `.percentage-rate[data-id="${CSS.escape(input.value)}"]`
      );
      if (select) select.disabled = !input.checked;
      calculate();
    });
  });

  document.querySelectorAll(".percentage-rate").forEach(el => {
    el.addEventListener("change", calculate);
  });

  // 日付初期値
  const today = new Date();
  const format = d =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  const defaultDue = new Date(today);
  defaultDue.setDate(defaultDue.getDate() + Number(c.standardLeadDays || 30));

  pay.value = format(today);
  due.value = format(defaultDue);
  due.min = pay.value;

  pay.addEventListener("change", () => {
    due.min = pay.value;
    calculate();
  });

  due.addEventListener("change", calculate);
  $("repeat-level").addEventListener("change", calculate);
  $("campaign-apply")?.addEventListener("change", calculate);

  document.querySelectorAll(
    'input[name="menu"], input[data-option-id], input[name^="option-group-"], input[name="payment-method"]'
  ).forEach(el => el.addEventListener("change", calculate));

  // 依頼内容の変更をコピー文に反映
  [
    $("request-size"),
    ...document.querySelectorAll('input[name="request-usage"]'),
    ...document.querySelectorAll('input[name="request-style"]'),
    ...document.querySelectorAll('input[name="request-publicity"]'),
    publicityDate
  ].forEach(el => {
    el.addEventListener("input", calculate);
    el.addEventListener("change", () => {
      updatePublicityDate();
      calculate();
    });
  });

  // 実績公開日欄の初期状態
  updatePublicityDate();

  // 見積もりをコピー
  $("copy-button").addEventListener("click", async () => {
    const txt = $("copy-button").dataset.summary || "";

    try {
      await navigator.clipboard.writeText(txt);
      $("copy-status").textContent = "見積もり内容をコピーしました。";
    } catch (e) {
      const ta = document.createElement("textarea");
      ta.value = txt;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();

      $("copy-status").textContent = ok
        ? "見積もり内容をコピーしました。"
        : "コピーできませんでした。画面の内容を手動でコピーしてください。";
    }
  });

  calculate();
})();
