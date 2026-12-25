/**
 * Dynamic API Configuration for BhumiChain UP Land Registry
 *
 * Strict URL Resolution:
 * 1. NEVER allows relative paths like 'api/bhulekh/...' that resolve wrongly to '/land-registry/api/...'.
 * 2. NEVER routes to 'http://localhost:5000' when running on a deployed production host.
 * 3. Fetch interceptor ONLY handles internal BhumiChain '/api/*' routes — NEVER external APIs
 *    like Overpass (/api/interpreter), Photon (/api/), India Post, BigDataCloud, or Open-Meteo!
 */

import LocalRegistryEngine from "../services/localRegistryEngine";
import {
  OVERPASS_MIRRORS,
  OVERPASS_TIMEOUT_MS,
  OVERPASS_HEADERS,
} from "../services/liveLocationFetcher";

export { OVERPASS_MIRRORS, OVERPASS_TIMEOUT_MS, OVERPASS_HEADERS };

export const isStaticProduction = () => {
  if (typeof window === "undefined" || !window.location) return false;
  const host = window.location.hostname.toLowerCase();
  return (
    host.includes("onrender.com") ||
    host.includes("github.io") ||
    host.includes("vercel.app") ||
    host.includes("netlify.app")
  );
};

/**
 * Checks strictly whether a fetch URL targets BhumiChain's own backend API,
 * ensuring third-party APIs (e.g. photon.komoot.io/api, overpass.../api/interpreter) pass straight through.
 */
const isInternalBhumiApiCall = (urlStr) => {
  if (!urlStr || typeof urlStr !== "string") return false;
  const trimmed = urlStr.trim();

  // Relative internal API paths
  if (
    trimmed.startsWith("/api/") ||
    trimmed.startsWith("api/") ||
    trimmed.startsWith("./api/") ||
    trimmed.startsWith("/land-registry/api/")
  ) {
    return true;
  }

  // Absolute URLs: must match localhost backend or current site origin
  try {
    const origin = typeof window !== "undefined" && window.location ? window.location.origin : "";
    const parsed = new URL(trimmed, origin || "http://localhost:5000");
    // Explicitly never intercept external Overpass mirrors or third-party public APIs
    if (OVERPASS_MIRRORS.some((m) => trimmed.startsWith(m))) {
      return false;
    }
    const isSameOrigin = origin && parsed.origin === origin;
    const isLocalBackend =
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") &&
      (parsed.port === "5000" || parsed.port === "3000" || parsed.port === "5173");

    if (!isSameOrigin && !isLocalBackend) {
      return false; // External third-party API -> NEVER intercept!
    }

    return parsed.pathname.startsWith("/api/") || parsed.pathname.startsWith("/land-registry/api/");
  } catch (e) {
    console.warn("[apiConfig] Invalid URL passed to fetch:", urlStr, e.message);
    return false;
  }
};

// Install Global Fetch Interceptor in browser for internal BhumiChain /api/* routes
if (typeof window !== "undefined" && !window.__bhumichain_fetch_v2__) {
  window.__bhumichain_fetch_v2__ = true;
  const originalFetch = window.fetch.bind(window);

  window.fetch = async function (input, init = {}) {
    const urlStr = typeof input === "string" ? input : input instanceof Request ? input.url : "";
    const isInternalApi = isInternalBhumiApiCall(urlStr);

    // On static hosts (like Render static site) where /api/* has no live Express backend,
    // handle internal API calls cleanly via LocalRegistryEngine (which calls real CORS-safe external APIs).
    if (isInternalApi && isStaticProduction()) {
      try {
        const result = await LocalRegistryEngine.handleRequest(urlStr, init);
        return new Response(JSON.stringify(result), {
          status: 200,
          statusText: "OK",
          headers: { "Content-Type": "application/json; charset=utf-8" },
        });
      } catch (err) {
        console.warn("[LocalRegistryEngine Intercept Error]", err);
      }
    }

    // Normal network fetch (always used for external APIs and local dev server)
    try {
      const response = await originalFetch(input, init);
      if (isInternalApi && (!response.ok || response.status === 404)) {
        const fallbackResult = await LocalRegistryEngine.handleRequest(urlStr, init);
        return new Response(JSON.stringify(fallbackResult), {
          status: 200,
          statusText: "OK",
          headers: { "Content-Type": "application/json; charset=utf-8" },
        });
      }
      return response;
    } catch (networkErr) {
      if (isInternalApi) {
        const fallbackResult = await LocalRegistryEngine.handleRequest(urlStr, init);
        return new Response(JSON.stringify(fallbackResult), {
          status: 200,
          statusText: "OK",
          headers: { "Content-Type": "application/json; charset=utf-8" },
        });
      }
      throw networkErr;
    }
  };
}

export const getApiUrl = (endpoint = "") => {
  const cleanEndpoint = String(endpoint).trim().replace(/^\/?api\//, "").replace(/^\//, "");

  // 1. Explicit VITE_API_URL override (only use if non-empty, and ignore localhost when deployed remotely)
  const envUrl = import.meta.env?.VITE_API_URL?.trim();
  if (envUrl) {
    const isEnvLocal = envUrl.includes("localhost") || envUrl.includes("127.0.0.1");
    const isBrowserRemote =
      typeof window !== "undefined" &&
      window.location &&
      window.location.hostname !== "localhost" &&
      window.location.hostname !== "127.0.0.1";

    if (!(isEnvLocal && isBrowserRemote)) {
      return `${envUrl.replace(/\/$/, "")}/api/${cleanEndpoint}`;
    }
  }

  // 2. Browser Window Origin Resolution
  if (typeof window !== "undefined" && window.location) {
    const origin = window.location.origin;
    if (
      origin.includes(":3000") ||
      origin.includes(":5173") ||
      ((window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1") &&
        window.location.port !== "5000")
    ) {
      return `http://localhost:5000/api/${cleanEndpoint}`;
    }
    return `${origin}/api/${cleanEndpoint}`;
  }

  return `http://localhost:5000/api/${cleanEndpoint}`;
};

export const getApiBaseUrl = () => {
  const envUrl = import.meta.env?.VITE_API_URL?.trim();
  if (envUrl) {
    const isEnvLocal = envUrl.includes("localhost") || envUrl.includes("127.0.0.1");
    const isBrowserRemote =
      typeof window !== "undefined" &&
      window.location &&
      window.location.hostname !== "localhost" &&
      window.location.hostname !== "127.0.0.1";
    if (!(isEnvLocal && isBrowserRemote)) {
      return envUrl.replace(/\/$/, "");
    }
  }

  if (typeof window !== "undefined" && window.location) {
    const origin = window.location.origin;
    if (
      origin.includes(":3000") ||
      origin.includes(":5173") ||
      ((window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1") &&
        window.location.port !== "5000")
    ) {
      return "http://localhost:5000";
    }
    return origin.replace(/\/$/, "");
  }
  return "http://localhost:5000";
};

export const API_BASE_URL = getApiBaseUrl();
export default getApiUrl;
