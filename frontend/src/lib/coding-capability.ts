export const isCodingCapabilityAvailable = () =>
  typeof window !== "undefined" &&
  window.crossOriginIsolated === true &&
  typeof Worker === "function" &&
  typeof WebAssembly === "object" &&
  typeof SharedArrayBuffer === "function";

export const CODING_CAPABILITY_MESSAGE =
  "Open the C sandbox on localhost or HTTPS in a browser that supports cross-origin isolation.";
