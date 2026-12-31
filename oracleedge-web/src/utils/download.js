import { useEffect, useState } from 'react';

export const ORACLE_EDGE_VERSION = '1.3.3';
export const ORACLE_EDGE_SITE_URL = 'https://flores-studio.tekao.fr/oracleedge';
export const ORACLE_EDGE_LOGO_URL = `${import.meta.env.BASE_URL}logo.png`;

export const ORACLE_EDGE_FALLBACK_RELEASE = {
  version: ORACLE_EDGE_VERSION,
  filename: `Oracle-Edge-Setup-${ORACLE_EDGE_VERSION}.exe`,
  url: `https://github.com/shoxcx/oracle-edge/releases/download/v${ORACLE_EDGE_VERSION}/Oracle-Edge-Setup-${ORACLE_EDGE_VERSION}.exe`,
};

const CACHE_KEY = 'oracle_edge_latest_release_v1';
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 min

let memoryCache = null;
let inflightPromise = null;

function readSessionCache() {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.url === 'string' &&
      parsed.url.toLowerCase().endsWith('.exe') &&
      Date.now() - Number(parsed.cachedAt || 0) < CACHE_TTL_MS
    ) {
      return {
        version: parsed.version || ORACLE_EDGE_VERSION,
        filename: parsed.filename || ORACLE_EDGE_FALLBACK_RELEASE.filename,
        url: parsed.url,
      };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeSessionCache(release) {
  try {
    sessionStorage.setItem(
      CACHE_KEY,
      JSON.stringify({ ...release, cachedAt: Date.now() })
    );
  } catch {
    // ignore storage errors
  }
}

function extractExeRelease(data) {
  if (!data || !Array.isArray(data.assets)) return null;
  const setupAsset =
    data.assets.find(
      (a) =>
        typeof a?.name === 'string' &&
        a.name.toLowerCase().endsWith('.exe') &&
        a.name.toLowerCase().includes('setup') &&
        typeof a.browser_download_url === 'string'
    ) ||
    data.assets.find(
      (a) =>
        typeof a?.name === 'string' &&
        a.name.toLowerCase().endsWith('.exe') &&
        typeof a.browser_download_url === 'string'
    );

  if (!setupAsset) return null;

  const rawTag = typeof data.tag_name === 'string' ? data.tag_name.replace(/^v/i, '') : '';
  return {
    version: rawTag || ORACLE_EDGE_VERSION,
    filename: setupAsset.name,
    url: setupAsset.browser_download_url,
  };
}

export function getCachedOracleEdgeRelease() {
  if (memoryCache) return memoryCache;
  const stored = readSessionCache();
  if (stored) {
    memoryCache = stored;
    return stored;
  }
  return ORACLE_EDGE_FALLBACK_RELEASE;
}

export async function resolveLatestOracleEdgeRelease() {
  if (memoryCache) return memoryCache;
  const stored = readSessionCache();
  if (stored) {
    memoryCache = stored;
    return stored;
  }
  if (inflightPromise) return inflightPromise;

  inflightPromise = (async () => {
    try {
      const res = await fetch(
        'https://api.github.com/repos/shoxcx/oracle-edge/releases/latest',
        { headers: { Accept: 'application/vnd.github+json' } }
      );
      if (res.ok) {
        const parsed = extractExeRelease(await res.json());
        if (parsed) {
          memoryCache = parsed;
          writeSessionCache(parsed);
          return parsed;
        }
      }

      const listRes = await fetch(
        'https://api.github.com/repos/shoxcx/oracle-edge/releases?per_page=5',
        { headers: { Accept: 'application/vnd.github+json' } }
      );
      if (listRes.ok) {
        const list = await listRes.json();
        if (Array.isArray(list)) {
          for (const rel of list) {
            if (rel?.draft) continue;
            const parsed = extractExeRelease(rel);
            if (parsed) {
              memoryCache = parsed;
              writeSessionCache(parsed);
              return parsed;
            }
          }
        }
      }
    } catch {
      // Fallback direct .exe URL used below (never redirects to GitHub webpage)
    } finally {
      inflightPromise = null;
    }

    return ORACLE_EDGE_FALLBACK_RELEASE;
  })();

  return inflightPromise;
}

export function useOracleEdgeRelease() {
  const [release, setRelease] = useState(() => getCachedOracleEdgeRelease());

  useEffect(() => {
    let cancelled = false;
    resolveLatestOracleEdgeRelease().then((latest) => {
      if (!cancelled && latest?.url) {
        setRelease(latest);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return release;
}

export function triggerDirectExeDownload(url, filename) {
  const link = document.createElement('a');
  link.href = url;
  if (filename) link.download = filename;
  link.rel = 'noopener noreferrer';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export async function triggerOracleEdgeDownload(e) {
  if (e) e.preventDefault();
  const cached = getCachedOracleEdgeRelease();
  if (memoryCache) {
    triggerDirectExeDownload(cached.url, cached.filename);
    return;
  }
  const latest = await resolveLatestOracleEdgeRelease();
  triggerDirectExeDownload(latest.url, latest.filename);
}
