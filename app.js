/* Pixel Contacts — interface. PixelProTech Solutions (Pty) Ltd. */
"use strict";

const $ = s => document.querySelector(s);
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids.filter(k => k !== null && k !== undefined && k !== false));
  return n;
};
const art = (c, cls = "art") => el("span", { className: cls, innerHTML: PC.emblem(PC.seed(c)) });

const state = { people: [], me: null, view: "drift", query: "" };
try { state.view = localStorage.getItem("pixel-contacts-view") || "drift"; } catch (e) {}

const toastEl = $("#toast");
let toastTimer;
function toast(msg) {
  const t = toastEl;
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.hidden = true, 3500);
}
const fail = e => toast((e && e.message) || "That did not work.");

/* ---------- dialogs ---------- */
function closeDialog() { const d = $("#dlg"); if (d.open) d.close(); }
function dialog(title, body, buttons) {
  const d = $("#dlg");
  closeDialog();
  const row = el("div", { className: "dlg-row" });
  for (const b of buttons) row.append(el("button", { type: "button", textContent: b.label, className: b.cls || "", onclick: b.run || closeDialog }));
  /* The toast moves into the dialog so messages stay visible above it. */
  d.replaceChildren(el("h2", { textContent: title }), body, row, toastEl);
  d.showModal();
}
$("#dlg").addEventListener("close", () => { if (!$("#dlg").open) { document.body.append(toastEl); $("#dlg").replaceChildren(); } });

/* ---------- data ---------- */
async function load() {
  const all = await PC.db.all();
  state.me = all.find(c => c.id === "me") || null;
  state.people = all.filter(c => c.id !== "me").sort((a, b) => a.name.localeCompare(b.name));
  draw();
}
async function savePerson(c) { await PC.db.put(c); await load(); }

const sinceText = t => {
  if (!t) return "Not called from here";
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5);
  return days <= 0 ? "Today" : days === 1 ? "Yesterday" : days + " days ago";
};

/* Records only that the call button was tapped. A web app cannot know if the call happened. */
function tapped(c) {
  if (!c || !c.id) return;
  c.lastTap = Date.now();
  PC.db.put(c).then(() => setTimeout(draw, 700)).catch(fail);
}
function callLink(number, c, label, cls = "") {
  return el("a", { href: PC.tel(number), textContent: label, className: "btn " + cls, onclick: () => tapped(c) });
}

/* ---------- main views ---------- */
function matches() {
  const q = state.query.trim().toLowerCase();
  if (!q) return state.people;
  const digits = q.replace(/\D/g, "");
  return state.people.filter(c =>
    c.name.toLowerCase().includes(q) || (c.email || "").toLowerCase().includes(q) ||
    (digits.length > 1 && c.phones.some(p => p.number.replace(/\D/g, "").includes(digits) || PC.intl(p.number).includes(digits))));
}

function floatCard(c, i) {
  const b = el("button", { className: "person", type: "button", onclick: () => show(c) },
    art(c), el("span", { className: "name", textContent: (c.fav ? "★ " : "") + c.name }),
    el("span", { className: "meta", textContent: sinceText(c.lastTap) }));
  b.style.setProperty("--delay", (-(i % 9) * 0.7) + "s");
  return b;
}
function row(c) {
  const call = c.phones[0] ? callLink(c.phones[0].number, c, "Call", "primary") : null;
  if (call) call.setAttribute("aria-label", "Call " + c.name);
  return el("div", { className: "row" },
    el("button", { className: "who", type: "button", onclick: () => show(c) }, art(c),
      el("span", {}, el("span", { className: "name", textContent: (c.fav ? "★ " : "") + c.name }),
        el("span", { className: "meta", textContent: c.phones[0] ? c.phones[0].number : c.email || "No number" }))),
    call);
}

