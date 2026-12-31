import test from 'node:test';
import assert from 'node:assert/strict';
import { BUSCO_CATEGORIES, BUSCO_KINDS, BUSCO_OPERATIONS, BUSCO_REPORT_STATUSES, normalizeBuscoText, scoreBuscoMatch } from './busco-ofrezco.mjs';

test('BUSCO categories and operation types are defined', () => {
  assert.ok(BUSCO_CATEGORIES.includes('repuestos'));
  assert.deepEqual(BUSCO_KINDS, ['busco', 'ofrezco']);
  assert.ok(BUSCO_OPERATIONS.includes('intercambiar'));
});

test('normalizes accents and punctuation for matching', () => {
  assert.equal(normalizeBuscoText('Batería Suzuki-AX100!'), 'bateria suzuki ax100');
});

test('matches opposite publication kinds in same category', () => {
  const need = { kind: 'busco', category: 'repuestos', title: 'Batería Suzuki AX100', province: 'Camagüey', municipality: 'Camagüey' };
  const offer = { kind: 'ofrezco', category: 'repuestos', title: 'Vendo batería para Suzuki AX100', province: 'Camagüey', municipality: 'Camagüey' };
  assert.ok(scoreBuscoMatch(need, offer) >= 65);
});

test('does not match same kind or different category', () => {
  assert.equal(scoreBuscoMatch({ kind: 'busco', category: 'repuestos' }, { kind: 'busco', category: 'repuestos' }), 0);
  assert.equal(scoreBuscoMatch({ kind: 'busco', category: 'repuestos' }, { kind: 'ofrezco', category: 'alimentos' }), 0);
});

test('report statuses are explicitly allowlisted', () => {
  assert.deepEqual(BUSCO_REPORT_STATUSES, ['pending', 'reviewed', 'dismissed', 'action_taken']);
  assert.equal(BUSCO_REPORT_STATUSES.includes('unexpected'), false);
});
