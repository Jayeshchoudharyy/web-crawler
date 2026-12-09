export interface StatusDiagnosis {
  code: number;
  title: string;
  category: "2xx_success" | "3xx_redirect" | "4xx_client" | "5xx_server" | "cloudflare_origin";
  meaning: string;
  actionHint: string;
}

const HTTP_STATUS_MAP: Record<number, Omit<StatusDiagnosis, "code">> = {
  // 2xx Success
  200: {
    title: "OK",
    category: "2xx_success",
    meaning: "Page loaded normally.",
    actionHint: "Healthy response.",
  },
  201: {
    title: "Created",
    category: "2xx_success",
    meaning: "Resource or order endpoint succeeded and created a record.",
    actionHint: "Healthy for API/checkout creation endpoints.",
  },
  202: {
    title: "Accepted",
    category: "2xx_success",
    meaning: "Request accepted for background processing.",
    actionHint: "Healthy async response.",
  },
  204: {
    title: "No Content",
    category: "2xx_success",
    meaning: "Request succeeded with an empty body.",
    actionHint: "Expected for webhooks/pings, unexpected for full HTML pages.",
  },

  // 3xx Redirects
  301: {
    title: "Moved Permanently",
    category: "3xx_redirect",
    meaning: "URL permanently redirects to another address.",
    actionHint: "Update button links to the final URL to avoid extra latency.",
  },
  302: {
    title: "Found (Temporary Redirect)",
    category: "3xx_redirect",
    meaning: "URL temporarily redirects elsewhere.",
    actionHint: "Verify it does not redirect a checkout page to a home/error page.",
  },
  307: {
    title: "Temporary Redirect",
    category: "3xx_redirect",
    meaning: "Temporary redirect preserving HTTP method.",
    actionHint: "Verify final destination is valid.",
  },
  308: {
    title: "Permanent Redirect",
    category: "3xx_redirect",
    meaning: "Permanent redirect preserving HTTP method.",
    actionHint: "Consider updating stored link to final URL.",
  },

  // 4xx Client / Auth / Payment / Rate-Limit Errors
  400: {
    title: "Bad Request",
    category: "4xx_client",
    meaning: "Malformed URL, query parameter, or checkout session payload.",
    actionHint: "Check button link query params or payment token.",
  },
  401: {
    title: "Unauthorized",
    category: "4xx_client",
    meaning: "Page or payment endpoint requires authentication or expired API token.",
    actionHint: "Check public visibility or gateway API credentials.",
  },
  402: {
    title: "Payment Required",
    category: "4xx_client",
    meaning: "Account/hosting billing issue or paywall gate.",
    actionHint: "Check hosting/SaaS subscription or payment account status.",
  },
  403: {
    title: "Forbidden",
    category: "4xx_client",
    meaning: "Server, WAF, or Cloudflare blocked access to the page/button link.",
    actionHint: "Check security rules (Wordfence/Cloudflare) or expired signed URL.",
  },
  404: {
    title: "Not Found",
    category: "4xx_client",
    meaning: "Page or payment link URL does not exist or was deleted.",
    actionHint: "Fix broken slug, deleted product, or dead payment link.",
  },
  405: {
    title: "Method Not Allowed",
    category: "4xx_client",
    meaning: "Endpoint rejects GET/HEAD requests.",
    actionHint: "Check if URL is a POST-only webhook/API instead of a webpage.",
  },
  408: {
    title: "Request Timeout",
    category: "4xx_client",
    meaning: "Server closed the connection because the request took too long.",
    actionHint: "Check target server load and database response speed.",
  },
  410: {
    title: "Gone",
    category: "4xx_client",
    meaning: "Offer page or payment link was permanently removed.",
    actionHint: "Replace the expired/removed link on all buttons immediately.",
  },
  422: {
    title: "Unprocessable Entity",
    category: "4xx_client",
    meaning: "Checkout or validation rejected invalid parameters.",
    actionHint: "Check checkout URL parameters or coupon/price IDs.",
  },
  429: {
    title: "Too Many Requests",
    category: "4xx_client",
    meaning: "Crawler or visitors are being rate-limited by host/payment gateway.",
    actionHint: "Add delay between requests or whitelist crawler User-Agent.",
  },

  // 5xx Server / Hosting / Gateway Errors
  500: {
    title: "Internal Server Error",
    category: "5xx_server",
    meaning: "Backend crashed (e.g., PHP fatal error, WordPress plugin crash, or DB error).",
    actionHint: "Check server error logs immediately.",
  },
  502: {
    title: "Bad Gateway",
    category: "5xx_server",
    meaning: "Proxy (Nginx/Cloudflare) received an invalid response from upstream PHP/Node server.",
    actionHint: "Upstream app crashed or restarted; check hosting server.",
  },
  503: {
    title: "Service Unavailable",
    category: "5xx_server",
    meaning: "Site is in maintenance mode, overloaded, or showing a DDoS shield.",
    actionHint: "Disable maintenance mode or upgrade overloaded server.",
  },
  504: {
    title: "Gateway Timeout",
    category: "5xx_server",
    meaning: "Backend or payment gateway took too long to respond.",
    actionHint: "Check slow DB queries or external payment API calls.",
  },
  505: {
    title: "HTTP Version Not Supported",
    category: "5xx_server",
    meaning: "Server rejected the HTTP protocol version or proxy config is misconfigured.",
    actionHint: "Check server/CDN reverse-proxy HTTP configuration.",
  },

  // Cloudflare Origin Error Codes (very common on hosted sites)
  520: {
    title: "Web Server Returned an Unknown Error",
    category: "cloudflare_origin",
    meaning: "Cloudflare received an empty or corrupted response from origin server.",
    actionHint: "Check origin server crash logs and header sizes.",
  },
  521: {
    title: "Web Server Is Down",
    category: "cloudflare_origin",
    meaning: "Origin hosting server refused Cloudflare's connection.",
    actionHint: "Restart Apache/Nginx/Node on your hosting plan.",
  },
  522: {
    title: "Connection Timed Out",
    category: "cloudflare_origin",
    meaning: "Origin server did not answer Cloudflare in time.",
    actionHint: "Check hosting firewall or server CPU overload.",
  },
  523: {
    title: "Origin Is Unreachable",
    category: "cloudflare_origin",
    meaning: "Cloudflare cannot route to origin server IP.",
    actionHint: "Verify DNS A/CNAME records on Cloudflare.",
  },
  524: {
    title: "A Timeout Occurred",
    category: "cloudflare_origin",
    meaning: "Origin server connected but took >100s to send HTTP response.",
    actionHint: "Optimize slow page scripts/checkout queries.",
  },
  525: {
    title: "SSL Handshake Failed",
    category: "cloudflare_origin",
    meaning: "SSL/TLS handshake between Cloudflare and origin host failed.",
    actionHint: "Check origin SSL certificate installation.",
  },
  526: {
    title: "Invalid SSL Certificate",
    category: "cloudflare_origin",
    meaning: "Origin server SSL certificate is expired or self-signed under Full (Strict).",
    actionHint: "Renew SSL certificate on your hosting panel.",
  },
};

