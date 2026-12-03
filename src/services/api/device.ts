const DEVICE_ID_STORAGE_KEY = "sambar-spicy-device-id";

function generateDeviceId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function detectDeviceLabel(): string {
  if (typeof navigator === "undefined") return "Browser";
  const ua = navigator.userAgent || "";
  const browser = /Edg\//i.test(ua)
    ? "Edge"
    : /Chrome\//i.test(ua) && !/Chromium/i.test(ua)
      ? "Chrome"
      : /Firefox\//i.test(ua)
        ? "Firefox"
        : /Safari\//i.test(ua) && !/Chrome\//i.test(ua)
          ? "Safari"
          : "Browser";
  const os = /Windows/i.test(ua)
    ? "Windows"
    : /Android/i.test(ua)
      ? "Android"
      : /iPhone|iPad|iPod/i.test(ua)
        ? "iOS"
        : /Mac OS X|Macintosh/i.test(ua)
          ? "macOS"
          : /Linux/i.test(ua)
            ? "Linux"
            : "Device";
  return `${browser} on ${os}`;
}

export function getDeviceIdentity(): { deviceId: string; deviceLabel: string } {
  let deviceId = "";
  if (typeof window !== "undefined") {
    try {
      deviceId = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY)?.trim() ?? "";
      if (!deviceId) {
        deviceId = generateDeviceId();
        window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, deviceId);
      }
    } catch {
      deviceId = generateDeviceId();
    }
  } else {
    deviceId = generateDeviceId();
  }
  return {
    deviceId,
    deviceLabel: detectDeviceLabel(),
  };
}
