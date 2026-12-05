/* Pixel Contacts — storage, numbers, vCard and number art. PixelProTech Solutions (Pty) Ltd. */
"use strict";

const PC = {};

PC.db = (() => {
  let p;
  const open = () => p || (p = new Promise((ok, no) => {
    const r = indexedDB.open("pixel-contacts-db", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("people", { keyPath: "id" });
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  }));
  const run = async (mode, fn) => {
    const db = await open();
    return new Promise((ok, no) => {
      const tx = db.transaction("people", mode);
      const req = fn(tx.objectStore("people"));
      tx.oncomplete = () => ok(req && req.result);
      tx.onerror = tx.onabort = () => no(tx.error || new Error("Could not save"));
    });
  };
  return {
    all: () => run("readonly", s => s.getAll()),
    put: v => run("readwrite", s => s.put(v)),
    del: k => run("readwrite", s => s.delete(k))
  };
})();

PC.uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9);

/* Keep only what a phone can dial. */
PC.dialable = n => String(n || "").replace(/[^\d+*#]/g, "").replace(/(?!^)\+/g, "");
PC.tel = n => "tel:" + PC.dialable(n).replace(/#/g, "%23");
/* International digits, assuming a South African number when it is written as 0XX XXX XXXX. */
PC.intl = n => {
  const d = PC.dialable(n);
  if (d.startsWith("+")) return d.slice(1);
  if (d.startsWith("00")) return d.slice(2);
  if (/^0\d{9}$/.test(d)) return "27" + d.slice(1);
  return d;
};
PC.whatsapp = n => {
  const d = PC.intl(n);
  return /^[1-9]\d{8,14}$/.test(d) ? "https://wa.me/" + d : null;
};

/* ---------- vCard ---------- */
const esc = s => String(s || "").replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([,;])/g, "\\$1");
const unesc = s => s.replace(/\\([\\,;nN])/g, (_, c) => c === "n" || c === "N" ? "\n" : c);

PC.toVcard = (c, own) => {
  const lines = ["BEGIN:VCARD", "VERSION:3.0", "N:;" + esc(c.name) + ";;;", "FN:" + esc(c.name)];
  for (const p of c.phones) lines.push("TEL;TYPE=" + (p.label === "Work" ? "WORK" : p.label === "Home" ? "HOME" : "CELL") + ":" + PC.dialable(p.number));
  if (c.email) lines.push("EMAIL:" + esc(c.email));
  if (c.note) lines.push("NOTE:" + esc(c.note));
  if (own !== false) {
    if (c.fav) lines.push("X-PPT-FAV:1");
    if (c.help) lines.push("X-PPT-HELP:1");
  }
  lines.push("END:VCARD");
  return lines.join("\r\n") + "\r\n";
};

const fromQuoted = s => {
  const bytes = [];
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "=" && /^[0-9A-Fa-f]{2}$/.test(s.substr(i + 1, 2))) { bytes.push(parseInt(s.substr(i + 1, 2), 16)); i += 2; }
    else bytes.push(...new TextEncoder().encode(s[i]));
  }
  return new TextDecoder().decode(new Uint8Array(bytes));
};

