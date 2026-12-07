export const defaultWifiClientLimit = 32;

export function wifiClientLimit(raw: string | undefined) {
  const limit = Number(raw);
  return Number.isSafeInteger(limit) && limit > 0 ? limit : defaultWifiClientLimit;
}
