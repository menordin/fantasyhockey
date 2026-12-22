// What the site is served by: scripts/serve.py (has the /api/espn proxy) or a plain static host such as GitHub Pages.

export async function fetchVersion() {
  const r = await fetch('version.json', { cache: 'no-cache' });
  if (r.ok) return r.json();
  if (r.status === 404) return {};      // static host without a version file
  throw new Error(`version.json: ${r.status}`);
}

let known = null;   // true / false once detected
export const hasProxy = () => known;

// ESPN login cookies may only be sent to a server that says it has the proxy, never to a static host.
export async function detectProxy() {
  if (known === null) {
    try { known = (await fetchVersion()).proxy === true; } catch { return false; }   // unsure: don't send, ask again next time
  }
  return known;
}
