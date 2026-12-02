/** Pruebas de la capa de red: CIDR, IP del cliente, rangos publicados y DNS inverso. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cidrContains, maskIp, parseCidr, parseIp, sameIp } from '../src/net/cidr.ts';
import { normalizeIp, resolveClientIp } from '../src/net/clientIp.ts';
import { IpRangeRegistry } from '../src/net/ipRanges.ts';
import { verifyFcrDns } from '../src/net/dns.ts';
import type { DnsResolver } from '../src/net/dns.ts';

test('CIDR IPv4: dentro y fuera del rango', () => {
  const c = parseCidr('132.196.86.0/24')!;
  assert.ok(cidrContains(c, '132.196.86.200'));
  assert.ok(!cidrContains(c, '132.196.87.1'));
});

test('CIDR /25 respeta el límite exacto del prefijo', () => {
  const c = parseCidr('172.182.202.0/25')!;
  assert.ok(cidrContains(c, '172.182.202.127'));
  assert.ok(!cidrContains(c, '172.182.202.128'));
});

test('CIDR IPv6', () => {
  const c = parseCidr('2001:db8::/32')!;
  assert.ok(cidrContains(c, '2001:db8:abcd::1'));
  assert.ok(!cidrContains(c, '2001:db9::1'));
});

test('TRAMPA: una IPv4 entregada como ::ffff:a.b.c.d debe seguir coincidiendo con el rango IPv4', () => {
  const c = parseCidr('203.0.113.0/24')!;
  assert.ok(cidrContains(c, '::ffff:203.0.113.5'));
  assert.equal(normalizeIp('::ffff:203.0.113.5'), '203.0.113.5');
});

test('una IPv4 nunca coincide con un rango IPv6 (ni al revés)', () => {
  assert.ok(!cidrContains(parseCidr('::/0')!, '1.2.3.4'));
  assert.ok(!cidrContains(parseCidr('0.0.0.0/0')!, '2001:db8::1'));
});

test('entradas inválidas se rechazan', () => {
  assert.equal(parseIp('no-es-una-ip'), null);
  assert.equal(parseCidr('1.2.3.4/99'), null);
  assert.equal(parseCidr('basura/24'), null);
});

test('sameIp compara formas distintas de la misma IPv6', () => {
  assert.ok(sameIp('2001:db8::1', '2001:0db8:0000:0000:0000:0000:0000:0001'));
});

test('maskIp oculta el último octeto / el final de IPv6', () => {
  assert.equal(maskIp('203.0.113.77'), '203.0.113.0');
  assert.equal(maskIp('2001:db8:1:2:3:4:5:6'), '2001:db8:1::');
});

// ---- IP del cliente ----------------------------------------------------------------------------------
test('sin proxies de confianza, X-Forwarded-For se IGNORA (un atacante puede escribir lo que quiera)', () => {
  const ip = resolveClientIp('198.51.100.9', { 'x-forwarded-for': '203.0.113.5' }, { trustedProxyHops: 0, labMode: false });
  assert.equal(ip, '198.51.100.9');
});

test('con 1 proxy de confianza se toma la IP que ÉL añadió (la última), no la que escribió el cliente', () => {
  const ip = resolveClientIp('10.0.0.2', { 'x-forwarded-for': '1.1.1.1, 203.0.113.5' }, { trustedProxyHops: 1, labMode: false });
  assert.equal(ip, '203.0.113.5'); // 1.1.1.1 es lo que el cliente inventó
});

test('X-Lab-Client-IP solo funciona en modo laboratorio Y desde loopback', () => {
  const h = { 'x-lab-client-ip': '203.0.113.9' };
  assert.equal(resolveClientIp('127.0.0.1', h, { trustedProxyHops: 0, labMode: true }), '203.0.113.9');
  assert.equal(resolveClientIp('127.0.0.1', h, { trustedProxyHops: 0, labMode: false }), '127.0.0.1');
  assert.equal(resolveClientIp('198.51.100.9', h, { trustedProxyHops: 0, labMode: true }), '198.51.100.9');
});

// ---- Registro de rangos ------------------------------------------------------------------------------
test('parseProviderList entiende el formato real de OpenAI/Perplexity', () => {
  const list = IpRangeRegistry.parseProviderList({ creationTime: 'x', prefixes: [{ ipv4Prefix: '132.196.86.0/24' }, { ipv6Prefix: '2001:db8::/32' }, { otro: 1 }] });
  assert.deepEqual(list, ['132.196.86.0/24', '2001:db8::/32']);
});

test('un conjunto vacío NO cuenta como "tenemos rangos" (falla hacia la desconfianza)', () => {
  const reg = new IpRangeRegistry();
  reg.add('vacio', []);
  assert.equal(reg.has('vacio'), false);
  assert.equal(reg.has('inexistente'), false);
});

// ---- DNS inverso confirmado --------------------------------------------------------------------------
const fakeDns = (reverse: Record<string, string[]>, forward: Record<string, string[]>): DnsResolver => ({
  reverse: async (ip) => reverse[ip] ?? [],
  forward: async (h) => forward[h] ?? [],
});

test('FCrDNS: PTR correcto y confirmación directa => verificado', async () => {
  const dns = fakeDns({ '66.249.66.1': ['crawl-66-249-66-1.googlebot.com'] }, { 'crawl-66-249-66-1.googlebot.com': ['66.249.66.1'] });
  assert.equal((await verifyFcrDns('66.249.66.1', ['.googlebot.com'], dns)).ok, true);
});

test('FCrDNS: un PTR FALSIFICADO (el nombre no resuelve de vuelta a la IP) se rechaza', async () => {
  const dns = fakeDns({ '203.0.113.5': ['crawl-1.googlebot.com'] }, { 'crawl-1.googlebot.com': ['66.249.66.1'] });
  const r = await verifyFcrDns('203.0.113.5', ['.googlebot.com'], dns);
  assert.equal(r.ok, false);
  assert.match(r.reason, /falsificado/);
});

test('FCrDNS: sin PTR o con dominio ajeno => no verificado', async () => {
  assert.equal((await verifyFcrDns('1.2.3.4', ['.googlebot.com'], fakeDns({}, {}))).ok, false);
  assert.equal((await verifyFcrDns('1.2.3.4', ['.googlebot.com'], fakeDns({ '1.2.3.4': ['host.malo.com'] }, {}))).ok, false);
});
