import { trText } from "../i18n/activeLocale";

export interface RawSpreadsheetRow {
  rowIndex: number;
  orderId: string;
  channel: string;
  provider: string;
  externalRef: string;
  orderTimestamp: string;
  orderValueVnd: number;
  actualReceivedVnd: number;
  piiMaskedCount: number;
}

export interface SpreadsheetPreviewResult {
  filename: string;
  fileType: "xlsx" | "csv";
  headers: string[];
  rows: RawSpreadsheetRow[];
  totalPiiMasked: number;
}

const HEADER_ALIASES: Record<string, keyof Omit<RawSpreadsheetRow, "rowIndex" | "piiMaskedCount">> = {
  order_id: "orderId",
  ma_don: "orderId",
  "mã_đơn": "orderId",
  channel: "channel",
  kenh: "channel",
  "kênh": "channel",
  provider: "provider",
  provider_code: "provider",
  provider_name: "provider",
  doi_tac: "provider",
  "đối_tác": "provider",
  external_ref: "externalRef",
  order_ref_external: "externalRef",
  channel_order_ref: "externalRef",
  ma_tham_chieu: "externalRef",
  order_timestamp: "orderTimestamp",
  order_time: "orderTimestamp",
  ngay_don: "orderTimestamp",
  "ngày_đơn": "orderTimestamp",
  date: "orderTimestamp",
  order_value_vnd: "orderValueVnd",
  customer_payable_vnd: "orderValueVnd",
  so_tien: "orderValueVnd",
  "số_tiền": "orderValueVnd",
  amount: "orderValueVnd",
  actual_received_vnd: "actualReceivedVnd",
  thuc_nhan: "actualReceivedVnd",
  "thực_nhận": "actualReceivedVnd",
};

const VN_PHONE_RE = /(?<!\d)(?:\+84|84|0)(?:3|5|7|8|9)\d{8}(?!\d)/g;
const LONG_ACCT_RE = /(?<!\d)\d{10,19}(?!\d)/g;

function parseIntVnd(raw: string | undefined): number {
  if (!raw) return 0;
  const cleaned = raw
    .trim()
    .replace(/[,.]/g, "")
    .replace(/VND|₫|đ/gi, "")
    .trim();
  const parsed = Number.parseInt(cleaned, 10);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function scrubPiiText(value: string): { clean: string; masked: number } {
  let masked = 0;
  const clean = value
    .replace(VN_PHONE_RE, (m) => {
      masked += 1;
      const digits = m.replace(/\D/g, "");
      return `${digits.slice(0, 2)}******${digits.slice(-2)}`;
    })
    .replace(LONG_ACCT_RE, (m) => {
      masked += 1;
      return `****${m.slice(-4)}`;
    });
  return { clean, masked };
}

function splitCsvLine(line: string): string[] {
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
}

function parseCsvRecords(csvText: string): { headers: string[]; records: Record<string, string>[] } {
  const clean = csvText.replace(/^\uFEFF/, "").trim();
  if (!clean) return { headers: [], records: [] };
  const lines = clean.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return { headers: lines[0] ? splitCsvLine(lines[0]) : [], records: [] };
  const headers = splitCsvLine(lines[0]);
  const records = lines.slice(1).map((line) => {
    const vals = splitCsvLine(line);
    const rec: Record<string, string> = {};
    headers.forEach((h, idx) => {
      if (h) rec[h] = vals[idx] ?? "";
    });
    return rec;
  });
  return { headers, records };
}

async function inflateRaw(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") {
    throw new Error(
      trText(
        "Trình duyệt không hỗ trợ giải nén xem trước trực tiếp; vẫn có thể chạy Bước 2 trực tiếp.",
        "This browser cannot decompress the preview directly; you can still run Step 2 directly.",
      ),
    );
  }
  const ds = new DecompressionStream("deflate-raw");
  const stream = new Blob([new Uint8Array(compressed)]).stream().pipeThrough(ds);
  const buf = await new Response(stream).arrayBuffer();
  return new Uint8Array(buf);
}

