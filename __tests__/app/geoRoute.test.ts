import { describe, it, expect } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/geo/route';

const ask = async (headers: Record<string, string>) => (await GET(new NextRequest('http://localhost/api/geo', { headers }))).json();

describe('/api/geo', () => {
  it('gives the country the host detected, and nothing otherwise', async () => {
    expect(await ask({ 'x-vercel-ip-country': 'IN' })).toEqual({ country: 'IN' });
    expect(await ask({})).toEqual({ country: '' });
    expect(await ask({ 'x-vercel-ip-country': '<script>' })).toEqual({ country: '' });
  });
});
