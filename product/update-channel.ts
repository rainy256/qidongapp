import { apiRequest } from './types';

const MIRROR = 'https://updates.apexdaishi.xyz/releases';
const ARCHIVE = 'https://github.com/rainy256/qidongapp/releases/download';
export const UPDATE_API = '/api/version?source=mirror';
export const UPDATE_THROTTLE = 12 * 60 * 60 * 1000;
export const UPDATE_RETRY = 30 * 60 * 1000;
export type Release = { available: true; version: string; versionCode: number; url: string };
type VersionInfo = Release | { available: false };

export function codeOf(version: string) {
  const parts = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(version);
  if (!parts) return null;
  const [major, minor, patch] = parts.slice(1).map(Number);
  return major <= 2000 && minor <= 999 && patch <= 999 ? major * 1000000 + minor * 1000 + patch : null;
}

export function validatedRelease(value: unknown): VersionInfo {
  const r = value as Partial<Release> & {available?: boolean};
  if ((value as {available?: boolean} | null)?.available === false) return {available:false};
  if (r?.available === true && typeof r.version === 'string' && Number.isSafeInteger(r.versionCode) &&
      typeof r.url === 'string' && codeOf(r.version) === r.versionCode) {
    const asset = '/v' + r.version + '/qidongapp.apk';
    // Exact URLs only, including the path and matching version. Keep the GitHub
    // archive for a rolled-back/older Worker; do not trust arbitrary mirrors.
    if (r.url === MIRROR + asset || r.url === ARCHIVE + asset) return {
      available: true, version: r.version, versionCode: r.versionCode!, url: r.url,
    };
  }
  throw new SyntaxError('invalid_version_response');
}

export async function checkRelease(apiBase: string, token: string, signal?: AbortSignal) {
  return validatedRelease(await apiRequest<unknown>(apiBase, UPDATE_API, token, undefined, signal));
}
