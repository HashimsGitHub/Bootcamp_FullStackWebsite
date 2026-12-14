/* =====================================================================
   Match widgets for the Stadium theme
   - "Latest result" score strip (overlaps the bottom of the hero)
   - "Next match" card with a live countdown

   Usage (from app.js, after fixtures load):
     window.MatchWidgets.render({
       clubName: "Hawks CC",                 // optional, defaults to #site-name
       timeZone: "Australia/Brisbane",       // optional, IANA zone for dates
       lastResult: { title, opponent, venue, start, ourScore, theirScore, home, result, summary },
       nextMatch:  { title, opponent, venue, start, home }
     });

   Or, for a static site, add a script element with type="application/json"
   and id="match-data" containing { "nextMatch": {...}, "lastResult": {...} }.
   It renders on load.

   Field notes
     start       ISO date-time string, e.g. "2026-12-19T09:00:00+10:00"
     opponent    omit for events with no opponent (swim meets, training days)
     ourScore /  numbers or text ("245/6", "6-4 6-3"). Win/Draw/Loss is worked
     theirScore  out for numbers; pass `result` ("Win", "Loss"...) for text scores
     summary     text shown instead of scores, e.g. "12 PBs, 5 golds"
     home        false = we are the away side (shown on the right). Default true.
     label       optional type word, e.g. "training" -> "Next training"

   Pass null for a widget to hide it. All text is inserted with textContent.
   ===================================================================== */
