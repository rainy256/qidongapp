// Releases are verified and published atomically to our static distribution.
// Never forward app credentials or derive a fetch/download origin from request data.
export const UPDATE_ORIGIN = 'https://updates.apexdaishi.xyz';
const GITHUB_RELEASES = 'https://github.com/rainy256/qidongapp/releases/download';
const MAX_MANIFEST_BYTES = 4096;

export function versionCode(tag) {
  if (typeof tag !== 'string' || tag.length > 13) return null;
  const m = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(tag);
  if (!m || m[0] !== tag) return null;
  const [a, b, c] = m.slice(1).map(Number);
  return a <= 2000 && b <= 999 && c <= 999 ? a * 1_000_000 + b * 1000 + c : null;
}

export class ReleaseError extends Error {
  constructor(reason, status = null) { super(reason); this.status = status; }
}

async function readManifest(response) {
  if (!response.body || Number(response.headers.get('content-length')) > MAX_MANIFEST_BYTES) {
    await response.body?.cancel();
    throw new ReleaseError('release_response');
  }
  const reader = response.body.getReader();
  const bytes = new Uint8Array(MAX_MANIFEST_BYTES);
  let size = 0;
  try {
    while (true) {
      const {value, done} = await reader.read();
      if (done) break;
      if (size + value.byteLength > bytes.length) {
        await reader.cancel();
        throw new ReleaseError('release_response');
      }
      bytes.set(value, size);
      size += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  try { return JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes.subarray(0, size))); }
  catch { throw new ReleaseError('release_response'); }
}

export async function latestVersion({mirror = false, fetcher = globalThis.fetch} = {}) {
  const signal = AbortSignal.timeout(5000);
  let manifest;
  try {
    const response = await fetcher(UPDATE_ORIGIN + '/latest.json', {
      headers: {Accept: 'application/json'}, signal, redirect: 'manual',
    });
    // A missing/truncated manifest is an outage, not a claim that no release exists.
    if (response.status !== 200) {
      await response.body?.cancel();
      throw new ReleaseError('release_http', response.status);
    }
    manifest = await readManifest(response);
  } catch (e) {
    if (e instanceof ReleaseError) throw e;
    if (signal.aborted || e?.name === 'TimeoutError' || e?.name === 'AbortError') throw new ReleaseError('release_timeout');
    throw new ReleaseError('release_network');
  }
  const version = manifest?.version;
  const code = versionCode(version);
  if (manifest?.schema !== 1 || code === null || code < 1 || version.startsWith('v') ||
      manifest.versionCode !== code || typeof manifest.sha256 !== 'string' ||
      manifest.sha256.length !== 64 || !/^[a-f0-9]{64}$/.test(manifest.sha256) ||
      !Number.isSafeInteger(manifest.size) || manifest.size < 1) {
    throw new ReleaseError('release_response');
  }
  // v0.2.2 and older hard-code the GitHub prefix. Only the explicit new protocol gets our origin.
  const prefix = mirror ? UPDATE_ORIGIN + '/releases' : GITHUB_RELEASES;
  return {available: true, version, versionCode: code, url: prefix + '/v' + version + '/qidongapp.apk'};
}
