const marketCatalog = [
  { name: "بادر للتطوير العقاري", symbol: "TADAWUL:1210", short: "BADER", price: 16.12, change: -2.89 },
  { name: "بادة للصناعة والتجارة", symbol: "TADAWUL:2250", short: "SASCO", price: 39.38, change: 0.0 },
  { name: "المها للصناعات", symbol: "TADAWUL:2170", short: "ALAMA", price: 21.27, change: 1.08 },
  { name: "المجموعة السعودية", symbol: "TADAWUL:4090", short: "SASCO", price: 33.38, change: 2.13 },
  { name: "الإعلان والتسويق", symbol: "TADAWUL:4071", short: "LSHR", price: 12.22, change: -1.29 },
  { name: "السعودية للخدمات", symbol: "TADAWUL:4040", short: "SACO", price: 198.2, change: 3.19 },
];

let activeMarket = marketCatalog[0];
let candleCount = 56;
let visibleRange = 56;

function seededRandom(seed) {
  let value = seed % 2147483647;
  if (value <= 0) value += 2147483646;
  return () => (value = (value * 16807) % 2147483647) / 2147483647;
}

function makeCandles(seed, base) {
  const random = seededRandom(seed);
  const candles = [];
  let close = base * 0.94;

  for (let i = 0; i < 86; i += 1) {
    const drift = i < 18 ? 0.018 : i < 42 ? -0.008 : i < 62 ? 0.007 : -0.012;
    const open = close + (random() - 0.5) * base * 0.008;
    close = open * (1 + drift * random() * 0.09);
    const high = Math.max(open, close) * (1 + random() * 0.012);
    const low = Math.min(open, close) * (1 - random() * 0.012);
    const volume = 900 + random() * 7800;
    candles.push({ open, high, low, close, volume });
  }
  return candles;
}

function movingAverage(candles, period) {
  return candles.map((_, index) => {
    const start = Math.max(0, index - period + 1);
    const slice = candles.slice(start, index + 1);
    return slice.reduce((sum, candle) => sum + candle.close, 0) / slice.length;
  });
}

function formatPrice(value) {
  return value.toFixed(2);
}

function renderWatchlist(filter = "") {
  const container = document.getElementById("watchlist");
  const normalized = filter.trim().toLowerCase();
  const items = marketCatalog.filter((item) =>
    `${item.name} ${item.symbol} ${item.short}`.toLowerCase().includes(normalized)
  );

  container.innerHTML = items
    .map(
      (item, index) => `
        <div class="watch-item ${item.symbol === activeMarket.symbol ? "active" : ""}" data-symbol="${item.symbol}">
          <div class="watch-symbol">
            <strong>${item.short}</strong>
            <span>${item.name}</span>
          </div>
          <div class="watch-price">
            <b>${formatPrice(item.price)}</b>
            <span class="${item.change >= 0 ? "up" : "down"}">${item.change >= 0 ? "+" : ""}${item.change.toFixed(2)}%</span>
          </div>
        </div>`
    )
    .join("");

  container.querySelectorAll(".watch-item").forEach((item) => {
    item.addEventListener("click", () => {
      activeMarket = marketCatalog.find((market) => market.symbol === item.dataset.symbol);
      updateActiveMarket();
      drawChart();
    });
  });
}

function updateActiveMarket() {
  document.getElementById("symbolName").textContent = activeMarket.name;
  document.getElementById("lastPrice").textContent = formatPrice(activeMarket.price);
  document.getElementById("legendSymbol").textContent = activeMarket.short;

  const change = document.getElementById("priceChange");
  const signedChange = activeMarket.change.toFixed(2);
  change.textContent = `${signedChange}%`;
  change.style.color = activeMarket.change >= 0 ? "var(--green)" : "var(--red)";
  document.getElementById("lastPrice").style.color =
    activeMarket.change >= 0 ? "var(--green)" : "var(--red)";
  document.getElementById("openPrice").textContent = formatPrice(activeMarket.price * 1.005);
  document.getElementById("highPrice").textContent = formatPrice(activeMarket.price * 1.025);
  document.getElementById("lowPrice").textContent = formatPrice(activeMarket.price * 0.985);
  document.getElementById("prevClose").textContent = formatPrice(activeMarket.price / (1 + activeMarket.change / 100));
  renderWatchlist(document.getElementById("symbolSearch").value);
}

function resizeCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.max(1, Math.round(rect.width * dpr));
  canvas.height = Math.max(1, Math.round(rect.height * dpr));
  const context = canvas.getContext("2d");
  context.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { context, width: rect.width, height: rect.height };
}

function drawChart() {
  const canvas = document.getElementById("marketChart");
  const { context: ctx, width, height } = resizeCanvas(canvas);
  const seed = marketCatalog.findIndex((item) => item.symbol === activeMarket.symbol) + 14;
  const candles = makeCandles(seed, activeMarket.price).slice(-visibleRange);
  const emaFast = movingAverage(candles, 8);
  const emaSlow = movingAverage(candles, 20);

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#11141b";
  ctx.fillRect(0, 0, width, height);

  const left = 8;
  const right = 72;
  const top = 34;
  const bottom = 40;
  const chartWidth = width - left - right;
  const volumeHeight = 84;
  const rsiHeight = 72;
  const macdHeight = 54;
  const mainBottom = height - bottom - volumeHeight - rsiHeight - macdHeight - 12;

  const allHigh = Math.max(...candles.map((candle) => candle.high));
  const allLow = Math.min(...candles.map((candle) => candle.low));
  const padding = (allHigh - allLow) * 0.12 || 1;
  const maxPrice = allHigh + padding;
  const minPrice = allLow - padding;
  const priceRange = maxPrice - minPrice;

  function yForPrice(price) {
    return top + ((maxPrice - price) / priceRange) * (mainBottom - top);
  }

  ctx.font = "10px Segoe UI";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";

  for (let i = 0; i <= 8; i += 1) {
    const y = top + ((mainBottom - top) * i) / 8;
    ctx.strokeStyle = i === 0 ? "#363a45" : "#242832";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(left + chartWidth, y);
    ctx.stroke();

    const price = maxPrice - (priceRange * i) / 8;
    ctx.fillStyle = "#787b86";
    ctx.fillText(formatPrice(price), left + chartWidth + 8, y);
  }

  const step = chartWidth / candles.length;
  for (let i = 0; i < candles.length; i += 5) {
    const x = left + i * step + step / 2;
    ctx.strokeStyle = "#20242d";
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x, height - bottom);
    ctx.stroke();
  }

  [0.25, 0.48, 0.68].forEach((ratio, index) => {
    const price = minPrice + priceRange * ratio;
    const y = yForPrice(price);
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = index === 1 ? "#d4a72c" : "#6b7280";
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(left + chartWidth, y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = index === 1 ? "#d4a72c" : "#9b9da6";
    ctx.textAlign = "right";
    ctx.fillText(formatPrice(price), left + chartWidth - 4, y - 5);
  });

  candles.forEach((candle, index) => {
    const x = left + index * step + step / 2;
    const isUp = candle.close >= candle.open;
    ctx.fillStyle = isUp ? "#26a69a" : "#ef5350";
    ctx.strokeStyle = isUp ? "#26a69a" : "#ef5350";

    const highY = yForPrice(candle.high);
    const lowY = yForPrice(candle.low);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, highY);
    ctx.lineTo(x, lowY);
    ctx.stroke();

    const openY = yForPrice(candle.open);
    const closeY = yForPrice(candle.close);
    const bodyHeight = Math.max(1, Math.abs(openY - closeY));
    const bodyWidth = Math.max(2, step * 0.64);
    ctx.fillRect(x - bodyWidth / 2, Math.min(openY, closeY), bodyWidth, bodyHeight);
  });

  function drawLine(values, color, chartTop, chartBottom, valueMin, valueMax) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    values.forEach((value, index) => {
      const x = left + index * step + step / 2;
      const y = chartBottom - ((value - valueMin) / (valueMax - valueMin || 1)) * (chartBottom - chartTop);
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }

  const fastMin = Math.min(...emaFast);
  const fastMax = Math.max(...emaFast);
  const slowMin = Math.min(...emaSlow);
  const slowMax = Math.max(...emaSlow);
  const lineMin = Math.min(fastMin, slowMin);
  const lineMax = Math.max(fastMax, slowMax);
  drawLine(emaFast, "#f9a825", top, mainBottom, lineMin, lineMax);
  drawLine(emaSlow, "#2962ff", top, mainBottom, lineMin, lineMax);

  const volumeTop = mainBottom + 18;
  const volumeBottom = volumeTop + volumeHeight - 12;
  const maxVolume = Math.max(...candles.map((candle) => candle.volume));
  ctx.strokeStyle = "#343943";
  ctx.beginPath();
  ctx.moveTo(left, volumeTop - 7);
  ctx.lineTo(left + chartWidth, volumeTop - 7);
  ctx.stroke();

  candles.forEach((candle, index) => {
    const x = left + index * step + step / 2;
    const barHeight = (candle.volume / maxVolume) * (volumeBottom - volumeTop);
    ctx.fillStyle = candle.close >= candle.open ? "rgba(38,166,154,.72)" : "rgba(239,83,80,.72)";
    ctx.fillRect(x - step * 0.32, volumeBottom - barHeight, Math.max(2, step * 0.64), barHeight);
  });

  ctx.fillStyle = "#787b86";
  ctx.textAlign = "left";
  ctx.fillText("الحجم", left + 8, volumeTop - 16);

  const rsiTop = volumeBottom + 12;
  const rsiBottom = rsiTop + rsiHeight - 8;
  ctx.strokeStyle = "#343943";
  ctx.beginPath();
  ctx.moveTo(left, rsiTop);
  ctx.lineTo(left + chartWidth, rsiTop);
  ctx.moveTo(left, rsiBottom);
  ctx.lineTo(left + chartWidth, rsiBottom);
  ctx.stroke();
  ctx.fillStyle = "#787b86";
  ctx.fillText("RSI 14", left + 8, rsiTop - 2);

  const rsiValues = candles.map((_, index) => 48 + Math.sin(index / 5) * 12 + (index % 11) - 5);
  drawLine(rsiValues, "#b07df7", rsiTop + 10, rsiBottom - 8, 20, 80);

  const macdTop = rsiBottom + 10;
  const macdBottom = macdTop + macdHeight - 8;
  ctx.fillStyle = "#787b86";
  ctx.fillText("MACD 12 26 9", left + 8, macdTop - 2);
  ctx.strokeStyle = "#343943";
  ctx.beginPath();
  ctx.moveTo(left, macdBottom);
  ctx.lineTo(left + chartWidth, macdBottom);
  ctx.stroke();

  candles.forEach((candle, index) => {
    if (index < 2) return;
    const value = Math.sin(index / 4) * 0.08 + (candle.close - candle.open) * 0.25;
    const x = left + index * step + step / 2;
    const y = macdTop + macdHeight / 2 - value * 130;
    ctx.fillStyle = value >= 0 ? "rgba(38,166,154,.8)" : "rgba(239,83,80,.8)";
    ctx.fillRect(x - step * 0.3, Math.min(y, macdTop + macdHeight / 2), Math.max(2, step * 0.6), Math.abs(y - (macdTop + macdHeight / 2)));
  });

  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#787b86";
  const monthLabels = ["مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس"];
  monthLabels.forEach((label, index) => {
    const x = left + chartWidth * ((index + 0.5) / monthLabels.length);
    ctx.fillText(label, x - 14, height - 14);
  });

  const last = candles[candles.length - 1];
  document.getElementById("openPrice").textContent = formatPrice(last.open);
  document.getElementById("highPrice").textContent = formatPrice(last.high);
  document.getElementById("lowPrice").textContent = formatPrice(last.low);
  document.getElementById("prevClose").textContent = formatPrice(candles[candles.length - 2]?.close || last.close);
  document.getElementById("legendValues").textContent =
    `O ${formatPrice(last.open)} H ${formatPrice(last.high)} L ${formatPrice(last.low)} C ${formatPrice(last.close)}`;
  document.getElementById("emaFast").textContent = formatPrice(emaFast[emaFast.length - 1]);
  document.getElementById("emaSlow").textContent = formatPrice(emaSlow[emaSlow.length - 1]);
}

