const VN_HOLIDAYS_2026 = new Set([
  "2026-01-01",
  "2026-02-16",
  "2026-02-17",
  "2026-02-18",
  "2026-02-19",
  "2026-02-20",
  "2026-04-26",
  "2026-04-27",
  "2026-04-30",
  "2026-05-01",
  "2026-09-02",
]);

const VN_PHONE_RE = /(?<!\d)(?:\+84|84|0)(?:3|5|7|8|9)\d{8}(?!\d)/g;
const LONG_ACCT_RE = /(?<!\d)\d{10,19}(?!\d)/g;

const PII_KEYS: Record<string, "name" | "phone" | "address" | "account"> = {
  buyer_name: "name",
  customer_name: "name",
  payer_name: "name",
  buyer_phone: "phone",
  customer_phone: "phone",
  phone: "phone",
  buyer_address: "address",
  customer_address: "address",
  address: "address",
  buyer_account: "account",
  bank_account_no: "account",
};

export function asIntVnd(val: unknown): number {
  if (val === null || val === undefined || val === "") return 0;
  if (typeof val === "number") return Math.trunc(val);
  const cleaned = String(val)
    .trim()
    .replace(/[,.]/g, "")
    .replace(/VND|₫|đ/gi, "")
    .trim();
  const parsed = Number.parseInt(cleaned, 10);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function roundBpsVnd(amountVnd: number, bps: number): number {
  const amt = Math.trunc(amountVnd);
  const rate = Math.trunc(bps);
  if (amt === 0 || rate === 0) return 0;
  const prod = BigInt(amt) * BigInt(rate);
  if (prod >= 0n) {
    return Number((prod + 5000n) / 10000n);
  }
  return -Number((-prod + 5000n) / 10000n);
}

export function formatVnd(amount: number): string {
  const amt = Math.trunc(amount);
  const sign = amt < 0 ? "-" : "";
  const digits = Math.abs(amt)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${sign}${digits} ₫`;
}

function isoDateStr(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function isBusinessDay(isoDate: string): boolean {
  const d = new Date(`${isoDate}T00:00:00Z`);
  const dow = d.getUTCDay(); // 0=Sun, 6=Sat
  return dow !== 0 && dow !== 6 && !VN_HOLIDAYS_2026.has(isoDate);
}

export function nextBusinessDay(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  do {
    d.setUTCDate(d.getUTCDate() + 1);
  } while (!isBusinessDay(isoDateStr(d)));
  return isoDateStr(d);
}

export function btcBaseDate(orderIsoTs: string, cutoffHour = 17): { date: string; isoTs: string } {
  const cleaned = (orderIsoTs || "2026-11-25 10:00:00").trim();
  let y = 2026;
  let m = 11;
  let day = 25;
  let hr = 10;
  let min = 0;
  let sec = 0;

  const isoMatch = cleaned.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/);
  const vnMatch = cleaned.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2}))?/);
  if (isoMatch) {
    y = Number(isoMatch[1]);
    m = Number(isoMatch[2]);
    day = Number(isoMatch[3]);
    hr = Number(isoMatch[4] ?? 10);
    min = Number(isoMatch[5] ?? 0);
    sec = Number(isoMatch[6] ?? 0);
  } else if (vnMatch) {
    day = Number(vnMatch[1]);
    m = Number(vnMatch[2]);
    y = Number(vnMatch[3]);
    hr = Number(vnMatch[4] ?? 10);
    min = Number(vnMatch[5] ?? 0);
  }

  const pad = (n: number) => String(n).padStart(2, "0");
  const dStr = `${y}-${pad(m)}-${pad(day)}`;
  const fullIso = `${dStr}T${pad(hr)}:${pad(min)}:${pad(sec)}`;
  if (isBusinessDay(dStr) && hr < cutoffHour) {
    return { date: dStr, isoTs: fullIso };
  }
  return { date: nextBusinessDay(dStr), isoTs: fullIso };
}

export function addBusinessDaysVn(startIsoDate: string, days: number): string {
  let cur = startIsoDate;
  if (days > 0 && !isBusinessDay(cur)) {
    cur = nextBusinessDay(cur);
  }
  for (let i = 0; i < days; i += 1) {
    cur = nextBusinessDay(cur);
  }
  return cur;
}

export function daysBetween(laterIsoDate: string, earlierIsoDate: string): number {
  const a = new Date(`${laterIsoDate}T00:00:00Z`).getTime();
  const b = new Date(`${earlierIsoDate}T00:00:00Z`).getTime();
  return Math.max(0, Math.round((a - b) / 86_400_000));
}

export function maskName(name?: string | null): string {
  if (!name) return "Khách lẻ";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "Khách lẻ";
  if (parts.length === 1) return `${parts[0][0]}***`;
  return `${parts[0]} ${parts[1][0]}. ***`;
}

export function maskPhone(phone?: string | null): string {
  if (!phone) return "******";
  if (phone.includes("*")) return phone;
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 4) return "******";
  return `${digits.slice(0, 2)}${"*".repeat(Math.max(4, digits.length - 4))}${digits.slice(-2)}`;
}

export function maskAccount(account?: string | null): string {
  if (!account) return "****";
  const s = account.trim();
  if (s.length <= 4) return "****";
  return `****${s.slice(-4)}`;
}

export function maskAddress(address?: string | null): string {
  if (!address) return "[MASKED_ADDRESS]";
  let hash = 2166136261;
  for (let i = 0; i < address.length; i += 1) {
    hash ^= address.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `[MASKED_ADDRESS:${(hash >>> 0).toString(16).padStart(6, "0").slice(-6)}]`;
}

export function scrubFreeText(text: string): string {
  if (!text) return "";
  return text
    .replace(VN_PHONE_RE, (m) => maskPhone(m))
    .replace(LONG_ACCT_RE, (m) => maskAccount(m));
}

export function sanitizePii<T>(payload: T): T {
  if (Array.isArray(payload)) {
    return payload.map((item) => sanitizePii(item)) as unknown as T;
  }
  if (payload && typeof payload === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(payload as Record<string, unknown>)) {
      const mode = PII_KEYS[k.toLowerCase()];
      if (mode === "name" && typeof v === "string") out[k] = maskName(v);
      else if (mode === "phone" && typeof v === "string") out[k] = maskPhone(v);
      else if (mode === "address" && typeof v === "string") out[k] = maskAddress(v);
      else if (mode === "account" && typeof v === "string") out[k] = maskAccount(v);
      else out[k] = sanitizePii(v);
    }
    return out as T;
  }
  if (typeof payload === "string") {
    return scrubFreeText(payload) as unknown as T;
  }
  return payload;
}

export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function parseCsvRows(csvText: string): Record<string, string>[] {
  const clean = csvText.replace(/^\uFEFF/, "").trim();
  if (!clean) return [];
  const lines = clean.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];

  const splitLine = (line: string): string[] => {
    const out: string[] = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === "," && !inQuotes) {
        out.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const headers = splitLine(lines[0]);
  return lines.slice(1).map((line) => {
    const vals = splitLine(line);
    const rec: Record<string, string> = {};
    headers.forEach((h, idx) => {
      if (h) rec[h] = vals[idx] ?? "";
    });
    return rec;
  });
}

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream("deflate-raw");
  const stream = new Blob([new Uint8Array(compressed)]).stream().pipeThrough(ds);
  const buf = await new Response(stream).arrayBuffer();
  return new Uint8Array(buf);
}

export async function parseXlsxBytes(rawBuffer: ArrayBuffer): Promise<Record<string, string>[]> {
  const bytes = new Uint8Array(rawBuffer);
  const view = new DataView(rawBuffer);
  const dec = new TextDecoder("utf-8");

  if (bytes.length < 22 || view.getUint32(0, true) !== 0x04034b50) {
    throw new Error("Tệp tải lên không phải định dạng Excel (.xlsx) hợp lệ.");
  }

  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error("Không đọc được cấu trúc ZIP của tệp .xlsx.");
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);
  const files = new Map<string, string>();

  for (let entry = 0; entry < totalEntries; entry += 1) {
    if (view.getUint32(cdOffset, true) !== 0x02014b50) break;
    const method = view.getUint16(cdOffset + 10, true);
    const compSize = view.getUint32(cdOffset + 20, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localHeaderOffset = view.getUint32(cdOffset + 42, true);
    const name = dec.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
    cdOffset += 46 + nameLen + extraLen + commentLen;

    if (
      name === "xl/sharedStrings.xml" ||
      (name.startsWith("xl/worksheets/sheet") && name.endsWith(".xml"))
    ) {
      const localNameLen = view.getUint16(localHeaderOffset + 26, true);
      const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
      const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
      const slice = bytes.subarray(dataStart, dataStart + compSize);
      const rawXml = method === 8 ? await inflateRawBytes(slice) : slice;
      files.set(name, dec.decode(rawXml));
    }
  }

  const decodeXmlText = (s: string) =>
    s
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'");

  const sharedStrings: string[] = [];
  const ssXml = files.get("xl/sharedStrings.xml");
  if (ssXml) {
    for (const siMatch of ssXml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)) {
      const parts = Array.from(siMatch[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)).map((m) =>
        decodeXmlText(m[1]),
      );
      sharedStrings.push(parts.join(""));
    }
  }

  const sheetKey = Array.from(files.keys())
    .filter((k) => k.startsWith("xl/worksheets/sheet"))
    .sort()[0];
  if (!sheetKey) {
    throw new Error("File .xlsx không chứa worksheet dữ liệu hợp lệ.");
  }
  const sheetXml = files.get(sheetKey) ?? "";
  const matrix: string[][] = [];

  for (const rowMatch of sheetXml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const rowVals: string[] = [];
    for (const cellMatch of rowMatch[1].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
      const attrs = cellMatch[1];
      const inner = cellMatch[2];
      const tAttr = attrs.match(/\bt="([^"]+)"/)?.[1] ?? "";
      const vText = inner.match(/<v\b[^>]*>([\s\S]*?)<\/v>/)?.[1];
      if (tAttr === "s" && vText !== undefined) {
        const idx = Number.parseInt(vText, 10);
        rowVals.push(sharedStrings[idx] ?? "");
      } else if (tAttr === "inlineStr") {
        const parts = Array.from(inner.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)).map((m) =>
          decodeXmlText(m[1]),
        );
        rowVals.push(parts.join(""));
      } else if (vText !== undefined) {
        rowVals.push(decodeXmlText(vText));
      } else {
        rowVals.push("");
      }
    }
    if (rowVals.some((c) => c.trim().length > 0)) {
      matrix.push(rowVals);
    }
  }

  if (matrix.length < 2) return [];
  const headers = matrix[0].map((h) => h.trim());
  return matrix.slice(1).map((r) => {
    const rec: Record<string, string> = {};
    headers.forEach((h, idx) => {
      if (h) rec[h] = r[idx] ?? "";
    });
    return rec;
  });
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function escapeXml(val: string): string {
  return val
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildStoredZip(entries: Array<{ name: string; content: string }>): Uint8Array {
  const enc = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = enc.encode(entry.name);
    const dataBytes = enc.encode(entry.content);
    const checksum = crc32(dataBytes);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true); // stored
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    localParts.push(localHeader, dataBytes);
    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const cdSize = centralParts.reduce((sum, p) => sum + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLen = offset + cdSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const part of [...localParts, ...centralParts, eocd]) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

export function buildXlsxBytes(
  headers: readonly string[],
  rows: readonly (readonly (string | number)[])[],
): Uint8Array {
  const allRows: readonly (readonly (string | number)[])[] = [headers, ...rows];
  const rowsXml = allRows
    .map((row, rIdx) => {
      const rNum = rIdx + 1;
      const cells = row
        .map((val, cIdx) => {
          const ref = `${String.fromCharCode(65 + cIdx)}${rNum}`;
          if (typeof val === "number") {
            return `<c r="${ref}"><v>${Math.trunc(val)}</v></c>`;
          }
          return `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(String(val))}</t></is></c>`;
        })
        .join("");
      return `<row r="${rNum}">${cells}</row>`;
    })
    .join("");

  const sheetXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `<sheetData>${rowsXml}</sheetData>` +
    "</worksheet>";

  const contentTypes =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
    "</Types>";

  const rootRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    "</Relationships>";

  const workbookXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<sheets><sheet name="RevGuard_Sample" sheetId="1" r:id="rId1"/></sheets>' +
    "</workbook>";

  const wbRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
    "</Relationships>";

  return buildStoredZip([
    { name: "[Content_Types].xml", content: contentTypes },
    { name: "_rels/.rels", content: rootRels },
    { name: "xl/workbook.xml", content: workbookXml },
    { name: "xl/_rels/workbook.xml.rels", content: wbRels },
    { name: "xl/worksheets/sheet1.xml", content: sheetXml },
  ]);
}
