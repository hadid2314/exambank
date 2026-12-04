// UKMLA Question Bank: everything is stored in this browser (IndexedDB). Nothing is uploaded
// except the paper you choose to import, which goes to the Claude API with your own key.

export const AREAS = [
  "Acute and emergency", "Cancer", "Cardiovascular", "Child health", "Clinical haematology",
  "Clinical imaging", "Dermatology", "Ear, nose and throat", "Endocrine and metabolic",
  "Gastrointestinal including liver", "General practice and primary healthcare", "Infection",
  "Medicine of older adult", "Mental health", "Musculoskeletal", "Neurosciences",
  "Obstetrics and gynaecology", "Ophthalmology", "Palliative and end of life care",
  "Perioperative medicine and anaesthesia", "Renal and urology", "Respiratory", "Sexual health",
  "Surgery",
];
const LETTERS = "ABCDEFGH";
const SEC_PER_Q = 72; // 100 questions in 120 minutes
const CHUNK = 30;

// ---------- storage ----------
const blank = () => ({ papers: [], questions: [], attempts: [], current: null,
  settings: { apiKey: "", model: "claude-opus-5-5" } });
let S = blank();
let db;
function openDb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open("ukmla-bank", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kv");
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function load() {
  db = await openDb();
  const v = await new Promise((res, rej) => {
    const r = db.transaction("kv").objectStore("kv").get("state");
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  if (v) S = { ...blank(), ...v, settings: { ...blank().settings, ...v.settings } };
}
function save() {
  return new Promise((res, rej) => {
    const tx = db.transaction("kv", "readwrite");
    tx.objectStore("kv").put(S, "state");
    tx.oncomplete = res; tx.onerror = () => rej(tx.error);
  });
}

// ---------- helpers ----------
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
const fmtDate = (t) => new Date(t).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const fmtTime = (s) => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(x).padStart(2, "0"); };
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const qById = (id) => S.questions.find((q) => q.id === id);
const band = (p) => (p < 50 ? "lo" : p < 70 ? "mid" : "hi");
const bar = (p) => `<div class="bar"><i class="${band(p)}" style="width:${p}%"></i></div>`;

// ---------- analytics ----------
function stats() {
  const by = Object.fromEntries(AREAS.map((a) => [a, { bank: 0, seen: new Set(), n: 0, right: 0 }]));
  const get = (a) => (by[a] ||= { bank: 0, seen: new Set(), n: 0, right: 0 });
  for (const q of S.questions) get(q.area).bank++;
  const last = {}; // qid -> was last response correct
  for (const at of S.attempts) for (const it of at.items) {
    if (it.chosen == null) continue;
    const s = get(it.area); s.n++; s.seen.add(it.qid);
    if (it.chosen === it.answer) s.right++;
    last[it.qid] = it.chosen === it.answer;
  }
  return { by, last };
}
function weakAreas(by) {
  return Object.entries(by).filter(([, s]) => s.n >= 3).map(([a, s]) => ({ a, p: pct(s.right, s.n), n: s.n }))
    .filter((x) => x.p < 65).sort((x, y) => x.p - y.p);
}

// ---------- routing ----------
let view = "home", ui = {};
const NAV = [["home", "Dashboard"], ["papers", "Papers"], ["build", "Build exam"], ["analytics", "Analytics"], ["log", "Attempt log"], ["settings", "Settings"]];
function go(v, extra = {}) { view = v; ui = extra; render(); window.scrollTo(0, 0); }
function render() {
  if (view === "exam") return renderExam();
  const body = { home, papers, import: importView, build, analytics, log, result, settings }[view]();
  $("#app").innerHTML = `<div class="top"><div class="brand">UKMLA Question Bank</div><nav>${NAV.map(([k, l]) =>
    `<button data-go="${k}" class="${view === k ? "on" : ""}">${l}</button>`).join("")}</nav></div><main>${body}</main>`;
}

// ---------- views ----------
function home() {
  const { by } = stats();
  const answered = S.attempts.reduce((n, a) => n + a.items.filter((i) => i.chosen != null).length, 0);
  const right = S.attempts.reduce((n, a) => n + a.score, 0);
  const weak = weakAreas(by).slice(0, 5);
  return `<h1>Dashboard</h1>
  ${S.current ? `<div class="note row"><span>You have an exam in progress: <b>${esc(S.current.name)}</b></span><button class="btn" data-act="resume">Resume</button></div>` : ""}
  <div class="grid">
    ${[[S.questions.length, "Questions in bank"], [S.papers.length, "Papers"], [S.attempts.length, "Attempts"], [answered ? pct(right, answered) + "%" : "–", "Overall accuracy"]]
      .map(([b, s]) => `<div class="card stat"><b>${b}</b><span>${s}</span></div>`).join("")}
  </div>
  <div class="row" style="margin:.5rem 0 1rem"><button class="btn" data-go="import">Add a paper</button><button class="btn ghost" data-go="build">Build an exam</button></div>
  <div class="card"><h2 style="margin-top:0">Topics to work on</h2>
    ${weak.length ? `<table>${weak.map((w) => `<tr><td>${esc(w.a)}</td><td class="num">${w.p}% of ${w.n}</td><td>${bar(w.p)}</td></tr>`).join("")}</table>`
      : `<p class="muted">Appears once you have answered at least 3 questions in a topic and scored under 65% there.</p>`}
  </div>
  <div class="card"><h2 style="margin-top:0">Recent attempts</h2>${attemptTable(S.attempts.slice(-5).reverse())}</div>`;
}
function attemptTable(list) {
  if (!list.length) return `<p class="muted">No attempts yet.</p>`;
  return `<table><tr><th>Date</th><th>Exam</th><th>Mode</th><th class="num">Score</th><th class="num">Time</th><th></th></tr>${list.map((a) =>
    `<tr><td>${fmtDate(a.date)}</td><td>${esc(a.name)}</td><td>${a.mode === "tutor" ? "Tutor" : "Timed"}</td>
     <td class="num"><b>${pct(a.score, a.items.length)}%</b> (${a.score}/${a.items.length})</td><td class="num">${fmtTime(a.duration)}</td>
     <td><button class="btn ghost" data-act="review" data-id="${a.id}">Review</button></td></tr>`).join("")}</table>`;
}
function papers() {
  return `<h1>Papers</h1>
  <div class="row" style="margin-bottom:1rem"><button class="btn" data-go="import">Add a paper</button>
  ${S.papers.length ? "" : `<button class="btn ghost" data-act="sample">Load 5 sample questions</button>`}</div>
  <div class="card">${S.papers.length ? `<table><tr><th>Paper</th><th>Added</th><th class="num">Questions</th><th>Topics</th><th></th></tr>${S.papers.map((p) => {
    const qs = S.questions.filter((q) => q.paperId === p.id);
    const areas = new Set(qs.map((q) => q.area));
    return `<tr><td><b>${esc(p.name)}</b></td><td>${fmtDate(p.date)}</td><td class="num">${qs.length}</td><td class="num">${areas.size}</td>
      <td class="row"><button class="btn" data-act="sit" data-id="${p.id}">Sit as paper</button>
      <button class="btn danger" data-act="delpaper" data-id="${p.id}">Delete</button></td></tr>`; }).join("")}</table>`
    : `<p class="muted">No papers yet. Add one and it is split into questions, answered, explained and tagged automatically.</p>`}</div>`;
}
function importView() {
  const d = ui.draft;
  if (d) {
    const counts = {}; for (const q of d.questions) counts[q.area] = (counts[q.area] || 0) + 1;
    const ai = d.questions.filter((q) => q.answerSource === "ai").length;
    return `<h1>Check the import</h1>
    <div class="card"><p><b>${d.questions.length}</b> questions found in <b>${esc(d.name)}</b>.</p>
    ${ai ? `<div class="note">${ai} answer${ai > 1 ? "s were" : " was"} not marked in the paper and ${ai > 1 ? "were" : "was"} worked out by the AI. These are labelled "AI answer" in review, so check them.</div>` : ""}
    <table><tr><th>Content map area</th><th class="num">Questions</th></tr>${Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([a, n]) => `<tr><td>${esc(a)}</td><td class="num">${n}</td></tr>`).join("")}</table>
    <div class="row" style="margin-top:1rem"><button class="btn" data-act="savedraft">Save to bank</button><button class="btn ghost" data-go="papers">Discard</button></div></div>
    <div class="card"><h2 style="margin-top:0">Preview</h2>${d.questions.slice(0, 3).map((q, i) => reviewItem(q, undefined, i)).join("")}</div>`;
  }
  return `<h1>Add a paper</h1>
  ${S.settings.apiKey ? "" : `<div class="note">Add your Claude API key in <a href="#" data-go="settings">Settings</a> first. It is needed to read papers.</div>`}
  <div class="card">
    <label class="f" for="pname">Paper name</label><input type="text" id="pname" placeholder="e.g. Finals mock 2026 paper 1">
    <label class="f" for="pfile">File (PDF, photo/scan, or text file)</label><input type="file" id="pfile" accept=".pdf,.txt,.md,image/*" multiple>
    <label class="f" for="ptext">Or paste the questions here</label><textarea id="ptext" placeholder="Paste questions (with answers and explanations if you have them)"></textarea>
    <div class="row" style="margin-top:1rem"><button class="btn" data-act="runimport" ${ui.busy ? "disabled" : ""}>Read paper</button>
    <span class="muted" id="istatus">${esc(ui.status || "")}</span></div>
    ${ui.error ? `<div class="note err">${esc(ui.error)}</div>` : ""}
    <p class="muted small">The file is sent to the Claude API using your key and nowhere else. Long papers are read in batches of ${CHUNK} questions, so a 100-question paper takes a few minutes.</p>
  </div>
  <div class="card"><h2 style="margin-top:0">Already have a question file?</h2><p class="muted small">Import a JSON file exported from this app or prepared elsewhere (a list of questions with stem, options, answer, explanation, area).</p>
  <input type="file" id="jsonfile" accept=".json"> <button class="btn ghost" data-act="importjson">Import JSON</button></div>`;
}
function build() {
  const { by } = stats();
  const present = Object.entries(by).filter(([, s]) => s.bank);
  if (!S.questions.length) return `<h1>Build exam</h1><div class="card muted">Add a paper first.</div>`;
  return `<h1>Build exam</h1><div class="card">
  <div class="row"><b>Topics</b><button class="btn ghost" data-act="allareas" data-v="1">All</button><button class="btn ghost" data-act="allareas" data-v="0">None</button>
  <button class="btn ghost" data-act="weakareas">My weak topics</button></div>
  <div class="checks" style="margin-top:.6rem">${present.map(([a, s]) => `<label><input type="checkbox" class="area" value="${esc(a)}" checked> ${esc(a)}<span class="c">${s.bank}</span></label>`).join("")}</div>
  <label class="f">Papers</label><div class="checks">${S.papers.map((p) => `<label><input type="checkbox" class="paper" value="${p.id}" checked> ${esc(p.name)}</label>`).join("")}</div>
  <label class="f" for="bpool">Which questions</label><select id="bpool"><option value="all">All</option><option value="unseen">Not yet attempted</option><option value="wrong">Ones I last got wrong</option></select>
  <label class="f" for="bn">Number of questions</label><input type="number" id="bn" min="1" value="${Math.min(50, S.questions.length)}" style="max-width:140px">
  <label class="f" for="bmode">Mode</label><select id="bmode"><option value="timed">Timed exam (answers at the end, 72 seconds per question)</option><option value="tutor">Tutor (answer and explanation after each question)</option></select>
  <p class="muted" id="bavail"></p>
  <button class="btn" data-act="startbuild">Start exam</button></div>`;
}
function buildPool() {
  const areas = new Set([...document.querySelectorAll(".area:checked")].map((e) => e.value));
  const paps = new Set([...document.querySelectorAll(".paper:checked")].map((e) => e.value));
  const mode = $("#bpool").value, { last } = stats();
  return S.questions.filter((q) => areas.has(q.area) && paps.has(q.paperId) &&
    (mode === "all" || (mode === "unseen" && !(q.id in last)) || (mode === "wrong" && last[q.id] === false)));
}
function updateAvail() { const el = $("#bavail"); if (el) el.textContent = `${buildPool().length} matching question(s).`; }

function analytics() {
  const { by } = stats();
  const rows = Object.entries(by).filter(([a, s]) => AREAS.includes(a) || s.bank || s.n);
  const total = S.questions.length;
  const trend = S.attempts.map((a) => pct(a.score, a.items.length));
  const weak = weakAreas(by);
  return `<h1>Analytics</h1>
  <div class="card"><h2 style="margin-top:0">Score over time</h2>${trendSvg(trend)}</div>
  <div class="card"><h2 style="margin-top:0">Topics to work on</h2>${weak.length ? `<p>${weak.map((w) => `<span class="pill">${esc(w.a)} ${w.p}%</span>`).join(" ")}</p>` : `<p class="muted">Nothing under 65% yet (needs at least 3 answers in a topic).</p>`}</div>
  <div class="card"><h2 style="margin-top:0">UKMLA content map: areas of clinical practice</h2>
  <table><tr><th>Area</th><th class="num">In bank</th><th class="num">Share</th><th class="num">Attempted</th><th class="num">Answers</th><th class="num">Accuracy</th><th></th></tr>
  ${rows.map(([a, s]) => { const p = pct(s.right, s.n); return `<tr><td>${esc(a)}</td><td class="num">${s.bank}</td><td class="num">${pct(s.bank, total)}%</td>
    <td class="num">${s.seen.size}/${s.bank}</td><td class="num">${s.n}</td><td class="num">${s.n ? p + "%" : "–"}</td><td>${s.n ? bar(p) : ""}</td></tr>`; }).join("")}
  </table></div>
  <div class="card"><h2 style="margin-top:0">Most common conditions in your bank</h2>${conditionTable()}</div>`;
}
function conditionTable() {
  const c = {}; for (const q of S.questions) if (q.condition) c[q.condition] = (c[q.condition] || 0) + 1;
  const top = Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 20);
  return top.length ? `<table>${top.map(([k, n]) => `<tr><td>${esc(k)}</td><td class="num">${n}</td></tr>`).join("")}</table>` : `<p class="muted">No questions yet.</p>`;
}
function trendSvg(v) {
  if (v.length < 2) return `<p class="muted">Shown after two attempts.</p>`;
  const W = 900, H = 180, x = (i) => 30 + (i * (W - 50)) / (v.length - 1), y = (p) => 10 + ((100 - p) * (H - 35)) / 100;
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto" role="img" aria-label="Score per attempt">
  ${[0, 50, 100].map((p) => `<line x1="30" x2="${W - 20}" y1="${y(p)}" y2="${y(p)}" stroke="#d5dde8"/><text x="0" y="${y(p) + 4}" font-size="11" fill="#5d6b7c">${p}%</text>`).join("")}
  <polyline fill="none" stroke="#1d5fa8" stroke-width="2" points="${v.map((p, i) => x(i) + "," + y(p)).join(" ")}"/>
  ${v.map((p, i) => `<circle cx="${x(i)}" cy="${y(p)}" r="4" fill="#1d5fa8"><title>Attempt ${i + 1}: ${p}%</title></circle>`).join("")}</svg>`;
}
function log() {
  return `<h1>Attempt log</h1><div class="card">${attemptTable([...S.attempts].reverse())}</div>`;
}
function reviewItem(q, chosen, i) {
  return `<div class="review"><p class="muted small">Question ${i + 1} · <span class="pill">${esc(q.area)}</span> ${q.condition ? `<span class="pill">${esc(q.condition)}</span>` : ""}
    ${q.answerSource === "ai" ? `<span class="pill" style="background:#fff3d6">AI answer</span>` : ""}</p>
  <div class="stem">${esc(q.stem)}</div>
  ${q.options.map((o, k) => `<div class="opt ${k === q.answer ? "right" : k === chosen ? "wrong" : ""}" style="cursor:default"><span class="l">${LETTERS[k]}</span><span>${esc(o)}${k === q.answer ? " ✓" : ""}${k === chosen && k !== q.answer ? " (your answer)" : ""}</span></div>`).join("")}
  ${chosen === null ? `<p class="muted">Not answered.</p>` : ""}
  <div class="expl"><b>Explanation</b>\n${esc(q.explanation || "No explanation stored.")}</div></div>`;
}
function result() {
  const a = S.attempts.find((x) => x.id === ui.id);
  if (!a) return `<p>Attempt not found.</p>`;
  const by = {};
  for (const it of a.items) { const s = (by[it.area] ||= { n: 0, r: 0 }); s.n++; if (it.chosen === it.answer) s.r++; }
  const only = ui.wrongOnly;
  return `<h1>${esc(a.name)}</h1>
  <div class="grid"><div class="card stat"><b>${pct(a.score, a.items.length)}%</b><span>${a.score} of ${a.items.length} correct</span></div>
  <div class="card stat"><b>${fmtTime(a.duration)}</b><span>Time taken</span></div>
  <div class="card stat"><b>${a.items.filter((i) => i.chosen == null).length}</b><span>Unanswered</span></div></div>
  <div class="card"><h2 style="margin-top:0">By topic</h2><table>${Object.entries(by).sort((x, y) => x[1].r / x[1].n - y[1].r / y[1].n).map(([k, s]) =>
    `<tr><td>${esc(k)}</td><td class="num">${s.r}/${s.n}</td><td class="num">${pct(s.r, s.n)}%</td><td>${bar(pct(s.r, s.n))}</td></tr>`).join("")}</table></div>
  <div class="card"><div class="row"><h2 style="margin:0">Questions</h2><label><input type="checkbox" id="wrongonly" ${only ? "checked" : ""}> Show only incorrect or unanswered</label></div>
  ${a.items.map((it, i) => { if (only && it.chosen === it.answer) return ""; const q = qById(it.qid);
    return q ? reviewItem(q, it.chosen ?? null, i) : `<div class="review muted">Question ${i + 1} has been deleted from the bank.</div>`; }).join("")}</div>`;
}
function settings() {
  return `<h1>Settings</h1>
  <div class="card"><h2 style="margin-top:0">Claude API key</h2>
  <p class="muted small">Used only to read papers you import. It is stored in this browser and sent only to the Claude API. Create one in the Claude Console.</p>
  <label class="f" for="skey">API key</label><input type="password" id="skey" value="${esc(S.settings.apiKey)}" placeholder="sk-ant-..." autocomplete="off">
  <label class="f" for="smodel">Model</label><select id="smodel">${[["claude-opus-5-5", "Claude Opus 5.5 (recommended)"], ["claude-sonnet-5-5", "Claude Sonnet 5.5 (cheaper)"], ["claude-haiku-5-5", "Claude Haiku 5.5 (cheapest)"]]
    .map(([v, l]) => `<option value="${v}" ${S.settings.model === v ? "selected" : ""}>${l}</option>`).join("")}</select>
  <div style="margin-top:1rem"><button class="btn" data-act="savesettings">Save</button> <span class="muted">${esc(ui.msg || "")}</span></div></div>
  <div class="card"><h2 style="margin-top:0">Backup and move between devices</h2>
  <p class="muted small">Your bank and attempts live in this browser only. Export a backup regularly, and import it on another device to carry everything over. The backup does not contain your API key.</p>
  <div class="row"><button class="btn" data-act="export">Export backup</button><input type="file" id="restorefile" accept=".json"><button class="btn ghost" data-act="restore">Restore backup</button></div></div>
  <div class="card"><h2 style="margin-top:0">Reset</h2><button class="btn danger" data-act="wipe">Delete everything</button></div>`;
}

// ---------- exam ----------
let tick;
function startExam(name, qs, mode) {
  if (!qs.length) return alert("No questions match.");
  S.current = { id: uid(), name, mode, qids: qs.map((q) => q.id), answers: {}, flags: {}, checked: {}, idx: 0,
    started: Date.now(), limit: mode === "timed" ? qs.length * SEC_PER_Q : null, elapsed: 0 };
  save(); go("exam");
}
function examClock() {
  const c = S.current; if (!c) return;
  c.elapsed++;
  const el = $("#timer"); if (!el) return;
  if (c.limit != null) {
    const left = c.limit - c.elapsed;
    el.textContent = fmtTime(left); el.classList.toggle("low", left < 300);
    if (left <= 0) return finishExam();
  } else el.textContent = fmtTime(c.elapsed);
  if (c.elapsed % 15 === 0) save();
}
function renderExam() {
  const c = S.current; if (!c) return go("home");
  clearInterval(tick); tick = setInterval(examClock, 1000);
  const q = qById(c.qids[c.idx]), n = c.qids.length, chosen = c.answers[q.id], shown = c.mode === "tutor" && c.checked[q.id];
  const answered = Object.keys(c.answers).length;
  $("#app").innerHTML = `<div class="exam">
  <div class="xtop"><b>${esc(c.name)}</b><span>${c.limit != null ? "Time remaining " : "Time "}<span class="timer" id="timer">${fmtTime(c.limit != null ? c.limit - c.elapsed : c.elapsed)}</span></span></div>
  <div class="xsub"><span><b>Question ${c.idx + 1}</b> of ${n}</span><span>${answered} answered · ${Object.values(c.flags).filter(Boolean).length} flagged</span></div>
  <div class="xbody"><div class="q">
    <div class="stem">${esc(q.stem)}</div>
    ${q.options.map((o, k) => `<button class="opt ${shown ? (k === q.answer ? "right" : k === chosen ? "wrong" : "") : k === chosen ? "sel" : ""}" data-act="pick" data-k="${k}" ${shown ? "disabled" : ""} aria-pressed="${k === chosen}"><span class="l">${LETTERS[k]}</span><span>${esc(o)}</span></button>`).join("")}
    ${c.mode === "tutor" && !shown ? `<button class="btn" data-act="check" ${chosen == null ? "disabled" : ""} style="margin-top:.5rem">Check answer</button>` : ""}
    ${shown ? `<div class="expl"><b>${chosen === q.answer ? "Correct" : "Incorrect"}. Answer: ${LETTERS[q.answer]}</b>\n${esc(q.explanation || "")}</div>` : ""}
  </div>
  <div class="side"><p class="small muted" style="margin-top:0">Blue = answered, dot = flagged</p><div class="navgrid">${c.qids.map((id, i) =>
    `<button data-act="jump" data-i="${i}" class="${id in c.answers ? "ans" : ""} ${c.flags[id] ? "flg" : ""} ${i === c.idx ? "cur" : ""}">${i + 1}</button>`).join("")}</div></div></div>
  <div class="xfoot"><div class="row"><button class="btn ghost" data-act="prev" ${c.idx === 0 ? "disabled" : ""}>Previous</button>
    <button class="btn ghost" data-act="flag">${c.flags[q.id] ? "Unflag" : "Flag for review"}</button>
    <button class="btn" data-act="next" ${c.idx === n - 1 ? "disabled" : ""}>Next</button></div>
    <div class="row"><button class="btn ghost" data-act="pause">Save and exit</button><button class="btn danger" data-act="end">End exam</button></div></div>
  ${ui.confirm ? `<div class="modal"><div><h2 style="margin-top:0">End exam?</h2><p>${n - answered} unanswered, ${Object.values(c.flags).filter(Boolean).length} flagged. You cannot change answers after ending.</p>
    <div class="row"><button class="btn" data-act="finish">End and see results</button><button class="btn ghost" data-act="cancelend">Go back</button></div></div></div>` : ""}
  </div>`;
}
function finishExam() {
  clearInterval(tick);
  const c = S.current;
  const items = c.qids.map((id) => { const q = qById(id); return { qid: id, area: q.area, answer: q.answer, chosen: c.answers[id] ?? null }; });
  const at = { id: c.id, date: Date.now(), name: c.name, mode: c.mode, duration: c.elapsed, items, score: items.filter((i) => i.chosen === i.answer).length };
  S.attempts.push(at); S.current = null; save();
  go("result", { id: at.id });
}

// ---------- AI import ----------
const SCHEMA = {
  type: "object", additionalProperties: false, required: ["total_questions_in_paper", "questions"],
  properties: {
    total_questions_in_paper: { type: "integer" },
    questions: { type: "array", items: {
      type: "object", additionalProperties: false,
      required: ["number", "stem", "options", "answer_index", "answer_source", "explanation", "area", "condition"],
      properties: {
        number: { type: "integer" }, stem: { type: "string" }, options: { type: "array", items: { type: "string" } },
        answer_index: { type: "integer" }, answer_source: { type: "string", enum: ["paper", "ai"] },
        explanation: { type: "string" }, area: { type: "string", enum: AREAS }, condition: { type: "string" },
      } } },
  },
};
const SYSTEM = `You convert UK medical school / UKMLA Applied Knowledge Test past papers into a structured question bank.
For each single-best-answer question in the paper:
- number: its position in the paper, counting from 1.
- stem: the full vignette and the lead-in question, copied faithfully (fix obvious scan errors only). Do not include the options.
- options: the answer options in order, without their A/B/C letters.
- answer_index: zero-based index of the correct option. If the paper marks or lists the answer (answer key, tick, highlighted, "Answer: C"), use that and set answer_source "paper". Otherwise work out the single best answer according to current UK practice (NICE, BNF, Resuscitation Council UK) and set answer_source "ai".
- explanation: use the paper's own explanation if it has one; otherwise write a concise one (why the answer is right, and why the main distractors are wrong).
- area: the one best-fitting MLA content map area of clinical practice.
- condition: the main condition or presentation tested, in a few words, in sentence case.
total_questions_in_paper is the number of questions in the whole paper, not just this batch. Skip nothing and invent nothing: if a question is unreadable, leave it out.`;

function fileToB64(f) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result.split(",")[1]); r.onerror = () => rej(r.error); r.readAsDataURL(f); });
}
async function sourceBlocks(files, text) {
  const blocks = [];
  for (const f of files) {
    if (f.type === "application/pdf" || /\.pdf$/i.test(f.name)) blocks.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: await fileToB64(f) } });
    else if (f.type.startsWith("image/")) blocks.push({ type: "image", source: { type: "base64", media_type: f.type, data: await fileToB64(f) } });
    else text = (await f.text()) + "\n\n" + text;
  }
  if (text.trim()) blocks.push({ type: "text", text: "PAPER TEXT:\n" + text });
  if (blocks.length) blocks[blocks.length - 1].cache_control = { type: "ephemeral" };
  return blocks;
}
async function extractPaper(files, text, onStatus) {
  const { default: Anthropic } = await import("https://esm.sh/@anthropic-ai/sdk");
  const client = new Anthropic({ apiKey: S.settings.apiKey, dangerouslyAllowBrowser: true });
  const src = await sourceBlocks(files, text);
  if (!src.length) throw new Error("Choose a file or paste some questions first.");
  const out = [];
  let total = null, from = 1;
  try {
    while (total == null || from <= total) {
      const to = from + CHUNK - 1;
      onStatus(total ? `Reading questions ${from} to ${Math.min(to, total)} of ${total}…` : "Reading the paper…");
      const msg = await client.messages.stream({
        model: S.settings.model, max_tokens: 64000, system: SYSTEM,
        output_config: { format: { type: "json_schema", schema: SCHEMA } },
        messages: [{ role: "user", content: [...src, { type: "text", text: `Return questions ${from} to ${to} only (fewer if the paper ends sooner).` }] }],
      }).finalMessage();
      if (msg.stop_reason === "refusal") throw new Error("The model declined to process this paper. Try another model in Settings.");
      if (msg.stop_reason === "max_tokens") throw new Error("The reply was cut off. Try splitting the paper into smaller files.");
      const data = JSON.parse(msg.content.find((b) => b.type === "text").text);
      total = data.total_questions_in_paper;
      const got = data.questions.filter((q) => q.options.length >= 2 && q.answer_index >= 0 && q.answer_index < q.options.length);
      out.push(...got);
      if (!data.questions.length) break;
      from = to + 1;
    }
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error("The API key was rejected. Check it in Settings.");
    if (e instanceof Anthropic.RateLimitError) throw new Error("Rate limit reached. Wait a minute and try again.");
    if (e instanceof Anthropic.APIConnectionError) throw new Error("Could not reach the Claude API. Check your connection.");
    if (e instanceof Anthropic.APIError) throw new Error(`Claude API error ${e.status}: ${e.message}`);
    throw e;
  }
  return out.map((q) => ({ stem: q.stem, options: q.options, answer: q.answer_index, answerSource: q.answer_source, explanation: q.explanation, area: q.area, condition: q.condition, num: q.number }));
}
function addPaper(name, qs) {
  const p = { id: uid(), name, date: Date.now() };
  S.papers.push(p);
  qs.forEach((q, i) => S.questions.push({ id: uid() + i, paperId: p.id, num: q.num ?? i + 1, stem: String(q.stem), options: q.options.map(String),
    answer: q.answer, explanation: q.explanation || "", area: q.area || "General practice and primary healthcare", condition: q.condition || "", answerSource: q.answerSource || "paper" }));
  return save();
}
function download(name, obj) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 1)], { type: "application/json" }));
  a.download = name; a.click(); URL.revokeObjectURL(a.href);
}
const SAMPLE = [
  { stem: "A 67-year-old man has 40 minutes of central crushing chest pain radiating to his left arm. He is sweaty and nauseated. An ECG shows ST elevation in leads II, III and aVF.\n\nWhich coronary artery is most likely to be occluded?", options: ["Circumflex artery", "Left anterior descending artery", "Left main stem", "Posterior descending artery", "Right coronary artery"], answer: 4, area: "Cardiovascular", condition: "Acute coronary syndromes", explanation: "ST elevation in II, III and aVF indicates an inferior STEMI, most often caused by occlusion of the right coronary artery. LAD occlusion gives anterior changes (V1 to V4); circumflex occlusion gives lateral changes (I, aVL, V5, V6)." },
  { stem: "A 24-year-old woman has a 2-day history of dysuria and urinary frequency. She is not pregnant, is afebrile and has no loin pain. Urine dipstick is positive for nitrites and leucocytes.\n\nWhich is the most appropriate first-line treatment?", options: ["Amoxicillin for 7 days", "Ciprofloxacin for 3 days", "Co-amoxiclav for 7 days", "Nitrofurantoin for 3 days", "Trimethoprim for 14 days"], answer: 3, area: "Renal and urology", condition: "Urinary tract infection", explanation: "Uncomplicated lower UTI in a non-pregnant woman is treated with a 3-day course of nitrofurantoin (if eGFR is 45 or more) or trimethoprim where resistance risk is low. Quinolones and co-amoxiclav are not first line." },
  { stem: "A 6-year-old boy has a 3-day history of a purpuric rash over his buttocks and legs, colicky abdominal pain and painful swollen knees. His platelet count is normal.\n\nWhich is the most likely diagnosis?", options: ["Acute lymphoblastic leukaemia", "Henoch-Schönlein purpura (IgA vasculitis)", "Immune thrombocytopenia", "Meningococcal septicaemia", "Non-accidental injury"], answer: 1, area: "Child health", condition: "IgA vasculitis", explanation: "Palpable purpura on the buttocks and extensor surfaces of the legs with abdominal pain and arthralgia and a normal platelet count is typical of IgA vasculitis. ITP has a low platelet count; the child here is not septic." },
  { stem: "A 72-year-old woman has sudden painless loss of vision in her right eye. Fundoscopy shows a pale retina with a cherry-red spot at the macula.\n\nWhich is the most likely diagnosis?", options: ["Acute angle-closure glaucoma", "Central retinal artery occlusion", "Central retinal vein occlusion", "Retinal detachment", "Vitreous haemorrhage"], answer: 1, area: "Ophthalmology", condition: "Central retinal arterial occlusion", explanation: "A pale, oedematous retina with a cherry-red spot is the classic appearance of central retinal artery occlusion. Vein occlusion shows widespread flame haemorrhages; angle closure is painful with a red eye." },
  { stem: "A 30-year-old man has had low mood, loss of interest, early morning waking and poor concentration for 6 weeks. He has no thoughts of self-harm. He has moderate depression and would like medication.\n\nWhich is the most appropriate first-line drug?", options: ["Amitriptyline", "Diazepam", "Mirtazapine", "Sertraline", "Venlafaxine"], answer: 3, area: "Mental health", condition: "Depression", explanation: "An SSRI such as sertraline is the usual first-line antidepressant because of its tolerability and safety in overdose. Tricyclics are more dangerous in overdose; venlafaxine and mirtazapine are later options." },
];

// ---------- events ----------
const actions = {
  resume: () => go("exam"),
  review: (d) => go("result", { id: d.id }),
  sample: async () => { await addPaper("Sample questions", SAMPLE); render(); },
  sit: (d) => { const p = S.papers.find((x) => x.id === d.id);
    startExam(p.name, S.questions.filter((q) => q.paperId === p.id).sort((a, b) => a.num - b.num), "timed"); },
  delpaper: async (d) => { const p = S.papers.find((x) => x.id === d.id);
    if (!confirm(`Delete "${p.name}" and its questions? Past attempt scores are kept.`)) return;
    S.papers = S.papers.filter((x) => x.id !== d.id); S.questions = S.questions.filter((q) => q.paperId !== d.id); await save(); render(); },
  runimport: async () => {
    if (!S.settings.apiKey) return go("settings", { msg: "Add your API key first." });
    const files = [...$("#pfile").files], text = $("#ptext").value;
    const name = $("#pname").value.trim() || files[0]?.name.replace(/\.[^.]+$/, "") || "Paper " + (S.papers.length + 1);
    ui = { busy: true, status: "Starting…" }; render();
    try {
      const qs = await extractPaper(files, text, (s) => { const el = $("#istatus"); if (el) el.textContent = s; });
      if (!qs.length) throw new Error("No questions were found in that file.");
      go("import", { draft: { name, questions: qs } });
    } catch (e) { go("import", { error: e.message }); }
  },
  savedraft: async () => { await addPaper(ui.draft.name, ui.draft.questions); go("papers"); },
  importjson: async () => {
    const f = $("#jsonfile").files[0]; if (!f) return alert("Choose a JSON file.");
    try { const j = JSON.parse(await f.text()); const qs = (Array.isArray(j) ? j : j.questions).map((q) => ({ ...q, answer: q.answer ?? q.answer_index }));
      if (!qs.every((q) => q.stem && Array.isArray(q.options) && Number.isInteger(q.answer))) throw new Error("Each question needs stem, options and answer.");
      await addPaper(j.name || f.name.replace(/\.json$/i, ""), qs); go("papers");
    } catch (e) { alert("Could not import: " + e.message); }
  },
  allareas: (d) => { document.querySelectorAll(".area").forEach((e) => (e.checked = d.v === "1")); updateAvail(); },
  weakareas: () => { const w = new Set(weakAreas(stats().by).map((x) => x.a));
    if (!w.size) return alert("No weak topics yet. Answer a few more questions first.");
    document.querySelectorAll(".area").forEach((e) => (e.checked = w.has(e.value))); updateAvail(); },
  startbuild: () => { const pool = shuffle(buildPool()), n = Math.max(1, parseInt($("#bn").value) || 1), mode = $("#bmode").value;
    startExam(`Custom exam (${Math.min(n, pool.length)} questions)`, pool.slice(0, n), mode); },
  pick: (d) => { const c = S.current; c.answers[c.qids[c.idx]] = +d.k; save(); renderExam(); },
  check: () => { const c = S.current; c.checked[c.qids[c.idx]] = true; save(); renderExam(); },
  prev: () => { S.current.idx--; renderExam(); },
  next: () => { S.current.idx++; renderExam(); },
  jump: (d) => { S.current.idx = +d.i; renderExam(); },
  flag: () => { const c = S.current, id = c.qids[c.idx]; c.flags[id] = !c.flags[id]; save(); renderExam(); },
  pause: async () => { clearInterval(tick); await save(); go("home"); },
  end: () => { ui.confirm = true; renderExam(); },
  cancelend: () => { ui.confirm = false; renderExam(); },
  finish: () => { ui.confirm = false; finishExam(); },
  savesettings: async () => { S.settings.apiKey = $("#skey").value.trim(); S.settings.model = $("#smodel").value; await save(); go("settings", { msg: "Saved." }); },
  export: () => { const { settings, current, ...rest } = S; download(`ukmla-bank-backup-${new Date().toISOString().slice(0, 10)}.json`, { ukmlaBank: 1, ...rest }); },
  restore: async () => {
    const f = $("#restorefile").files[0]; if (!f) return alert("Choose a backup file.");
    try { const j = JSON.parse(await f.text()); if (!j.ukmlaBank || !Array.isArray(j.questions)) throw new Error("Not a backup from this app.");
      if (!confirm(`Replace everything on this device with the backup (${j.questions.length} questions, ${j.attempts.length} attempts)?`)) return;
      S = { ...blank(), papers: j.papers, questions: j.questions, attempts: j.attempts, settings: S.settings }; await save(); go("home");
    } catch (e) { alert("Could not restore: " + e.message); }
  },
  wipe: async () => { if (!confirm("Delete all papers, questions and attempts on this device? This cannot be undone.")) return;
    S = { ...blank(), settings: S.settings }; await save(); go("home"); },
};
document.addEventListener("click", (e) => {
  const g = e.target.closest("[data-go]"); if (g) { e.preventDefault(); return go(g.dataset.go); }
  const a = e.target.closest("[data-act]"); if (a && !a.disabled) actions[a.dataset.act](a.dataset);
});
document.addEventListener("change", (e) => {
  if (e.target.matches(".area,.paper,#bpool")) updateAvail();
  if (e.target.id === "wrongonly") { ui.wrongOnly = e.target.checked; render(); }
});
document.addEventListener("keydown", (e) => {
  if (view !== "exam" || !S.current || ui.confirm) return;
  const c = S.current;
  if (e.key === "ArrowRight" && c.idx < c.qids.length - 1) actions.next();
  else if (e.key === "ArrowLeft" && c.idx > 0) actions.prev();
});
new MutationObserver(() => view === "build" && updateAvail()).observe(document.getElementById("app"), { childList: true });

await load();
render();
