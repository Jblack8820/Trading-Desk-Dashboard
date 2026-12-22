(function () {
  "use strict";

  var TABS = [
    { id: "overview", label: "Overview" },
    { id: "operations", label: "Operations" },
    { id: "strategies", label: "Strategies" },
    { id: "categories", label: "Categories" },
    { id: "replay", label: "Replay tests" },
    { id: "research", label: "Research" },
    { id: "productivity", label: "Bot productivity" }
  ];

  var DECISIONS = ["PAPER_APPROVED", "PAPER_INCUBATION", "PAUSED", "REJECT"];

  var state = {
    root: null,
    dash: null,
    tab: "overview",
    query: "",
    decision: "ALL",
    sort: {}
  };

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function toNum(n) {
    if (n == null || n === "") return null;
    if (typeof n === "number") return isFinite(n) ? n : null;
    var x = Number(n);
    return isFinite(x) ? x : null;
  }

  function emdash() { return "—"; }

  function money(n, d) {
    n = toNum(n);
    if (n == null) return emdash();
    if (d == null) d = 2;
    var sign = n < 0 ? "−" : "";
    return sign + "$" + Math.abs(n).toLocaleString(undefined, {
      minimumFractionDigits: d,
      maximumFractionDigits: d
    });
  }

  function pnlHtml(n, d) {
    n = toNum(n);
    if (n == null) return emdash();
    if (d == null) d = 2;
    var cls = n > 0 ? "up" : n < 0 ? "down" : "";
    var sign = n > 0 ? "+" : n < 0 ? "−" : "";
    return '<span class="' + cls + ' num">' + sign + "$" + Math.abs(n).toLocaleString(undefined, {
      minimumFractionDigits: d,
      maximumFractionDigits: d
    }) + "</span>";
  }

  function pctFrac(n, d) {
    n = toNum(n);
    if (n == null) return emdash();
    if (d == null) d = 1;
    var v = n * 100;
    var cls = v > 0 ? "up" : v < 0 ? "down" : "";
    var sign = v > 0 ? "+" : v < 0 ? "−" : "";
    return '<span class="' + cls + ' num">' + sign + Math.abs(v).toFixed(d) + "%</span>";
  }

  function pctAlready(n, d) {
    n = toNum(n);
    if (n == null) return emdash();
    if (d == null) d = 1;
    var cls = n > 0 ? "up" : n < 0 ? "down" : "";
    var sign = n > 0 ? "+" : n < 0 ? "−" : "";
    return '<span class="' + cls + ' num">' + sign + Math.abs(n).toFixed(d) + "%</span>";
  }

  function pctPlain(n, d, already) {
    n = toNum(n);
    if (n == null) return emdash();
    var v = already ? n : n * 100;
    return v.toFixed(d == null ? 1 : d) + "%";
  }

  function num(n, d) {
    n = toNum(n);
    if (n == null) return emdash();
    return d == null ? String(n) : n.toFixed(d);
  }

  function intOrDash(n) {
    n = toNum(n);
    return n == null ? emdash() : String(Math.round(n) === n ? n : n);
  }

  function pill(label, kind) {
    if (label == null || label === "") return emdash();
    return '<span class="pill ' + (kind || "muted") + '">' + esc(label) + "</span>";
  }

  function decisionKind(decision) {
    if (decision === "PAPER_APPROVED") return "good";
    if (decision === "PAPER_INCUBATION") return "warn";
    if (decision === "PAUSED") return "bad";
    if (decision === "REJECT") return "bad";
    return "paper";
  }

  function freshnessKind(v) {
    var s = String(v || "").toLowerCase();
    if (s === "recent" || s === "fresh") return "good";
    if (s === "stale" || s === "missing") return "warn";
    return "muted";
  }

  function formatEt(value) {
    if (value == null || value === "") return emdash();
    var s = String(value);
    if (/\bET\b/.test(s) && !/T\d{2}:/.test(s)) return s;
    var iso = s.match(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})/);
    var d = new Date(iso ? iso[0] : s);
    if (isNaN(d.getTime())) return s;
    try {
      return new Intl.DateTimeFormat("en-US", {
        timeZone: "America/New_York",
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
        hour12: true
      }).format(d) + " ET";
    } catch (e) {
      return s;
    }
  }

  function asOfDate(root, dash) {
    var s = (dash && dash.as_of) || (root && root.as_of) || (root && root.built_at) || "";
    var m = String(s).match(/(\d{4}-\d{2}-\d{2})/);
    return m ? m[1] : null;
  }

  function empty(title, detail) {
    return '<div class="empty"><strong>' + esc(title) + "</strong>" +
      (detail ? "<div>" + esc(detail) + "</div>" : "") + "</div>";
  }

  function omittedNote(id) {
    var hit = ((state.root && state.root.omitted_sections) || []).filter(function (x) {
      return x.id === id;
    })[0];
    return hit ? '<p class="omit">Not shown: ' + esc(hit.reason) + "</p>" : "";
  }

  function section(title, body, hint) {
    return '<section class="section"><div class="section-h"><h2>' + esc(title) + "</h2>" +
      (hint ? '<div class="hint">' + hint + "</div>" : "") + "</div>" + body + "</section>";
  }

  function props(rows) {
    return '<div class="props">' + rows.map(function (r) {
      return '<div class="k">' + esc(r[0]) + '</div><div class="v">' + r[1] + "</div>";
    }).join("") + "</div>";
  }

  function bars(items, max, color) {
    if (!items || !items.length) return empty("No counts available", "This section has no sourced rows.");
    var m = max || Math.max.apply(null, items.map(function (x) { return x.count || 0; }).concat([1]));
    if (!m) m = 1;
    return '<div class="bars">' + items.map(function (x) {
      var w = Math.max(0, Math.min(100, ((x.count || 0) / m) * 100));
      return '<div class="barrow"><div class="lab">' + esc(x.label) +
        '</div><div class="track"><div class="fill ' + (color || "") + '" style="width:' + w +
        '%"></div></div><div class="n">' + esc(x.count) + "</div></div>";
    }).join("") + "</div>";
  }

  function meter(label, current, target, color) {
    var c = toNum(current);
    var t = toNum(target);
    var pct = 0;
    if (c != null && t && t > 0) pct = Math.max(0, Math.min(100, (c / t) * 100));
    var shown = c == null ? emdash() : (Number.isInteger(c) ? String(c) : c.toFixed(1));
    var goal = t == null ? emdash() : String(t);
    return '<div><div class="meter-lab"><span>' + esc(label) + "</span><b>" + shown + " / " + goal +
      '</b></div><div class="track"><div class="fill ' + (color || "") + '" style="width:' + pct +
      '%"></div></div></div>';
  }

  function kpiValue(item) {
    var v = item.value;
    var f = item.format;
    if (f === "money") {
      if (item.secondary != null) return money(v, 2) + ' <span class="dim">/ ' + money(item.secondary, 2) + "</span>";
      return money(v, 2);
    }
    if (f === "money0") return money(v, 0);
    if (f === "pnl") return pnlHtml(v, 2);
    if (f === "int") return v == null ? emdash() : esc(v);
    return v == null ? emdash() : esc(v);
  }

  function sortState(id) {
    if (!state.sort[id]) state.sort[id] = { key: null, dir: 1 };
    return state.sort[id];
  }

  function compare(a, b, dir) {
    if (a == null && b == null) return 0;
    if (a == null) return 1;
    if (b == null) return -1;
    if (typeof a === "number" && typeof b === "number") return (a - b) * dir;
    return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" }) * dir;
  }

  function tableBlock(id, columns, rows, emptyTitle, emptyDetail) {
    var st = sortState(id);
    var data = (rows || []).slice();
    if (st.key) {
      data.sort(function (ra, rb) {
        var col = columns.filter(function (c) { return c.key === st.key; })[0];
        var av = col && col.sortValue ? col.sortValue(ra) : ra[st.key];
        var bv = col && col.sortValue ? col.sortValue(rb) : rb[st.key];
        return compare(av, bv, st.dir);
      });
    }
    if (!data.length) return empty(emptyTitle || "No sourced rows", emptyDetail || "Nothing matched the current filters.");

    var head = columns.map(function (col) {
      var dir = st.key === col.key ? (st.dir > 0 ? "↑" : "↓") : "";
      return '<th class="' + (col.num ? "num" : "") + '"><button type="button" class="sort-btn" data-table="' +
        esc(id) + '" data-key="' + esc(col.key) + '">' + esc(col.label) +
        (dir ? '<span class="dir">' + dir + "</span>" : "") + "</button></th>";
    }).join("");

    var body = data.map(function (row) {
      return "<tr>" + columns.map(function (col) {
        var html = col.render ? col.render(row) : (row[col.key] == null || row[col.key] === "" ? emdash() : esc(row[col.key]));
        return '<td class="' + (col.num ? "num" : "") + (col.wrap ? " wrap" : "") + '">' + html + "</td>";
      }).join("") + "</tr>";
    }).join("");

    var cards = data.map(function (row) {
      var titleCol = columns[0];
      var title = titleCol.render ? titleCol.render(row) : esc(row[titleCol.key] || "");
      var rest = columns.slice(1).map(function (col) {
        var html = col.render ? col.render(row) : (row[col.key] == null || row[col.key] === "" ? emdash() : esc(row[col.key]));
        return '<div class="mrow"><div class="k">' + esc(col.label) + '</div><div class="v">' + html + "</div></div>";
      }).join("");
      return '<article class="mcard"><h3>' + title + "</h3>" + rest + "</article>";
    }).join("");

    return '<div class="desktop-table table-wrap"><table><thead><tr>' + head +
      "</tr></thead><tbody>" + body + "</tbody></table></div>" +
      '<div class="mobile-cards">' + cards + "</div>";
  }

  function renderMarkdown(src) {
    if (!src) return empty("File head unavailable", "The desk file was not present in this snapshot.");
    var lines = String(src).replace(/\r\n/g, "\n").split("\n");
    var html = [];
    var inList = false;
    function closeList() {
      if (inList) { html.push("</ul>"); inList = false; }
    }
    function inline(text) {
      return esc(text)
        .replace(/`([^`]+)`/g, "<code>$1</code>")
        .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    }
    lines.forEach(function (line) {
      if (/^\s*[-*]\s+/.test(line)) {
        if (!inList) { html.push("<ul>"); inList = true; }
        html.push("<li>" + inline(line.replace(/^\s*[-*]\s+/, "")) + "</li>");
        return;
      }
      closeList();
      if (/^###\s+/.test(line)) html.push("<h3>" + inline(line.replace(/^###\s+/, "")) + "</h3>");
      else if (/^##\s+/.test(line)) html.push("<h2>" + inline(line.replace(/^##\s+/, "")) + "</h2>");
      else if (/^#\s+/.test(line)) html.push("<h1>" + inline(line.replace(/^#\s+/, "")) + "</h1>");
      else if (!line.trim()) html.push("");
      else html.push("<p>" + inline(line) + "</p>");
    });
    closeList();
    return '<div class="md">' + html.join("") + "</div>";
  }

  function collectPrices(root, dash) {
    var map = {};
    function add(symbol, last, change, asOf, source, freshness) {
      if (!symbol) return;
      var prev = map[symbol];
      var ts = Date.parse(asOf) || 0;
      if (prev && prev.ts > ts && prev.last != null) return;
      map[symbol] = {
        symbol: symbol,
        last: toNum(last) != null ? toNum(last) : (prev && prev.last),
        change: toNum(change) != null ? toNum(change) : (prev && prev.change),
        asOf: asOf || (prev && prev.asOf) || "",
        source: source || (prev && prev.source) || "",
        freshness: freshness || (prev && prev.freshness) || "",
        ts: ts
      };
    }
    function fromPos(list) {
      (list || []).forEach(function (p) {
        var mark = p.mark || {};
        (p.legs || []).forEach(function (leg) {
          add(leg.symbol, leg.last_price, leg.change_pct, mark.as_of || leg.price_time, mark.mark_source, mark.freshness);
        });
      });
    }
    fromPos(dash.open_positions);
    fromPos(dash.tester_positions);
    ((root.snapshot && root.snapshot.paper_trades) || []).forEach(function (t) {
      var mark = t.mark || {};
      var prices = mark.leg_prices || {};
      Object.keys(prices).forEach(function (sym) {
        add(sym, prices[sym], null, mark.mark_as_of || mark.as_of, mark.mark_source || mark.price_source, (t.mark_freshness || {}).status);
      });
    });
    return Object.keys(map).sort().map(function (k) { return map[k]; }).filter(function (r) {
      return r.last != null;
    });
  }

  function priceBoard(root, dash) {
    var rows = collectPrices(root, dash);
    if (!rows.length) {
      return empty("No freshest marks in this snapshot", "Open-position legs and paper-trade marks did not include last prices.");
    }
    return '<div class="prices">' + rows.map(function (r) {
      var chg = r.change == null ? emdash() : pctAlready(r.change, 2);
      var last = r.last == null ? emdash() : money(r.last, r.last >= 1 ? 2 : 4);
      var mag = r.change == null ? 0 : Math.max(8, Math.min(100, Math.abs(r.change) * 8));
      var barColor = r.change == null ? "rgba(255,255,255,.12)" : (r.change >= 0 ? "#00E599" : "#FF4D6D");
      return '<article class="px"><div class="sym">' + esc(r.symbol) + '</div><div class="last num">' + last +
        '</div><div class="chgbar"><span style="width:' + mag + "%;background:" + barColor + '"></span></div>' +
        '<div class="meta">' + chg + " · " + pill(r.freshness || "sourced", freshnessKind(r.freshness)) +
        '</div><div class="meta">' + esc(r.asOf ? formatEt(r.asOf) : (r.source || "")) + "</div></article>";
    }).join("") + "</div>";
  }

  function ring(pct, value, label, color) {
    var p = Math.max(0, Math.min(100, toNum(pct) || 0));
    var r = 26;
    var c = 2 * Math.PI * r;
    var dashLen = (p / 100) * c;
    return '<div class="ring"><svg viewBox="0 0 72 72" aria-hidden="true">' +
      '<circle cx="36" cy="36" r="' + r + '" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="7"></circle>' +
      '<circle cx="36" cy="36" r="' + r + '" fill="none" stroke="' + color + '" stroke-width="7" stroke-linecap="round" ' +
      'stroke-dasharray="' + dashLen.toFixed(2) + " " + c.toFixed(2) + '" transform="rotate(-90 36 36)"></circle>' +
      '<text x="36" y="40" text-anchor="middle" fill="#F4F7FB" font-size="12" font-weight="800">' + esc(value) + "</text>" +
      '</svg><div class="rk">' + esc(label) + "</div></div>";
  }

  function readinessCards(dash) {
    var lr = dash.live_readiness;
    if (!lr || !lr.rows) return empty("Live-readiness data was not available", "The snapshot did not include live_readiness.rows.");
    var g = lr.gate || {};
    var tradeGate = toNum(g.paper_trades) || 50;
    var winGate = toNum(g.win_rate);
    var winPct = winGate == null ? 80 : (winGate <= 1 ? winGate * 100 : winGate);
    var intro = '<p class="lede">Live gate: backtest score ' + esc(g.backtest_score) + ", " +
      esc(tradeGate) + "+ closed paper trades at " + esc(Math.round(winPct)) + "%+ win rate, " +
      esc(g.also || "") + ". Source: " + esc(lr.source || "") + ".</p>";
    if (!lr.rows.length) return intro + empty("No paper-approved strategies", "Live readiness has no rows in this snapshot.");
    var cards = lr.rows.map(function (r) {
      var closed = toNum(r.closed_trades) || 0;
      var wr = toNum(r.win_rate);
      var wrPct = wr == null ? null : (wr <= 1 ? wr * 100 : wr);
      var score = toNum(r.score);
      var scoreGate = toNum(g.backtest_score) || 5;
      var scorePct = score == null || !scoreGate ? 0 : (score / scoreGate) * 100;
      var tradePct = tradeGate ? (closed / tradeGate) * 100 : 0;
      var wrRing = wrPct == null ? 0 : (wrPct / winPct) * 100;
      return '<article class="ready"><div class="ready-top"><div><h3>' + esc(r.id) +
        '</h3><div class="name">' + esc(r.name || "") + "</div></div><div>" +
        '<span class="pill wrap ' + (r.gate_met ? "good" : (r.score_ok ? "info" : "warn")) + '">' +
        esc(r.gate_met ? "GATE MET" : (r.status || "IN PROGRESS")) + "</span>" +
        '</div></div><div class="rings">' +
        ring(scorePct, score == null ? "—" : String(score), "Score", r.score_ok ? "#00E599" : "#FBBF24") +
        ring(tradePct, String(closed), "Trades", closed >= tradeGate ? "#00E599" : "#38BDF8") +
        ring(wrRing, wrPct == null ? "—" : wrPct.toFixed(0) + "%", "Win rate", wrPct != null && wrPct >= winPct ? "#00E599" : "#FBBF24") +
        '</div><div class="meters">' +
        meter("Backtest score", score, scoreGate, r.score_ok ? "green" : "amber") +
        meter("Closed paper trades", closed, tradeGate, closed >= tradeGate ? "green" : "") +
        meter("Win rate vs " + Math.round(winPct) + "%", wrPct, winPct, wrPct != null && wrPct >= winPct ? "green" : "amber") +
        '</div><div class="ready-stats">' +
        '<div class="stat"><div class="k">Win rate</div><div class="v">' + (wrPct == null ? "No closes yet" : wrPct.toFixed(1) + "%") + "</div></div>" +
        '<div class="stat"><div class="k">Realized P&amp;L</div><div class="v">' + pnlHtml(r.realized_pnl_usd) + "</div></div>" +
        '<div class="stat"><div class="k">Open / uPnL</div><div class="v">' + intOrDash(r.open_trades) + " · " + (r.open_unrealized_pnl_usd == null ? emdash() : pnlHtml(r.open_unrealized_pnl_usd)) + "</div></div>" +
        '<div class="stat"><div class="k">To gate</div><div class="v">' + intOrDash(r.trades_to_50) + " trades · " + intOrDash(r.wins_needed_for_80pct) + " wins</div></div>" +
        "</div></article>";
    }).join("");
    return intro + '<div class="ready-grid">' + cards + "</div>";
  }

  function posCard(p, kindLabel) {
    var m = p.mark || {};
    var rows = [
      ["Trade", esc(p.trade_id || emdash())],
      ["Notional", money(p.total_notional_usd)],
      ["Basket mark", money(m.basket_value_usd)],
      ["Unrealized", pnlHtml(m.unrealized_pnl_usd)],
      ["Realized", m.realized_pnl_net_fees_usd == null ? emdash() : pnlHtml(m.realized_pnl_net_fees_usd)],
      ["Mark source", esc(m.mark_source || emdash())],
      ["Mark as of", esc(m.as_of ? formatEt(m.as_of) : emdash())],
      ["Freshness", m.freshness ? pill(m.freshness, freshnessKind(m.freshness)) : emdash()]
    ];
    if (p.risk_budget_usd != null) rows.push(["Risk budget", money(p.risk_budget_usd)]);
    if (p.stop && (p.stop.value != null || p.stop.near != null)) {
      rows.push(["Stop", money(p.stop.value) + (p.stop.near != null ? " · near " + money(p.stop.near) : "") +
        (p.stop.basis ? " (" + esc(p.stop.basis) + ")" : "")]);
    }
    if (p.time_exits && p.time_exits.length) {
      rows.push(["Time exit", esc(p.time_exits.map(function (x) {
        return [x.date, x.time, x.action].filter(Boolean).join(" ");
      }).join("; "))]);
    }
    if (p.close) {
      rows.push(["Closed at", esc(p.close.closed_at ? formatEt(p.close.closed_at) : emdash())]);
      rows.push(["Close reason", esc(p.close.close_reason || emdash())]);
      if (p.close.realized_pnl_net_fees_usd != null) rows.push(["Close realized", pnlHtml(p.close.realized_pnl_net_fees_usd)]);
    }
    var legs = tableBlock(
      "legs-" + (p.trade_id || p.strategy_id),
      [
        { key: "symbol", label: "Leg" },
        { key: "side", label: "Side" },
        { key: "weight_pct", label: "Weight", num: true, render: function (L) { return L.weight_pct == null ? emdash() : Number(L.weight_pct).toFixed(1) + "%"; }, sortValue: function (L) { return toNum(L.weight_pct); } },
        { key: "fill_price", label: "Fill", num: true, render: function (L) { return money(L.fill_price, L.fill_price != null && L.fill_price >= 100 ? 2 : 4); }, sortValue: function (L) { return toNum(L.fill_price); } },
        { key: "last_price", label: "Last", num: true, render: function (L) { return L.last_price == null ? emdash() : money(L.last_price, L.last_price >= 100 ? 2 : 4); }, sortValue: function (L) { return toNum(L.last_price); } },
        { key: "change_pct", label: "Chg", num: true, render: function (L) { return L.change_pct == null ? emdash() : pctAlready(L.change_pct, 2); }, sortValue: function (L) { return toNum(L.change_pct); } },
        { key: "notional_usd", label: "Notional", num: true, render: function (L) { return money(L.notional_usd); }, sortValue: function (L) { return toNum(L.notional_usd); } }
      ],
      p.legs || [],
      "No fill legs in the trade record",
      "This trade has no sourced leg fills."
    );
    return '<article class="card"><div class="pos-head"><div><h3>' + esc(p.strategy_id || p.trade_id) +
      '</h3><div class="dim">' + esc(p.name || p.trade_id || "") + '</div></div><div class="pills">' +
      pill(String(p.mode).toLowerCase() === "live" && p.real_order === true ? "live" : (p.mode || "paper"),
        String(p.mode).toLowerCase() === "live" && p.real_order === true ? "live" : "paper") +
      pill(p.status || "", kindLabel || "muted") + "</div></div>" + props(rows) +
      '<div style="margin-top:14px">' + legs + "</div></article>";
  }

  function matchesQuery(row, q) {
    if (!q) return true;
    return JSON.stringify(row).toLowerCase().indexOf(q) !== -1;
  }

  function renderOverview(root, dash) {
    var html = "";
    var kpiTone = {
      "Recorded equity": "",
      "Mark-adjusted equity": "em",
      "Open unrealized P&L": (toNum((dash.account || {}).open_unrealized_pnl) || 0) < 0 ? "coral" : "em",
      "Deployed / cash": "gold",
      "Open risk": "gold",
      "Paper approved": "em",
      "Open desk trades": "",
      "Still pending review": ""
    };
    html += '<div class="kpis">' + (dash.kpis || []).map(function (item) {
      return '<article class="kpi ' + (kpiTone[item.label] || "") + '"><div class="k">' + esc(item.label) + '</div><div class="v">' +
        kpiValue(item) + "</div>" + (item.hint ? '<div class="h">' + esc(item.hint) + "</div>" : "") + "</article>";
    }).join("") + "</div>";

    html += section("Freshest market prices", priceBoard(root, dash), "Newest sourced mark per symbol");
    if (dash.replay && dash.replay.rows && dash.replay.rows.length) {
      html += section("Replay ending equity", replayChart(dash.replay.rows), "Sourced from replay_performance.json");
    }
    html += section("Live readiness", readinessCards(dash), "50-trade / 80% win-rate gate");

    if (dash.issues && dash.issues.length) {
      html += '<div class="note"><b>Data-quality flags</b><ul>' +
        dash.issues.map(function (i) { return "<li>" + esc(i) + "</li>"; }).join("") + "</ul></div>";
    }

    var acc = dash.account || {};
    html += '<div class="grid-2">';
    html += '<section class="card"><h2>Account</h2>' + props([
      ["Recorded equity", money(acc.recorded_equity)],
      ["Mark-adjusted", money(acc.mark_adjusted_equity)],
      ["Open uPnL", pnlHtml(acc.open_unrealized_pnl)],
      ["Deployed", money(acc.deployed_usd)],
      ["Cash", money(acc.cash_usd)],
      ["Open risk", money(acc.total_open_risk, 0) + (acc.max_open_risk != null ? " of " + money(acc.max_open_risk, 0) : "")],
      ["Mode", pill(acc.account_mode || "paper", "paper")],
      ["Risk file as of", esc(acc.updated_at ? formatEt(acc.updated_at) : emdash())]
    ]) + '<p class="dim" style="margin-top:10px">Cash is recorded equity minus open production notionals. Mark-adjusted equity is recorded equity plus open production unrealized P&amp;L.</p></section>';

    html += '<section class="card"><h2>Risk event flags</h2>';
    if (dash.event_flags && dash.event_flags.length) {
      html += dash.event_flags.map(function (ev) {
        return '<p style="margin:0 0 10px"><span class="dim">' + esc(ev.at ? formatEt(ev.at) : "") +
          "</span><br><b>" + esc(ev.event || "") + "</b><br>" + esc(ev.effect || "") + "</p>";
      }).join("");
    } else {
      html += empty("No risk event flags", "The snapshot recorded an empty event_flags list.");
    }
    html += "</section></div>";

    html += section("Open production paper",
      (dash.open_positions && dash.open_positions.length)
        ? '<div class="cards">' + dash.open_positions.map(function (p) { return posCard(p, "good"); }).join("") + "</div>"
        : empty("No open production-book trades", "paper_trades.json has no open production positions in this snapshot."));

    html += section("Tester-only book",
      (dash.tester_positions && dash.tester_positions.length)
        ? '<div class="cards">' + dash.tester_positions.map(function (p) { return posCard(p, "muted"); }).join("") + "</div>"
        : empty("No tester-only trades", "The source files have no tester-only book in this snapshot."),
      "Not production P&amp;L");

    var evDate = asOfDate(root, dash);
    var evAll = (dash.regime && dash.regime.events) || [];
    var ev = evAll.filter(function (e) { return evDate && e.date_iso === evDate; });
    html += '<div class="grid-2">';
    html += '<section class="card"><h2>Regime (desk file)</h2>';
    if (dash.regime && dash.regime.head) {
      html += renderMarkdown(dash.regime.head) +
        '<p class="dim" style="margin-top:8px">Source: ' + esc(dash.regime.source) + " — quoted as written, not a live quote board.</p>";
    } else html += empty("daily_regime.md was not available", "");
    html += "</section>";
    html += '<section class="card"><h2>Events on this as-of date</h2>';
    if (ev.length) {
      html += tableBlock("events", [
        { key: "time_et", label: "Time ET" },
        { key: "event", label: "Event", wrap: true },
        { key: "impact", label: "Impact", render: function (e) { return pill(e.impact || "", /high/i.test(e.impact || "") ? "warn" : "muted"); } },
        { key: "source", label: "Source" }
      ], ev, "No events", "");
      if (dash.regime && dash.regime.events_updated) {
        html += '<p class="dim">Showing ' + esc(evDate) + ". Calendar last updated: " + esc(dash.regime.events_updated) + "</p>";
      }
    } else {
      html += empty("No events-calendar rows", "No parsed events for " + (evDate || "the as-of date") + ".");
    }
    html += omittedNote("robinhood_listings");
    html += "</section></div>";
    return html;
  }

  function renderOperations(root, dash) {
    var html = "";
    html += '<section class="panel"><h2>Pipeline and roles</h2>';
    if (dash.pipeline && dash.pipeline.desk_policy) html += "<p>" + esc(dash.pipeline.desk_policy) + "</p>";
    if (dash.pipeline && dash.pipeline.roles && dash.pipeline.roles.length) {
      html += '<div class="stack">' + dash.pipeline.roles.map(function (r) {
        return '<div class="role"><b>' + esc(r.title) + '</b><div class="dim">' + esc(r.summary || "") + "</div></div>";
      }).join("") + "</div>";
      html += '<p class="dim" style="margin-top:10px">Quoted from ' + esc(dash.pipeline.roles_source) + ".</p>";
    } else html += empty("ROLES.md was not available", "");
    html += "</section>";

    html += '<section class="panel"><h2>Usage rules</h2>';
    if (dash.usage_rules && dash.usage_rules.length) {
      html += '<ol class="rules">' + dash.usage_rules.map(function (r) { return "<li>" + esc(r) + "</li>"; }).join("") + "</ol>";
      html += '<p class="dim">From ' + esc(dash.usage_source) + ".</p>";
    } else html += empty("USAGE_RULES.md was not available", "");
    html += omittedNote("weekend_thin_hours_ops");
    html += "</section>";

    var w = dash.watcher || {};
    html += '<section class="panel"><h2>Watcher / setup levels</h2>';
    html += '<p class="dim">generated_at ' + esc(w.generated_at ? formatEt(w.generated_at) : emdash()) +
      " · freshness " + esc(w.freshness || emdash()) + " · " + esc(w.level_count || 0) + " levels</p>";
    html += tableBlock("watch-strats", [
      { key: "id", label: "ID" },
      { key: "status", label: "Status", render: function (s) { return pill(s.status || "", decisionKind(s.status) === "muted" ? "paper" : decisionKind(s.status)); } },
      { key: "market", label: "Market" },
      { key: "enabled", label: "Enabled", render: function (s) { return s.enabled === false ? "no" : "yes"; } },
      { key: "coverage", label: "Coverage", wrap: true }
    ], w.strategies || [], "No watcher strategies", "watch_levels.json had no strategy rows.");
    html += '<div style="height:12px"></div>';
    html += tableBlock("watch-levels", [
      { key: "strategy_id", label: "Strategy" },
      { key: "ticker", label: "Ticker" },
      { key: "kind", label: "Kind" },
      { key: "level", label: "Level", num: true, render: function (lv) { return lv.level == null ? emdash() : esc(String(lv.level)); }, sortValue: function (lv) { return toNum(lv.level); } },
      { key: "direction", label: "Dir" },
      { key: "trigger", label: "Trigger" },
      { key: "condition", label: "Condition", wrap: true }
    ], w.levels || [], "No watch levels", "watch_levels.json had no levels.");
    html += "</section>";
    return html;
  }

  function approvalCounts(dash) {
    var counts = dash.approval_counts || {};
    return DECISIONS.map(function (d) {
      return { id: d, count: counts[d] || 0 };
    });
  }

  function renderStrategies(root, dash) {
    var html = "";
    var q = state.query.trim().toLowerCase();
    html += section("Live readiness", readinessCards(dash));

    html += '<section class="panel"><h2>Approval status (paper-approved)</h2>';
    html += tableBlock("approval-status", [
      { key: "id", label: "ID" },
      { key: "name", label: "Name", wrap: true },
      { key: "status", label: "Status", render: function (a) { return pill(a.status, a.kind || "paper"); } },
      { key: "category", label: "Category" },
      { key: "score", label: "Score", num: true, sortValue: function (a) { return toNum(a.score); } },
      { key: "live_eligible", label: "live_eligible", render: function (a) { return String(a.live_eligible); } },
      { key: "decided_at", label: "Decided", render: function (a) { return esc(a.decided_at ? formatEt(a.decided_at) : emdash()); } },
      { key: "reason", label: "Reason", wrap: true }
    ], dash.approval_status || [], "No PAPER_APPROVED rows", "approved_strategies.json had no paper-approved status rows.");
    html += "</section>";

    html += '<section class="panel"><h2>Paper vs backtest (sourced)</h2>';
    html += '<p class="lede">Backtest columns are OOS figures from results_table.csv. Paper columns come from strategy_performance.json when present. Replay columns come from replay_performance.json. Missing cells are shown as em dashes — nothing is invented.</p>';
    var pvbPreview = dash.paper_vs_backtest || [];
    if (pvbPreview.length) {
      var maxCagr = Math.max.apply(null, pvbPreview.map(function (r) { return Math.abs(toNum(r.oos_cagr) || 0); }).concat([0.01]));
      html += '<div class="cmp">' + pvbPreview.map(function (r) {
        var cagr = toNum(r.oos_cagr);
        var w = cagr == null ? 0 : Math.max(4, Math.abs(cagr) / maxCagr * 100);
        var color = cagr == null ? "rgba(255,255,255,.12)" : (cagr >= 0 ? "#00E599" : "#FF4D6D");
        return '<div class="cmp-row"><div class="lab">' + esc(r.id) + '</div><div class="track"><div class="fill" style="width:' +
          w + "%;background:" + color + '"></div></div><div class="n">' + (cagr == null ? emdash() : pctFrac(cagr, 1)) + "</div></div>";
      }).join("") + "</div>";
    }
    var pvb = (dash.paper_vs_backtest || []).map(function (r) {
      var paper = r.paper || ((root.snapshot && root.snapshot.performance) || {})[r.id] || null;
      return Object.assign({}, r, { paper: paper });
    });
    html += tableBlock("pvb", [
      { key: "id", label: "ID" },
      { key: "decision", label: "Decision", render: function (r) { return pill(r.decision || "", decisionKind(r.decision)); } },
      { key: "score", label: "Score", num: true, sortValue: function (r) { return toNum(r.score); } },
      { key: "oos_cagr", label: "OOS CAGR", num: true, render: function (r) { return pctFrac(r.oos_cagr, 1); }, sortValue: function (r) { return toNum(r.oos_cagr); } },
      { key: "oos_sharpe", label: "OOS Sharpe", num: true, render: function (r) { return num(r.oos_sharpe, 2); }, sortValue: function (r) { return toNum(r.oos_sharpe); } },
      { key: "oos_maxdd", label: "OOS MaxDD", num: true, render: function (r) { return pctFrac(r.oos_maxdd, 1); }, sortValue: function (r) { return toNum(r.oos_maxdd); } },
      { key: "oos_win", label: "OOS win", num: true, render: function (r) { return pctFrac(r.oos_win, 1); }, sortValue: function (r) { return toNum(r.oos_win); } },
      { key: "paper_trades", label: "Paper trades", num: true, render: function (r) { return r.paper ? intOrDash(r.paper.trades) : emdash(); }, sortValue: function (r) { return r.paper ? toNum(r.paper.trades) : null; } },
      { key: "paper_pnl", label: "Paper realized", num: true, render: function (r) { return r.paper ? pnlHtml(r.paper.realized_pnl_usd) : emdash(); }, sortValue: function (r) { return r.paper ? toNum(r.paper.realized_pnl_usd) : null; } },
      { key: "replay_cagr_pct", label: "Replay CAGR", num: true, render: function (r) { return r.replay_cagr_pct == null ? emdash() : pctAlready(r.replay_cagr_pct, 2); }, sortValue: function (r) { return toNum(r.replay_cagr_pct); } },
      { key: "replay_end_equity", label: "Replay end eq.", num: true, render: function (r) { return money(r.replay_end_equity); }, sortValue: function (r) { return toNum(r.replay_end_equity); } },
      { key: "has_open_desk_trade", label: "Open now", render: function (r) { return r.has_open_desk_trade ? "yes" : "no"; } }
    ], pvb, "No paper vs backtest rows", "");
    html += "</section>";

    html += '<section class="panel"><h2>Scored 4 or 5 but rejected</h2>';
    html += tableBlock("rejected-high", [
      { key: "id", label: "ID" },
      { key: "name", label: "Name", wrap: true },
      { key: "score", label: "Score", num: true, sortValue: function (r) { return toNum(r.score); } },
      { key: "decided_at", label: "Decided", render: function (r) { return esc(r.decided_at ? formatEt(r.decided_at) : emdash()); } },
      { key: "reason", label: "Reason", wrap: true }
    ], dash.rejected_high_score || [], "No rejected strategies with a recorded backtest score of 4 or 5", "");
    html += "</section>";

    var p = dash.pending || {};
    html += '<section class="panel"><h2>Pending list (cross-checked)</h2>';
    html += '<p class="lede">' + esc(p.decided_count || 0) + " already decided · " + esc(p.still_count || 0) +
      " still pending. Names still listed in pending_strategies.json that already have a decision are shown as decided, not pending. Desk files are not modified.</p>";
    var pendingRows = (p.already_decided || []).concat(p.still_pending || []);
    html += tableBlock("pending", [
      { key: "id", label: "ID" },
      { key: "name", label: "Name", wrap: true },
      { key: "listed_status", label: "Listed as" },
      { key: "display_status", label: "Shown as", render: function (r) { return pill(r.display_status || r.decision || "", decisionKind(r.display_status || r.decision)); } },
      { key: "decided_at", label: "Decided at", render: function (r) { return esc(r.decided_at ? formatEt(r.decided_at) : emdash()); } },
      { key: "decision_source", label: "Decision source" }
    ], pendingRows, "No pending_strategies.json entries", p.still_count === 0 ? "Nothing is still pending review." : "");
    html += "</section>";

    html += '<section class="panel"><h2>All recorded decisions</h2>';
    html += '<p class="lede">live_eligible is the recorded field, not a recommendation. Counts: ' +
      esc(JSON.stringify(dash.approval_counts || {})) + "</p>";
    html += '<div class="toolbar">';
    html += '<input class="search" id="strategy-search" type="search" placeholder="Search strategies" value="' + esc(state.query) + '">';
    html += '<button type="button" class="pill-btn' + (state.decision === "ALL" ? " active" : "") + '" data-decision="ALL">All</button>';
    approvalCounts(dash).forEach(function (c) {
      html += '<button type="button" class="pill-btn' + (state.decision === c.id ? " active" : "") +
        '" data-decision="' + c.id + '">' + esc(c.id) + " · " + c.count + "</button>";
    });
    html += "</div>";
    var approvals = (dash.approvals_table || []).filter(function (a) {
      if (state.decision !== "ALL" && a.decision !== state.decision) return false;
      return matchesQuery(a, q);
    });
    html += tableBlock("approvals", [
      { key: "id", label: "ID" },
      { key: "name", label: "Name", wrap: true },
      { key: "decision", label: "Decision", render: function (a) { return pill(a.decision || "", decisionKind(a.decision)); } },
      { key: "category", label: "Category" },
      { key: "decided_at", label: "Decided at", render: function (a) { return esc(a.decided_at ? formatEt(a.decided_at) : emdash()); } },
      { key: "score", label: "Score", num: true, sortValue: function (a) { return toNum(a.score); } },
      { key: "live_eligible", label: "live_eligible", render: function (a) { return a.live_eligible == null ? emdash() : String(a.live_eligible); } }
    ], approvals, "No matching decisions", "Try another status pill or clear the search.");
    html += "</section>";
    return html;
  }

  function renderCategories(root, dash) {
    var c = dash.categories || {};
    var tested = ["Stocks & ETFs", "Crypto", "Options"].map(function (k) {
      return { label: k, count: (c.tested || {})[k] || 0 };
    });
    var appr = ["Stocks & ETFs", "Crypto", "Options"].map(function (k) {
      return { label: k, count: (c.paper_approved || {})[k] || 0 };
    });
    var html = '<div class="grid-2">';
    html += '<section class="card"><h2>Tested by category</h2>' + bars(tested, c.tested_total, "") +
      '<p class="dim">' + esc(c.tested_total || 0) + " rows in results_table.csv</p></section>";
    html += '<section class="card"><h2>Paper-approved by category</h2>' + bars(appr, Math.max(c.paper_approved_total || 1, 1), "green") +
      '<p class="dim">' + esc(c.paper_approved_total || 0) + " PAPER_APPROVED</p></section></div>";
    html += '<p class="lede">' + esc(c.rule || "") + "</p>";
    html += '<section class="panel"><h2>Minimum account tier (results_table.csv)</h2>';
    html += bars((dash.min_account || []).map(function (x) { return { label: x.label, count: x.count }; }), c.tested_total, "amber");
    if (!(dash.min_account || []).length) html += omittedNote("results_table") || empty("No tier counts available", "");
    html += "</section>";
    return html;
  }

  function replayChart(rows) {
    if (!rows || !rows.length) return "";
    var w = 640, h = 180, pad = 28;
    var vals = rows.map(function (r) { return toNum(r.end_equity); }).filter(function (v) { return v != null && v > 0; });
    if (!vals.length) return "";
    var logs = vals.map(function (v) { return Math.log(v); });
    var min = Math.min.apply(null, logs);
    var max = Math.max.apply(null, logs);
    if (max === min) max = min + 1;
    var bw = (w - pad * 2) / rows.length;
    var bars = rows.map(function (r, i) {
      var v = toNum(r.end_equity);
      var bh = (v == null || v <= 0) ? 0 : ((Math.log(v) - min) / (max - min)) * (h - pad * 2 - 8) + 8;
      var x = pad + i * bw + 8;
      var y = h - pad - bh;
      var color = v != null && r.start_equity != null && v >= r.start_equity ? "#00E599" : "#FF4D6D";
      return '<rect x="' + x + '" y="' + y + '" width="' + Math.max(10, bw - 16) + '" height="' + bh +
        '" rx="4" fill="' + color + '"></rect>' +
        '<text x="' + (x + Math.max(10, bw - 16) / 2) + '" y="' + (h - 8) +
        '" text-anchor="middle" fill="#9AA6B8" font-size="11">' + esc(r.id) + "</text>";
    }).join("");
    return '<svg class="chart" viewBox="0 0 ' + w + " " + h + '" role="img" aria-label="Replay ending equity by strategy, log scale">' +
      bars + "</svg><div class=\"legend\"><span>Ending equity, log scale</span><span><i class=\"swatch\" style=\"background:#00E599\"></i>At or above start equity</span>" +
      "<span><i class=\"swatch\" style=\"background:#FF4D6D\"></i>Below start equity</span></div>";
  }

  function renderReplay(root, dash) {
    var r = dash.replay || {};
    var html = "";
    if (r.meta) {
      html += '<section class="panel"><h2>Replay meta</h2>' + props([
        ["Generated", esc(r.meta.generated_at ? formatEt(r.meta.generated_at) : emdash())],
        ["Mode", esc(r.meta.mode || emdash())],
        ["Engine", esc(r.meta.engine || emdash())],
        ["Start equity", money(r.meta.start_equity)],
        ["Start source", esc(r.meta.start_equity_source || emdash())],
        ["Risk / trade", money(r.meta.risk_per_trade_usd)],
        ["Risk source", esc(r.meta.risk_source || emdash())],
        ["Data", esc(r.meta.data || emdash())]
      ]) + "</section>";
    }
    html += '<section class="panel"><h2>Replay results</h2>';
    html += replayChart(r.rows || []);
    html += tableBlock("replay", [
      { key: "id", label: "ID" },
      { key: "trade_count", label: "Trades", num: true, sortValue: function (x) { return toNum(x.trade_count); } },
      { key: "win_rate_pct", label: "Win %", num: true, render: function (x) { return x.win_rate_pct == null ? emdash() : pctAlready(x.win_rate_pct, 1); }, sortValue: function (x) { return toNum(x.win_rate_pct); } },
      { key: "avg_trade_usd", label: "Avg trade $", num: true, render: function (x) { return pnlHtml(x.avg_trade_usd, 2); }, sortValue: function (x) { return toNum(x.avg_trade_usd); } },
      { key: "profit_factor", label: "PF", num: true, render: function (x) { return num(x.profit_factor, 2); }, sortValue: function (x) { return toNum(x.profit_factor); } },
      { key: "end_equity", label: "End equity", num: true, render: function (x) { return money(x.end_equity); }, sortValue: function (x) { return toNum(x.end_equity); } },
      { key: "total_return_pct", label: "Total return", num: true, render: function (x) { return x.total_return_pct == null ? emdash() : pctAlready(x.total_return_pct, 2); }, sortValue: function (x) { return toNum(x.total_return_pct); } },
      { key: "cagr_pct", label: "CAGR", num: true, render: function (x) { return x.cagr_pct == null ? emdash() : pctAlready(x.cagr_pct, 2); }, sortValue: function (x) { return toNum(x.cagr_pct); } },
      { key: "max_drawdown_pct", label: "Max DD", num: true, render: function (x) { return x.max_drawdown_pct == null ? emdash() : pctAlready(x.max_drawdown_pct, 2); }, sortValue: function (x) { return toNum(x.max_drawdown_pct); } },
      { key: "period_years", label: "Period years", num: true, render: function (x) { return x.period_years == null ? emdash() : Number(x.period_years).toFixed(2); }, sortValue: function (x) { return toNum(x.period_years); } }
    ], r.rows || [], "No replay_performance.json strategies", "Replay rows were empty in this snapshot.");
    html += omittedNote("year_end_equity_chart");
    html += omittedNote("replay_tests");
    html += "</section>";
    return html;
  }

  function renderResearch(root, dash) {
    var maxFunnel = Math.max.apply(null, (dash.funnel || []).map(function (x) { return x.count || 0; }).concat([1]));
    var html = '<section class="panel"><h2>Research funnel</h2>' +
      bars((dash.funnel || []).map(function (x) { return { label: x.label, count: x.count }; }), maxFunnel, "") + "</section>";
    var scores = Object.keys(dash.score_counts || {}).sort().map(function (k) {
      return { label: "Score " + k, count: dash.score_counts[k] };
    });
    html += '<section class="panel"><h2>Score distribution</h2>' +
      (scores.length ? bars(scores, dash.categories && dash.categories.tested_total, "amber") : empty("No scores in results_table.csv", "")) +
      "</section>";
    html += '<section class="panel"><h2>Overfit stats on decided names</h2>';
    html += '<p class="lede">Only rows that already record PBO, DSR, or holdout Sharpe in approved_strategies.json are listed. Dates and missing cells are left blank when the file has no value.</p>';
    html += tableBlock("overfit", [
      { key: "id", label: "ID" },
      { key: "decision", label: "Decision" },
      { key: "score", label: "Score", num: true },
      { key: "pbo", label: "PBO", num: true },
      { key: "dsr", label: "DSR", num: true },
      { key: "holdout_sharpe", label: "Holdout Sharpe", num: true },
      { key: "failed_criteria", label: "Failed criteria", wrap: true },
      { key: "decided_at", label: "Decided" }
    ], dash.overfit || [], "No decided strategies record PBO/DSR/holdout Sharpe", "The overfit list is empty in this snapshot.");
    html += "</section>";
    html += '<section class="panel"><h2>Scanner → tester queue</h2>';
    html += tableBlock("queue", [
      { key: "id", label: "ID" },
      { key: "written", label: "Written" },
      { key: "route", label: "Route", wrap: true },
      { key: "status", label: "Status", render: function (r) { return pill(r.status || "", "info"); } },
      { key: "notes", label: "Notes", wrap: true }
    ], dash.queue || [], "research/queue.md was missing or had no table rows", "");
    html += "</section>";
    html += '<section class="panel"><h2>Research batches (results_table.csv)</h2>';
    html += tableBlock("batches", [
      { key: "batch", label: "Batch" },
      { key: "count", label: "Rows", num: true, sortValue: function (r) { return toNum(r.count); } }
    ], dash.research_batches || [], "No batch column values", "");
    html += "</section>";
    if (dash.deterioration) {
      html += '<section class="panel"><h2>Deterioration journal</h2>';
      html += '<p class="dim">updated ' + esc(dash.deterioration.updated_at ? formatEt(dash.deterioration.updated_at) : emdash()) +
        " · " + esc(dash.deterioration.policy || "") + "</p>";
      var flagged = dash.deterioration.flagged;
      if (Array.isArray(flagged) && flagged.length) {
        html += "<pre class=\"md\">" + esc(JSON.stringify(flagged, null, 2)) + "</pre>";
      } else {
        html += empty("No flagged candidates", "journal/deterioration_flags.json has an empty flagged list.");
      }
      html += "</section>";
    }
    return html;
  }

  function renderProductivity(root, dash) {
    var html = '<section class="panel"><h2>Desk file freshness</h2>';
    html += '<p class="lede">These are sourced file timestamps, not bot usage or last-action logs.</p>';
    html += tableBlock("freshness", [
      { key: "label", label: "Artifact" },
      { key: "as_of", label: "As of", render: function (r) { return esc(r.as_of ? formatEt(r.as_of) : emdash()); } },
      { key: "source", label: "Source" }
    ], dash.file_freshness || [], "No file-freshness rows", "");
    html += omittedNote("bot_productivity_activity");
    html += omittedNote("live_gate_trade_count");
    html += "</section>";
    if (dash.regime && dash.regime.briefing_head) {
      html += '<section class="panel"><h2>Daily briefing (file head)</h2>' + renderMarkdown(dash.regime.briefing_head) + "</section>";
    }
    return html;
  }

  var RENDER = {
    overview: renderOverview,
    operations: renderOperations,
    strategies: renderStrategies,
    categories: renderCategories,
    replay: renderReplay,
    research: renderResearch,
    productivity: renderProductivity
  };

  function tabFromHash() {
    var h = (location.hash || "").replace(/^#/, "");
    return TABS.some(function (t) { return t.id === h; }) ? h : "overview";
  }

  function paintTabs(active) {
    var html = TABS.map(function (t) {
      return '<button type="button" class="tab' + (t.id === active ? " active" : "") +
        '" role="tab" aria-selected="' + (t.id === active ? "true" : "false") +
        '" data-tab="' + t.id + '">' + esc(t.label) + "</button>";
    }).join("");
    document.getElementById("tabs").innerHTML = html;
    document.getElementById("dock").innerHTML = TABS.map(function (t) {
      return '<button type="button" class="dock-btn' + (t.id === active ? " active" : "") +
        '" role="tab" aria-selected="' + (t.id === active ? "true" : "false") +
        '" data-tab="' + t.id + '">' + esc(t.label) + "</button>";
    }).join("");
  }

  function show(id, keepScroll) {
    var changed = state.tab !== id;
    state.tab = id;
    var fn = RENDER[id] || RENDER.overview;
    document.getElementById("app").innerHTML = '<div class="pane" id="pane-' + id + '">' + fn(state.root, state.dash) + "</div>";
    paintTabs(id);
    if (changed && !keepScroll) window.scrollTo(0, 0);
    var search = document.getElementById("strategy-search");
    if (search) {
      search.addEventListener("input", function () {
        state.query = search.value;
        show("strategies");
        var again = document.getElementById("strategy-search");
        if (again) {
          again.focus();
          again.setSelectionRange(again.value.length, again.value.length);
        }
      });
    }
  }

  function paintChrome() {
    var root = state.root;
    var dash = state.dash;
    var b = dash.banner || {};
    document.getElementById("eyebrow").textContent = b.eyebrow || "Trading team";
    document.getElementById("title").textContent = b.title || "Trading Desk Dashboard";
    document.getElementById("summary").textContent = b.summary || "";
    document.getElementById("note").textContent = b.note || "";
    var acc = dash.account || {};
    var av = acc.mark_adjusted_equity != null ? acc.mark_adjusted_equity : acc.recorded_equity;
    document.getElementById("acct-value").textContent = money(av);
    var pnl = toNum(acc.open_unrealized_pnl);
    var pnlEl = document.getElementById("acct-pnl");
    if (pnl == null) {
      pnlEl.className = "pnl-badge";
      pnlEl.textContent = "P&L —";
    } else {
      pnlEl.className = "pnl-badge " + (pnl > 0 ? "up" : pnl < 0 ? "down" : "");
      pnlEl.innerHTML = pnlHtml(pnl) + "&nbsp;open P&amp;L";
    }
    var dl = [];
    if (acc.cash_usd != null) dl.push(money(acc.cash_usd) + " cash");
    if (acc.deployed_usd != null) dl.push(money(acc.deployed_usd) + " deployed");
    document.getElementById("acct-delta").innerHTML = dl.join(" · ");
    var cash = toNum(acc.cash_usd) || 0;
    var dep = toNum(acc.deployed_usd) || 0;
    var total = cash + dep;
    var cashPct = total > 0 ? (cash / total) * 100 : 0;
    var depPct = total > 0 ? (dep / total) * 100 : 0;
    document.getElementById("alloc-cash").style.width = cashPct + "%";
    document.getElementById("alloc-dep").style.width = depPct + "%";
    document.getElementById("alloc-legend").textContent =
      money(cash) + " cash · " + money(dep) + " deployed" +
      (acc.recorded_equity != null ? " · recorded " + money(acc.recorded_equity) : "");
    var asof = dash.as_of || root.as_of;
    var built = root.built_at;
    document.getElementById("asof").innerHTML = asof
      ? ('<span class="live-dot"></span>Last updated <b>' + esc(asof) + "</b>" +
        (dash.as_of_source ? " · " + esc(dash.as_of_source) : "") +
        (built ? " · page generated " + esc(formatEt(built)) : ""))
      : ("Page generated " + esc(built ? formatEt(built) : ""));
    var foot = "<div>Trading team only. Excluded: " + esc((root.excluded || []).join(", ")) + "</div>";
    foot += "<div>Sources</div><ul>" + (dash.sources || []).map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("") + "</ul>";
    var om = root.omitted_sections || [];
    if (om.length) {
      foot += "<div>Canvas sections omitted because no sourced figure existed</div><ul>" +
        om.map(function (x) { return "<li>" + esc(x.reason) + "</li>"; }).join("") + "</ul>";
    }
    document.getElementById("footer").innerHTML = foot;
  }

  function boot(data) {
    try {
      state.root = data;
      state.dash = data.dashboard || {};
      paintChrome();
      show(tabFromHash());
    } catch (err) {
      fail("Dashboard render failed: " + (err && err.message ? err.message : err));
    }
  }

  function fail(msg) {
    document.getElementById("app").innerHTML = '<div class="err">' + esc(msg) + "</div>";
  }

  function onTabClick(e) {
    var btn = e.target.closest("[data-tab]");
    if (!btn || !state.root) return;
    var id = btn.getAttribute("data-tab");
    if (location.hash !== "#" + id) history.replaceState(null, "", "#" + id);
    show(id);
  }
  document.getElementById("tabs").addEventListener("click", onTabClick);
  document.getElementById("dock").addEventListener("click", onTabClick);

  document.getElementById("app").addEventListener("click", function (e) {
    var decisionBtn = e.target.closest("[data-decision]");
    if (decisionBtn) {
      state.decision = decisionBtn.getAttribute("data-decision");
      show("strategies");
      return;
    }
    var sortBtn = e.target.closest("[data-table][data-key]");
    if (sortBtn) {
      var id = sortBtn.getAttribute("data-table");
      var key = sortBtn.getAttribute("data-key");
      var st = sortState(id);
      if (st.key === key) st.dir = -st.dir;
      else { st.key = key; st.dir = 1; }
      show(state.tab);
    }
  });

  window.addEventListener("hashchange", function () {
    if (state.root) show(tabFromHash());
  });

  fetch("./data.json?t=" + Date.now(), { cache: "no-store" })
    .then(function (r) {
      if (!r.ok) throw new Error("data.json HTTP " + r.status);
      return r.json();
    })
    .then(boot)
    .catch(function (err) {
      fail("Could not load data.json: " + (err && err.message ? err.message : err));
    });
})();
