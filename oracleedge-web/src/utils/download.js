export const ORACLE_EDGE_VERSION = '1.3.2';
export const ORACLE_EDGE_SITE_URL = 'https://flores-studio.tekao.fr/oracleedge';
export const ORACLE_EDGE_RELEASES_URL = 'https://github.com/shoxcx/oracle-edge/releases/latest';
export const ORACLE_EDGE_LOGO_URL = `${import.meta.env.BASE_URL}logo.png`;

export async function triggerOracleEdgeDownload(e) {
  if (e) e.preventDefault();
  try {
    const res = await fetch('https://api.github.com/repos/shoxcx/oracle-edge/releases/latest');
    const data = await res.json();
    const assets = Array.isArray(data?.assets) ? data.assets : [];
    const setupAsset =
      assets.find(
        (a) => a.name.toLowerCase().endsWith('.exe') && a.name.toLowerCase().includes('setup')
      ) || assets.find((a) => a.name.toLowerCase().endsWith('.exe'));

    if (setupAsset?.browser_download_url) {
      window.location.href = setupAsset.browser_download_url;
    } else {
      window.open(ORACLE_EDGE_RELEASES_URL, '_blank', 'noopener,noreferrer');
    }
  } catch {
    window.open(ORACLE_EDGE_RELEASES_URL, '_blank', 'noopener,noreferrer');
  }
}
