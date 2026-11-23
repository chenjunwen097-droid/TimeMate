export function stripSignedUrlQuery(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  const queryIndex = trimmed.indexOf('?');
  return queryIndex === -1 ? trimmed : trimmed.slice(0, queryIndex);
}

export function preserveStableSignedUrl(
  previousUrl: string | null | undefined,
  nextUrl: string | null | undefined,
): string | null {
  if (!nextUrl) return null;
  const nextBase = stripSignedUrlQuery(nextUrl);
  if (!nextBase) return null;
  if (previousUrl) {
    const prevBase = stripSignedUrlQuery(previousUrl);
    if (prevBase === nextBase) {
      return previousUrl;
    }
  }
  return nextUrl;
}