export function describeHttpStatus(code: number | null): string {
  if (code === null) {
    return "No HTTP response (Network / DNS / SSL failure)";
  }
  const match = HTTP_STATUS_MAP[code];
  if (match) {
    return `HTTP ${code} (${match.title}) — ${match.meaning}`;
  }
  if (code >= 500) {
    return `HTTP ${code} (Server Error) — Hosting or backend server failure.`;
  }
  if (code >= 400) {
    return `HTTP ${code} (Client/Access Error) — Broken link, auth block, or bad request.`;
  }
  if (code >= 300) {
    return `HTTP ${code} (Redirect) — Page redirected.`;
  }
  return `HTTP ${code}`;
}

export function describeNetworkError(rawMessage: string): string {
  const msg = rawMessage.toLowerCase();
  if (msg.includes("err_name_not_resolved") || msg.includes("enotfound")) {
    return "DNS Lookup Failed (ERR_NAME_NOT_RESOLVED) — Domain does not exist or DNS expired.";
  }
  if (msg.includes("err_connection_refused") || msg.includes("econnrefused")) {
    return "Connection Refused (ERR_CONNECTION_REFUSED) — Web server/port is offline.";
  }
  if (
    msg.includes("err_connection_timed_out") ||
    msg.includes("timeouterror") ||
    msg.includes("timed out")
  ) {
    return "Page Load Timeout — Server did not respond within 25 seconds.";
  }
  if (msg.includes("err_cert") || msg.includes("certificate")) {
    return "SSL/TLS Certificate Error — Site HTTPS certificate is invalid or expired.";
  }
  if (msg.includes("err_too_many_redirects")) {
    return "Infinite Redirect Loop (ERR_TOO_MANY_REDIRECTS) — Fix URL/HTTPS redirect rules.";
  }
  if (msg.includes("err_connection_reset") || msg.includes("econnreset")) {
    return "Connection Reset (ERR_CONNECTION_RESET) — Server dropped the connection mid-load.";
  }
  return rawMessage;
}

export function getAllDocumentedStatusCodes(): StatusDiagnosis[] {
  return Object.entries(HTTP_STATUS_MAP)
    .map(([k, v]) => ({ code: Number(k), ...v }))
    .sort((a, b) => a.code - b.code);
}
