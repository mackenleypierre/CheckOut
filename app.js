/* ==========================================================
   1. DATA AND STATE (all canned; nothing is saved or sent)
========================================================== */


const $ = (selector) => document.querySelector(selector);

// Today's schedule: [time, class name, room]
const EV = [
  ["9:00", "Physics Lecture", "Olin Hall 107"],
  ["11:00", "Networks Class", "Fuller Labs 320"],
  ["1:00", "Chem Lab", "Goddard Hall 126"],
  ["6:00", "Robotics Club", "Campus Center"],
];

// Tag status: CSS class -> [icon, label]
const ST = {
  ok: ["✓", "Connected"],
  miss: ["!", "Missing"],
  low: ["▼", "Low battery (12%)"],
  none: ["○", "No tag"],
};

const DOT_COLORS = ["#7C3AED", "#D97706", "#059669", "#DB2777"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const blankAdd = () => ({ n: "", e: "", p: "idle" }); // add-tag form: name, error, pairing phase

// S holds everything the screen depends on. Key R rebuilds it with fresh().
const fresh = () => ({
  h: ["home"],         // screen history (for Back / Forward)
  i: 0,                // position in history
  panel: true,         // is the Item List side panel open?
  sel: null,           // item whose detail is shown in the panel
  chg: false,          // class-change banner on? (key N)
  door: false,         // door-check alert on? (key D)
  day: 25,             // day chosen in the calendar
  add: blankAdd(),
  rm: null,            // item id waiting for YES / NO
  gone: null,          // last removed item (for Undo)
  tries: 0,            // pairing attempts; the first one always fails
  toast: "",
  svc: ["Canvas", "Outlook Calendar", "Google Calendar"],
  se: "",              // add-service error
  sn: "",              // add-service name typed so far
  // Tags are their own list, so removing an item from the Item List does NOT remove its tag
  tags: [
    { id: 1, n: "Laptop + charger", st: "ok" },
    { id: 2, n: "Scientific calculator", st: "miss" },
    { id: 3, n: "Lab goggles", st: "ok" },
    { id: 4, n: "Lab notebook", st: "low" },
  ],
  items: [
    { id: 1, n: "Laptop + charger", why: "Networks Class, 11:00", p: true },
    { id: 2, n: "Scientific calculator", why: "Physics exam today, 9:00", p: false },
    { id: 3, n: "Lab goggles", why: "Chem Lab, 1:00", p: false },
    { id: 4, n: "Lab notebook", why: "Chem Lab, 1:00", p: false },
    { id: 5, n: "Umbrella", why: "Rain likely after 2 PM", p: false },
  ],
});

let S = fresh();
let toastTimer;

/* ==========================================================
   2. SMALL HELPERS
========================================================== */

const cur = () => S.h[S.i];                              // current screen name
const left = () => S.items.filter((i) => !i.p).length;   // items still to pack

// An item's tag (matched by name) and that tag's status ("none" if it has no tag)
const tagOf = (item) => S.tags.find((t) => t.n.toLowerCase() === item.n.toLowerCase());
const stOf = (item) => (tagOf(item) ? tagOf(item).st : "none");
const chip = (k) => `<span class="chip ${k}">${ST[k][0]} ${ST[k][1]}</span>`;

function toast(message) {
  clearTimeout(toastTimer);
  S.toast = message;
  toastTimer = setTimeout(() => { S.toast = ""; render(); }, 4000);
}

// Go to a screen and add it to the history (drops any "forward" screens)
function go(name) {
  S.h = S.h.slice(0, S.i + 1);
  S.h.push(name);
  S.i++;
  S.panel = name === "home";
  S.sel = null;
}

/* ==========================================================
   3. SCREENS: each returns the HTML for one screen
   ========================================================== */

// Shared cyan window: title bar with Back and close, then the body
const win = (title, body) => `
  <section class="win">
    <div class="tb">
      <button class="pill" data-a="back" aria-label="Back">◀ Back</button>
      <h2>${title}</h2>
      <button class="pill" data-a="close" aria-label="Close and go Home">✕</button>
    </div>
    <div class="bd">${body}</div>
  </section>`;

// One schedule row (used by Home and by the calendar day screen)
const evc = (e, changed) => `
  <div class="card ${changed ? "chg" : ""}">
    <div class="t">${e[0]}</div>
    <div style="flex:1">
      <div class="n">${e[1]}</div>
      <div class="r">${changed ? "Fuller Labs 210 (was 320)" : e[2]}</div>
    </div>
    ${changed ? '<span class="chip low">▲ Room changed</span>' : ""}
  </div>`;

const home = () => `
  ${S.chg ? `
    <div class="ban">
      <span>▲</span>
      <b>Class update: Networks Class moved to Fuller Labs 210. Updated 7:51 AM from Canvas.</b>
      <button class="pill" data-a="ack">Got it</button>
    </div>` : ""}
  <div class="wx">
    <b>38°F</b>
    <span>Cloudy now. <strong>Rain likely after 2 PM (70%).</strong> High 44°F.</span>
  </div>
  ${EV.map((e) => evc(e, S.chg && e[1] === "Networks Class")).join("")}`;

const HOURLY = [
  ["8 AM", "38°F Cloudy"], ["9 AM", "39°F Cloudy"], ["10 AM", "40°F Cloudy"], ["11 AM", "41°F Cloudy"],
  ["12 PM", "42°F Cloudy"], ["1 PM", "43°F Cloudy"], ["2 PM", "43°F Rain 70%"], ["3 PM", "42°F Rain 70%"],
];

const wx = () => win("Weather", `
  <div class="sun">38°F</div>
  <p style="text-align:center;font-size:1.6rem;margin-bottom:.8rem">Cloudy now · Worcester, MA</p>
  <div class="strip">
    ${HOURLY.map((x) => `<div><b>${x[0]}</b><br>${x[1]}</div>`).join("")}
  </div>`);

// Events for a calendar day. Nov 1, 2026 is a Sunday, so weekday = (day - 1) % 7.
function evs(d) {
  const w = (d - 1) % 7;

  if (d === 26) {
    return [["", "No classes", "Thanksgiving holiday"]];
  }
  if (w === 3) {
    return EV;
  }                         // Wednesday: full schedule
  if (w === 1 || w === 5) {
    return [EV[0], EV[1]];  // Mon / Fri
  }
  if (w === 2 || w === 4) {
    return [EV[2], EV[3]];  // Tue / Thu
  }

  return [];                                      // weekend
}

const cal = () => {
  let cells = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]
    .map((x) => `<div class="h">${x}</div>`).join("");
    
  for (let d = 1; d <= 35; d++) {
    if (d > 30) { // empty cells after Nov 30
      cells += "<div></div>"; 
      continue; 
    } 

    const n = d === 26 ? 0 : evs(d).length;
    const dots = DOT_COLORS.slice(0, n)
      .map((c) => `<span class="dot" style="background:${c}"></span>`).join("");

    cells += `
      <button class="${d === 25 ? "td" : ""}" data-a="day" data-i="${d}"
              aria-label="November ${d}, ${n} event${n === 1 ? "" : "s"}">
        ${d}<br>${dots}
      </button>`;
  }

  return win("Calendar · November 2026", `
    <div class="cal">${cells}</div>
    <p style="font-size:1.1rem;margin-top:.6rem">Tap a day to see its events.</p>`);
};