function draw() {
  const stage = $("#stage"), list = matches();
  $("#go-drift").classList.toggle("on", state.view === "drift");
  $("#go-list").classList.toggle("on", state.view === "list");
  $("#orb").innerHTML = PC.emblem(PC.seed(state.me || { name: "pixel contacts", phones: [] }));

  if (!list.length) {
    stage.className = "";
    stage.replaceChildren(el("div", { className: "empty" },
      el("h3", { textContent: state.people.length ? "No one matches" : "Nobody here yet" }),
      el("p", { textContent: state.people.length ? "Try part of a name or number." : "Add a contact, or bring yours across with Import and backup. They stay on this device." })));
    return;
  }
  if (state.view === "list" || state.query.trim()) {
    stage.className = "list";
    let letter = "";
    const out = [];
    for (const c of list) {
      const first = Array.from(c.name)[0].toUpperCase();
      if (first !== letter) { letter = first; out.push(el("h3", { textContent: first })); }
      out.push(row(c));
    }
    return stage.replaceChildren(...out);
  }
  stage.className = "drift";
  const day = 864e5, today = new Date().setHours(0, 0, 0, 0);
  const bands = [
    ["Close by", "called in the last 7 days", c => c.lastTap >= today - 6 * day],
    ["Drifting", "8 to 30 days", c => c.lastTap >= today - 29 * day],
    ["Far out", "more than 30 days", c => !!c.lastTap],
    ["Not called from here yet", "", () => true]
  ];
  const buckets = bands.map(() => []);
  for (const c of list) buckets[bands.findIndex(b => b[2](c))].push(c);
  let i = 0;
  stage.replaceChildren(...bands.map((band, d) => {
    if (!buckets[d].length) return null;
    buckets[d].sort((a, b) => (b.lastTap || 0) - (a.lastTap || 0) || a.name.localeCompare(b.name));
    const sec = el("div", { className: "band" },
      el("h3", {}, el("span", { textContent: band[0] }), el("small", { textContent: band[1] })),
      el("div", { className: "water" }, ...buckets[d].map(c => floatCard(c, i++))));
    sec.dataset.depth = d;
    return sec;
  }).filter(Boolean));
}

/* ---------- one person ---------- */
async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast("Number copied"); }
  catch (e) { toast("Copy was blocked. Select the number instead."); }
}

function show(c) {
  const body = el("div", { className: "detail" }, art(c, "art big"));
  for (const p of c.phones) {
    const wa = PC.whatsapp(p.number);
    body.append(el("div", { className: "number" },
      el("p", {}, el("strong", { textContent: p.number }), el("span", { className: "meta", textContent: " " + p.label })),
      el("div", { className: "chips" },
        callLink(p.number, c, "Call", "primary"),
        el("a", { className: "btn", href: "sms:" + PC.dialable(p.number), textContent: "Message" }),
        wa && el("a", { className: "btn", href: wa, target: "_blank", rel: "noopener noreferrer", textContent: "WhatsApp" }),
        el("button", { type: "button", textContent: "Copy", onclick: () => copy(p.number) }))));
  }
  if (c.email) body.append(el("p", {}, el("a", { href: "mailto:" + encodeURIComponent(c.email).replace("%40", "@"), textContent: c.email })));
  if (c.note) body.append(el("p", { className: "note", textContent: c.note }));
  const flag = (key, on, off) => el("button", { type: "button", textContent: c[key] ? on : off, onclick: async () => {
    c[key] = !c[key];
    try { await savePerson(c); show(c); } catch (e) { fail(e); }
  } });
  body.append(el("p", { className: "meta", textContent: c.lastTap ? "Last call tapped or marked: " + sinceText(c.lastTap).toLowerCase() : "No call tapped from this app yet." }),
    el("div", { className: "chips" },
      el("button", { type: "button", textContent: "We spoke today", onclick: async () => { c.lastTap = Date.now(); try { await savePerson(c); show(c); } catch (e) { fail(e); } } }),
      flag("fav", "Remove star", "Add star"),
      flag("help", "Remove from Help", "Put on Help"),
      el("button", { type: "button", textContent: "Show QR", onclick: () => qrFor(c) })));
  dialog(c.name, body, [{ label: "Close" }, { label: "Edit", run: () => edit(c) }]);
}

