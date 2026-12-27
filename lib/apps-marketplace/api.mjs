import { NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';

const CATEGORIES = [
  'games', 'education', 'productivity', 'finance', 'business',
  'tools', 'communication', 'entertainment', 'ai', 'personalization', 'other',
];
const PACKAGE_NAME = /^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/;
let indexPromise;

function response(data, status = 200, headers = {}) {
  return NextResponse.json(data, { status, headers });
}

async function ensureIndexes(db) {
  if (!indexPromise) {
    indexPromise = Promise.all([
      db.collection('app_developers').createIndex({ userId: 1 }, { unique: true, name: 'app_developer_user_unique' }),
      db.collection('app_developers').createIndex({ status: 1, createdAt: -1 }, { name: 'app_developer_review_queue' }),
      db.collection('app_marketplace_apps').createIndex({ slug: 1 }, { unique: true, name: 'app_marketplace_slug_unique' }),
      db.collection('app_marketplace_apps').createIndex({ packageName: 1 }, { unique: true, name: 'app_marketplace_package_unique' }),
      db.collection('app_marketplace_apps').createIndex({ status: 1, category: 1, updatedAt: -1 }, { name: 'app_marketplace_public_catalog' }),
      db.collection('app_marketplace_audit').createIndex({ resourceType: 1, resourceId: 1, createdAt: -1 }, { name: 'app_marketplace_audit_resource' }),
    ]).catch((error) => {
      indexPromise = null;
      throw error;
    });
  }
  await indexPromise;
}

async function readJson(request, maxBytes = 32768) {
  const length = Number(request.headers.get('content-length') || 0);
  if (length > maxBytes) return { error: response({ error: 'La solicitud supera el tamaño permitido.' }, 413) };
  if (!request.body) return { error: response({ error: 'El cuerpo está vacío.' }, 400) };
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return { error: response({ error: 'La solicitud supera el tamaño permitido.' }, 413) };
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    const body = JSON.parse(new TextDecoder().decode(bytes));
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return { error: response({ error: 'El cuerpo debe ser un objeto JSON.' }, 400) };
    }
    return { body };
  } catch {
    return { error: response({ error: 'JSON inválido.' }, 400) };
  } finally {
    try { reader.releaseLock(); } catch {}
  }
}

const developerSchema = z.object({
  displayName: z.string().trim().min(2).max(80),
  accountKind: z.enum(['individual', 'company']),
  country: z.string().trim().min(2).max(80),
  contactEmail: z.string().trim().email().max(254),
  website: z.string().trim().url().max(500).optional().or(z.literal('')),
  acceptedTerms: z.literal(true),
}).strict();

const appSchema = z.object({
  titleEs: z.string().trim().min(2).max(100),
  titleEn: z.string().trim().min(2).max(100),
  summaryEs: z.string().trim().min(10).max(180),
  summaryEn: z.string().trim().min(10).max(180),
  descriptionEs: z.string().trim().min(20).max(5000),
  descriptionEn: z.string().trim().min(20).max(5000),
  packageName: z.string().trim().regex(PACKAGE_NAME).max(255),
  category: z.enum(CATEGORIES),
  languages: z.array(z.string().trim().min(2).max(20)).min(1).max(12),
  privacyPolicyUrl: z.string().trim().url().max(500),
  supportEmail: z.string().trim().email().max(254),
  artifactType: z.enum(['apk', 'aab']),
}).strict();

function slugify(value) {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70);
}

function publicApp(app) {
  return {
    id: app.id,
    slug: app.slug,
    title: app.title,
    summary: app.summary,
    description: app.description,
    packageName: app.packageName,
    category: app.category,
    languages: app.languages,
    privacyPolicyUrl: app.privacyPolicyUrl,
    supportEmail: app.supportEmail,
    publishedVersion: app.publishedVersion || null,
    createdAt: app.createdAt,
    updatedAt: app.updatedAt,
  };
}

