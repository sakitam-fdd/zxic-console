import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function safeAtob(value?: string) {
  if (!value) return "";
  try {
    const binary = atob(value);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    return value;
  }
}

export function safeBtoa(value: string) {
  try {
    const bytes = new TextEncoder().encode(value);
    let binary = "";
    for (const byte of bytes) {
      binary += String.fromCharCode(byte);
    }
    return btoa(binary);
  } catch {
    return btoa(unescape(encodeURIComponent(value)));
  }
}

export function unmaskPassword(value?: string, base64 = true) {
  if (!value || /^\*+$/.test(value)) return "";
  return base64 ? safeAtob(value) : value;
}

const GSM7_TABLE = new Set([
  "000A",
  "000C",
  "000D",
  "0020",
  "0021",
  "0022",
  "0023",
  "0024",
  "0025",
  "0026",
  "0027",
  "0028",
  "0029",
  "002A",
  "002B",
  "002C",
  "002D",
  "002E",
  "002F",
  "0030",
  "0031",
  "0032",
  "0033",
  "0034",
  "0035",
  "0036",
  "0037",
  "0038",
  "0039",
  "003A",
  "003B",
  "003C",
  "003D",
  "003E",
  "003F",
  "0040",
  "0041",
  "0042",
  "0043",
  "0044",
  "0045",
  "0046",
  "0047",
  "0048",
  "0049",
  "004A",
  "004B",
  "004C",
  "004D",
  "004E",
  "004F",
  "0050",
  "0051",
  "0052",
  "0053",
  "0054",
  "0055",
  "0056",
  "0057",
  "0058",
  "0059",
  "005A",
  "005B",
  "005C",
  "005D",
  "005E",
  "005F",
  "0061",
  "0062",
  "0063",
  "0064",
  "0065",
  "0066",
  "0067",
  "0068",
  "0069",
  "006A",
  "006B",
  "006C",
  "006D",
  "006E",
  "006F",
  "0070",
  "0071",
  "0072",
  "0073",
  "0074",
  "0075",
  "0076",
  "0077",
  "0078",
  "0079",
  "007A",
  "007B",
  "007C",
  "007D",
  "007E",
  "00A0",
  "00A1",
  "00A3",
  "00A4",
  "00A5",
  "00A7",
  "00BF",
  "00C4",
  "00C5",
  "00C6",
  "00C7",
  "00C9",
  "00D1",
  "00D6",
  "00D8",
  "00DC",
  "00DF",
  "00E0",
  "00E4",
  "00E5",
  "00E6",
  "00E8",
  "00E9",
  "00EC",
  "00F1",
  "00F2",
  "00F6",
  "00F8",
  "00F9",
  "00FC",
  "0393",
  "0394",
  "0398",
  "039B",
  "039E",
  "03A0",
  "03A3",
  "03A6",
  "03A8",
  "03A9",
  "20AC",
]);

const GSM7_EXTEND = new Set([
  "007B",
  "007D",
  "005B",
  "005D",
  "007E",
  "005C",
  "005E",
  "20AC",
  "007C",
]);

export function getEncodeType(text: string): {
  encodeType: "GSM7_default" | "UNICODE";
  extendLen: number;
} {
  let encodeType: "GSM7_default" | "UNICODE" = "GSM7_default";
  let extendLen = 0;
  if (!text) return { encodeType, extendLen };
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index).toString(16).toUpperCase().padStart(4, "0");
    if (GSM7_EXTEND.has(code)) extendLen++;
    if (!GSM7_TABLE.has(code)) {
      encodeType = "UNICODE";
      extendLen = 0;
      break;
    }
  }
  return { encodeType, extendLen };
}

export function formatBytes(value: string | number | undefined, decimals = 2) {
  const bytes = Number(value || 0);
  if (!Number.isFinite(bytes) || bytes === 0) return "0 B";
  if (Math.abs(bytes) < 1) return `${bytes.toFixed(decimals)} B`;
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(
    Math.max(0, Math.floor(Math.log(Math.abs(bytes)) / Math.log(1024))),
    units.length - 1,
  );
  return `${(bytes / 1024 ** index).toFixed(decimals)} ${units[index]}`;
}

export function formatThroughput(value: string | number | undefined) {
  return `${formatBytes(value)}/s`;
}

export function formatDuration(value: string | number | undefined) {
  if (value === undefined || value === "" || value === "--") return "—";
  let seconds = Number(value);
  if (!Number.isFinite(seconds) || seconds < 0) return "—";
  if (seconds < 60) return `${Math.floor(seconds)}秒`;
  const days = Math.floor(seconds / 86400);
  seconds %= 86400;
  const hours = Math.floor(seconds / 3600);
  seconds %= 3600;
  const minutes = Math.floor(seconds / 60);
  if (days) return `${days}天 ${hours}小时`;
  if (hours) return `${hours}小时 ${minutes}分钟`;
  return `${minutes}分钟`;
}

export function bytesFrom(value: number, unit: string) {
  const factor = unit === "TB" ? 1024 ** 4 : unit === "GB" ? 1024 ** 3 : 1024 ** 2;
  return Math.round(value * factor);
}