async function parseXlsxRecords(
  rawBuffer: ArrayBuffer,
): Promise<{ headers: string[]; records: Record<string, string>[] }> {
  const bytes = new Uint8Array(rawBuffer);
  const view = new DataView(rawBuffer);
  const dec = new TextDecoder("utf-8");

  if (bytes.length < 22 || view.getUint32(0, true) !== 0x04034b50) {
    throw new Error(
      trText(
        "Tệp tải lên không phải định dạng Excel (.xlsx) hợp lệ.",
        "The uploaded file is not a valid Excel (.xlsx) workbook.",
      ),
    );
  }

  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error(
      trText(
        "Không đọc được cấu trúc ZIP của tệp .xlsx.",
        "Could not read the ZIP structure of the .xlsx file.",
      ),
    );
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
      const rawXml = method === 8 ? await inflateRaw(slice) : slice;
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
    throw new Error(
        trText(
          "File .xlsx không chứa worksheet dữ liệu hợp lệ.",
          "The .xlsx file contains no valid data worksheet.",
        ),
      );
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

  if (matrix.length < 2) {
    return { headers: matrix[0] ?? [], records: [] };
  }
  const headers = matrix[0].map((h) => h.trim());
  const records = matrix.slice(1).map((r) => {
    const rec: Record<string, string> = {};
    headers.forEach((h, idx) => {
      if (h) rec[h] = r[idx] ?? "";
    });
    return rec;
  });
  return { headers, records };
}

async function readFileAsText(file: File): Promise<string> {
  if (typeof file.text === "function") {
    return file.text();
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () =>
      reject(
        new Error(trText("Không thể đọc nội dung tệp CSV.", "Could not read the CSV file contents.")),
      );
    reader.readAsText(file, "utf-8");
  });
}

async function readFileAsArrayBuffer(file: File): Promise<ArrayBuffer> {
  if (typeof file.arrayBuffer === "function") {
    return file.arrayBuffer();
  }
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () =>
      reject(
        new Error(
          trText("Không thể đọc dữ liệu nhị phân tệp Excel.", "Could not read the Excel file binary data."),
        ),
      );
    reader.readAsArrayBuffer(file);
  });
}

export async function parseSpreadsheetPreview(file: File): Promise<SpreadsheetPreviewResult> {
  const lower = file.name.trim().toLowerCase();
  let fileType: "xlsx" | "csv";
  let parsed: { headers: string[]; records: Record<string, string>[] };

  if (lower.endsWith(".csv")) {
    fileType = "csv";
    parsed = parseCsvRecords(await readFileAsText(file));
  } else if (lower.endsWith(".xlsx") || lower.endsWith(".xlsm")) {
    fileType = "xlsx";
    parsed = await parseXlsxRecords(await readFileAsArrayBuffer(file));
  } else {
    throw new Error(
      trText("Chỉ hỗ trợ định dạng tệp .xlsx hoặc .csv.", "Only .xlsx or .csv files are supported."),
    );
  }

  let totalPiiMasked = 0;
  const rows: RawSpreadsheetRow[] = parsed.records.map((rec, idx) => {
    const mapped: Record<string, string> = {};
    let rowMasked = 0;
    for (const [k, rawVal] of Object.entries(rec)) {
      const { clean, masked } = scrubPiiText(String(rawVal ?? "").trim());
      rowMasked += masked;
      const normK = k.trim().toLowerCase().replace(/[\s-]+/g, "_");
      const alias = HEADER_ALIASES[normK];
      if (alias) {
        mapped[alias] = clean;
      }
    }
    totalPiiMasked += rowMasked;
    return {
      rowIndex: idx + 1,
      orderId: (mapped.orderId || `ROW-${idx + 1}`).toUpperCase(),
      channel: (mapped.channel || "cod").toLowerCase(),
      provider: (mapped.provider || "-").toUpperCase(),
      externalRef: mapped.externalRef || "-",
      orderTimestamp: mapped.orderTimestamp || "2026-11-25 10:00:00",
      orderValueVnd: parseIntVnd(mapped.orderValueVnd),
      actualReceivedVnd: parseIntVnd(mapped.actualReceivedVnd),
      piiMaskedCount: rowMasked,
    };
  });

  return {
    filename: file.name,
    fileType,
    headers: parsed.headers,
    rows,
    totalPiiMasked,
  };
}
