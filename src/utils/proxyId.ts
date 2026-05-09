export function extractProxyId(url: string): string {
  const trimmed = url.replace(/\/+$/, '');
  const parts = trimmed.split('/');
  return parts[parts.length - 1];
}
