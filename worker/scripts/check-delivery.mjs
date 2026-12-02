const [endpoint = 'https://analytics.indigo.spot', origin = 'https://polplay.app'] = process.argv.slice(2);

const [health, preflight] = await Promise.all([
  fetch(new URL('/health', endpoint), { signal: AbortSignal.timeout(10_000) }),
  fetch(new URL('/v1/events', endpoint), {
    method: 'OPTIONS',
    headers: {
      Origin: origin,
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'content-type',
    },
    signal: AbortSignal.timeout(10_000),
  }),
]);

const allows = (name, value) => (preflight.headers.get(name) ?? '')
  .toLowerCase().split(',').some(entry => entry.trim() === value);
if (!health.ok) throw new Error('Health check returned HTTP ' + health.status);
if (!preflight.ok || preflight.headers.get('access-control-allow-origin') !== origin
  || !allows('access-control-allow-methods', 'post')
  || !allows('access-control-allow-headers', 'content-type')) {
  throw new Error('Analytics preflight failed for ' + origin + ' (HTTP ' + preflight.status + ')');
}
console.log('Analytics health and browser preflight passed for ' + origin);