PC.parseVcards = text => {
  const raw = text.replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").split("\n");
  const lines = [];
  for (let i = 0; i < raw.length; i++) {
    let l = raw[i];
    if (/ENCODING=QUOTED-PRINTABLE|;QUOTED-PRINTABLE/i.test(l.split(":")[0]))
      while (l.endsWith("=") && i + 1 < raw.length) l = l.slice(0, -1) + raw[++i];
    lines.push(l);
  }
  const out = [];
  let c = null, n = "";
  for (const line of lines) {
    const at = line.indexOf(":");
    if (at < 0) continue;
    const head = line.slice(0, at).split(";");
    const key = head[0].replace(/^[^.]*\./, "").toUpperCase();
    const params = head.slice(1).join(";").toUpperCase();
    let value = line.slice(at + 1);
    if (key === "BEGIN" && value.trim().toUpperCase() === "VCARD") { c = { name: "", phones: [], email: "", note: "" }; n = ""; continue; }
    if (!c) continue;
    if (params.includes("QUOTED-PRINTABLE")) value = fromQuoted(value);
    if (key === "FN") c.name = unesc(value).trim();
    else if (key === "N") n = value.split(/(?<!\\);/).slice(0, 3).map(unesc).map(s => s.trim()).filter(Boolean).reverse().join(" ");
    else if (key === "TEL") {
      const number = value.replace(/^tel:/i, "").trim();
      if (PC.dialable(number)) c.phones.push({ label: params.includes("WORK") ? "Work" : params.includes("HOME") ? "Home" : "Mobile", number });
    } else if (key === "EMAIL" && !c.email) c.email = unesc(value).trim();
    else if (key === "NOTE") c.note = unesc(value);
    else if (key === "X-PPT-FAV") c.fav = true;
    else if (key === "X-PPT-HELP") c.help = true;
    else if (key === "END") {
      c.name = c.name || n || (c.phones[0] && c.phones[0].number) || c.email;
      if (c.name) out.push(c);
      c = null;
    }
  }
  return out;
};

PC.same = (a, b) => {
  if (a.name.trim().toLowerCase() !== b.name.trim().toLowerCase()) return false;
  if (!a.phones.length && !b.phones.length) return a.email === b.email;
  const set = new Set(a.phones.map(p => PC.intl(p.number)));
  return b.phones.some(p => set.has(PC.intl(p.number)));
};

/* ---------- number art: one emblem per number, always the same ---------- */
PC.emblem = seedText => {
  let h = 2166136261;
  for (const ch of seedText) h = Math.imul(h ^ ch.codePointAt(0), 16777619) >>> 0;
  const rand = () => {
    h = (h + 0x6D2B79F5) >>> 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const colours = ["#00d4aa", "#7b2fff", "#d8b96a", "#ff6f91", "#eef3ff", "#62b6ff", "#ffb35c"];
  const pick = () => colours.splice(Math.floor(rand() * colours.length), 1)[0];
  const a = pick(), b = pick(), c = pick();
  const arms = 3 + Math.floor(rand() * 6), step = 360 / arms;
  const reach = 30 + rand() * 14, wide = 6 + rand() * 18, inner = 6 + rand() * 12, dot = 3 + rand() * 6;
  const shape = Math.floor(rand() * 3), twist = rand() * step;
  let out = `<circle r="50" fill="#1d1050"/>`;
  for (let i = 0; i < arms; i++) {
    const r = i * step;
    if (shape === 0) out += `<path transform="rotate(${r})" d="M0 0Q${wide} ${-reach / 2} 0 ${-reach}Q${-wide} ${-reach / 2} 0 0Z" fill="${a}"/>`;
    else if (shape === 1) out += `<path transform="rotate(${r})" d="M0 ${-inner}L${wide * .7} ${-reach}H${-wide * .7}Z" fill="${a}"/>`;
    else out += `<rect transform="rotate(${r})" x="${-wide / 3}" y="${-reach}" width="${wide / 1.5}" height="${reach - inner / 2}" rx="${rand() > .5 ? wide / 3 : 1}" fill="${a}"/>`;
    out += `<circle transform="rotate(${r + twist})" cy="${-(reach - dot / 2)}" r="${dot}" fill="${b}"/>`;
  }
  out += `<circle r="${inner}" fill="${c}"/><circle r="${inner * (.25 + rand() * .4)}" fill="#1d1050"/>`;
  return `<svg viewBox="-50 -50 100 100" aria-hidden="true">${out}</svg>`;
};
PC.seed = c => (c.phones[0] ? PC.intl(c.phones[0].number) : c.name.toLowerCase()) || "pixel";