/* ---------- add and edit ---------- */
function edit(c, isMe) {
  const draft = c ? { ...c, phones: c.phones.map(p => ({ ...p })) } : { name: "", phones: [], email: "", note: "" };
  if (!draft.phones.length) draft.phones.push({ label: "Mobile", number: "" });
  const field = (label, input) => el("label", {}, el("span", { textContent: label }), input);
  const name = el("input", { value: draft.name, autocomplete: "off" });
  const email = el("input", { type: "email", value: draft.email || "", autocomplete: "off" });
  const note = el("textarea", { value: draft.note || "", rows: 3 });
  const phones = el("div", { className: "phones" });
  const addPhone = p => {
    const number = el("input", { type: "tel", value: p.number, placeholder: "Number" });
    number.setAttribute("aria-label", "Phone number");
    const label = el("select", {}, ...["Mobile", "Home", "Work"].map(v => el("option", { textContent: v, selected: v === p.label })));
    label.setAttribute("aria-label", "Number type");
    phones.append(el("div", { className: "phone-row" }, label, number));
  };
  draft.phones.forEach(addPhone);
  const body = el("div", { className: "form" }, field("Name", name), phones,
    el("button", { type: "button", textContent: "Add another number", onclick: () => addPhone({ label: "Mobile", number: "" }) }),
    field("Email", email), !isMe && field("Note", note));

  const save = async () => {
    draft.name = name.value.trim();
    draft.email = email.value.trim();
    draft.note = note.value.trim();
    draft.phones = [...phones.children].map(r => ({ label: r.querySelector("select").value, number: r.querySelector("input").value.trim() })).filter(p => p.number);
    if (!draft.name) return toast("Give the contact a name.");
    if (draft.phones.some(p => !PC.dialable(p.number).replace(/\D/g, ""))) return toast("A phone number needs digits.");
    if (!draft.phones.length && !draft.email) return toast("Add a number or an email.");
    if (isMe) draft.id = "me";
    else if (!draft.id) {
      const twin = state.people.find(p => PC.same(p, draft));
      if (twin) return toast(twin.name + " is already saved with that number.");
      draft.id = PC.uid();
      draft.created = Date.now();
    }
    try {
      await savePerson(draft);
      closeDialog();
      if (isMe) qrFor(state.me, true);
      else toast("Saved");
    } catch (e) { fail(e); }
  };
  const buttons = [{ label: "Cancel" }, { label: "Save", cls: "primary", run: save }];
  if (c && c.id && !isMe) buttons.unshift({ label: "Delete", cls: "danger", run: () => dialog("Delete " + c.name + "?",
    el("p", { textContent: "This cannot be undone." }), [{ label: "Keep", run: () => show(c) }, { label: "Delete", cls: "danger", run: async () => {
      try { await PC.db.del(c.id); await load(); closeDialog(); toast("Deleted"); } catch (e) { fail(e); }
    } }]) });
  dialog(isMe ? "My details" : c && c.id ? "Edit contact" : "New contact", body, buttons);
  name.focus();
}

