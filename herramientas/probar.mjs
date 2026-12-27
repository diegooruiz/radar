#!/usr/bin/env node
// Pruebas de las herramientas. No tocan la red ni necesitan claves reales.
//
//   node herramientas/probar.mjs            pasa las pruebas
//   node herramientas/probar.mjs --vector   imprime un caso cifrado para las
//                                           pruebas de la app (RadarFeedTests)

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { cifrar, descifrar, ahoraEnMadrid } from './comun.mjs';
import { validar } from './validar.mjs';
import { decidir, firmar } from './aviso.mjs';
import { conservar, reaccion, resumen, diaNormal } from './historial.mjs';

if (process.argv.includes('--vector')) {
  const clave = crypto.randomBytes(32);
  const texto = JSON.stringify({ hola: 'radar', acento: 'áéíóú ñ €' });
  console.log(JSON.stringify({ key: clave.toString('base64'), plain: texto, sealed: cifrar(texto, clave) }, null, 2));
  process.exit(0);
}

let pasadas = 0;
const prueba = (nombre, fn) => { fn(); pasadas += 1; console.log(`  ✓ ${nombre}`); };

const ahora = new Date('2026-09-26T10:00:00Z');
const noticia = (cambios = {}) => ({
  id: 'n1', title: 'Titular', summary: 'Qué ha pasado.', whyItMatters: 'Por qué importa.',
  assets: ['META'], effect: 'favorable', certainty: 'confirmado', importance: 2,
  publishedAt: '2026-09-25T12:00:00Z', sources: [{ name: 'Reuters', url: 'https://reuters.com/x' }],
  ...cambios,
});
const borrador = (items, extra = {}) => ({
  summary: 'Resumen.', assets: [{ id: 'META', name: 'Meta', kind: 'accion', pulse: 'Bien.' }], items, ...extra,
});

prueba('cifrar y descifrar dan lo mismo, con acentos', () => {
  const clave = crypto.randomBytes(32);
  const texto = '{"a":"ñandú €"}';
  assert.equal(descifrar(cifrar(texto, clave), clave), texto);
});

prueba('con otra clave no se abre', () => {
  const sellado = cifrar('secreto', crypto.randomBytes(32));
  assert.throws(() => descifrar(sellado, crypto.randomBytes(32)));
});

prueba('una noticia correcta pasa entera', () => {
  const { feed, avisos } = validar(borrador([noticia()]), ahora);
  assert.equal(feed.items.length, 1);
  assert.equal(avisos.length, 0);
});

prueba('sin fuentes no se publica', () => {
  const { feed } = validar(borrador([noticia({ sources: [] })]), ahora);
  assert.equal(feed.items.length, 0);
});

prueba('una fuente sin https no cuenta', () => {
  const { feed } = validar(borrador([noticia({ sources: [{ name: 'X', url: 'http://x.com' }] })]), ahora);
  assert.equal(feed.items.length, 0);
});

prueba('una inversión desconocida se cae; si no queda ninguna, la noticia también', () => {
  const { feed } = validar(borrador([noticia({ assets: ['META', 'TSLA'] }), noticia({ id: 'n2', assets: ['TSLA'] })]), ahora);
  assert.deepEqual(feed.items.map((n) => n.id), ['n1']);
  assert.deepEqual(feed.items[0].assets, ['META']);
});

prueba('valores fuera de lo permitido se descartan', () => {
  const { feed } = validar(borrador([
    noticia({ id: 'a', effect: 'buenísimo' }),
    noticia({ id: 'b', certainty: 'segurísimo' }),
    noticia({ id: 'c', importance: 5 }),
  ]), ahora);
  assert.equal(feed.items.length, 0);
});

prueba('lo que tiene más de una semana se va', () => {
  const { feed } = validar(borrador([
    noticia({ id: 'seis-dias', publishedAt: '2026-09-20T12:00:00Z' }),
    noticia({ id: 'ocho-dias', publishedAt: '2026-09-18T09:00:00Z' }),
  ]), ahora);
  assert.deepEqual(feed.items.map((n) => n.id), ['seis-dias']);
});

prueba('ids repetidos: se queda la primera', () => {
  const { feed } = validar(borrador([noticia(), noticia({ title: 'Otra' })]), ahora);
  assert.equal(feed.items.length, 1);
  assert.equal(feed.items[0].title, 'Titular');
});