export function dataLimitValue(value: number, unit: string) {
  return Number((bytesFrom(value, unit) / 1024 / 1024).toFixed(2));
}

export function asciiToHex(value: string) {
  let result = "";
  let highSurrogate = 0;
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    if (highSurrogate !== 0) {
      if (code >= 0xdc00 && code <= 0xdfff) {
        const cp = 0x10000 + ((highSurrogate - 0xd800) << 10) + (code - 0xdc00);
        result += cp.toString(16).toUpperCase();
        highSurrogate = 0;
        continue;
      }
      highSurrogate = 0;
    }
    if (code >= 0xd800 && code <= 0xdbff) {
      highSurrogate = code;
    } else {
      result += code.toString(16).toUpperCase().padStart(4, "0");
    }
  }
  return result;
}

export function decodeMessage(hex?: string) {
  if (!hex) return "";
  if (!/^[0-9a-fA-F]{4,}$/.test(hex) || hex.length % 4 !== 0) {
    return hex;
  }
  const ignore = new Set(["0000", "0009"]);
  return hex.replace(/([A-Fa-f0-9]{4})/g, (chunk) => {
    const upper = chunk.toUpperCase();
    if (ignore.has(upper)) return "";
    const code = Number.parseInt(upper, 16);
    if (code <= 0xffff) return String.fromCharCode(code);
    if (code <= 0x10ffff) {
      const offset = code - 0x10000;
      return String.fromCharCode(0xd800 | (offset >> 10), 0xdc00 | (offset & 0x3ff));
    }
    return "";
  });
}

export function smsTime(date = new Date()) {
  const pad = (value: number) => String(value).padStart(2, "0");
  const offset = -date.getTimezoneOffset() / 60;
  const timezone = offset >= 0 ? `+${offset}` : String(offset);
  return [
    pad(date.getFullYear() % 100),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds()),
    timezone,
  ].join(";");
}

export function formatSmsDate(raw?: string) {
  if (!raw) return "—";
  const cleaned = raw.includes("+") ? raw.slice(0, raw.lastIndexOf("+")) : raw;
  const parts = cleaned.includes(",") ? cleaned.split(",") : cleaned.split(";");
  if (parts.length < 6 || parts.slice(0, 6).some((part) => part.trim() === "")) return raw;
  const pad = (value: string) => value.trim().padStart(2, "0");
  const year = parts[0].trim().length === 2 ? `20${parts[0].trim()}` : parts[0].trim();
  return `${year}-${pad(parts[1])}-${pad(parts[2])} ${pad(parts[3])}:${pad(parts[4])}:${pad(parts[5])}`;
}

export function formatSignalDbm(value?: string) {
  if (!value) return "—";
  const num = Number(value);
  if (!Number.isFinite(num)) return value;
  return num > 0 ? `-${num} dBm` : `${num} dBm`;
}

export function formatRsrqDb(value?: string) {
  if (!value) return "—";
  const num = Number(value);
  if (!Number.isFinite(num)) return value;
  if (num === 255) return "255";
  return num > 0 ? `-${num} dB` : `${num} dB`;
}

export function formatResideBand(raw?: string) {
  if (!raw) return "—";
  const parts = raw.split(",").map((item) => item.trim());
  if (!parts[0] || parts[0] === "0" || parts[1] === "255") return "—";
  if (parts[0] === "1") return "GSM";
  if (parts[0] === "3") return `LTE Band ${parts[1] || ""}`.trim();
  if (parts[0] === "4") return `WCDMA Band ${parts[1] || ""}`.trim();
  return `Band ${parts[1] || parts[0]}`;
}

export async function copyText(text: string): Promise<boolean> {
  if (!text) return false;
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback for non-HTTPS origins like http://192.168.0.1
    }
  }
  if (typeof document === "undefined") return false;
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.left = "-9999px";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  } finally {
    document.body.removeChild(area);
  }
  return ok;
}

export function isIpv4(value: string) {
  const parts = value.split(".");
  return (
    parts.length === 4 &&
    parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) >= 0 && Number(part) <= 255)
  );
}

export function ipToNumber(value: string) {
  return value
    .split(".")
    .map(Number)
    .reduce((result, part) => (result << 8) + part, 0);
}

export function isPoolValid(start: string, end: string) {
  return isIpv4(start) && isIpv4(end) && ipToNumber(start) >>> 0 <= ipToNumber(end) >>> 0;
}

export function normalizeCarrier(value?: string, noSim = false) {
  if (noSim) return "SIM 卡未识别";
  const normalized = (value || "").toLowerCase().replaceAll(" ", "");
  const carrierMap: Record<string, string> = {
    chinamobile: "中国移动",
    chinatelecom: "中国电信",
    chinaunicom: "中国联通",
  };
  return carrierMap[normalized] || value || "服务受限";
}

export function resultSucceeded(result: unknown, options?: { allowProcessing?: boolean }) {
  if (typeof result !== "object" || result === null) return false;
  const value = String((result as Record<string, unknown>).result ?? "");
  return (
    value === "success" ||
    value === "0" ||
    value === "set_devicemode successfully!" ||
    (Boolean(options?.allowProcessing) && value === "processing")
  );
}

export function sleep(milliseconds: number) {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
}