/* ---------- QR swap ---------- */
qrcode.stringToBytes = s => Array.from(new TextEncoder().encode(s));
function qrCanvas(text) {
  const qr = qrcode(0, "M");
  qr.addData(text, "Byte");
  qr.make();
  const count = qr.getModuleCount(), cell = Math.max(4, Math.floor(560 / (count + 8))), size = cell * (count + 8);
  const canvas = el("canvas", { width: size, height: size, className: "qr" });
  const g = canvas.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, size, size);
  g.fillStyle = "#140b34";
  for (let y = 0; y < count; y++) for (let x = 0; x < count; x++) if (qr.isDark(y, x)) g.fillRect((x + 4) * cell, (y + 4) * cell, cell, cell);
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "QR code with contact details");
  return canvas;
}
function qrFor(c, isMe) {
  let canvas;
  try { canvas = qrCanvas(PC.toVcard({ ...c, note: "" }, false)); }
  catch (e) { return toast("Too much detail for one QR code."); }
  dialog(c.name, el("div", { className: "qr-wrap" }, canvas,
    el("p", { textContent: "Point another phone's camera at this to save " + (isMe ? "your" : "these") + " details. Notes are not included." })),
    [{ label: "Close" }, isMe && { label: "Edit my details", run: () => edit(state.me, true) }].filter(Boolean));
}

/* ---------- dial pad ---------- */
function dialPad() {
  const screen = el("input", { type: "tel", className: "dial-screen", inputMode: "none" });
  screen.setAttribute("aria-label", "Number to call");
  const found = el("div", { className: "dial-found" });
  const call = el("a", { className: "btn primary dial-call", textContent: "Call" });
  const update = () => {
    const n = PC.dialable(screen.value), digits = n.replace(/\D/g, "");
    const hit = digits.length > 2 ? state.people.find(c => c.phones.some(p => p.number.replace(/\D/g, "").includes(digits))) : null;
    found.textContent = hit ? hit.name : "";
    if (n) call.href = PC.tel(n); else call.removeAttribute("href");
    call.onclick = n ? () => tapped(state.people.find(c => c.phones.some(p => PC.intl(p.number) === PC.intl(n)))) : null;
  };
  screen.oninput = update;
  const keys = el("div", { className: "keys" });
  for (const [k, sub] of [["1", ""], ["2", "ABC"], ["3", "DEF"], ["4", "GHI"], ["5", "JKL"], ["6", "MNO"], ["7", "PQRS"], ["8", "TUV"], ["9", "WXYZ"], ["*", ""], ["0", "hold for +"], ["#", ""]]) {
    let timer, held = false;
    const b = el("button", { type: "button" }, el("b", { textContent: k }), el("small", { textContent: sub }));
    if (k === "0") {
      b.onpointerdown = () => { held = false; timer = setTimeout(() => { held = true; screen.value += "+"; update(); }, 500); };
      b.onpointerup = b.onpointerleave = b.onpointercancel = () => clearTimeout(timer);
      b.oncontextmenu = e => e.preventDefault();
    }
    b.onclick = () => { if (held) { held = false; return; } screen.value += k; update(); };
    keys.append(b);
  }
  const body = el("div", { className: "dial" }, screen, found, keys,
    el("div", { className: "dial-actions" },
      el("button", { type: "button", textContent: "Save number", onclick: () => {
        const n = screen.value.trim();
        if (!PC.dialable(n)) return toast("Type a number first.");
        edit({ name: "", phones: [{ label: "Mobile", number: n }], email: "", note: "" });
      } }),
      call,
      el("button", { type: "button", textContent: "Erase", onclick: () => { screen.value = screen.value.slice(0, -1); update(); } })));
  dialog("Dial pad", body, [{ label: "Close" }]);
  update();
}