async function loadAlertCount() {
  try {
    const response = await fetch("/api/alerts");
    if (!response.ok) return;
    const data = await response.json();
    document.getElementById("alertCount").textContent = String(data.count);
    renderAlertFeed(data.alerts);
  } catch (_) {
    document.getElementById("alertCount").textContent = "0";
  }
}

function renderAlertFeed(alerts) {
  const list = document.getElementById("alertList");
  if (!alerts.length) {
    list.innerHTML = '<div class="alert-empty">لا توجد تنبيهات بعد</div>';
    return;
  }

  list.innerHTML = alerts
    .slice(0, 20)
    .map((alert) => {
      const action = String(alert.action || "unknown").toLowerCase();
      const actionClass = action === "buy" ? "buy" : action === "sell" ? "sell" : "";
      const received = alert.received_at
        ? new Date(alert.received_at).toLocaleString("ar-SA")
        : "وقت غير معروف";
      return `
        <article class="alert-item">
          <strong>${escapeHtml(alert.symbol)}</strong>
          <span class="alert-action ${actionClass}">${escapeHtml(action)} · ${escapeHtml(alert.price)}</span>
          <time>${escapeHtml(received)}</time>
        </article>`;
    })
    .join("");
}

function escapeHtml(value) {
  const span = document.createElement("span");
  span.textContent = String(value ?? "");
  return span.innerHTML;
}

