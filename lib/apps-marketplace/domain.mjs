export const APP_ARTIFACT_TYPES = Object.freeze(['apk', 'aab']);

export const APP_VERSION_STATUSES = Object.freeze([
  'draft',
  'uploaded',
  'quarantined',
  'scanning',
  'scan_passed',
  'scan_review',
  'scan_blocked',
  'pending_manual_review',
  'approved',
  'rejected',
  'published',
  'suspended',
  'withdrawn',
]);

const TRANSITIONS = Object.freeze({
  draft: ['uploaded'],
  uploaded: ['quarantined'],
  quarantined: ['scanning'],
  scanning: ['scan_passed', 'scan_review', 'scan_blocked'],
  scan_passed: ['pending_manual_review'],
  scan_review: ['pending_manual_review', 'scan_blocked'],
  scan_blocked: ['rejected'],
  pending_manual_review: ['approved', 'rejected'],
  approved: ['published', 'suspended'],
  rejected: [],
  published: ['suspended', 'withdrawn'],
  suspended: ['pending_manual_review', 'withdrawn'],
  withdrawn: [],
});

const PACKAGE_NAME = /^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/;
const SHA256 = /^[a-f0-9]{64}$/i;

export function canTransitionAppVersion(from, to) {
  return Boolean(TRANSITIONS[from]?.includes(to));
}

export function transitionAppVersion(version, nextStatus, actor) {
  if (!version || typeof version !== 'object') {
    throw new TypeError('Se requiere una versión válida.');
  }
  if (!APP_VERSION_STATUSES.includes(version.status)) {
    throw new TypeError('Estado actual de versión desconocido.');
  }
  if (!canTransitionAppVersion(version.status, nextStatus)) {
    throw new Error(`Transición no permitida: ${version.status} -> ${nextStatus}`);
  }
  if (!actor || typeof actor.userId !== 'string' || !actor.userId.trim()) {
    throw new TypeError('Se requiere identificar al actor de la transición.');
  }

  const now = new Date().toISOString();
  return {
    ...version,
    status: nextStatus,
    updatedAt: now,
    statusChangedAt: now,
    statusChangedBy: actor.userId,
  };
}

export function validateInspectedArtifact(metadata) {
  const errors = [];
  if (!metadata || typeof metadata !== 'object') {
    return { valid: false, errors: ['Metadatos ausentes.'] };
  }

  if (!APP_ARTIFACT_TYPES.includes(metadata.artifactType)) {
    errors.push('Formato de artefacto no admitido.');
  }
  if (typeof metadata.sha256 !== 'string' || !SHA256.test(metadata.sha256)) {
    errors.push('SHA-256 inválido.');
  }
  if (!Number.isSafeInteger(metadata.sizeBytes) || metadata.sizeBytes <= 0) {
    errors.push('Tamaño de archivo inválido.');
  }
  if (typeof metadata.packageName !== 'string' || !PACKAGE_NAME.test(metadata.packageName)) {
    errors.push('Nombre de paquete Android inválido.');
  }
  if (!Number.isSafeInteger(metadata.versionCode) || metadata.versionCode <= 0) {
    errors.push('versionCode debe ser un entero positivo.');
  }
  if (typeof metadata.versionName !== 'string' || !metadata.versionName.trim() || metadata.versionName.length > 100) {
    errors.push('versionName inválido.');
  }
  if (typeof metadata.signingCertificateSha256 !== 'string' || !SHA256.test(metadata.signingCertificateSha256)) {
    errors.push('Huella del certificado de firma inválida.');
  }
  if (!Number.isSafeInteger(metadata.minSdk) || metadata.minSdk < 1) {
    errors.push('minSdk inválido.');
  }
  if (!Number.isSafeInteger(metadata.targetSdk) || metadata.targetSdk < 1) {
    errors.push('targetSdk inválido.');
  }
  if (metadata.minSdk > metadata.targetSdk) {
    errors.push('minSdk no puede superar targetSdk.');
  }

  return { valid: errors.length === 0, errors };
}

export function isSigningCertificateConsistent(pinnedCertificateSha256, candidateCertificateSha256) {
  if (typeof pinnedCertificateSha256 !== 'string' || !SHA256.test(pinnedCertificateSha256)) return false;
  if (typeof candidateCertificateSha256 !== 'string' || !SHA256.test(candidateCertificateSha256)) return false;
  return pinnedCertificateSha256.toLowerCase() === candidateCertificateSha256.toLowerCase();
}
