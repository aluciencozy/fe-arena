export const privateRequestId = (source: Crypto = crypto) => {
  if (source.randomUUID) return source.randomUUID();
  // On plain HTTP LAN previews only getRandomValues is available.
  const bytes = source.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (v) => v.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};

export const isPrivateCreateResponseForActiveRequest = (
  activeRequestId: string | null,
  responseRequestId: unknown,
): boolean =>
  typeof responseRequestId === "string" && activeRequestId !== null && activeRequestId === responseRequestId;
