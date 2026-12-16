const STORAGE_KEY = "last-login-email";

export function getLastLoginEmail(): string {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

export function saveLastLoginEmail(email: string) {
  try {
    localStorage.setItem(STORAGE_KEY, email.trim().toLowerCase());
  } catch {
    return;
  }
}

export function getSafeRedirect(redirect: string | undefined): string | undefined {
  if (!redirect?.startsWith("/") || redirect.startsWith("//")) return undefined;
  try {
    const url = new URL(redirect, window.location.origin);
    if (url.origin !== window.location.origin || url.pathname.startsWith("//")) return undefined;
    return url.pathname + url.search + url.hash;
  } catch {
    return undefined;
  }
}
