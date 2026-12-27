import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canTransitionAppVersion,
  transitionAppVersion,
  validateInspectedArtifact,
  isSigningCertificateConsistent,
} from './apps-marketplace/domain.mjs';

const hash = 'a'.repeat(64);
const validArtifact = {
  artifactType: 'apk',
  sha256: hash,
  sizeBytes: 1024,
  packageName: 'com.example.app',
  versionCode: 1,
  versionName: '1.0.0',
  signingCertificateSha256: hash,
  minSdk: 23,
  targetSdk: 35,
};

test('only explicit lifecycle transitions are allowed', () => {
  assert.equal(canTransitionAppVersion('uploaded', 'quarantined'), true);
  assert.equal(canTransitionAppVersion('pending_manual_review', 'approved'), true);
  assert.equal(canTransitionAppVersion('uploaded', 'published'), false);
  assert.equal(canTransitionAppVersion('published', 'approved'), false);
});

test('transition records actor and timestamp without mutating source', () => {
  const original = { id: 'v1', status: 'uploaded' };
  const updated = transitionAppVersion(original, 'quarantined', { userId: 'system-scanner' });
  assert.equal(original.status, 'uploaded');
  assert.equal(updated.status, 'quarantined');
  assert.equal(updated.statusChangedBy, 'system-scanner');
  assert.ok(Number.isFinite(Date.parse(updated.statusChangedAt)));
});

test('transition rejects missing actor', () => {
  assert.throws(() => transitionAppVersion({ status: 'uploaded' }, 'quarantined', null));
});

test('transition rejects skipped approval path', () => {
  assert.throws(() => transitionAppVersion({ status: 'uploaded' }, 'published', { userId: 'admin' }));
});

test('valid APK metadata passes structural validation', () => {
  assert.deepEqual(validateInspectedArtifact(validArtifact), { valid: true, errors: [] });
});

test('AAB is accepted as an input artifact type', () => {
  assert.equal(validateInspectedArtifact({ ...validArtifact, artifactType: 'aab' }).valid, true);
});

test('invalid package, hash, version and SDK are rejected', () => {
  const result = validateInspectedArtifact({
    ...validArtifact,
    packageName: '../evil',
    sha256: 'bad',
    versionCode: 0,
    minSdk: 36,
    targetSdk: 35,
  });
  assert.equal(result.valid, false);
  assert.ok(result.errors.length >= 4);
});

test('signing certificate comparison is case insensitive and strict', () => {
  assert.equal(isSigningCertificateConsistent(hash, hash.toUpperCase()), true);
  assert.equal(isSigningCertificateConsistent(hash, 'b'.repeat(64)), false);
  assert.equal(isSigningCertificateConsistent('bad', hash), false);
});
