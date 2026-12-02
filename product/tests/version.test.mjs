import {test} from 'node:test';
import assert from 'node:assert/strict';
import {versionCode, latestVersion, ReleaseError, UPDATE_ORIGIN} from '../worker/version.mjs';

const valid = {schema: 1, version: '0.2.2', versionCode: 2002, size: 3900000, sha256: '1f'.repeat(32)};
const read = (response, mirror = false) => latestVersion({mirror, fetcher: async () => response});

test('strict release semver maps to the Android build code', () => {
  assert.equal(versionCode('v0.1.0'), 1000);
  assert.ok(versionCode('v1.0.0') > versionCode('v0.999.999'));
  assert.equal(versionCode('v2000.999.999'), 2_000_999_999);
  for (const bad of ['v0.1.0-beta', '0.01.0', '0.1000.1', '2001.0.0', {}, '0.2.2\n']) assert.equal(versionCode(bad), null);
});

test('old and new APKs read the same first-party manifest, with only the old APK receiving a GitHub URL', async () => {
  for (const mirror of [false, true]) {
    let requests = 0;
    const result = await latestVersion({mirror, fetcher: async (url, init) => {
      requests++;
      assert.equal(url, UPDATE_ORIGIN + '/latest.json');
      assert.equal(init.redirect, 'manual');
      assert.deepEqual({...Object.fromEntries(new Headers(init.headers))}, {accept: 'application/json'});
      assert.ok(init.signal);
      // Never trust a URL in metadata: construct each URL from the canonical release version.
      return Response.json({...valid, url: 'https://other.invalid/payload.apk'});
    }});
    assert.equal(requests, 1);
    const base = mirror ? UPDATE_ORIGIN + '/releases' : 'https://github.com/rainy256/qidongapp/releases/download';
    assert.deepEqual(result, {available: true, version: '0.2.2', versionCode: 2002, url: base + '/v0.2.2/qidongapp.apk'});
  }
});

test('rejects incomplete, inconsistent, or non-final manifest instead of inventing a release', async () => {
  for (const m of [null, [], {}, {...valid, schema: 2}, {...valid, version: 'v0.2.2'},
    {...valid, version: '0.2.2-rc1'}, {...valid, version: '0.2.2/../3'}, {...valid, version: undefined},
    {...valid, versionCode: '2002'}, {...valid, versionCode: 2001}, {...valid, version: '0.0.0', versionCode: 0},
    {...valid, size: -1}, {...valid, size: 1.25}, {...valid, size: Number.MAX_SAFE_INTEGER + 1},
    {...valid, sha256: null}, {...valid, sha256: 'g'.repeat(64)}, {...valid, sha256: valid.sha256 + '\n'}]) {
    await assert.rejects(read(Response.json(m)), e => e instanceof ReleaseError && e.message === 'release_response');
  }
});

test('error diagnostics treat tombstones, redirects, partial and HTML responses as failed checks, never latest', async () => {
  for (const status of [206, 301, 302, 403, 404, 429, 503]) {
    await assert.rejects(read(new Response(null, {status})), e => e.message === 'release_http' && e.status === status);
  }
  for (const body of [null, '', '<html>challenge</html>', '{', new Uint8Array([0xff])]) {
    await assert.rejects(read(new Response(body)), {message: 'release_response'});
  }
  for (const [e, reason] of [[new TypeError('network'), 'release_network'], [new DOMException('deadline', 'TimeoutError'), 'release_timeout']]) {
    await assert.rejects(latestVersion({fetcher: async () => { throw e; }}), {message: reason});
  }
});

test('manifest size cap applies with and without a trustworthy Content-Length', async () => {
  await assert.rejects(read(new Response('{}', {headers: {'Content-Length': '100000'}})), {message:'release_response'});
  let cancelled = false;
  const stream = new ReadableStream({pull(c) { c.enqueue(new Uint8Array(3000)); }, cancel() { cancelled = true; }});
  await assert.rejects(read(new Response(stream)), {message:'release_response'});
  assert.equal(cancelled, true);
});