const day = () => {
  const d = S.day;
  const list = evs(d);

  return win(`${WEEKDAYS[(d - 1) % 7]}, Nov ${d}${d === 25 ? " (today)" : ""}`, `
    <div style="display:flex;justify-content:space-between;margin-bottom:.8rem">
      <button class="pill" data-a="dd" data-i="-1" ${d <= 1 ? "disabled" : ""}>◀ Previous day</button>
      <button class="pill" data-a="dd" data-i="1" ${d >= 30 ? "disabled" : ""}>Next day ▶</button>
    </div>
    ${list.length
      ? list.map((e) => evc(e, d === 25 && S.chg && e[1] === "Networks Class")).join("")
      : '<p style="font-size:1.7rem">No events on this day.</p>'}`);
};

const menu = () => win("Items & Tags", `
  <button class="wbtn" data-a="go" data-i="tags">View Current Tags</button>
  <button class="wbtn" data-a="go" data-i="add">Add new Tags</button>
  <button class="wbtn" data-a="dev">User Manual</button>`);

const tags = () => win("Current Tags", `
  <table class="tbl">
    <tr><th>Number</th><th>Item Name</th><th>Connection</th><th>Remove</th></tr>
    ${S.tags.length ? S.tags.map((t, k) => `
      <tr>
        <td>${k + 1}</td>
        <td>${t.n}</td>
        <td>${chip(t.st)}</td>
        <td><button class="rem" data-a="rmt" data-i="${t.id}" aria-label="Remove tag for ${t.n}">Remove?</button></td>
      </tr>`).join("") : '<tr><td colspan="4">No tags yet. Use Add new Tags.</td></tr>'}
  </table>
  <p style="font-size:1.1rem;margin-top:.8rem">
    Tags are checked every few minutes. "Missing" means the board has not seen the tag recently.
    Removing an item from the Item List does not remove its tag; use Remove? here to remove a tag.
  </p>`);


