// A stand-in for an OpenAI-compatible service, so plan autofill and covers can be tried without a real key.
//   node tools/mock-llm.cjs            (listens on :4010)
// It answers POST /v1/chat/completions with details it finds in the description by simple rules, and
// POST /v1/images/generations with a plain gradient picture. Nothing here is smart; it only has to behave like the
// real thing from the outside.
const http = require('node:http');
const zlib = require('node:zlib');

const PORT = Number(process.env.PORT ?? 4010);
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const plus = (today, days) => {
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return iso(d);
};

function dateWords(text, today) {
  const found = [];
  const start = new Date(`${today}T00:00:00Z`).getUTCDay();
  const lower = text.toLowerCase();
  if (/\btomorrow\b/.test(lower)) found.push(plus(today, 1));
  DAYS.forEach((name, index) => {
    if (new RegExp(`\\b${name}\\b`).test(lower)) found.push(plus(today, ((index - start + 7) % 7) || 7));
  });
  for (const m of lower.matchAll(new RegExp(`\\b(${MONTHS.join('|')})[a-z]*\\.? (\\d{1,2})\\b`, 'g'))) {
    const month = MONTHS.indexOf(m[1]) + 1;
    let year = Number(today.slice(0, 4));
    let date = `${year}-${pad(month)}-${pad(Number(m[2]))}`;
    if (date < today) date = `${year + 1}-${pad(month)}-${pad(Number(m[2]))}`;
    found.push(date);
  }
  return [...new Set(found)].sort();
}

function timeWord(text) {
  const m = text.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
  if (!m) return null;
  let hour = Number(m[1]) % 12;
  if (m[3].toLowerCase() === 'pm') hour += 12;
  return `${pad(hour)}:${m[2] ?? '00'}`;
}

function autofill(description, today) {
  const link = description.match(/https?:\/\/\S+/)?.[0] ?? null;
  const places = [...description.matchAll(/\b(?:at|in|@)\s+((?:[A-Z][\w'’&.-]*)(?:\s+[A-Z][\w'’&.-]*)*)/g)].map((m) => m[1]);
  const hours = description.match(/\bfor (\d+(?:\.\d+)?)\s*(?:hours?|hrs?)\b/i);
  const time = timeWord(description);
  const durationMinutes = hours ? Math.round(Number(hours[1]) * 60) : null;
  return {
    title: description.split('\n')[0].replace(/[.!?]+$/, '').slice(0, 60) || null,
    kind: link || /\b(zoom|online|virtual|video call)\b/i.test(description) ? 'online' : places.length ? 'in_person' : null,
    link,
    dates: dateWords(description, today).map((date) => ({ date, time, durationMinutes })),
    places: link ? [] : [...new Set(places)],
    note: description.match(/\b(?:bring|wear)\b[^.!?\n]*/i)?.[0] ?? null,
  };
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (buffer) => {
  let c = 0xffffffff;
  for (const byte of buffer) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc(body), body.length + 4);
  return out;
};

/** A diagonal two-colour gradient, with colours taken from the prompt so each prompt looks different. */
function picture(prompt, width = 768, height = 512) {
  let hash = 7;
  for (const ch of prompt) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const a = [(hash >> 16) & 255, (hash >> 8) & 255, hash & 255].map((v) => 120 + (v % 120));
  const b = [(hash >> 3) & 255, (hash >> 11) & 255, (hash >> 19) & 255].map((v) => 100 + (v % 140));
  const rows = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    const at = y * (width * 3 + 1);
    for (let x = 0; x < width; x++) {
      const t = (x / width + y / height) / 2;
      for (let c = 0; c < 3; c++) rows[at + 1 + x * 3 + c] = Math.round(a[c] + (b[c] - a[c]) * t);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

http
  .createServer((request, response) => {
    let raw = '';
    request.on('data', (part) => (raw += part));
    request.on('end', () => {
      const send = (status, body) => {
        response.writeHead(status, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify(body));
      };
      let input = {};
      try {
        input = JSON.parse(raw || '{}');
      } catch {
        return send(400, { error: 'bad json' });
      }
      if (request.method !== 'POST') return send(405, { error: 'POST only' });
      if (request.url?.endsWith('/chat/completions')) {
        const system = input.messages?.find((m) => m.role === 'system')?.content ?? '';
        const user = input.messages?.find((m) => m.role === 'user')?.content ?? '';
        const today = system.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? iso(new Date());
        const description = user.match(/"""\n([\s\S]*?)\n"""/)?.[1] ?? user;
        return send(200, { choices: [{ message: { role: 'assistant', content: JSON.stringify(autofill(description, today)) } }] });
      }
      if (request.url?.endsWith('/images/generations')) {
        return send(200, { data: [{ b64_json: picture(String(input.prompt ?? '')).toString('base64') }] });
      }
      return send(404, { error: 'unknown route' });
    });
  })
  .listen(PORT, () => console.log(`mock LLM listening on :${PORT}`));