prueba('las noticias salen de la más nueva a la más vieja', () => {
  const { feed } = validar(borrador([
    noticia({ id: 'vieja', publishedAt: '2026-09-20T00:00:00Z' }),
    noticia({ id: 'nueva', publishedAt: '2026-09-26T08:00:00Z' }),
  ]), ahora);
  assert.deepEqual(feed.items.map((n) => n.id), ['nueva', 'vieja']);
});

prueba('la agenda pierde lo pasado y se ordena', () => {
  const { feed } = validar(borrador([noticia()], {
    agenda: [
      { date: '2026-10-28', title: 'Fed', assets: ['META'] },
      { date: '2026-09-01', title: 'Ya pasó' },
      { date: '2026-09-26', title: 'Hoy' },
    ],
  }), ahora);
  assert.deepEqual(feed.agenda.map((e) => e.title), ['Hoy', 'Fed']);
});

prueba('la hora de la agenda se guarda solo si es válida, y ordena el día', () => {
  const { feed } = validar(borrador([noticia()], {
    agenda: [
      { date: '2026-10-28', time: '19:00', title: 'Fed' },
      { date: '2026-10-28', time: '07:30', title: 'Advantest' },
      { date: '2026-10-28', time: 'por la tarde', title: 'Sin hora' },
    ],
  }), ahora);
  assert.deepEqual(feed.agenda.map((e) => [e.title, e.time]), [['Sin hora', ''], ['Advantest', '07:30'], ['Fed', '19:00']]);
});

prueba('la hora de Madrid cambia con el horario de invierno', () => {
  assert.equal(ahoraEnMadrid(new Date('2026-09-26T21:30:00Z')).hora, 23);
  assert.equal(ahoraEnMadrid(new Date('2026-11-26T21:30:00Z')).hora, 22);
});

const config = { clave: crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey, keyId: 'ABC1234567', teamId: 'ABCDE12345' };
const aviso = { title: 'Meta', body: 'Algo pasa', urgente: false };

prueba('el tope de avisos al día se respeta', () => {
  assert.equal(decidir({ aviso, enviadosHoy: 3, hora: 12, config, maxDia: 3 }).mandar, false);
  assert.equal(decidir({ aviso, enviadosHoy: 2, hora: 12, config, maxDia: 3 }).mandar, true);
});

prueba('de noche solo lo urgente', () => {
  assert.equal(decidir({ aviso, enviadosHoy: 0, hora: 23, config, maxDia: 3 }).mandar, false);
  assert.equal(decidir({ aviso, enviadosHoy: 0, hora: 7, config, maxDia: 3 }).mandar, false);
  assert.equal(decidir({ aviso: { ...aviso, urgente: true }, enviadosHoy: 0, hora: 2, config, maxDia: 3 }).mandar, true);
});

prueba('sin claves de Apple se publica pero no se avisa', () => {
  assert.equal(decidir({ aviso, enviadosHoy: 0, hora: 12, config: null, maxDia: 3 }).mandar, false);
});