// Add-tag screen has three states: form (idle), searching (wait), error (fail)
const add = () => {
  const a = S.add;
  let body;
  if (a.p === "wait") {
    body = `
      <p class="step" style="text-align:center">Looking for your tag near the board…</p>
      <div class="spin" role="status" aria-label="Searching"></div>`;
  } 
  else if (a.p === "fail") {
    body = `
      <p class="step"><b>Tag not found.</b> Make sure the tag is switched on (press its button once)
        and within 4 inches of the board.</p>
      <div style="text-align:center">
        <button class="oval yes" data-a="sub">Try again</button>
        <button class="oval no" data-a="close">Cancel</button>
      </div>`;
  } 
  else {
    body = `
      <p class="step">1. Turn on the tag and put it near the board.</p>
      <p class="step">2. Insert name of tag</p>
      <input type="text" id="nm" value="${a.n}" maxlength="30" aria-label="Name of tag" placeholder="e.g. Headphones">
      ${a.e ? `<div class="err" role="alert">${a.e}</div>` : ""}
      <div style="text-align:center"><button class="oval yes" data-a="sub">Submit</button></div>`;
  }

  return win("Add new Tag", body);
};

const set = () => `
  <section class="win">
    <div class="tb">
      <button class="pill" data-a="back">◀ Back</button>
      <h2>Settings</h2>
      <button class="pill" data-a="close" aria-label="Close">✕</button>
    </div>
    <div class="set">
      <div class="sb">
        <button class="on">Calendar Sync</button>
        ${["Display", "Text Size", "Alerts", "Quiet Hours", "Privacy and data use", "Roommates", "About"]
          .map((x) => `<button data-a="dev">${x}</button>`).join("")}
      </div>
      <div class="gd">
        ${S.svc.map((x) => `<button data-a="dev">${x}<br><small>Connected</small></button>`).join("")}
        <button class="add" data-a="go" data-i="svc">Add new Service<br>＋</button>
      </div>
    </div>
  </section>`;

const svc = () => win("Add new Service", `
  <p class="step">1. Enter your preferred name for this service</p>
  <input type="text" id="sn" value="${S.sn}" aria-label="Service name">
  ${S.se ? `<div class="err" role="alert">${S.se}</div>` : ""}
  <p class="step">2. Using your phone, please scan this QR code and connect with this service</p>
  <div class="qr" role="img" aria-label="QR code placeholder"></div>
  <div style="text-align:center"><button class="oval yes" data-a="svcok">Done</button></div>`);

// Confirmation screen for both kinds of removal: S.rm = { k: "item" | "tag", id, back }
const rm = () => {
  const isTag = S.rm.k === "tag";
  const thing = (isTag ? S.tags : S.items).find((x) => x.id === S.rm.id);
  return `
    <div class="ov2">
      ${isTag
        ? `Are you sure you want to remove the tag for "${thing.n}"? The board will stop tracking it.`
        : `Are you sure you want to remove "${thing.n}" from your Item List? Its tag will stay.`}<br>
      <button class="oval yes" data-a="yes">YES</button>
      <button class="oval no" data-a="no">NO</button>
    </div>`;
};

const rmd = () => `
  <div class="ov2">
    ${S.gone && S.gone.k === "tag" ? "Tag" : "Item"} Removed.<br>You can now close out this page.<br>
    <button class="oval yes" data-a="undo">Undo</button>
    <button class="oval no" data-a="close">Close</button>
  </div>`;

const SCREENS = { home, wx, cal, day, menu, tags, add, set, svc, rm, rmd };

/* ==========================================================
   4. ITEM LIST SIDE PANEL (slides in from the right)
   ========================================================== */