async function loadTradingViewStatus() {
  try {
    const response = await fetch("/api/tradingview/status");
    if (!response.ok) return;
    const status = await response.json();
    const indicator = document.querySelector(".status-right");
    indicator.textContent = status.configured ? "TradingView متصل" : "TradingView غير مهيأ";
    indicator.style.color = status.configured ? "var(--green)" : "var(--yellow)";
    const chartLink = document.getElementById("tradingViewLink");
    if (status.chart_url) chartLink.href = status.chart_url;
  } catch (_) {}
}

document.getElementById("watchlistSearch").addEventListener("click", () => {
  document.querySelector(".watchlist-search").classList.toggle("hidden");
  document.getElementById("symbolSearch").focus();
});

document.getElementById("symbolSearch").addEventListener("input", (event) => {
  renderWatchlist(event.target.value);
});

document.querySelectorAll(".timeframes button").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".timeframes button").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
  });
});

document.querySelectorAll(".rail .tool").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".rail .tool").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
  });
});

document.getElementById("zoomIn").addEventListener("click", () => {
  visibleRange = Math.max(24, visibleRange - 8);
  drawChart();
});

document.getElementById("zoomOut").addEventListener("click", () => {
  visibleRange = Math.min(86, visibleRange + 8);
  drawChart();
});

document.getElementById("resetView").addEventListener("click", () => {
  visibleRange = 56;
  drawChart();
});

document.getElementById("fullscreenButton").addEventListener("click", () => {
  const chart = document.querySelector(".chart-area");
  if (!document.fullscreenElement) chart.requestFullscreen?.();
  else document.exitFullscreen?.();
});

document.getElementById("searchButton").addEventListener("click", () => {
  document.querySelector(".watchlist").style.display = "";
  document.querySelector(".watchlist-search").classList.remove("hidden");
  document.getElementById("symbolSearch").focus();
});

document.getElementById("alertsStatus").addEventListener("click", () => {
  document.getElementById("alertPanel").classList.toggle("hidden");
  loadAlertCount();
});

document.getElementById("closeAlerts").addEventListener("click", () => {
  document.getElementById("alertPanel").classList.add("hidden");
});

window.addEventListener("resize", drawChart);
renderWatchlist();
updateActiveMarket();
drawChart();
loadAlertCount();
loadTradingViewStatus();
window.setInterval(() => {
  loadAlertCount();
  loadTradingViewStatus();
}, 5000);