(function () {
  "use strict";

  const LABELS = {
    default: { next: "Next match", last: "Latest result", live: "Under way" },
    swimming: { next: "Next meet", last: "Latest meet", live: "Racing now" },
    tennis: { next: "Next match", last: "Latest result", live: "On court now" },
  };

  let timer = null;
  let zone;

  function labels() {
    const sport = document.documentElement.dataset.sport;
    return { ...LABELS.default, ...(LABELS[sport] || {}) };
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function initials(name) {
    return String(name || "?")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => word[0])
      .join("")
      .toUpperCase();
  }

  function toDate(value) {
    const date = value ? new Date(value) : null;
    return date && !Number.isNaN(date.getTime()) ? date : null;
  }

  function formatDate(date) {
    try {
      return format(date);
    } catch {
      zone = undefined;
      return format(date);
    }
  }

  function format(date) {
    return new Intl.DateTimeFormat(undefined, {
      timeZone: zone,
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(date);
  }

  function side(name, isUs, extra) {
    const wrap = el("div", "side" + (isUs ? " us" : ""));
    wrap.append(el("span", "crest", initials(name)), el("h3", "team-name", name));
    if (extra) wrap.append(extra);
    return wrap;
  }

  function scoreText(value) {
    return value === undefined || value === null || String(value).trim() === "" ? "–" : String(value);
  }

  function heading(base, match) {
    if (!match.label) return base;
    const word = String(match.label).trim();
    return base.split(" ")[0] + " " + word.charAt(0).toUpperCase() + word.slice(1);
  }

  function outcomeOf(match) {
    if (match.result) return String(match.result);
    const ours = Number(match.ourScore);
    const theirs = Number(match.theirScore);
    if (scoreText(match.ourScore) === "–" || scoreText(match.theirScore) === "–" || Number.isNaN(ours) || Number.isNaN(theirs)) return "";
    return ours > theirs ? "Win" : ours < theirs ? "Loss" : "Draw";
  }

  function meta(match) {
    const line = el("p", "widget-meta");
    const date = toDate(match.start);
    if (date) {
      const time = el("time", "", formatDate(date));
      time.dateTime = date.toISOString();
      line.append(time);
    }
    if (match.venue) line.append(el("span", "venue", match.venue));
    return line;
  }

  function renderLast(box, match, club, text) {
    box.replaceChildren();
    if (!match) {
      box.hidden = true;
      return;
    }
    box.append(el("p", "widget-label", heading(text.last, match)));
    if (match.title) box.append(el("p", "widget-title-text", match.title));

    if (match.opponent) {
      const outcome = outcomeOf(match);
      const usHome = match.home !== false;
      const us = side(club, true, outcome ? el("span", "outcome outcome-" + outcome.toLowerCase(), outcome) : null);
      const them = side(match.opponent, false);

      const score = el("p", "score");
      if (match.summary) {
        score.append(el("span", "score-text", match.summary));
      } else {
        const ours = el("span", "", scoreText(match.ourScore));
        const theirs = el("span", "", scoreText(match.theirScore));
        score.append(usHome ? ours : theirs, el("span", "dash", ":"), usHome ? theirs : ours);
      }
      const row = el("div", "vs-row");
      row.append(usHome ? us : them, score, usHome ? them : us);
      box.append(row);
    } else {
      const solo = match.summary || match.result ||
        (scoreText(match.ourScore) !== "–" ? scoreText(match.ourScore) : "");
      if (solo) box.append(el("p", "score solo", solo));
    }
    box.append(meta(match));
    box.hidden = false;
  }

  function renderNext(box, match, club, text) {
    box.replaceChildren();
    if (!match) {
      box.hidden = true;
      return;
    }
    const head = el("header", "widget-head");
    head.append(el("h3", "", heading(text.next, match)));
    box.append(head);

    const body = el("div", "widget-body");
    if (match.opponent) {
      const usHome = match.home !== false;
      const us = side(club, true);
      const them = side(match.opponent, false);
      const vs = el("span", "vs-pill", "VS");
      const row = el("div", "vs-row");
      row.append(usHome ? us : them, vs, usHome ? them : us);
      body.append(row);
    }
    if (match.title) body.append(el("p", "widget-title-text", match.title));
    body.append(meta(match));

    const date = toDate(match.start);
    if (date) {
      const countdown = el("div", "countdown");
      countdown.setAttribute("role", "timer");
      countdown.setAttribute("aria-label", "Time until start");
      body.append(countdown);
      startCountdown(countdown, date, text.live);
    }
    box.append(body);
    box.hidden = false;
  }

  function startCountdown(node, date, liveText) {
    const units = [
      ["days", 86400],
      ["hrs", 3600],
      ["mins", 60],
      ["secs", 1],
    ];
    const blocks = units.map(([unit]) => {
      const block = el("div", "countdown-block");
      const num = el("span", "num", "00");
      block.append(num, el("span", "unit", unit));
      node.append(block);
      return num;
    });

    function tick() {
      let left = Math.floor((date.getTime() - Date.now()) / 1000);
      if (left <= 0) {
        node.replaceChildren(el("span", "countdown-live", liveText));
        clearInterval(timer);
        return;
      }
      units.forEach(([, size], i) => {
        const value = Math.floor(left / size);
        left -= value * size;
        blocks[i].textContent = String(value).padStart(2, "0");
      });
    }
    tick();
    timer = setInterval(tick, 1000);
  }

  function render(data = {}) {
    const wrap = document.getElementById("match-centre");
    const last = document.getElementById("last-result");
    const next = document.getElementById("next-match");
    if (!wrap || !last || !next) return;

    clearInterval(timer);
    zone = data.timeZone || undefined;
    const text = labels();
    const club =
      data.clubName || document.getElementById("site-name")?.textContent.trim() || "Our club";

    renderLast(last, data.lastResult || null, club, text);
    renderNext(next, data.nextMatch || null, club, text);
    wrap.hidden = last.hidden && next.hidden;
  }

  window.MatchWidgets = { render };

  function autoInit() {
    const source = document.getElementById("match-data");
    if (!source) return;
    try {
      render(JSON.parse(source.textContent));
    } catch (error) {
      console.warn("Match widgets: could not read #match-data", error);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", autoInit);
  } else {
    autoInit();
  }
})();