function panel() {
  const sel = S.items.find((i) => i.id === S.sel);
  let inner;
  if (sel) {
    // Detail view: why the item is listed, tag status, sync times
    inner = `
      <h2>${sel.n}</h2>
      <p style="font-size:1.3rem;margin:.6rem 0"><b>Why it is here:</b> ${sel.why}.</p>
      <p style="font-size:1.3rem;margin-bottom:.6rem"><b>Tag:</b> ${chip(stOf(sel))}
        ${stOf(sel) === "miss" ? " The board has not seen it for 10 min." : ""}</p>
      <p style="font-size:1.05rem;margin-bottom:.8rem">Calendar last synced 7:42 AM. Tags last checked 7:41 AM.</p>
      <button class="pill" data-a="skip" data-i="${sel.id}">Not needed today</button>
      <button class="pill" data-a="bk">Back</button>`;
  } 
  else {
    // List view: checkbox, name + reason + status, Remove? button
    inner = `
      <h2>Item List</h2>
      <div class="sub">${left() ? left() + " still to pack" : "Everything packed"} · Last updated 7:42 AM</div>
      ${S.items.map((i) => `
        <div class="it ${i.p ? "done" : ""}">
          <button class="ck" data-a="pack" data-i="${i.id}" aria-label="Mark ${i.n} packed">${i.p ? "✓" : ""}</button>
          <button class="nm" data-a="sel" data-i="${i.id}">
            <b>${i.n}</b><span>${i.why}</span> ${chip(stOf(i))}
          </button>
          <button class="rem" data-a="rm" data-i="${i.id}">Remove?</button>
        </div>`).join("")}`;
  }
  
  return `
    <aside>
      <button class="tab" data-a="pn" aria-label="Close Item List">ITEM LIST</button>
      <div class="in">${inner}</div>
    </aside>`;
}

/* ==========================================================
   5. DOOR-CHECK ALERT (facilitator key D)
   ========================================================== */
function doorDlg() {
  const missing = S.items.filter((i) => stOf(i) === "miss" && !i.p);
  if (!missing.length) {
    return `
      <div class="ov"><div class="door good" role="alertdialog">
        <h2 style="color:var(--ok)">✓ You have everything</h2>
        <p class="big">Have a great day!</p>
        <button class="oval yes" data-a="dc">Close</button>
      </div></div>`;
  }

  return `
    <div class="ov"><div class="door" role="alertdialog">
      <h2>! Wait, you are missing ${missing.length} item${missing.length > 1 ? "s" : ""}</h2>
      ${missing.map((i) => `
        <div class="big">${i.n}</div>
        <p>Needed for ${i.why}. The board has not seen its tag for 10 min.</p>`).join("")}
      <button class="oval yes" data-a="have">I have it</button>
      <button class="oval no" data-a="dc">Remind me in 5 min</button>
      <button class="oval no" data-a="skipd">Not needed today</button>
    </div></div>`;
}

/* ==========================================================
   6. RENDER: redraw header, screen, panel, bottom bar, overlays
   ========================================================== */
const NAV = [
  ["wx", "☀", "Weather"],
  ["cal", "▦", "Calendar"],
  ["home", "⌂", "Home"],
  ["menu", "✔", "Items & Tags"],
  ["set", "⚙", "Settings"],
];
// Which bottom-bar tile is highlighted for each screen
const NAV_FOR = { wx: "wx", cal: "cal", day: "cal", home: "home", menu: "menu", tags: "menu",
                  add: "menu", rm: "menu", rmd: "menu", set: "set", svc: "set" };

function render() {
  const c = cur();
  const showPanel = S.panel && c !== "rm" && c !== "rmd";
  $("#st").innerHTML = `
    <header>
      <div class="time">7:42 AM</div>
      <div class="date">Wednesday, Nov 25</div>
      <div class="brand"><span class="logo">✓</span>CheckOut</div>
      <div class="sync">Last updated 7:42 AM</div>
    </header>

    <main class="${S.panel && c === "home" ? "op" : ""}">
      ${SCREENS[c]()}
      ${S.panel ? "" : `<button class="pull" data-a="pn" aria-label="Open Item List">ITEM LIST (${left()})</button>`}
    </main>

    ${showPanel ? panel() : ""}

    <nav>
      <div class="ic">
        ${NAV.map((x) => `
          <button class="${NAV_FOR[c] === x[0] ? "on" : ""}" data-a="go" data-i="${x[0]}" aria-label="${x[2]}">
            ${x[1]}<small>${x[2]}</small>
          </button>`).join("")}
      </div>
    </nav>

    ${S.door ? doorDlg() : ""}
    ${S.toast ? `<div class="toast" role="status">${S.toast}</div>` : ""}`;
}

/* ==========================================================
   7. ACTIONS: every button has data-a (what to do) and data-i (which item/screen)
   ========================================================== */