prueba('la firma para Apple se verifica con la clave pública', () => {
  const par = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const token = firmar({ ...config, clave: par.privateKey }, ahora.getTime());
  const [cabecera, datos, firma] = token.split('.');
  assert.deepEqual(JSON.parse(Buffer.from(cabecera, 'base64url')), { alg: 'ES256', kid: 'ABC1234567' });
  assert.equal(JSON.parse(Buffer.from(datos, 'base64url')).iss, 'ABCDE12345');
  assert.ok(crypto.verify('sha256', Buffer.from(`${cabecera}.${datos}`),
    { key: par.publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(firma, 'base64url')));
});

// ── Cómo puede afectar ──────────────────────────────────────────────────────

const impacto = (cambios = {}) => ({
  basis: 'historial', tag: '±7,4 %', text: 'Media de sus últimos 8 resultados.',
  sources: [{ name: 'Yahoo Finance', url: 'https://finance.yahoo.com/quote/META/history/' }], ...cambios,
});

prueba('un impacto con base, cifra y fuente pasa', () => {
  const { feed } = validar(borrador([noticia({ impact: [impacto()] })]), ahora);
  assert.equal(feed.items[0].impact.length, 1);
});

prueba('un impacto sin fuente, sin base conocida o sin cifra se cae (la noticia no)', () => {
  const { feed, avisos } = validar(borrador([noticia({ impact: [
    impacto({ sources: [] }), impacto({ basis: 'intuicion' }), impacto({ tag: '' }),
  ] })]), ahora);
  assert.equal(feed.items.length, 1);
  assert.equal(feed.items[0].impact.length, 0);
  assert.equal(avisos.length, 3);
});

prueba('la reacción del mercado necesita cifra y frase', () => {
  const { feed } = validar(borrador([
    noticia({ id: 'a', reaction: { tag: '−15 %', text: 'Cayó un 15 % ese día.' } }),
    noticia({ id: 'b', reaction: { tag: '−15 %' } }),
  ]), ahora);
  assert.deepEqual(feed.items.find((n) => n.id === 'a').reaction, { tag: '−15 %', text: 'Cayó un 15 % ese día.' });
  assert.equal(feed.items.find((n) => n.id === 'b').reaction, undefined);
});

prueba('las fechas de la agenda también llevan impacto y fuentes', () => {
  const { feed } = validar(borrador([noticia()], {
    agenda: [{ date: '2026-10-21', title: 'Meta presenta resultados', impact: [impacto()],
               sources: [{ name: 'Meta', url: 'https://investor.atmeta.com' }] }],
  }), ahora);
  assert.equal(feed.agenda[0].impact.length, 1);
  assert.equal(feed.agenda[0].sources.length, 1);
});

// ── Historial ───────────────────────────────────────────────────────────────

const barras = [
  { fecha: '2026-07-28', cierre: 100 }, { fecha: '2026-07-29', cierre: 100 },
  { fecha: '2026-07-30', cierre: 110 }, { fecha: '2026-07-31', cierre: 99 },
];

prueba('resultados tras el cierre: cuenta el día siguiente', () => {
  assert.deepEqual(reaccion(barras, '2026-07-29', 'despues'), { fecha: '2026-07-29', dia: '2026-07-30', movimiento: 10 });
});

prueba('resultados antes de abrir: cuenta ese mismo día', () => {
  assert.deepEqual(reaccion(barras, '2026-07-31', 'antes'), { fecha: '2026-07-31', dia: '2026-07-31', movimiento: -10 });
});

prueba('un evento en fin de semana reacciona la siguiente sesión', () => {
  const b = [{ fecha: '2026-10-16', cierre: 100 }, { fecha: '2026-10-19', cierre: 95 }];
  assert.equal(reaccion(b, '2026-10-17', 'antes').dia, '2026-10-19');
  assert.equal(reaccion(b, '2026-10-17', 'antes').movimiento, -5);
});

prueba('sin día anterior o sin días después, no hay reacción', () => {
  assert.equal(reaccion(barras, '2026-07-28', 'antes'), null);
  assert.equal(reaccion(barras, '2026-07-31', 'despues'), null);
});

prueba('el resumen cuenta subidas, bajadas y la media sin signo', () => {
  assert.deepEqual(resumen([{ movimiento: 10 }, { movimiento: -10 }, { movimiento: 4 }]),
    { veces: 3, mediaAbsoluta: 8, subidas: 2, bajadas: 1, mayorSubida: 10, mayorBajada: -10 });
});

prueba('el día normal es la media de los movimientos diarios sin signo', () => {
  const b = Array.from({ length: 21 }, (_, i) => ({ fecha: `d${i}`, cierre: i % 2 ? 102 : 100 }));
  assert.equal(diaNormal(b, 20), 2);
});

prueba('sin precios de una inversión, se conserva su historial anterior', () => {
  const nuevo = { resultados: { SHOP: 'nuevo' }, fed: {}, diaNormal: { SHOP: 3 } };
  const antes = { resultados: { META: 'viejo', SHOP: 'viejo' }, fed: { META: 'viejo' }, diaNormal: { META: 2, SHOP: 1 } };
  assert.deepEqual(conservar(nuevo, antes, ['META']),
    { resultados: { SHOP: 'nuevo', META: 'viejo' }, fed: { META: 'viejo' }, diaNormal: { SHOP: 3, META: 2 } });
  assert.deepEqual(conservar({ resultados: {}, fed: {}, diaNormal: {} }, null, ['META']), { resultados: {}, fed: {}, diaNormal: {} });
});

console.log(`\n${pasadas} pruebas pasadas.`);