/* ---------- help screen ---------- */
const EMERGENCY = [["112", "Emergency from a cellphone"], ["10111", "Police"], ["10177", "Ambulance"], ["116", "Childline"]];
function renderHelp() {
  const open = location.hash === "#help", box = $("#help");
  box.hidden = !open;
  $("#app").inert = open;
  if (!open) return box.replaceChildren();
  closeDialog();
  const mine = state.people.filter(c => c.help && c.phones.length);
  box.replaceChildren(...[
    el("div", { className: "help-head" }, el("h2", { textContent: "Who do you need?" }),
      el("button", { type: "button", textContent: "Back to contacts", onclick: () => { history.replaceState(null, "", location.pathname + location.search); renderHelp(); } })),
    el("div", { className: "help-grid" }, ...mine.map(c => {
      const a = el("a", { className: "big-call", href: PC.tel(c.phones[0].number), onclick: () => tapped(c) }, art(c), el("strong", { textContent: c.name }));
      return a;
    })),
    !mine.length && el("p", { textContent: "To add family here, open a contact and choose Put on Help." }),
    el("h3", { textContent: "South African emergency lines" }),
    el("div", { className: "help-grid sos" }, ...EMERGENCY.map(([n, what]) =>
      el("a", { className: "big-call", href: "tel:" + n }, el("strong", { textContent: n }), el("span", { textContent: what }))))].filter(Boolean));
}
addEventListener("hashchange", renderHelp);

/* ---------- import and backup ---------- */
async function importList(list) {
  let added = 0, skipped = 0;
  const known = [...state.people];
  for (const c of list) {
    if (known.some(p => PC.same(p, c))) { skipped++; continue; }
    const person = { ...c, id: PC.uid() + added, created: Date.now() };
    await PC.db.put(person);
    known.push(person);
    added++;
  }
  await load();
  closeDialog();
  toast(`Added ${added}${skipped ? `, skipped ${skipped} already saved` : ""}`);
}

async function fromPhone() {
  try {
    const picked = await navigator.contacts.select(["name", "tel", "email"], { multiple: true });
    await importList(picked.map(p => ({
      name: (p.name && p.name[0]) || (p.tel && p.tel[0]) || "",
      phones: (p.tel || []).filter(n => PC.dialable(n)).map(number => ({ label: "Mobile", number })),
      email: (p.email && p.email[0]) || "", note: ""
    })).filter(c => c.name));
  } catch (e) { fail(e); }
}

function backup() {
  if (!state.people.length) return toast("There are no contacts to back up.");
  const url = URL.createObjectURL(new Blob([state.people.map(c => PC.toVcard(c)).join("")], { type: "text/vcard" }));
  const a = el("a", { href: url, download: "pixel-contacts-" + new Date().toISOString().slice(0, 10) + ".vcf" });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function more() {
  const picker = navigator.contacts && navigator.contacts.select;
  dialog("Import and backup", el("div", { className: "form" },
    picker && el("button", { type: "button", className: "primary", textContent: "Pick from this phone's contacts", onclick: fromPhone }),
    el("button", { type: "button", textContent: "Import a .vcf file", onclick: () => $("#file").click() }),
    el("button", { type: "button", textContent: "Back up all contacts", onclick: backup }),
    el("p", { textContent: "Contacts are stored only inside this browser. Clearing site data erases them, so keep a backup. Drift history is not part of the backup file." }),
    el("p", { className: "meta", textContent: "PixelProTech Solutions (Pty) Ltd. Reg 2026/622131/07. South Africa. pixelprotechsolutions@proton.me, 065 197 1461." })),
    [{ label: "Close" }]);
}

/* ---------- wiring ---------- */
function setView(v) {
  state.view = v;
  try { localStorage.setItem("pixel-contacts-view", v); } catch (e) {}
  draw();
}
$("#go-drift").onclick = () => setView("drift");
$("#go-list").onclick = () => setView("list");
$("#go-dial").onclick = dialPad;
$("#go-card").onclick = () => state.me ? qrFor(state.me, true) : edit(null, true);
$("#go-help").onclick = () => { location.hash = "help"; };
$("#add").onclick = () => edit(null);
$("#more").onclick = more;
$("#search").oninput = e => { state.query = e.target.value; draw(); };
$("#file").onchange = async e => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try {
    const list = PC.parseVcards(await file.text());
    if (!list.length) return toast("No contacts found in that file.");
    await importList(list);
  } catch (err) { fail(err); }
};

if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => {});
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
load().then(renderHelp).catch(fail);
