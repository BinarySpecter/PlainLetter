export function requestOrigin(request: Request): string {
  const url = new URL(request.url);
  const forwardedProto = request.headers.get("x-forwarded-proto");
  const proto = forwardedProto
    ? forwardedProto.split(",")[0]?.trim()
    : url.protocol.replace(/:$/, "");
  const forwardedHost = request.headers.get("x-forwarded-host");
  const host = forwardedHost
    ? forwardedHost.split(",")[0]?.trim()
    : request.headers.get("host") || url.host;
  return `${proto || "http"}://${host}`;
}
