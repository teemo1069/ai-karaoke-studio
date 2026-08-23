export function browserAssetUrl(path: string): string {
  const normalized = path.replace(/^\/+/, "");
  const base = typeof document === "undefined" || !document.baseURI
    ? "https://local.invalid/"
    : document.baseURI;
  return new URL(normalized, base).href;
}

export function browserAssetBaseUrl(): string {
  return browserAssetUrl("./");
}
