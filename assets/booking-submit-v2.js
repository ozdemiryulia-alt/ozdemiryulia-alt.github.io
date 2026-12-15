(() => {
  "use strict";

  const SCRIPT_URL = "https://script.google.com/macros/s/AKfycbyurzm0hNw58V3CZI7QOz0nhDQtm-9dcJYYrVpO2NOpY08NUGTb4uNtXB6ABQEtB5sU3w/exec";
  const SOURCE = "https://ozdemiryulia-alt.github.io";
  const MONTHS = {
    "января": { code: "jan", index: 0 },
    "февраля": { code: "feb", index: 1 },
    "марта": { code: "mar", index: 2 },
    "апреля": { code: "apr", index: 3 },
    "мая": { code: "may", index: 4 },
    "июня": { code: "jun", index: 5 },
    "июля": { code: "jul", index: 6 },
    "августа": { code: "aug", index: 7 },
    "сентября": { code: "sep", index: 8 },
    "октября": { code: "oct", index: 9 },
    "ноября": { code: "nov", index: 10 },
    "декабря": { code: "dec", index: 11 }
  };
  const inFlight = new Set();

  function text(element) {
    return (element?.textContent || "").trim().replace(/\s+/g, " ");
  }

  function getSummaryValue(label) {
    const details = document.querySelector("#booking .booking-summary .summary-details");
    if (!details) return "";
    for (const row of details.querySelectorAll(":scope > div")) {
      if (text(row.querySelector("small")) === label) return text(row.querySelector("b"));
    }
    return "";
  }

  function getSlot() {
    const dateLabel = getSummaryValue("Дата");
    const timeLabel = getSummaryValue("Время");
    const dateMatch = dateLabel.match(/^(\d{1,2})\s+([а-яё]+)(?:\s+(\d{4}))?/i);
    const timeMatch = timeLabel.match(/^(\d{1,2}):(\d{2})$/);
    if (!dateMatch || !timeMatch) return null;

    const month = MONTHS[dateMatch[2].toLowerCase()];
    if (!month) return null;
    const dayNumber = Number(dateMatch[1]);
    const probe = new Date(Date.UTC(2000, month.index, dayNumber));
    if (probe.getUTCMonth() !== month.index || probe.getUTCDate() !== dayNumber) return null;
    const now = new Date();
    const cutoff = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    let year = dateMatch[3] ? Number(dateMatch[3]) : now.getUTCFullYear();
    let stamp = Date.UTC(year, month.index, dayNumber);
    if (!dateMatch[3]) {
      for (let guard = 0; guard < 3 && stamp < cutoff; guard += 1) {
        year += 1;
        stamp = Date.UTC(year, month.index, dayNumber);
      }
    }
    if (stamp < cutoff || stamp > cutoff + 200 * 864e5) return null;

    const hour = String(Number(timeMatch[1])).padStart(2, "0");
    const minute = timeMatch[2];
    return {
      slotKey: `${month.code}-${String(dayNumber).padStart(2, "0")}|${hour}:${minute}`
    };
  }

  function buildMessengerUrl(payload) {
    const service = payload.service || "Сеанс";
    const dateLabel = getSummaryValue("Дата") || "";
    const timeLabel = getSummaryValue("Время") || "";
    const lines = [
      "Здравствуйте, Юлия! Хочу записаться.",
      "Услуга: " + service,
      "Дата: " + dateLabel,
      "Время: " + timeLabel,
      "Согласие: https://ozdemiryulia-alt.github.io/politika-konfidentsialnosti/"
    ];
    if (payload.name) lines.push("Имя: " + payload.name);
    lines.push("Подтверждение согласия: " + new Date().toISOString());
    const encoded = encodeURIComponent(lines.join("\n"));
    if (payload.channel === "whatsapp") {
      return `https://wa.me/79258898812?text=${encoded}`;
    }
    return `https://t.me/yulia_ozdemir?text=${encoded}`;
  }

  function setStatus(message, tone = "neutral", action = null) {
    const summary = document.querySelector("#booking .booking-summary");
    if (!summary) return;
    let status = document.getElementById("booking-request-status");
    if (!status) {
      status = document.createElement("div");
      status.id = "booking-request-status";
      status.setAttribute("role", "status");
      const note = summary.querySelector(".summary-note");
      (note || summary.lastElementChild).insertAdjacentElement("afterend", status);
    }
    const color = tone === "success"
      ? "background:rgba(20,90,45,.85);color:#fff;border:1px solid rgba(183,230,201,.6);"
      : tone === "error"
        ? "background:rgba(120,30,25,.85);color:#fff;border:1px solid rgba(255,214,208,.6);"
        : "background:rgba(255,255,255,.15);color:#fff;border:1px solid rgba(255,255,255,.2);";
    status.style.cssText = `margin:14px 0 0;padding:14px;border-radius:12px;font:14px/1.5 Arial,sans-serif;${color}`;
    status.innerHTML = "";

    const textNode = document.createElement("p");
    textNode.style.cssText = "margin:0;padding:0;";
    textNode.textContent = message;
    status.appendChild(textNode);

    if (action && action.url) {
      const btn = document.createElement("a");
      btn.href = action.url;
      btn.target = "_blank";
      btn.rel = "noopener noreferrer";
      btn.textContent = action.title || "Открыть чат с Юлией и отправить сообщение";
      btn.style.cssText = "display:inline-block;margin-top:12px;padding:10px 18px;background:#fff;color:#1a3a2a;border-radius:8px;font-weight:bold;font-size:14px;text-decoration:none;box-shadow:0 2px 8px rgba(0,0,0,.2);";
      status.appendChild(btn);
    }
  }

  function requestBooking(payload) {
    return new Promise((resolve, reject) => {
      const callback = `__yuliaBookingCallback_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
      const script = document.createElement("script");
      const url = new URL(SCRIPT_URL);
      const params = {
        action: "book",
        callback,
        slotKey: payload.slotKey,
        service: payload.service,
        format: payload.format,
        name: payload.name,
        channel: payload.channel,
        source: SOURCE
      };
      for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);

      let finished = false;
      let timer;
      const finish = (fn, value) => {
        if (finished) return;
        finished = true;
        window.clearTimeout(timer);
        delete window[callback];
        script.remove();
        fn(value);
      };
      window[callback] = (result) => finish(resolve, result);
      script.onerror = () => finish(reject, new Error("Не удалось связаться с системой записи."));
      timer = window.setTimeout(() => finish(reject, new Error("Система записи не ответила вовремя.")), 20000);
      script.src = url.toString();
      document.head.appendChild(script);
    });
  }

  function buildPayload(button) {
    const slot = getSlot();
    const service = text(document.querySelector("#booking .service-card.active b"));
    const format = getSummaryValue("Формат");
    const name = (document.querySelector("#booking .name-field input")?.value || "").trim().slice(0, 120);
    if (!slot || !service || !format) return null;
    return {
      slotKey: slot.slotKey,
      service,
      format,
      name,
      channel: button.classList.contains("whatsapp") ? "whatsapp" : "telegram"
    };
  }

  async function sendBooking(payload) {
    if (inFlight.has(payload.slotKey)) return;
    inFlight.add(payload.slotKey);
    const channelTitle = payload.channel === "whatsapp" ? "WhatsApp" : "Telegram";
    const messengerUrl = buildMessengerUrl(payload);
    setStatus(`Передаю заявку Юлии…`);
    try {
      const result = await requestBooking(payload);
      if (result?.ok) {
        setStatus(
          `Заявка зафиксирована в расписании! Пожалуйста, нажмите кнопку ниже, чтобы открыть ${channelTitle} и отправить готовое сообщение Юлии для завершения записи:`,
          "success",
          { url: messengerUrl, title: `👉 Нажмите здесь, чтобы отправить сообщение в ${channelTitle}` }
        );
      } else {
        setStatus(
          result?.message || `Заявку сохранить не удалось. Нажмите кнопку ниже, чтобы написать Юлии напрямую:`,
          "error",
          { url: messengerUrl, title: `Написать Юлии в ${channelTitle}` }
        );
      }
    } catch (error) {
      setStatus(
        `${error.message} Нажмите кнопку ниже, чтобы написать Юлии напрямую в ${channelTitle}:`,
        "error",
        { url: messengerUrl, title: `Написать Юлии в ${channelTitle}` }
      );
    } finally {
      inFlight.delete(payload.slotKey);
    }
  }

  document.addEventListener("click", (event) => {
    const button = event.target.closest("#booking button.messenger");
    if (!button || button.disabled) return;
    const payload = buildPayload(button);
    if (!payload) {
      setStatus("Не удалось определить дату, время или формат. Проверьте выбранный слот и попробуйте ещё раз.", "error");
      return;
    }
    sendBooking(payload);
  }, true);
})();

/* Тексты страницы записи (15.12.2026) */
(() => {
  "use strict";
  const FIXES = [
    ["После двух согласий кнопка передаст заявку в расписание и календарь. Затем откроется черновик сообщения — нажмите «Отправить» в мессенджере.",
     "После нажатия откроется черновик сообщения. Нажмите «Отправить» в мессенджере для подтверждения записи."],
    ["После двух согласий откроется черновик сообщения. Нажмите «Отправить» в мессенджере.",
     "После нажатия откроется черновик сообщения. Нажмите «Отправить» в мессенджере для подтверждения записи."],
    ["Сайт не отправляет заявку на собственный сервер и не хранит её.",
     "Заявка передаётся Юлии для записи на сеанс."]
  ];
  function fix(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      let t = node.nodeValue;
      for (const [from, to] of FIXES) if (t.includes(from)) t = t.split(from).join(to);
      if (t !== node.nodeValue) node.nodeValue = t;
    }
  }
  const run = () => fix(document.body);
  new MutationObserver(run).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  if (document.body) run(); else document.addEventListener("DOMContentLoaded", run);
})();