export async function handleAppsMarketplaceApi({ request, method, path, db, requireUser, requireAdmin, getClientIP, rateLimit }) {
  if (path[0] !== 'apps' && path[0] !== 'developer' && path[0] !== 'admin') return null;
  if (!['apps', 'developer', 'admin'].includes(path[0]) ||
      (path[0] === 'admin' && path[1] !== 'apps') ||
      (path[0] === 'developer' && path[1] !== 'profile' && path[1] !== 'apps')) return null;

  await ensureIndexes(db);
  const apps = db.collection('app_marketplace_apps');
  const developers = db.collection('app_developers');
  const audit = db.collection('app_marketplace_audit');

  // Public catalog: never return draft, pending, rejected, or suspended apps.
  if (path[0] === 'apps' && method === 'GET' && path.length === 1) {
    const query = String(new URL(request.url).searchParams.get('q') || '').trim().slice(0, 80);
    const category = String(new URL(request.url).searchParams.get('category') || '').trim();
    const filter = { status: 'published' };
    if (CATEGORIES.includes(category)) filter.category = category;
    if (query) filter.$or = [
      { 'title.es': { $regex: query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } },
      { 'title.en': { $regex: query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } },
      { packageName: { $regex: query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } },
    ];
    const list = await apps.find(filter, { projection: { _id: 0, ownerUserId: 0 } })
      .sort({ updatedAt: -1 }).limit(60).toArray();
    return response({ apps: list.map(publicApp) }, 200, { 'Cache-Control': 'public, max-age=30, stale-while-revalidate=60' });
  }

  if (path[0] === 'apps' && method === 'GET' && path.length === 2) {
    const app = await apps.findOne({ slug: path[1], status: 'published' }, { projection: { _id: 0, ownerUserId: 0 } });
    return app ? response({ app: publicApp(app) }) : response({ error: 'Aplicación no encontrada.' }, 404);
  }

  if (path[0] === 'developer' && path[1] === 'profile' && method === 'GET' && path.length === 2) {
    const { user, error } = await requireUser(request);
    if (error) return error;
    const profile = await developers.findOne({ userId: user.id }, { projection: { _id: 0 } });
    return response({ profile });
  }

  if (path[0] === 'developer' && path[1] === 'profile' && method === 'POST' && path.length === 2) {
    const { user, error } = await requireUser(request);
    if (error) return error;
    if (rateLimit) {
      const limit = await rateLimit(db, getClientIP(request), 'apps-developer-apply', 3, 3600000);
      if (!limit.allowed) return response({ error: 'Demasiadas solicitudes. Inténtalo más tarde.' }, 429, { 'Retry-After': String(limit.retryAfter) });
    }
    const parsedBody = await readJson(request);
    if (parsedBody.error) return parsedBody.error;
    const parsed = developerSchema.safeParse(parsedBody.body);
    if (!parsed.success) return response({ error: 'Revisa los datos del perfil.', details: parsed.error.flatten() }, 400);
    if (typeof user.email !== 'string' || user.email.trim().toLowerCase() !== parsed.data.contactEmail.toLowerCase()) {
      return response({ error: 'El correo de contacto debe coincidir con el correo de tu cuenta UBIK2YEMG.' }, 400);
    }
    const existing = await developers.findOne({ userId: user.id });
    if (existing) return response({ error: 'Ya existe un perfil de desarrollador.', profile: { status: existing.status } }, 409);
    const now = new Date().toISOString();
    const profile = {
      id: randomUUID(),
      userId: user.id,
      accountKind: parsed.data.accountKind,
      displayName: parsed.data.displayName,
      country: parsed.data.country,
      contactEmail: parsed.data.contactEmail.toLowerCase(),
      website: parsed.data.website || '',
      acceptedTermsAt: now,
      acceptedTermsVersion: '2026-12-27',
      verificationStatus: 'pending',
      status: 'pending_review',
      createdAt: now,
      updatedAt: now,
    };
    await developers.insertOne(profile);
    await audit.insertOne({
      id: randomUUID(), actorUserId: user.id, action: 'developer_profile_submitted',
      resourceType: 'developer', resourceId: profile.id, createdAt: now,
    });
    return response({ profile: { id: profile.id, displayName: profile.displayName, status: profile.status } }, 201);
  }

  if (path[0] === 'developer' && path[1] === 'apps' && method === 'GET' && path.length === 2) {
    const { user, error } = await requireUser(request);
    if (error) return error;
    const profile = await developers.findOne({ userId: user.id, status: 'approved' });
    if (!profile) return response({ error: 'Tu perfil de desarrollador todavía no está aprobado.' }, 403);
    const list = await apps.find({ ownerUserId: user.id }, { projection: { _id: 0 } }).sort({ createdAt: -1 }).limit(100).toArray();
    return response({ apps: list.map((app) => ({ ...app, ownerUserId: undefined })) });
  }

  if (path[0] === 'developer' && path[1] === 'apps' && method === 'POST' && path.length === 2) {
    const { user, error } = await requireUser(request);
    if (error) return error;
    const profile = await developers.findOne({ userId: user.id, status: 'approved' });
    if (!profile) return response({ error: 'Tu perfil de desarrollador todavía no está aprobado.' }, 403);
    if (rateLimit) {
      const limit = await rateLimit(db, getClientIP(request), 'apps-create', 10, 3600000);
      if (!limit.allowed) return response({ error: 'Has alcanzado el límite de registros por hora.' }, 429, { 'Retry-After': String(limit.retryAfter) });
    }
    const parsedBody = await readJson(request);
    if (parsedBody.error) return parsedBody.error;
    const parsed = appSchema.safeParse(parsedBody.body);
    if (!parsed.success) return response({ error: 'Revisa los datos de la aplicación.', details: parsed.error.flatten() }, 400);
    const packageTaken = await apps.findOne({ packageName: parsed.data.packageName });
    if (packageTaken) return response({ error: 'Este identificador de paquete ya está registrado.' }, 409);
    const baseSlug = slugify(parsed.data.titleEs) || 'app';
    let slug = baseSlug;
    if (await apps.findOne({ slug })) slug = `${baseSlug}-${randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    const app = {
      id: randomUUID(),
      ownerUserId: user.id,
      developerId: profile.id,
      slug,
      packageName: parsed.data.packageName,
      title: { es: parsed.data.titleEs, en: parsed.data.titleEn },
      summary: { es: parsed.data.summaryEs, en: parsed.data.summaryEn },
      description: { es: parsed.data.descriptionEs, en: parsed.data.descriptionEn },
      category: parsed.data.category,
      languages: parsed.data.languages,
      privacyPolicyUrl: parsed.data.privacyPolicyUrl,
      supportEmail: parsed.data.supportEmail.toLowerCase(),
      requestedArtifactType: parsed.data.artifactType,
      status: 'draft',
      createdAt: now,
      updatedAt: now,
    };
    await apps.insertOne(app);
    await audit.insertOne({
      id: randomUUID(), actorUserId: user.id, action: 'app_draft_created',
      resourceType: 'app', resourceId: app.id, createdAt: now,
    });
    return response({ app: { id: app.id, slug: app.slug, status: app.status, packageName: app.packageName } }, 201);
  }

  if (path[0] === 'admin' && path[1] === 'apps' && path[2] === 'developers' && method === 'GET' && path.length === 3) {
    const { error } = await requireAdmin(request);
    if (error) return error;
    const status = String(new URL(request.url).searchParams.get('status') || 'pending_review');
    const list = await developers.find({ status: { $in: status === 'all' ? ['pending_review', 'approved', 'rejected', 'suspended'] : [status] } }, { projection: { _id: 0 } })
      .sort({ createdAt: 1 }).limit(100).toArray();
    return response({ developers: list });
  }

  if (path[0] === 'admin' && path[1] === 'apps' && path[2] === 'developers' && path[3] && method === 'PUT' && path.length === 4) {
    const { user, error } = await requireAdmin(request);
    if (error) return error;
    const parsedBody = await readJson(request);
    if (parsedBody.error) return parsedBody.error;
    const schema = z.object({ status: z.enum(['approved', 'rejected', 'suspended']), note: z.string().trim().max(1000).optional().default('') }).strict();
    const parsed = schema.safeParse(parsedBody.body);
    if (!parsed.success) return response({ error: 'Decisión de revisión inválida.' }, 400);
    const profile = await developers.findOne({ id: path[3] });
    if (!profile) return response({ error: 'Perfil de desarrollador no encontrado.' }, 404);
    if (profile.status !== 'pending_review' && !(profile.status === 'suspended' && parsed.data.status === 'approved')) {
      return response({ error: 'El perfil no está en un estado revisable.' }, 409);
    }
    const now = new Date().toISOString();
    const updated = await developers.updateOne(
      { id: profile.id, status: profile.status },
      { $set: { status: parsed.data.status, verificationStatus: 'not_verified', accessReviewedBy: user.id, accessReviewedAt: now, reviewNote: parsed.data.note, updatedAt: now } }
    );
    if (!updated.modifiedCount) return response({ error: 'El perfil cambió durante la revisión. Recarga la cola.' }, 409);
    await audit.insertOne({
      id: randomUUID(), actorUserId: user.id, action: `developer_${parsed.data.status}`,
      resourceType: 'developer', resourceId: profile.id, note: parsed.data.note, createdAt: now,
    });
    return response({ ok: true, status: parsed.data.status });
  }

  if (path[0] === 'developer' && path[1] === 'apps' && path[2] && path[3] === 'submit' && method === 'POST' && path.length === 4) {
    const { user, error } = await requireUser(request);
    if (error) return error;
    const profile = await developers.findOne({ userId: user.id, status: 'approved' });
    if (!profile) return response({ error: 'Tu perfil de desarrollador todavía no está aprobado.' }, 403);
    const app = await apps.findOne({ id: path[2], ownerUserId: user.id });
    if (!app) return response({ error: 'Aplicación no encontrada.' }, 404);
    if (app.status !== 'draft') return response({ error: 'Solo se pueden enviar borradores a revisión.' }, 409);
    const now = new Date().toISOString();
    const updated = await apps.updateOne(
      { id: app.id, ownerUserId: user.id, status: 'draft' },
      { $set: { status: 'pending_metadata_review', submittedAt: now, updatedAt: now } }
    );
    if (!updated.modifiedCount) return response({ error: 'El borrador cambió. Actualiza la página.' }, 409);
    await audit.insertOne({
      id: randomUUID(), actorUserId: user.id, action: 'app_metadata_submitted',
      resourceType: 'app', resourceId: app.id, createdAt: now,
    });
    return response({ ok: true, status: 'pending_metadata_review' });
  }

  if (path[0] === 'admin' && path[1] === 'apps' && path[2] === 'queue' && method === 'GET' && path.length === 3) {
    const { error } = await requireAdmin(request);
    if (error) return error;
    const queue = await apps.find({ status: 'pending_metadata_review' }, { projection: { _id: 0, ownerUserId: 0 } })
      .sort({ submittedAt: 1 }).limit(100).toArray();
    return response({ apps: queue });
  }

  if (path[0] === 'admin' && path[1] === 'apps' && path[2] && path[2] !== 'queue' && method === 'PUT' && path.length === 3) {
    const { user, error } = await requireAdmin(request);
    if (error) return error;
    const parsedBody = await readJson(request);
    if (parsedBody.error) return parsedBody.error;
    const schema = z.object({
      decision: z.enum(['metadata_approved', 'rejected']),
      note: z.string().trim().max(1000).optional().default(''),
    }).strict();
    const parsed = schema.safeParse(parsedBody.body);
    if (!parsed.success) return response({ error: 'Decisión de revisión inválida.' }, 400);
    const app = await apps.findOne({ id: path[2], status: 'pending_metadata_review' });
    if (!app) return response({ error: 'Aplicación no encontrada o ya revisada.' }, 404);
    const now = new Date().toISOString();
    const updated = await apps.updateOne(
      { id: app.id, status: 'pending_metadata_review' },
      { $set: {
        status: parsed.data.decision,
        metadataReviewedBy: user.id,
        metadataReviewedAt: now,
        metadataReviewNote: parsed.data.note,
        updatedAt: now,
      } }
    );
    if (!updated.modifiedCount) return response({ error: 'La aplicación cambió durante la revisión. Recarga la cola.' }, 409);
    await audit.insertOne({
      id: randomUUID(), actorUserId: user.id, action: `app_${parsed.data.decision}`,
      resourceType: 'app', resourceId: app.id, note: parsed.data.note, createdAt: now,
    });
    return response({ ok: true, status: parsed.data.decision });
  }

  return null;
}
