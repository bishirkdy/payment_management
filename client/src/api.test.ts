import { describe, expect, it } from 'vitest';
import { parseApiResponse } from './api';

describe('API response errors', () => {
  it('reports an empty proxy response with the HTTP status', async () => {
    await expect(parseApiResponse(new Response('', { status: 503 }))).rejects.toThrow('HTTP 503');
  });
  it('preserves a JSON API error instead of showing a JSON parse exception', async () => {
    const response = new Response(JSON.stringify({ error: { message: 'API unavailable on port 4000' } }), { status: 503 });
    await expect(parseApiResponse(response)).rejects.toThrow('API unavailable on port 4000');
  });
  it('rejects an HTML response when a proxy points at the wrong service', async () => {
    await expect(parseApiResponse(new Response('<html>not an API</html>'))).rejects.toThrow('invalid response');
  });
});