function submitTag() {
  const a = S.add;
  if (a.p === "idle") {                       // first Submit: check the name
    const name = $("#nm").value.trim();
    a.n = name;

    if (!name) {
      a.e = "Enter a name for the tag to continue.";
    } 
    else if ([...S.items, ...S.tags].some((x) => x.n.toLowerCase() === name.toLowerCase())) {
      a.e = `You already have an item called "${name}". Choose a different name.`;
    } 
    else {
      a.e = "";
    }
  }

  if (a.e) {
    return;
  }

  a.p = "wait";                               // pretend to search for the tag
  S.pt = setTimeout(() => {
    S.tries++;
    if (S.tries === 1) {
      S.add.p = "fail";                       // first attempt always fails
    } 
    else {
      S.tags.push({ id: Date.now(), n: S.add.n, st: "ok" });
      S.items.push({ id: Date.now() + 1, n: S.add.n, why: "Every day", p: false });
      toast(`${S.add.n} tag connected`);
      S.add = blankAdd();
      S.h[S.i] = "tags";                      // show the tag list
    }
    render();
  }, 2500);
}

const actions = {
  // --- navigation ---
  go:   ({ b }) => go(b.dataset.i),
  back: () => { if (S.i > 0) { S.i--; S.panel = cur() === "home"; } },
  close: () => { clearTimeout(S.pt); S.add = blankAdd(); go("home"); },
  pn:   () => { S.panel = !S.panel; S.sel = null; },
  // --- calendar ---
  day:  ({ id }) => { S.day = id; go("day"); },
  dd:   ({ id }) => { S.day = Math.max(1, Math.min(30, S.day + id)); },
  // --- item list panel ---
  pack: ({ item }) => {
    item.p = !item.p;
    const t = tagOf(item);
    if (item.p && t && t.st === "miss") t.st = "ok";   // packing a missing item reconnects its tag
  },
  sel:  ({ id }) => { S.sel = id; },
  bk:   () => { S.sel = null; },
  skip: ({ item }) => { S.items.splice(S.items.indexOf(item), 1); S.sel = null; toast(`${item.n} removed from today`); },
  // --- remove flow: Remove? -> YES/NO -> "Removed" screen with Undo (items and tags) ---
  rm:   ({ id }) => { S.rm = { k: "item", id, back: S.panel }; go("rm"); },
  rmt:  ({ id }) => { S.rm = { k: "tag", id, back: false }; go("rm"); },
  no:   () => { const back = S.rm.back; S.rm = null; S.h.pop(); S.i--; S.panel = back; },
  yes:  () => {
    const r = S.rm;
    const list = r.k === "tag" ? S.tags : S.items;
    const idx = list.findIndex((x) => x.id === r.id);
    S.gone = { k: r.k, obj: list.splice(idx, 1)[0], idx };   // remember it for Undo
    S.rm = null; S.h.pop(); S.i--; go("rmd");
  },
  undo: () => {
    const g = S.gone;
    if (g) (g.k === "tag" ? S.tags : S.items).splice(g.idx, 0, g.obj);
    S.gone = null;
    toast(g && g.k === "tag" ? "Tag restored" : "Item restored");
    S.h = g && g.k === "tag" ? ["home", "menu", "tags"] : ["home"];   // return to where it was removed
    S.i = S.h.length - 1;
    S.panel = S.h.length === 1;
  },
  // --- tags and services ---
  sub:  submitTag,
  svcok: () => {
    const name = $("#sn").value.trim();
    S.sn = name;
    S.se = name ? "" : "Enter a name for this service.";
    if (name) { S.svc.push(name); S.sn = ""; toast(`${name} added`); S.i--; S.h.pop(); }
  },
  // --- banners and alerts ---
  ack:  () => { S.chg = false; },
  dev:  () => toast("Under development in this prototype"),
  have: () => S.items.filter((i) => stOf(i) === "miss").forEach((i) => { i.p = true; tagOf(i).st = "ok"; }),
  skipd: () => { S.items = S.items.filter((i) => stOf(i) !== "miss"); S.door = false; },
  dc:   () => { S.door = false; },
};

document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-a]");
  if (!b) {
    return;
  }
  
  const id = Number(b.dataset.i);
  const item = S.items.find((x) => x.id === id);
  actions[b.dataset.a]({ b, id, item });
  render();
});

/* ==========================================================
   8. FACILITATOR KEYS: N = class-change banner, D = door-check alert, R = reset
   ========================================================== */
document.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.target.id === "nm") {   // Enter submits the tag name
    document.querySelector("[data-a=sub]").click();
    return;
  }
  if (e.target.tagName === "INPUT") {             // ignore keys while typing
    return;
  }

  const key = e.key.toLowerCase();
  if (key === "n") { 
    S.chg = true; 
    S.h = ["home"]; 
    S.i = 0; 
    S.panel = true;
  }

  else if (key === "d") { 
    S.door = true; 
  }
  else if (key === "r") { 
    clearTimeout(S.pt); 
    S = fresh(); 
  }
  
  else return;
  render();
});

render();
