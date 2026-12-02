/** Pruebas de la verificación de firmas (Web Bot Auth / RFC 9421 reducido). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AllowlistKeyResolver, DEFAULT_VERIFY, NonceCache, generateBotKeyPair, jwkThumbprint, parseSignatureInput, signRequest, verifyWebBotAuth } from '../src/crypto/webBotAuth.ts';

const HOST = 'sitio.test';
const NOW = 1_700_000_000_000;
const sec = NOW / 1000;

function setup() {
  const bot = generateBotKeyPair('https://agente.test');
  const keys = new AllowlistKeyResolver({ [bot.agent]: [bot.jwk] });
  const verify = (headers: Record<string, string>, nonces = new NonceCache(), now = NOW, host = HOST) =>
    verifyWebBotAuth({ host, method: 'GET', path: '/llms.txt', headers }, keys, nonces, { ...DEFAULT_VERIFY, now });
  const sign = (o: Partial<Parameters<typeof signRequest>[1]> = {}) =>
    signRequest(bot, { host: HOST, method: 'GET', path: '/llms.txt', created: sec - 5, expires: sec + 60, ...o });
  return { bot, keys, verify, sign };
}

test('firma válida => valid', () => {
  const { verify, sign } = setup();
  assert.equal(verify(sign()).status, 'valid');
});

test('sin cabeceras de firma => absent', () => {
  assert.equal(setup().verify({}).status, 'absent');
});

test('firma hecha para OTRO host => invalid (por eso @authority es obligatorio)', () => {
  const { verify, sign } = setup();
  const r = verify(sign({ host: 'otro-sitio.test' }));
  assert.equal(r.status, 'invalid');
});

test('firma alterada (un byte de la firma cambiado) => invalid', () => {
  const { verify, sign } = setup();
  const h = sign();
  h.signature = h.signature!.replace(/:(.)/, (_, c) => `:${c === 'A' ? 'B' : 'A'}`);
  assert.equal(verify(h).status, 'invalid');
});

test('firma expirada => invalid', () => {
  const { verify, sign } = setup();
  assert.match(verify(sign({ created: sec - 600, expires: sec - 300 })).reason, /expir/);
});

test('firma con vida demasiado larga => invalid (limita el daño si se roba una)', () => {
  const { verify, sign } = setup();
  assert.match(verify(sign({ created: sec - 1, expires: sec + 86_400 })).reason, /vida/);
});

test('REPLAY: la misma petición firmada dos veces => la segunda es invalid', () => {
  const { verify, sign } = setup();
  const h = sign();
  const nonces = new NonceCache();
  assert.equal(verify(h, nonces).status, 'valid');
  const second = verify(h, nonces);
  assert.equal(second.status, 'invalid');
  assert.match(second.reason, /replay/i);
});

test('un agente que NO está en la lista de confianza => untrusted-agent (no es "válido")', () => {
  const stranger = generateBotKeyPair('https://desconocido.test');
  const { verify } = setup();
  const h = signRequest(stranger, { host: HOST, method: 'GET', path: '/', created: sec - 1, expires: sec + 60 });
  assert.equal(verify(h).status, 'untrusted-agent');
});

test('un atacante que declara el agente de otro pero firma con SU clave => no pasa', () => {
  const real = generateBotKeyPair('https://agente.test');
  const attacker = generateBotKeyPair('https://agente.test'); // mismo nombre, otra clave
  const keys = new AllowlistKeyResolver({ [real.agent]: [real.jwk] });
  const h = signRequest(attacker, { host: HOST, method: 'GET', path: '/', created: sec - 1, expires: sec + 60 });
  const r = verifyWebBotAuth({ host: HOST, method: 'GET', path: '/', headers: h }, keys, new NonceCache(), { ...DEFAULT_VERIFY, now: NOW });
  assert.notEqual(r.status, 'valid');
});

test('si se firma sin cubrir signature-agent, se rechaza', () => {
  const { bot, verify } = setup();
  const h = signRequest(bot, { host: HOST, method: 'GET', path: '/', created: sec - 1, expires: sec + 60 });
  h['signature-input'] = h['signature-input']!.replace(' "signature-agent"', '');
  assert.equal(verify(h).status, 'invalid');
});

test('parseSignatureInput extrae componentes y parámetros', () => {
  const p = parseSignatureInput('sig1=("@authority" "signature-agent");created=10;expires=20;keyid="abc";tag="web-bot-auth"')!;
  assert.deepEqual(p.components, ['@authority', 'signature-agent']);
  assert.equal(p.params.created, 10);
  assert.equal(p.params.keyid, 'abc');
});

test('la huella JWK es estable y se usa como keyid', () => {
  const { bot } = setup();
  assert.equal(jwkThumbprint(bot.jwk), bot.keyid);
});

test('una firma que NO cubre @authority se rechaza aunque sea matemáticamente válida (serviría contra cualquier sitio)', () => {
  const { verify, sign } = setup();
  const h = sign({ components: ['signature-agent'] });
  const r = verify(h);
  assert.equal(r.status, 'invalid');
  assert.match(r.reason, /@authority/);
  // ...y la misma firma sería aceptada en OTRO host si no existiera esta regla:
  assert.equal(verify(h, new NonceCache(), NOW, 'otro-sitio.test').status, 'invalid');
});
