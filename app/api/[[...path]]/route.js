import { NextResponse } from 'next/server';
import { createHmac, timingSafeEqual, randomBytes } from 'node:crypto';
import { MongoClient } from 'mongodb';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import QRCode from 'qrcode';
import { Resend } from 'resend';
import { v2 as cloudinary } from 'cloudinary';
import { z } from 'zod';
import { parseUnits, formatUnits, isAddress } from 'viem';

import { verifyCryptoInvoice, verifyPendingInvoices, isValidTronAddress } from '@/lib/crypto-verify';
import { isValidCubanLocation } from '@/lib/cuba-locations';
import { checkPrivyConnection } from '@/lib/privy-server';
import { calculateAffiliateBalances, canSettleAffiliatePayout, isValidMoneyAmount, roundMoney } from '@/lib/affiliate-balance.mjs';
import { BUSCO_CATEGORIES, BUSCO_KINDS, BUSCO_OPERATIONS, BUSCO_REPORT_STATUSES, scoreBuscoMatch } from '@/lib/busco-ofrezco.mjs';
import { DEFAULT_AFFILIATE_RATES, normalizeAffiliateRates, calculateAffiliateCommission } from '@/lib/affiliate-program.mjs';

// Defensive: an undefined MONGO_URL makes the Mongo driver throw the cryptic
// "Cannot read properties of undefined (reading 'startsWith')". Fallback + warn.
const MONGO_URL = process.env.MONGO_URL || 'mongodb://localhost:27017';
if (!process.env.MONGO_URL) {
  console.warn('[Config] MONGO_URL no está definida en las variables de entorno. Usando mongodb://localhost:27017 como respaldo.');
}
const DB_NAME = process.env.DB_NAME || 'ubik2_yemg';
// JWT_SECRET es obligatorio en producción. Sin fallback inseguro.
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  console.error('[Config] JWT_SECRET no está definida. La autenticación fallará.');
}
const RESEND_API_KEY = process.env.RESEND_API_KEY;
const RESEND_FROM_EMAIL = process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev';
const RESEND_FROM_NAME = process.env.RESEND_FROM_NAME || 'UBIK2 YEMG';
// BASE_URL: validate it's a proper absolute URL
let BASE_URL = process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3000';
try {
  const u = new URL(BASE_URL);
  BASE_URL = u.origin; // strip any path
} catch {
  console.warn('[Config] NEXT_PUBLIC_BASE_URL inválido, usando default');
  BASE_URL = 'http://localhost:3000';
}

const CLOUDINARY_CLOUD_NAME = process.env.CLOUDINARY_CLOUD_NAME;
const CLOUDINARY_API_KEY = process.env.CLOUDINARY_API_KEY;
const CLOUDINARY_API_SECRET = process.env.CLOUDINARY_API_SECRET;
const CLOUDINARY_ENABLED = !!(CLOUDINARY_CLOUD_NAME && CLOUDINARY_API_KEY && CLOUDINARY_API_SECRET);
if (CLOUDINARY_ENABLED) {
  cloudinary.config({
    cloud_name: CLOUDINARY_CLOUD_NAME,
    api_key: CLOUDINARY_API_KEY,
    api_secret: CLOUDINARY_API_SECRET,
    secure: true,
  });
}

// ===== CRYPTO PAYMENTS CONFIG (Self-custody wallets) =====
// Token contracts (mainnet verified)
const CRYPTO_TOKEN_CONTRACTS = {
  TRC20_USDT: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',
  ERC20_USDT: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
  ERC20_USDC: '0xA0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
  POLYGON_USDT: '0xc2132D05D31c914a87C6611C10748AEb04B58e8F',
  POLYGON_USDC: '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359',
  BASE_USDT: '0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2',
  BASE_USDC: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
  ARBITRUM_USDT: '0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9',
  ARBITRUM_USDC: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831',
  BEP20_USDT: '0x55d398326f99059fF775485246999027B3197955',
  BEP20_USDC: '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d',
};

const CRYPTO_DECIMALS = {
  USDT: 6,
  USDC: 6,
};

const CRYPTO_MIN_CONFIRMATIONS = {
  TRC20: 1,
  ERC20: 12,
  POLYGON: 20,
  BASE: 2,
  ARBITRUM: 20,
  BEP20: 15,
};

// Parse enabled networks from env
function getEnabledCryptoNetworks() {
  const allowedNewNetworks = new Set(['BASE', 'ARBITRUM', 'BEP20']);
  const env = process.env.CRYPTO_ENABLED_NETWORKS || '';
  const enabled = env.split(',').map(s => s.trim()).filter(Boolean);
  const networks = [];
  for (const key of enabled) {
    const [network, currency] = key.split('_');
    if (!network || !currency) continue;
    // Bloquear redes antiguas para nuevas facturas; conservar la verificación histórica.
    if (!allowedNewNetworks.has(network)) continue;
    const contractKey = `${network}_${currency}`;
    const contract = CRYPTO_TOKEN_CONTRACTS[contractKey];
    const receiverEnvKey = `CRYPTO_WALLET_${contractKey}`;
    const receiverAddress = process.env[receiverEnvKey];
    if (!contract || !receiverAddress) {
      console.warn(`[Crypto] Config incompleta para ${key}: contract=${!!contract}, wallet=${!!receiverAddress}`);
      continue;
    }
    networks.push({
      key,
      network,
      currency,
      contract,
      decimals: network === 'BEP20' ? 18 : (CRYPTO_DECIMALS[currency] || 6),
      receiverAddress,
      minConfirmations: CRYPTO_MIN_CONFIRMATIONS[network] || 1,
      label: `${currency} (${network === 'TRC20' ? 'Tron' : network})`,
    });
  }
  return networks;
}

function getCryptoConfig() {
  const networks = getEnabledCryptoNetworks();
  const configuredExpiryMinutes = Number(process.env.CRYPTO_INVOICE_EXPIRY_MINUTES);
  const expiryMinutes = Number.isInteger(configuredExpiryMinutes)
    && configuredExpiryMinutes >= 5
    && configuredExpiryMinutes <= 120
    ? configuredExpiryMinutes
    : 30;
  return {
    enabled: networks,
    expiryMinutes,
    underpayTolerancePct: Number(process.env.CRYPTO_UNDERPAY_TOLERANCE_PCT) || 0.5,
    overpayTolerancePct: Number(process.env.CRYPTO_OVERPAY_TOLERANCE_PCT) || 5,
  };
}

function normalizeTxHash(txHash) {
  if (!txHash) return '';
  return txHash.trim().toLowerCase().replace(/^0x/, '');
}

// Upload base64/data-URL or raw URL to Cloudinary; return secure URL.
// folder: 'products' or 'logos'
async function uploadToCloudinary(dataUrlOrUrl, folder = 'products') {
  if (!CLOUDINARY_ENABLED) throw new Error('Cloudinary no configurado');
  if (typeof dataUrlOrUrl !== 'string' || !dataUrlOrUrl) throw new Error('Imagen vacía');
  if (/^https:\/\/res\.cloudinary\.com\/[a-z0-9_-]+\//i.test(dataUrlOrUrl)) return dataUrlOrUrl;

  const match = dataUrlOrUrl.match(/^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) throw new Error('Formato de imagen no permitido');
  const bytes = Buffer.from(match[2], 'base64');
  if (!bytes.length || bytes.length > 5 * 1024 * 1024) throw new Error('La imagen supera el límite de 5 MB');

  const result = await cloudinary.uploader.upload(dataUrlOrUrl, {
    folder: `ubik2-yemg/${folder}`,
    resource_type: 'image',
    transformation: [{ quality: 'auto:good', fetch_format: 'auto' }],
  });
  return result.secure_url;
}

const resend = RESEND_API_KEY ? new Resend(RESEND_API_KEY) : null;

// ===== RATE LIMITING (shared MongoDB fixed-window counter) =====
async function rateLimit(db, ip, key, maxRequests = 10, windowMs = 60000) {
  const now = Date.now();
  const bucket = Math.floor(now / windowMs);
  const id = `${key}:${ip}:${bucket}`;
  let entry;
  try {
    entry = await db.collection('security_rate_limits').findOneAndUpdate(
      { _id: id },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((bucket + 2) * windowMs) } },
      { upsert: true, returnDocument: 'after' }
    );
  } catch (error) {
    if (error?.code !== 11000) throw error;
    await db.collection('security_rate_limits').updateOne({ _id: id }, { $inc: { count: 1 } });
    entry = await db.collection('security_rate_limits').findOne({ _id: id });
  }
  const count = Number(entry?.count || 0);
  const retryAfter = Math.max(1, Math.ceil(((bucket + 1) * windowMs - now) / 1000));
  return count > maxRequests
    ? { allowed: false, remaining: 0, retryAfter }
    : { allowed: true, remaining: maxRequests - count };
}
function getClientIP(request) {
  // Reverse proxies append the observed client address to X-Forwarded-For.
  // Use the right-most non-empty entry, not a caller-controlled left-most value.
  const forwarded = request.headers.get('x-forwarded-for');
  const forwardedChain = forwarded ? forwarded.split(',').map((value) => value.trim()).filter(Boolean) : [];
  const candidate = forwardedChain.at(-1) || request.headers.get('x-real-ip') || 'unknown';
  return candidate.slice(0, 64);
}

// ===== ZOD SCHEMAS =====
const registerSchema = z.object({
  email: z.string().trim().email('Email inválido').toLowerCase(),
  password: z.string().min(8, 'Mínimo 8 caracteres').max(128),
  accountType: z.enum(['buyer', 'seller']).default('buyer'),
  name: z.string().max(100).optional(),
  businessName: z.string().max(100).optional(),
  whatsapp: z.string().max(20).optional(),
  telegram: z.string().max(50).optional(),
  sms: z.string().max(50).optional(),
  location: z.string().max(200).optional(),
  description: z.string().max(1000).optional(),
  logo: z.union([z.string().url(), z.string().startsWith('data:'), z.literal('')]).optional(),
  instagram: z.string().max(100).optional(),
  facebook: z.string().max(100).optional(),
  businessType: z.string().max(50).optional(),
  country: z.string().max(50).optional(),
  province: z.string().max(100).optional(),
  municipality: z.string().max(100).optional(),
  address: z.string().max(200).optional(),
}).superRefine((data, ctx) => {
  if (data.accountType === 'seller') {
    if (!data.businessName?.trim()) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['businessName'], message: 'Nombre del negocio requerido' });
    }
    if (!data.whatsapp?.trim() || data.whatsapp.trim().length < 8) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['whatsapp'], message: 'WhatsApp inválido o incompleto' });
    }
  }
});

const loginSchema = z.object({
  email: z.string().trim().email('Email inválido').toLowerCase(),
  password: z.string().min(1).max(128),
});

const forgotSchema = z.object({
  email: z.string().trim().email('Email inválido').toLowerCase(),
});

const resetSchema = z.object({
  token: z.string().min(10).max(100),
  password: z.string().min(8, 'Mínimo 8 caracteres').max(128),
});

const productSchema = z.object({
  name: z.string().min(1).max(200),
  price: z.number().positive().or(z.string().regex(/^\d+(\.\d+)?$/).transform(Number)),
  description: z.string().max(5000).optional(),
  category: z.string().min(1).max(50),
  subcategory: z.string().max(50).optional(),
  stock: z.number().int().min(0).optional(),
  image: z.string().url().or(z.string().startsWith('data:')).or(z.literal('')).optional(),
  available: z.boolean().optional(),
  featured: z.boolean().optional(),
  location: z.string().max(200).optional(),
  currency: z.enum(['CUP','MLC','USD','EUR','GBP','CAD','MXN','USDT','USDC']).default('CUP'),
  showPublicContact: z.boolean().optional(),
  allowedPaymentMethods: z.array(z.enum(['crypto', 'transfermovil', 'enzona'])).max(3).optional(),
  // null/omitted inherits the business rate; 0 is an explicit tax exemption.
  taxPercent: z.number().min(0).max(100).nullable().optional(),
  province: z.string().max(100).optional(),
  municipality: z.string().max(100).optional(),
  address: z.string().max(300).optional(),
  openingHours: z.string().max(50).optional(),
  closingHours: z.string().max(50).optional(),
});

const PAYMENT_METHODS = ['crypto', 'transfermovil', 'enzona'];

const getAvailableBusinessPaymentMethods = (business) => {
  if (!business) return [];
  const methods = [];

  if (business.cryptoEnabled === true) methods.push('crypto');

  const tmReady = business.transfermovilEnabled === true
    && [
      business.transfermovilNumber,
      business.transfermovilName,
      business.transfermovilContactPhone,
      business.transfermovilVerificationPhone,
    ].every((value) => typeof value === 'string' && value.trim());
  if (tmReady) methods.push('transfermovil');

  const enzonaReady = business.enzonaEnabled === true
    && [
      business.enzonaRecipient,
      business.enzonaCardNumber,
      business.enzonaPhone,
    ].every((value) => typeof value === 'string' && value.trim());
  if (enzonaReady) methods.push('enzona');

  return methods;
};

const businessSchema = z.object({
  name: z.string().min(1).max(100),
  logo: z.string().url().or(z.string().startsWith('data:')).optional(),
  description: z.string().max(1000).optional(),
  whatsapp: z.string().min(8).max(20),
  telegram: z.string().max(100).optional(),
  sms: z.string().max(20).optional(),
  location: z.string().max(200).optional(),
  instagram: z.string().max(100).optional(),
  facebook: z.string().max(100).optional(),
  businessType: z.string().max(50).optional(),
  country: z.string().max(50).optional(),
  showContactsPublicly: z.boolean().optional(),
  province: z.string().max(100).optional(),
  municipality: z.string().max(100).optional(),
  address: z.string().max(300).optional(),
  openingHours: z.string().max(50).optional(),
  closingHours: z.string().max(50).optional(),
});

const subscriptionSchema = z.object({
  plan: z.enum(['basico', 'premium']),
  paymentMethod: z.enum(['usdc', 'transfermovil']).optional(),
  method: z.enum(['usdc', 'transfermovil']).optional(),
  reference: z.string().max(200).optional(),
  screenshot: z.string().url().optional(),
}).transform(({ method, paymentMethod, ...data }) => ({
  ...data,
  paymentMethod: paymentMethod || method || 'usdc',
}));

const settingsSchema = z.object({
  usdcWallet: z.string().max(100).optional(),
  usdcNetwork: z.string().max(50).optional(),
  transfermovilNumber: z.string().max(20).optional(),
  transfermovilName: z.string().max(100).optional(),
  premiumPriceUSD: z.number().min(0).optional(),
  premiumPriceCUP: z.number().min(0).optional(),
  plansEnabled: z.boolean().optional(),
  sellerSalesEnabled: z.boolean().optional(),
  contactPhone: z.string().max(30).optional(),
  contactEmail: z.string().email().optional(),
  usdRate: z.number().min(0.01).max(10000).optional(), // CUP per USD
});

// ===== ORDER SCHEMAS =====
const orderItemSchema = z.object({
  productId: z.string().min(1),
  quantity: z.number().int().positive(),
});

const createOrderSchema = z.object({
  paymentMethod: z.enum(['crypto', 'transfermovil', 'enzona', 'cash']).optional(),
  items: z.array(orderItemSchema).min(1, 'Al menos un producto requerido'),
  shippingName: z.string().min(1).max(100),
  shippingPhone: z.string().min(8).max(20),
  shippingAddress: z.string().min(5).max(500),
  shippingProvince: z.string().trim().min(2).max(80).optional(),
  shippingMunicipality: z.string().trim().min(2).max(80).optional(),
  deliveryMethod: z.enum(['pickup', 'delivery']).optional(),
  shippingRecipientId: z.string().max(50).optional(),
  shippingEmail: z.string().email().max(254).optional(),
  shippingNotes: z.string().max(1000).optional(),
  idempotencyKey: z.string().min(10).max(100).optional(), // for duplicate prevention
  affiliateCode: z.string().regex(/^[A-F0-9]{12}$/).optional(),
});

const updateOrderStatusSchema = z.object({
  status: z.enum(['processing', 'shipped', 'delivered', 'cancelled']),
  trackingNumber: z.string().max(100).optional(),
  trackingCarrier: z.string().max(50).optional(),
  adminNotes: z.string().max(1000).optional(),
});

const sellerOrderUpdateSchema = z.object({
  status: z.enum(['processing', 'shipped', 'delivered']),
  trackingNumber: z.string().max(100).optional(),
  trackingCarrier: z.string().max(50).optional(),
  notes: z.string().max(1000).optional(),
  deliveryPhotos: z.array(
    z.string().max(4 * 1024 * 1024)
  ).max(4).optional(),
});


// ===== CARRIER APPLICATION SCHEMA =====
const carrierApplicationSchema = z.object({
  identityNumber: z.string().trim().regex(/^\d{11}$/, 'El carnet debe tener 11 dígitos'),
  fullName: z.string().trim().min(3).max(100),
  phone: z.string().trim().min(8).max(20),

  // Domicilio particular: información privada.
  addressProvince: z.string().trim().min(2).max(80),
  addressMunicipality: z.string().trim().min(2).max(80),
  addressLocality: z.string().trim().min(2).max(100),
  addressStreet: z.string().trim().min(3).max(150),
  addressReference: z.string().trim().max(200).optional().default(''),

  vehicleType: z.enum(['motorcycle', 'car', 'van', 'truck', 'bicycle', 'other']),
  vehiclePlate: z.string().trim().max(30).optional().default(''),

  // Zona donde desea prestar servicios.
  province: z.string().trim().min(2).max(80),
  municipalities: z.array(z.string().trim().min(2).max(80)).min(1).max(30),
  coverageAreas: z.array(z.object({
    province: z.string().trim().min(2).max(80),
    municipalities: z.array(
      z.string().trim().min(2).max(80)
    ).min(1).max(30),
  })).min(1).max(16).optional(),
  transportMode: z.enum(['local', 'provincial', 'interprovincial']),
  experience: z.string().trim().max(1000).optional().default(''),
  availability: z.string().trim().max(300).optional().default(''),
});

async function generateCarrierApplicationNumber(db) {
  const year = new Date().getUTCFullYear();
  const counter = await db.collection('counters').findOneAndUpdate(
    { _id: `carrier_applications_${year}` },
    { $inc: { sequence: 1 } },
    { upsert: true, returnDocument: 'after' }
  );

  if (!counter || !Number.isSafeInteger(counter.sequence) || counter.sequence < 1) {
    throw new Error('No se pudo generar el número de solicitud del transportista.');
  }

  return `TR-CUB-${year}-${String(counter.sequence).padStart(5, '0')}`;
}

const carrierReviewSchema = z.object({
  status: z.enum(['approved', 'rejected', 'suspended']),
  reviewNotes: z.string().trim().max(1000).optional().default(''),
});

// ===== CRYPTO INVOICE SCHEMAS =====
const createOrderCryptoSchema = createOrderSchema.extend({
  shippingPhone: z.string().min(1).max(20),
  shippingRecipientId: z.string().min(1).max(50),
  shippingEmail: z.string().email().max(254),
  paymentMethod: z.literal('crypto'),
  cryptoCurrency: z.enum(['USDT', 'USDC']),
  cryptoNetwork: z.enum(['BASE', 'ARBITRUM', 'BEP20']),
});

const submitTxSchema = z.object({
  txHash: z.string().trim().regex(
    /^(?:0x)?[0-9a-fA-F]{64}$/,
    'El hash debe contener exactamente 64 caracteres hexadecimales, con o sin prefijo 0x'
  ),
});

const approveInvoiceSchema = z.object({
  notes: z.string().max(1000).optional(),
});

const rejectInvoiceSchema = z.object({
  reason: z.string().min(1).max(1000),
});

async function sendPasswordResetEmail(toEmail, name, token) {
  if (!resend) {
    console.warn('[Resend] RESEND_API_KEY no configurado, omitiendo envío real');
    return { skipped: true };
  }
  const resetUrl = `${BASE_URL}/?reset_token=${encodeURIComponent(token)}`;
  const safeName = (name || '').toString().split(' ')[0] || 'usuario';
  const html = `<!DOCTYPE html>
<html lang="es">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>Restablece tu contraseña</title></head>
<body style="margin:0;padding:0;background:#f4f6f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f4f6f9;padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;background:#ffffff;border-radius:14px;overflow:hidden;box-shadow:0 1px 4px rgba(0,0,0,0.05);">
        <tr><td style="background:linear-gradient(135deg,#1565C0 0%,#00A86B 100%);padding:28px 24px;text-align:center;color:#ffffff;">
          <div style="font-size:22px;font-weight:800;letter-spacing:0.5px;">UBIK2 YEMG</div>
          <div style="font-size:13px;opacity:0.9;margin-top:4px;">Marketplace para MiPymes cubanas</div>
        </td></tr>
        <tr><td style="padding:32px 28px 8px;color:#111827;">
          <h1 style="margin:0 0 12px;font-size:20px;font-weight:700;">Hola ${safeName} 👋</h1>
          <p style="margin:0 0 16px;font-size:15px;line-height:22px;color:#374151;">
            Recibimos una solicitud para restablecer la contraseña de tu cuenta en UBIK2 YEMG.
            Haz clic en el botón de abajo para elegir una nueva contraseña.
          </p>
        </td></tr>
        <tr><td align="center" style="padding:8px 28px 24px;">
          <a href="${resetUrl}" target="_blank" style="display:inline-block;padding:14px 28px;background:#1565C0;color:#ffffff;text-decoration:none;border-radius:9999px;font-weight:700;font-size:15px;">
            Restablecer contraseña
          </a>
        </td></tr>
        <tr><td style="padding:0 28px 8px;color:#374151;">
          <p style="margin:0 0 8px;font-size:13px;line-height:20px;">
            ¿No funciona el botón? Copia y pega este enlace en tu navegador:
          </p>
          <p style="margin:0 0 16px;font-size:12px;line-height:18px;word-break:break-all;color:#1565C0;">
            ${resetUrl}
          </p>
          <p style="margin:0 0 8px;font-size:13px;line-height:20px;">
            O usa este token manualmente en el formulario de recuperación:
          </p>
          <p style="margin:0 0 16px;font-size:14px;line-height:20px;font-family:Menlo,Monaco,Consolas,monospace;background:#f3f4f6;padding:10px 12px;border-radius:8px;color:#111827;word-break:break-all;">
            ${token}
          </p>
        </td></tr>
        <tr><td style="padding:0 28px 24px;color:#6b7280;">
          <p style="margin:0;font-size:12px;line-height:18px;">
            ⏱️ Por seguridad, este enlace caduca en <strong>30 minutos</strong> y solo se puede usar una vez.
          </p>
          <p style="margin:8px 0 0;font-size:12px;line-height:18px;">
            Si no solicitaste este cambio, puedes ignorar este correo. Tu contraseña actual seguirá siendo válida.
          </p>
        </td></tr>
        <tr><td style="padding:18px 28px;background:#f9fafb;border-top:1px solid #e5e7eb;text-align:center;color:#9ca3af;font-size:12px;">
          © ${new Date().getFullYear()} UBIK2 YEMG · Marketplace cubano de MiPymes
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;

  try {
    const { data, error } = await resend.emails.send({
      from: `${RESEND_FROM_NAME} <${RESEND_FROM_EMAIL}>`,
      to: [toEmail],
      subject: 'Restablece tu contraseña de UBIK2 YEMG',
      html,
    });
    if (error) {
      console.error('[Resend] error enviando email:', error);
      return { error };
    }
    console.log('[Resend] email enviado:', data?.id);
    return { data };
  } catch (e) {
    console.error('[Resend] excepción enviando email:', e?.message || e);
    return { error: e };
  }
}

// ===== EMAIL TEMPLATE HELPERS =====
function emailWrapper({ title, preheader, content, footerNote }) {
  const year = new Date().getFullYear();
  return `<!DOCTYPE html>
<html lang="es">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>${title}</title></head>
<body style="margin:0;padding:0;background:#f4f6f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="display:none;max-height:0;overflow:hidden;color:transparent;">${preheader}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f4f6f9;padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;background:#ffffff;border-radius:14px;overflow:hidden;box-shadow:0 1px 4px rgba(0,0,0,0.05);">
        <tr><td style="background:linear-gradient(135deg,#1565C0 0%,#00A86B 100%);padding:28px 24px;text-align:center;color:#ffffff;">
          <div style="font-size:22px;font-weight:800;letter-spacing:0.5px;">UBIK2 YEMG</div>
          <div style="font-size:13px;opacity:0.9;margin-top:4px;">Marketplace para MiPymes cubanas</div>
        </td></tr>
        <tr><td style="padding:32px 28px 8px;color:#111827;">
          ${content}
        </td></tr>
        ${footerNote ? `<tr><td style="padding:0 28px 24px;color:#6b7280;font-size:12px;line-height:18px;">${footerNote}</td></tr>` : ''}
        <tr><td style="padding:18px 28px;background:#f9fafb;border-top:1px solid #e5e7eb;text-align:center;color:#9ca3af;font-size:12px;">
          © ${year} UBIK2 YEMG · Marketplace cubano de MiPymes
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

function orderItemsHtml(items) {
  return items.map((item) => `
    <tr>
      <td style="padding:12px 8px;border-bottom:1px solid #e5e7eb;">
        <div style="font-weight:600;color:#111827;">${item.productName}</div>
        <div style="font-size:13px;color:#6b7280;">${item.quantity} × ${Number(item.unitPrice).toLocaleString('es-ES')} ${item.currency}</div>
      </td>
      <td style="padding:12px 8px;border-bottom:1px solid #e5e7eb;text-align:right;color:#111827;font-weight:600;">
        ${Number(item.lineTotal).toLocaleString('es-ES')} ${item.currency}
      </td>
    </tr>
  `).join('');
}

function shippingHtml(shipping) {
  if (!shipping) return '';
  return `
    <div style="margin-top:24px;padding:16px;background:#f9fafb;border-radius:8px;">
      <div style="font-weight:700;color:#111827;margin-bottom:8px;">📦 Dirección de envío</div>
      <div style="font-size:14px;color:#374151;line-height:20px;">
        <strong>${shipping.name}</strong><br/>
        ${shipping.phone}<br/>
        ${shipping.address}
        ${shipping.notes ? `<br/><em>Notas: ${shipping.notes}</em>` : ''}
      </div>
    </div>
  `;
}

// ===== TRANSACTIONAL EMAILS =====

// 1. Order Confirmation (created, pending_payment)
async function sendOrderConfirmationEmail(toEmail, name, order) {
  if (!resend) {
    console.warn('[Resend] RESEND_API_KEY no configurado, omitiendo envío real');
    return { skipped: true };
  }
  const safeName = (name || '').toString().split(' ')[0] || 'usuario';
  const orderUrl = `${BASE_URL}/?order=${order.id}`;
  const commercialCode = order.ubikCode || String(order.id || '').slice(0, 8).toUpperCase();
  const technicalReference = order.publicInvoiceId || order.id;
  const itemsHtml = orderItemsHtml(order.items);
  const shipping = shippingHtml(order.shipping);

  const content = `
    <h1 style="margin:0 0 12px;font-size:20px;font-weight:700;">Hola ${safeName} 👋</h1>
    <p style="margin:0 0 16px;font-size:15px;line-height:22px;color:#374151;">
      Gracias por tu pedido <strong>#${commercialCode}</strong> en <strong>${order.businessName}</strong>.
      Lo hemos recibido y está <span style="color:#1565C0;font-weight:600;">pendiente de pago</span>.
    </p>
    <p style="margin:0 0 16px;font-size:12px;color:#6b7280;">Referencia técnica: ${technicalReference}</p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border:1px solid #e5e7eb;border-radius:8px;overflow:hidden;">
      <thead>
        <tr style="background:#f9fafb;">
          <th style="padding:12px 8px;text-align:left;color:#374151;font-weight:600;font-size:13px;">Producto</th>
          <th style="padding:12px 8px;text-align:right;color:#374151;font-weight:600;font-size:13px;">Total</th>
        </tr>
      </thead>
      <tbody>${itemsHtml}</tbody>
      <tfoot>
        <tr style="background:#f9fafb;">
          <td style="padding:12px 8px;text-align:left;color:#111827;font-weight:700;font-size:15px;">Total</td>
          <td style="padding:12px 8px;text-align:right;color:#111827;font-weight:700;font-size:15px;">${Number(order.total).toLocaleString('es-ES')} ${order.currency}</td>
        </tr>
      </tfoot>
    </table>
    ${shipping}
    <div style="margin-top:24px;text-align:center;">
      <a href="${orderUrl}" target="_blank" style="display:inline-block;padding:14px 28px;background:#1565C0;color:#ffffff;text-decoration:none;border-radius:9999px;font-weight:700;font-size:15px;">
        Ver mi pedido
      </a>
    </div>
    <p style="margin:24px 0 0;font-size:13px;line-height:20px;color:#6b7280;">
      Para completar tu compra, realiza el pago usando la opción de criptomonedas (USDT, USDC, XLM) desde la página del pedido.
      El pedido se mantendrá reservado por 30 minutos.
    </p>
  `;

  const html = emailWrapper({
    title: `Pedido confirmado #${commercialCode}`,
    preheader: `Tu pedido en ${order.businessName} por ${Number(order.total).toLocaleString('es-ES')} ${order.currency} está pendiente de pago.`,
    content,
    footerNote: 'Si no realizaste este pedido, por favor contacta a soporte.',
  });

  try {
    const { data, error } = await resend.emails.send({
      from: `${RESEND_FROM_NAME} <${RESEND_FROM_EMAIL}>`,
      to: [toEmail],
      subject: `✅ Pedido confirmado #${commercialCode} - ${order.businessName}`,
      html,
    });
    if (error) {
      console.error('[Resend] error enviando confirmación de pedido:', error);
      return { error };
    }
    console.log('[Resend] confirmación de pedido enviada:', data?.id);
    return { data };
  } catch (e) {
    console.error('[Resend] excepción enviando confirmación:', e?.message || e);
    return { error: e };
  }
}

// 2. Payment Confirmed (webhook detects 'finished')
async function sendPaymentConfirmedEmail(toEmail, name, order, paymentRef) {
  if (!resend) {
    console.warn('[Resend] RESEND_API_KEY no configurado, omitiendo envío real');
    return { skipped: true };
  }
  const safeName = (name || '').toString().split(' ')[0] || 'usuario';
  const orderUrl = `${BASE_URL}/?order=${order.id}`;
  const cryptoInfo = paymentRef ? `
    <div style="margin-top:16px;padding:12px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;">
      <div style="font-weight:600;color:#166534;">💎 Pago con ${paymentRef.payCurrency?.toUpperCase() || 'cripto'}</div>
      <div style="font-size:13px;color:#166534;margin-top:4px;">
        Monto: ${paymentRef.payAmount} ${paymentRef.payCurrency?.toUpperCase()}<br/>
        ${paymentRef.payNetwork ? `Red: ${paymentRef.payNetwork}` : ''}
        ${paymentRef.payinExtraId ? `<br/>Memo/Tag: ${paymentRef.payinExtraId}` : ''}
      </div>
    </div>
  ` : '';

  const content = `
    <h1 style="margin:0 0 12px;font-size:20px;font-weight:700;">Hola ${safeName} 🎉</h1>
    <p style="margin:0 0 16px;font-size:15px;line-height:22px;color:#374151;">
      ¡Excelente noticia! Tu pago para el pedido <strong>#${order.id.slice(0, 8).toUpperCase()}</strong>
      ha sido <span style="color:#166534;font-weight:700;">confirmado</span>.
    </p>
    ${cryptoInfo}
    <p style="margin:16px 0 0;font-size:15px;line-height:22px;color:#374151;">
      El vendedor (<strong>${order.businessName}</strong>) ya ha sido notificado y comenzará a preparar tu pedido.
      Te avisaremos cuando esté en camino.
    </p>
    <div style="margin-top:24px;text-align:center;">
      <a href="${orderUrl}" target="_blank" style="display:inline-block;padding:14px 28px;background:#166534;color:#ffffff;text-decoration:none;border-radius:9999px;font-weight:700;font-size:15px;">
        Ver estado del pedido
      </a>
    </div>
  `;

  const html = emailWrapper({
    title: `Pago confirmado #${order.id.slice(0, 8)}`,
    preheader: `Tu pago para el pedido #${order.id.slice(0, 8)} en ${order.businessName} ha sido confirmado.`,
    content,
    footerNote: 'Guarda este correo como comprobante de pago.',
  });

  try {
    const { data, error } = await resend.emails.send({
      from: `${RESEND_FROM_NAME} <${RESEND_FROM_EMAIL}>`,
      to: [toEmail],
      subject: `💎 Pago confirmado - Pedido #${order.id.slice(0, 8).toUpperCase()}`,
      html,
    });
    if (error) {
      console.error('[Resend] error enviando pago confirmado:', error);
      return { error };
    }
    console.log('[Resend] pago confirmado enviado:', data?.id);
    return { data };
  } catch (e) {
    console.error('[Resend] excepción enviando pago confirmado:', e?.message || e);
    return { error: e };
  }
}

// 3. Order Shipped (admin marks shipped with tracking)
async function sendOrderShippedEmail(toEmail, name, order, tracking) {
  if (!resend) {
    console.warn('[Resend] RESEND_API_KEY no configurado, omitiendo envío real');
    return { skipped: true };
  }
  const safeName = (name || '').toString().split(' ')[0] || 'usuario';
  const orderUrl = `${BASE_URL}/?order=${order.id}`;
  const trackingHtml = tracking ? `
    <div style="margin-top:16px;padding:16px;background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;">
      <div style="font-weight:700;color:#1e40af;margin-bottom:8px;">📦 Tu pedido está en camino</div>
      <div style="font-size:14px;color:#1e40af;line-height:22px;">
        ${tracking.carrier ? `<strong>Transportista:</strong> ${tracking.carrier}<br/>` : ''}
        ${tracking.number ? `<strong>Número de seguimiento:</strong> ${tracking.number}` : ''}
      </div>
    </div>
  ` : '';

  const content = `
    <h1 style="margin:0 0 12px;font-size:20px;font-weight:700;">Hola ${safeName} 📦</h1>
    <p style="margin:0 0 16px;font-size:15px;line-height:22px;color:#374151;">
      Tu pedido <strong>#${order.id.slice(0, 8).toUpperCase()}</strong> de <strong>${order.businessName}</strong>
      ha sido <span style="color:#1e40af;font-weight:700;">enviado</span>.
    </p>
    ${trackingHtml}
    <p style="margin:16px 0 0;font-size:15px;line-height:22px;color:#374151;">
      Puedes hacer seguimiento de tu envío desde la página del pedido.
    </p>
    <div style="margin-top:24px;text-align:center;">
      <a href="${orderUrl}" target="_blank" style="display:inline-block;padding:14px 28px;background:#1e40af;color:#ffffff;text-decoration:none;border-radius:9999px;font-weight:700;font-size:15px;">
        Rastrear envío
      </a>
    </div>
  `;

  const html = emailWrapper({
    title: `Pedido enviado #${order.id.slice(0, 8)}`,
    preheader: `Tu pedido #${order.id.slice(0, 8)} de ${order.businessName} ha sido enviado.${tracking?.number ? ` Tracking: ${tracking.number}` : ''}`,
    content,
    footerNote: 'Si tienes dudas sobre la entrega, contacta al vendedor desde la página del pedido.',
  });

  try {
    const { data, error } = await resend.emails.send({
      from: `${RESEND_FROM_NAME} <${RESEND_FROM_EMAIL}>`,
      to: [toEmail],
      subject: `📦 Pedido enviado #${order.id.slice(0, 8).toUpperCase()} - ${order.businessName}`,
      html,
    });
    if (error) {
      console.error('[Resend] error enviando envío:', error);
      return { error };
    }
    console.log('[Resend] envío confirmado:', data?.id);
    return { data };
  } catch (e) {
    console.error('[Resend] excepción enviando envío:', e?.message || e);
    return { error: e };
  }
}

// 4. Order Delivered (admin marks delivered)
async function sendOrderDeliveredEmail(toEmail, name, order) {
  if (!resend) {
    console.warn('[Resend] RESEND_API_KEY no configurado, omitiendo envío real');
    return { skipped: true };
  }
  const safeName = (name || '').toString().split(' ')[0] || 'usuario';
  const orderUrl = `${BASE_URL}/?order=${order.id}`;
  const commercialCode = order.ubikCode || String(order.id || '').slice(0, 8).toUpperCase();
  const technicalReference = order.publicInvoiceId || order.id;

  const content = `
    <h1 style="margin:0 0 12px;font-size:20px;font-weight:700;">Hola ${safeName} ✅</h1>
    <p style="margin:0 0 16px;font-size:15px;line-height:22px;color:#374151;">
      ¡Tu pedido <strong>#${commercialCode}</strong> de <strong>${order.businessName}</strong>
      ha sido <span style="color:#166534;font-weight:700;">entregado</span>!
    </p>
    <p style="margin:0 0 16px;font-size:12px;color:#6b7280;">Referencia técnica: ${technicalReference}</p>
    <p style="margin:0 0 16px;font-size:15px;line-height:22px;color:#374151;">
      Esperamos que disfrutes tu compra. Tu opinión nos ayuda a mejorar.
    </p>
    <div style="margin-top:24px;text-align:center;">
      <a href="${orderUrl}" target="_blank" style="display:inline-block;padding:14px 28px;background:#166534;color:#ffffff;text-decoration:none;border-radius:9999px;font-weight:700;font-size:15px;">
        Ver pedido y valorar
      </a>
    </div>
    <p style="margin:24px 0 0;font-size:13px;line-height:20px;color:#6b7280;">
      ¿Todo bien? Deja una reseña para ayudar a otros compradores.
    </p>
  `;

  const html = emailWrapper({
    title: `Pedido entregado #${commercialCode}`,
    preheader: `Tu pedido #${commercialCode} de ${order.businessName} ha sido entregado.`,
    content,
    footerNote: 'Gracias por confiar en UBIK2 YEMG. ¡Vuelve pronto!',
  });

  try {
    const { data, error } = await resend.emails.send({
      from: `${RESEND_FROM_NAME} <${RESEND_FROM_EMAIL}>`,
      to: [toEmail],
      subject: `✅ Pedido entregado #${commercialCode} - ${order.businessName}`,
      html,
    });
    if (error) {
      console.error('[Resend] error enviando entrega:', error);
      return { error };
    }
    console.log('[Resend] entrega confirmada:', data?.id);
    return { data };
  } catch (e) {
    console.error('[Resend] excepción enviando entrega:', e?.message || e);
    return { error: e };
  }
}

// Notificar la entrega al comprador y al destinatario registrado.
// Si ambas direcciones coinciden, enviar un solo correo.
async function sendOrderDeliveredNotifications(order) {
  const recipients = new Map();

  const buyerEmail = String(order?.buyerEmail || '').trim();
  const shippingEmail = String(order?.shipping?.email || '').trim();

  if (buyerEmail) {
    recipients.set(buyerEmail.toLowerCase(), {
      email: buyerEmail,
      name: '',
    });
  }

  if (shippingEmail) {
    const key = shippingEmail.toLowerCase();
    if (!recipients.has(key)) {
      recipients.set(key, {
        email: shippingEmail,
        name: order?.shipping?.name || '',
      });
    }
  }

  if (recipients.size === 0) {
    console.warn('[Email] Pedido entregado sin correos de destinatarios:', order?.id);
    return;
  }

  const results = await Promise.all(
    [...recipients.values()].map(async (recipient) => {
      try {
        return await sendOrderDeliveredEmail(
          recipient.email,
          recipient.name,
          order
        );
      } catch (error) {
        console.error(
          '[Email] Error notificando entrega:',
          order?.id,
          error?.message || error
        );
        return { error };
      }
    })
  );

  const failed = results.filter((result) => result?.error || result?.skipped).length;
  if (failed) {
    console.error(
      '[Email] Resultado de notificaciones de entrega:',
      { orderId: order?.id, attempted: results.length, failed }
    );
  }
}

// 5. Payment Failed (webhook detects failed/expired)
async function sendPaymentFailedEmail(toEmail, name, order, reason) {
  if (!resend) {
    console.warn('[Resend] RESEND_API_KEY no configurado, omitiendo envío real');
    return { skipped: true };
  }
  const safeName = (name || '').toString().split(' ')[0] || 'usuario';
  const orderUrl = `${BASE_URL}/?order=${order.id}`;

  const content = `
    <h1 style="margin:0 0 12px;font-size:20px;font-weight:700;">Hola ${safeName} ⚠️</h1>
    <p style="margin:0 0 16px;font-size:15px;line-height:22px;color:#374151;">
      Lamentablemente, el pago para tu pedido <strong>#${order.id.slice(0, 8).toUpperCase()}</strong>
      de <strong>${order.businessName}</strong> <span style="color:#dc2626;font-weight:600;">no se pudo completar</span>.
    </p>
    ${reason ? `
    <div style="margin:16px 0;padding:12px;background:#fef2f2;border:1px solid #fecaca;border-radius:8px;">
      <div style="font-size:13px;color:#991b1b;"><strong>Motivo:</strong> ${reason}</div>
    </div>
    ` : ''}
    <p style="margin:16px 0 0;font-size:15px;line-height:22px;color:#374151;">
      El pedido ha sido <strong>cancelado</strong> y los productos devueltos al stock.
      Puedes crear un nuevo pedido cuando quieras.
    </p>
    <div style="margin-top:24px;text-align:center;">
      <a href="${orderUrl}" target="_blank" style="display:inline-block;padding:14px 28px;background:#dc2626;color:#ffffff;text-decoration:none;border-radius:9999px;font-weight:700;font-size:15px;">
        Ver detalles
      </a>
    </div>
    <p style="margin:24px 0 0;font-size:13px;line-height:20px;color:#6b7280;">
      Si crees que es un error, contacta a soporte respondiendo a este correo.
    </p>
  `;

  const html = emailWrapper({
    title: `Pago fallido #${order.id.slice(0, 8)}`,
    preheader: `El pago para tu pedido #${order.id.slice(0, 8)} en ${order.businessName} no se completó.`,
    content,
    footerNote: 'Los fondos no han sido cargados. Puedes reintentar el pago en un nuevo pedido.',
  });

  try {
    const { data, error } = await resend.emails.send({
      from: `${RESEND_FROM_NAME} <${RESEND_FROM_EMAIL}>`,
      to: [toEmail],
      subject: `⚠️ Pago no completado - Pedido #${order.id.slice(0, 8).toUpperCase()}`,
      html,
    });
    if (error) {
      console.error('[Resend] error enviando fallo de pago:', error);
      return { error };
    }
    console.log('[Resend] fallo de pago enviado:', data?.id);
    return { data };
  } catch (e) {
    console.error('[Resend] excepción enviando fallo de pago:', e?.message || e);
    return { error: e };
  }
}

let _client = null;
let _connectPromise = null;
let _indexesEnsured = false;
let _indexesPromise = null;

const UBIK_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateUbikCode() {
  const bytes = randomBytes(8);
  let code = 'UBIK2-';
  for (const byte of bytes) {
    code += UBIK_CODE_ALPHABET[byte & 31];
  }
  return code;
}

async function generateUniqueUbikCode(orders, excludeId = null) {
  for (let attempt = 0; attempt < 10; attempt++) {
    const candidate = generateUbikCode();
    const filter = { ubikCode: candidate };
    if (excludeId !== null) filter._id = { $ne: excludeId };

    const existing = await orders.findOne(
      filter,
      { projection: { _id: 1 } }
    );
    if (!existing) return candidate;
  }
  throw new Error('[Orders] No se pudo generar un código UBIK2 único');
}

// Comprueba disponibilidad comercial actual sin confundirla con el stock
// ya reservado al crear el pedido.
async function getUnavailableOrderItems(db, order) {
  const items = Array.isArray(order?.items) ? order.items : [];
  const productIds = [...new Set(items.map((item) => item.productId).filter(Boolean))];
  if (!productIds.length) return items;
  const products = await db.collection('products').find(
    { id: { $in: productIds } },
    { projection: { id: 1, name: 1, available: 1, stock: 1 } }
  ).toArray();
  const byId = new Map(products.map((product) => [product.id, product]));
  return items.filter((item) => {
    const product = byId.get(item.productId);
    return !product || product.available === false;
  }).map((item) => ({
    productId: item.productId,
    name: byId.get(item.productId)?.name || item.productName || 'Producto',
    quantity: Number(item.quantity || 1),
  }));
}

// Cancela solo pedidos todavía pendientes cuyo pago no ha comenzado.
// La marca stockReleasedAt hace que la restitución sea idempotente.
async function cancelUnpaidOrderForUnavailableProducts(db, order, unavailableItems, actorId = 'system') {
  const now = new Date().toISOString();
  const cancelled = await db.collection('orders').updateOne(
    {
      id: order.id,
      paymentStatus: 'pending_payment',
      $or: [{ stockReleasedAt: { $exists: false } }, { stockReleasedAt: null }],
    },
    {
      $set: {
        paymentStatus: 'payment_failed',
        status: 'payment_failed',
        cancellationReason: 'product_unavailable',
        stockReleasedAt: now,
        updatedAt: now,
      },
      $push: {
        statusHistory: {
          status: 'payment_failed',
          at: now,
          by: actorId,
          notes: 'Pedido cancelado porque el vendedor marcó como agotado o no disponible uno de los productos antes del pago.',
          unavailableProducts: unavailableItems.map((item) => item.productId),
        },
      },
    }
  );
  if (cancelled.modifiedCount !== 1) return false;

  if (order.cryptoInvoiceId) {
    await db.collection('crypto_invoices').updateOne(
      { id: order.cryptoInvoiceId, orderId: order.id, status: 'pending', txHash: null },
      {
        $set: {
          status: 'expired',
          rejectReason: 'Producto agotado o no disponible antes del pago.',
          updatedAt: now,
        },
      }
    );
  }

  const productIds = [...new Set((order.items || []).map((item) => item.productId).filter(Boolean))];
  const products = await db.collection('products').find(
    { id: { $in: productIds }, stock: { $type: 'number' } },
    { projection: { id: 1 } }
  ).toArray();
  const stockManagedIds = new Set(products.map((product) => product.id));
  for (const item of order.items || []) {
    const quantity = Number(item.quantity || 0);
    if (!stockManagedIds.has(item.productId) || !Number.isInteger(quantity) || quantity <= 0) continue;
    await db.collection('products').updateOne(
      { id: item.productId, stock: { $type: 'number' } },
      { $inc: { stock: quantity } }
    );
  }
  return true;
}

async function ensureIndexes(db) {
  if (_indexesEnsured) return;
  try {
    await db.collection('crypto_invoices').createIndex({ txHashNormalized: 1 }, { unique: true, partialFilterExpression: { txHashNormalized: { $type: 'string' } } }).catch(async (err) => {
        if ([85, 86].includes(err.code)) {
          console.warn('[MongoDB] Se detectó un índice txHashNormalized incompatible; intentando reconstruirlo.');
          await db.collection('crypto_invoices').dropIndex('txHashNormalized_1').catch((criticalErr) => {
            criticalErr.criticalTxHashIndex = true;
            throw criticalErr;
          });
          await db.collection('crypto_invoices').createIndex({ txHashNormalized: 1 }, { unique: true, partialFilterExpression: { txHashNormalized: { $type: 'string' } } }).catch((criticalErr) => {
            criticalErr.criticalTxHashIndex = true;
            throw criticalErr;
          });
          return;
        }
        console.error('[MongoDB] Error creando índice txHashNormalized:', err);
        err.criticalTxHashIndex = true;
        throw err;
      });
    // Facturas: completar identificadores antiguos y corregir duplicados antes del índice único.
    const ordersForInvoices = db.collection('orders');
    const missingInvoiceIds = await ordersForInvoices.find({
      $or: [
        { publicInvoiceId: { $exists: false } },
        { publicInvoiceId: null },
        { publicInvoiceId: '' }
      ]
    }, { projection: { _id: 1 } }).toArray();

    for (const doc of missingInvoiceIds) {
      await ordersForInvoices.updateOne(
        { _id: doc._id, $or: [
          { publicInvoiceId: { $exists: false } },
          { publicInvoiceId: null },
          { publicInvoiceId: '' }
        ] },
        { $set: { publicInvoiceId: uuidv4() } }
      );
    }

    const duplicateInvoiceIds = await ordersForInvoices.aggregate([
      { $match: { publicInvoiceId: { $type: 'string', $ne: '' } } },
      { $group: { _id: '$publicInvoiceId', ids: { $push: '$_id' }, count: { $sum: 1 } } },
      { $match: { count: { $gt: 1 } } }
    ]).toArray();

    for (const group of duplicateInvoiceIds) {
      for (const duplicateId of group.ids.slice(1)) {
        await ordersForInvoices.updateOne(
          { _id: duplicateId, publicInvoiceId: group._id },
          { $set: { publicInvoiceId: uuidv4() } }
        );
      }
    }

    await ordersForInvoices.createIndex(
      { publicInvoiceId: 1 },
      { unique: true, name: 'orders_publicInvoiceId_unique' }
    ).catch((err) => {
      err.criticalInvoiceIdIndex = true;
      throw err;
    });

    // Código comercial UBIK2: completar pedidos antiguos y corregir duplicados.
    const ordersForUbikCodes = db.collection('orders');

    const missingUbikCodes = await ordersForUbikCodes.find({
      $or: [
        { ubikCode: { $exists: false } },
        { ubikCode: null },
        { ubikCode: '' }
      ]
    }, { projection: { _id: 1 } }).toArray();

    let migratedUbikCodes = 0;
    for (const doc of missingUbikCodes) {
      const candidate = await generateUniqueUbikCode(ordersForUbikCodes);
      const result = await ordersForUbikCodes.updateOne(
        {
          _id: doc._id,
          $or: [
            { ubikCode: { $exists: false } },
            { ubikCode: null },
            { ubikCode: '' }
          ]
        },
        { $set: { ubikCode: candidate } }
      );
      migratedUbikCodes += result.modifiedCount;
    }

    const duplicateUbikCodes = await ordersForUbikCodes.aggregate([
      { $match: { ubikCode: { $type: 'string', $ne: '' } } },
      { $group: { _id: '$ubikCode', ids: { $push: '$_id' }, count: { $sum: 1 } } },
      { $match: { count: { $gt: 1 } } }
    ]).toArray();

    let correctedUbikDuplicates = 0;
    for (const group of duplicateUbikCodes) {
      for (const duplicateId of group.ids.slice(1)) {
        const candidate = await generateUniqueUbikCode(
          ordersForUbikCodes,
          duplicateId
        );
        const result = await ordersForUbikCodes.updateOne(
          { _id: duplicateId, ubikCode: group._id },
          { $set: { ubikCode: candidate } }
        );
        correctedUbikDuplicates += result.modifiedCount;
      }
    }

    await ordersForUbikCodes.createIndex(
      { ubikCode: 1 },
      {
        unique: true,
        name: 'orders_ubikCode_unique',
        partialFilterExpression: { ubikCode: { $type: 'string' } }
      }
    ).catch((err) => {
      err.criticalUbikCodeIndex = true;
      throw err;
    });

    if (migratedUbikCodes || correctedUbikDuplicates) {
      console.log(
        `[MongoDB] Códigos UBIK2: asignados=${migratedUbikCodes}, duplicados corregidos=${correctedUbikDuplicates}`
      );
    }

    if (missingInvoiceIds.length || duplicateInvoiceIds.length) {
      console.log(`[MongoDB] Facturas migradas: faltantes=${missingInvoiceIds.length}, grupos duplicados=${duplicateInvoiceIds.length}`);
    }

    await Promise.all([
      // Products
      db.collection('products').createIndex({ available: 1, featured: -1, createdAt: -1 }),
      db.collection('products').createIndex({ category: 1, createdAt: -1 }),
      db.collection('products').createIndex({ businessId: 1, createdAt: -1 }),
      db.collection('products').createIndex({ name: 'text', description: 'text' }, { name: 'products_text' }).catch(() => {}),
      db.collection('products').createIndex({ id: 1 }, { unique: true }).catch(() => {}),
      // Businesses
      db.collection('businesses').createIndex({ id: 1 }, { unique: true }).catch(() => {}),
      db.collection('businesses').createIndex({ name: 1 }),
      db.collection('businesses').createIndex({ userId: 1 }),
      // Users
      db.collection('users').createIndex({ email: 1 }, { unique: true }).catch(() => {}),
      db.collection('users').createIndex({ id: 1 }, { unique: true }).catch(() => {}),
      db.collection('users').createIndex({ resetToken: 1 }),
      db.collection('security_rate_limits').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      // BUSCO Y OFREZCO: bounded public listing, owner history and report/moderation queues.
      db.collection('busco_publications').createIndex({ id: 1 }, { unique: true, name: 'busco_publication_id_unique' }),
      db.collection('busco_publications').createIndex({ status: 1, createdAt: -1 }, { name: 'busco_publication_feed' }),
      db.collection('busco_publications').createIndex({ userId: 1, createdAt: -1 }, { name: 'busco_publication_owner' }),
      db.collection('busco_proposals').createIndex({ id: 1 }, { unique: true, name: 'busco_proposal_id_unique' }),
      db.collection('busco_proposals').createIndex({ recipientId: 1, createdAt: -1 }, { name: 'busco_proposal_inbox' }),
      db.collection('busco_proposals').createIndex({ senderId: 1, createdAt: -1 }, { name: 'busco_proposal_outbox' }),
      db.collection('busco_reports').createIndex({ id: 1 }, { unique: true, name: 'busco_report_id_unique' }),
      db.collection('busco_reports').createIndex({ status: 1, createdAt: -1 }, { name: 'busco_report_queue' }),
      db.collection('busco_reports').createIndex({ publicationId: 1, reportedBy: 1 }, { unique: true, name: 'busco_report_one_per_user' }),
      // Reviews
      db.collection('reviews').createIndex({ productId: 1, createdAt: -1 }),
      db.collection('reviews').createIndex({ businessId: 1, createdAt: -1 }),
      // Payments
      db.collection('payments').createIndex({ userId: 1, createdAt: -1 }),
      db.collection('payments').createIndex({ status: 1, createdAt: -1 }),
      // Monetization: deterministic IDs and lookup paths for moderation and dashboards.
      db.collection('advertisers').createIndex({ ownerUserId: 1 }, { unique: true, name: 'advertiser_owner_unique' }),
      db.collection('ad_campaigns').createIndex({ id: 1 }, { unique: true, name: 'ad_campaign_id_unique' }),
      db.collection('ad_campaigns').createIndex({ ownerUserId: 1, createdAt: -1 }),
      db.collection('monetization_payments').createIndex({ id: 1 }, { unique: true, name: 'monetization_payment_id_unique' }),
      db.collection('monetization_payments').createIndex({ campaignId: 1, status: 1 }),
      db.collection('brand_campaigns').createIndex({ id: 1 }, { unique: true, name: 'brand_campaign_id_unique' }),
      db.collection('brand_campaigns').createIndex({ status: 1, startsAt: 1, endsAt: 1 }),
      db.collection('affiliate_profiles').createIndex({ userId: 1 }, { unique: true, name: 'affiliate_profile_user_unique' }),
      db.collection('affiliate_links').createIndex({ code: 1 }, { unique: true, name: 'affiliate_link_code_unique' }),
      db.collection('affiliate_links').createIndex({ userId: 1, createdAt: -1 }),
      db.collection('affiliate_clicks').createIndex({ eventId: 1 }, { unique: true, name: 'affiliate_click_event_unique' }),
      db.collection('affiliate_clicks').createIndex({ userId: 1, createdAt: -1 }),
      db.collection('affiliate_commissions').createIndex({ id: 1 }, { unique: true, name: 'affiliate_commission_id_unique' }),
      db.collection('affiliate_commissions').createIndex({ orderId: 1 }, { unique: true, partialFilterExpression: { orderId: { $type: 'string' } }, name: 'affiliate_commission_order_unique' }),
      db.collection('affiliate_commissions').createIndex({ sourceKey: 1 }, { unique: true, partialFilterExpression: { sourceKey: { $type: 'string' } }, name: 'affiliate_commission_source_unique' }),
      db.collection('affiliate_payouts').createIndex({ id: 1 }, { unique: true, name: 'affiliate_payout_id_unique' }),
      db.collection('affiliate_payouts').createIndex({ userId: 1, status: 1, createdAt: -1 }),
      // Orders
      db.collection('orders').createIndex({ id: 1 }, { unique: true }).catch(() => {}),
      db.collection('settlement_ledger').createIndex({ publicInvoiceId: 1 }, { unique: true, name: 'settlement_invoice_unique' }).catch((err) => { console.error('[MongoDB] Error creando índice único settlement_ledger:', err?.message || err); err.criticalSettlementLedgerIndex = true; throw err; }),
      db.collection('orders').createIndex({ buyerId: 1, createdAt: -1 }),
      db.collection('orders').createIndex({ businessId: 1, createdAt: -1 }),
      db.collection('orders').createIndex({ status: 1, createdAt: -1 }),
      db.collection('orders').createIndex({ idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }).catch((err) => { console.error('[MongoDB] Error creando índice idempotencyKey:', err); throw err; }),
      // SMS de pagos: una referencia solo puede registrarse una vez por proveedor.
      db.collection('transfer_payment_events').createIndex(
        { provider: 1, transactionReference: 1 },
        {
          unique: true,
          name: 'transfer_payment_provider_reference_unique',
          partialFilterExpression: { transactionReference: { $type: 'string' } },
        }
      ).catch((err) => {
        console.error('[MongoDB] No se pudo crear el índice único de referencias SMS:', err?.message || err);
        err.criticalTransferPaymentReferenceIndex = true;
        throw err;
      }),
      // Crypto Invoices (own wallet payments)
      db.collection('crypto_invoices').createIndex({ id: 1 }, { unique: true }).catch(() => {}),
      db.collection('crypto_invoices').createIndex({ orderId: 1 }, { unique: true }).catch(() => {}),
      db.collection('crypto_invoices').createIndex({ buyerId: 1, createdAt: -1 }),
      db.collection('crypto_invoices').createIndex({ businessId: 1, status: 1 }),
      db.collection('crypto_invoices').createIndex({ status: 1, expiresAt: 1 }),
    ]);
    _indexesEnsured = true;
    console.log('[MongoDB] Índices creados/verificados');

    // === One-time soft migration: backfill businessType + country on existing businesses ===
    // Only sets values where missing; safe to re-run.
    try {
      const m1 = await db.collection('businesses').updateMany(
        { businessType: { $exists: false } },
        { $set: { businessType: 'tienda' } },
      );
      const m2 = await db.collection('businesses').updateMany(
        { country: { $exists: false } },
        { $set: { country: 'Cuba' } },
      );
      if (m1.modifiedCount || m2.modifiedCount) {
        console.log(`[MongoDB] Backfill negocios: businessType=${m1.modifiedCount}, country=${m2.modifiedCount}`);
      }
    } catch (e) {
      console.warn('[MongoDB] Backfill negocios falló (no crítico):', e?.message);
    }
  } catch (e) {
    if (
      e?.criticalTxHashIndex ||
      e?.criticalInvoiceIdIndex ||
      e?.criticalSettlementLedgerIndex ||
      e?.criticalTransferPaymentReferenceIndex ||
      e?.criticalUbikCodeIndex
    ) throw e;
    console.warn('[MongoDB] Error creando índices (no crítico):', e?.message);
  }
}

async function getDb() {
  if (!_client) {
    if (!_connectPromise) {
      _client = new MongoClient(MONGO_URL, {
        serverSelectionTimeoutMS: 5000,
        connectTimeoutMS: 5000,
        socketTimeoutMS: 10000,
      });

      _connectPromise = _client.connect().catch((err) => {
        console.error('[MongoDB] connect error:', err?.message || err);
        _client = null;
        _connectPromise = null;

        throw new Error(
          'No se pudo conectar a la base de datos. Verifica la variable de entorno MONGO_URL.'
        );
      });
    }

    await _connectPromise;
  }

  const db = _client.db(DB_NAME);

  if (!_indexesEnsured) {
    if (!_indexesPromise) {
      _indexesPromise = ensureIndexes(db).catch((err) => {
        _indexesPromise = null;
        throw err;
      });
    }
    await _indexesPromise;
    if (!_indexesEnsured) {
      _indexesPromise = null;
    }
  }

  return db;
}
function jsonCached(data, status = 200, maxAge = 60) {
  return NextResponse.json(data, {
    status,
    headers: {
      'Cache-Control': `public, max-age=${maxAge}, stale-while-revalidate=${maxAge * 2}`,
    },
  });
}

const CATEGORIES = [
  { id: 'electronica', name: 'Electrónica', icon: '📱', children: [
    { id: 'smartphones', name: 'Smartphones' },
    { id: 'audio', name: 'Audio y sonido' },
    { id: 'tv-video', name: 'TV y video' },
    { id: 'consolas', name: 'Consolas y videojuegos' },
    { id: 'accesorios-electronica', name: 'Accesorios' },
  ]},
  { id: 'vehiculos', name: 'Vehículos y transporte', icon: '🚗', children: [
    { id: 'autos', name: 'Autos' },
    { id: 'motos', name: 'Motos' },
    { id: 'bicicletas', name: 'Bicicletas' },
    { id: 'repuestos', name: 'Repuestos y accesorios' },
    { id: 'camiones', name: 'Camiones y maquinaria' },
  ]},
  { id: 'juguetes', name: 'Juguetes', icon: '🧸', children: [
    { id: 'juguetes-ninos', name: 'Para niños' },
    { id: 'juguetes-ninas', name: 'Para niñas' },
    { id: 'didacticos', name: 'Didácticos' },
    { id: 'peluches', name: 'Peluches' },
  ]},
  { id: 'higiene', name: 'Higiene', icon: '🧼', children: [
    { id: 'higiene-personal', name: 'Personal' },
    { id: 'limpieza-hogar', name: 'Limpieza del hogar' },
    { id: 'cosmetica', name: 'Cosmética' },
  ]},
  { id: 'tecnologia', name: 'Tecnología', icon: '💻', children: [
    { id: 'computadoras', name: 'Computadoras' },
    { id: 'laptops', name: 'Laptops' },
    { id: 'tablets', name: 'Tablets' },
    { id: 'componentes', name: 'Componentes y partes' },
    { id: 'accesorios-tec', name: 'Accesorios' },
  ]},
  { id: 'hogar', name: 'Hogar', icon: '🏠', children: [
    { id: 'muebles', name: 'Muebles' },
    { id: 'decoracion', name: 'Decoración' },
    { id: 'electrodomesticos', name: 'Electrodomésticos' },
    { id: 'cocina', name: 'Cocina y vajilla' },
    { id: 'iluminacion', name: 'Iluminación' },
  ]},
  { id: 'herramientas', name: 'Herramientas', icon: '🔧', children: [
    { id: 'manuales', name: 'Manuales' },
    { id: 'electricas', name: 'Eléctricas' },
    { id: 'industriales', name: 'Industriales' },
    { id: 'jardineria', name: 'Jardinería' },
  ]},
  { id: 'mascotas', name: 'Mascotas', icon: '🐾', children: [
    { id: 'perros', name: 'Perros' },
    { id: 'gatos', name: 'Gatos' },
    { id: 'aves', name: 'Aves' },
    { id: 'accesorios-mascotas', name: 'Accesorios y alimentos' },
  ]},
  { id: 'salud', name: 'Salud', icon: '⚕️', children: [
    { id: 'medicamentos', name: 'Medicamentos' },
    { id: 'suplementos', name: 'Suplementos' },
    { id: 'equipos-medicos', name: 'Equipos médicos' },
  ]},
  { id: 'servicios', name: 'Servicios', icon: '🛠️', children: [
    { id: 'diseno', name: 'Diseño' },
    { id: 'marketing', name: 'Marketing' },
    { id: 'reparaciones-serv', name: 'Reparaciones' },
    { id: 'consultoria', name: 'Consultoría' },
    { id: 'eventos', name: 'Eventos y catering' },
    { id: 'transporte-serv', name: 'Transporte' },
  ]},
  { id: 'empleo', name: 'Empleo', icon: '💼', children: [
    { id: 'oferta-empleo', name: 'Ofertas de trabajo' },
    { id: 'busco-empleo', name: 'Busco empleo' },
    { id: 'freelance', name: 'Freelance / Por proyecto' },
  ]},
  { id: 'bienesraices', name: 'Bienes raíces', icon: '🏘️', children: [
    { id: 'venta-casas', name: 'Venta de casas' },
    { id: 'alquiler', name: 'Alquileres' },
    { id: 'terrenos', name: 'Terrenos' },
    { id: 'locales', name: 'Locales comerciales' },
  ]},
  { id: 'ropa', name: 'Ropa y accesorios', icon: '👕', children: [
    { id: 'mujer', name: 'Mujer' },
    { id: 'hombre', name: 'Hombre' },
    { id: 'ninos', name: 'Niños' },
    { id: 'calzado', name: 'Calzado' },
    { id: 'accesorios-ropa', name: 'Accesorios' },
  ]},
  { id: 'alimentos', name: 'Alimentos', icon: '🍴', children: [
    { id: 'restaurantes', name: 'Restaurantes' },
    { id: 'cafeterias', name: 'Cafeterías' },
    { id: 'comida-rapida', name: 'Comida rápida' },
    { id: 'reposteria', name: 'Repostería y panadería' },
    { id: 'productos-alimenticios', name: 'Productos alimenticios' },
  ]},
  { id: 'deportes', name: 'Deportes', icon: '⚽', children: [
    { id: 'futbol', name: 'Fútbol' },
    { id: 'baseball', name: 'Béisbol' },
    { id: 'gym', name: 'Gimnasio y fitness' },
    { id: 'outdoor', name: 'Aire libre' },
  ]},
  { id: 'educacion', name: 'Educación', icon: '📚', children: [
    { id: 'clases-particulares', name: 'Clases particulares' },
    { id: 'cursos', name: 'Cursos online' },
    { id: 'libros', name: 'Libros' },
    { id: 'idiomas', name: 'Idiomas' },
  ]},
  { id: 'reparaciones', name: 'Reparaciones', icon: '🔨', children: [
    { id: 'rep-electronica', name: 'Electrónica' },
    { id: 'rep-electrodomesticos', name: 'Electrodomésticos' },
    { id: 'rep-vehiculos', name: 'Vehículos' },
    { id: 'rep-hogar', name: 'Plomería / Electricidad' },
  ]},
  { id: 'turismo', name: 'Turismo', icon: '✈️', children: [
    { id: 'hospedaje', name: 'Hospedaje' },
    { id: 'tours', name: 'Tours y excursiones' },
    { id: 'transporte-turismo', name: 'Transporte turístico' },
  ]},
  { id: 'otros', name: 'Otros', icon: '📦', children: [] },
];

// Business types (visible on biz cards & filters; never required for legacy biz).
const BUSINESS_TYPES = [
  { id: 'tienda', name: 'Tienda física', icon: '🏬' },
  { id: 'online', name: 'Tienda online', icon: '🛒' },
  { id: 'servicio', name: 'Servicio profesional', icon: '🛠️' },
  { id: 'restaurante', name: 'Restaurante / Cafetería', icon: '🍴' },
  { id: 'mayorista', name: 'Mayorista', icon: '📦' },
  { id: 'particular', name: 'Particular / Persona', icon: '👤' },
];

// Allowed currencies (display labels only — no FX conversion in phase 1).
const CURRENCIES = [
  { id: 'CUP', name: 'CUP — Peso cubano', flag: '🇨🇺' },
  { id: 'MLC', name: 'MLC — Moneda libremente convertible', flag: '💳' },
  { id: 'USD', name: 'USD — Dólar', flag: '🇺🇸' },
  { id: 'EUR', name: 'EUR — Euro', flag: '🇪🇺' },
  { id: 'GBP', name: 'GBP — Libra', flag: '🇬🇧' },
  { id: 'CAD', name: 'CAD — Dólar canadiense', flag: '🇨🇦' },
  { id: 'MXN', name: 'MXN — Peso mexicano', flag: '🇲🇽' },
  { id: 'USDT', name: 'USDT — Tether (cripto)', flag: '💎' },
  { id: 'USDC', name: 'USDC — Dólar digital (cripto)', flag: '💠' },
];

function json(data, status = 200) {
  return NextResponse.json(data, { status });
}

function getUserFromToken(request) {
  const auth = request.headers.get('authorization') || '';
  const token = auth.replace('Bearer ', '').trim();
  if (!token) return null;
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch (e) {
    return null;
  }
}

function isConfiguredAdmin(user) {
  const configuredEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  return Boolean(configuredEmail && user?.email?.trim().toLowerCase() === configuredEmail);
}

async function requireUser(request) {
  const tok = getUserFromToken(request);
  if (!tok) return { error: json({ error: 'No autorizado' }, 401) };
  const db = await getDb();
  const user = await db.collection('users').findOne({ id: tok.id });
  if (!user) return { error: json({ error: 'Usuario no encontrado' }, 401) };
  // ADMIN_EMAIL is a server-side allowlist; normal password authentication is still required.
  return { user: isConfiguredAdmin(user) ? { ...user, role: 'admin' } : user };
}

async function requireAdmin(request) {
  const r = await requireUser(request);
  if (r.error) return r;
  if (r.user.role !== 'admin') return { error: json({ error: 'Solo administradores' }, 403) };
  return r;
}

async function getSettings(db) {
  let s = await db.collection('settings').findOne({ id: 'global' });
  if (!s) {
    s = {
      id: 'global',
      usdcWallet: 'TXyZ123ExampleUSDCWalletAddressChangeMe',
      usdcNetwork: 'TRC20',
      transfermovilNumber: '+5355000000',
      transfermovilName: 'UBIK2 YEMG',
      premiumPriceUSD: 9.99,
      sellerSalesEnabled: true,
      contactPhone: '+5359195051',
      contactEmail: 'UBIK2YEMG@gmail.com',
      usdRate: 120, // CUP per USD for crypto payment conversion
      updatedAt: new Date().toISOString(),
    };
    await db.collection('settings').insertOne(s);
  }
  return s;
}

// SMS Gateway: inicializa los índices una sola vez por proceso.
let smsGatewayIndexesPromise = null;

async function ensureSmsGatewayIndexes(db) {
  if (!smsGatewayIndexesPromise) {
    smsGatewayIndexesPromise = Promise.all([
      db.collection('sms_gateway_devices').createIndex(
        { businessId: 1 },
        {
          unique: true,
          name: 'sms_gateway_one_active_device_per_business',
          partialFilterExpression: { status: 'active' },
        }
      ),
      db.collection('sms_gateway_activation_codes').createIndex(
        { codeHash: 1 },
        { unique: true, name: 'sms_gateway_activation_code_hash_unique' }
      ),
      db.collection('sms_gateway_devices').createIndex(
        { tokenHash: 1 },
        {
          unique: true,
          name: 'sms_gateway_device_token_hash_unique',
          partialFilterExpression: { tokenHash: { $type: 'string' } },
        }
      ),
      db.collection('sms_gateway_events').createIndex(
        { deviceId: 1, eventId: 1 },
        { unique: true, name: 'sms_gateway_device_event_unique' }
      ),
    ]).catch((error) => {
      smsGatewayIndexesPromise = null;
      throw error;
    });
  }

  await smsGatewayIndexesPromise;
}

// ROUTER
async function route(request, method, path) {
  // Health endpoint - does NOT touch DB so K8s probes always pass
  if (path[0] === 'health' && method === 'GET') {
    return json({ ok: true, ts: Date.now() });
  }

  const db = await getDb();
  const url = new URL(request.url);

  // ===== BUSCO Y OFREZCO =====
  // Publications are separate from inventory products: an offer is not automatically
  // a purchasable catalog item and a request never reserves stock.
  if (path[0] === 'busco') {
    const publicProjection = { _id: 0, userId: 0, moderationNotes: 0, moderationNote: 0, moderatedBy: 0, moderatedAt: 0 };
    if (path[1] === 'publications' && method === 'GET') {
      const publicationId = path[2];
      if (publicationId) {
        const publication = await db.collection('busco_publications').findOne(
          { id: publicationId, status: 'active' },
          { projection: publicProjection }
        );
        return publication ? json({ publication }) : json({ error: 'Publicación no encontrada.' }, 404);
      }

      const kind = url.searchParams.get('kind') || '';
      const category = url.searchParams.get('category') || '';
      const province = url.searchParams.get('province') || '';
      const municipality = url.searchParams.get('municipality') || '';
      const q = String(url.searchParams.get('q') || '').trim().slice(0, 100);
      const pageNumber = Math.max(1, Math.min(1000, Number.parseInt(url.searchParams.get('page') || '1', 10) || 1));
      const pageSize = Math.max(1, Math.min(40, Number.parseInt(url.searchParams.get('limit') || '20', 10) || 20));
      const filter = { status: 'active' };
      if (BUSCO_KINDS.includes(kind)) filter.kind = kind;
      if (BUSCO_CATEGORIES.includes(category)) filter.category = category;
      if (province) filter.province = province;
      if (municipality && province && isValidCubanLocation(province, municipality)) filter.municipality = municipality;
      if (q) {
        const escaped = q.replace(/[.*+?^$|{}()[\]\\]/g, (character) => '\\' + character);
        filter.$or = [
          { title: { $regex: escaped, $options: 'i' } },
          { description: { $regex: escaped, $options: 'i' } },
        ];
      }
      const [publications, total] = await Promise.all([
        db.collection('busco_publications').find(filter, { projection: publicProjection })
          .sort({ createdAt: -1 }).skip((pageNumber - 1) * pageSize).limit(pageSize).toArray(),
        db.collection('busco_publications').countDocuments(filter),
      ]);
      return json({ publications, total, page: pageNumber, limit: pageSize, hasMore: pageNumber * pageSize < total });
    }

    if (path[1] === 'publications' && !path[2] && method === 'POST') {
      const { user, error } = await requireUser(request);
      if (error) return error;
      const ip = getClientIP(request);
      const limit = await rateLimit(db, ip, 'busco-publication', 8, 60 * 1000);
      if (!limit.allowed) return json({ error: 'Has publicado demasiado rápido. Inténtalo más tarde.', retryAfter: limit.retryAfter }, 429);

      let body;
      try { body = await request.json(); } catch { return json({ error: 'JSON inválido.' }, 400); }
      const schema = z.object({
        kind: z.enum(BUSCO_KINDS),
        category: z.enum(BUSCO_CATEGORIES),
        operation: z.enum(BUSCO_OPERATIONS),
        title: z.string().trim().min(4).max(120),
        description: z.string().trim().min(8).max(2000),
        province: z.string().trim().min(2).max(80),
        municipality: z.string().trim().min(2).max(80),
        price: z.number().positive().max(100000000).optional(),
        currency: z.enum(['CUP', 'MLC', 'USD', 'EUR']).default('CUP'),
        quantity: z.number().int().min(1).max(100000).default(1),
        condition: z.enum(['nuevo', 'usado', 'no_aplica']).default('no_aplica'),
        imageUrl: z.string().url().max(1000).optional(),
      });
      const parsed = schema.safeParse(body || {});
      if (!parsed.success) return json({ error: 'Datos de publicación inválidos.', details: parsed.error.flatten().fieldErrors }, 400);
      const data = parsed.data;
      if (!isValidCubanLocation(data.province, data.municipality)) return json({ error: 'Selecciona una provincia y municipio válidos de Cuba.' }, 400);
      const allowedOperations = data.kind === 'busco'
        ? ['comprar', 'intercambiar', 'regalar', 'prestar', 'contratar', 'trabajar']
        : ['vender', 'intercambiar', 'regalar', 'prestar', 'trabajar'];
      if (!allowedOperations.includes(data.operation)) return json({ error: 'La modalidad no corresponde al tipo de publicación.' }, 400);
      const now = new Date().toISOString();
      const publication = {
        id: uuidv4(),
        userId: user.id,
        authorName: String(user.name || user.businessName || 'Usuario UBIK2YEMG').slice(0, 100),
        businessId: user.businessId || null,
        kind: data.kind,
        category: data.category,
        operation: data.operation,
        title: data.title,
        description: data.description,
        province: data.province,
        municipality: data.municipality,
        ...(data.price !== undefined ? { price: data.price } : {}),
        currency: data.currency,
        quantity: data.quantity,
        condition: data.condition,
        ...(data.imageUrl ? { imageUrl: data.imageUrl } : {}),
        status: 'active',
        createdAt: now,
        updatedAt: now,
      };
      await db.collection('busco_publications').insertOne(publication);
      const { _id, userId, ...publicPublication } = publication;
      return json({ publication: publicPublication }, 201);
    }

    if (path[1] === 'mine' && method === 'GET') {
      const { user, error } = await requireUser(request);
      if (error) return error;
      const [publications, incomingProposals, outgoingProposals] = await Promise.all([
        db.collection('busco_publications')
          .find({ userId: user.id }, { projection: publicProjection })
          .sort({ createdAt: -1 }).limit(100).toArray(),
        db.collection('busco_proposals')
          .find({ recipientId: user.id }, { projection: { _id: 0 } })
          .sort({ createdAt: -1 }).limit(100).toArray(),
        db.collection('busco_proposals')
          .find({ senderId: user.id }, { projection: { _id: 0 } })
          .sort({ createdAt: -1 }).limit(100).toArray(),
      ]);
      return json({ publications, incomingProposals, outgoingProposals });
    }

    if (path[1] === 'matches' && method === 'GET') {
      const { user, error } = await requireUser(request);
      if (error) return error;
      const [myNeeds, myOffers, otherNeeds, otherOffers] = await Promise.all([
        db.collection('busco_publications').find({ userId: user.id, kind: 'busco', status: 'active' }, { projection: publicProjection }).sort({ createdAt: -1 }).limit(30).toArray(),
        db.collection('busco_publications').find({ userId: user.id, kind: 'ofrezco', status: 'active' }, { projection: publicProjection }).sort({ createdAt: -1 }).limit(30).toArray(),
        db.collection('busco_publications').find({ userId: { $ne: user.id }, kind: 'busco', status: 'active' }, { projection: publicProjection }).sort({ createdAt: -1 }).limit(300).toArray(),
        db.collection('busco_publications').find({ userId: { $ne: user.id }, kind: 'ofrezco', status: 'active' }, { projection: publicProjection }).sort({ createdAt: -1 }).limit(300).toArray(),
      ]);
      const matches = [];
      for (const need of myNeeds) {
        for (const offer of otherOffers) {
          const score = scoreBuscoMatch(need, offer);
          if (score >= 45) matches.push({ direction: 'offer_for_my_need', needId: need.id, needTitle: need.title, offer, score });
        }
      }
      for (const offer of myOffers) {
        for (const need of otherNeeds) {
          const score = scoreBuscoMatch(need, offer);
          if (score >= 45) matches.push({ direction: 'my_offer_for_need', needId: need.id, needTitle: need.title, offer: need, score });
        }
      }
      matches.sort((a, b) => b.score - a.score);
      return json({ matches: matches.slice(0, 50) });
    }

    if (path[1] === 'proposals' && !path[2] && method === 'POST') {
      const { user, error } = await requireUser(request);
      if (error) return error;
      const limit = await rateLimit(db, getClientIP(request), 'busco-proposal', 20, 60 * 1000);
      if (!limit.allowed) return json({ error: 'Demasiadas propuestas. Inténtalo más tarde.', retryAfter: limit.retryAfter }, 429);
      let body;
      try { body = await request.json(); } catch { return json({ error: 'JSON inválido.' }, 400); }
      const publicationId = String(body?.publicationId || '').trim().slice(0, 100);
      const message = String(body?.message || '').trim().slice(0, 1000);
      if (!publicationId || message.length < 3) return json({ error: 'Indica la publicación y escribe un mensaje.' }, 400);
      const publication = await db.collection('busco_publications').findOne({ id: publicationId, status: 'active' });
      if (!publication) return json({ error: 'La publicación ya no está disponible.' }, 404);
      if (publication.userId === user.id) return json({ error: 'No puedes responder a tu propia publicación.' }, 400);
      const proposal = {
        id: uuidv4(),
        publicationId,
        publicationTitle: publication.title,
        senderId: user.id,
        senderName: String(user.name || 'Usuario').slice(0, 100),
        recipientId: publication.userId,
        message,
        status: 'pending',
        createdAt: new Date().toISOString(),
      };
      await db.collection('busco_proposals').insertOne(proposal);
      const { _id, ...publicProposal } = proposal;
      return json({ proposal: publicProposal }, 201);
    }

    if (path[1] === 'proposals' && path[2] && method === 'PUT') {
      const { user, error } = await requireUser(request);
      if (error) return error;
      let body;
      try { body = await request.json(); } catch { return json({ error: 'JSON inválido.' }, 400); }
      if (!['accepted', 'rejected'].includes(body?.status)) return json({ error: 'Estado de propuesta inválido.' }, 400);
      const result = await db.collection('busco_proposals').updateOne(
        { id: path[2], recipientId: user.id, status: 'pending' },
        { $set: { status: body.status, updatedAt: new Date().toISOString() } }
      );
      if (!result.modifiedCount) return json({ error: 'Propuesta no encontrada o ya revisada.' }, 404);
      return json({ ok: true, status: body.status });
    }

    if (path[1] === 'publications' && path[2] && method === 'PUT') {
      const { user, error } = await requireUser(request);
      if (error) return error;
      let body;
      try { body = await request.json(); } catch { return json({ error: 'JSON inválido.' }, 400); }
      if (!['active', 'closed'].includes(body?.status)) return json({ error: 'Estado de publicación inválido.' }, 400);
      const result = await db.collection('busco_publications').updateOne(
        { id: path[2], userId: user.id, status: { $in: ['active', 'closed'] } },
        { $set: { status: body.status, updatedAt: new Date().toISOString() } }
      );
      if (!result.matchedCount) return json({ error: 'Publicación no encontrada.' }, 404);
      return json({ ok: true, status: body.status });
    }

    // Authenticated users can report an active listing once; reports are private.
    if (path[1] === 'reports' && !path[2] && method === 'POST') {
      const { user, error } = await requireUser(request);
      if (error) return error;
      const limit = await rateLimit(db, getClientIP(request), 'busco-report', 5, 60 * 60 * 1000);
      if (!limit.allowed) return json({ error: 'Has enviado demasiadas denuncias. Inténtalo más tarde.', retryAfter: limit.retryAfter }, 429);
      let body;
      try { body = await request.json(); } catch { return json({ error: 'JSON inválido.' }, 400); }
      const publicationId = String(body?.publicationId || '').trim().slice(0, 100);
      const reason = String(body?.reason || '');
      const details = String(body?.details || '').trim().slice(0, 1000);
      if (!publicationId || !['fraud', 'misleading', 'prohibited', 'spam', 'other'].includes(reason)) {
        return json({ error: 'Indica una publicación y un motivo válido.' }, 400);
      }
      const publication = await db.collection('busco_publications').findOne({ id: publicationId, status: 'active' }, { projection: { id: 1, userId: 1 } });
      if (!publication) return json({ error: 'Publicación no encontrada o no disponible.' }, 404);
      if (publication.userId === user.id) return json({ error: 'No puedes denunciar tu propia publicación.' }, 400);
      const report = {
        id: uuidv4(),
        publicationId,
        reportedBy: user.id,
        reason,
        details,
        status: 'pending',
        createdAt: new Date().toISOString(),
      };
      try {
        await db.collection('busco_reports').insertOne(report);
      } catch (insertError) {
        if (insertError?.code === 11000) return json({ error: 'Ya has denunciado esta publicación.' }, 409);
        throw insertError;
      }
      return json({ ok: true, message: 'Denuncia enviada para revisión.' }, 201);
    }
  }


  const getAffiliateRates = async () => {
    const saved = await db.collection('monetization_settings').findOne({ _id: 'affiliate_program' });
    try { return normalizeAffiliateRates(saved?.rates || DEFAULT_AFFILIATE_RATES); }
    catch (error) { console.error('[Affiliate] Configuración inválida; usando valores predeterminados:', error?.message); return normalizeAffiliateRates(); }
  };

  const DEFAULT_MONETIZATION_FEATURES = { affiliatesEnabled: true, advertisingEnabled: true, brandCampaignsEnabled: true };
  const getMonetizationFeatures = async () => {
    const saved = await db.collection('monetization_settings').findOne({ _id: 'affiliate_program' }, { projection: { features: 1 } });
    return { ...DEFAULT_MONETIZATION_FEATURES, ...(saved?.features || {}) };
  };

  // Public read-only flags so the marketplace can hide disabled monetization entry points.
  if (path[0] === 'monetization' && path[1] === 'features' && method === 'GET') {
    return json({ features: await getMonetizationFeatures() });
  }

  const resolveAffiliateAttribution = async (code, excludedUserId) => {
    if (!(await getMonetizationFeatures()).affiliatesEnabled) return null;
    const normalized = String(code || '').trim().toUpperCase();
    if (!/^[A-F0-9]{12}$/.test(normalized)) return null;
    const link = await db.collection('affiliate_links').findOne({ code: normalized, userId: { $ne: excludedUserId } });
    if (!link) return null;
    const profile = await db.collection('affiliate_profiles').findOne({ userId: link.userId, status: 'active' });
    if (!profile) return null;
    return { affiliateUserId: link.userId, affiliateLinkId: link.id, code: link.code, attributedAt: new Date().toISOString() };
  };

  const recordAffiliateCommission = async ({ sourceType, sourceId, order = null, campaign = null, payment = null }) => {
    const features = await getMonetizationFeatures();
    if (!features.affiliatesEnabled) return null;
    if (sourceType === 'advertising' && !features.advertisingEnabled) return null;
    if (['brand', 'brand_campaign'].includes(sourceType) && !features.brandCampaignsEnabled) return null;
    const attribution = order?.affiliateAttribution || campaign?.affiliateAttribution;
    if (!attribution?.affiliateUserId) return null;
    if (sourceType === 'marketplace') {
      const latest = await db.collection('orders').findOne({ id: sourceId }, { projection: { status: 1, paymentStatus: 1 } });
      if (!latest || latest.paymentStatus !== 'paid' || ['cancelled', 'payment_failed'].includes(latest.status)) return null;
    }
    const sourceKey = `${sourceType}:${sourceId}`;
    const rates = await getAffiliateRates();
    const rateBps = sourceType === 'marketplace' ? rates.marketplaceBps : sourceType === 'advertising' ? rates.advertisingBps : rates.brandCampaignBps;
    const baseAmount = sourceType === 'marketplace' ? Number(order?.subtotal || 0) : Number(payment?.amount ?? campaign?.budget ?? 0);
    const currency = order?.currency || payment?.currency || campaign?.currency || 'CUP';
    const amount = calculateAffiliateCommission(baseAmount, rateBps, currency);
    if (!Number.isFinite(baseAmount) || baseAmount <= 0 || amount <= 0) return null;
    const commission = { id: uuidv4(), sourceKey, sourceType, sourceId, ...(sourceType === 'marketplace' ? { orderId: sourceId } : {}), userId: attribution.affiliateUserId, affiliateLinkId: attribution.affiliateLinkId, amount, currency, baseAmount, commissionRateBps: rateBps, status: 'pending', createdAt: new Date().toISOString(), createdBy: 'system' };
    try {
      await db.collection('affiliate_commissions').insertOne(commission);
      if (sourceType === 'marketplace') {
        const latest = await db.collection('orders').findOne({ id: sourceId }, { projection: { status: 1, paymentStatus: 1 } });
        if (!latest || latest.paymentStatus !== 'paid' || ['cancelled', 'payment_failed'].includes(latest.status)) {
          await db.collection('affiliate_commissions').updateOne(
            { id: commission.id, status: 'pending' },
            { $set: { status: 'reversed', reversedAt: new Date().toISOString(), reversalReason: 'order_not_eligible' } }
          );
          return null;
        }
      }
      return commission;
    } catch (error) { if (error?.code === 11000) return null; throw error; }
  };

  // ===== SMS GATEWAY PRIVADO: activación por negocio y recepción en revisión =====
  if (!JWT_SECRET && path[0] === 'sms-gateway') {
    return json({ error: 'SMS Gateway no configurado: falta JWT_SECRET.' }, 503);
  }
  const gatewayHash = (value) => createHmac('sha256', JWT_SECRET)
    .update(`ubik2-sms-gateway:v1:${String(value)}`)
    .digest('hex');

  const gatewayBusinessForUser = async (user, requestedBusinessId = '') => {
    if (user.role === 'admin') {
      const id = String(requestedBusinessId || '').trim();
      if (!id) return { error: json({ error: 'Falta businessId.' }, 400) };
      const business = await db.collection('businesses').findOne({ id });
      if (!business) return { error: json({ error: 'Negocio no encontrado.' }, 404) };
      return { business };
    }
    if (user.accountType !== 'seller' || !user.businessId) {
      return { error: json({ error: 'Se requiere una cuenta de vendedor con negocio asociado.' }, 403) };
    }
    const business = await db.collection('businesses').findOne({
      id: user.businessId,
      userId: user.id,
    });
    if (!business) return { error: json({ error: 'No se encontró el negocio asociado.' }, 403) };
    return { business };
  };

  const gatewayEnabledProviders = (business) => {
    const providers = [];
    if (business.transfermovilEnabled === true) providers.push('transfermovil');
    if (business.enzonaEnabled === true) providers.push('enzona');
    return providers;
  };

  const gatewayPaymentSnapshot = (business) => {
    const providers = gatewayEnabledProviders(business);
    const digits = (value) => String(value || '').replace(/\D/g, '');
    const transferPhone = business.transfermovilEnabled === true
      ? digits(business.transfermovilVerificationPhone)
      : '';
    const enzonaPhone = business.enzonaEnabled === true
      ? digits(business.enzonaPhone)
      : '';

    if (providers.includes('transfermovil') && !transferPhone) {
      return { error: 'Falta el móvil receptor de Transfermóvil. Configura la línea que recibe los SMS.' };
    }
    if (providers.includes('enzona') && !enzonaPhone) {
      return { error: 'Falta el móvil receptor de EnZona.' };
    }
    if (providers.length === 2 && transferPhone !== enzonaPhone) {
      return { error: 'Transfermóvil y EnZona deben usar el mismo móvil físico para una sola APK.' };
    }

    const snapshot = {
      providers,
      transfermovil: providers.includes('transfermovil') ? {
        phone: transferPhone,
        number: String(business.transfermovilNumber || '').trim(),
        account: String(business.transfermovilAccount || '').trim(),
        name: String(business.transfermovilName || '').trim(),
      } : null,
      enzona: providers.includes('enzona') ? {
        phone: enzonaPhone,
        cardNumber: String(business.enzonaCardNumber || '').trim(),
        recipient: String(business.enzonaRecipient || '').trim(),
      } : null,
    };

    return {
      snapshot,
      fingerprint: gatewayHash(JSON.stringify(snapshot)),
    };
  };

  // POST /api/sms-gateway/activation-codes
  if (path[0] === 'sms-gateway' && path[1] === 'activation-codes' &&
      method === 'POST' && path.length === 2) {
    const { user, error } = await requireUser(request);
    if (error) return error;
    let body;
    try { body = await request.json(); } catch {
      return json({ error: 'JSON inválido.' }, 400);
    }
    const { business, error: businessError } =
      await gatewayBusinessForUser(user, body?.businessId);
    if (businessError) return businessError;
    const enabledProviders = gatewayEnabledProviders(business);
    if (!enabledProviders.length) {
      return json({ error: 'Habilita Transfermóvil o EnZona en la configuración del negocio.' }, 400);
    }

    const paymentSnapshot = gatewayPaymentSnapshot(business);
    if (paymentSnapshot.error) return json({ error: paymentSnapshot.error }, 400);

    await ensureSmsGatewayIndexes(db);

    const devices = db.collection('sms_gateway_devices');
    const codes = db.collection('sms_gateway_activation_codes');

    const activeDevice = await devices.findOne({ businessId: business.id, status: 'active' });
    if (activeDevice) {
      return json({
        error: 'Este negocio ya tiene un teléfono activo. Revoca el dispositivo anterior antes de cambiarlo.',
        activeDevice: {
          id: activeDevice.id,
          deviceName: activeDevice.deviceName || null,
          activatedAt: activeDevice.activatedAt,
        },
      }, 409);
    }

    const code = randomBytes(10).toString('hex').toUpperCase();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 10 * 60 * 1000);
    await codes.updateMany(
      { businessId: business.id, status: 'active' },
      { $set: { status: 'revoked', revokedAt: now.toISOString() } }
    );
    await codes.insertOne({
      id: uuidv4(),
      businessId: business.id,
      codeHash: gatewayHash(code),
      enabledProviders,
      paymentFingerprint: paymentSnapshot.fingerprint,
      status: 'active',
      createdBy: user.id,
      createdAt: now.toISOString(),
      expiresAt: expiresAt.toISOString(),
    });
    return json({
      ok: true,
      activationCode: code,
      expiresAt: expiresAt.toISOString(),
      enabledProviders,
      message: 'Código de un solo uso. Caduca en 10 minutos.',
    }, 201);
  }

  // POST /api/sms-gateway/activate — código de un solo uso.
  if (path[0] === 'sms-gateway' && path[1] === 'activate' &&
      method === 'POST' && path.length === 2) {
    let body;
    try { body = await request.json(); } catch {
      return json({ error: 'JSON inválido.' }, 400);
    }
    const activationCode = String(body?.activationCode || '')
      .trim().replace(/[\s-]/g, '').toUpperCase();
    const deviceName = String(body?.deviceName || 'Teléfono Android').trim().slice(0, 80);
    if (!/^[A-F0-9]{20}$/.test(activationCode)) {
      return json({ error: 'Código de activación inválido.' }, 400);
    }

    const codes = db.collection('sms_gateway_activation_codes');
    const devices = db.collection('sms_gateway_devices');

    const now = new Date();
    const codeFilter = {
      codeHash: gatewayHash(activationCode),
      status: 'active',
      expiresAt: { $gt: now.toISOString() },
    };

    const pendingCode = await codes.findOne(codeFilter);
    if (!pendingCode) {
      return json({ error: 'Código inválido, vencido o ya utilizado.' }, 401);
    }

    await ensureSmsGatewayIndexes(db);

    const business = await db.collection('businesses').findOne({
      id: pendingCode.businessId,
    });
    if (!business) {
      return json({ error: 'El negocio asociado al código ya no existe.' }, 404);
    }

    const currentSnapshot = gatewayPaymentSnapshot(business);
    if (currentSnapshot.error) return json({ error: currentSnapshot.error }, 409);

    const currentlyEnabled = gatewayEnabledProviders(business);
    const codeProviders = Array.isArray(pendingCode.enabledProviders)
      ? pendingCode.enabledProviders
      : [];
    const sameProviders = codeProviders.length === currentlyEnabled.length &&
      codeProviders.every((provider, index) => provider === currentlyEnabled[index]);

    if (!sameProviders || !pendingCode.paymentFingerprint ||
        pendingCode.paymentFingerprint !== currentSnapshot.fingerprint) {
      return json({
        error: 'La configuración de pagos cambió después de generar el código. Genera uno nuevo.',
      }, 409);
    }

    const allowedProviders = currentlyEnabled;

    const codeRecord = await codes.findOneAndUpdate(
      codeFilter,
      { $set: { status: 'consumed', consumedAt: now.toISOString() } },
      { returnDocument: 'after' }
    );
    if (!codeRecord) {
      return json({ error: 'Código inválido, vencido o ya utilizado.' }, 401);
    }

    const token = randomBytes(32).toString('base64url');
    const device = {
      id: uuidv4(),
      businessId: business.id,
      deviceName,
      tokenHash: gatewayHash(token),
      enabledProviders: allowedProviders,
      paymentFingerprint: currentSnapshot.fingerprint,
      status: 'active',
      activatedAt: now.toISOString(),
      lastSeenAt: now.toISOString(),
    };
    try {
      await devices.insertOne(device);
    } catch (e) {
      if (e?.code === 11000) {
        return json({
          error: 'Este negocio ya tiene un teléfono activo. Revoca el anterior antes de activar otro.',
        }, 409);
      }
      throw e;
    }
    return json({
      ok: true,
      deviceId: device.id,
      token,
      businessId: business.id,
      enabledProviders: allowedProviders,
      message: 'Guarda el token de forma segura. No volverá a mostrarse.',
    }, 201);
  }

  // GET /api/sms-gateway/devices y DELETE /api/sms-gateway/devices/:id
  if (path[0] === 'sms-gateway' && path[1] === 'devices' &&
      ((method === 'GET' && path.length === 2) ||
       (method === 'DELETE' && path.length === 3))) {
    const { user, error } = await requireUser(request);
    if (error) return error;
    const requestedBusinessId = user.role === 'admin'
      ? (url.searchParams.get('businessId') || '')
      : '';
    const { business, error: businessError } =
      await gatewayBusinessForUser(user, requestedBusinessId);
    if (businessError) return businessError;
    await ensureSmsGatewayIndexes(db);
    const devices = db.collection('sms_gateway_devices');
    if (method === 'GET') {
      const list = await devices.find(
        { businessId: business.id },
        { projection: { _id: 0, tokenHash: 0 } }
      ).sort({ activatedAt: -1 }).toArray();
      return json({ devices: list });
    }
    const device = await devices.findOne({ id: path[2], businessId: business.id });
    if (!device) return json({ error: 'Dispositivo no encontrado.' }, 404);
    if (device.status !== 'active') return json({ ok: true, status: device.status });
    await devices.updateOne(
      { id: device.id, businessId: business.id, status: 'active' },
      {
        $set: {
          status: 'revoked',
          revokedAt: new Date().toISOString(),
          revokedBy: user.id,
        },
        $unset: { tokenHash: '' },
      }
    );
    return json({ ok: true, status: 'revoked' });
  }

  // POST /api/sms-gateway/events — registra SMS y concilia coincidencias seguras.
  if (path[0] === 'sms-gateway' && path[1] === 'events' &&
      method === 'POST' && path.length === 2) {
    const suppliedToken = (request.headers.get('authorization') || '')
      .replace(/^Bearer\s+/i, '').trim();
    if (!suppliedToken || suppliedToken.length > 256) {
      return json({ error: 'No autorizado.' }, 401);
    }
    const devices = db.collection('sms_gateway_devices');
    let device = await devices.findOne({
      tokenHash: gatewayHash(suppliedToken),
      status: 'active',
    });
    if (!device) return json({ error: 'Dispositivo no autorizado o revocado.' }, 401);

    await ensureSmsGatewayIndexes(db);

    device = await devices.findOne({
      tokenHash: gatewayHash(suppliedToken),
      status: 'active',
    });
    if (!device) return json({ error: 'Dispositivo no autorizado o revocado.' }, 401);

    let body;
    try { body = await request.json(); } catch {
      return json({ error: 'JSON inválido.' }, 400);
    }
    const eventId = String(body?.eventId || '').trim();
    const smsText = [body?.message, body?.text, body?.body, body?.sms]
      .find((value) => typeof value === 'string' && value.trim());
    if (!/^[A-Za-z0-9_-]{8,128}$/.test(eventId)) {
      return json({ error: 'eventId inválido.' }, 400);
    }
    if (!smsText || smsText.length > 10000) {
      return json({ error: 'Falta el texto del SMS o excede el límite.' }, 400);
    }

    const text = smsText.trim();
    let parsed = null;
    let match = text.match(
      /^El titular del tel[eé]fono\s+(\d+)\s+le ha realizado una transferencia a la cuenta:?\s*([\dXx*]+)\s+de\s+([\d.,]+)\s+CUP\.\s*Nro\.\s*Transacci[oó]n\s+([A-Z0-9_-]{4,100})(?:\.\s*Fecha:\s*(\d{1,2}\/\d{1,2}\/\d{4}))?\.?$/i
    );

    // Formato corto de Transfermóvil:
    // "Se ha realizado una transferencia a la cuenta..."
    if (!match) {
      const shortFormat = text.match(
        /^Se ha realizado una transferencia a la cuenta\s*([\dXx*]+)\s+de\s+([\d.,]+)\s+CUP\.?\s*Nro\.?\s*Transacci[oó]n\s+([A-Z0-9_-]{4,100})\.?(?:\s*Fecha:\s*(\d{1,2}\/\d{1,2}\/\d{4}))?\.?$/i
      );

      if (shortFormat) {
        match = [
          shortFormat[0],
          null,
          shortFormat[1],
          shortFormat[2],
          shortFormat[3],
          shortFormat[4] || undefined
        ];
      }
    }

    // Formato bancario alternativo: Beneficiario, Ordenante, Monto y Nro. Transacción.
    if (!match) {
      const bankMatch = text.match(
        /\bFecha\s*:\s*(\d{1,2}\/\d{1,2}\/\d{4})[\s\S]*?\bBeneficiario\s*:\s*([\dXx*]+)[\s\S]*?\bOrdenante\s*:\s*([\dXx*]+)[\s\S]*?\bMonto\s*:\s*([\d.,]+)\s*CUP[\s\S]*?\bNro\.?\s*Transacci[oó]n\s*:\s*([A-Z0-9_-]{4,100})/i
      );
      if (bankMatch) {
        const [day, month, year] = bankMatch[1].split('/').map(Number);
        const date = new Date(Date.UTC(year, month - 1, day));
        if (
          date.getUTCFullYear() !== year ||
          date.getUTCMonth() !== month - 1 ||
          date.getUTCDate() !== day
        ) {
          return json({ error: 'Fecha de Transfermóvil inválida.' }, 422);
        }
        parsed = {
          provider: 'transfermovil',
          receiverAccount: bankMatch[2],
          senderAccount: bankMatch[3],
          amountText: bankMatch[4],
          transactionReference: bankMatch[5],
          senderPhone: null,
          transactionDate: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
        };
      }
    }
    if (match) {
      let transactionDate = null;
      if (match[5]) {
        const [day, month, year] = match[5].split('/').map(Number);
        const date = new Date(Date.UTC(year, month - 1, day));
        if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
          return json({ error: 'Fecha de Transfermóvil inválida.' }, 422);
        }
        transactionDate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      }
      parsed = {
        provider: 'transfermovil',
        receiverAccount: match[2],
        amountText: match[3],
        transactionReference: match[4],
        senderPhone: match[1],
        transactionDate,
      };
    } else {
      match = text.match(
        /^ENZONA\s+transferencia recibida\s+Importe:\s*([\d.,]+)\s+CUP\s+No\.:\s*([A-Z0-9_-]{4,100})$/i
      );
      if (match) {
        parsed = {
          provider: 'enzona',
          receiverAccount: null,
          amountText: match[1],
          transactionReference: match[2],
          senderPhone: null,
          transactionDate: null,
        };
      }
    }
    if (!parsed || !device.enabledProviders?.includes(parsed.provider)) {
      return json({ error: 'SMS no reconocido o proveedor no habilitado para este dispositivo.' }, 422);
    }

    const business = await db.collection('businesses').findOne({ id: device.businessId });
    if (!business) {
      return json({ error: 'El negocio asociado al dispositivo ya no existe.' }, 403);
    }

    const currentSnapshot = gatewayPaymentSnapshot(business);
    if (currentSnapshot.error || !device.paymentFingerprint ||
        device.paymentFingerprint !== currentSnapshot.fingerprint) {
      return json({
        error: 'La configuración o la línea receptora cambió. Revoca y reactiva el teléfono desde el negocio.',
      }, 409);
    }

    if (!gatewayEnabledProviders(business).includes(parsed.provider)) {
      return json({ error: 'El método de pago ya no está habilitado para este negocio.' }, 403);
    }
    let amountText = parsed.amountText.replace(/\s/g, '');
    if (amountText.includes(',') && amountText.includes('.')) amountText = amountText.replace(/,/g, '');
    else if (amountText.includes(',')) amountText = amountText.replace(',', '.');
    const parsedAmount = Number(amountText);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount >= 1e12) {
      return json({ error: 'Importe del SMS inválido.' }, 422);
    }
    const amount = Math.round(parsedAmount * 100) / 100;

    const events = db.collection('sms_gateway_events');
    const now = new Date().toISOString();
    const canonicalEventId = `gateway-${device.id}-${eventId}`;
    let canonicalCreated = false;

    try {
      await db.collection('transfer_payment_events').insertOne({
        _id: canonicalEventId,
        provider: parsed.provider,
        transactionReference: parsed.transactionReference,
        amount,
        currency: 'CUP',
        receiverAccount: parsed.receiverAccount || null,
        senderAccount: parsed.senderAccount || null,
        senderPhone: parsed.senderPhone || null,
        transactionDate: parsed.transactionDate || null,
        smsText: text,
        sender: 'sms-gateway',
        deviceReceivedAt: typeof body.receivedAt === 'string'
          ? body.receivedAt.slice(0, 100) : null,
        receivedAt: now,
        status: 'pending_review',
        matchedOrderId: null,
        reviewedBy: null,
        reviewedAt: null,
        reviewNotes: 'SMS recibido por Gateway; pendiente de conciliación.',
        source: 'sms-gateway',
        gatewayDeviceId: device.id,
        gatewayEventId: eventId,
      });
      canonicalCreated = true;
    } catch (e) {
      if (e?.code !== 11000) {
        console.error('[SMS Gateway] No se pudo registrar el evento canónico:', e?.message || e);
        return json({ error: 'No se pudo registrar el evento de pago.' }, 500);
      }
    }

    try {
      await events.insertOne({
        id: uuidv4(),
        eventId,
        deviceId: device.id,
        businessId: device.businessId,
        provider: parsed.provider,
        amount,
        transactionReference: parsed.transactionReference,
        transactionDate: parsed.transactionDate,
        senderPhone: parsed.senderPhone,
        senderAccount: parsed.senderAccount || null,
        receiverAccount: parsed.receiverAccount,
        rawSms: text,
        status: 'pending_review',
        reviewNotes: 'SMS recibido por el gateway privado.',
        receivedAt: now,
        createdAt: now,
      });
    } catch (e) {
      if (e?.code === 11000) {
        return json({ ok: true, duplicate: true, status: 'pending_review' });
      }
      throw e;
    }

    let finalStatus = 'pending_review';
    let matchedOrderId = null;
    let reviewNotes = 'No existe una coincidencia inequívoca; requiere revisión manual.';

    if (canonicalCreated) {
      try {
        const cutoff = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
        const businessId = business.id;
        const lastFourDigits = (value) =>
          String(value || '').replace(/\D/g, '').slice(-4);

        const receiverMatches = parsed.provider !== 'transfermovil' || (
          lastFourDigits(parsed.receiverAccount) &&
          lastFourDigits(parsed.receiverAccount) ===
            lastFourDigits(business.transfermovilNumber)
        );

        if (!receiverMatches) {
          reviewNotes = 'La cuenta receptora del SMS no coincide con la configurada para este negocio.';
        } else {
          const candidates = await db.collection('orders').find({
            businessId,
            paymentMethod: parsed.provider,
            paymentStatus: 'pending_payment',
            $or: [
              { currency: 'CUP', total: amount },
              { localPaymentAmountCUP: amount },
            ],
            buyerTransactionReference: parsed.transactionReference,
            createdAt: { $gte: cutoff, $lte: now },
          }).limit(2).toArray();

          if (candidates.length === 1) {
            const candidate = candidates[0];
            const confirmedAt = new Date().toISOString();

            const claimResult = await db.collection('transfer_payment_events').updateOne(
              { _id: canonicalEventId, status: 'pending_review' },
              {
                $set: {
                  status: 'matching_reference',
                  matchingOrderId: candidate.id,
                },
              }
            );

            if (claimResult.modifiedCount !== 1) {
              reviewNotes = 'El evento ya está siendo procesado o revisado; no se confirmó otro pedido.';
            } else {
              const updateResult = await db.collection('orders').updateOne(
                {
                  id: candidate.id,
                  businessId,
                  paymentMethod: parsed.provider,
                  paymentStatus: 'pending_payment',
                  $or: [
                    { currency: 'CUP', total: amount },
                    { localPaymentAmountCUP: amount },
                  ],
                  buyerTransactionReference: parsed.transactionReference,
                  createdAt: { $gte: cutoff, $lte: now },
                },
                {
                  $set: {
                    paymentStatus: 'paid',
                    status: 'paid',
                    paymentRef: {
                      provider: parsed.provider,
                      transactionReference: parsed.transactionReference,
                      amount,
                      currency: 'CUP',
                      receiverAccount: parsed.receiverAccount || null,
                      senderAccount: parsed.senderAccount || null,
                      senderPhone: parsed.senderPhone || null,
                      transactionDate: parsed.transactionDate || null,
                      receivedAt: now,
                      confirmedAt,
                      verificationMethod: 'auto-sms-verification',
                    },
                    updatedAt: confirmedAt,
                  },
                  $push: {
                    statusHistory: {
                      status: 'paid',
                      at: confirmedAt,
                      by: 'auto-sms-verification',
                      notes: `Referencia ${parsed.transactionReference} recibida por SMS (${parsed.provider}) mediante Gateway.`,
                    },
                  },
                }
              );

              if (updateResult.modifiedCount === 1) {
                await recordAffiliateCommission({ sourceType: 'marketplace', sourceId: candidate.id, order: { ...candidate, paymentStatus: 'paid', status: 'paid' } });
                matchedOrderId = candidate.id;
                reviewNotes = 'Pedido confirmado automáticamente por coincidencia exacta. La recepción del SMS no constituye verificación bancaria criptográfica.';

                const finalizeResult = await db.collection('transfer_payment_events').updateOne(
                  {
                    _id: canonicalEventId,
                    status: 'matching_reference',
                    matchingOrderId: candidate.id,
                  },
                  {
                    $set: {
                      status: 'auto_approved',
                      matchedOrderId: candidate.id,
                      reviewedAt: confirmedAt,
                      reviewNotes,
                    },
                    $unset: { matchingOrderId: '' },
                  }
                );

                if (finalizeResult.modifiedCount === 1) {
                  finalStatus = 'auto_approved';

                  if (typeof candidate.buyerEmail === 'string' && candidate.buyerEmail.trim()) {
                    sendPaymentConfirmedEmail(
                      candidate.buyerEmail,
                      candidate.shipping?.name || '',
                      { ...candidate, paymentStatus: 'paid', status: 'paid' },
                      null
                    ).catch((e) => {
                      console.error('[Email] Error enviando confirmación Gateway:', e?.message || e);
                    });
                  }
                } else {
                  finalStatus = 'paid_reconciliation_error';
                  reviewNotes = 'El pedido quedó pagado, pero el evento no se finalizó. Requiere revisión administrativa.';
                  await db.collection('transfer_payment_events').updateOne(
                    {
                      _id: canonicalEventId,
                      status: 'matching_reference',
                      matchingOrderId: candidate.id,
                    },
                    {
                      $set: {
                        status: 'paid_reconciliation_error',
                        matchedOrderId: candidate.id,
                        reviewedAt: confirmedAt,
                        reviewNotes,
                      },
                    }
                  );
                }
              } else {
                reviewNotes = 'El pedido dejó de estar pendiente antes de actualizarse; requiere revisión manual.';
                await db.collection('transfer_payment_events').updateOne(
                  {
                    _id: canonicalEventId,
                    status: 'matching_reference',
                    matchingOrderId: candidate.id,
                  },
                  {
                    $set: {
                      status: 'pending_review',
                      matchedOrderId: null,
                      reviewNotes,
                    },
                    $unset: { matchingOrderId: '' },
                  }
                );
              }
            }
          } else if (candidates.length > 1) {
            reviewNotes = 'Hay varios pedidos pendientes con la misma referencia e importe; no se confirmó ninguno.';
          } else {
            reviewNotes = 'No se encontró un pedido pendiente compatible dentro de las últimas 48 horas.';
          }
        }
      } catch (e) {
        console.error('[SMS Gateway] Error durante la conciliación automática:', e?.message || e);
        reviewNotes = 'Error al comprobar coincidencias; requiere revisión manual.';

        try {
          const claimedEvent = await db.collection('transfer_payment_events').findOne({
            _id: canonicalEventId,
            status: 'matching_reference',
          });

          if (claimedEvent?.matchingOrderId) {
            const claimedOrder = await db.collection('orders').findOne({
              id: claimedEvent.matchingOrderId,
            });

            if (
              claimedOrder &&
              claimedOrder.paymentStatus === 'pending_payment' &&
              claimedOrder.buyerTransactionReference === parsed.transactionReference
            ) {
              await db.collection('transfer_payment_events').updateOne(
                {
                  _id: canonicalEventId,
                  status: 'matching_reference',
                  matchingOrderId: claimedEvent.matchingOrderId,
                },
                {
                  $set: {
                    status: 'pending_review',
                    matchedOrderId: null,
                    reviewNotes: 'La conciliación falló antes de confirmar el pedido; requiere revisión manual.',
                  },
                  $unset: { matchingOrderId: '' },
                }
              );
            } else {
              await db.collection('transfer_payment_events').updateOne(
                { _id: canonicalEventId, status: 'matching_reference' },
                {
                  $set: {
                    reviewNotes: 'La conciliación falló y el estado del pedido no permite una recuperación automática segura; requiere revisión manual.',
                  },
                }
              );
            }
          }
        } catch (recoveryError) {
          console.error('[SMS Gateway] Falló la recuperación segura:', recoveryError?.message || recoveryError);
        }
      }

      if (finalStatus !== 'auto_approved' && finalStatus !== 'paid_reconciliation_error') {
        await db.collection('transfer_payment_events').updateOne(
          { _id: canonicalEventId, status: 'pending_review' },
          {
            $set: {
              status: 'pending_review',
              matchedOrderId: null,
              reviewNotes,
            },
          }
        );
      }
    }

    await devices.updateOne(
      { id: device.id, status: 'active' },
      { $set: { lastSeenAt: now } }
    );
    return json({
      ok: true,
      status: finalStatus,
      provider: parsed.provider,
      amount,
      transactionReference: parsed.transactionReference,
    }, finalStatus === 'auto_approved' ? 200 : 202);
  }

  // ===== TRANSFERMOVIL SMS FORWARDER: recepción segura, nunca confirma pagos =====
  if (path[0] === 'payments' && path[1] === 'transfermovil' &&
      path[2] === 'sms' && method === 'POST' && path.length === 3) {
    const secret = process.env.SMS_FORWARDER_WEBHOOK_SECRET;
    if (!secret || secret.length < 32) {
      console.error('[Transfermóvil] Falta SMS_FORWARDER_WEBHOOK_SECRET o es demasiado corta.');
      return json({ error: 'Webhook no configurado.' }, 503);
    }

    const supplied = request.headers.get('x-webhook-secret') ||
      (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');

    const expectedBuffer = Buffer.from(secret, 'utf8');
    const suppliedBuffer = Buffer.from(supplied, 'utf8');
    if (
      expectedBuffer.length !== suppliedBuffer.length ||
      !timingSafeEqual(expectedBuffer, suppliedBuffer)
    ) {
      return json({ error: 'No autorizado.' }, 401);
    }

    let payload;
    let rawBody;
    try {
      rawBody = await request.text();
      if (rawBody.length > 20000) {
        return json({ error: 'Mensaje demasiado grande.' }, 413);
      }
      payload = JSON.parse(rawBody);
    } catch {
      return json({ error: 'JSON inválido.' }, 400);
    }

    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return json({ error: 'Formato de evento inválido.' }, 400);
    }

    const smsText = [payload.message, payload.text, payload.body, payload.sms]
      .find(value => typeof value === 'string' && value.trim());

    if (!smsText || smsText.length > 10000) {
      return json({ error: 'Falta el texto del SMS o excede el límite.' }, 400);
    }

    // Aceptar exclusivamente los dos formatos SMS autorizados.
    const text = smsText.trim();
    let parsed = null;
    let match = text.match(
      /^El titular del tel[eé]fono\s+(\d+)\s+le ha realizado una transferencia a la cuenta:?\s*([\dXx*]+)\s+de\s+([\d.,]+)\s+CUP\.\s*Nro\.\s*Transacci[oó]n\s+([A-Z0-9_-]{4,100})(?:\.\s*Fecha:\s*(\d{1,2}\/\d{1,2}\/\d{4}))?\.?$/i
    );

    // Formato corto de Transfermóvil:
    // "Se ha realizado una transferencia a la cuenta..."
    if (!match) {
      const shortFormat = text.match(
        /^Se ha realizado una transferencia a la cuenta\s*([\dXx*]+)\s+de\s+([\d.,]+)\s+CUP\.?\s*Nro\.?\s*Transacci[oó]n\s+([A-Z0-9_-]{4,100})\.?(?:\s*Fecha:\s*(\d{1,2}\/\d{1,2}\/\d{4}))?\.?$/i
      );

      if (shortFormat) {
        match = [
          shortFormat[0],
          null,
          shortFormat[1],
          shortFormat[2],
          shortFormat[3],
          shortFormat[4] || undefined
        ];
      }
    }

    // Formato bancario alternativo: Beneficiario, Ordenante, Monto y Nro. Transacción.
    if (!match) {
      const bankMatch = text.match(
        /\bFecha\s*:\s*(\d{1,2}\/\d{1,2}\/\d{4})[\s\S]*?\bBeneficiario\s*:\s*([\dXx*]+)[\s\S]*?\bOrdenante\s*:\s*([\dXx*]+)[\s\S]*?\bMonto\s*:\s*([\d.,]+)\s*CUP[\s\S]*?\bNro\.?\s*Transacci[oó]n\s*:\s*([A-Z0-9_-]{4,100})/i
      );
      if (bankMatch) {
        const [day, month, year] = bankMatch[1].split('/').map(Number);
        const date = new Date(Date.UTC(year, month - 1, day));
        if (
          date.getUTCFullYear() !== year ||
          date.getUTCMonth() !== month - 1 ||
          date.getUTCDate() !== day
        ) {
          return json({ error: 'Fecha de Transfermóvil inválida.' }, 422);
        }
        parsed = {
          provider: 'transfermovil',
          receiverAccount: bankMatch[2],
          senderAccount: bankMatch[3],
          amountText: bankMatch[4],
          transactionReference: bankMatch[5],
          senderPhone: null,
          transactionDate: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
        };
      }
    }

    if (match) {
      let transactionDate = null;

      if (match[5]) {
        const [day, month, year] = match[5].split('/').map(Number);
        const parsedDate = new Date(Date.UTC(year, month - 1, day));

        if (
          parsedDate.getUTCFullYear() !== year ||
          parsedDate.getUTCMonth() !== month - 1 ||
          parsedDate.getUTCDate() !== day
        ) {
          parsed = null;
        } else {
          transactionDate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        }
      }

      if (!match[5] || transactionDate) {
        parsed = {
          provider: 'transfermovil',
          receiverAccount: match[2],
          amountText: match[3],
          transactionReference: match[4],
          senderPhone: match[1],
          transactionDate,
        };
      }
    } else {
      match = text.match(
        /^ENZONA\s+transferencia recibida\s+Importe:\s*([\d.,]+)\s+CUP\s+No\.:\s*([A-Z0-9_-]{4,100})$/i
      );

      if (match) {
        parsed = {
          provider: 'enzona',
          receiverAccount: null,
          amountText: match[1],
          transactionReference: match[2],
          senderPhone: null,
          transactionDate: null,
        };
      }
    }

    let amount = null;
    if (parsed) {
      let value = parsed.amountText.replace(/\s/g, '');
      if (value.includes(',') && value.includes('.')) {
        value = value.replace(/,/g, '');
      } else if (value.includes(',')) {
        value = value.replace(',', '.');
      }
      const n = Number(value);
      if (Number.isFinite(n) && n > 0 && n < 1e12) {
        amount = Math.round(n * 100) / 100;
      } else {
        parsed = null;
      }
    }

    // No almacenar SMS que no coincidan exactamente con un formato autorizado.
    if (!parsed || amount === null) {
      return json({ error: 'Formato de SMS no admitido.' }, 422);
    }

    // Un hash del cuerpo permite reconocer reintentos idénticos.
    const eventId = createHmac('sha256', secret).update(rawBody).digest('hex');
    const receivedAt = new Date().toISOString();

    try {
      await db.collection('transfer_payment_events').insertOne({
        _id: eventId,
        provider: parsed?.provider || 'transfermovil',
        transactionReference: parsed?.transactionReference || null,
        amount,
        currency: parsed ? 'CUP' : null,
        receiverAccount: parsed?.receiverAccount || null,
        senderAccount: parsed?.senderAccount || null,
        senderPhone: parsed?.senderPhone || null,
        transactionDate: parsed?.transactionDate || null,
        smsText: text,
        sender: typeof payload.sender === 'string' ? payload.sender.slice(0, 100) : '',
        deviceReceivedAt: typeof payload.receivedAt === 'string'
          ? payload.receivedAt.slice(0, 100) : null,
        receivedAt,
        status: 'pending_review',
        matchedOrderId: null,
        reviewedBy: null,
        reviewedAt: null,
        reviewNotes: parsed
          ? 'SMS reconocido; pendiente de revisión del pedido.'
          : 'Formato SMS no reconocido; requiere revisión manual.',
      });
    } catch (e) {
      if (e?.code === 11000) {
        return json({ ok: true, duplicate: true, status: 'pending_review' });
      }
      console.error('[Transfermóvil] No se pudo guardar el evento:', e?.message || e);
      return json({ error: 'No se pudo registrar el SMS.' }, 500);
    }

    // Confirmación automática estricta: únicamente una coincidencia inequívoca.
    // El SMS por sí solo no es una verificación criptográfica bancaria.
    let finalStatus = 'pending_review';
    let matchedOrderId = null;
    let reviewNotes = !parsed
      ? 'Formato SMS no reconocido; requiere revisión manual.'
      : 'No existe una coincidencia inequívoca; requiere revisión manual.';

    if (parsed && amount !== null) {
      try {
        const cutoff = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
        const businesses = await db.collection('businesses').find(
          parsed.provider === 'transfermovil'
            ? { transfermovilEnabled: true }
            : { enzonaEnabled: true }
        ).toArray();

        // La conciliación automática exige referencia e importe exactos.
        // No exige coincidencia adicional de la cuenta receptora.
        const lastFourDigits = (value) =>
          String(value || '').replace(/\D/g, '').slice(-4);

        const eligibleBusinesses = parsed.provider === 'transfermovil'
          ? businesses.filter((business) => {
              const smsLastFour = lastFourDigits(parsed.receiverAccount);
              const businessLastFour = lastFourDigits(business.transfermovilNumber);
              return Boolean(
                smsLastFour &&
                businessLastFour &&
                smsLastFour === businessLastFour
              );
            })
          : businesses;

        const businessIds = [
          ...new Set(
            eligibleBusinesses
              .map((business) => business.id)
              .filter((id) => typeof id === 'string' && id.length > 0)
          ),
        ];

        if (businessIds.length > 0) {
          // La referencia debe coincidir exactamente; el importe por sí solo no basta.
          const candidates = await db.collection('orders').find({
            businessId: { $in: businessIds },
            paymentMethod: parsed.provider,
            paymentStatus: 'pending_payment',
            $or: [
              { currency: 'CUP', total: amount },
              { localPaymentAmountCUP: amount },
            ],
            buyerTransactionReference: parsed.transactionReference,
            createdAt: { $gte: cutoff, $lte: receivedAt },
          }).limit(2).toArray();

          if (candidates.length === 1) {
            const candidate = candidates[0];
            const confirmedAt = new Date().toISOString();

            // Reservar el evento antes de modificar el pedido.
            const claimResult = await db.collection('transfer_payment_events').updateOne(
              { _id: eventId, status: 'pending_review' },
              {
                $set: {
                  status: 'matching_reference',
                  matchingOrderId: candidate.id,
                },
              }
            );

            if (claimResult.modifiedCount !== 1) {
              reviewNotes = 'El evento SMS ya está siendo procesado o revisado; no se confirmó otro pedido.';
            } else {
              const updateResult = await db.collection('orders').updateOne(
                {
                  id: candidate.id,
                  businessId: candidate.businessId,
                  paymentMethod: parsed.provider,
                  paymentStatus: 'pending_payment',
                  $or: [
                    { currency: 'CUP', total: amount },
                    { localPaymentAmountCUP: amount },
                  ],
                  buyerTransactionReference: parsed.transactionReference,
                  createdAt: { $gte: cutoff, $lte: receivedAt },
                },
                {
                  $set: {
                    paymentStatus: 'paid',
                    status: 'paid',
                    paymentRef: {
                      provider: parsed.provider,
                      transactionReference: parsed.transactionReference,
                      amount,
                      currency: 'CUP',
                      receiverAccount: parsed.receiverAccount,
                      senderPhone: parsed.senderPhone,
        senderAccount: parsed.senderAccount || null,
                      transactionDate: parsed.transactionDate,
                      receivedAt,
                      confirmedAt,
                      verificationMethod: 'auto-sms-verification',
                    },
                    updatedAt: confirmedAt,
                  },
                  $push: {
                    statusHistory: {
                      status: 'paid',
                      at: confirmedAt,
                      by: 'auto-sms-verification',
                      notes: `Referencia ${parsed.transactionReference} recibida por SMS (${parsed.provider}).`,
                    },
                  },
                }
              );

              if (updateResult.modifiedCount === 1) {
                await recordAffiliateCommission({ sourceType: 'marketplace', sourceId: candidate.id, order: { ...candidate, paymentStatus: 'paid', status: 'paid' } });
                finalStatus = 'auto_approved';
                matchedOrderId = candidate.id;
                reviewNotes = 'Pedido confirmado automáticamente por coincidencia exacta. La recepción del SMS no constituye verificación bancaria criptográfica.';

                const finalizeResult = await db.collection('transfer_payment_events').updateOne(
                  {
                    _id: eventId,
                    status: 'matching_reference',
                    matchingOrderId: candidate.id,
                  },
                  {
                    $set: {
                      status: 'auto_approved',
                      matchedOrderId: candidate.id,
                      reviewedAt: confirmedAt,
                      reviewNotes,
                    },
                    $unset: { matchingOrderId: '' },
                  }
                );

                if (finalizeResult.modifiedCount !== 1) {
                  console.error(
                    '[Transfermóvil] CRÍTICO: pedido pagado, pero no se pudo finalizar el evento SMS.',
                    { eventId, orderId: candidate.id }
                  );
                  finalStatus = 'paid_reconciliation_error';
                  reviewNotes = 'El pedido quedó pagado, pero el evento SMS no se finalizó. Requiere revisión administrativa.';

                  try {
                    await db.collection('transfer_payment_events').updateOne(
                      {
                        _id: eventId,
                        status: 'matching_reference',
                        matchingOrderId: candidate.id,
                      },
                      {
                        $set: {
                          status: 'paid_reconciliation_error',
                          matchedOrderId: candidate.id,
                          reviewNotes,
                          reviewedAt: confirmedAt,
                        },
                      }
                    );
                  } catch (finalizeRecoveryError) {
                    console.error(
                      '[Transfermóvil] No se pudo marcar el evento para revisión administrativa:',
                      finalizeRecoveryError?.message || finalizeRecoveryError
                    );
                  }
                }

                if (finalizeResult.modifiedCount === 1 && typeof candidate.buyerEmail === 'string' && candidate.buyerEmail.trim()) {
                  sendPaymentConfirmedEmail(
                    candidate.buyerEmail,
                    candidate.shipping?.name || '',
                    {
                      ...candidate,
                      paymentStatus: 'paid',
                      status: 'paid',
                    },
                    null
                  ).catch((e) => {
                    console.error('[Email] Error enviando confirmación de pago por SMS:', e?.message || e);
                  });
                }
              } else {
                reviewNotes = 'El pedido dejó de estar pendiente antes de actualizarse; requiere revisión manual.';

                await db.collection('transfer_payment_events').updateOne(
                  {
                    _id: eventId,
                    status: 'matching_reference',
                    matchingOrderId: candidate.id,
                  },
                  {
                    $set: {
                      status: 'pending_review',
                      matchedOrderId: null,
                      reviewNotes,
                    },
                    $unset: { matchingOrderId: '' },
                  }
                );
              }
            }
          } else if (candidates.length > 1) {
            reviewNotes = 'Hay varios pedidos pendientes con el mismo importe; no se confirmó ninguno.';
          } else {
            reviewNotes = 'No se encontró un pedido pendiente compatible dentro de las últimas 48 horas.';
          }
        } else {
          reviewNotes = parsed.provider === 'transfermovil'
            ? 'No hay negocios con Transfermóvil habilitado para asociar este pago.'
            : 'No hay negocios con EnZona habilitado para asociar este pago.';
        }
      } catch (e) {
        console.error('[Transfermóvil] Error durante la coincidencia automática:', e?.message || e);
        reviewNotes = 'Error al comprobar coincidencias; requiere revisión manual.';

        // Recuperación conservadora: nunca liberar un evento sin comprobar el pedido.
        try {
          const claimedEvent = await db.collection('transfer_payment_events').findOne({
            _id: eventId,
            status: 'matching_reference',
          });

          if (claimedEvent?.matchingOrderId) {
            const claimedOrder = await db.collection('orders').findOne({
              id: claimedEvent.matchingOrderId,
            });

            if (
              claimedOrder &&
              claimedOrder.paymentStatus === 'pending_payment' &&
              claimedOrder.buyerTransactionReference === parsed.transactionReference
            ) {
              await db.collection('transfer_payment_events').updateOne(
                {
                  _id: eventId,
                  status: 'matching_reference',
                  matchingOrderId: claimedEvent.matchingOrderId,
                },
                {
                  $set: {
                    status: 'pending_review',
                    matchedOrderId: null,
                    reviewNotes: 'La conciliación falló antes de confirmar el pedido; requiere revisión manual.',
                  },
                  $unset: { matchingOrderId: '' },
                }
              );
            } else {
              await db.collection('transfer_payment_events').updateOne(
                { _id: eventId, status: 'matching_reference' },
                {
                  $set: {
                    reviewNotes: 'La conciliación falló y el estado del pedido no permite una recuperación automática segura; requiere revisión manual.',
                  },
                }
              );
            }
          }
        } catch (recoveryError) {
          console.error(
            '[Transfermóvil] Falló la recuperación segura del evento:',
            recoveryError?.message || recoveryError
          );
        }
      }
    }

    if (finalStatus !== 'auto_approved') {
      await db.collection('transfer_payment_events').updateOne(
        { _id: eventId, status: 'pending_review' },
        {
          $set: {
            status: 'pending_review',
            matchedOrderId: null,
            reviewNotes,
          },
        }
      );
    }

    return json({
      ok: true,
      status: finalStatus,
      recognized: Boolean(parsed),
      provider: parsed?.provider || null,
      amount,
      transactionReference: parsed?.transactionReference || null,
      matchedOrderId,
    }, finalStatus === 'paid_reconciliation_error' ? 500 : (finalStatus === 'auto_approved' ? 200 : 202));
  }

  // ===== DIDIT IDENTITY VERIFICATION: signed webhook =====
  if (path[0] === 'identity' && path[1] === 'didit' &&
      path[2] === 'webhook' && method === 'POST' && path.length === 3) {
    const secret = process.env.DIDIT_WEBHOOK_SECRET;
    if (!secret) {
      console.error('[Didit] DIDIT_WEBHOOK_SECRET no está configurada.');
      return json({ error: 'Webhook no configurado.' }, 503);
    }

    let rawBody;
    let payload;
    let exactPayload;

    try {
      rawBody = await request.text();

      payload = JSON.parse(rawBody);

      class DiditNumber {
        constructor(source) {
          this.source = source;
        }
      }

      exactPayload = JSON.parse(rawBody, (key, value, context) => {
        if (typeof value === 'number' && context) {
          return new DiditNumber(context.source);
        }
        return value;
      });

      const canonicalNumber = (source) => {
        // Preserve exact integer tokens; Number() can lose precision.
        if (/^-?\d+$/.test(source)) {
          return BigInt(source).toString();
        }

        const number = Number(source);

        if (!Number.isFinite(number)) {
          throw new Error('Número JSON no válido.');
        }

        // Didit canonicalization converts whole-valued floats to integers.
        if (Number.isInteger(number)) {
          return BigInt(number).toString();
        }

        // Use the shortest round-trip digits, then apply Python-style
        // exponent thresholds and formatting used by Didit's V2 examples.
        const [rawMantissa, exponentText] = number.toExponential().split('e');
        const exponent = Number(exponentText);
        const negative = rawMantissa.startsWith('-');
        const mantissa = negative ? rawMantissa.slice(1) : rawMantissa;

        if (exponent < -4 || exponent >= 16) {
          const expSign = exponent < 0 ? '-' : '+';
          return `${negative ? '-' : ''}${mantissa}e${expSign}${String(Math.abs(exponent)).padStart(2, '0')}`;
        }

        const digits = mantissa.replace('.', '');
        const decimalPosition = exponent + 1;
        let decimal;

        if (decimalPosition <= 0) {
          decimal = '0.' + '0'.repeat(-decimalPosition) + digits;
        } else if (decimalPosition >= digits.length) {
          decimal = digits + '0'.repeat(decimalPosition - digits.length);
        } else {
          decimal = digits.slice(0, decimalPosition) + '.' + digits.slice(decimalPosition);
        }

        return (negative ? '-' : '') + decimal;
      };

      const compareUnicodeCodePoints = (a, b) => {
        const left = Array.from(a, (char) => char.codePointAt(0));
        const right = Array.from(b, (char) => char.codePointAt(0));
        const length = Math.min(left.length, right.length);

        for (let i = 0; i < length; i++) {
          if (left[i] !== right[i]) return left[i] - right[i];
        }

        return left.length - right.length;
      };

      const canonicalize = (value) => {
        if (value instanceof DiditNumber) {
          return canonicalNumber(value.source);
        }

        if (Array.isArray(value)) {
          return '[' + value.map(canonicalize).join(',') + ']';
        }

        if (value !== null && typeof value === 'object') {
          return '{' + Object.keys(value)
            .sort(compareUnicodeCodePoints)
            .map((key) => JSON.stringify(key) + ':' + canonicalize(value[key]))
            .join(',') + '}';
        }

        return JSON.stringify(value);
      };

      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return json({ error: 'Payload inválido.' }, 400);
      }

      const timestamp = Number(payload.timestamp);
      const timestampHeader = request.headers.get('x-timestamp') || '';
      const signature = request.headers.get('x-signature-v2') || '';

      if (
        !Number.isFinite(timestamp) ||
        timestamp <= 0 ||
        String(timestamp) !== timestampHeader ||
        Math.abs(Date.now() / 1000 - timestamp) > 300
      ) {
        return json({ error: 'Marca de tiempo inválida o caducada.' }, 401);
      }

      if (!/^[a-f0-9]{64}$/i.test(signature)) {
        return json({ error: 'Firma inválida.' }, 401);
      }

      const expectedSignature = createHmac('sha256', secret)
        .update(canonicalize(exactPayload), 'utf8')
        .digest();

      const receivedSignature = Buffer.from(signature, 'hex');

      if (
        receivedSignature.length !== expectedSignature.length ||
        !timingSafeEqual(receivedSignature, expectedSignature)
      ) {
        return json({ error: 'Firma no válida.' }, 401);
      }
    } catch (e) {
      if (e instanceof SyntaxError) {
        return json({ error: 'JSON inválido.' }, 400);
      }

      console.error('[Didit] Error validando el webhook:', e?.message);
      return json({ error: 'No se pudo validar la firma.' }, 400);
    }

    // Rechazar eventos incompletos o distintos del evento configurado.
    if (payload.webhook_type !== 'status.updated') {
      return json({ error: 'Tipo de evento no admitido.' }, 400);
    }

    // Didit event_id permite reconocer los reintentos del mismo webhook.
    const eventId = typeof payload.event_id === 'string'
      ? payload.event_id.trim()
      : '';

    if (!eventId || eventId.length > 200) {
      return json({ error: 'Falta un identificador de evento válido.' }, 400);
    }

    const sessionId = typeof payload.session_id === 'string'
      ? payload.session_id
      : '';
    const diditStatus = typeof payload.status === 'string'
      ? payload.status
      : '';

    if (!sessionId || !diditStatus) {
      return json({ error: 'Faltan session_id o status.' }, 400);
    }

    const expectedWorkflowId = process.env.DIDIT_WORKFLOW_ID;
    if (
      !expectedWorkflowId ||
      typeof payload.workflow_id !== 'string' ||
      payload.workflow_id !== expectedWorkflowId
    ) {
      return json({ error: 'Flujo de verificación inesperado.' }, 401);
    }

    const user = await db.collection('users').findOne({
      'identityVerification.provider': 'didit',
      'identityVerification.sessionId': sessionId,
    });

    if (!user) {
      // No aceptar una sesión que no esté vinculada a un usuario local.
      return json({ error: 'Sesión no reconocida.' }, 404);
    }

    if (
      typeof payload.vendor_data !== 'string' ||
      payload.vendor_data !== user.id
    ) {
      return json({ error: 'La sesión no corresponde al usuario.' }, 401);
    }

    const statusMap = {
      'Not Started': 'not_started',
      'In Progress': 'in_progress',
      'Awaiting User': 'awaiting_user',
      'In Review': 'in_review',
      'Approved': 'approved',
      'Declined': 'declined',
      'Resubmitted': 'resubmitted',
      'Abandoned': 'abandoned',
      'Expired': 'expired',
      'Kyc Expired': 'kyc_expired',
    };

    const mappedStatus = statusMap[diditStatus];
    if (!mappedStatus) {
      // Nunca interpretar un estado desconocido como aprobado.
      console.warn('[Didit] Estado no reconocido:', diditStatus);
      return json({ ok: true, ignored: true });
    }

    const now = new Date().toISOString();
    const isVerified = diditStatus === 'Approved';

    const verificationUpdate = {
      'identityVerification.status': mappedStatus,
      'identityVerification.diditStatus': diditStatus,
      'identityVerification.verified': isVerified,
      'identityVerification.updatedAt': now,
      'identityVerification.lastWebhookType': payload.webhook_type || 'status.updated',
    };

    if (isVerified) {
      verificationUpdate['identityVerification.verifiedAt'] = now;
    } else {
      verificationUpdate['identityVerification.verifiedAt'] = null;
    }

    // Actualizar usuario y negocio de forma atómica.
    const mongoSession = _client.startSession();
    try {
      await mongoSession.withTransaction(async () => {
        // El _id de MongoDB impone unicidad sin requerir un índice adicional.
        // Este registro se confirma o revierte junto con la actualización KYC.
        await db.collection('didit_webhook_events').insertOne({
          _id: eventId,
          sessionId,
          userId: user.id,
          webhookType: payload.webhook_type,
          status: diditStatus,
          receivedAt: now,
        }, { session: mongoSession });

        const updateUser = await db.collection('users').updateOne(
          {
            id: user.id,
            'identityVerification.sessionId': sessionId,
          },
          { $set: verificationUpdate },
          { session: mongoSession }
        );

        if (!updateUser.matchedCount) {
          throw new Error('DIDIT_SESSION_CHANGED');
        }

        if (user.businessId) {
          const updateBusiness = await db.collection('businesses').updateOne(
            {
              id: user.businessId,
              userId: user.id,
              'identityVerification.sessionId': sessionId,
            },
            { $set: verificationUpdate },
            { session: mongoSession }
          );

          if (!updateBusiness.matchedCount) {
            throw new Error('DIDIT_BUSINESS_SYNC_FAILED');
          }
        }
      });
    } catch (e) {
      if (e?.code === 11000) {
        const existingEvent = await db.collection('didit_webhook_events')
          .findOne({ _id: eventId })
          .catch(() => null);

        if (existingEvent) {
          return json({ ok: true, duplicate: true });
        }
      }

      if (e?.message === 'DIDIT_SESSION_CHANGED') {
        return json(
          { error: 'La sesión cambió; no se aplicó el resultado.' },
          409
        );
      }

      if (e?.message === 'DIDIT_BUSINESS_SYNC_FAILED') {
        console.error('[Didit] No se encontró el negocio para sincronizar.');
        return json(
          { error: 'No se pudo sincronizar la verificación del negocio.' },
          409
        );
      }

      console.error('[Didit] Falló la transacción del webhook:', e?.message);
      return json(
        { error: 'No se pudo guardar el resultado de verificación.' },
        500
      );
    } finally {
      await mongoSession.endSession();
    }

    return json({ ok: true, status: mappedStatus });
  }

  // ===== DIDIT IDENTITY VERIFICATION: create hosted session =====
  if (path[0] === 'identity' && path[1] === 'didit' && path[2] === 'session' && method === 'POST') {
    const { user, error } = await requireUser(request);
    if (error) return error;

    if (user.role === 'admin') {
      return json({ error: 'La verificación de identidad de vendedor no se inicia desde una cuenta administradora.' }, 400);
    }

    if (user.accountType !== 'seller' || !user.businessId) {
      return json({ error: 'Necesitas una cuenta de vendedor y un negocio asociado para verificar tu identidad.' }, 400);
    }

    const diditApiKey = process.env.DIDIT_API_KEY;
    const diditWorkflowId = process.env.DIDIT_WORKFLOW_ID;

    if (!diditApiKey || !diditWorkflowId) {
      console.error('[Didit] Faltan DIDIT_API_KEY o DIDIT_WORKFLOW_ID.');
      return json({ error: 'La verificación de identidad no está configurada todavía.' }, 503);
    }

    const business = await db.collection('businesses').findOne({
      id: user.businessId,
      userId: user.id
    });

    if (!business) {
      return json({ error: 'No se encontró el negocio asociado a tu cuenta.' }, 403);
    }

    const now = new Date().toISOString();

    const diditResponse = await fetch('https://verification.didit.me/v3/session/', {
      method: 'POST',
      headers: {
        'x-api-key': diditApiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        workflow_id: diditWorkflowId,
        vendor_data: user.id,
      }),
      signal: AbortSignal.timeout(15000),
    });

    let diditData = null;
    try {
      diditData = await diditResponse.json();
    } catch {}

    if (!diditResponse.ok) {
      console.error('[Didit] Error creando sesión. HTTP:', diditResponse.status);
      return json({ error: 'Didit no pudo iniciar la verificación. Inténtalo de nuevo más tarde.' }, 502);
    }

    const sessionId = typeof diditData?.session_id === 'string'
      ? diditData.session_id
      : '';

    const sessionUrl = typeof diditData?.url === 'string'
      ? diditData.url
      : (typeof diditData?.session_url === 'string' ? diditData.session_url : '');

    let parsedSessionUrl;
    try {
      let candidateUrl = sessionUrl;

      // Algunas respuestas/documentaciones muestran el dominio sin esquema.
      if (candidateUrl.startsWith('verify.didit.me/')) {
        candidateUrl = 'https://' + candidateUrl;
      }

      parsedSessionUrl = new URL(candidateUrl);
    } catch {}

    if (
      !sessionId ||
      !parsedSessionUrl ||
      parsedSessionUrl.protocol !== 'https:' ||
      parsedSessionUrl.hostname !== 'verify.didit.me' ||
      parsedSessionUrl.username !== '' ||
      parsedSessionUrl.password !== '' ||
      parsedSessionUrl.port !== ''
    ) {
      console.error('[Didit] Respuesta de sesión incompleta o URL no permitida.');
      return json({ error: 'Didit devolvió una respuesta de sesión no válida.' }, 502);
    }

    const identityVerification = {
      provider: 'didit',
      sessionId,
      sessionUrl: parsedSessionUrl.toString(),
      status: 'pending',
      verified: false,
      startedAt: now,
      updatedAt: now,
    };

    // Guardar la sesión en usuario y negocio de forma atómica.
    const mongoSession = _client.startSession();
    try {
      await mongoSession.withTransaction(async () => {
        const userUpdate = await db.collection('users').updateOne(
          { id: user.id, businessId: business.id },
          { $set: { identityVerification } },
          { session: mongoSession }
        );

        if (!userUpdate.matchedCount) {
          throw new Error('DIDIT_USER_SESSION_SAVE_FAILED');
        }

        const businessUpdate = await db.collection('businesses').updateOne(
          { id: business.id, userId: user.id },
          { $set: { identityVerification } },
          { session: mongoSession }
        );

        if (!businessUpdate.matchedCount) {
          throw new Error('DIDIT_BUSINESS_SESSION_SAVE_FAILED');
        }
      });
    } catch (e) {
      console.error('[Didit] No se pudo guardar la sesión:', e?.message);
      return json(
        { error: 'No se pudo guardar la verificación. Inténtalo de nuevo.' },
        500
      );
    } finally {
      await mongoSession.endSession();
    }

    return json({
      sessionId,
      sessionUrl: parsedSessionUrl.toString(),
      status: 'pending'
    }, 201);
  }

  // Health
  if (path.length === 0) {
    return json({ ok: true, app: 'UBIK2 YEMG API', version: '1.0' });
  }



  // Consulta autenticada de acciones disponibles para una factura QR.
  // Solo devuelve el ID interno al comprador o vendedor autorizado.
  if (
    path[0] === 'invoices' &&
    path[1] &&
    path[2] === 'actions' &&
    path.length === 3 &&
    method === 'GET'
  ) {
    const { user, error } = await requireUser(request);
    if (error) return error;

    const publicInvoiceId = String(path[1]);
    if (!/^[0-9a-f-]{36}$/i.test(publicInvoiceId)) {
      return json({ error: 'Factura no encontrada.' }, 404);
    }

    const order = await db.collection('orders').findOne(
      { publicInvoiceId },
      {
        projection: {
          _id: 0,
          id: 1,
          publicInvoiceId: 1,
          buyerId: 1,
          businessId: 1,
          paymentStatus: 1,
          status: 1,
          shippingStatus: 1,
          sellerDeliveryConfirmation: 1,
          buyerReceiptConfirmation: 1,
        },
      }
    );

    if (!order) return json({ error: 'Factura no encontrada.' }, 404);

    const isBuyer = String(order.buyerId || '') === String(user.id || '');

    let isSeller = false;
    if (order.businessId) {
      const businesses = db.collection('businesses');
      let business = user.businessId
        ? await businesses.findOne({ id: user.businessId, userId: user.id })
        : null;

      if (!business) {
        business = await businesses.findOne({
          id: order.businessId,
          userId: user.id,
        });
      }

      if (!business) {
        business = await businesses.findOne({ userId: user.id });
      }

      isSeller = Boolean(
        business && String(business.id || '') === String(order.businessId)
      );
    }

    if (!isBuyer && !isSeller) {
      return json({ error: 'No tienes permiso para consultar las acciones de esta factura.' }, 403);
    }

    const paid =
      order.paymentStatus === 'paid' ||
      (
        ['paid', 'processing', 'shipped', 'delivered'].includes(order.status) &&
        (
          order.paymentStatus === undefined ||
          order.paymentStatus === null ||
          order.paymentStatus === ''
        )
      );

    const delivered =
      order.shippingStatus === 'delivered' ||
      order.status === 'delivered';

    const sellerConfirmed =
      Boolean(order.sellerDeliveryConfirmation?.confirmedAt);

    const buyerConfirmed =
      Boolean(order.buyerReceiptConfirmation?.confirmedAt);

    return json({
      invoiceNumber: publicInvoiceId.toUpperCase(),
      role: isBuyer && isSeller ? 'buyer_and_seller' : isBuyer ? 'buyer' : 'seller',
      actions: {
        confirmDelivery: isSeller && paid && !sellerConfirmed,
        confirmReceipt: isBuyer && paid && delivered && sellerConfirmed && !buyerConfirmed,
      },
      state: {
        paid,
        delivered,
        sellerConfirmed,
        buyerConfirmed,
      },
      orderId: order.id,
    });
  }

  // Factura pública: solo expone información comercial no sensible.
  if (path[0] === 'public' && path[1] === 'invoices' &&
      path[2] && path.length === 3 && method === 'GET') {
    const token = String(path[2]);
    if (!/^[0-9a-f-]{36}$/i.test(token)) {
      return json({ error: 'Factura no encontrada' }, 404);
    }

    const order = await db.collection('orders').findOne(
      { publicInvoiceId: token },
      { projection: {
        _id: 0, publicInvoiceId: 1, ubikCode: 1, businessName: 1, items: 1,
        subtotal: 1, total: 1, currency: 1, createdAt: 1,
        paymentStatus: 1, status: 1, cryptoInvoiceId: 1,
        paymentMethod: 1, localPaymentAmountCUP: 1
      }}
    );
    if (!order) return json({ error: 'Factura no encontrada' }, 404);

    let cryptoStatus = null;
    if (order.cryptoInvoiceId) {
      const inv = await db.collection('crypto_invoices').findOne(
        { id: order.cryptoInvoiceId },
        { projection: { _id: 0, status: 1, currency: 1, network: 1, expectedAmount: 1 }}
      );
      if (inv) cryptoStatus = {
        status: inv.status || 'pending',
        currency: inv.currency || null,
        network: inv.network || null,
        expectedAmount: Number.isFinite(Number(inv.expectedAmount))
          ? Number(inv.expectedAmount) : null
      };
    }

    const items = (Array.isArray(order.items) ? order.items : []).map((item) => ({
      name: String(item.name || item.productName || item.title || 'Producto').slice(0, 160),
      quantity: Math.max(0, Number(item.quantity || item.qty || 1) || 1),
      unitPrice: Number(item.price ?? item.unitPrice ?? 0) || 0,
      total: Number(item.total ?? item.subtotal ?? item.lineTotal ?? ((Number(item.price ?? item.unitPrice ?? 0) || 0) * (Number(item.quantity || item.qty || 1) || 1))) || 0
    }));

    return json({
      valid: true,
      invoiceNumber: token.toUpperCase(),
      ubikCode: order.ubikCode || null,
      businessName: String(order.businessName || 'Negocio').slice(0, 160),
      items,
      total: Number(order.total ?? order.subtotal ?? 0) || 0,
      currency: String(order.currency || 'CUP').slice(0, 12),
      paymentMethod: String(order.paymentMethod || '').toLowerCase(),
      localPaymentAmountCUP:
        Number.isFinite(Number(order.localPaymentAmountCUP)) &&
        Number(order.localPaymentAmountCUP) > 0
          ? Number(order.localPaymentAmountCUP)
          : null,
      createdAt: order.createdAt || null,
      paymentStatus: String(order.paymentStatus || order.status || 'unknown'),
      crypto: cryptoStatus
    });
  }

  // Descarga QR PNG de una factura pública; no modifica pagos.
  if (path[0] === 'public' && path[1] === 'invoices' &&
      path[2] && path[3] === 'qr.png' && path.length === 4 &&
      method === 'GET') {
    const token = String(path[2]);
    if (!/^[0-9a-f-]{36}$/i.test(token)) {
      return json({ error: 'Factura no encontrada' }, 404);
    }
    const order = await db.collection('orders').findOne(
      { publicInvoiceId: token },
      { projection: { _id: 0, publicInvoiceId: 1 } }
    );
    if (!order) return json({ error: 'Factura no encontrada' }, 404);

    const requestOrigin = new URL(request.url).origin;
    const base = BASE_URL && !BASE_URL.includes('localhost')
      ? BASE_URL : requestOrigin;
    const verifyUrl = base.replace(/\/+$/, '') +
      '/invoice/' + encodeURIComponent(order.publicInvoiceId);
    const png = await QRCode.toBuffer(verifyUrl, {
      type: 'png', errorCorrectionLevel: 'M', margin: 2, width: 480
    });
    return new NextResponse(png, {
      status: 200,
      headers: {
        'Content-Type': 'image/png',
        'Content-Disposition': 'attachment; filename="qr-factura-' +
          String(order.publicInvoiceId).slice(0, 8) + '.png"',
        'Cache-Control': 'private, no-store, max-age=0'
      }
    });
  }

  // Categories
  if (path[0] === 'categories' && method === 'GET') {
    // Categories are static — cache aggressively for 1 hour
    return jsonCached({ categories: CATEGORIES, businessTypes: BUSINESS_TYPES, currencies: CURRENCIES }, 200, 3600);
  }

  // Stats
  if (path[0] === 'stats' && method === 'GET') {
    const [productsCount, businessesCount, usersCount, servicesCount, activeBusinessesAgg] = await Promise.all([
      db.collection('products').countDocuments({ available: true, $or: [{ stock: { $gt: 0 } }, { stock: { $exists: false } }] }),
      db.collection('businesses').countDocuments(),
      db.collection('users').countDocuments(),
      db.collection('products').countDocuments({ category: 'servicios', available: true }),
      db.collection('products').aggregate([
        { $match: { available: true, $or: [{ stock: { $gt: 0 } }, { stock: { $exists: false } }] } },
        { $group: { _id: '$businessId' } },
        { $count: 'n' },
      ]).toArray(),
    ]);
    const activeBusinessesCount = activeBusinessesAgg[0]?.n || 0;
    // Cache shorter (15s) so business/user/product counts feel near-real-time
    return jsonCached({ productsCount, businessesCount, usersCount, servicesCount, activeBusinessesCount }, 200, 15);
  }

  // ===== AUTH =====
  if (path[0] === 'auth') {
    if (path[1] === 'register' && method === 'POST') {
      const ip = getClientIP(request);
      const limit = await rateLimit(db, ip, 'register', 5, 10 * 60 * 1000);
      if (!limit.allowed) return json({ error: 'Demasiados intentos. Intenta más tarde.', retryAfter: limit.retryAfter }, 429);
      const body = await request.json();
      const parsedRegister = registerSchema.safeParse(body || {});
      if (!parsedRegister.success) {
        return json({
          error: 'Datos de registro inválidos',
          details: parsedRegister.error.flatten().fieldErrors,
        }, 400);
      }
      const { email, password, accountType, name, businessName, whatsapp, location, description, logo, instagram, facebook, businessType, country, province, municipality, address } = parsedRegister.data;
      const type = accountType;
      const existing = await db.collection('users').findOne({ email: email.toLowerCase() });
      if (existing) return json({ error: 'El email ya está registrado' }, 400);

      const hashed = await bcrypt.hash(password, 10);
      const userId = uuidv4();
      const now = new Date().toISOString();
      let businessId = null;
      let business = null;
      if (type === 'seller') {
        // Cloudinary auto-upload for business logo if base64
        let finalLogo = logo || '';
        if (finalLogo && finalLogo.startsWith('data:') && CLOUDINARY_ENABLED) {
          try { finalLogo = await uploadToCloudinary(finalLogo, 'logos'); }
          catch (e) { console.error('[Cloudinary] logo upload failed:', e?.message || e); }
        }
        businessId = uuidv4();
        business = {
          id: businessId,
          userId,
          name: businessName,
          logo: finalLogo,
          description: description || '',
          whatsapp,
          telegram: body.telegram || '',
          sms: body.sms || whatsapp || '',
          location: location || '',
          instagram: instagram || '',
          facebook: facebook || '',
          businessType: businessType || 'tienda',
          country: country || 'Cuba',
          province: typeof province === 'string' ? province.trim() : '',
          municipality: typeof municipality === 'string' ? municipality.trim() : '',
          address: typeof address === 'string' ? address.trim() : '',
          sellingApproved: false,
          verified: false,
          createdAt: now,
        };
        await db.collection('businesses').insertOne(business);
      }
      const user = {
        id: userId,
        email: email.toLowerCase(),
        password: hashed,
        name: name || businessName || email.split('@')[0],
        role: 'user',
        accountType: type,
        businessId,
        plan: type === 'seller' ? 'basico' : 'free',
        planExpiresAt: null,
        createdAt: now,
      };
      await db.collection('users').insertOne(user);

      const token = jwt.sign({ id: userId, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: '12h' });
      const { password: _, ...userOut } = user;
      return json({ token, user: userOut, business });
    }

    if (path[1] === 'login' && method === 'POST') {
      const ip = getClientIP(request);
      const limit = await rateLimit(db, ip, 'login', 10, 60000);
      if (!limit.allowed) return json({ error: 'Demasiados intentos. Intenta más tarde.', retryAfter: limit.retryAfter }, 429);
      const body = await request.json();
      const parsedLogin = loginSchema.safeParse(body || {});
      if (!parsedLogin.success) {
        return json({
          error: 'Email o contraseña inválidos',
          details: parsedLogin.error.flatten().fieldErrors,
        }, 400);
      }
      const { email, password } = parsedLogin.data;
      const normalizedEmail = email;
      const user = await db.collection('users').findOne({ email: normalizedEmail });
      if (!user || typeof user.password !== 'string' || !user.password) return json({ error: 'Credenciales inválidas' }, 401);
      const ok = await bcrypt.compare(password, user.password);
      if (!ok) return json({ error: 'Credenciales inválidas' }, 401);
      const business = await db.collection('businesses').findOne({ id: user.businessId });
      const effectiveUser = isConfiguredAdmin(user) ? { ...user, role: 'admin' } : user;
      const token = jwt.sign({ id: effectiveUser.id, email: effectiveUser.email, role: effectiveUser.role }, JWT_SECRET, { expiresIn: '12h' });
      const { password: _, ...userOut } = effectiveUser;
      return json({ token, user: userOut, business });
    }

    if (path[1] === 'me' && method === 'GET') {
      const { user, error } = await requireUser(request);
      if (error) return error;
      const business = user.businessId ? await db.collection('businesses').findOne({ id: user.businessId }) : null;
      const effectiveUser = isConfiguredAdmin(user) ? { ...user, role: 'admin' } : user;
      const { password: _, ...userOut } = effectiveUser;
      return json({ user: userOut, business });
    }

    if (path[1] === 'upgrade-seller' && method === 'POST') {
      const { user, error } = await requireUser(request);
      if (error) return error;
      if (user.businessId) return json({ error: 'Ya tienes un negocio' }, 400);
      const body = await request.json();
      // The upgrade form sends businessName but businessSchema requires name.
      const parsed = businessSchema.safeParse({ ...body, name: body?.name || body?.businessName });
      if (!parsed.success) {
        return json({ error: 'Datos inválidos', details: parsed.error.flatten().fieldErrors }, 400);
      }
      const { name: businessName, whatsapp, location, description, logo, telegram, sms, instagram, facebook, businessType, country } = parsed.data;
      // Cloudinary auto-upload for business logo if base64
      let finalLogo = logo || '';
      if (finalLogo && finalLogo.startsWith('data:') && CLOUDINARY_ENABLED) {
        try { finalLogo = await uploadToCloudinary(finalLogo, 'logos'); }
        catch (e) { console.error('[Cloudinary] logo upload failed:', e?.message || e); }
      }
      const businessId = uuidv4();
      const now = new Date().toISOString();
      const business = {
        id: businessId, userId: user.id,
        name: businessName, logo: finalLogo, description: description || '',
        whatsapp, telegram: telegram || '', sms: sms || whatsapp || '',
        location: location || '', instagram: instagram || '', facebook: facebook || '',
        businessType: businessType || 'tienda', country: country || 'Cuba',
        sellingApproved: false,
        verified: false, createdAt: now,
      };
      await db.collection('businesses').insertOne(business);
      await db.collection('users').updateOne(
        { id: user.id },
        { $set: { businessId, accountType: 'seller', plan: 'basico' } }
      );
      const updated = await db.collection('users').findOne({ id: user.id });
      const { password: _, ...userOut } = updated;
      return json({ user: userOut, business, message: '¡Bienvenido como vendedor!' });
    }

    if (path[1] === 'forgot' && method === 'POST') {
      const ip = getClientIP(request);
      const limit = await rateLimit(db, ip, 'forgot', 5, 60000);
      if (!limit.allowed) return json({ error: 'Demasiadas solicitudes. Intenta más tarde.', retryAfter: limit.retryAfter }, 429);

      const body = await request.json();
      const parsed = forgotSchema.safeParse(body || {});
      if (!parsed.success) {
        return json({ error: 'Email inválido', details: parsed.error.flatten().fieldErrors }, 400);
      }

      const genericMessage = 'Si el correo está registrado, te enviamos un mensaje con instrucciones para restablecer tu contraseña.';
      const u = await db.collection('users').findOne({ email: parsed.data.email });

      if (u) {
        const resetToken = uuidv4().replace(/-/g, '').slice(0, 24);
        const resetExpires = new Date(Date.now() + 30 * 60 * 1000).toISOString();
        await db.collection('users').updateOne({ id: u.id }, { $set: { resetToken, resetExpires } });
        try {
          await sendPasswordResetEmail(u.email, u.name || '', resetToken);
        } catch (emailError) {
          console.error('[Password Reset] Email delivery failed:', emailError?.message || emailError);
        }
      }

      return json({ message: genericMessage });
    }

    if (path[1] === 'reset' && method === 'POST') {
      // Rate limiting
      const ip = getClientIP(request);
      const rl = await rateLimit(db, ip, 'reset', 5, 60000);
      if (!rl.allowed) return json({ error: 'Demasiados intentos. Intenta más tarde.', retryAfter: rl.retryAfter }, 429);

      const body = await request.json();
      const parsed = resetSchema.safeParse(body);
      if (!parsed.success) {
        return json({ error: 'Datos inválidos', details: parsed.error.flatten().fieldErrors }, 400);
      }
      const { token: rt, password: newPassword } = parsed.data;
      const u = await db.collection('users').findOne({ resetToken: rt });
      if (!u) return json({ error: 'Token inválido' }, 400);
      if (new Date(u.resetExpires) < new Date()) return json({ error: 'Token expirado' }, 400);
      const hashed = await bcrypt.hash(newPassword, 10);
      await db.collection('users').updateOne(
        { id: u.id },
        { $set: { password: hashed }, $unset: { resetToken: '', resetExpires: '' } }
      );
      return json({ message: 'Contraseña actualizada' });
    }
  }

  // ===== BUSINESSES =====
  if (path[0] === 'businesses') {
    // Helper: strip private contact fields when business has showContactsPublicly === false
    const sanitizeBusiness = (biz, viewerUser) => {
      if (!biz) return biz;

      const isOwner = Boolean(
        viewerUser && (viewerUser.id === biz.userId || viewerUser.role === 'admin')
      );

      // El vendedor y el administrador conservan acceso a la configuración interna.
      if (isOwner) return biz;

      // Nunca exponer públicamente la cuenta utilizada para contrastar los SMS.
      const safeBiz = { ...biz };
      delete safeBiz.transfermovilAccount;
      delete safeBiz.transfermovilVerificationPhone;

      // Respetar también la privacidad de los contactos del negocio.
      if (biz.showContactsPublicly === false) {
        return {
          ...safeBiz,
          whatsapp: '',
          telegram: '',
          sms: '',
          messenger: '',
          instagram: '',
          facebook: '',
          contactsHidden: true
        };
      }

      return safeBiz;
    };
    if (path[1] && method === 'GET') {
      const business = await db.collection('businesses').findOne({ id: path[1] });
      if (!business) return json({ error: 'Negocio no encontrado' }, 404);
      const products = await db.collection('products').find({ businessId: path[1] }).sort({ createdAt: -1 }).toArray();
      // Try to identify viewer (optional auth) so owners still see their own contacts
      let viewer = null;
      try { const r = await requireUser(request); if (!r.error) viewer = r.user; } catch {}
      const safeBiz = sanitizeBusiness(business, viewer);
      // Also strip business field from products that include nested business contact info
      return json({ business: safeBiz, products });
    }

    // Public list endpoint — slim, cached. Powers home "Negocios destacados".
    if (!path[1] && method === 'GET') {
      const limit = Math.min(40, Math.max(1, parseInt(url.searchParams.get('limit') || '12', 10)));
      const country = url.searchParams.get('country') || '';
      const businessType = url.searchParams.get('businessType') || '';
      const verifiedOnly = url.searchParams.get('verified') === 'true';
      const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      // 1) First, find businesses that HAVE active products (with counts).
      const counts = await db.collection('products').aggregate([
        { $match: { available: true, $or: [{ stock: { $gt: 0 } }, { stock: { $exists: false } }] } },
        { $group: { _id: '$businessId', n: { $sum: 1 }, latest: { $max: '$createdAt' } } },
        { $sort: { n: -1, latest: -1 } },
        { $limit: limit * 3 },
      ]).toArray();
      const activeIds = counts.map((c) => c._id);
      const countMap = Object.fromEntries(counts.map((c) => [c._id, c.n]));
      if (activeIds.length === 0) {
        return jsonCached({ businesses: [], total: 0 }, 200, 30);
      }
      // 2) Then fetch the actual business docs filtered by country/type/verified.
      const f = { id: { $in: activeIds } };
      if (country) f.country = { $regex: escapeRe(country), $options: 'i' };
      if (businessType) f.businessType = businessType;
      if (verifiedOnly) f.verified = true;
      const docs = await db.collection('businesses')
        .find(f, { projection: { name: 1, logo: 1, description: 1, location: 1, country: 1, businessType: 1, verified: 1, id: 1, showContactsPublicly: 1, createdAt: 1 } })
        .toArray();
      // 3) Preserve aggregation ordering (most products first) + boost verified to top.
      const orderIndex = Object.fromEntries(activeIds.map((id, i) => [id, i]));
      docs.sort((a, b) => {
        if (a.verified !== b.verified) return a.verified ? -1 : 1;
        return (orderIndex[a.id] ?? 999) - (orderIndex[b.id] ?? 999);
      });
      const enriched = docs
        .map((b) => ({ ...b, productsCount: countMap[b.id] || 0 }))
        .slice(0, limit);
      return jsonCached({ businesses: enriched, total: enriched.length }, 200, 30);
    }

    if (path[1] && method === 'PUT') {
      const { user, error } = await requireUser(request);
      if (error) return error;
      const business = await db.collection('businesses').findOne({ id: path[1] });
      if (!business) return json({ error: 'No encontrado' }, 404);
      if (business.userId !== user.id && user.role !== 'admin') return json({ error: 'Sin permiso' }, 403);
      const body = await request.json();
      const allowed = ['name', 'logo', 'description', 'whatsapp', 'telegram', 'sms', 'location', 'instagram', 'facebook',
        'showContactsPublicly', 'province', 'municipality', 'address', 'openingHours', 'closingHours', 'messenger',
        'businessType', 'country', 'taxPercent',
        'transfermovilEnabled', 'transfermovilNumber', 'transfermovilName', 'transfermovilAccount', 'transfermovilContactPhone', 'transfermovilVerificationPhone',
        'enzonaEnabled', 'enzonaRecipient', 'enzonaCardNumber', 'enzonaPhone'];
      const update = {};
      for (const k of allowed) if (k in body) update[k] = body[k];
      if ('taxPercent' in body) {
        if (typeof body.taxPercent !== 'number' || !Number.isFinite(body.taxPercent) || body.taxPercent < 0 || body.taxPercent > 100) {
          return json({ error: 'El impuesto general debe ser un número entre 0 y 100%.' }, 400);
        }
        update.taxPercent = Math.round((body.taxPercent + Number.EPSILON) * 100) / 100;
      }

      // Validar configuración de Transfermóvil y EnZona.
      for (const key of ['transfermovilEnabled', 'enzonaEnabled']) {
        if (key in body && typeof body[key] !== 'boolean') {
          return json({ error: `El campo ${key} debe ser verdadero o falso.` }, 400);
        }
      }

      const paymentTextLimits = {
        transfermovilNumber: 40,
        transfermovilName: 100,
        transfermovilAccount: 60,
        transfermovilContactPhone: 30,
        transfermovilVerificationPhone: 30,
        enzonaRecipient: 150,
        enzonaCardNumber: 60,
        enzonaPhone: 30,
      };

      for (const [key, maxLength] of Object.entries(paymentTextLimits)) {
        if (!(key in body)) continue;
        if (typeof body[key] !== 'string') {
          return json({ error: `El campo ${key} debe ser texto.` }, 400);
        }
        const value = body[key].trim();
        if (value.length > maxLength) {
          return json({ error: `El campo ${key} supera la longitud permitida.` }, 400);
        }
        if (value && value.length < 3) {
          return json({ error: `El campo ${key} es demasiado corto.` }, 400);
        }
        update[key] = value;
      }

      const mergedPayment = { ...business, ...update };
      if (mergedPayment.transfermovilEnabled === true &&
          !String(mergedPayment.transfermovilNumber || '').trim()) {
        return json({ error: 'Introduce el número o tarjeta receptora antes de habilitar Transfermóvil.' }, 400);
      }
      if (mergedPayment.transfermovilEnabled === true &&
          !String(mergedPayment.transfermovilName || '').trim()) {
        return json({ error: 'Introduce el nombre del titular antes de habilitar Transfermóvil.' }, 400);
      }
      if (mergedPayment.transfermovilEnabled === true &&
          !String(mergedPayment.transfermovilContactPhone || '').trim()) {
        return json({ error: 'Introduce el móvil de contacto antes de habilitar Transfermóvil.' }, 400);
      }
      if (mergedPayment.transfermovilEnabled === true) {
        const verificationPhone = String(
          mergedPayment.transfermovilVerificationPhone || ''
        ).trim();
        if (!verificationPhone) {
          return json({ error: 'Introduce el móvil receptor que recibirá los SMS de Transfermóvil antes de habilitarlo.' }, 400);
        }
        update.transfermovilVerificationPhone = verificationPhone;
        mergedPayment.transfermovilVerificationPhone = verificationPhone;
      }

      if (mergedPayment.transfermovilEnabled === true && mergedPayment.enzonaEnabled === true) {
        const transferPhone = String(mergedPayment.transfermovilVerificationPhone || '').replace(/\D/g, '');
        const enzonaPhone = String(mergedPayment.enzonaPhone || '').replace(/\D/g, '');
        if (!transferPhone || !enzonaPhone || transferPhone !== enzonaPhone) {
          return json({ error: 'Transfermóvil y EnZona deben usar el mismo móvil físico para la APK.' }, 400);
        }
      }

      if (mergedPayment.enzonaEnabled === true) {
        if (!String(mergedPayment.enzonaRecipient || '').trim()) {
          return json({ error: 'Introduce el destinatario antes de habilitar EnZona.' }, 400);
        }
        if (!String(mergedPayment.enzonaCardNumber || '').trim()) {
          return json({ error: 'Introduce la tarjeta receptora antes de habilitar EnZona.' }, 400);
        }
        if (!String(mergedPayment.enzonaPhone || '').trim()) {
          return json({ error: 'Introduce el móvil receptor antes de habilitar EnZona.' }, 400);
        }
      }

      if ('cryptoPayoutWallets' in body) {
        const wallets = body.cryptoPayoutWallets;
        const networks = ['BASE', 'ARBITRUM', 'BEP20'];
        if (!wallets || typeof wallets !== 'object' || Array.isArray(wallets)) {
          return json({ error: 'La configuración de billeteras no es válida.' }, 400);
        }
        const cleanWallets = {};
        for (const [network, value] of Object.entries(wallets)) {
          if (!networks.includes(network) || typeof value !== 'string' || value.length > 100) {
            return json({ error: 'Red o dirección de billetera no válida.' }, 400);
          }
          const address = value.trim();
          if (address && (
            network === 'TRC20'
              ? !isValidTronAddress(address)
              : !isAddress(address)
          )) {
            return json({ error: `La dirección configurada para ${network} no es válida.` }, 400);
          }
          cleanWallets[network] = address;
        }
        update.cryptoPayoutWallets = {
          ...(business.cryptoPayoutWallets || {}),
          ...cleanWallets
        };
      }


      if ('deliveryEnabled' in body) {
        if (user.role !== 'admin') {
          return json({ error: 'Solo un administrador puede autorizar o revocar las entregas.' }, 403);
        }
        if (typeof body.deliveryEnabled !== 'boolean') {
          return json({ error: 'El estado de entregas debe ser verdadero o falso.' }, 400);
        }
        if (body.deliveryEnabled && business.verified !== true) {
          return json({ error: 'Solo se pueden habilitar entregas para negocios verificados.' }, 400);
        }
        update.deliveryEnabled = body.deliveryEnabled;
      }

      if ('deliveryFeeCUP' in body) {
        if (business.deliveryEnabled !== true && user.role !== 'admin') {
          return json({ error: 'El administrador debe habilitar las entregas antes de configurar la tarifa.' }, 403);
        }
        if (
          typeof body.deliveryFeeCUP !== 'number' ||
          !Number.isFinite(body.deliveryFeeCUP) ||
          body.deliveryFeeCUP < 0 ||
          body.deliveryFeeCUP > 1000000
        ) {
          return json({ error: 'La tarifa debe ser un número entre 0 y 1000000 CUP.' }, 400);
        }
        update.deliveryFeeCUP = Math.round(
          (body.deliveryFeeCUP + Number.EPSILON) * 100
        ) / 100;
      }

      // Validation: if hiding contacts, require physical presence info
      const merged = { ...business, ...update };
      if (merged.showContactsPublicly === false) {
        const missing = [];
        if (!merged.province) missing.push('provincia');
        if (!merged.municipality) missing.push('municipio');
        if (!merged.address) missing.push('dirección');
        if (!merged.openingHours) missing.push('horario apertura');
        if (!merged.closingHours) missing.push('horario cierre');
        if (missing.length) {
          return json({
            error: `Si ocultas los contactos debes agregar dirección física y horarios. Faltan: ${missing.join(', ')}.`,
            missing,
          }, 400);
        }
      }

      // Cloudinary auto-upload for logo if base64
      if (update.logo && typeof update.logo === 'string' && update.logo.startsWith('data:') && CLOUDINARY_ENABLED) {
        try { update.logo = await uploadToCloudinary(update.logo, 'logos'); }
        catch (e) { console.error('[Cloudinary] logo edit upload failed:', e?.message || e); }
      }
      await db.collection('businesses').updateOne({ id: path[1] }, { $set: update });
      const updated = await db.collection('businesses').findOne({ id: path[1] });

      // Recuperación segura de escrows bloqueados cuando se configura la billetera.
      // Solo actualiza el registro; nunca firma ni transmite transacciones.
      let recoveredEscrows = 0;
      if ('cryptoPayoutWallets' in body) {
        const blockedLedgers = await db.collection('settlement_ledger')
          .find({
            businessId: path[1],
            releaseStatus: 'pending_custody_integration',
            releaseTxHash: null,
            $or: [
              { status: 'blocked_missing_seller_wallet' },
              {
                status: 'confirmed_pending_release',
                $or: [
                  { payoutAddress: null },
                  { payoutAddress: { $exists: false } },
                  { payoutAddress: '' },
                ],
              },
            ],
          })
          .batchSize(100);

        for await (const ledger of blockedLedgers) {
          const network = String(ledger.payoutNetwork || ledger.network || '').toUpperCase();
          const payoutAddress = updated?.cryptoPayoutWallets?.[network];
          if (!payoutAddress || typeof payoutAddress !== 'string' || !payoutAddress.trim()) continue;

          const order = await db.collection('orders').findOne({
        id: ledger.orderId,
        businessId: path[1],
        publicInvoiceId: ledger.publicInvoiceId,
      });

      if (
        !order ||
        order.buyerId !== ledger.buyerId ||
        !order.buyerReceiptConfirmation?.confirmedAt ||
        !order.sellerDeliveryConfirmation?.confirmedAt
      ) continue;

      const invoice = ledger.cryptoInvoiceId
        ? await db.collection('crypto_invoices').findOne({
            id: ledger.cryptoInvoiceId,
            orderId: order.id,
          })
        : await db.collection('crypto_invoices').findOne({ orderId: order.id });

      if (
        !invoice ||
        invoice.status !== 'approved' ||
        invoice.orderId !== order.id ||
        invoice.buyerId !== order.buyerId ||
        invoice.businessId !== order.businessId ||
        invoice.network?.toUpperCase() !== network ||
        (order.cryptoInvoiceId && invoice.id !== order.cryptoInvoiceId)
      ) continue;

      // Reconstruir importes solo desde la factura aprobada.
      const decimals = Number(invoice.decimals);
      const invoiceRaw = String(invoice.expectedAmountRaw ?? '');
      if (
        !Number.isInteger(decimals) ||
        decimals < 0 ||
        decimals > 36 ||
        !/^\d+$/.test(invoiceRaw) ||
        BigInt(invoiceRaw) <= 0n
      ) continue;

      const rate = invoice.commissionRateBps;
      const commissionRateBps = Number(rate);
      if (
        !Number.isInteger(commissionRateBps) ||
        commissionRateBps < 0 ||
        commissionRateBps > 3000
      ) continue;

      const grossAmountRaw = BigInt(invoiceRaw);
      const commissionAmountRaw =
        (grossAmountRaw * BigInt(commissionRateBps) + 5000n) / 10000n;
      const sellerNetAmountRaw = grossAmountRaw - commissionAmountRaw;

      const grossAmount = Number(formatUnits(grossAmountRaw, decimals));
      const commissionAmount = Number(formatUnits(commissionAmountRaw, decimals));
      const sellerNetAmount = Number(formatUnits(sellerNetAmountRaw, decimals));
      if (![grossAmount, commissionAmount, sellerNetAmount].every(Number.isFinite)) continue;

      const result = await db.collection('settlement_ledger').updateOne(
        {
          publicInvoiceId: ledger.publicInvoiceId,
          businessId: path[1],
          status: ledger.status,
          releaseStatus: 'pending_custody_integration',
          releaseTxHash: null,
          amountDecimals: { $in: [null, decimals] },
          commissionRateBps: { $in: [null, commissionRateBps] },
          grossAmountRaw: { $in: [null, grossAmountRaw.toString()] },
          commissionAmountRaw: { $in: [null, commissionAmountRaw.toString()] },
          sellerNetAmountRaw: { $in: [null, sellerNetAmountRaw.toString()] },
          grossAmount: { $in: [null, grossAmount] },
          commissionAmount: { $in: [null, commissionAmount] },
          sellerNetAmount: { $in: [null, sellerNetAmount] },
        },
        {
          $set: {
            payoutNetwork: network,
            payoutAddress: payoutAddress.trim(),
            payoutDestinationStatus: 'configured_pending_custody_integration',
            amountDecimals: decimals,
            grossAmountRaw: grossAmountRaw.toString(),
            commissionAmountRaw: commissionAmountRaw.toString(),
            sellerNetAmountRaw: sellerNetAmountRaw.toString(),
            grossAmount,
            commissionRateBps,
            commissionAmount,
            sellerNetAmount,
            status: 'confirmed_pending_release',
            releaseStatus: 'pending_custody_integration',
            releaseTxHash: null,
            buyerConfirmedAt: order.buyerReceiptConfirmation.confirmedAt,
            sellerConfirmedAt: order.sellerDeliveryConfirmation.confirmedAt,
            updatedAt: new Date().toISOString(),
          },
        }
      );
      if (result.modifiedCount === 1) recoveredEscrows++;
        }
      }

      return json({ business: updated, recoveredEscrows });
    }
  }

  // ===== PRODUCTS =====
  // ===== SEARCH SUGGESTIONS (autocompletado) =====
  if (path[0] === 'search' && path[1] === 'suggest' && method === 'GET') {
    const q = (url.searchParams.get('q') || '').trim();
    if (q.length < 2) return jsonCached({ suggestions: [] }, 200, 60);
    const limit = 6;
    const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');

    // Run all 3 lookups in parallel (categories first since it's just an in-memory filter)
    const matchedCategories = CATEGORIES
      .filter((c) => regex.test(c.name))
      .slice(0, 3)
      .map((c) => ({ type: 'category', label: `${c.icon} ${c.name}`, value: c.id }));

    const [products, businesses] = await Promise.all([
      db.collection('products')
        .find(
          { available: true, $and: [{ $or: [{ stock: { $gt: 0 } }, { stock: { $exists: false } }] }], name: { $regex: regex } },
          { projection: { id: 1, name: 1, price: 1, currency: 1, category: 1 } }
        )
        .limit(limit)
        .toArray(),
      db.collection('businesses')
        .find({ name: { $regex: regex } }, { projection: { id: 1, name: 1 } })
        .limit(3)
        .toArray(),
    ]);

    const suggestions = [
      ...matchedCategories,
      ...products.map((p) => ({ type: 'product', label: p.name, value: p.id, price: p.price, currency: p.currency, category: p.category })),
      ...businesses.map((b) => ({ type: 'business', label: `🏪 ${b.name}`, value: b.id })),
    ].slice(0, 10);

    // 5 min cache: suggestions don't change often
    return jsonCached({ suggestions }, 200, 300);
  }

  if (path[0] === 'products') {
    if (!path[1] && method === 'GET') {
      const q = url.searchParams.get('q') || '';
      const category = url.searchParams.get('category') || '';
      const subcategory = url.searchParams.get('subcategory') || '';
      const featured = url.searchParams.get('featured');
      const excludeFeatured = url.searchParams.get('excludeFeatured') === 'true';
      const businessId = url.searchParams.get('businessId') || '';
      const businessName = url.searchParams.get('businessName') || '';
      const businessType = url.searchParams.get('businessType') || '';
      const country = url.searchParams.get('country') || '';
      const location = url.searchParams.get('location') || '';
      const province = url.searchParams.get('province') || '';
      const municipality = url.searchParams.get('municipality') || '';
      const physicalOnly = url.searchParams.get('physicalOnly') === 'true'; // only products with hidden contacts
      const priceMin = url.searchParams.get('priceMin');
      const priceMax = url.searchParams.get('priceMax');
      const currency = url.searchParams.get('currency') || '';
      const since = url.searchParams.get('since'); // ISO date string

      // Pagination (Cuba/100K opt): default smaller page, support page/limit
      const lite = url.searchParams.get('lite') === 'true';
      const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10));
      const limit = Math.min(60, Math.max(1, parseInt(url.searchParams.get('limit') || '20', 10)));
      const skip = (page - 1) * limit;

      // Las ventas globales y la aprobación administrativa controlan
      // qué negocios pueden aparecer en el catálogo público.
      const marketplaceSettings = await getSettings(db);
      if (marketplaceSettings.sellerSalesEnabled === false) {
        return jsonCached({ products: [], total: 0, page, limit, hasMore: false }, 200, 5);
      }

      const filter = { available: true };
      // Smart stock: hide products with stock === 0 from public marketplace
      // (sellers still see them in their dashboard via /my/products)
      filter.$and = [
        { $or: [{ stock: { $gt: 0 } }, { stock: { $exists: false } }] },
      ];
      // Escape regex special chars so users can search with parens, dots, dashes, etc.
      const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (q.trim()) {
        const safeQ = escapeRe(q.trim());

        const matchingBusinesses = await db.collection('businesses')
          .find(
            { name: { $regex: safeQ, $options: 'i' } },
            { projection: { id: 1 } }
          )
          .limit(500)
          .toArray();

        const matchingBusinessIds = matchingBusinesses
          .map((business) => business.id)
          .filter(Boolean);

        const searchConditions = [
          { name: { $regex: safeQ, $options: 'i' } },
          { description: { $regex: safeQ, $options: 'i' } },
          { category: { $regex: safeQ, $options: 'i' } },
        ];

        if (matchingBusinessIds.length) {
          searchConditions.push({
            businessId: { $in: matchingBusinessIds },
          });
        }

        // Mantener el filtro de stock y combinar correctamente la búsqueda.
        filter.$and.push({ $or: searchConditions });
      }
      if (category) filter.category = category;
      if (subcategory) filter.subcategory = subcategory;
      if (currency) filter.currency = currency;
      if (featured === 'true') filter.featured = true;
      if (excludeFeatured) filter.featured = { $ne: true };
      if (businessId) filter.businessId = businessId;
      // Filter by business name OR by business type / country (regex on businesses, then narrow by businessId)
      if (businessName || businessType || country || province || municipality) {
        const bizFilter = {};
        const bizAnd = [];
        if (businessName) bizFilter.name = { $regex: escapeRe(businessName.trim()), $options: 'i' };
        if (businessType) bizFilter.businessType = businessType;
        if (country) bizFilter.country = { $regex: escapeRe(country.trim()), $options: 'i' };

        if (province) {
          const re = { $regex: escapeRe(province.trim()), $options: 'i' };
          bizAnd.push({ $or: [{ province: re }, { location: re }, { address: re }] });
        }
        if (municipality) {
          const re = { $regex: escapeRe(municipality.trim()), $options: 'i' };
          bizAnd.push({ $or: [{ municipality: re }, { location: re }, { address: re }] });
        }
        if (bizAnd.length) bizFilter.$and = bizAnd;

        const matchingBiz = await db.collection('businesses')
          .find(bizFilter, { projection: { id: 1 } })
          .limit(500)
          .toArray();
        const ids = matchingBiz.map((b) => b.id).filter(Boolean);

        if (ids.length === 0) {
          return jsonCached({ products: [], total: 0, page, limit, hasMore: false }, 200, 30);
        }

        const businessMatch = { businessId: { $in: ids } };
        if (filter.businessId) {
          if (!ids.includes(filter.businessId)) {
            return jsonCached({ products: [], total: 0, page, limit, hasMore: false }, 200, 30);
          }
        } else {
          filter.businessId = businessMatch.businessId;
        }

        // La provincia y el municipio se verifican en el negocio asociado.
        // No exigir que también estén duplicados en cada producto.
      }
      if (location) filter.location = { $regex: escapeRe(location), $options: 'i' };

      if (physicalOnly) filter.showPublicContact = false;
      if (priceMin || priceMax) {
        filter.price = {};
        if (priceMin) filter.price.$gte = Number(priceMin);
        if (priceMax) filter.price.$lte = Number(priceMax);
      }
      if (since) filter.createdAt = { $gte: since };

      // In lite mode, project out the heavy `image` field (huge base64) to drastically reduce payload size for Cuban connections
      const projection = lite ? { image: 0 } : {};

      const cursor = db.collection('products').find(filter, { projection }).sort({ featured: -1, createdAt: -1 }).skip(skip).limit(limit);
      const [items, total] = await Promise.all([
        cursor.toArray(),
        db.collection('products').countDocuments(filter),
      ]);
      // attach business info (slim)
      const bizIds = [...new Set(items.map((p) => p.businessId))];
      const businesses = bizIds.length
        ? await db.collection('businesses')
            .find({ id: { $in: bizIds } })
            .toArray()
        : [];
      const bizMap = Object.fromEntries(businesses.map((b) => {
        // Nunca exponer datos internos de verificación en respuestas públicas.
        const { transfermovilAccount, transfermovilVerificationPhone, ...publicBizFields } = b;
        // Publicar los métodos disponibles sin revelar datos privados de verificación.
        const canAcceptOrders =
          marketplaceSettings.sellerSalesEnabled !== false &&
          b.sellingApproved === true;

        const publicBiz = {
          ...publicBizFields,
          canAcceptOrders,
          availablePaymentMethods: canAcceptOrders
            ? getAvailableBusinessPaymentMethods(b)
            : [],
        };
        let safe = publicBiz;
        // Respetar la privacidad de los contactos públicos del negocio.
        if (publicBiz.showContactsPublicly === false) {
          const { whatsapp, telegram, sms, messenger, instagram, facebook, ...rest } = safe;
          safe = { ...rest, contactsHidden: true };
        }
        if (lite) {
          // Strip heavy logo (base64) in lite mode for Cuban connections
          const { logo, ...rest } = safe;
          return [b.id, { ...rest, hasLogo: !!logo }];
        }
        return [b.id, safe];
      }));
      const enriched = items.map((p) => {
        const biz = bizMap[p.businessId] || null;
        // Per-product privacy: if showPublicContact === false on the product, hide business contacts
        // for THIS product (regardless of business-level setting).
        const productHidesContacts = p.showPublicContact === false;
        let safeBiz = biz;
        if (biz && productHidesContacts) {
          const { whatsapp, telegram, sms, messenger, instagram, facebook, ...rest } = biz;
          safeBiz = { ...rest, contactsHidden: true };
        }
        return { ...p, hasImage: !!p.image || lite, contactsHidden: productHidesContacts || biz?.contactsHidden === true, business: safeBiz };
      });
      // Light cache (30s) so repeat scrolls reuse the response
      return jsonCached({ products: enriched, total, page, limit, hasMore: skip + items.length < total }, 200, 30);
    }

    if (path[1] && method === 'GET') {
      const product = await db.collection('products').findOne({ id: path[1] });
      if (!product) return json({ error: 'Producto no encontrado' }, 404);

      const marketplaceSettings = await getSettings(db);
      const business = await db.collection('businesses').findOne({ id: product.businessId });
      const canAcceptOrders =
        marketplaceSettings.sellerSalesEnabled !== false &&
        business?.sellingApproved === true;

      // Nunca exponer datos internos de verificación en respuestas públicas.
      const { transfermovilAccount, transfermovilVerificationPhone, ...publicBusinessFields } = business || {};
      const publicBusiness = business ? {
        ...publicBusinessFields,
        canAcceptOrders,
        // Los negocios no autorizados no exponen métodos de pago.
        availablePaymentMethods: canAcceptOrders
          ? getAvailableBusinessPaymentMethods(business)
          : [],
      } : null;
      // Per-product privacy: optionally hide business contacts for THIS product
      const productHidesContacts = product.showPublicContact === false;
      let safeBiz = business ? publicBusiness : null;
      if (business && productHidesContacts) {
        const { whatsapp, telegram, sms, messenger, instagram, facebook, ...rest } = publicBusiness;
        safeBiz = { ...rest, contactsHidden: true };
      } else if (business && business.showContactsPublicly === false) {
        // business-level privacy still respected
        const { whatsapp, telegram, sms, messenger, instagram, facebook, ...rest } = publicBusiness;
        safeBiz = { ...rest, contactsHidden: true };
      }
      return json({
        product: {
          ...product,
          contactsHidden: productHidesContacts || (business && business.showContactsPublicly === false),
          canAcceptOrders,
          business: safeBiz,
        },
      });
    }

    if (!path[1] && method === 'POST') {
      const { user, error } = await requireUser(request);
      if (error) return error;
      const body = await request.json();
      const parsed = productSchema.safeParse(body);
      if (!parsed.success) {
        return json({ error: 'Datos inválidos', details: parsed.error.flatten().fieldErrors }, 400);
      }
      const { name, price, description, category, subcategory, stock, image, available, featured, location, currency,
        allowedPaymentMethods, taxPercent, showPublicContact, province, municipality, address, openingHours, closingHours } = parsed.data;

      const businessForLoc = await db.collection('businesses').findOne({ id: user.businessId });
      const marketplaceSettings = await getSettings(db);

      if (marketplaceSettings.sellerSalesEnabled === false) {
        return json({ error: 'Las ventas están desactivadas temporalmente por administración.' }, 403);
      }
      if (!businessForLoc || businessForLoc.sellingApproved !== true) {
        return json({ error: 'Tu negocio necesita la autorización de administración para publicar productos.' }, 403);
      }

      const count = await db.collection('products').countDocuments({ businessId: user.businessId });
      const isPremium = user.plan === 'premium';
      if (!isPremium && count >= 10) {
        return json({ error: 'Límite del plan Básico (10 productos) alcanzado. Actualiza a Premium.' }, 403);
      }
      const availablePaymentMethods = getAvailableBusinessPaymentMethods(businessForLoc);
      const selectedPaymentMethods = allowedPaymentMethods === undefined
        ? availablePaymentMethods
        : [...new Set(allowedPaymentMethods)];

      const unavailableMethods = selectedPaymentMethods.filter(
        (method) => !availablePaymentMethods.includes(method)
      );
      if (unavailableMethods.length) {
        return json({
          error: 'El negocio no tiene habilitados todos los métodos de pago seleccionados.',
          unavailableMethods,
        }, 400);
      }
      if (availablePaymentMethods.length > 0 && selectedPaymentMethods.length === 0) {
        return json({ error: 'Selecciona al menos un método de pago para este producto.' }, 400);
      }


      // Per-product privacy validation: if hiding contacts, require physical info (product OR business)
      if (showPublicContact === false) {
        const eff = (k) => body[k] || (businessForLoc && businessForLoc[k]);
        const missing = [];
        if (!eff('province')) missing.push('provincia');
        if (!eff('municipality')) missing.push('municipio');
        if (!eff('address')) missing.push('dirección');
        if (!eff('openingHours')) missing.push('horario apertura');
        if (!eff('closingHours')) missing.push('horario cierre');
        if (missing.length) {
          return json({
            error: `Si ocultas los contactos debes agregar dirección física y horarios del negocio. Faltan: ${missing.join(', ')}.`,
            missing,
          }, 400);
        }
      }

      // Cloudinary auto-upload
      let finalImage = image || '';
      if (finalImage && finalImage.startsWith('data:') && CLOUDINARY_ENABLED) {
        try { finalImage = await uploadToCloudinary(finalImage, 'products'); }
        catch (e) { console.error('[Cloudinary] product upload failed:', e?.message || e); }
      }

      const product = {
        id: uuidv4(),
        businessId: user.businessId,
        name,
        price: Number(price),
        currency: ['CUP','MLC','USD','EUR','GBP','CAD','MXN','USDT','USDC'].includes(currency) ? currency : 'CUP',
        description: description || '',
        category,
        subcategory: subcategory || '',
        stock: stock != null ? Number(stock) : 0,
        image: finalImage,
        location: location || businessForLoc?.location || '',
        available: available !== false,
        featured: isPremium ? !!featured : false,
        // Per-product privacy
        showPublicContact: showPublicContact !== false,
        allowedPaymentMethods: selectedPaymentMethods,
        taxPercent: taxPercent ?? null,
        province: province || '',
        municipality: municipality || '',
        address: address || '',
        openingHours: openingHours || '',
        closingHours: closingHours || '',
        views: 0,
        createdAt: new Date().toISOString(),
      };
      await db.collection('products').insertOne(product);
      return json({ product });
    }

    if (path[1] && method === 'PUT') {
      const { user, error } = await requireUser(request);
      if (error) return error;
      const product = await db.collection('products').findOne({ id: path[1] });
      if (!product) return json({ error: 'No encontrado' }, 404);
      if (product.businessId !== user.businessId && user.role !== 'admin') return json({ error: 'Sin permiso' }, 403);

      if (user.role !== 'admin') {
        const marketplaceSettings = await getSettings(db);
        const ownerBusiness = await db.collection('businesses').findOne({ id: product.businessId });
        if (marketplaceSettings.sellerSalesEnabled === false || ownerBusiness?.sellingApproved !== true) {
          return json({ error: 'Tu negocio no está autorizado para gestionar productos en este momento.' }, 403);
        }
      }

      const body = await request.json();
      const parsed = productSchema.partial().safeParse(body);
      if (!parsed.success) {
        return json({ error: 'Datos inválidos', details: parsed.error.flatten().fieldErrors }, 400);
      }
      const update = parsed.data;

      if (Array.isArray(update.allowedPaymentMethods)) {
        const businessForPayments = await db.collection('businesses').findOne({
          id: product.businessId,
        });
        const availablePaymentMethods = getAvailableBusinessPaymentMethods(businessForPayments);
        const selectedPaymentMethods = [...new Set(update.allowedPaymentMethods)];
        const unavailableMethods = selectedPaymentMethods.filter(
          (method) => !availablePaymentMethods.includes(method)
        );

        if (unavailableMethods.length) {
          return json({
            error: 'El negocio no tiene habilitados todos los métodos de pago seleccionados.',
            unavailableMethods,
          }, 400);
        }

        if (availablePaymentMethods.length > 0 && selectedPaymentMethods.length === 0) {
          return json({ error: 'Selecciona al menos un método de pago para este producto.' }, 400);
        }

        update.allowedPaymentMethods = selectedPaymentMethods;
      }

      if (update.price != null) update.price = Number(update.price);
      if (update.stock != null) update.stock = Number(update.stock);
      if ('taxPercent' in update && update.taxPercent !== null) {
        if (!Number.isFinite(update.taxPercent) || update.taxPercent < 0 || update.taxPercent > 100) {
          return json({ error: 'El impuesto del producto debe estar entre 0 y 100%.' }, 400);
        }
        update.taxPercent = Math.round((update.taxPercent + Number.EPSILON) * 100) / 100;
      }
      if (update.currency) update.currency = ['CUP','MLC','USD','EUR','GBP','CAD','MXN','USDT','USDC'].includes(update.currency) ? update.currency : 'CUP';
      if (update.featured && user.plan !== 'premium' && user.role !== 'admin') update.featured = false;

      // Validation when hiding contacts (merge of existing product + business fallback)
      const merged = { ...product, ...update };
      if (merged.showPublicContact === false) {
        const biz = await db.collection('businesses').findOne({ id: product.businessId });
        const eff = (k) => merged[k] || (biz && biz[k]);
        const missing = [];
        if (!eff('province')) missing.push('provincia');
        if (!eff('municipality')) missing.push('municipio');
        if (!eff('address')) missing.push('dirección');
        if (!eff('openingHours')) missing.push('horario apertura');
        if (!eff('closingHours')) missing.push('horario cierre');
        if (missing.length) {
          return json({
            error: `Si ocultas los contactos debes agregar dirección física y horarios del negocio. Faltan: ${missing.join(', ')}.`,
            missing,
          }, 400);
        }
      }

      if (update.image && typeof update.image === 'string' && update.image.startsWith('data:') && CLOUDINARY_ENABLED) {
        try { update.image = await uploadToCloudinary(update.image, 'products'); }
        catch (e) { console.error('[Cloudinary] product edit upload failed:', e?.message || e); }
      }
      await db.collection('products').updateOne({ id: path[1] }, { $set: update });
      const updated = await db.collection('products').findOne({ id: path[1] });
      return json({ product: updated });
    }

    if (path[1] && method === 'DELETE') {
      const { user, error } = await requireUser(request);
      if (error) return error;
      const product = await db.collection('products').findOne({ id: path[1] });
      if (!product) return json({ error: 'No encontrado' }, 404);
      if (product.businessId !== user.businessId && user.role !== 'admin') return json({ error: 'Sin permiso' }, 403);
      await db.collection('products').deleteOne({ id: path[1] });
      return json({ ok: true });
    }
  }

  // ===== MY PRODUCTS =====
  if (path[0] === 'my' && path[1] === 'products' && method === 'GET') {
    const { user, error } = await requireUser(request);
    if (error) return error;
    const items = await db.collection('products').find({ businessId: user.businessId }).sort({ createdAt: -1 }).toArray();
    return json({ products: items });
  }

  // ===== SUBSCRIPTION =====
  if (path[0] === 'subscription' && method === 'POST') {
    const { user, error } = await requireUser(request);
    if (error) return error;
    const body = await request.json();
    const parsed = subscriptionSchema.safeParse(body);
    if (!parsed.success) {
      return json({ error: 'Datos inválidos', details: parsed.error.flatten().fieldErrors }, 400);
    }
    const { plan, paymentMethod, reference, screenshot } = parsed.data;
    const settings = await getSettings(db);
    const payment = {
      id: uuidv4(),
      userId: user.id,
      businessId: user.businessId,
      userEmail: user.email,
      plan,
      paymentMethod,
      currency: paymentMethod === 'transfermovil' ? 'CUP' : 'USDC',
      amount: paymentMethod === 'transfermovil'
        ? (settings.premiumPriceCUP != null ? Number(settings.premiumPriceCUP) : Number(settings.premiumPriceUSD || 0) * Number(settings.usdRate || 120))
        : Number(settings.premiumPriceUSD || 0),
      reference: reference || '',
      screenshot: screenshot || '',
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    await db.collection('payments').insertOne(payment);
    const { screenshot: _, ...out } = payment;
    return json({ payment: out, message: 'Pago enviado. Será revisado por el administrador.' });
  }

  // ===== MY PAYMENTS =====
  if (path[0] === 'my' && path[1] === 'payments' && method === 'GET') {
    const { user, error } = await requireUser(request);
    if (error) return error;
    const items = await db.collection('payments').find({ userId: user.id }).sort({ createdAt: -1 }).toArray();
    const out = items.map(({ screenshot, ...p }) => p);
return json({ payments: out });
  }

  // ===== ORDERS =====
  // POST /api/orders - Create order (validates prices server-side, prevents duplicates)
  if (path[0] === 'orders' && !path[1] && method === 'POST') {
    const { user, error } = await requireUser(request);
    if (error) return error;
    const body = await request.json();
    const orderSchema = body.paymentMethod === 'crypto'
      ? createOrderCryptoSchema
      : createOrderSchema;
    const parsed = orderSchema.safeParse(body);
    if (!parsed.success) {
      return json({ error: 'Datos inválidos', details: parsed.error.flatten().fieldErrors }, 400);
    }
    const { items, shippingName, shippingPhone, shippingAddress, shippingProvince, shippingMunicipality, shippingRecipientId, shippingEmail, shippingNotes, idempotencyKey } = parsed.data;
    let affiliateAttribution = null;
    if (parsed.data.affiliateCode) {
      const affiliateLink = await db.collection('affiliate_links').findOne({ code: parsed.data.affiliateCode, userId: { $ne: user.id } });
      if (!affiliateLink) return json({ error: 'El código de afiliado no es válido.' }, 400);
      const affiliateProfile = await db.collection('affiliate_profiles').findOne({ userId: affiliateLink.userId, status: 'active' });
      if (!affiliateProfile) return json({ error: 'El afiliado ya no está activo.' }, 400);
      affiliateAttribution = { affiliateUserId: affiliateLink.userId, affiliateLinkId: affiliateLink.id, code: affiliateLink.code, attributedAt: new Date().toISOString() };
    }
    const deliveryMethod = parsed.data.deliveryMethod || 'pickup';

    // Idempotency: if key provided and order exists, return existing
    if (idempotencyKey) {
      const existing = await db.collection('orders').findOne({ idempotencyKey, buyerId: user.id });
      if (existing) {
        return json({ order: sanitizeBuyerOrder(existing), duplicate: true });
      }
    }

    // Fetch products and validate prices server-side
    const productIds = items.map((i) => i.productId);
    const products = await db.collection('products')
      .find({ id: { $in: productIds }, available: true })
      .toArray();
    const productMap = Object.fromEntries(products.map((p) => [p.id, p]));

    let subtotal = 0;
    const currency = products.length ? String(products[0].currency || 'CUP').toUpperCase() : 'CUP';
    const orderItems = [];
    const requestedQuantities = new Map();
    for (const item of items) {
      requestedQuantities.set(
        item.productId,
        (requestedQuantities.get(item.productId) || 0) + item.quantity
      );
    }
    for (const item of items) {
      const product = productMap[item.productId];
    if (product && String(product.currency || 'CUP').toUpperCase() !== currency) {
      return json({ error: 'No se pueden combinar productos con monedas diferentes en un mismo pedido.' }, 400);
    }
      if (!product) {
        return json({ error: `Producto no encontrado o no disponible: ${item.productId}` }, 400);
      }
      // Validate stock
      if (product.stock != null && product.stock < requestedQuantities.get(item.productId)) {
        return json({ error: `Stock insuficiente para ${product.name} (disponible: ${product.stock})` }, 400);
      }
      // Use server-side price (not client-provided)
      const lineTotal = Number(product.price) * item.quantity;
      subtotal += lineTotal;
      orderItems.push({
        productId: product.id,
        productName: product.name,
        quantity: item.quantity,
        unitPrice: Number(product.price),
        lineTotal,
        currency: product.currency,
        businessId: product.businessId,
      });
    }

    // For now, single-business orders only (simplifies shipping/payment)
    const businessIds = [...new Set(orderItems.map((i) => i.businessId))];
    if (businessIds.length > 1) {
      return json({ error: 'Por ahora solo se permite un negocio por pedido. Haz pedidos separados.' }, 400);
    }
    const businessId = businessIds[0];
    const business = await db.collection('businesses').findOne({ id: businessId });
    const marketplaceSettings = await getSettings(db);

    if (marketplaceSettings.sellerSalesEnabled === false) {
      return json({ error: 'Las ventas están desactivadas temporalmente por administración.' }, 403);
    }
    if (!business || business.sellingApproved !== true) {
      return json({ error: 'Este negocio todavía no está autorizado para recibir pedidos.' }, 403);
    }

    const paymentMethod = parsed.data.paymentMethod || 'crypto';
    const availableBusinessPaymentMethods = getAvailableBusinessPaymentMethods(business);

    for (const item of parsed.data.items) {
      const product = productMap[item.productId];
      if (!product) {
        return json({ error: 'Uno de los productos del pedido ya no está disponible.' }, 400);
      }

      // Productos antiguos sin lista propia heredan los métodos del negocio.
      const allowedMethods = Array.isArray(product.allowedPaymentMethods)
        ? product.allowedPaymentMethods
        : availableBusinessPaymentMethods;

      if (paymentMethod !== 'cash' && !allowedMethods.includes(paymentMethod)) {
        return json({
          error: `El producto "${product.name}" no admite el método de pago seleccionado.`,
          productId: product.id,
          paymentMethod,
        }, 403);
      }
    }

    if (paymentMethod === 'crypto' && business?.cryptoEnabled !== true) {
      return json({ error: 'Este negocio no tiene habilitados los pagos en criptomonedas.' }, 403);
    }
    let paymentDetails = null;

    if (paymentMethod === 'transfermovil') {
      const number = typeof business?.transfermovilNumber === 'string'
        ? business.transfermovilNumber.trim() : '';
      const name = typeof business?.transfermovilName === 'string'
        ? business.transfermovilName.trim() : '';
      const contactPhone = typeof business?.transfermovilContactPhone === 'string'
        ? business.transfermovilContactPhone.trim() : '';
      const verificationPhone = typeof business?.transfermovilVerificationPhone === 'string'
        ? business.transfermovilVerificationPhone.trim() : '';

      if (business?.transfermovilEnabled !== true || !number || !name || !contactPhone || !verificationPhone) {
        return json({ error: 'Transfermóvil no está habilitado o faltan los datos del destinatario.' }, 400);
      }

      paymentDetails = {
        provider: 'transfermovil',
        recipientNumber: number,
        recipientName: name,
        recipientContactPhone: contactPhone,
      };
    } else if (paymentMethod === 'enzona') {
      const recipient = typeof business?.enzonaRecipient === 'string'
        ? business.enzonaRecipient.trim() : '';
      const cardNumber = typeof business?.enzonaCardNumber === 'string'
        ? business.enzonaCardNumber.trim() : '';
      const phone = typeof business?.enzonaPhone === 'string'
        ? business.enzonaPhone.trim() : '';

      if (business?.enzonaEnabled !== true || !recipient || !cardNumber || !phone) {
        return json({
          error: 'EnZona no está habilitado o faltan el destinatario, la tarjeta o el móvil.'
        }, 400);
      }

      paymentDetails = { provider: 'enzona', recipient, cardNumber, phone };
    } else if (paymentMethod !== 'crypto' && paymentMethod !== 'cash') {
      return json({ error: 'Método de pago no válido.' }, 400);
    }

    // Validar modalidad y elegibilidad exclusivamente en el servidor.
    if (!['pickup', 'delivery'].includes(deliveryMethod)) {
      return json({ error: 'Método de entrega no válido.' }, 400);
    }

    if (
      deliveryMethod === 'delivery' &&
      (user.plan !== 'premium' || business?.deliveryEnabled !== true)
    ) {
      return json({
        error: 'La entrega a domicilio requiere un comprador Premium y un negocio con entregas habilitadas.'
      }, 403);
    }

    if (deliveryMethod === 'delivery') {
      if (!shippingProvince || !shippingMunicipality) {
        return json({ error: 'Selecciona la provincia y el municipio de entrega.' }, 400);
      }

      if (!isValidCubanLocation(shippingProvince, shippingMunicipality)) {
        return json({ error: 'La combinación de provincia y municipio no es válida.' }, 400);
      }
    }

    const finalShippingAddress = deliveryMethod === 'pickup'
      ? `Recogida en el negocio: ${String(business?.name || 'negocio')}`.slice(0, 500)
      : shippingAddress;

    const roundMoney = (value) =>
      Math.round((value + Number.EPSILON) * 100) / 100;

    const settings = await getSettings(db);
    const configuredRate = Number(settings.usdRate);
    const usdRate = Number.isFinite(configuredRate) && configuredRate > 0
      ? configuredRate
      : 120;

    const orderCurrency = String(currency || 'CUP').toUpperCase();
    const orderSubtotal = roundMoney(Number(subtotal));
    // Electronic payments are taxable. Cash is always tax-exempt.
    let taxAmount = 0;
    if (paymentMethod !== 'cash') {
      for (const line of orderItems) {
        const product = productMap[line.productId];
        const rawRate = product?.taxPercent !== undefined && product?.taxPercent !== null
          ? Number(product.taxPercent)
          : Number(business?.taxPercent ?? 0);
        if (!Number.isFinite(rawRate) || rawRate < 0 || rawRate > 100) {
          return json({ error: `La tasa de impuesto configurada para ${line.productName} no es válida.` }, 400);
        }
        taxAmount += roundMoney(Number(line.lineTotal) * rawRate / 100);
      }
      taxAmount = roundMoney(taxAmount);
    }
    const taxableSubtotal = roundMoney(orderSubtotal + taxAmount);

    if (!Number.isFinite(orderSubtotal) || orderSubtotal <= 0) {
      return json({ error: 'El subtotal del pedido no es válido.' }, 400);
    }

    let deliveryFeeCUP = 0;
    let deliveryFee = 0;

    if (deliveryMethod === 'delivery') {
      deliveryFeeCUP = Number(business.deliveryFeeCUP ?? 0);

      if (
        !Number.isFinite(deliveryFeeCUP) ||
        deliveryFeeCUP < 0 ||
        deliveryFeeCUP > 1000000
      ) {
        return json({ error: 'La tarifa configurada por el negocio no es válida.' }, 400);
      }

      if (!['CUP', 'USD', 'USDT', 'USDC'].includes(orderCurrency)) {
        return json({
          error: `No hay una conversión configurada para la tarifa de entrega en ${orderCurrency}.`
        }, 400);
      }

      deliveryFee = orderCurrency === 'CUP'
        ? deliveryFeeCUP
        : deliveryFeeCUP / usdRate;

      deliveryFee = roundMoney(deliveryFee);
    }

    // Guardar el importe calculado por el servidor; nunca aceptar la tarifa del cliente.
    const total = roundMoney(taxableSubtotal + deliveryFee);

    let localPaymentAmountCUP = null;

    if (paymentMethod === 'transfermovil' || paymentMethod === 'enzona') {
      if (orderCurrency === 'CUP') {
        localPaymentAmountCUP = total;
      } else if (['USD', 'USDT', 'USDC'].includes(orderCurrency)) {
        // Convertir los productos directamente desde su subtotal original.
        // Sumar el domicilio en CUP sin redondearlo previamente en USDT/USDC.
        localPaymentAmountCUP = roundMoney(
          taxableSubtotal * usdRate + deliveryFeeCUP
        );
      } else {
        return json({
          error: `No hay una conversión configurada de ${orderCurrency} a CUP para pagos locales.`
        }, 400);
      }

      if (!Number.isFinite(localPaymentAmountCUP) || localPaymentAmountCUP <= 0) {
        return json({ error: 'No se pudo calcular un importe válido en CUP.' }, 400);
      }
    }

    const now = new Date().toISOString();
    const orderId = uuidv4();
    const ubikCode = await generateUniqueUbikCode(db.collection('orders'));
    const order = {
      id: orderId,
      publicInvoiceId: orderId,
      ubikCode,
      buyerId: user.id,
      buyerEmail: user.email,
      businessId,
      businessName: business?.name || '',
      items: orderItems,
      subtotal: orderSubtotal,
      taxAmount,
      total,
      deliveryFeeCUP,
      deliveryFee,
      deliveryFeeCurrency: currency,
      deliveryFeeUsdRate: usdRate,
      currency,
      ...(localPaymentAmountCUP !== null ? { localPaymentAmountCUP } : {}),
      paymentMethod,
      paymentDetails,
      ...(affiliateAttribution ? { affiliateAttribution } : {}),
      deliveryMethod,
      shipping: {
        deliveryMethod,
        recipientId: shippingRecipientId || '',
        name: shippingName,
        email: shippingEmail || '',
        phone: shippingPhone,
        address: finalShippingAddress,
        province: deliveryMethod === 'delivery' ? shippingProvince : '',
        municipality: deliveryMethod === 'delivery' ? shippingMunicipality : '',
        notes: shippingNotes || '',
      },
      paymentStatus: 'pending_payment',
      shippingStatus: 'pending',
      status: 'pending_payment', // legacy alias
      statusHistory: [{ status: 'pending_payment', at: now, by: user.id }],
      idempotencyKey: idempotencyKey || null,
      createdAt: now,
      updatedAt: now,
    };


    // If paymentMethod is crypto, create crypto_invoice
    let invoice = null;
    if (paymentMethod === 'crypto') {
      const cryptoCurrency = body.cryptoCurrency;
      const cryptoNetwork = body.cryptoNetwork;

      if (!cryptoCurrency || !cryptoNetwork) {
        return json({ error: 'cryptoCurrency y cryptoNetwork requeridos para pago crypto' }, 400);
      }

      // Validate network/currency combination is enabled
      const config = getCryptoConfig();
      const networkConfig = config.enabled.find(n => n.currency === cryptoCurrency && n.network === cryptoNetwork);
      if (!networkConfig) {
        return json({ error: `Combinación no habilitada: ${cryptoCurrency} en ${cryptoNetwork}` }, 400);
      }

      // Convertir según la moneda original del pedido.
      // usdRate representa CUP por 1 USD; USD, USDT y USDC usan paridad 1:1.
      const configuredOrderRate = Number(order.deliveryFeeUsdRate);
      const settings = await getSettings(db);
      const configuredUsdRate = Number(settings.usdRate);
      const usdRate = Number.isFinite(configuredOrderRate) && configuredOrderRate > 0
        ? configuredOrderRate
        : (Number.isFinite(configuredUsdRate) && configuredUsdRate > 0 ? configuredUsdRate : 120);
      const orderCurrency = String(order.currency || 'CUP').toUpperCase();
      let amountInCrypto;

      if (orderCurrency === 'CUP') {
        amountInCrypto = Number(order.total) / usdRate;
      } else if (['USD', 'USDT', 'USDC'].includes(orderCurrency)) {
        amountInCrypto = Number(order.total);
      } else {
        return json({
          error: `No hay una conversión configurada de ${orderCurrency} a ${cryptoCurrency}.`
        }, 400);
      }

      if (!Number.isFinite(amountInCrypto) || amountInCrypto <= 0) {
        return json({ error: 'No se pudo calcular un importe de pago válido.' }, 400);
      }

      // Cuantizar al número de decimales admitido por el token y derivar
      // el importe visible del mismo valor entero usado para verificar la cadena.
      // Convertir a unidades enteras sin multiplicaciones imprecisas.
      // El importe de origen ya puede tener precisión limitada por Number.
      const amountDecimal = orderCurrency === 'CUP'
        ? amountInCrypto.toFixed(4)
        : amountInCrypto.toFixed(2);
      const expectedAmountRaw = parseUnits(amountDecimal, networkConfig.decimals).toString();

      if (BigInt(expectedAmountRaw) <= 0n) {
        return json({ error: 'El importe convertido es demasiado pequeño para pagarlo con criptomonedas.' }, 400);
      }

      const expectedAmount = Number(formatUnits(BigInt(expectedAmountRaw), networkConfig.decimals));

      const expiresAt = new Date();
      expiresAt.setMinutes(expiresAt.getMinutes() + config.expiryMinutes);
      const commissionRateBps = business?.commissionRateBps !== undefined
        && Number.isInteger(Number(business.commissionRateBps))
        && Number(business.commissionRateBps) >= 0
        && Number(business.commissionRateBps) <= 3000
        ? Number(business.commissionRateBps) : 300;

      invoice = {
        id: uuidv4(),
        orderId: order.id,
        originalOrderCurrency: orderCurrency,
        buyerId: user.id,
        businessId: order.businessId,
        commissionRateBps,
        currency: cryptoCurrency,
        network: cryptoNetwork,
        tokenContract: networkConfig.contract,
        decimals: networkConfig.decimals,
        expectedAmount,
        expectedAmountRaw,
        receiverAddress: networkConfig.receiverAddress,
        status: 'pending',
        expiresAt: expiresAt.toISOString(),
        submittedAt: null,
        confirmedAt: null,
        txHash: null,
        txHashNormalized: null,
        senderAddress: null,
        approvedBy: null,
        approvedAt: null,
        rejectReason: null,
        rejectedBy: null,
        rejectedAt: null,
        verification: {
          lastCheckedAt: null,
          confirmations: 0,
          requiredConfirmations: networkConfig.minConfirmations,
          txData: null,
          error: null,
          retryCount: 0,
        },
        createdAt: now,
        updatedAt: now,
      };


      // Save the invoice reference before inserting the order; updating before insert lost it.
      order.paymentMethod = 'crypto';
      order.cryptoInvoiceId = invoice.id;
    }

    const reservedStock = [];

    for (const [productId, quantity] of requestedQuantities) {
      const product = productMap[productId];
      if (product.stock == null) continue;

      const reservation = await db.collection('products').updateOne(
        {
          id: productId,
          available: true,
          stock: { $type: 'number', $gte: quantity }
        },
        { $inc: { stock: -quantity } }
      );

      if (reservation.modifiedCount !== 1) {
        for (const reserved of [...reservedStock].reverse()) {
          try {
            await db.collection('products').updateOne(
              { id: reserved.productId },
              { $inc: { stock: reserved.quantity } }
            );
          } catch (rollbackError) {
            console.error('[Inventory] Falló la reversión:', reserved.productId, rollbackError?.message || rollbackError);
          }
        }
        return json({
          error: 'Stock insuficiente o producto no disponible. Actualiza el carrito e inténtalo de nuevo.',
          productId
        }, 409);
      }

      reservedStock.push({ productId, quantity });
    }

    try {
      if (invoice) {
        await db.collection('crypto_invoices').insertOne(invoice);
      }
      const ordersCollection = db.collection('orders');
      let orderInserted = false;

      for (let attempt = 0; attempt < 5; attempt++) {
        try {
          await ordersCollection.insertOne(order);
          orderInserted = true;
          break;
        } catch (insertError) {
          const isUbikCodeCollision =
            insertError?.code === 11000 &&
            (
              insertError?.keyPattern?.ubikCode === 1 ||
              insertError?.keyValue?.ubikCode ||
              String(insertError?.message || '').includes('orders_ubikCode_unique')
            );

          if (!isUbikCodeCollision || attempt === 4) {
            throw insertError;
          }

          order.ubikCode = await generateUniqueUbikCode(ordersCollection);
        }
      }

      if (!orderInserted) {
        throw new Error('[Orders] No se pudo insertar el pedido con un código UBIK2 único');
      }
    } catch (creationError) {
      if (invoice) {
        try {
          await db.collection('crypto_invoices').deleteOne({ id: invoice.id });
        } catch (cleanupError) {
          console.error('[Orders] Falló la limpieza de factura:', invoice.id, cleanupError?.message || cleanupError);
        }
      }

      for (const reserved of [...reservedStock].reverse()) {
        try {
          await db.collection('products').updateOne(
            { id: reserved.productId },
            { $inc: { stock: reserved.quantity } }
          );
        } catch (rollbackError) {
          console.error('[Inventory] Falló la reversión:', reserved.productId, rollbackError?.message || rollbackError);
        }
      }

      if (creationError?.code === 11000 && idempotencyKey) {
        const existing = await db.collection('orders').findOne({
          idempotencyKey,
          buyerId: user.id
        });
        if (existing) return json({ order: sanitizeBuyerOrder(existing), duplicate: true });
      }

      throw creationError;
    }

    // Send order confirmation email (async, don't block response)
    sendOrderConfirmationEmail(user.email, user.name || '', order).catch((e) =>
      console.error('[Email] failed to send order confirmation:', e?.message || e)
    );

    return json({
      order: sanitizeBuyerOrder(order),
      invoice,
      serverNow: new Date().toISOString(),
      message: 'Pedido creado. Pendiente de pago.'
    }, 201);
  }


  // GET /api/seller/orders/:id/carriers - Transportistas compatibles.
  if (
    path[0] === 'seller' &&
    path[1] === 'orders' &&
    path[2] &&
    path[3] === 'carriers' &&
    path.length === 4 &&
    method === 'GET'
  ) {
    const { user, error } = await requireUser(request);
    if (error) return error;

    const businesses = db.collection('businesses');
    let business = user.businessId
      ? await businesses.findOne({ id: user.businessId, userId: user.id })
      : null;

    if (!business) {
      business = await businesses.findOne({ userId: user.id });
    }

    if (!business) {
      return json({ error: 'No se encontró un comercio asociado a tu cuenta.' }, 403);
    }

    const order = await db.collection('orders').findOne({
      id: path[2],
      businessId: business.id,
    });

    if (!order) {
      return json({ error: 'Pedido no encontrado en tu comercio.' }, 404);
    }

    const paymentStatus = order.paymentStatus ||
      (order.status === 'paid' ? 'paid' : null);

    if (paymentStatus !== 'paid') {
      return json({ error: 'El pedido debe tener el pago confirmado.' }, 409);
    }

    const deliveryMethod =
      order.deliveryMethod || order.shipping?.deliveryMethod || 'pickup';

    if (deliveryMethod !== 'delivery') {
      return json({ error: 'Este pedido no requiere transporte a domicilio.' }, 409);
    }

    const currentCarrierService = order.carrierService || {};
    if (['requested', 'accepted', 'picked_up', 'delivered'].includes(currentCarrierService.status)) {
      return json({
        carriers: [],
        carrierService: {
          status: currentCarrierService.status,
          carrierName: currentCarrierService.carrierName || '',
        },
        message: 'Este pedido ya tiene una solicitud de transporte activa.',
      });
    }

    const originProvince = String(business.province || '').trim();
    const originMunicipality = String(business.municipality || '').trim();
    const destinationProvince = String(order.shipping?.province || '').trim();
    const destinationMunicipality = String(order.shipping?.municipality || '').trim();

    if (
      !isValidCubanLocation(originProvince, originMunicipality) ||
      !isValidCubanLocation(destinationProvince, destinationMunicipality)
    ) {
      return json({ error: 'El origen o destino del pedido no tiene una ubicación válida.' }, 409);
    }

    const routeType =
      originProvince !== destinationProvince
        ? 'interprovincial'
        : originMunicipality !== destinationMunicipality
          ? 'provincial'
          : 'local';

    const approvedCarriers = await db.collection('carriers').find({
      status: 'approved',
    }, {
      projection: {
        _id: 0,
        id: 1,
        fullName: 1,
        vehicleType: 1,
        transportMode: 1,
        coverageAreas: 1,
        province: 1,
        municipalities: 1,
      },
    }).toArray();

    const carriers = approvedCarriers.filter(carrier => {
      if (!carrier.id || currentCarrierService.declinedCarrierIds?.includes(carrier.id)) {
        return false;
      }

      const areas = Array.isArray(carrier.coverageAreas) && carrier.coverageAreas.length
        ? carrier.coverageAreas
        : [{
            province: carrier.province,
            municipalities: carrier.municipalities || [],
          }];

      const covers = (province, municipality) =>
        areas.some(area =>
          area.province === province &&
          Array.isArray(area.municipalities) &&
          area.municipalities.includes(municipality)
        );

      const supportsRoute =
        routeType === 'local'
          ? true
          : routeType === 'provincial'
            ? ['provincial', 'interprovincial'].includes(carrier.transportMode)
            : routeType === 'interprovincial'
              ? carrier.transportMode === 'interprovincial'
              : false;

      return (
        covers(originProvince, originMunicipality) &&
        covers(destinationProvince, destinationMunicipality) &&
        supportsRoute
      );
    }).map(carrier => ({
      name: carrier.fullName || 'Transportista',
      vehicleType: carrier.vehicleType || 'other',
      transportMode: carrier.transportMode || 'local',
      routeType,
      originCoverage: originMunicipality + ', ' + originProvince,
      destinationCoverage: destinationMunicipality + ', ' + destinationProvince,
    }));

    return json({
      carriers,
      routeType,
      count: carriers.length,
      message: carriers.length
        ? 'Transportistas compatibles encontrados.'
        : 'No hay transportistas aprobados que cubran esta ruta actualmente.',
    });
  }

  // POST /api/seller/orders/:id/carrier-request
  // Solicitud de transporte sin modificar el flujo de pagos ni confirmaciones.
  if (
    path[0] === 'seller' &&
    path[1] === 'orders' &&
    path[2] &&
    path[3] === 'carrier-request' &&
    method === 'POST'
  ) {
    const { user, error } = await requireUser(request);
    if (error) return error;

    const businesses = db.collection('businesses');
    let business = user.businessId
      ? await businesses.findOne({ id: user.businessId, userId: user.id })
      : null;

    if (!business) {
      business = await businesses.findOne({ userId: user.id });
    }

    if (!business) {
      return json({ error: 'No se encontró un comercio asociado a tu cuenta.' }, 403);
    }

    const orders = db.collection('orders');
    const order = await orders.findOne({
      id: path[2],
      businessId: business.id,
    });

    if (!order) {
      return json({ error: 'Pedido no encontrado en tu comercio.' }, 404);
    }

    const effectivePaymentStatus =
      order.paymentStatus || (order.status === 'paid' ? 'paid' : null);

    if (effectivePaymentStatus !== 'paid') {
      return json({ error: 'El pedido debe tener el pago confirmado.' }, 409);
    }

    const deliveryMethod =
      order.deliveryMethod || order.shipping?.deliveryMethod || 'pickup';

    if (deliveryMethod !== 'delivery') {
      return json({ error: 'El transporte solo se puede solicitar para pedidos con entrega a domicilio.' }, 409);
    }

    if (order.shippingStatus === 'delivered' || order.status === 'delivered') {
      return json({ error: 'El pedido ya figura como entregado.' }, 409);
    }

    const originProvince = String(business.province || '').trim();
    const originMunicipality = String(business.municipality || '').trim();
    const originAddress = String(business.address || '').trim();

    const destinationProvince = String(order.shipping?.province || '').trim();
    const destinationMunicipality = String(order.shipping?.municipality || '').trim();

    if (
      !isValidCubanLocation(originProvince, originMunicipality)
    ) {
      return json({
        error: 'La ubicación del comercio no está completa o no es válida. Actualiza la provincia y el municipio en los datos de tu negocio.',
      }, 409);
    }

    if (!originAddress) {
      return json({
        error: 'Debes completar la dirección de recogida en los datos de tu negocio.',
      }, 409);
    }

    if (!isValidCubanLocation(destinationProvince, destinationMunicipality)) {
      return json({
        error: 'El pedido no tiene una provincia y municipio de destino válidos.',
      }, 409);
    }

    const routeType =
      originProvince !== destinationProvince
        ? 'interprovincial'
        : originMunicipality !== destinationMunicipality
          ? 'provincial'
          : 'local';

    const approvedCarriers = await db.collection('carriers').find({
      status: 'approved',
    }, {
      projection: {
        _id: 0,
        id: 1,
        transportMode: 1,
        coverageAreas: 1,
        province: 1,
        municipalities: 1,
      },
    }).toArray();

    const compatibleCarrierCount = approvedCarriers.filter(carrier => {
      if (!carrier.id) return false;

      const areas = Array.isArray(carrier.coverageAreas) && carrier.coverageAreas.length
        ? carrier.coverageAreas
        : [{
            province: carrier.province,
            municipalities: carrier.municipalities || [],
          }];

      const covers = (province, municipality) => areas.some(area =>
        area.province === province &&
        Array.isArray(area.municipalities) &&
        area.municipalities.includes(municipality)
      );

      const supportsRoute =
        routeType === 'local'
          ? true
          : routeType === 'provincial'
            ? ['provincial', 'interprovincial'].includes(carrier.transportMode)
            : routeType === 'interprovincial'
              ? carrier.transportMode === 'interprovincial'
              : false;

      return (
        covers(originProvince, originMunicipality) &&
        covers(destinationProvince, destinationMunicipality) &&
        supportsRoute
      );
    }).length;

    if (compatibleCarrierCount === 0) {
      return json({
        error: 'No hay transportistas aprobados que cubran esta ruta. No se creó la solicitud.',
        compatibleCarrierCount: 0,
      }, 409);
    }

    const now = new Date().toISOString();

    const carrierService = {
      status: 'requested',
      requestedAt: now,
      requestedBy: user.id,
      origin: {
        province: originProvince,
        municipality: originMunicipality,
        address: originAddress,
      },
      destination: {
        province: destinationProvince,
        municipality: destinationMunicipality,
      },
      routeType,
      declinedCarrierIds: [],
    };

    const updateResult = await orders.updateOne(
      {
        id: order.id,
        businessId: business.id,
        $and: [
          {
            $or: [
              { paymentStatus: 'paid' },
              { status: 'paid', paymentStatus: { $exists: false } },
              { status: 'paid', paymentStatus: null },
              { status: 'paid', paymentStatus: '' },
            ],
          },
          {
            $or: [
              { deliveryMethod: 'delivery' },
              { 'shipping.deliveryMethod': 'delivery' },
            ],
          },
          {
            'carrierService.status': { $in: [null, 'cancelled'] },
          },
        ],
      },
      {
        $set: {
          carrierService,
          updatedAt: now,
        },
        $push: {
          statusHistory: {
            status: 'carrier_requested',
            at: now,
            by: user.id,
          },
        },
      }
    );

    if (updateResult.modifiedCount !== 1) {
      return json({
        error: 'No se pudo registrar la solicitud. El pedido pudo cambiar o ya tiene un servicio de transporte activo.',
      }, 409);
    }

    return json({
      ok: true,
      carrierService,
      compatibleCarrierCount,
      message: 'Solicitud enviada a todos los transportistas compatibles.',
    }, 201);
  }

// Seller order management: only the verified owner of the business.
  if (path[0] === 'seller' && path[1] === 'orders' &&
      (method === 'GET' || (method === 'PUT' && path[2]))) {
    const { user, error } = await requireUser(request);
    if (error) return error;

    const businesses = db.collection('businesses');
    let business = user.businessId
      ? await businesses.findOne({ id: user.businessId, userId: user.id })
      : null;

    if (!business) {
      business = await businesses.findOne({ userId: user.id });
    }

    if (!business) {
      return json({ error: 'No se encontró un comercio asociado a tu cuenta.' }, 403);
    }

    if (method === 'GET') {
      const orders = await db.collection('orders')
        .find({ businessId: business.id })
        .sort({ createdAt: -1 })
        .limit(200)
        .toArray();

      return json({ orders });
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: 'El cuerpo de la solicitud no es JSON válido.' }, 400);
    }

    const parsed = sellerOrderUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return json({
        error: 'Datos inválidos',
        details: parsed.error.flatten().fieldErrors,
      }, 400);
    }

    const order = await db.collection('orders').findOne({
      id: path[2],
      businessId: business.id,
    });

    if (!order) {
      return json({ error: 'Pedido no encontrado en tu comercio.' }, 404);
    }

    const effectivePaymentStatus =
      order.paymentStatus || (order.status === 'paid' ? 'paid' : null);

    if (effectivePaymentStatus !== 'paid') {
      return json({
        error: 'El pedido debe tener el pago confirmado antes de gestionar su entrega.',
      }, 409);
    }

    const shippingStates = ['processing', 'shipped', 'delivered'];
    const currentShippingStatus = shippingStates.includes(order.shippingStatus)
      ? order.shippingStatus
      : (shippingStates.includes(order.status) ? order.status : 'processing');
    const effectiveDeliveryMethod = order.deliveryMethod || order.shipping?.deliveryMethod || 'pickup';
    let allowedStatuses;
    if (currentShippingStatus === 'delivered') {
      allowedStatuses = ['delivered'];
    } else if (effectiveDeliveryMethod === 'pickup') {
      allowedStatuses = currentShippingStatus === 'processing'
        ? ['processing', 'delivered']
        : [currentShippingStatus, 'delivered'];
    } else {
      allowedStatuses = currentShippingStatus === 'processing'
        ? ['processing', 'shipped']
        : currentShippingStatus === 'shipped'
          ? ['shipped', 'delivered']
          : [currentShippingStatus];
    }
    if (
      parsed.data.status === 'delivered' &&
      order.carrierService?.carrierId &&
      order.carrierService.status !== 'delivered'
    ) {
      return json({
        error: 'El transportista asignado debe confirmar la entrega antes de que puedas marcar el pedido como entregado.',
      }, 409);
    }

    if (!allowedStatuses.includes(parsed.data.status)) {
      return json({
        error: effectiveDeliveryMethod === 'pickup'
          ? 'Para recogida, primero prepara el pedido y después márcalo como entregado.'
          : 'Transición no válida. Usa preparación, envío y entrega en ese orden.',
      }, 409);
    }

    const { status, trackingNumber, trackingCarrier, notes, deliveryPhotos = [] } = parsed.data;

    if (deliveryPhotos.some((photo) =>
      !photo.startsWith('data:image/') &&
      !/^https:\/\/res\.cloudinary\.com\//i.test(photo)
    )) {
      return json({
        error: 'Las fotos deben ser imágenes nuevas o URLs seguras de Cloudinary.',
      }, 400);
    }

    if (deliveryPhotos.some((photo) =>
      photo.startsWith('data:image/') &&
      !/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(photo)
    )) {
      return json({ error: 'Formato de foto no admitido. Usa JPG, PNG o WebP.' }, 400);
    }

    const existingPhotos = Array.isArray(order.deliveryPhotos)
      ? order.deliveryPhotos
      : [];

    if (existingPhotos.length + deliveryPhotos.length > 12) {
      return json({ error: 'Este pedido admite un máximo de 12 fotos de entrega.' }, 400);
    }

    let uploadedPhotos = [];
    try {
      for (const photo of deliveryPhotos) {
        uploadedPhotos.push(
          await uploadToCloudinary(photo, 'deliveries')
        );
      }
    } catch (e) {
      console.error('[Seller orders] Error subiendo fotos:', e?.message || e);
      return json({
        error: 'No se pudieron guardar las fotos. Comprueba la configuración de Cloudinary.',
      }, 503);
    }

    const now = new Date().toISOString();
    const historyEntry = { status, at: now, by: user.id };
    if (notes) historyEntry.notes = notes;
    if (trackingNumber !== undefined) historyEntry.trackingNumber = trackingNumber;
    if (trackingCarrier !== undefined) historyEntry.trackingCarrier = trackingCarrier;
    if (uploadedPhotos.length) historyEntry.deliveryPhotos = uploadedPhotos;

    const updateSet = {
      status,
      shippingStatus: status,
      updatedAt: now,
    };
    // Conserva el pago confirmado en pedidos antiguos sin paymentStatus.
    if (order.paymentStatus !== 'paid' && order.status === 'paid') {
      updateSet.paymentStatus = 'paid';
    }

    if (trackingNumber !== undefined) updateSet.trackingNumber = trackingNumber;
    if (trackingCarrier !== undefined) updateSet.trackingCarrier = trackingCarrier;

    const updateDoc = {
      $set: updateSet,
      $push: { statusHistory: historyEntry },
    };

    if (uploadedPhotos.length) {
      updateDoc.$push.deliveryPhotos = { $each: uploadedPhotos };
    }

    const updateResult = await db.collection('orders').updateOne(
      {
        id: path[2],
        businessId: business.id,
        $or: [
          { paymentStatus: 'paid' },
          { status: 'paid', paymentStatus: { $exists: false } },
          { status: 'paid', paymentStatus: null },
          { status: 'paid', paymentStatus: '' },
        ],
        ...(status === 'delivered' ? {
          $and: [{
            $or: [
              { 'carrierService.carrierId': { $exists: false } },
              { 'carrierService.carrierId': null },
              { 'carrierService.status': 'delivered' },
            ],
          }],
        } : {}),
      },
      updateDoc
    );

    if (updateResult.matchedCount !== 1) {
      return json({
        error: 'No se actualizó el pedido. Comprueba que el pago siga confirmado y vuelve a cargarlo.',
      }, 409);
    }

    const updated = await db.collection('orders').findOne({
      id: path[2],
      businessId: business.id,
    });

    if (!updated) {
      return json({ error: 'No se pudo recuperar el pedido actualizado.' }, 500);
    }

    if (status === 'delivered' && currentShippingStatus !== 'delivered') {
      sendOrderDeliveredNotifications(updated).catch((error) =>
        console.error('[Email] Error notificando entrega del vendedor:', error?.message || error)
      );
    }

    return json({ order: updated });
  }



  // POST /api/seller/orders/:id/confirm-delivery
  // Confirmación explícita del vendedor; no libera fondos del escrow.
  if (
    path[0] === 'seller' &&
    path[1] === 'orders' &&
    path[2] &&
    path[3] === 'confirm-delivery' &&
    method === 'POST'
  ) {
    const { user, error } = await requireUser(request);
    if (error) return error;

    const businesses = db.collection('businesses');
    let business = user.businessId
      ? await businesses.findOne({ id: user.businessId, userId: user.id })
      : null;

    if (!business) {
      business = await businesses.findOne({ userId: user.id });
    }

    if (!business) {
      return json({ error: 'No se encontró un comercio asociado a tu cuenta.' }, 403);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: 'El cuerpo de la solicitud no es JSON válido.' }, 400);
    }

    const suppliedInvoiceId = String(body?.publicInvoiceId || '');
    if (!suppliedInvoiceId) {
      return json({ error: 'Falta el identificador de la factura QR.' }, 400);
    }

    const orders = db.collection('orders');
    const order = await orders.findOne({
      id: path[2],
      businessId: business.id,
    });

    if (!order) {
      return json({ error: 'Pedido no encontrado en tu comercio.' }, 404);
    }

    if (!order.publicInvoiceId || suppliedInvoiceId !== order.publicInvoiceId) {
      return json({ error: 'El identificador de factura QR no coincide.' }, 409);
    }

    const effectivePaymentStatus =
      order.paymentStatus || (order.status === 'paid' ? 'paid' : null);

    if (effectivePaymentStatus !== 'paid') {
      return json({ error: 'El pedido debe tener el pago confirmado.' }, 409);
    }

    if (
      order.carrierService?.carrierId &&
      order.carrierService.status !== 'delivered'
    ) {
      return json({
        error: 'El transportista asignado debe confirmar la entrega antes de la confirmación QR del vendedor.',
      }, 409);
    }

    if (order.sellerDeliveryConfirmation?.confirmedAt) {
      return json({
        order,
        alreadyConfirmed: true,
        message: 'La entrega ya estaba confirmada por el vendedor.',
      });
    }

    const now = new Date().toISOString();
    const confirmation = {
      confirmedAt: now,
      sellerId: user.id,
      businessId: business.id,
      publicInvoiceId: order.publicInvoiceId,
    };

    const result = await orders.updateOne(
      {
        id: order.id,
        businessId: business.id,
        publicInvoiceId: order.publicInvoiceId,
        $and: [
          {
            $or: [
              { paymentStatus: 'paid' },
              { status: 'paid', paymentStatus: { $exists: false } },
              { status: 'paid', paymentStatus: null },
              { status: 'paid', paymentStatus: '' },
            ],
          },
          {
            $or: [
              { 'sellerDeliveryConfirmation.confirmedAt': { $exists: false } },
              { 'sellerDeliveryConfirmation.confirmedAt': null },
            ],
          },
          {
            $or: [
              { 'carrierService.carrierId': { $exists: false } },
              { 'carrierService.carrierId': null },
              { 'carrierService.status': 'delivered' },
            ],
          },
        ],
      },
      {
        $set: {
          status: 'delivered',
          shippingStatus: 'delivered',
          sellerDeliveryConfirmation: confirmation,
          updatedAt: now,
        },
        $push: {
          statusHistory: {
            status: 'seller_delivery_confirmed',
            at: now,
            by: user.id,
            publicInvoiceId: order.publicInvoiceId,
          },
        },
      }
    );

    const updated = await orders.findOne({
      id: order.id,
      businessId: business.id,
    });

    if (result.matchedCount !== 1) {
      if (updated?.sellerDeliveryConfirmation?.confirmedAt) {
        return json({
          order: updated,
          alreadyConfirmed: true,
          message: 'La entrega ya estaba confirmada por el vendedor.',
        });
      }
      return json({
        error: 'El pedido cambió de estado. Recarga e inténtalo de nuevo.',
      }, 409);
    }

    if (!updated?.sellerDeliveryConfirmation?.confirmedAt) {
      return json({ error: 'No se pudo verificar la confirmación guardada.' }, 500);
    }

    if (result.matchedCount === 1) {
      sendOrderDeliveredNotifications(updated).catch((error) =>
        console.error('[Email] Error notificando entrega por QR:', error?.message || error)
      );
    }

    return json({
      order: updated,
      alreadyConfirmed: false,
      message: 'Entrega confirmada por el vendedor.',
    });
  }

  // POST /api/orders/:id/confirm-receipt
  // Solo el comprador autenticado puede confirmar una entrega ya pagada.
  if (
    path[0] === 'orders' &&
    path[1] &&
    path[2] === 'confirm-receipt' &&
    method === 'POST'
  ) {
    const { user, error } = await requireUser(request);
    if (error) return error;

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: 'El cuerpo de la solicitud no es JSON válido.' }, 400);
    }

    const suppliedInvoiceId = String(body?.publicInvoiceId || '');
    const orders = db.collection('orders');
    const order = await orders.findOne({
      id: path[1],
      buyerId: user.id,
    });

    if (!order) {
      return json({ error: 'Pedido no encontrado en tu cuenta.' }, 404);
    }

    if (
      !order.publicInvoiceId ||
      suppliedInvoiceId !== order.publicInvoiceId
    ) {
      return json({ error: 'El identificador de factura no coincide.' }, 409);
    }

    // Registro idempotente de liquidación. No transfiere fondos.
    const ensureSettlementLedger = async (confirmedOrder, confirmedAt) => {
      // No registrar liquidación hasta que ambas partes confirmen.
      if (
        !confirmedOrder?.buyerReceiptConfirmation?.confirmedAt ||
        !confirmedOrder?.sellerDeliveryConfirmation?.confirmedAt
      ) {
        return;
      }

      const invoice = confirmedOrder.cryptoInvoiceId
        ? await db.collection('crypto_invoices').findOne({
            id: confirmedOrder.cryptoInvoiceId,
            orderId: confirmedOrder.id,
          })
        : await db.collection('crypto_invoices').findOne({
            orderId: confirmedOrder.id,
          });

      if (
        !invoice ||
        invoice.orderId !== confirmedOrder.id ||
        invoice.buyerId !== confirmedOrder.buyerId ||
        invoice.businessId !== confirmedOrder.businessId ||
        (confirmedOrder.cryptoInvoiceId && invoice.id !== confirmedOrder.cryptoInvoiceId)
      ) {
        return;
      }

      const existingLedger = await db.collection('settlement_ledger').findOne({
        publicInvoiceId: confirmedOrder.publicInvoiceId,
      });
      if (existingLedger && (
        existingLedger.orderId !== confirmedOrder.id ||
        existingLedger.buyerId !== confirmedOrder.buyerId ||
        existingLedger.businessId !== confirmedOrder.businessId
      )) {
        return;
      }

      const decimals = Number.isInteger(Number(invoice?.decimals))
      && Number(invoice.decimals) >= 0
      && Number(invoice.decimals) <= 36
      ? Number(invoice.decimals) : 6;

    let grossAmountRaw = null;
    if (invoice?.status === 'approved') {
      try {
        const savedRaw = String(invoice.expectedAmountRaw ?? '');
        if (/^\d+$/.test(savedRaw)) {
          grossAmountRaw = BigInt(savedRaw);
        } else if (
          Number.isFinite(Number(invoice.expectedAmount))
          && Number(invoice.expectedAmount) > 0
        ) {
          // Compatibilidad con facturas antiguas sin importe entero guardado.
          grossAmountRaw = BigInt(
            parseUnits(Number(invoice.expectedAmount).toFixed(decimals), decimals).toString()
          );
        }
      } catch {
        grossAmountRaw = null;
      }
    }

    const verified = grossAmountRaw !== null && grossAmountRaw > 0n;
    // La liquidación solo acepta la comisión congelada y válida de la factura.
    const validCommissionRate = invoice?.commissionRateBps !== undefined
      && Number.isInteger(Number(invoice.commissionRateBps))
      && Number(invoice.commissionRateBps) >= 0
      && Number(invoice.commissionRateBps) <= 3000;
    if (!validCommissionRate) {
      console.warn('[Escrow] Liquidación bloqueada: factura sin comisión congelada válida', {
        orderId: confirmedOrder.id,
        invoiceId: invoice.id,
      });
      return;
    }
    const commissionRateBps = Number(invoice.commissionRateBps);
    const commissionAmountRaw = verified
      ? (grossAmountRaw * BigInt(commissionRateBps) + 5000n) / 10000n : null;
    const sellerNetAmountRaw = verified
      ? grossAmountRaw - commissionAmountRaw : null;

    const amount = verified
      ? Number(formatUnits(grossAmountRaw, decimals)) : null;
    const commissionAmount = verified
      ? Number(formatUnits(commissionAmountRaw, decimals)) : null;
    const sellerNetAmount = verified
      ? Number(formatUnits(sellerNetAmountRaw, decimals)) : null;
    const business = await db.collection('businesses').findOne({
        id: confirmedOrder.businessId,
      });
      const payoutNetwork = String(invoice.network || '').toUpperCase();
      const payoutAddress = business?.cryptoPayoutWallets?.[payoutNetwork] || null;
      const payoutDestinationStatus = payoutAddress
        ? 'configured_pending_custody_integration'
        : 'missing_seller_wallet';
      const createdAt = new Date().toISOString();

      await db.collection('settlement_ledger').updateOne(
        { publicInvoiceId: confirmedOrder.publicInvoiceId },
        {
          $setOnInsert: {
            id: uuidv4(),
            publicInvoiceId: confirmedOrder.publicInvoiceId,
            orderId: confirmedOrder.id,
            buyerId: confirmedOrder.buyerId,
            businessId: confirmedOrder.businessId,
            sellerUserId: business?.userId || null,
            cryptoInvoiceId: invoice?.id || null,
            currency: invoice?.currency || confirmedOrder.currency || null,
            network: invoice?.network || null,
            payoutNetwork,
            payoutAddress,
            payoutDestinationStatus,
            amountDecimals: decimals,
            grossAmountRaw: verified ? grossAmountRaw.toString() : null,
            commissionAmountRaw: verified ? commissionAmountRaw.toString() : null,
            sellerNetAmountRaw: verified ? sellerNetAmountRaw.toString() : null,
            grossAmount: amount,
            commissionRateBps,
            commissionAmount,
            sellerNetAmount,
            buyerConfirmedAt: confirmedAt,
            sellerConfirmedAt: confirmedOrder.sellerDeliveryConfirmation?.confirmedAt || null,
            status: !verified ? 'blocked_payment_verification' : (payoutAddress ? 'confirmed_pending_release' : 'blocked_missing_seller_wallet'),
            releaseStatus: 'pending_custody_integration',
            releaseTxHash: null,
            createdAt,
            updatedAt: createdAt,
          },
        },
        { upsert: true }
      );

      // Si la factura se verificó después, desbloquear el registro existente.
      if (verified) {
        await db.collection('settlement_ledger').updateOne(
          {
            publicInvoiceId: confirmedOrder.publicInvoiceId,
            status: { $in: ['blocked_payment_verification', 'blocked_missing_seller_wallet'] },
          },
          {
            $set: {
              cryptoInvoiceId: invoice.id,
              currency: invoice.currency || confirmedOrder.currency || null,
              network: invoice.network || null,
              payoutNetwork,
              payoutAddress,
              payoutDestinationStatus,
              amountDecimals: decimals,
            grossAmountRaw: verified ? grossAmountRaw.toString() : null,
            commissionAmountRaw: verified ? commissionAmountRaw.toString() : null,
            sellerNetAmountRaw: verified ? sellerNetAmountRaw.toString() : null,
            grossAmount: amount,
              commissionRateBps,
              commissionAmount,
              sellerNetAmount,
              buyerConfirmedAt: confirmedOrder.buyerReceiptConfirmation?.confirmedAt || confirmedAt,
              sellerConfirmedAt: confirmedOrder.sellerDeliveryConfirmation?.confirmedAt || null,
              status: payoutAddress ? 'confirmed_pending_release' : 'blocked_missing_seller_wallet',
              updatedAt: new Date().toISOString(),
            },
          }
        );
      }
    };

    if (order.buyerReceiptConfirmation?.confirmedAt) {
      await ensureSettlementLedger(
        order,
        order.buyerReceiptConfirmation.confirmedAt
      );
      return json({
        order,
        alreadyConfirmed: true,
        message: 'La recepción ya estaba confirmada.',
      });
    }

    const paid =
      order.paymentStatus === 'paid' ||
      (
        ['paid', 'processing', 'shipped', 'delivered'].includes(order.status) &&
        (order.paymentStatus === undefined || order.paymentStatus === null || order.paymentStatus === '')
      );

    if (!paid) {
      return json({ error: 'El pedido todavía no tiene el pago confirmado.' }, 409);
    }

    if (order.shippingStatus !== 'delivered' && order.status !== 'delivered') {
      return json({ error: 'El vendedor todavía no ha marcado el pedido como entregado.' }, 409);
    }

    if (!order.sellerDeliveryConfirmation?.confirmedAt) {
      return json({
        error: 'El vendedor debe confirmar explícitamente la entrega antes de que puedas confirmar la recepción.',
        code: 'SELLER_DELIVERY_CONFIRMATION_REQUIRED',
      }, 409);
    }

    const now = new Date().toISOString();
    const confirmation = {
      confirmedAt: now,
      buyerId: user.id,
      publicInvoiceId: order.publicInvoiceId,
    };

    const result = await orders.updateOne(
      {
        id: order.id,
        buyerId: user.id,
        publicInvoiceId: order.publicInvoiceId,
        $and: [
          {
            $or: [
              { paymentStatus: 'paid' },
              { status: { $in: ['paid', 'processing', 'shipped', 'delivered'] }, paymentStatus: { $exists: false } },
              { status: { $in: ['paid', 'processing', 'shipped', 'delivered'] }, paymentStatus: null },
              { status: { $in: ['paid', 'processing', 'shipped', 'delivered'] }, paymentStatus: '' },
            ],
          },
          {
            $or: [
              { shippingStatus: 'delivered' },
              { status: 'delivered' },
            ],
          },
          {
            'sellerDeliveryConfirmation.confirmedAt': {
              $exists: true,
              $nin: [null, ''],
            },
          },
          {
            $or: [
              { 'buyerReceiptConfirmation.confirmedAt': { $exists: false } },
              { 'buyerReceiptConfirmation.confirmedAt': null },
            ],
          },
        ],
      },
      {
        $set: {
          buyerReceiptConfirmation: confirmation,
          updatedAt: now,
        },
        $push: {
          statusHistory: {
            status: 'buyer_received',
            at: now,
            by: user.id,
            publicInvoiceId: order.publicInvoiceId,
          },
        },
      }
    );

    const updated = await orders.findOne({ id: order.id, buyerId: user.id });

    if (result.matchedCount !== 1) {
      if (updated?.buyerReceiptConfirmation?.confirmedAt) {
        await ensureSettlementLedger(
          updated,
          updated.buyerReceiptConfirmation.confirmedAt
        );
        return json({
          order: updated,
          alreadyConfirmed: true,
          message: 'La recepción ya estaba confirmada.',
        });
      }
      return json({
        error: 'El pedido cambió de estado. Recarga tus pedidos e inténtalo de nuevo.',
      }, 409);
    }

    if (!updated?.buyerReceiptConfirmation?.confirmedAt) {
      return json({ error: 'No se pudo verificar la confirmación guardada.' }, 500);
    }

    await ensureSettlementLedger(
      updated,
      updated.buyerReceiptConfirmation.confirmedAt
    );

    return json({
      order: updated,
      alreadyConfirmed: false,
      message: 'Recepción confirmada. Liquidación registrada para su procesamiento.',
    });
  }

  // Quita datos internos de verificación de los pedidos entregados a compradores.
function sanitizeBuyerOrder(order) {
  if (!order || typeof order !== 'object') return order;
  const safe = { ...order };

  // Nunca entregar datos internos del transportista al comprador.
  if (safe.carrierService && typeof safe.carrierService === 'object') {
    const service = safe.carrierService;
    safe.carrierTracking = {
      status: service.status || '',
      routeType: service.routeType || '',
      carrierName: service.carrierName || '',
      acceptedAt: service.acceptedAt || null,
      pickedUpAt: service.pickedUpAt || null,
      deliveredAt: service.deliveredAt || null,
    };
  }
  delete safe.carrierService;
  // The tax remains an internal order calculation; buyers only receive the final total.
  delete safe.taxAmount;

  if (safe.paymentDetails && typeof safe.paymentDetails === 'object') {
    safe.paymentDetails = { ...safe.paymentDetails };
    delete safe.paymentDetails.recipientVerificationPhone;
    delete safe.paymentDetails.recipientAccount;
  }
  return safe;
}

// GET /api/my/orders - List buyer's orders
  if (path[0] === 'my' && path[1] === 'orders' && method === 'GET') {
    const { user, error } = await requireUser(request);
    if (error) return error;
    const orders = await db.collection('orders')
      .find({ buyerId: user.id })
      .sort({ createdAt: -1 })
      .toArray();

    // Al abrir/actualizar Mis pedidos, detectar cambios del vendedor ocurridos
    // después de crear la orden y antes de iniciar el pago.
    for (const order of orders) {
      if (order.paymentStatus !== 'pending_payment') continue;
      const unavailableItems = await getUnavailableOrderItems(db, order);
      if (!unavailableItems.length) continue;

      const invoice = order.cryptoInvoiceId
        ? await db.collection('crypto_invoices').findOne({ id: order.cryptoInvoiceId, orderId: order.id })
        : null;
      const paymentAlreadyStarted = Boolean(
        invoice?.txHash ||
        invoice?.status === 'submitted' ||
        order.buyerTransactionReference
      );

      // Crypto pendiente y efectivo todavía no pagado: cancelar y liberar
      // inventario. En pagos locales con posible transferencia ya realizada,
      // solo avisar para no provocar una pérdida o doble restitución.
      const canCancelSafely =
        order.paymentMethod === 'cash' ||
        (order.paymentMethod === 'crypto' && invoice?.status === 'pending' && !paymentAlreadyStarted);

      if (canCancelSafely) {
        const cancelled = await cancelUnpaidOrderForUnavailableProducts(
          db, order, unavailableItems, user.id
        );
        if (cancelled) {
          order.paymentStatus = 'payment_failed';
          order.status = 'payment_failed';
          order.cancellationReason = 'product_unavailable';
          order.stockReleasedAt = new Date().toISOString();
        }
      } else {
        order.availabilityWarning = true;
        order.unavailableProducts = unavailableItems;
      }
    }

    return json({ orders: orders.map(sanitizeBuyerOrder) });
  }


  // POST /api/orders/:id/submit-payment-reference
  // Guarda la referencia declarada por el comprador y reconcilia SMS anteriores.
  if (
    path[0] === 'orders' &&
    path[1] &&
    path[2] === 'submit-payment-reference' &&
    path.length === 3 &&
    method === 'POST'
  ) {
    const { user, error } = await requireUser(request);
    if (error) return error;

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: 'JSON inválido.' }, 400);
    }

    const reference =
      typeof body?.transactionReference === 'string'
        ? body.transactionReference.trim()
        : '';

    if (!/^[A-Za-z0-9_-]{4,100}$/.test(reference)) {
      return json({
        error: 'La referencia debe tener entre 4 y 100 letras, números, guiones o guiones bajos.',
      }, 400);
    }

    const orders = db.collection('orders');
    const order = await orders.findOne({ id: path[1], buyerId: user.id });

    if (!order) return json({ error: 'Pedido no encontrado.' }, 404);

    if (!['transfermovil', 'enzona'].includes(order.paymentMethod)) {
      return json({ error: 'Este pedido no utiliza Transfermóvil ni EnZona.' }, 400);
    }

    if (order.paymentStatus !== 'pending_payment') {
      return json({ error: 'El pedido ya no está pendiente de pago.' }, 409);
    }

    const hasValidLocalAmount =
      Number.isFinite(Number(order.localPaymentAmountCUP)) &&
      Number(order.localPaymentAmountCUP) > 0;

    if (
      String(order.currency || '').toUpperCase() !== 'CUP' &&
      !hasValidLocalAmount
    ) {
      return json({
        error: 'El pedido no tiene un importe CUP válido para la verificación por SMS.',
      }, 409);
    }


    const reused = await orders.findOne({
      id: { $ne: order.id },
      paymentMethod: order.paymentMethod,
      buyerTransactionReference: reference,
    });

    if (reused) {
      return json({ error: 'Esta referencia ya está asociada a otro pedido.' }, 409);
    }

    const now = new Date().toISOString();
    let saved;

    try {
      saved = await orders.updateOne(
        {
          id: order.id,
          buyerId: user.id,
          paymentStatus: 'pending_payment',
          paymentMethod: order.paymentMethod,
        },
        {
          $set: {
            buyerTransactionReference: reference,
            updatedAt: now,
          },
          ...(order.buyerTransactionReference &&
          order.buyerTransactionReference !== reference
            ? {
                $push: {
                  buyerTransactionReferenceHistory: {
                    reference: order.buyerTransactionReference,
                    replacedAt: now,
                  },
                },
              }
            : {}),
        }
      );
    } catch (error) {
      if (error?.code === 11000 || error?.codeName === 'DuplicateKey') {
        return json({
          error: 'Esta referencia ya está asociada a otro pedido para este método de pago.',
          code: 'DUPLICATE_PAYMENT_REFERENCE',
        }, 409);
      }
      throw error;
    }

    if (saved.matchedCount !== 1) {
      const latest = await orders.findOne({ id: order.id, buyerId: user.id });

      if (
        latest?.paymentStatus === 'paid' &&
        latest?.paymentRef?.transactionReference === reference
      ) {
        return json({
          ok: true,
          status: 'paid',
          message: 'El pago ya figura como confirmado.',
        });
      }

      return json({
        error: 'El pedido cambió mientras guardábamos la referencia. Actualiza e inténtalo de nuevo.',
      }, 409);
    }

    const events = db.collection('transfer_payment_events');
    const event = await events.findOne({
      provider: order.paymentMethod,
      transactionReference: reference,
    });

    if (!event) {
      return json({
        ok: true,
        status: 'pending_review',
        message: 'Referencia guardada. El pedido seguirá pendiente hasta recibir y comprobar un SMS coincidente.',
      });
    }

    if (event.status === 'auto_approved' && event.matchedOrderId === order.id) {
      const latestOrder = await orders.findOne({
        id: order.id,
        buyerId: user.id,
      });

      const expectedConfirmedAmount = Number(
        latestOrder?.localPaymentAmountCUP ?? latestOrder?.total
      );
      const confirmedAmountMatches =
        Number.isFinite(Number(latestOrder?.paymentRef?.amount)) &&
        Number.isFinite(expectedConfirmedAmount) &&
        expectedConfirmedAmount > 0 &&
        Math.round(Number(latestOrder.paymentRef.amount) * 100) ===
          Math.round(expectedConfirmedAmount * 100);

      if (
        latestOrder?.paymentStatus === 'paid' &&
        latestOrder?.paymentRef?.provider === order.paymentMethod &&
        latestOrder?.paymentRef?.transactionReference === reference &&
        String(latestOrder?.paymentRef?.currency || '').toUpperCase() === 'CUP' &&
        confirmedAmountMatches
      ) {
        return json({
          ok: true,
          status: 'paid',
          message: 'El pago ya figura confirmado y coincide con la referencia.',
        });
      }

      console.error(
        '[Transfermóvil/EnZona] CRÍTICO: el evento figura procesado, pero el pedido no refleja un pago coherente.',
        { eventId: event._id, orderId: order.id, provider: order.paymentMethod }
      );

      return json({
        ok: true,
        status: 'pending_review',
        message: 'Existe una discrepancia entre el SMS procesado y el pedido. No vuelvas a pagar; requiere revisión administrativa.',
      }, 409);
    }

    if (event.status !== 'pending_review') {
      return json({
        ok: true,
        status: 'pending_review',
        message: 'El evento ya está procesado o en comprobación. No se ha confirmado este pedido.',
      });
    }

    const paymentBusiness = await db.collection('businesses').findOne({
      id: order.businessId,
    });

    const businessMethodEnabled = order.paymentMethod === 'transfermovil'
      ? paymentBusiness?.transfermovilEnabled === true
      : paymentBusiness?.enzonaEnabled === true;

    if (!paymentBusiness || !businessMethodEnabled) {
      return json({
        ok: true,
        status: 'pending_review',
        message: 'El método de pago no está habilitado actualmente en el negocio. Requiere revisión manual.',
      });
    }

    if (order.paymentMethod === 'transfermovil') {
      const smsLastFour = String(event.receiverAccount || '')
        .replace(/\D/g, '').slice(-4);
      const businessLastFour = String(paymentBusiness.transfermovilNumber || '')
        .replace(/\D/g, '').slice(-4);

      if (
        !smsLastFour ||
        !businessLastFour ||
        smsLastFour !== businessLastFour
      ) {
        return json({
          ok: true,
          status: 'pending_review',
          message: 'El destinatario del SMS no coincide con la tarjeta receptora del negocio. No se confirmó el pedido.',
        });
      }
    }

    const expectedLocalAmount = Number(order.localPaymentAmountCUP ?? order.total);
    const sameAmount =
      Number.isFinite(expectedLocalAmount) &&
      expectedLocalAmount > 0 &&
      Number.isFinite(Number(event.amount)) &&
      Math.round(expectedLocalAmount * 100) ===
        Math.round(Number(event.amount) * 100);

    const createdMs = Date.parse(order.createdAt);
    const receivedMs = Date.parse(event.receivedAt);
    const validWindow =
      Number.isFinite(createdMs) &&
      Number.isFinite(receivedMs) &&
      receivedMs >= createdMs &&
      receivedMs - createdMs <= 48 * 60 * 60 * 1000;

    if (
      !sameAmount ||
      event.currency !== 'CUP' ||
      !event.smsText ||
      !validWindow
    ) {
      return json({
        ok: true,
        status: 'pending_review',
        message: 'Referencia guardada, pero el importe, el SMS o el período no coinciden. Requiere revisión manual.',
      });
    }

    // Reclamar el evento antes de actualizar el pedido para evitar
    // que dos peticiones procesen simultáneamente el mismo SMS.
    const claim = await events.updateOne(
      { _id: event._id, status: 'pending_review' },
      {
        $set: {
          status: 'matching_reference',
          matchingOrderId: order.id,
        },
      }
    );

    if (claim.modifiedCount !== 1) {
      return json({
        ok: true,
        status: 'pending_review',
        message: 'El SMS está siendo procesado por otra operación. No se ha confirmado aquí.',
      });
    }

    const confirmedAt = new Date().toISOString();
    const updateResult = await orders.updateOne(
      {
        id: order.id,
        buyerId: user.id,
        paymentStatus: 'pending_payment',
        paymentMethod: order.paymentMethod,
        $or: [
          { currency: 'CUP', total: order.total },
          { localPaymentAmountCUP: expectedLocalAmount },
        ],
        buyerTransactionReference: reference,
      },
      {
        $set: {
          paymentStatus: 'paid',
          status: 'paid',
          paymentRef: {
            provider: order.paymentMethod,
            transactionReference: reference,
            amount: event.amount,
            currency: 'CUP',
            receiverAccount: event.receiverAccount || null,
            senderPhone: event.senderPhone || null,
            transactionDate: event.transactionDate || null,
            receivedAt: event.receivedAt,
            confirmedAt,
            verificationMethod: 'matched-sms-reference-and-amount',
          },
          updatedAt: confirmedAt,
        },
        $push: {
          statusHistory: {
            status: 'paid',
            at: confirmedAt,
            by: 'matched-sms-reference-and-amount',
            notes: 'Referencia exacta e importe coincidentes con SMS. El SMS no constituye prueba bancaria criptográfica.',
          },
        },
      }
    );

    if (updateResult.modifiedCount !== 1) {
      await events.updateOne(
        { _id: event._id, status: 'matching_reference', matchingOrderId: order.id },
        {
          $set: {
            status: 'pending_review',
            reviewNotes: 'No se pudo actualizar el pedido durante la conciliación.',
          },
          $unset: { matchingOrderId: '' },
        }
      );

      return json({
        ok: true,
        status: 'pending_review',
        message: 'No se pudo confirmar el pedido. Requiere revisión manual.',
      });
    }

    await recordAffiliateCommission({ sourceType: 'marketplace', sourceId: order.id, order: { ...order, paymentStatus: 'paid', status: 'paid' } });

    const finalizeResult = await events.updateOne(
      { _id: event._id, status: 'matching_reference', matchingOrderId: order.id },
      {
        $set: {
          status: 'auto_approved',
          matchedOrderId: order.id,
          reviewedAt: confirmedAt,
          reviewNotes: 'Referencia exacta e importe coincidentes. El SMS no constituye prueba bancaria criptográfica.',
        },
        $unset: { matchingOrderId: '' },
      }
    );

    if (finalizeResult.modifiedCount !== 1) {
      console.error(
        '[Transfermóvil] CRÍTICO: pedido pagado, pero el evento SMS no se finalizó.',
        { eventId: event._id, orderId: order.id }
      );

      return json({
        ok: false,
        status: 'paid_reconciliation_error',
        message: 'El pedido quedó pagado, pero la conciliación del SMS requiere revisión administrativa. No vuelvas a pagar.',
      }, 500);
    }

    if (typeof order.buyerEmail === 'string' && order.buyerEmail.trim()) {
      sendPaymentConfirmedEmail(
        order.buyerEmail,
        order.shipping?.name || '',
        { ...order, paymentStatus: 'paid', status: 'paid' },
        null
      ).catch(e => {
        console.error('[Transfermóvil] Error enviando correo de confirmación:', e?.message || e);
      });
    }

    return json({
      ok: true,
      status: 'auto_approved',
      message: 'Referencia e importe coinciden con el SMS. Conserva el comprobante: el SMS no es una prueba bancaria criptográfica.',
    });
  }

  // GET /api/orders/:id - Get order detail (buyer or admin)
  if (path[0] === 'orders' && path.length === 2 && path[1] && method === 'GET') {
    const { user, error } = await requireUser(request);
    if (error) return error;
    const order = await db.collection('orders').findOne({ id: path[1] });
    if (!order) return json({ error: 'Pedido no encontrado' }, 404);
    // Authorization: buyer owns it OR admin
    if (order.buyerId !== user.id && user.role !== 'admin') {
      return json({ error: 'Sin permiso' }, 403);
    }
    return json({
      order: order.buyerId === user.id ? sanitizeBuyerOrder(order) : order
    });
  }

  // PUT /api/admin/orders/:id - Admin update order status (with history)
  if (path[0] === 'admin' && path[1] === 'orders' && path[2] && method === 'PUT') {
    const { user, error } = await requireAdmin(request);
    if (error) return error;
    const body = await request.json();
    const parsed = updateOrderStatusSchema.safeParse(body);
    if (!parsed.success) {
      return json({ error: 'Datos inválidos', details: parsed.error.flatten().fieldErrors }, 400);
    }
    const { status, trackingNumber, trackingCarrier, adminNotes } = parsed.data;

    const order = await db.collection('orders').findOne({ id: path[2] });
    if (!order) return json({ error: 'Pedido no encontrado' }, 404);
    if (status === 'cancelled' && ['cancelled', 'delivered'].includes(order.shippingStatus || order.status)) {
      return json({ error: 'No se puede cancelar un pedido que ya está cancelado o entregado.' }, 409);
    }

    const effectivePaymentStatus = order.paymentStatus || (order.status === 'paid' ? 'paid' : null);
    if (status !== 'cancelled' && effectivePaymentStatus !== 'paid') {
      return json({ error: 'El pedido debe tener el pago confirmado antes de gestionar su preparación o entrega.' }, 409);
    }
    if (status === 'cancelled' && order.carrierService?.status === 'picked_up') {
      return json({ error: 'El pedido ya fue recogido por el transportista. Gestiona primero la devolución del envío.' }, 409);
    }

    if (
      status === 'delivered' &&
      order.carrierService?.carrierId &&
      order.carrierService.status !== 'delivered'
    ) {
      return json({
        error: 'El transportista asignado debe confirmar la entrega antes de que un administrador pueda marcarla como entregada.',
      }, 409);
    }

    const now = new Date().toISOString();
    const historyEntry = { status, at: now, by: user.id };
    if (adminNotes) historyEntry.notes = adminNotes;
    if (trackingNumber) historyEntry.trackingNumber = trackingNumber;
    if (trackingCarrier) historyEntry.trackingCarrier = trackingCarrier;

    const updateSet = {
      status,
      updatedAt: now,
    };

    // Solo estos estados representan cambios en el pago.
    if (['pending_payment', 'paid', 'payment_failed'].includes(status)) {
      updateSet.paymentStatus = status;
    }

    // Los estados de preparación y entrega no deben sobrescribir el pago.
    if (['processing', 'shipped', 'delivered', 'cancelled'].includes(status)) {
      updateSet.shippingStatus = status;
    }

    const update = {
      $set: updateSet,
      $push: { statusHistory: historyEntry },
    };
    if (trackingNumber) update.$set.trackingNumber = trackingNumber;
    if (trackingCarrier) update.$set.trackingCarrier = trackingCarrier;

    const updateFilter = { id: path[2] };
    if (status === 'delivered') {
      updateFilter.$or = [
        { 'carrierService.carrierId': { $exists: false } },
        { 'carrierService.carrierId': null },
        { 'carrierService.status': 'delivered' },
      ];
    }

    const updateResult = await db.collection('orders').updateOne(updateFilter, update);
    if (updateResult.matchedCount !== 1) {
      return json({
        error: 'No se pudo actualizar el pedido. Comprueba el estado del transportista y vuelve a intentarlo.',
      }, 409);
    }

    // Revert affiliate commissions whenever an order is cancelled or its payment fails.
    // The balance calculator only counts status=approved, so reversed entries cannot be withdrawn.
    if (status === 'cancelled' || status === 'payment_failed') {
      await db.collection('affiliate_commissions').updateMany(
        { orderId: path[2], status: { $in: ['pending', 'approved'] } },
        { $set: {
          status: 'reversed',
          reversedAt: now,
          reversalReason: status === 'cancelled' ? 'order_cancelled' : 'payment_failed',
          reversedBy: user.id,
        } }
      );
    }

    const updated = await db.collection('orders').findOne({ id: path[2] });

    // Send transactional emails based on status change (async, don't block)
    if (status === 'shipped' && updated.trackingNumber) {
      sendOrderShippedEmail(updated.buyerEmail, '', updated, {
        number: updated.trackingNumber,
        carrier: updated.trackingCarrier,
      }).catch((e) => console.error('[Email] failed to send shipped:', e?.message || e));
    } else if (status === 'delivered') {
      const wasAlreadyDelivered =
        order.shippingStatus === 'delivered' || order.status === 'delivered';

      if (!wasAlreadyDelivered) {
        sendOrderDeliveredNotifications(updated).catch((e) =>
          console.error('[Email] failed to send delivered:', e?.message || e)
        );
      }
    } else if (status === 'payment_failed') {
      sendPaymentFailedEmail(updated.buyerEmail, '', updated, adminNotes).catch((e) => console.error('[Email] failed to send failed:', e?.message || e));
    }

    return json({ order: updated });
  }

  // GET /api/admin/transfermovil-events - Admin-only SMS review queue
  if (path[0] === 'admin' && path[1] === 'transfermovil-events' && method === 'GET' && path.length === 2) {
    const { error } = await requireAdmin(request);
    if (error) return error;

    const params = new URL(request.url).searchParams;
    const requestedLimit = Number.parseInt(params.get('limit') || '50', 10);
    const limit = Number.isFinite(requestedLimit)
      ? Math.min(100, Math.max(1, requestedLimit))
      : 50;
    const status = params.get('status');
    const filter = {};
    if (status && ['pending_review', 'reviewed', 'ignored'].includes(status)) {
      filter.status = status;
    }

    const events = await db.collection('transfer_payment_events')
      .find(filter)
      .sort({ receivedAt: -1 })
      .limit(limit)
      .toArray();

    return json({ events, limit });
  }

  // GET /api/admin/orders - Admin list all orders
  if (path[0] === 'admin' && path[1] === 'orders' && method === 'GET') {
    const { user, error } = await requireAdmin(request);
    if (error) return error;
    const status = new URL(request.url).searchParams.get('status');
    const filter = status ? { status } : {};
    const orders = await db.collection('orders')
      .find(filter)
      .sort({ createdAt: -1 })
      .limit(200)
      .toArray();
    return json({ orders });
  }

  // ===== CRYPTO PAYMENTS (Own Wallets - Self Custody) =====
  // No external gateway. Direct to own wallets.

  // GET /api/payments/crypto/config - Public config for checkout
  if (path[0] === 'payments' && path[1] === 'crypto' && path[2] === 'config' && method === 'GET') {
    const config = getCryptoConfig();
    return jsonCached(config, 200, 300); // cache 5 min
  }



  // PDF consolidado de pedidos del vendedor: últimas 24 horas.
  // El negocio se obtiene de la sesión; nunca se acepta un businessId del cliente.
  if (path[0] === 'seller' && path[1] === 'orders' &&
      path[2] === 'export.pdf' && path.length === 3 && method === 'GET') {
    const { user, error } = await requireUser(request);
    if (error) return error;

    const businesses = db.collection('businesses');
    let business = user.businessId
      ? await businesses.findOne({ id: user.businessId, userId: user.id })
      : null;

    if (!business) {
      business = await businesses.findOne({ userId: user.id });
    }

    if (!business) {
      return json({ error: 'No se encontró un comercio asociado a tu cuenta.' }, 403);
    }

    const reportNow = new Date();
    const reportStart = new Date(reportNow.getTime() - 24 * 60 * 60 * 1000);
    const orders = await db.collection('orders')
      .find({
        businessId: business.id,
        $or: [
          {
            createdAt: {
              $gte: reportStart.toISOString(),
              $lte: reportNow.toISOString(),
            },
          },
          {
            createdAt: {
              $gte: reportStart,
              $lte: reportNow,
            },
          },
        ],
      })
      .sort({ createdAt: 1 })
      .toArray();

    const report = await PDFDocument.create();
    report.setTitle('Pedidos de las últimas 24 horas - UBIK2YEMG');
    report.setSubject('Informe privado de pedidos del comercio');
    report.setCreator('UBIK2YEMG');

    const regularFont = await report.embedFont(StandardFonts.Helvetica);
    const boldFont = await report.embedFont(StandardFonts.HelveticaBold);
    const pageSize = [595.28, 841.89];
    let page = report.addPage(pageSize);
    let y = 790;

    const clean = (value) => String(value ?? '')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\x20-\x7E]/g, '?');

    const line = (value, options = {}) => {
      const size = options.size || 9;
      const maxChars = options.maxChars || 92;
      const text = clean(value);
      const chunks = [];
      for (let i = 0; i < Math.max(1, text.length); i += maxChars) {
        chunks.push(text.slice(i, i + maxChars));
      }
      for (const chunk of chunks) {
        if (y < 55) {
          page = report.addPage(pageSize);
          y = 790;
        }
        page.drawText(chunk, {
          x: options.x || 48,
          y,
          size,
          font: options.bold ? boldFont : regularFont,
          color: rgb(0.12, 0.16, 0.22),
          maxWidth: 495,
        });
        y -= options.gap || 15;
      }
    };

    const money = (value, currency) => {
      const amount = Number(value);
      return (Number.isFinite(amount) ? amount : 0).toFixed(2) + ' ' + clean(currency || 'CUP');
    };

    const paymentLabels = {
      paid: 'PAGO CONFIRMADO',
      confirmed: 'PAGO CONFIRMADO',
      pending_payment: 'PENDIENTE DE PAGO',
      pending: 'PENDIENTE',
      failed: 'PAGO FALLIDO',
      cancelled: 'CANCELADO',
      refunded: 'REEMBOLSADO',
    };

    const shippingLabels = {
      pending: 'PENDIENTE',
      processing: 'EN PREPARACION',
      shipped: 'ENVIADO',
      delivered: 'ENTREGADO',
    };

    line('UBIK2YEMG - INFORME DE PEDIDOS', { size: 17, bold: true, gap: 23 });
    line('Comercio: ' + (business.name || business.id), { bold: true });
    line('Periodo: ' + reportStart.toISOString() + ' hasta ' + reportNow.toISOString());
    line('Pedidos encontrados: ' + orders.length, { bold: true, gap: 22 });

    if (!orders.length) {
      line('No hay pedidos registrados para este comercio en las ultimas 24 horas.');
    }

    for (let index = 0; index < orders.length; index++) {
      const order = orders[index];
      if (y < 190) {
        page = report.addPage(pageSize);
        y = 790;
      } else {
        y -= 10;
      }

      const currency = order.currency || 'CUP';
      const paymentStatus = String(order.paymentStatus || order.status || 'unknown');
      const shippingStates = ['processing', 'shipped', 'delivered'];
      const shippingStatus = shippingStates.includes(order.shippingStatus)
        ? order.shippingStatus
        : (shippingStates.includes(order.status) ? order.status : 'pending');
      const deliveryMethod = order.deliveryMethod || order.shipping?.deliveryMethod || 'No indicado';

      line('PEDIDO ' + (index + 1) + ' - ' + (order.ubikCode || order.id), {
        size: 12, bold: true, gap: 18,
      });
      line('Fecha: ' + (order.createdAt || 'No indicada'));
      line('ID: ' + order.id);
      line('Comprador (ID): ' + (order.buyerId || 'No indicado'));
      line('Correo del comprador: ' + (order.buyerEmail || 'No indicado'));
      line('ID del comprador: ' + (order.buyerId || 'No indicado'));
      line('Telefono: ' + (order.shipping?.phone || order.buyerPhone || 'No indicado'));
      line('Destinatario: ' + (order.shipping?.name || 'No indicado'));
      line('Carnet/ID destinatario: ' + (order.shipping?.recipientId || 'No indicado'));
      line('Direccion: ' + (order.shipping?.address || 'No indicada'));
      line('Metodo de entrega: ' + deliveryMethod);
      line('Metodo de pago: ' + (order.paymentMethod || 'No indicado'));
      line('Estado del pago: ' + (paymentLabels[paymentStatus] || paymentStatus));
      line('Estado de entrega: ' + (shippingLabels[shippingStatus] || shippingStatus));
      line('PRODUCTOS:', { bold: true, gap: 14 });

      const items = Array.isArray(order.items) ? order.items : [];
      for (const item of items) {
        const name = item.name || item.productName || item.title || 'Producto';
        const quantity = Number(item.quantity || item.qty || 1) || 1;
        const price = Number(item.price ?? item.unitPrice ?? 0) || 0;
        const total = Number(item.total ?? item.subtotal ?? item.lineTotal ?? price * quantity) || 0;
        line('- ' + name, { bold: true, gap: 13 });
        line('  Cantidad: ' + quantity + ' | Unitario: ' + money(price, currency) +
          ' | Importe: ' + money(total, currency), { size: 8, gap: 13 });
      }

      line('Subtotal: ' + money(order.subtotal ?? order.total, currency));
      if (Number(order.deliveryFee || 0) > 0) {
        line('Tarifa de entrega: ' + money(order.deliveryFee, currency));
      }
      if (Number(order.localPaymentAmountCUP || 0) > 0) {
        line('Importe a transferir: ' + money(order.localPaymentAmountCUP, 'CUP'));
      }
      line('TOTAL: ' + money(order.total ?? order.subtotal, currency), {
        size: 12, bold: true, gap: 20,
      });
      line('------------------------------------------------------------', { size: 8, gap: 12 });
    }

    const bytes = await report.save();
    return new NextResponse(Buffer.from(bytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'attachment; filename="pedidos-ultimas-24-horas.pdf"',
        'Cache-Control': 'private, no-store, max-age=0',
      },
    });
  }

  // PDF de factura: requiere autenticación y pertenencia al pedido.
  if (path[0] === 'orders' && path[1] && path[2] === 'invoice' &&
      path[3] === 'pdf' && path.length === 4 && method === 'GET') {
    const { user, error } = await requireUser(request);
    if (error) return error;

    const orderId = path[1];
    let order = await db.collection('orders').findOne({ id: orderId });
    if (!order) return json({ error: 'Pedido no encontrado' }, 404);
    const isInvoiceBuyer = order.buyerId === user.id;
    const isInvoiceAdmin = user.role === 'admin';
    let isInvoiceSeller = false;

    if (!isInvoiceBuyer && !isInvoiceAdmin && order.businessId) {
      let sellerBusiness = null;
      if (user.businessId) {
        sellerBusiness = await db.collection('businesses').findOne({ id: user.businessId });
      }
      if (!sellerBusiness) {
        sellerBusiness = await db.collection('businesses').findOne({ userId: user.id });
      }
      isInvoiceSeller = Boolean(sellerBusiness && sellerBusiness.id === order.businessId);
    }

    if (!isInvoiceBuyer && !isInvoiceAdmin && !isInvoiceSeller) {
      return json({ error: 'Sin permiso' }, 403);
    }

    // Compatibilidad con pedidos anteriores a la factura pública.
    if (!order.publicInvoiceId) {
      const newToken = uuidv4();
      await db.collection('orders').updateOne(
        { id: orderId, $or: [
          { publicInvoiceId: { $exists: false } },
          { publicInvoiceId: null },
          { publicInvoiceId: '' }
        ]},
        { $set: { publicInvoiceId: newToken } }
      );
      order = await db.collection('orders').findOne({ id: orderId });
    }
    if (!order?.publicInvoiceId) {
      return json({ error: 'No se pudo preparar la verificación de la factura' }, 500);
    }

    const pdf = await PDFDocument.create();
    pdf.setTitle('Factura UBIK2YEMG');
    pdf.setSubject('Factura comercial y verificación pública');
    pdf.setCreator('UBIK2YEMG');

    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
    const pageSize = [595.28, 841.89];
    let currentPage = pdf.addPage(pageSize);
    let y = 790;

    const drawLine = (text, options = {}) => {
      if (y < 55) {
        currentPage = pdf.addPage(pageSize);
        y = 790;
      }
      currentPage.drawText(String(text ?? '').slice(0, 150), {
        x: options.x ?? 48,
        y,
        size: options.size ?? 10,
        font: options.bold ? bold : font,
        color: rgb(0.12, 0.16, 0.22),
        maxWidth: options.maxWidth ?? 495
      });
      y -= options.gap ?? 18;
    };

    drawLine('UBIK2YEMG', { size: 22, bold: true, gap: 30 });
    drawLine('FACTURA COMERCIAL', { size: 15, bold: true, gap: 25 });
    drawLine('Código UBIK2: ' + String(order.ubikCode || '—'));
    drawLine('Número de factura: ' + String(order.publicInvoiceId).toUpperCase());
    drawLine('Pedido: ' + String(order.id).slice(0, 80));
    drawLine('Negocio: ' + String(order.businessName || 'No indicado').slice(0, 120));
    drawLine('Fecha: ' + (order.createdAt || 'No indicada'));
    drawLine('Método de entrega: ' + String(order.deliveryMethod || 'No indicado'));
    const invoiceCurrency = String(order.currency || 'CUP').toUpperCase();
    const invoiceSubtotal = Number(order.subtotal ?? order.total ?? 0) || 0;
    const invoiceDeliveryFee = Number(order.deliveryFee ?? 0) || 0;
    const invoiceDeliveryFeeCUP = Number(order.deliveryFeeCUP ?? 0) || 0;

    drawLine('Subtotal de productos: ' + invoiceSubtotal.toFixed(2) + ' ' + invoiceCurrency);
    drawLine('Tarifa de entrega: ' + invoiceDeliveryFee.toFixed(2) + ' ' + invoiceCurrency);
    if (invoiceCurrency !== 'CUP' && invoiceDeliveryFeeCUP > 0) {
      drawLine('Equivalente de la entrega: ' + invoiceDeliveryFeeCUP.toFixed(2) + ' CUP');
    }
    drawLine('DATOS DEL DESTINATARIO', { size: 12, bold: true, gap: 23 });
    drawLine('Nombre: ' + String(order.shipping?.name || 'No indicado'));
    drawLine('Teléfono: ' + String(order.shipping?.phone || 'No indicado'));
    drawLine('Carnet/ID: ' + String(order.shipping?.recipientId || 'No indicado'));
    drawLine('Dirección: ' + String(order.shipping?.address || 'No indicada'));
    y -= 8;
    drawLine('PRODUCTOS', { size: 12, bold: true, gap: 23 });

    const items = Array.isArray(order.items) ? order.items : [];
    for (const item of items) {
      const name = String(item.name || item.productName || item.title || 'Producto').slice(0, 100);
      const qty = Number(item.quantity || item.qty || 1) || 1;
      const price = Number(item.price ?? item.unitPrice ?? 0) || 0;
      const lineTotal = Number(item.total ?? item.subtotal ?? item.lineTotal ?? (price * qty)) || 0;
      drawLine(name, { bold: true, gap: 15 });
      drawLine('  Cantidad: ' + qty + ' | Precio unitario: ' + price.toFixed(2) +
        ' | Importe: ' + lineTotal.toFixed(2), { size: 9, gap: 20 });
    }

    y -= 8;
    drawLine('Total: ' + (Number(order.total ?? order.subtotal ?? 0) || 0).toFixed(2) +
      ' ' + String(order.currency || 'CUP'), { size: 14, bold: true, gap: 25 });

    const invoicePaymentMethod = String(order.paymentMethod || '').toLowerCase();
    if (['transfermovil', 'enzona'].includes(invoicePaymentMethod)) {
      const savedLocalAmount = Number(order.localPaymentAmountCUP);
      const localAmount =
        Number.isFinite(savedLocalAmount) && savedLocalAmount > 0
          ? savedLocalAmount
          : invoiceCurrency === 'CUP' &&
            Number.isFinite(Number(order.total)) &&
            Number(order.total) > 0
            ? Number(order.total)
            : null;

      if (localAmount !== null) {
        const paymentLabel = invoicePaymentMethod === 'transfermovil'
          ? 'TRANSFERMÓVIL'
          : 'ENZONA';
        drawLine(
          'IMPORTE A TRANSFERIR POR ' + paymentLabel + ': ' +
          localAmount.toFixed(2) + ' CUP',
          { size: 13, bold: true, gap: 25 }
        );
      } else {
        drawLine(
          'IMPORTE A TRANSFERIR EN CUP: NO DISPONIBLE. Confirmar con soporte antes de pagar.',
          { size: 10, bold: true, gap: 25 }
        );
      }
    }

    const paymentStatus = String(order.paymentStatus || order.status || 'unknown');
    const statusLabels = {
      paid: 'PAGO CONFIRMADO',
      confirmed: 'PAGO CONFIRMADO',
      pending_payment: 'PENDIENTE DE PAGO',
      pending: 'PENDIENTE',
      failed: 'PAGO FALLIDO',
      cancelled: 'CANCELADO',
      refunded: 'REEMBOLSADO'
    };
    drawLine('Estado real del pago: ' + (statusLabels[paymentStatus] || paymentStatus));
    drawLine('Método de pago: ' + String(order.paymentMethod || 'No indicado'));
    const shippingStates = ['processing', 'shipped', 'delivered'];
    const shippingStatus = shippingStates.includes(order.shippingStatus)
      ? order.shippingStatus
      : (shippingStates.includes(order.status) ? order.status : 'pending');
    const shippingLabels = { pending: 'PENDIENTE', processing: 'EN PREPARACIÓN', shipped: 'ENVIADO', delivered: 'ENTREGADO' };
    drawLine('Estado de entrega: ' + (shippingLabels[shippingStatus] || shippingStatus));
    drawLine('La validez de esta factura no demuestra por sí sola que el pago esté confirmado.', {
      size: 9, gap: 16
    });

    const bytes = await pdf.save();
    return new NextResponse(Buffer.from(bytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'attachment; filename="factura-' +
          String(order.publicInvoiceId).slice(0, 8) + '.pdf"',
        'Cache-Control': 'private, no-store, max-age=0'
      }
    });
  }

  // GET /api/orders/:id/invoice - Get crypto invoice for order (buyer or admin)
  if (path[0] === 'orders' && path[1] && path[2] === 'invoice' && method === 'GET') {
    const { user, error } = await requireUser(request);
    if (error) return error;
    const orderId = path[1];
    const order = await db.collection('orders').findOne({ id: orderId });
    if (!order) return json({ error: 'Pedido no encontrado' }, 404);
    if (order.buyerId !== user.id && user.role !== 'admin') return json({ error: 'Sin permiso' }, 403);

    if (!order.cryptoInvoiceId) return json({ error: 'Este pedido no tiene factura crypto' }, 404);

    const invoice = await db.collection('crypto_invoices').findOne({ id: order.cryptoInvoiceId });
    if (!invoice) return json({ error: 'Factura no encontrada' }, 404);

    // Don't expose verification internals to buyer
    const { verification, ...invoiceOut } = invoice;
    return json({
      invoice: invoiceOut,
      serverNow: new Date().toISOString()
    });
  }

  // POST /api/orders/:id/invoice/submit-tx - Buyer submits txHash
  if (path[0] === 'orders' && path[1] && path[2] === 'invoice' && path[3] === 'submit-tx' && method === 'POST') {
    const { user, error } = await requireUser(request);
    if (error) return error;
    const orderId = path[1];

    const body = await request.json();
    const parsed = submitTxSchema.safeParse(body);
    if (!parsed.success) {
      return json({ error: 'Datos inválidos', details: parsed.error.flatten().fieldErrors }, 400);
    }
    const { txHash } = parsed.data;

    const order = await db.collection('orders').findOne({ id: orderId, buyerId: user.id });
    if (!order) return json({ error: 'Pedido no encontrado' }, 404);
    if (!order.cryptoInvoiceId) return json({ error: 'Este pedido no tiene factura crypto' }, 404);

    const invoice = await db.collection('crypto_invoices').findOne({ id: order.cryptoInvoiceId });
    if (!invoice) return json({ error: 'Factura no encontrada' }, 404);

    // Check status
    if (invoice.status === 'approved') return json({ error: 'Factura ya aprobada' }, 400);
    if (invoice.status === 'rejected') return json({ error: 'Factura rechazada' }, 400);
    // Si el vendedor agotó el producto después de crear el pedido pero antes
    // de que el comprador envíe el pago, invalidar la factura y liberar la reserva.
    const unavailableItems = await getUnavailableOrderItems(db, order);
    if (unavailableItems.length) {
      if (invoice.status === 'pending' && !invoice.txHash) {
        await cancelUnpaidOrderForUnavailableProducts(db, order, unavailableItems, user.id);
        return json({
          error: 'No puedes pagar este pedido: uno o varios productos se agotaron o dejaron de estar disponibles. El pedido fue cancelado y el stock reservado se liberó.',
          code: 'PRODUCT_UNAVAILABLE',
          unavailableProducts: unavailableItems,
        }, 409);
      }
      return json({
        error: 'Uno o varios productos del pedido ya no están disponibles. Como el pago pudo haberse enviado, el pedido requiere revisión del vendedor o soporte antes de continuar.',
        code: 'PRODUCT_UNAVAILABLE_PAYMENT_REVIEW',
        unavailableProducts: unavailableItems,
      }, 409);
    }

    if (new Date(invoice.expiresAt) < new Date() && !invoice.txHash) {
      const expiredAt = new Date().toISOString();
      const expiry = await db.collection('crypto_invoices').updateOne(
        {
          id: invoice.id,
          status: { $in: ['pending', 'submitted'] },
          txHash: null,
          expiresAt: { $lt: expiredAt }
        },
        { $set: { status: 'expired', updatedAt: expiredAt } }
      );

      if (expiry.modifiedCount === 1 && order.items) {
        for (const item of order.items) {
          await db.collection('products').updateOne(
            { id: item.productId },
            { $inc: { stock: item.quantity } }
          );
        }
      }

      return json({
        error: expiry.modifiedCount === 1
          ? 'Factura expirada'
          : 'La factura cambió de estado; recarga e inténtalo de nuevo'
      }, expiry.modifiedCount === 1 ? 400 : 409);
    }

    // Normalize txHash for uniqueness check
    const txHashNormalized = normalizeTxHash(txHash);

    // Check if txHash already used (global unique)
    const existingTx = await db.collection('crypto_invoices').findOne({ txHashNormalized });
    if (existingTx && existingTx.id !== invoice.id) {
      return json({ error: 'Este hash de transacción ya fue utilizado en otra factura' }, 400);
    }

    const now = new Date().toISOString();
    let submitted;
    try {
      submitted = await db.collection('crypto_invoices').updateOne(
        { id: invoice.id, status: { $in: ['pending', 'submitted'] }, expiresAt: { $gt: now } },
        { $set: { status: 'submitted', txHash, txHashNormalized, submittedAt: now, updatedAt: now } }
      );
    } catch (writeError) {
      if (writeError?.code === 11000) {
        return json({ error: 'Este hash de transacción ya fue utilizado en otra factura' }, 409);
      }
      throw writeError;
    }
    if (submitted.modifiedCount !== 1) {
      return json({ error: 'La factura expiró o cambió de estado. Actualiza la página.' }, 409);
    }

    // Update order status
    await db.collection('orders').updateOne(
      { id: orderId },
      { $set: { paymentStatus: 'pending_payment', status: 'pending_payment', updatedAt: now }, $push: { statusHistory: { status: 'pending_payment', at: now, by: user.id, notes: `TxHash enviado: ${txHash}` } } }
    );

    // Intentar verificar automáticamente la factura recién enviada.
    // Si el explorador/RPC falla temporalmente, el hash queda guardado
    // y la factura continúa pendiente para un nuevo intento.
    try {
      await verifyPendingInvoices(db, 1, invoice.id);
    } catch (verificationError) {
      console.error('[Crypto] Error en verificación automática:', verificationError?.message || verificationError);
    }

    const updatedInvoice = await db.collection('crypto_invoices').findOne({ id: invoice.id });
    const { verification, ...invOut } = updatedInvoice || {};
    const isApproved = updatedInvoice?.status === 'approved';

    return json({
      invoice: invOut,
      message: isApproved
        ? 'Transacción verificada y pago confirmado.'
        : 'Hash recibido. La transacción se comprobará de nuevo hasta alcanzar las confirmaciones requeridas.'
    });
  }

  // GET /api/admin/crypto-invoices - Admin list crypto invoices
  if (path[0] === 'admin' && path[1] === 'crypto-invoices' && method === 'GET') {
    const { user, error } = await requireAdmin(request);
    if (error) return error;

    const url = new URL(request.url);
    const status = url.searchParams.get('status');
    const businessId = url.searchParams.get('businessId');
    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');
    const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get('limit') || '50', 10)));
    const offset = Math.max(0, parseInt(url.searchParams.get('offset') || '0', 10));

    const filter = {};
    if (status) filter.status = status;
    if (businessId) filter.businessId = businessId;
    if (from || to) {
      filter.createdAt = {};
      if (from) filter.createdAt.$gte = from;
      if (to) filter.createdAt.$lte = to;
    }

    const [items, total] = await Promise.all([
      db.collection('crypto_invoices').find(filter).sort({ createdAt: -1 }).skip(offset).limit(limit).toArray(),
      db.collection('crypto_invoices').countDocuments(filter),
    ]);

    // Enrich with buyer/business info
    const buyerIds = [...new Set(items.map(i => i.buyerId))];
    const businessIds = [...new Set(items.map(i => i.businessId))];
    const [buyers, businesses] = await Promise.all([
      db.collection('users').find({ id: { $in: buyerIds } }, { projection: { id: 1, email: 1, name: 1 } }).toArray(),
      db.collection('businesses').find({ id: { $in: businessIds } }, { projection: { id: 1, name: 1 } }).toArray(),
    ]);
    const buyerMap = Object.fromEntries(buyers.map(b => [b.id, b]));
    const businessMap = Object.fromEntries(businesses.map(b => [b.id, b]));

    const enriched = items.map(inv => ({
      ...inv,
      buyer: buyerMap[inv.buyerId] || null,
      business: businessMap[inv.businessId] || null,
    }));

    return json({ invoices: enriched, total, limit, offset });
  }

  // POST /api/admin/crypto-invoices/:id/approve - Admin approves invoice
  if (path[0] === 'admin' && path[1] === 'crypto-invoices' && path[2] && path[3] === 'approve' && method === 'POST') {
    const { user, error } = await requireAdmin(request);
    if (error) return error;

    // El panel puede enviar un POST sin cuerpo. Aceptar JSON vacío,
    // pero rechazar un cuerpo JSON malformado.
    let body = {};
    const rawBody = await request.text();
    if (rawBody.trim()) {
      try {
        body = JSON.parse(rawBody);
      } catch {
        return json({ error: 'El cuerpo de la solicitud no contiene JSON válido' }, 400);
      }
    }

    const parsed = approveInvoiceSchema.safeParse(body);
    if (!parsed.success) {
      return json({ error: 'Datos inválidos', details: parsed.error.flatten().fieldErrors }, 400);
    }
    const { notes } = parsed.data;

    const invoice = await db.collection('crypto_invoices').findOne({ id: path[2] });
    if (!invoice) return json({ error: 'Factura no encontrada' }, 404);
    if (invoice.status === 'approved') return json({ error: 'Factura ya aprobada' }, 400);
    if (invoice.status === 'rejected') return json({ error: 'Factura rechazada, no se puede aprobar' }, 400);
    if (invoice.status !== 'submitted' || !invoice.txHash) {
      return json({ error: 'El comprador debe enviar el hash de la transacción antes de aprobar la factura' }, 409);
    }

    const order = await db.collection('orders').findOne({ id: invoice.orderId });
    if (!order) return json({ error: 'No se encontró el pedido asociado a la factura' }, 404);

    // Usar los mismos mínimos de confirmaciones que el verificador automático.
    const confirmationRequirements = {
      TRC20: 1,
      ERC20: 12,
      POLYGON: 20,
      BASE: 2,
      ARBITRUM: 20,
  BEP20: 15,
    };
    const requiredConfirmations = confirmationRequirements[invoice.network];
    if (!requiredConfirmations) {
      return json({ error: 'Red de pago no admitida para la verificación' }, 400);
    }

    // Verificar la transferencia real antes de aprobar.
    let verification;
    try {
      verification = await verifyCryptoInvoice(invoice);
    } catch (verificationError) {
      console.error('[Crypto] Error verificando factura:', verificationError?.message || verificationError);
      verification = {
        success: false,
        confirmations: 0,
        error: 'Error al consultar el verificador de blockchain',
        verifiedAt: new Date().toISOString(),
      };
    }

    const checkedAt = new Date().toISOString();
    const verificationUpdate = {
      ...(invoice.verification || {}),
      lastCheckedAt: checkedAt,
      confirmations: Number(verification.confirmations) || 0,
      txData: verification.txData || null,
      error: verification.success ? null : (verification.error || 'No se pudo verificar la transferencia'),
      requiredConfirmations,
      retryCount: (invoice.verification?.retryCount || 0) + 1,
    };

    // Guardar el resultado, pero mantener la factura sin aprobar si falla
    // la verificación o si todavía faltan confirmaciones.
    if (!verification.success || verification.confirmations < requiredConfirmations) {
      await db.collection('crypto_invoices').updateOne(
        { id: invoice.id, status: 'submitted', txHash: invoice.txHash },
        { $set: { verification: verificationUpdate, updatedAt: checkedAt } }
      );

      return json({
        error: verification.success
          ? `La transacción todavía no tiene las ${requiredConfirmations} confirmaciones requeridas`
          : 'No se pudo verificar el pago en la blockchain. La factura sigue pendiente de verificación.',
        status: 'submitted',
        confirmations: Number(verification.confirmations) || 0,
        requiredConfirmations,
      }, 409);
    }

    // Actualización atómica: si el verificador automático ya ganó la carrera,
    // esta operación no puede volver a aprobar la factura.
    const now = new Date().toISOString();
    const approval = await db.collection('crypto_invoices').updateOne(
      { id: invoice.id, status: 'submitted', txHash: invoice.txHash },
      {
        $set: {
          status: 'approved',
          approvedBy: user.id,
          approvedAt: now,
          confirmedAt: now,
          updatedAt: now,
          verification: {
            ...verificationUpdate,
            lastCheckedAt: verification.verifiedAt || now,
            error: null,
          },
        },
      }
    );

    if (approval.modifiedCount !== 1) {
      return json({
        error: 'La factura cambió de estado durante la verificación. Recarga para comprobar su estado actual.',
      }, 409);
    }

    // Marcar el pedido como pagado solo después de ganar la actualización
    // atómica de la factura. No duplicar el historial ni el correo.
    const orderUpdate = await db.collection('orders').updateOne(
      { id: order.id, paymentStatus: { $ne: 'paid' } },
      {
        $set: {
          paymentStatus: 'paid',
          status: 'paid',
          updatedAt: now,
          'paymentRef.txHash': invoice.txHash,
          'paymentRef.confirmedAt': now,
        },
        $push: {
          statusHistory: {
            status: 'paid',
            at: now,
            by: user.id,
            notes: notes || `Pago verificado en ${invoice.network} con ${verification.confirmations} confirmaciones`,
          },
        },
      }
    );

    if (orderUpdate.modifiedCount === 1) {
      await recordAffiliateCommission({ sourceType: 'marketplace', sourceId: order.id, order: { ...order, paymentStatus: 'paid', status: 'paid' } });
      sendOrderConfirmationEmail(
        order.buyerEmail,
        '',
        {
          ...order,
          paymentStatus: 'paid',
          status: 'paid',
          paymentRef: { txHash: invoice.txHash, confirmedAt: now },
        }
      ).catch(e => console.error('[Email] failed to send payment confirmed:', e?.message || e));
    }

    const updatedInvoice = await db.collection('crypto_invoices').findOne({ id: invoice.id });
    const { verification: _verification, ...invOut } = updatedInvoice;
    return json({
      invoice: invOut,
      message: 'Factura verificada y aprobada. Pedido actualizado.',
    });
  }

  // POST /api/admin/crypto-invoices/:id/reject - Admin rejects invoice
  if (path[0] === 'admin' && path[1] === 'crypto-invoices' && path[2] && path[3] === 'reject' && method === 'POST') {
    const { user, error } = await requireAdmin(request);
    if (error) return error;

    const body = await request.json();
    const parsed = rejectInvoiceSchema.safeParse(body);
    if (!parsed.success) {
      return json({ error: 'Datos inválidos', details: parsed.error.flatten().fieldErrors }, 400);
    }
    const { reason } = parsed.data;

    const invoice = await db.collection('crypto_invoices').findOne({ id: path[2] });
    if (!invoice) return json({ error: 'Factura no encontrada' }, 404);
    if (invoice.status === 'approved') return json({ error: 'Factura ya aprobada, no se puede rechazar' }, 400);
    if (invoice.status === 'rejected') return json({ error: 'Factura ya rechazada' }, 400);

    const now = new Date().toISOString();

    // Update invoice
    const rejection = await db.collection('crypto_invoices').updateOne(
      { id: invoice.id, status: { $in: ['pending', 'submitted'] } },
      { $set: { status: 'rejected', rejectedBy: user.id, rejectedAt: now, rejectReason: reason, updatedAt: now } }
    );
    if (rejection.modifiedCount !== 1) {
      return json({ error: 'La factura cambió de estado. Recarga e inténtalo de nuevo.' }, 409);
    }

    // Update order and RESTORE STOCK
    const order = await db.collection('orders').findOne({ id: invoice.orderId });
    if (order) {
      await db.collection('orders').updateOne(
        { id: order.id },
        { $set: { paymentStatus: 'payment_failed', status: 'payment_failed', updatedAt: now }, $push: { statusHistory: { status: 'payment_failed', at: now, by: user.id, notes: reason || 'Pago rechazado por administrador' } } }
      );

      // Restore stock
      for (const item of order.items) {
        await db.collection('products').updateOne(
          { id: item.productId },
          { $inc: { stock: item.quantity } }
        );
      }

      // Send failed email
      sendPaymentFailedEmail(order.buyerEmail, '', { ...order, paymentStatus: 'payment_failed' }, reason).catch(e => console.error('[Email] failed to send payment failed:', e?.message || e));
    }

    const updatedInvoice = await db.collection('crypto_invoices').findOne({ id: invoice.id });
    const { verification, ...invOut } = updatedInvoice;
    return json({ invoice: invOut, message: 'Factura rechazada. Stock restaurado.' });
  }

  // POST /api/admin/crypto-invoices/:id/retry-verification - Force re-check
  if (path[0] === 'admin' && path[1] === 'crypto-invoices' && path[2] && path[3] === 'retry-verification' && method === 'POST') {
    const { user, error } = await requireAdmin(request);
    if (error) return error;

    const invoice = await db.collection('crypto_invoices').findOne({ id: path[2] });
    if (!invoice) return json({ error: 'Factura no encontrada' }, 404);
    if (!['pending', 'submitted'].includes(invoice.status)) return json({ error: 'Solo facturas pendientes/enviadas pueden re-verificarse' }, 400);

    // verifyCryptoInvoice is already imported at top of file
    const verification = await verifyCryptoInvoice(invoice);

    const now = new Date().toISOString();
    const update = {
      $set: {
        'verification.lastCheckedAt': now,
        'verification.confirmations': verification.confirmations,
        'verification.txData': verification.txData || null,
        'verification.error': verification.error || null,
        'verification.retryCount': (invoice.verification?.retryCount || 0) + 1,
        updatedAt: now,
      },
    };

    await db.collection('crypto_invoices').updateOne({ id: invoice.id }, update);

    const updatedInvoice = await db.collection('crypto_invoices').findOne({ id: invoice.id });
    const { verification: v, ...invOut } = updatedInvoice;
    return json({ invoice: invOut, verification });
  }

  // POST /api/cron/crypto-verify - Verificación programada protegida por secreto
  if (path[0] === 'cron' && path[1] === 'crypto-verify' && method === 'POST') {
    const cronSecret = process.env.CRON_SECRET;
    const auth = request.headers.get('authorization') || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';

    if (!cronSecret || !token || token !== cronSecret) {
      return json({ error: 'No autorizado' }, 401);
    }

    const results = await verifyPendingInvoices(db, 50);
    return json({ results, message: `Verificadas ${results.length} facturas` });
  }

  // POST /api/admin/crypto-invoices/verify-pending - Batch verify all pending (for cron/scheduler)
  if (path[0] === 'admin' && path[1] === 'crypto-invoices' && path[2] === 'verify-pending' && method === 'POST') {
    const { user, error } = await requireAdmin(request);
    if (error) return error;

    // verifyPendingInvoices is already imported at top of file
    const results = await verifyPendingInvoices(db, 50);
    return json({ results, message: `Verificadas ${results.length} facturas` });
  }

  // ===== SEED =====
  if (path[0] === 'seed' && method === 'POST') {
    // El endpoint de inicialización requiere una sesión administrativa válida.
    const { error } = await requireAdmin(request);
    if (error) return error;

    // La inicialización solo debe continuar tras autenticar al administrador.
    const existing = await db.collection('products').countDocuments();
    // Solo inicializa los ajustes; la gestión de cuentas administrativas
    // debe realizarse mediante un procedimiento independiente y explícito.
    await getSettings(db);

    if (existing > 0) return json({ message: 'Ya hay datos cargados', count: existing });

    const businessesSeed = [
      { name: 'Sabores de La Habana', logo: 'https://images.unsplash.com/photo-1556909114-f6e7ad7d3136?w=200&q=80', description: 'Comida tradicional cubana hecha con amor', whatsapp: '+5355512345', location: 'La Habana, Cuba', instagram: '@sabores_habana' },
      { name: 'Artesanía Cubana Real', logo: 'https://images.unsplash.com/photo-1513519245088-0e12902e5a38?w=200&q=80', description: 'Piezas únicas hechas a mano por artesanos cubanos', whatsapp: '+5355567890', location: 'Trinidad, Cuba', instagram: '@artesania_cubana' },
      { name: 'Moda Tropical', logo: 'https://images.unsplash.com/photo-1485518882345-15568b007705?w=200&q=80', description: 'Ropa y accesorios tropicales con estilo caribeño', whatsapp: '+5355598765', location: 'Varadero, Cuba', instagram: '@moda_tropical' },
      { name: 'TecnoCuba', logo: 'https://images.unsplash.com/photo-1518770660439-4636190af475?w=200&q=80', description: 'Accesorios tecnológicos y reparación de equipos', whatsapp: '+5355543210', location: 'La Habana, Cuba', instagram: '@tecnocuba' },
      { name: 'Belleza Habanera', logo: 'https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?w=200&q=80', description: 'Productos de belleza y cuidado personal', whatsapp: '+5355511223', location: 'Cienfuegos, Cuba', instagram: '@belleza_habanera' },
    ].map((b) => ({ id: uuidv4(), userId: 'seed', ...b, createdAt: new Date().toISOString() }));

    await db.collection('businesses').insertMany(businessesSeed);

    const products = [
      // Sabores de La Habana - comida
      { biz: 0, name: 'Ropa Vieja Tradicional', price: 2500, image: 'https://images.unsplash.com/photo-1544025162-d76694265947?w=600&q=80', category: 'alimentos', description: 'Plato típico cubano con ternera deshebrada en salsa criolla', stock: 20, featured: true },
      { biz: 0, name: 'Moros y Cristianos', price: 1500, image: 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=600&q=80', category: 'alimentos', description: 'Arroz con frijoles negros, sabor de Cuba', stock: 30 },
      { biz: 0, name: 'Mojito Cubano', price: 1200, image: 'https://images.unsplash.com/photo-1551538827-9c037cb4f32a?w=600&q=80', category: 'alimentos', description: 'El mojito original, con hierbabuena fresca', stock: 100, featured: true },
      { biz: 0, name: 'Lechón Asado', price: 3600, image: 'https://images.unsplash.com/photo-1529692236671-f1f6cf9683ba?w=600&q=80', category: 'alimentos', description: 'Lechón asado al estilo cubano para 4 personas', stock: 5 },
      // Artesanía
      { biz: 1, name: 'Sombrero de Yarey', price: 7500, image: 'https://images.unsplash.com/photo-1521369909029-2afed882baee?w=600&q=80', category: 'otros', description: 'Sombrero tejido a mano con yarey natural', stock: 15, featured: true },
      { biz: 1, name: 'Bolso de Henequén', price: 10500, image: 'https://images.unsplash.com/photo-1591561954557-26941169b49e?w=600&q=80', category: 'otros', description: 'Bolso artesanal hecho con fibra de henequén', stock: 10 },
      { biz: 1, name: 'Tabaco Cubano (Caja)', price: 24000, image: 'https://images.unsplash.com/photo-1574870111867-089730e5a72b?w=600&q=80', category: 'otros', description: 'Caja de 10 puros premium cubanos', stock: 8 },
      // Moda
      { biz: 2, name: 'Guayabera Clásica', price: 13500, image: 'https://images.unsplash.com/photo-1602810318383-e386cc2a3ccf?w=600&q=80', category: 'ropa', description: 'Guayabera de lino, ideal para cualquier ocasión', stock: 25, featured: true },
      { biz: 2, name: 'Vestido Tropical', price: 11400, image: 'https://images.unsplash.com/photo-1496747611176-843222e1e57c?w=600&q=80', category: 'ropa', description: 'Vestido fresco con estampado caribeño', stock: 18 },
      { biz: 2, name: 'Sandalias de Cuero', price: 8400, image: 'https://images.unsplash.com/photo-1603487742131-4160ec999306?w=600&q=80', category: 'ropa', description: 'Sandalias hechas a mano en cuero genuino', stock: 22 },
      // Tecnología
      { biz: 3, name: 'Cargador Inalámbrico', price: 6600, image: 'https://images.unsplash.com/photo-1583394838336-acd977736f90?w=600&q=80', category: 'tecnologia', description: 'Cargador rápido 15W compatible con todos los móviles', stock: 40 },
      { biz: 3, name: 'Auriculares Bluetooth', price: 10500, image: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=600&q=80', category: 'tecnologia', description: 'Sonido envolvente, batería 24h', stock: 30, featured: true },
      { biz: 3, name: 'Reparación de Móviles', price: 4500, image: 'https://images.unsplash.com/photo-1512054502232-10a0a035d672?w=600&q=80', category: 'servicios', description: 'Servicio profesional de reparación', stock: 99 },
      // Belleza
      { biz: 4, name: 'Aceite de Coco Natural', price: 3600, image: 'https://images.unsplash.com/photo-1608571423902-eed4a5ad8108?w=600&q=80', category: 'higiene', description: 'Aceite 100% natural para piel y cabello', stock: 50 },
      { biz: 4, name: 'Jabón Artesanal', price: 1500, image: 'https://images.unsplash.com/photo-1556228720-195a672e8a03?w=600&q=80', category: 'higiene', description: 'Jabón natural con miel y leche de cabra', stock: 80 },
      { biz: 4, name: 'Mascarilla Facial', price: 2400, image: 'https://images.unsplash.com/photo-1556228453-efd6c1ff04f6?w=600&q=80', category: 'higiene', description: 'Mascarilla hidratante con aloe y vitamina E', stock: 60, featured: true },
    ].map((p) => ({
      id: uuidv4(),
      businessId: businessesSeed[p.biz].id,
      name: p.name,
      price: p.price,
      currency: 'CUP',
      description: p.description,
      category: p.category,
      stock: p.stock,
      image: p.image,
      available: true,
      featured: !!p.featured,
      createdAt: new Date().toISOString(),
    }));

    await db.collection('products').insertMany(products);
    return json({ message: 'Datos cargados', businesses: businessesSeed.length, products: products.length });
  }

  // ===== SETTINGS (public) =====
  if (path[0] === 'settings' && method === 'GET') {
    const s = await getSettings(db);
    return jsonCached({
      usdcWallet: s.usdcWallet,
      usdcNetwork: s.usdcNetwork,
      transfermovilNumber: s.transfermovilNumber,
      transfermovilName: s.transfermovilName,
      premiumPriceUSD: s.premiumPriceUSD,
      premiumPriceCUP: s.premiumPriceCUP || 0,
      usdRate: Number.isFinite(Number(s.usdRate)) && Number(s.usdRate) > 0
        ? Number(s.usdRate)
        : 120,
      plansEnabled: s.plansEnabled !== false,
      contactPhone: s.contactPhone || '+5359195051',
      contactEmail: s.contactEmail || 'UBIK2YEMG@gmail.com',
      facebookUrl: s.facebookUrl || 'https://www.facebook.com/profile.php?id=61590279593760',
    }, 200, 300);
  }

  // ===== REPORTS (anti-spam) =====
  if (path[0] === 'reports' && method === 'POST') {
    const body = await request.json();
    const { productId, businessId, reason, details } = body || {};
    if (!productId && !businessId) return json({ error: 'productId o businessId requerido' }, 400);
    if (!reason) return json({ error: 'Motivo requerido' }, 400);
    const tok = getUserFromToken(request);
    const report = {
      id: uuidv4(),
      productId: productId || null,
      businessId: businessId || null,
      reason,
      details: (details || '').slice(0, 1000),
      reportedBy: tok?.id || 'anonymous',
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    await db.collection('reports').insertOne(report);
    return json({ ok: true, message: 'Reporte enviado, gracias por tu colaboración.' });
  }

  // ===== BUSCO Y OFREZCO MODERATION (admin only) =====
  if (path[0] === 'admin' && path[1] === 'busco') {
    const { user, error } = await requireAdmin(request);
    if (error) return error;

    if (path[2] === 'publications' && method === 'GET') {
      const status = url.searchParams.get('status') || 'active';
      const allowedStatuses = ['active', 'closed', 'hidden', 'removed'];
      if (!allowedStatuses.includes(status) && status !== 'all') return json({ error: 'Filtro de estado inválido.' }, 400);
      const filter = status === 'all' ? {} : { status };
      const publications = await db.collection('busco_publications')
        .find(filter, { projection: { _id: 0 } })
        .sort({ createdAt: -1 }).limit(200).toArray();
      return json({ publications });
    }

    if (path[2] === 'publications' && path[3] && method === 'PUT') {
      let body;
      try { body = await request.json(); } catch { return json({ error: 'JSON inválido.' }, 400); }
      if (!['active', 'hidden', 'removed'].includes(body?.status)) return json({ error: 'Estado de moderación inválido.' }, 400);
      const moderationNote = String(body?.moderationNote || '').trim().slice(0, 1000);
      const result = await db.collection('busco_publications').updateOne(
        { id: path[3] },
        { $set: { status: body.status, moderationNote, moderatedAt: new Date().toISOString(), moderatedBy: user.id, updatedAt: new Date().toISOString() } }
      );
      if (!result.matchedCount) return json({ error: 'Publicación no encontrada.' }, 404);
      return json({ ok: true, status: body.status });
    }

    if (path[2] === 'reports' && method === 'GET') {
      const status = url.searchParams.get('status') || 'pending';
      if (!BUSCO_REPORT_STATUSES.includes(status) && status !== 'all') return json({ error: 'Filtro de estado de denuncia inválido.' }, 400);
      const filter = status === 'all' ? {} : { status };
      const reports = await db.collection('busco_reports').find(filter, { projection: { _id: 0 } })
        .sort({ createdAt: -1 }).limit(200).toArray();
      return json({ reports });
    }

    if (path[2] === 'reports' && path[3] && method === 'PUT') {
      let body;
      try { body = await request.json(); } catch { return json({ error: 'JSON inválido.' }, 400); }
      if (!['reviewed', 'dismissed', 'action_taken'].includes(body?.status)) return json({ error: 'Estado de denuncia inválido.' }, 400);
      const result = await db.collection('busco_reports').updateOne(
        { id: path[3] },
        { $set: { status: body.status, notes: String(body?.notes || '').trim().slice(0, 1000), resolvedAt: new Date().toISOString(), resolvedBy: user.id } }
      );
      if (!result.matchedCount) return json({ error: 'Denuncia no encontrada.' }, 404);
      return json({ ok: true, status: body.status });
    }

    return json({ error: 'Ruta de moderación no encontrada.' }, 404);
  }

  // ===== UBIK2 MONETIZATION ADMIN ROUTES (before legacy admin router) =====
  if (path[0] === 'admin' && path[1] === 'monetization') {
    const { user, error } = await requireAdmin(request);
    if (error) return error;

    if (path[2] === 'settings' && method === 'GET') {
      return json({ rates: await getAffiliateRates(), features: await getMonetizationFeatures() });
    }

    if (path[2] === 'settings' && method === 'PUT') {
      const body = await request.json();
      const now = new Date().toISOString();
      const updateSet = { updatedAt: now, updatedBy: user.id };
      if (body.rates || ['marketplaceBps', 'advertisingBps', 'brandCampaignBps'].some((key) => body[key] !== undefined)) {
        try { updateSet.rates = normalizeAffiliateRates(body.rates || body); }
        catch (error) { return json({ error: error.message || 'Tarifas inválidas.' }, 400); }
      }
      if (body.features !== undefined) {
        if (!body.features || typeof body.features !== 'object' || Array.isArray(body.features)) return json({ error: 'Configuración de monetización inválida.' }, 400);
        const allowed = Object.keys(DEFAULT_MONETIZATION_FEATURES);
        if (Object.keys(body.features).some((key) => !allowed.includes(key)) || Object.values(body.features).some((value) => typeof value !== 'boolean')) return json({ error: 'Las opciones de monetización deben ser booleanas.' }, 400);
        updateSet.features = { ...(await getMonetizationFeatures()), ...body.features };
      }
      if (Object.keys(updateSet).length <= 2) return json({ error: 'No hay cambios para guardar.' }, 400);
      await db.collection('monetization_settings').updateOne({ _id: 'affiliate_program' }, { $set: updateSet, $setOnInsert: { createdAt: now } }, { upsert: true });
      return json({ ok: true, rates: await getAffiliateRates(), features: await getMonetizationFeatures() });
    }

    if (path[2] === 'review' && method === 'GET') {
      const [advertisers, payments, campaigns, payouts, brandCampaigns, commissions, affiliateProfiles] = await Promise.all([
        db.collection('advertisers').find({ status: 'pending_review' }, { projection: { _id: 0 } }).sort({ createdAt: 1 }).limit(100).toArray(),
        db.collection('monetization_payments').find({ status: 'pending_review' }, { projection: { _id: 0 } }).sort({ createdAt: 1 }).limit(100).toArray(),
        db.collection('ad_campaigns').find({ status: 'pending_review' }, { projection: { _id: 0 } }).sort({ createdAt: 1 }).limit(100).toArray(),
        db.collection('affiliate_payouts').find({ status: { $in: ['pending_review', 'approved'] } }, { projection: { _id: 0 } }).sort({ createdAt: 1 }).limit(100).toArray(),
        db.collection('brand_campaigns').find({ status: 'pending_review' }, { projection: { _id: 0 } }).sort({ createdAt: 1 }).limit(100).toArray(),
        db.collection('affiliate_commissions').find({ status: 'pending' }, { projection: { _id: 0 } }).sort({ createdAt: 1 }).limit(100).toArray(),
        db.collection('affiliate_profiles').find({}, { projection: { _id: 0 } }).sort({ createdAt: -1 }).limit(500).toArray(),
      ]);
      const affiliateUsers = affiliateProfiles.length
        ? await db.collection('users').find(
          { id: { $in: affiliateProfiles.map((profile) => profile.userId) } },
          { projection: { _id: 0, id: 1, email: 1, name: 1 } }
        ).toArray()
        : [];
      const affiliateUserById = new Map(affiliateUsers.map((affiliateUser) => [affiliateUser.id, affiliateUser]));
      const affiliates = affiliateProfiles.map((profile) => ({
        ...profile,
        email: affiliateUserById.get(profile.userId)?.email || '',
        name: affiliateUserById.get(profile.userId)?.name || '',
      }));
      return json({ advertisers, payments, campaigns, payouts, brandCampaigns, commissions, affiliateProfiles: affiliates });
    }

    if (path[2] === 'advertisers' && path[3] && method === 'PUT') {
      const body = await request.json();
      if (!['approved', 'rejected'].includes(body.status)) return json({ error: 'Estado de anunciante inválido.' }, 400);
      const result = await db.collection('advertisers').updateOne(
        { id: path[3], status: 'pending_review' },
        { $set: { status: body.status, reviewedBy: user.id, reviewedAt: new Date().toISOString(), adminNote: String(body.note || '').slice(0, 500), updatedAt: new Date().toISOString() } }
      );
      if (!result.modifiedCount) return json({ error: 'Anunciante no encontrado o ya revisado.' }, 409);
      return json({ ok: true, status: body.status });
    }

    if (path[2] === 'payments' && path[3] && method === 'PUT') {
      const body = await request.json();
      if (!['verified', 'rejected'].includes(body.status)) return json({ error: 'Estado de pago inválido.' }, 400);
      const payment = await db.collection('monetization_payments').findOne({ id: path[3] });
      if (!payment || payment.status !== 'pending_review') return json({ error: 'Pago no encontrado o ya revisado.' }, 409);
      const now = new Date().toISOString();
      const result = await db.collection('monetization_payments').updateOne(
        { id: payment.id, status: 'pending_review' },
        { $set: { status: body.status, reviewedBy: user.id, reviewedAt: now, adminNote: String(body.note || '').slice(0, 500) } }
      );
      if (!result.modifiedCount) return json({ error: 'El pago fue actualizado por otra operación.' }, 409);
      let campaign;
      if (payment.campaignType === 'brand') {
        await db.collection('brand_campaigns').updateOne({ id: payment.campaignId }, { $set: { paymentStatus: body.status, status: body.status === 'verified' ? 'pending_review' : 'draft', updatedAt: now } });
        campaign = await db.collection('brand_campaigns').findOne({ id: payment.campaignId });
      } else {
        await db.collection('ad_campaigns').updateOne({ id: payment.campaignId }, { $set: { paymentStatus: body.status, status: body.status === 'verified' ? 'pending_review' : 'draft', updatedAt: now } });
        campaign = await db.collection('ad_campaigns').findOne({ id: payment.campaignId });
      }
      if (body.status === 'verified' && campaign?.affiliateAttribution?.affiliateUserId) {
        await recordAffiliateCommission({ sourceType: payment.campaignType === 'brand' ? 'brand_campaign' : 'advertising', sourceId: payment.campaignId, campaign, payment });
      }
      return json({ ok: true, status: body.status });
    }

    if (path[2] === 'campaigns' && path[3] && method === 'PUT') {
      const body = await request.json();
      if (!['active', 'rejected', 'paused'].includes(body.status)) return json({ error: 'Estado de campaña inválido.' }, 400);
      const campaign = await db.collection('ad_campaigns').findOne({ id: path[3] });
      if (!campaign) return json({ error: 'Campaña no encontrada.' }, 404);
      if (body.status === 'active' && campaign.paymentStatus !== 'verified') return json({ error: 'No se puede activar una campaña sin pago verificado.' }, 409);
      const now = new Date().toISOString();
      await db.collection('ad_campaigns').updateOne({ id: campaign.id }, { $set: { status: body.status, reviewedBy: user.id, reviewedAt: now, updatedAt: now, adminNote: String(body.note || '').slice(0, 500) } });
      return json({ ok: true, status: body.status });
    }

    if (path[2] === 'brand-campaigns' && path[3] && method === 'PUT') {
      const body = await request.json();
      if (!['active', 'rejected', 'paused'].includes(body.status)) return json({ error: 'Estado de campaña de marca inválido.' }, 400);
      const campaign = await db.collection('brand_campaigns').findOne({ id: path[3] });
      if (!campaign) return json({ error: 'Campaña no encontrada.' }, 404);
      if (body.status === 'active' && campaign.paymentStatus !== 'verified') return json({ error: 'No se puede activar una campaña de marca sin pago verificado.' }, 409);
      const now = new Date().toISOString();
      await db.collection('brand_campaigns').updateOne({ id: campaign.id }, { $set: { status: body.status, reviewedBy: user.id, reviewedAt: now, adminNote: String(body.note || '').slice(0, 500), updatedAt: now } });
      return json({ ok: true, status: body.status });
    }


    if (path[2] === 'orders' && path[3] && path[4] === 'commission' && method === 'POST') {
      const order = await db.collection('orders').findOne({ id: path[3] });
      if (!order) return json({ error: 'Pedido no encontrado.' }, 404);
      if (order.paymentStatus !== 'paid' || order.status === 'cancelled') return json({ error: 'Solo se pueden atribuir comisiones a pedidos pagados y no cancelados.' }, 409);
      if (!order.affiliateAttribution?.affiliateUserId) return json({ error: 'El pedido no tiene atribución de afiliado.' }, 409);
      const existing = await db.collection('affiliate_commissions').findOne({ orderId: order.id });
      if (existing) return json({ error: 'Este pedido ya tiene una comisión registrada.' }, 409);
      const commission = await recordAffiliateCommission({ sourceType: 'marketplace', sourceId: order.id, order });
      if (!commission) return json({ error: 'No se pudo crear la comisión con la tarifa vigente.' }, 409);
      const latestOrder = await db.collection('orders').findOne({ id: order.id }, { projection: { status: 1, paymentStatus: 1 } });
      if (!latestOrder || latestOrder.paymentStatus !== 'paid' || latestOrder.status === 'cancelled') {
        await db.collection('affiliate_commissions').updateOne(
          { id: commission.id, status: 'pending' },
          { $set: { status: 'reversed', reversedAt: new Date().toISOString(), reversalReason: 'order_not_eligible' } }
        );
        return json({ error: 'El pedido dejó de ser elegible; la comisión fue revertida.' }, 409);
      }
      return json({ commission: { ...commission, _id: undefined } }, 201);
    }

    if (path[2] === 'brand-campaigns' && path[3] && method === 'PUT') {
      const body = await request.json();
      if (!['active', 'rejected', 'paused'].includes(body.status)) return json({ error: 'Estado de campaña de marca inválido.' }, 400);
      const campaign = await db.collection('brand_campaigns').findOne({ id: path[3] });
      if (!campaign) return json({ error: 'Campaña de marca no encontrada.' }, 404);
      if (body.status === 'active' && campaign.paymentStatus !== 'verified') return json({ error: 'No se puede activar una campaña de marca sin pago verificado.' }, 409);
      const now = new Date().toISOString();
      await db.collection('brand_campaigns').updateOne({ id: campaign.id }, { $set: { status: body.status, reviewedBy: user.id, reviewedAt: now, adminNote: String(body.note || '').slice(0, 500), updatedAt: now } });
      return json({ ok: true, status: body.status });
    }

    if (path[2] === 'commissions' && path[3] && method === 'PUT') {
      const body = await request.json();
      if (!['approved', 'rejected'].includes(body.status)) return json({ error: 'Estado de comisión inválido.' }, 400);
      const commission = await db.collection('affiliate_commissions').findOne({ id: path[3], status: 'pending' });
      if (!commission) return json({ error: 'Comisión no encontrada o ya revisada.' }, 409);
      let sourceIsEligible = false;
      if (commission.sourceType === 'marketplace' || !commission.sourceType) {
        const order = await db.collection('orders').findOne({ id: commission.orderId || commission.sourceId }, { projection: { status: 1, paymentStatus: 1 } });
        sourceIsEligible = !!order && order.paymentStatus === 'paid' && order.status !== 'cancelled';
      } else {
        const collection = commission.sourceType === 'advertising' ? 'ad_campaigns' : 'brand_campaigns';
        const campaign = await db.collection(collection).findOne({ id: commission.sourceId }, { projection: { paymentStatus: 1 } });
        const verifiedPayment = campaign && await db.collection('monetization_payments').findOne({ campaignId: commission.sourceId, status: 'verified' }, { projection: { id: 1 } });
        sourceIsEligible = !!campaign && campaign.paymentStatus === 'verified' && !!verifiedPayment;
      }
      const finalStatus = body.status === 'approved' && !sourceIsEligible ? 'reversed' : body.status;
      const updated = await db.collection('affiliate_commissions').updateOne(
        { id: commission.id, status: 'pending' },
        { $set: {
          status: finalStatus,
          reviewedBy: user.id,
          reviewedAt: new Date().toISOString(),
          adminNote: !sourceIsEligible ? 'Comisión no aprobada: la operación de origen ya no es elegible.' : String(body.note || '').slice(0, 500),
          ...(finalStatus === 'reversed' ? { reversedAt: new Date().toISOString(), reversalReason: 'source_not_eligible' } : {}),
        } }
      );
      if (!updated.modifiedCount) return json({ error: 'La comisión fue actualizada por otra operación.' }, 409);
      if (finalStatus === 'reversed') return json({ ok: true, status: finalStatus, warning: 'La operación de origen no permite aprobar esta comisión.' }, 409);
      return json({ ok: true, status: finalStatus });
    }

    if (path[2] === 'payouts' && path[3] && method === 'PUT') {
      if (process.env.ENABLE_AFFILIATE_PAYOUTS !== 'true') return json({ error: 'Los retiros de afiliados aún no están habilitados en producción.' }, 503);
      const body = await request.json();
      if (!['approved', 'rejected', 'paid'].includes(body.status)) return json({ error: 'Estado de retiro inválido.' }, 400);
      const payout = await db.collection('affiliate_payouts').findOne({ id: path[3] });
      const allowedTransition = payout && (
        (payout.status === 'pending_review' && ['approved', 'rejected'].includes(body.status)) ||
        (payout.status === 'approved' && body.status === 'paid')
      );
      if (!allowedTransition) return json({ error: 'Retiro no encontrado o transición no permitida.' }, 409);
      if (body.status === 'approved' || body.status === 'paid') {
        const [commissions, otherPayouts] = await Promise.all([
          db.collection('affiliate_commissions').find({ userId: payout.userId, currency: payout.currency, status: 'approved' }, { projection: { userId: 1, currency: 1, status: 1, amount: 1 } }).toArray(),
          db.collection('affiliate_payouts').find({
            userId: payout.userId,
            currency: payout.currency,
            id: { $ne: payout.id },
            status: { $in: ['pending_review', 'approved', 'paid'] },
          }, { projection: { userId: 1, currency: 1, status: 1, amount: 1 } }).toArray(),
        ]);
        if (!canSettleAffiliatePayout(commissions, [...otherPayouts, payout], payout)) {
          return json({ error: 'No se puede aprobar este retiro: el saldo de comisiones aprobadas cambió o fue revertido.' }, 409);
        }
      }
      const result = await db.collection('affiliate_payouts').updateOne(
        { id: payout.id, status: payout.status },
        { $set: { status: body.status, reviewedBy: user.id, reviewedAt: new Date().toISOString(), adminNote: String(body.note || '').slice(0, 500) } }
      );
      if (!result.modifiedCount) return json({ error: 'El retiro fue actualizado por otra operación.' }, 409);
      return json({ ok: true, status: body.status });
    }

    return json({ error: 'Ruta administrativa de monetización no encontrada.' }, 404);
  }

  // ===== ADMIN =====
  if (path[0] === 'admin') {
    const { user, error } = await requireAdmin(request);
    if (error) return error;

    // GET /api/admin/sms-gateway/devices
    if (path[1] === 'sms-gateway' && path[2] === 'devices' &&
        method === 'GET' && path.length === 3) {
      await ensureSmsGatewayIndexes(db);

      const rows = await db.collection('sms_gateway_devices')
        .find({}, {
          projection: {
            _id: 0,
            id: 1,
            businessId: 1,
            deviceName: 1,
            enabledProviders: 1,
            status: 1,
            activatedAt: 1,
            lastSeenAt: 1,
            revokedAt: 1,
          },
        })
        .sort({ activatedAt: -1 })
        .limit(500)
        .toArray();

      const businessIds = [...new Set(rows.map((item) => item.businessId).filter(Boolean))];
      const businesses = await db.collection('businesses')
        .find(
          { id: { $in: businessIds } },
          { projection: { _id: 0, id: 1, name: 1, userId: 1 } }
        )
        .toArray();

      const businessMap = Object.fromEntries(
        businesses.map((item) => [item.id, {
          id: item.id,
          name: item.name || 'Negocio sin nombre',
          ownerId: item.userId || null,
        }])
      );

      const ownerIds = [...new Set(businesses.map((item) => item.userId).filter(Boolean))];
      const owners = await db.collection('users')
        .find(
          { id: { $in: ownerIds } },
          { projection: { _id: 0, id: 1, email: 1 } }
        )
        .toArray();

      const ownerMap = Object.fromEntries(
        owners.map((item) => [item.id, { id: item.id, email: item.email || null }])
      );

      return json({
        devices: rows.map((item) => ({
          ...item,
          business: businessMap[item.businessId] || null,
          owner: ownerMap[businessMap[item.businessId]?.ownerId] || null,
        })),
      });
    }

    // DELETE /api/admin/sms-gateway/devices/:id
    if (path[1] === 'sms-gateway' && path[2] === 'devices' &&
        path[3] && method === 'DELETE' && path.length === 4) {
      await ensureSmsGatewayIndexes(db);

      const devices = db.collection('sms_gateway_devices');
      const device = await devices.findOne({ id: path[3] });
      if (!device) return json({ error: 'Dispositivo no encontrado.' }, 404);

      const now = new Date().toISOString();

      if (device.status === 'active') {
        await devices.updateOne(
          { id: device.id, status: 'active' },
          {
            $set: {
              status: 'revoked',
              revokedAt: now,
              revokedBy: user.id,
            },
            $unset: { tokenHash: '' },
          }
        );
      }

      await db.collection('sms_gateway_activation_codes').updateMany(
        { businessId: device.businessId, status: 'active' },
        { $set: { status: 'revoked', revokedAt: now } }
      );

      return json({ ok: true, status: 'revoked' });
    }

    if (path[1] === 'privy' && path[2] === 'status' && method === 'GET') {
      try {
        const result = await checkPrivyConnection();
        return json({ ok: true, ...result });
      } catch (e) {
        console.error('[Privy] Status check failed:', e?.message || e);
        return json({
          ok: false,
          error: 'No se pudo comprobar la conexión de Privy. Revisa la configuración del servidor.'
        }, 503);
      }
    }

    if (path[1] === 'stats' && method === 'GET') {
      const [products, businesses, users, pendingPayments, approvedPayments] = await Promise.all([
        db.collection('products').countDocuments(),
        db.collection('businesses').countDocuments(),
        db.collection('users').countDocuments(),
        db.collection('payments').countDocuments({ status: 'pending' }),
        db.collection('payments').countDocuments({ status: 'approved' }),
      ]);
      return json({ products, businesses, users, pendingPayments, approvedPayments });
    }

    if (path[1] === 'settings' && method === 'GET') {
      const s = await getSettings(db);
      return json({ settings: s });
    }
    if (path[1] === 'settings' && method === 'PUT') {
      const body = await request.json();
      const parsed = settingsSchema.safeParse(body);
      if (!parsed.success) {
        return json({ error: 'Datos inválidos', details: parsed.error.flatten().fieldErrors }, 400);
      }
      const update = { ...parsed.data, updatedAt: new Date().toISOString() };
      // Coerce numeric prices (already handled by schema, but ensure)
      if ('premiumPriceUSD' in update) update.premiumPriceUSD = Number(update.premiumPriceUSD) || 0;
      if ('premiumPriceCUP' in update) update.premiumPriceCUP = Number(update.premiumPriceCUP) || 0;
      await db.collection('settings').updateOne({ id: 'global' }, { $set: update }, { upsert: true });
      const s = await db.collection('settings').findOne({ id: 'global' });
      return json({ settings: s });
    }

    if (path[1] === 'reports' && method === 'GET') {
      const status = url.searchParams.get('status');
      const filter = status ? { status } : {};
      const items = await db.collection('reports').find(filter).sort({ createdAt: -1 }).limit(200).toArray();
      return json({ reports: items });
    }

    if (path[1] === 'reports' && path[2] && method === 'PUT') {
      const body = await request.json();
      const update = {};
      if (body.status) update.status = body.status;
      if (body.notes) update.notes = body.notes;
      update.resolvedAt = new Date().toISOString();
      update.resolvedBy = user.id;
      await db.collection('reports').updateOne({ id: path[2] }, { $set: update });
      return json({ ok: true });
    }

    if (path[1] === 'payments' && method === 'GET') {
      const status = url.searchParams.get('status');
      const filter = status ? { status } : {};
      const items = await db.collection('payments').find(filter).sort({ createdAt: -1 }).limit(100).toArray();
      const uids = [...new Set(items.map((p) => p.userId))];
      const users = await db
        .collection('users')
        .find({ id: { $in: uids } }, { projection: { id: 1, email: 1, plan: 1 } })
        .toArray();
      const businesses = await db
        .collection('businesses')
        .find(
          { id: { $in: items.map((p) => p.businessId) } },
          { projection: { id: 1, name: 1 } }
        )
        .toArray();
      const um = Object.fromEntries(users.map((u) => [u.id, { id: u.id, email: u.email, plan: u.plan }]));
      const bm = Object.fromEntries(businesses.map((b) => [b.id, { id: b.id, name: b.name }]));
      const enriched = items.map((p) => ({ ...p, user: um[p.userId] || null, business: bm[p.businessId] || null }));
      return json({ payments: enriched });
    }

    if (path[1] === 'payments' && path[2] && path[3] === 'approve' && method === 'POST') {
      const pay = await db.collection('payments').findOne({ id: path[2] });
      if (!pay) return json({ error: 'Pago no encontrado' }, 404);
      const expires = new Date();
      expires.setMonth(expires.getMonth() + 1);
      await db.collection('payments').updateOne(
        { id: path[2] },
        { $set: { status: 'approved', approvedAt: new Date().toISOString(), approvedBy: user.id } }
      );
      await db.collection('users').updateOne(
        { id: pay.userId },
        { $set: { plan: pay.plan, planExpiresAt: expires.toISOString() } }
      );
      return json({ ok: true, message: 'Pago aprobado y plan activado' });
    }

    if (path[1] === 'payments' && path[2] && path[3] === 'reject' && method === 'POST') {
      const body = await request.json().catch(() => ({}));
      await db.collection('payments').updateOne(
        { id: path[2] },
        { $set: { status: 'rejected', rejectedAt: new Date().toISOString(), rejectedBy: user.id, rejectReason: body.reason || '' } }
      );
      return json({ ok: true, message: 'Pago rechazado' });
    }

    if (path[1] === 'users' && method === 'GET') {
      const users = await db
        .collection('users')
        .find({}, { projection: { password: 0 } })
        .sort({ createdAt: -1 })
        .limit(200)
        .toArray();
      const bizs = await db
        .collection('businesses')
        .find(
          { id: { $in: users.map((u) => u.businessId).filter(Boolean) } },
          {
            projection: {
              _id: 0,
              id: 1, name: 1, logo: 1, description: 1,
              whatsapp: 1, telegram: 1, sms: 1, location: 1,
              instagram: 1, facebook: 1, messenger: 1,
              businessType: 1, country: 1, province: 1, municipality: 1,
              address: 1, openingHours: 1, closingHours: 1,
              showContactsPublicly: 1, sellingApproved: 1,
              transfermovilEnabled: 1, transfermovilNumber: 1,
              transfermovilName: 1, transfermovilAccount: 1,
              transfermovilContactPhone: 1, transfermovilVerificationPhone: 1,
              enzonaEnabled: 1, enzonaRecipient: 1, enzonaCardNumber: 1, enzonaPhone: 1,
              cryptoEnabled: 1, deliveryFeeCUP: 1, taxPercent: 1,
              commissionRateBps: 1, verified: 1, verifiedAt: 1,
              verifiedBy: 1, deliveryEnabled: 1
            }
          }
        )
        .toArray();
      const bm = Object.fromEntries(bizs.map((b) => [b.id, b]));
      return json({ users: users.map((u) => ({ ...u, business: bm[u.businessId] || null })) });
    }

    if (path[1] === 'users' && path[2] && method === 'PUT') {
      const body = await request.json();
      const allowed = ['plan', 'role', 'suspended'];
      const update = {};
      for (const k of allowed) if (k in body) update[k] = body[k];
      if (update.plan === 'premium') {
        const expires = new Date();
        expires.setMonth(expires.getMonth() + 1);
        update.planExpiresAt = expires.toISOString();
      }
      await db.collection('users').updateOne({ id: path[2] }, { $set: update });
      const u = await db.collection('users').findOne({ id: path[2] });
      const { password, ...userOut } = u || {};
      return json({ user: userOut });
    }

    if (path[1] === 'users' && path[2] && method === 'DELETE') {
      const target = await db.collection('users').findOne({ id: path[2] });
      if (!target) return json({ error: 'Usuario no encontrado' }, 404);
      if (target.role === 'admin' && target.id !== user.id) {
        // Allow deleting other admins? safer to allow but warn. Keep simple: allow.
      }
      // Cascade delete: products → business → payments → user
      if (target.businessId) {
        await db.collection('products').deleteMany({ businessId: target.businessId });
        await db.collection('businesses').deleteOne({ id: target.businessId });
      }
      await db.collection('payments').deleteMany({ userId: target.id });
      await db.collection('reports').deleteMany({ reportedBy: target.id });
      await db.collection('users').deleteOne({ id: target.id });
      return json({ ok: true, message: 'Usuario y datos relacionados eliminados' });
    }

    if (path[1] === 'businesses' && path[2] && method === 'PUT') {
      const body = await request.json();
      const existing = await db.collection('businesses').findOne({ id: path[2] });
      if (!existing) return json({ error: 'Negocio no encontrado' }, 404);

      const allowed = [
        'name', 'logo', 'description', 'whatsapp', 'telegram', 'sms',
        'location', 'instagram', 'facebook', 'messenger',
        'businessType', 'country', 'province', 'municipality', 'address',
        'openingHours', 'closingHours', 'showContactsPublicly', 'sellingApproved',
        'transfermovilEnabled', 'transfermovilNumber', 'transfermovilName',
        'transfermovilAccount', 'transfermovilContactPhone', 'transfermovilVerificationPhone',
        'enzonaEnabled', 'enzonaRecipient', 'enzonaCardNumber', 'enzonaPhone',
        'cryptoEnabled', 'deliveryFeeCUP', 'taxPercent'
      ];
      const update = {};
      for (const k of allowed) if (k in body) update[k] = body[k];

      // Validar la configuración de pagos antes de guardar.
      for (const key of [
        'transfermovilEnabled', 'enzonaEnabled', 'cryptoEnabled',
        'sellingApproved', 'showContactsPublicly'
      ]) {
        if (key in body && typeof body[key] !== 'boolean') {
          return json({ error: `El campo ${key} debe ser verdadero o falso.` }, 400);
        }
      }

      const businessTextLimits = {
        messenger: 300, businessType: 50, country: 80,
        province: 100, municipality: 100, address: 300,
        openingHours: 50, closingHours: 50
      };

      for (const [key, maxLength] of Object.entries(businessTextLimits)) {
        if (!(key in body)) continue;
        if (typeof body[key] !== 'string' || body[key].length > maxLength) {
          return json({ error: `El campo ${key} no es válido o supera ${maxLength} caracteres.` }, 400);
        }
        update[key] = body[key].trim();
      }

      if ('taxPercent' in body) {
        const rate = Number(body.taxPercent);
        if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
          return json({ error: 'El impuesto general debe estar entre 0 y 100%.' }, 400);
        }
        update.taxPercent = Math.round((rate + Number.EPSILON) * 100) / 100;
      }

      if ('deliveryFeeCUP' in body) {
        const fee = Number(body.deliveryFeeCUP);
        if (!Number.isFinite(fee) || fee < 0 || fee > 1000000) {
          return json({ error: 'El costo de entrega debe estar entre 0 y 1 000 000 CUP.' }, 400);
        }
        update.deliveryFeeCUP = fee;
      }

      const paymentTextLimits = {
        transfermovilNumber: 40,
        transfermovilName: 100,
        transfermovilAccount: 60,
        transfermovilContactPhone: 30,
        transfermovilVerificationPhone: 30,
        enzonaRecipient: 150,
        enzonaCardNumber: 60,
        enzonaPhone: 30,
      };

      for (const [key, maxLength] of Object.entries(paymentTextLimits)) {
        if (!(key in body)) continue;

        if (typeof body[key] !== 'string') {
          return json({ error: `El campo ${key} debe ser texto.` }, 400);
        }

        const value = body[key].trim();

        if (value.length > maxLength) {
          return json({ error: `El campo ${key} supera la longitud permitida.` }, 400);
        }

        if (value && value.length < 3) {
          return json({ error: `El campo ${key} es demasiado corto.` }, 400);
        }

        update[key] = value;
      }

      if (update.transfermovilEnabled === true &&
          !String(update.transfermovilNumber ?? '').trim() &&
          !String(existing.transfermovilNumber ?? '').trim()) {
        return json({ error: 'Introduce el número receptor antes de habilitar Transfermóvil.' }, 400);
      }

      if (update.transfermovilEnabled === true &&
          !String(update.transfermovilName ?? existing.transfermovilName ?? '').trim()) {
        return json({ error: 'Introduce el nombre del titular antes de habilitar Transfermóvil.' }, 400);
      }

      if (update.transfermovilEnabled === true &&
          !String(update.transfermovilContactPhone ?? existing.transfermovilContactPhone ?? '').trim()) {
        return json({ error: 'Introduce el móvil de contacto antes de habilitar Transfermóvil.' }, 400);
      }

      if (update.transfermovilEnabled === true) {
        const verificationPhone = String(
          update.transfermovilVerificationPhone ?? existing.transfermovilVerificationPhone ?? ''
        ).trim();
        if (!verificationPhone) {
          return json({ error: 'Introduce el móvil receptor que recibirá los SMS de Transfermóvil antes de habilitarlo.' }, 400);
        }
        update.transfermovilVerificationPhone = verificationPhone;
      }

      const mergedAdminPayment = { ...existing, ...update };
      if (mergedAdminPayment.transfermovilEnabled === true &&
          mergedAdminPayment.enzonaEnabled === true) {
        const transferPhone = String(mergedAdminPayment.transfermovilVerificationPhone || '').replace(/\D/g, '');
        const enzonaPhone = String(mergedAdminPayment.enzonaPhone || '').replace(/\D/g, '');
        if (!transferPhone || !enzonaPhone || transferPhone !== enzonaPhone) {
          return json({ error: 'Transfermóvil y EnZona deben usar el mismo móvil físico para la APK.' }, 400);
        }
      }

      if (update.enzonaEnabled === true) {
        if (!String(update.enzonaRecipient ?? existing.enzonaRecipient ?? '').trim()) {
          return json({ error: 'Introduce el destinatario antes de habilitar EnZona.' }, 400);
        }
        if (!String(update.enzonaCardNumber ?? existing.enzonaCardNumber ?? '').trim()) {
          return json({ error: 'Introduce la tarjeta receptora antes de habilitar EnZona.' }, 400);
        }
        if (!String(update.enzonaPhone ?? existing.enzonaPhone ?? '').trim()) {
          return json({ error: 'Introduce el móvil receptor antes de habilitar EnZona.' }, 400);
        }
      }

      if ('commissionRateBps' in body) {
        if (!Number.isInteger(body.commissionRateBps) || body.commissionRateBps < 0 || body.commissionRateBps > 3000) {
          return json({ error: 'La comisión debe ser un entero entre 0 y 3000 puntos básicos (0 % a 30 %).' }, 400);
        }
        update.commissionRateBps = body.commissionRateBps;
      }

      if ('verified' in body) {
        if (typeof body.verified !== 'boolean') {
          return json({ error: 'El estado de verificación debe ser verdadero o falso.' }, 400);
        }
        update.verified = body.verified;
        update.verifiedAt = body.verified ? new Date().toISOString() : null;
        update.verifiedBy = body.verified ? user.id : null;

        if (!body.verified) {
          update.deliveryEnabled = false;
        }
      }

      if ('deliveryEnabled' in body) {
        if (typeof body.deliveryEnabled !== 'boolean') {
          return json({ error: 'El estado de entregas debe ser verdadero o falso.' }, 400);
        }
        const effectiveVerified = update.verified ?? (existing.verified === true);
        if (body.deliveryEnabled && !effectiveVerified) {
          return json({ error: 'Primero debes verificar el negocio para autorizar las entregas.' }, 400);
        }
        update.deliveryEnabled = body.deliveryEnabled;
      }

      if (Object.keys(update).length === 0) {
        return json({ error: 'No hay cambios válidos para guardar' }, 400);
      }

      await db.collection('businesses').updateOne({ id: path[2] }, { $set: update });
      const updated = await db.collection('businesses').findOne({ id: path[2] });
      return json({ business: updated });
    }

    if (path[1] === 'businesses' && path[2] && method === 'DELETE') {
      // Delete business + its products. User account remains as buyer.
      const biz = await db.collection('businesses').findOne({ id: path[2] });
      if (!biz) return json({ error: 'Negocio no encontrado' }, 404);
      await db.collection('products').deleteMany({ businessId: path[2] });
      await db.collection('businesses').deleteOne({ id: path[2] });
      // Convert owner back to buyer
      await db.collection('users').updateOne(
        { id: biz.userId },
        { $set: { businessId: null, accountType: 'buyer', plan: 'free' } }
      );
      return json({ ok: true, message: 'Negocio eliminado, usuario convertido a comprador' });
    }

    if (path[1] === 'products' && method === 'GET') {
      const items = await db.collection('products').find({}).sort({ createdAt: -1 }).limit(200).toArray();
      const bizIds = [...new Set(items.map((p) => p.businessId))];
      const bizs = await db
        .collection('businesses')
        .find({ id: { $in: bizIds } }, { projection: { id: 1, name: 1 } })
        .limit(200)
        .toArray();
      const bm = Object.fromEntries(bizs.map((b) => [b.id, b]));
      return json({ products: items.map((p) => ({ ...p, business: bm[p.businessId] || null })) });
    }

    if (path[1] === 'products' && path[2] && method === 'GET') {
      const product = await db.collection('products').findOne({
        id: path[2],
      });

      if (!product) {
        return json({ error: 'Producto no encontrado' }, 404);
      }

      const business = product.businessId
        ? await db.collection('businesses').findOne(
            { id: product.businessId },
            {
              projection: {
                id: 1,
                name: 1,
                logo: 1,
                location: 1,
                whatsapp: 1,
                telegram: 1,
                sms: 1,
                instagram: 1,
                facebook: 1,
              },
            }
          )
        : null;

      return json({
        product: { ...product, business },
      });
    }

    if (path[1] === 'products' && path[2] && method === 'DELETE') {
      await db.collection('products').deleteOne({ id: path[2] });
      return json({ ok: true });
    }
  }

  // ===== REVIEWS / RATINGS =====
  if (path[0] === 'reviews') {
    if (method === 'POST') {
      const { user, error } = await requireUser(request);
      if (error) return error;
      const body = await request.json();
      const { productId, businessId, rating, comment } = body || {};
      if (!productId && !businessId) return json({ error: 'productId o businessId requerido' }, 400);
      const r = Number(rating);
      if (!r || r < 1 || r > 5) return json({ error: 'Rating debe ser 1-5' }, 400);
      // Prevent duplicate review by same user for same target
      const existing = await db.collection('reviews').findOne({
        userId: user.id,
        ...(productId ? { productId } : { businessId }),
      });
      const data = {
        rating: r,
        comment: (comment || '').slice(0, 500),
        updatedAt: new Date().toISOString(),
      };
      if (existing) {
        await db.collection('reviews').updateOne({ id: existing.id }, { $set: data });
        return json({ review: { ...existing, ...data }, message: 'Reseña actualizada' });
      }
      const review = {
        id: uuidv4(),
        productId: productId || null,
        businessId: businessId || null,
        userId: user.id,
        userName: user.name || user.email.split('@')[0],
        ...data,
        status: 'visible',
        createdAt: new Date().toISOString(),
      };
      await db.collection('reviews').insertOne(review);
      return json({ review, message: 'Reseña publicada' });
    }
    if (method === 'GET') {
      const productId = url.searchParams.get('productId');
      const businessId = url.searchParams.get('businessId');
      const filter = { status: 'visible' };
      if (productId) filter.productId = productId;
      else if (businessId) filter.businessId = businessId;
      else return json({ error: 'productId o businessId requerido' }, 400);
      const items = await db.collection('reviews').find(filter).sort({ createdAt: -1 }).limit(100).toArray();
      const avg = items.length ? items.reduce((s, r) => s + r.rating, 0) / items.length : 0;
      return json({ reviews: items, average: Math.round(avg * 10) / 10, count: items.length });
    }
  }

  // ===== ADMIN REVIEWS =====
  if (path[0] === 'admin' && path[1] === 'reviews' && method === 'GET') {
    const { user, error } = await requireAdmin(request);
    if (error) return error;
    const items = await db.collection('reviews').find({}).sort({ createdAt: -1 }).limit(200).toArray();
    return json({ reviews: items });
  }
  if (path[0] === 'admin' && path[1] === 'reviews' && path[2] && method === 'DELETE') {
    const { error } = await requireAdmin(request);
    if (error) return error;
    await db.collection('reviews').deleteOne({ id: path[2] });
    return json({ ok: true });
  }


  // ===== CARRIER APPLICATIONS =====

  // GET /api/carriers/me - Estado de la solicitud del usuario autenticado
  if (path[0] === 'carriers' && path[1] === 'me' && method === 'GET' && path.length === 2) {
    const { user, error } = await requireUser(request);
    if (error) return error;

    const carrier = await db.collection('carriers').findOne(
      { userId: user.id },
      { projection: { _id: 0, userId: 0 } }
    );

    const allowedProfileFields = [
      'applicationNumber',
      'status',
      'reviewNotes',
      'identityNumber',
      'fullName',
      'phone',
      'addressProvince',
      'addressMunicipality',
      'addressLocality',
      'addressStreet',
      'addressReference',
      'vehicleType',
      'vehiclePlate',
      'transportMode',
      'experience',
      'availability',
      'coverageAreas',
      'province',
      'municipalities',
    ];

    const safeCarrier = carrier
      ? Object.fromEntries(
          allowedProfileFields
            .filter(field => Object.prototype.hasOwnProperty.call(carrier, field))
            .map(field => [field, carrier[field]])
        )
      : null;

    return json({ carrier: safeCarrier });
  }


  // GET /api/carriers/services - Servicios disponibles y asignados.
  if (
    path[0] === 'carriers' &&
    path[1] === 'services' &&
    method === 'GET' &&
    path.length === 2
  ) {
    const { user, error } = await requireUser(request);
    if (error) return error;

    const carrier = await db.collection('carriers').findOne({
      userId: user.id,
      status: 'approved',
    });

    if (!carrier) {
      return json({ error: 'Necesitas tener autorización como transportista.' }, 403);
    }

    const areas = Array.isArray(carrier.coverageAreas) && carrier.coverageAreas.length
      ? carrier.coverageAreas
      : [{
          province: carrier.province,
          municipalities: carrier.municipalities || [],
        }];

    const covers = (province, municipality) =>
      areas.some(area =>
        area.province === province &&
        Array.isArray(area.municipalities) &&
        area.municipalities.includes(municipality)
      );

    const supportsRoute = routeType => {
      if (routeType === 'local') return true;
      if (routeType === 'provincial') {
        return ['provincial', 'interprovincial'].includes(carrier.transportMode);
      }
      if (routeType === 'interprovincial') {
        return carrier.transportMode === 'interprovincial';
      }
      return false;
    };

    const orders = db.collection('orders');

    const requestedOrders = await orders.find({
      'carrierService.status': 'requested',
      'carrierService.carrierId': { $exists: false },
      'carrierService.declinedCarrierIds': { $ne: carrier.id },
      $and: [{
        $or: [
          { paymentStatus: 'paid' },
          { status: 'paid', paymentStatus: { $exists: false } },
          { status: 'paid', paymentStatus: null },
          { status: 'paid', paymentStatus: '' },
        ],
      }],
    }, {
      projection: {
        _id: 0,
        id: 1,
        publicInvoiceId: 1,
        ubikCode: 1,
        businessId: 1,
        businessName: 1,
        items: 1,
        totalCUP: 1,
        total: 1,
        createdAt: 1,
        carrierService: 1,
      },
    }).sort({ 'carrierService.requestedAt': 1 }).limit(100).toArray();

    const availableServices = requestedOrders
      .filter(order => {
        const service = order.carrierService;
        if (!service?.origin || !service?.destination) return false;

        return (
          covers(service.origin.province, service.origin.municipality) &&
          covers(service.destination.province, service.destination.municipality) &&
          supportsRoute(service.routeType)
        );
      })
      .map(order => ({
        orderId: order.id,
        publicInvoiceId: order.publicInvoiceId || order.id,
        ubikCode: order.ubikCode || null,
        businessId: order.businessId,
        businessName: order.businessName || '',
        items: (order.items || []).map(item => ({
          name: item.name || item.productName || '',
          quantity: item.quantity || 1,
        })),
        totalCUP: order.totalCUP ?? order.total ?? null,
        requestedAt: order.carrierService.requestedAt,
        routeType: order.carrierService.routeType,
        origin: {
          province: order.carrierService.origin.province,
          municipality: order.carrierService.origin.municipality,
        },
        destination: {
          province: order.carrierService.destination.province,
          municipality: order.carrierService.destination.municipality,
        },
      }));

    const assignedOrders = await orders.find({
      'carrierService.carrierUserId': user.id,
      'carrierService.status': { $in: ['accepted', 'picked_up', 'delivered'] },
    }, {
      projection: {
        _id: 0,
        id: 1,
        publicInvoiceId: 1,
        ubikCode: 1,
        items: 1,
        totalCUP: 1,
        total: 1,
        createdAt: 1,
        shipping: 1,
        shippingName: 1,
        shippingPhone: 1,
        shippingAddress: 1,
        shippingNotes: 1,
        carrierService: 1,
      },
    }).sort({ 'carrierService.acceptedAt': -1 }).limit(100).toArray();

    const assignedServices = assignedOrders.map(order => {
      const service = order.carrierService || {};
      const shipping = order.shipping || {};

      return {
        orderId: order.id,
        publicInvoiceId: order.publicInvoiceId || order.id,
        ubikCode: order.ubikCode || null,
        status: service.status,
        routeType: service.routeType,
        acceptedAt: service.acceptedAt || null,
        pickedUpAt: service.pickedUpAt || null,
        deliveredAt: service.deliveredAt || null,
        origin: {
          province: service.origin?.province || '',
          municipality: service.origin?.municipality || '',
          address: service.origin?.address || '',
        },
        recipient: {
          name: shipping.name || order.shippingName || '',
          phone: shipping.phone || order.shippingPhone || '',
          address: shipping.address || order.shippingAddress || '',
          province: shipping.province || '',
          municipality: shipping.municipality || '',
          notes: order.shippingNotes || shipping.notes || '',
        },
        items: (order.items || []).map(item => ({
          name: item.name || item.productName || '',
          quantity: item.quantity || 1,
        })),
        totalCUP: order.totalCUP ?? order.total ?? null,
        createdAt: order.createdAt || null,
      };
    });

    return json({ availableServices, assignedServices });
  }

  // POST /api/carriers/orders/:id/respond - Aceptar o rechazar.
  if (
    path[0] === 'carriers' &&
    path[1] === 'orders' &&
    path[2] &&
    path[3] === 'respond' &&
    path.length === 4 &&
    method === 'POST'
  ) {
    const { user, error } = await requireUser(request);
    if (error) return error;

    const carrier = await db.collection('carriers').findOne({
      userId: user.id,
      status: 'approved',
    });

    if (!carrier) {
      return json({ error: 'No tienes autorización como transportista.' }, 403);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: 'Solicitud inválida.' }, 400);
    }

    if (!['accepted', 'rejected'].includes(body?.action)) {
      return json({ error: 'Acción inválida.' }, 400);
    }

    const orders = db.collection('orders');
    const now = new Date().toISOString();

    // Revalidar el servicio y la cobertura en el servidor.
    const candidate = await orders.findOne({
      id: path[2],
      'carrierService.status': 'requested',
      'carrierService.carrierId': { $exists: false },
      'carrierService.declinedCarrierIds': { $ne: carrier.id },
    });

    if (!candidate) {
      return json({ error: 'El servicio ya no está disponible.' }, 409);
    }

    const effectivePaymentStatus =
      candidate.paymentStatus ||
      (candidate.status === 'paid' ? 'paid' : null);

    const effectiveDeliveryMethod =
      candidate.deliveryMethod ||
      candidate.shipping?.deliveryMethod ||
      'pickup';

    if (effectivePaymentStatus !== 'paid' ||
        effectiveDeliveryMethod !== 'delivery') {
      return json({ error: 'El pedido no cumple los requisitos de transporte.' }, 409);
    }

    const areas = Array.isArray(carrier.coverageAreas) && carrier.coverageAreas.length
      ? carrier.coverageAreas
      : [{
          province: carrier.province,
          municipalities: carrier.municipalities || [],
        }];

    const covers = (province, municipality) =>
      areas.some(area =>
        area.province === province &&
        Array.isArray(area.municipalities) &&
        area.municipalities.includes(municipality)
      );

    const service = candidate.carrierService || {};
    const origin = service.origin || {};
    const destination = service.destination || {};

    const supportsRoute =
      service.routeType === 'local' ||
      (service.routeType === 'provincial' &&
        ['provincial', 'interprovincial'].includes(carrier.transportMode)) ||
      (service.routeType === 'interprovincial' &&
        carrier.transportMode === 'interprovincial');

    if (
      !covers(origin.province, origin.municipality) ||
      !covers(destination.province, destination.municipality) ||
      !supportsRoute
    ) {
      return json({ error: 'Este servicio está fuera de tu cobertura o modalidad autorizada.' }, 403);
    }

    const filter = {
      id: path[2],
      'carrierService.status': 'requested',
      'carrierService.carrierId': { $exists: false },
      'carrierService.declinedCarrierIds': { $ne: carrier.id },
      $and: [
        {
          $or: [
            { paymentStatus: 'paid' },
            { status: 'paid', paymentStatus: { $exists: false } },
            { status: 'paid', paymentStatus: null },
            { status: 'paid', paymentStatus: '' },
          ],
        },
        {
          $or: [
            { deliveryMethod: 'delivery' },
            { 'shipping.deliveryMethod': 'delivery' },
          ],
        },
      ],
    };

    if (body.action === 'rejected') {
      const result = await orders.updateOne(filter, {
        $addToSet: { 'carrierService.declinedCarrierIds': carrier.id },
        $set: { updatedAt: now },
      });

      if (result.modifiedCount !== 1) {
        return json({ error: 'El servicio ya no está disponible.' }, 409);
      }

      return json({ ok: true, status: 'rejected' });
    }

    const result = await orders.updateOne(filter, {
      $set: {
        'carrierService.status': 'accepted',
        'carrierService.carrierId': carrier.id,
        'carrierService.carrierUserId': user.id,
        'carrierService.carrierName': carrier.fullName || '',
        'carrierService.acceptedAt': now,
        'carrierService.acceptedBy': user.id,
        updatedAt: now,
      },
      $push: {
        statusHistory: {
          status: 'carrier_accepted',
          at: now,
          by: user.id,
        },
      },
    });

    if (result.modifiedCount !== 1) {
      return json({
        error: 'Otro transportista aceptó el servicio o el pedido dejó de estar disponible.',
      }, 409);
    }

    return json({ ok: true, status: 'accepted' });
  }

  // POST /api/carriers/orders/:id/pickup - Confirmar recogida.
  if (
    path[0] === 'carriers' &&
    path[1] === 'orders' &&
    path[2] &&
    path[3] === 'pickup' &&
    path.length === 4 &&
    method === 'POST'
  ) {
    const { user, error } = await requireUser(request);
    if (error) return error;

    const carrier = await db.collection('carriers').findOne({
      userId: user.id,
      status: 'approved',
    });

    if (!carrier) {
      return json({ error: 'No tienes autorización como transportista.' }, 403);
    }

    const now = new Date().toISOString();
    const result = await db.collection('orders').updateOne({
      id: path[2],
      'carrierService.carrierId': carrier.id,
      'carrierService.carrierUserId': user.id,
      'carrierService.status': 'accepted',
      $and: [
        {
          $or: [
            { paymentStatus: 'paid' },
            { status: 'paid', paymentStatus: { $exists: false } },
            { status: 'paid', paymentStatus: null },
            { status: 'paid', paymentStatus: '' },
          ],
        },
        {
          $or: [
            { deliveryMethod: 'delivery' },
            { 'shipping.deliveryMethod': 'delivery' },
          ],
        },
      ],
    }, {
      $set: {
        'carrierService.status': 'picked_up',
        'carrierService.pickedUpAt': now,
        shippingStatus: 'shipped',
        updatedAt: now,
      },
      $push: {
        statusHistory: {
          status: 'carrier_picked_up',
          at: now,
          by: user.id,
        },
      },
    });

    if (result.modifiedCount !== 1) {
      return json({ error: 'No se pudo confirmar la recogida. Comprueba el estado del servicio.' }, 409);
    }

    return json({ ok: true, status: 'picked_up', pickedUpAt: now });
  }

  // POST /api/carriers/orders/:id/deliver - Confirmar entrega.
  if (
    path[0] === 'carriers' &&
    path[1] === 'orders' &&
    path[2] &&
    path[3] === 'deliver' &&
    path.length === 4 &&
    method === 'POST'
  ) {
    const { user, error } = await requireUser(request);
    if (error) return error;

    const carrier = await db.collection('carriers').findOne({
      userId: user.id,
      status: 'approved',
    });

    if (!carrier) {
      return json({ error: 'No tienes autorización como transportista.' }, 403);
    }

    const now = new Date().toISOString();
    const result = await db.collection('orders').updateOne({
      id: path[2],
      'carrierService.carrierId': carrier.id,
      'carrierService.carrierUserId': user.id,
      'carrierService.status': 'picked_up',
      $and: [
        {
          $or: [
            { paymentStatus: 'paid' },
            { status: 'paid', paymentStatus: { $exists: false } },
            { status: 'paid', paymentStatus: null },
            { status: 'paid', paymentStatus: '' },
          ],
        },
        {
          $or: [
            { deliveryMethod: 'delivery' },
            { 'shipping.deliveryMethod': 'delivery' },
          ],
        },
      ],
    }, {
      $set: {
        'carrierService.status': 'delivered',
        'carrierService.deliveredAt': now,
        shippingStatus: 'delivered',
        status: 'delivered',
        updatedAt: now,
      },
      $push: {
        statusHistory: {
          status: 'carrier_delivered',
          at: now,
          by: user.id,
        },
      },
    });

    if (result.modifiedCount !== 1) {
      return json({ error: 'No se pudo confirmar la entrega. Comprueba el estado del servicio.' }, 409);
    }

    return json({
      ok: true,
      status: 'delivered',
      deliveredAt: now,
      message: 'Entrega registrada. El comprador aún debe confirmar la recepción.',
    });
  }

  // POST /api/carriers/apply - Solicitud de inscripción
  if (path[0] === 'carriers' && path[1] === 'apply' && method === 'POST' && path.length === 2) {
    const { user, error } = await requireUser(request);
    if (error) return error;

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: 'Solicitud inválida' }, 400);
    }

    const parsed = carrierApplicationSchema.safeParse(body);
    if (!parsed.success) {
      return json({
        error: 'Revisa los datos del formulario',
        details: parsed.error.flatten().fieldErrors,
      }, 400);
    }

    const coverageAreas = parsed.data.coverageAreas?.length
      ? parsed.data.coverageAreas
      : [{
          province: parsed.data.province,
          municipalities: parsed.data.municipalities,
        }];

    const seenProvinces = new Set();
    for (const area of coverageAreas) {
      if (!Array.isArray(area.municipalities) ||
          !area.municipalities.length ||
          seenProvinces.has(area.province) ||
          area.municipalities.some(
            municipality => !isValidCubanLocation(area.province, municipality)
          ) ||
          new Set(area.municipalities).size !== area.municipalities.length) {
        return json({
          error: 'La cobertura contiene provincias o municipios inválidos o repetidos.',
        }, 400);
      }
      seenProvinces.add(area.province);
    }

    const carriers = db.collection('carriers');
    const existing = await carriers.findOne({ userId: user.id });

    if (existing && existing.status !== 'rejected') {
      return json({
        error: existing.status === 'pending'
          ? 'Tu solicitud está pendiente de revisión.'
          : 'Ya tienes una inscripción registrada. Consulta su estado.',
        carrier: {
          status: existing.status || 'unknown',
          reviewNotes: existing.reviewNotes || '',
        },
      }, 409);
    }

    const now = new Date().toISOString();
    const applicationNumber = existing?.applicationNumber ||
      await generateCarrierApplicationNumber(db);

    const application = {
      ...parsed.data,
      coverageAreas,
      province: coverageAreas[0].province,
      municipalities: coverageAreas[0].municipalities,
      applicationNumber,
      userId: user.id,
      userEmail: user.email || '',
      status: 'pending',
      reviewNotes: '',
      submittedAt: now,
      updatedAt: now,
    };

    if (existing) {
      const retryResult = await carriers.updateOne(
        { userId: user.id, status: 'rejected' },
        { $set: application, $unset: { reviewedAt: '', reviewedBy: '' } }
      );

      if (retryResult.matchedCount !== 1) {
        return json({
          error: 'El estado de tu solicitud cambió. Actualiza la página y vuelve a consultar.',
        }, 409);
      }
    } else {
      await carriers.insertOne({
        id: uuidv4(),
        ...application,
      });
    }

    return json({
      ok: true,
      message: 'Solicitud enviada. La administración debe revisarla antes de autorizarte.',
      status: 'pending',
      applicationNumber,
    }, 201);
  }

  // GET /api/admin/carriers - Lista de solicitudes para administración
  if (path[0] === 'admin' && path[1] === 'carriers' && method === 'GET' && path.length === 2) {
    const { error } = await requireAdmin(request);
    if (error) return error;

    const params = new URL(request.url).searchParams;
    const requestedStatus = params.get('status');
    const allowedStatuses = ['pending', 'approved', 'active', 'rejected', 'suspended'];
    const filter = {};

    if (requestedStatus && allowedStatuses.includes(requestedStatus)) {
      filter.status = requestedStatus;
    }

    const carriers = await db.collection('carriers')
      .find(filter, { projection: { _id: 0, userId: 0 } })
      .sort({ submittedAt: -1 })
      .limit(100)
      .toArray();

    return json({ carriers });
  }

  // PUT /api/admin/carriers/:id - Revisión administrativa
  if (path[0] === 'admin' && path[1] === 'carriers' && path[2] && method === 'PUT' && path.length === 3) {
    const { user, error } = await requireAdmin(request);
    if (error) return error;

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: 'Solicitud inválida' }, 400);
    }

    const parsed = carrierReviewSchema.safeParse(body);
    if (!parsed.success) {
      return json({
        error: 'Datos de revisión inválidos',
        details: parsed.error.flatten().fieldErrors,
      }, 400);
    }

    const carriers = db.collection('carriers');
    const carrier = await carriers.findOne({ id: path[2] });

    if (!carrier) {
      return json({ error: 'Solicitud de transportista no encontrada' }, 404);
    }

    const now = new Date().toISOString();

    await carriers.updateOne(
      { id: path[2] },
      {
        $set: {
          status: parsed.data.status,
          reviewNotes: parsed.data.reviewNotes,
          reviewedAt: now,
          reviewedBy: user.id,
          updatedAt: now,
        },
      }
    );

    return json({
      ok: true,
      message: 'Revisión guardada',
      status: parsed.data.status,
    });
  }


  // ===== UBIK2 MONETIZATION: advertiser profiles, ads, and affiliates =====
  // Manual payment verification is intentional: campaigns never activate from client claims.
  if (path[0] === 'advertisers' && method === 'POST') {
    const { user, error } = await requireUser(request);
    if (error) return error;
    if (!(await getMonetizationFeatures()).advertisingEnabled) return json({ error: 'El registro de anunciantes está temporalmente desactivado.' }, 403);
    const body = await request.json();
    const name = String(body.name || '').trim().slice(0, 120);
    const kind = body.kind === 'external_brand' ? 'external_brand' : 'marketplace_business';
    const contactEmail = String(body.contactEmail || user.email || '').trim().slice(0, 160);
    if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) return json({ error: 'Nombre y correo de contacto válidos son obligatorios.' }, 400);
    const existing = await db.collection('advertisers').findOne({ ownerUserId: user.id });
    const advertiser = { id: existing?.id || uuidv4(), ownerUserId: user.id, name, kind, contactEmail, contactPhone: String(body.contactPhone || '').trim().slice(0, 40), website: String(body.website || '').trim().slice(0, 300), status: existing?.status || 'pending_review', createdAt: existing?.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString() };
    await db.collection('advertisers').updateOne({ ownerUserId: user.id }, { $set: advertiser }, { upsert: true });
    return json({ advertiser });
  }

  if (path[0] === 'advertisers' && method === 'GET') {
    const { user, error } = await requireUser(request);
    if (error) return error;
    const advertiser = await db.collection('advertisers').findOne({ ownerUserId: user.id }, { projection: { _id: 0 } });
    return json({ advertiser });
  }

  if (path[0] === 'ads' && path[1] === 'campaigns' && !path[2] && method === 'GET') {
    const { user, error } = await requireUser(request);
    if (error) return error;
    if (!(await getMonetizationFeatures()).advertisingEnabled && user.role !== 'admin') return json({ campaigns: [], disabled: true });
    const campaigns = await db.collection('ad_campaigns').find(user.role === 'admin' ? {} : { ownerUserId: user.id }, { projection: { _id: 0 } }).sort({ createdAt: -1 }).limit(100).toArray();
    return json({ campaigns });
  }

  if (path[0] === 'ads' && path[1] === 'campaigns' && !path[2] && method === 'POST') {
    const { user, error } = await requireUser(request);
    if (error) return error;
    if (!(await getMonetizationFeatures()).advertisingEnabled) return json({ error: 'La contratación de publicidad está temporalmente desactivada.' }, 403);
    const advertiser = await db.collection('advertisers').findOne({ ownerUserId: user.id, status: 'approved' });
    if (!advertiser) return json({ error: 'Registra un anunciante y espera su aprobación antes de crear campañas.' }, 403);
    const body = await request.json();
    const name = String(body.name || '').trim().slice(0, 120);
    const format = ['banner', 'sponsored_product', 'featured_business', 'sponsored_post', 'promotion'].includes(body.format) ? body.format : null;
    const currency = String(body.currency || '').toUpperCase();
    const budget = Number(body.budget);
    const headline = String(body.creative?.headline || '').trim().slice(0, 120);
    const description = String(body.creative?.description || '').trim().slice(0, 1000);
    const imageUrl = String(body.creative?.imageUrl || '').trim().slice(0, 1000);
    const targetUrl = String(body.creative?.targetUrl || '').trim().slice(0, 1000);
    const startAt = Date.parse(body.startAt), endAt = Date.parse(body.endAt);
    let validTarget = false;
    try { const target = new URL(targetUrl); validTarget = ['http:', 'https:'].includes(target.protocol); } catch {}
    if (!name || !format || !['CUP', 'USDC'].includes(currency) || !Number.isFinite(budget) || budget <= 0 || !headline || !validTarget || !Number.isFinite(startAt) || !Number.isFinite(endAt) || endAt <= startAt) {
      return json({ error: 'Datos inválidos: revisa nombre, formato, moneda, presupuesto, creatividad, URL y fechas.' }, 400);
    }
    const campaignAffiliateAttribution = body.affiliateCode ? await resolveAffiliateAttribution(body.affiliateCode, user.id) : null;
    if (body.affiliateCode && !campaignAffiliateAttribution) return json({ error: 'El código de afiliado no es válido o está inactivo.' }, 400);
    const campaign = { id: uuidv4(), advertiserId: advertiser.id, ownerUserId: user.id, name, format, currency, budget: Math.round(budget * (currency === 'CUP' ? 100 : 1000000)) / (currency === 'CUP' ? 100 : 1000000), creative: { headline, description, imageUrl, targetUrl }, targeting: { province: String(body.targeting?.province || '').trim().slice(0, 100), municipality: String(body.targeting?.municipality || '').trim().slice(0, 100) }, ...(campaignAffiliateAttribution ? { affiliateAttribution: campaignAffiliateAttribution } : {}), startAt: new Date(startAt).toISOString(), endAt: new Date(endAt).toISOString(), status: 'draft', paymentStatus: 'unpaid', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    await db.collection('ad_campaigns').insertOne(campaign);
    const { _id, ...publicCampaign } = campaign;
    return json({ campaign: publicCampaign }, 201);
  }

  if (path[0] === 'ads' && path[1] === 'campaigns' && path[2] && path[3] === 'payment' && method === 'POST') {
    const { user, error } = await requireUser(request);
    if (error) return error;
    if (!(await getMonetizationFeatures()).advertisingEnabled) return json({ error: 'La contratación de publicidad está temporalmente desactivada.' }, 403);
    const campaign = await db.collection('ad_campaigns').findOne({ id: path[2], ownerUserId: user.id });
    if (!campaign) return json({ error: 'Campaña no encontrada.' }, 404);
    if (campaign.status !== 'draft' || campaign.paymentStatus === 'verified') return json({ error: 'La campaña ya no admite este pago.' }, 409);
    const body = await request.json(), methodName = String(body.method || '').toLowerCase(), reference = String(body.reference || '').trim().slice(0, 200);
    if (!['transfermovil', 'usdc'].includes(methodName) || !reference) return json({ error: 'Selecciona Transfermóvil o USDC e introduce la referencia o hash.' }, 400);
    if ((campaign.currency === 'CUP' && methodName !== 'transfermovil') || (campaign.currency === 'USDC' && methodName !== 'usdc')) return json({ error: 'El método de pago debe corresponder a la moneda de la campaña.' }, 400);
    const existingPayment = await db.collection('monetization_payments').findOne({ campaignId: campaign.id, status: 'pending_review' });
    if (existingPayment) return json({ error: 'Ya existe un pago pendiente de revisión para esta campaña.' }, 409);
    const payment = { id: uuidv4(), campaignId: campaign.id, advertiserId: campaign.advertiserId, ownerUserId: user.id, amount: campaign.budget, currency: campaign.currency, method: methodName, reference, status: 'pending_review', createdAt: new Date().toISOString() };
    await db.collection('monetization_payments').insertOne(payment);
    await db.collection('ad_campaigns').updateOne({ id: campaign.id, ownerUserId: user.id, status: 'draft' }, { $set: { paymentStatus: 'pending_review', updatedAt: new Date().toISOString() } });
    const { _id, ...publicPayment } = payment;
    return json({ payment: publicPayment, message: 'Comprobante recibido; pendiente de verificación administrativa.' }, 201);
  }

  if (path[0] === 'admin' && path[1] === 'monetization' && path[2] === 'payments' && path[3] && method === 'PUT') {
    const { user, error } = await requireAdmin(request);
    if (error) return error;
    const body = await request.json();
    if (!['verified', 'rejected'].includes(body.status)) return json({ error: 'Estado de pago inválido.' }, 400);
    const payment = await db.collection('monetization_payments').findOne({ id: path[3] });
    if (!payment) return json({ error: 'Pago no encontrado.' }, 404);
    if (payment.status !== 'pending_review') return json({ error: 'El pago ya fue revisado.' }, 409);
    const now = new Date().toISOString();
    const updated = await db.collection('monetization_payments').updateOne({ id: payment.id, status: 'pending_review' }, { $set: { status: body.status, reviewedBy: user.id, reviewedAt: now, adminNote: String(body.note || '').slice(0, 500) } });
    if (!updated.modifiedCount) return json({ error: 'El pago fue actualizado por otra operación.' }, 409);
    await db.collection('ad_campaigns').updateOne({ id: payment.campaignId }, { $set: { paymentStatus: body.status, updatedAt: now } });
    return json({ ok: true, status: body.status });
  }

  if (path[0] === 'admin' && path[1] === 'monetization' && path[2] === 'campaigns' && path[3] && method === 'PUT') {
    const { user, error } = await requireAdmin(request);
    if (error) return error;
    const body = await request.json();
    if (!['active', 'rejected', 'paused'].includes(body.status)) return json({ error: 'Estado de campaña inválido.' }, 400);
    const campaign = await db.collection('ad_campaigns').findOne({ id: path[3] });
    if (!campaign) return json({ error: 'Campaña no encontrada.' }, 404);
    if (body.status === 'active' && campaign.paymentStatus !== 'verified') return json({ error: 'No se puede activar una campaña sin pago verificado.' }, 409);
    const now = new Date().toISOString();
    await db.collection('ad_campaigns').updateOne({ id: campaign.id }, { $set: { status: body.status, reviewedBy: user.id, reviewedAt: now, updatedAt: now, adminNote: String(body.note || '').slice(0, 500) } });
    return json({ ok: true, status: body.status });
  }

  if (path[0] === 'affiliates' && path[1] === 'register' && method === 'POST') {
    const { user, error } = await requireUser(request);
    if (error) return error;
    if (!(await getMonetizationFeatures()).affiliatesEnabled) return json({ error: 'El programa de afiliados está temporalmente desactivado.' }, 403);
    const existing = await db.collection('affiliate_profiles').findOne({ userId: user.id });
    const profile = { id: existing?.id || uuidv4(), userId: user.id, status: existing?.status || 'active', attributionDays: 30, createdAt: existing?.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString() };
    await db.collection('affiliate_profiles').updateOne({ userId: user.id }, { $set: profile }, { upsert: true });
    return json({ affiliate: profile });
  }

  if (path[0] === 'affiliates' && path[1] === 'dashboard' && method === 'GET') {
    const { user, error } = await requireUser(request);
    if (error) return error;
    const profile = await db.collection('affiliate_profiles').findOne({ userId: user.id }, { projection: { _id: 0 } });
    if (!profile) return json({ affiliate: null, links: [], commissions: [], payouts: [], rates: await getAffiliateRates() });
    const [links, commissions, payouts] = await Promise.all([
      db.collection('affiliate_links').find({ userId: user.id }, { projection: { _id: 0 } }).sort({ createdAt: -1 }).limit(100).toArray(),
      db.collection('affiliate_commissions').find({ userId: user.id }, { projection: { _id: 0 } }).sort({ createdAt: -1 }).limit(100).toArray(),
      db.collection('affiliate_payouts').find({ userId: user.id }, { projection: { _id: 0 } }).sort({ createdAt: -1 }).limit(100).toArray(),
    ]);
    const availableBalances = calculateAffiliateBalances(commissions, payouts);
    const rates = await getAffiliateRates();
    return json({ affiliate: profile, links, commissions, payouts, availableBalances, rates });
  }

  if (path[0] === 'affiliates' && path[1] === 'links' && method === 'POST') {
    const { user, error } = await requireUser(request);
    if (error) return error;
    if (!(await getMonetizationFeatures()).affiliatesEnabled) return json({ error: 'El programa de afiliados está temporalmente desactivado.' }, 403);
    const profile = await db.collection('affiliate_profiles').findOne({ userId: user.id, status: 'active' });
    if (!profile) return json({ error: 'Activa primero tu perfil de afiliado.' }, 403);
    const body = await request.json();
    const destinationType = ['product', 'business', 'campaign'].includes(body.destinationType) ? body.destinationType : 'marketplace';
    const destinationId = String(body.destinationId || '').trim().slice(0, 120);
    if (destinationType !== 'marketplace' && !destinationId) return json({ error: 'Falta el destino del enlace.' }, 400);
    if (destinationType === 'product' && !await db.collection('products').findOne({ id: destinationId, available: true })) return json({ error: 'Producto no disponible.' }, 404);
    if (destinationType === 'business' && !await db.collection('businesses').findOne({ id: destinationId })) return json({ error: 'Negocio no encontrado.' }, 404);
    const code = randomBytes(6).toString('hex').toUpperCase();
    const link = { id: uuidv4(), code, userId: user.id, destinationType, destinationId, clicks: 0, createdAt: new Date().toISOString() };
    await db.collection('affiliate_links').insertOne(link);
    return json({ link: { ...link, url: BASE_URL + '/?ref=' + code } }, 201);
  }

  if (path[0] === 'affiliates' && path[1] === 'track' && path[2] && method === 'POST') {
    const link = await db.collection('affiliate_links').findOne({ code: String(path[2]).toUpperCase() });
    if (!link) return json({ error: 'Enlace no válido.' }, 404);
    const eventId = String(request.headers.get('x-event-id') || uuidv4()).slice(0, 100);
    const tracked = await db.collection('affiliate_clicks').updateOne({ eventId }, { $setOnInsert: { id: uuidv4(), eventId, linkId: link.id, code: link.code, userId: link.userId, createdAt: new Date().toISOString() } }, { upsert: true });
    if (tracked.upsertedCount) await db.collection('affiliate_links').updateOne({ id: link.id }, { $inc: { clicks: 1 } });
    return json({ ok: true, destinationType: link.destinationType, destinationId: link.destinationId });
  }

  if (path[0] === 'affiliates' && path[1] === 'payouts' && method === 'POST') {
    const { user, error } = await requireUser(request);
    if (error) return error;
    if (!(await getMonetizationFeatures()).affiliatesEnabled) return json({ error: 'Las nuevas solicitudes de afiliados están desactivadas temporalmente.' }, 403);
    if (process.env.ENABLE_AFFILIATE_PAYOUTS !== 'true') return json({ error: 'Los retiros de afiliados aún no están habilitados en producción.' }, 503);
    const body = await request.json(), amount = Number(body.amount), currency = String(body.currency || '').toUpperCase();
    if (!isValidMoneyAmount(amount, currency)) return json({ error: 'Importe inválido: CUP admite hasta 2 decimales y USDC hasta 6.' }, 400);
    if (!String(body.method || '').trim() || !String(body.destination || '').trim()) return json({ error: 'Indica el método y destino del retiro.' }, 400);
    // Serialize payout reservations per affiliate and currency. This prevents
    // concurrent requests from reserving the same approved commission balance.
    const lockId = `affiliate-payout:${user.id}:${currency}`;
    const lockToken = uuidv4();
    const now = new Date();
    let lock;
    try {
      lock = await db.collection('monetization_locks').findOneAndUpdate(
        { _id: lockId, $or: [{ lockUntil: { $lte: now } }, { lockUntil: { $exists: false } }] },
        { $set: { token: lockToken, lockUntil: new Date(now.getTime() + 300000), updatedAt: now } },
        { upsert: true, returnDocument: 'after' }
      );
    } catch (lockError) {
      if (lockError?.code === 11000) return json({ error: 'Ya hay una solicitud de retiro en proceso. Inténtalo de nuevo en unos segundos.' }, 409);
      throw lockError;
    }
    if (!lock || lock.token !== lockToken) return json({ error: 'No se pudo reservar el saldo para el retiro. Inténtalo de nuevo.' }, 409);
    try {
      const [commissions, payouts] = await Promise.all([
        db.collection('affiliate_commissions').find({ userId: user.id, status: 'approved', currency }).toArray(),
        db.collection('affiliate_payouts').find({ userId: user.id, currency, status: { $in: ['pending_review', 'approved', 'paid'] } }).toArray(),
      ]);
      const approvedTotal = commissions.reduce((n, item) => n + Number(item.amount || 0), 0);
      const reservedTotal = payouts.reduce((n, item) => n + Number(item.amount || 0), 0);
      const available = approvedTotal - reservedTotal;
      if (amount > available + 0.000001) return json({ error: 'El importe supera el saldo disponible.' }, 409);
      const payout = { id: uuidv4(), userId: user.id, amount, currency, method: String(body.method).trim().slice(0, 40), destination: String(body.destination).trim().slice(0, 200), status: 'pending_review', createdAt: new Date().toISOString() };
      await db.collection('affiliate_payouts').insertOne(payout);
      return json({ payout }, 201);
    } finally {
      await db.collection('monetization_locks').updateOne({ _id: lockId, token: lockToken }, { $set: { lockUntil: new Date(0) }, $unset: { token: '' } });
    }
  }

  if (path[0] === 'admin' && path[1] === 'monetization' && path[2] === 'payouts' && path[3] && method === 'PUT') {
    const { user, error } = await requireAdmin(request);
    if (error) return error;
    const body = await request.json();
    if (!['approved', 'rejected', 'paid'].includes(body.status)) return json({ error: 'Estado de retiro inválido.' }, 400);
    const payout = await db.collection('affiliate_payouts').findOne({ id: path[3] });
    if (!payout) return json({ error: 'Retiro no encontrado.' }, 404);
    if (payout.status !== 'pending_review' && !(payout.status === 'approved' && body.status === 'paid')) return json({ error: 'Transición de estado no permitida.' }, 409);
    const updated = await db.collection('affiliate_payouts').updateOne({ id: payout.id, status: payout.status }, { $set: { status: body.status, reviewedBy: user.id, reviewedAt: new Date().toISOString(), adminNote: String(body.note || '').slice(0, 500) } });
    if (!updated.modifiedCount) return json({ error: 'El retiro fue actualizado por otra operación.' }, 409);
    return json({ ok: true, status: body.status });
  }


  if (path[0] === 'admin' && path[1] === 'monetization' && path[2] === 'review' && method === 'GET') {
    const { error } = await requireAdmin(request);
    if (error) return error;
    const [advertisers, payments, campaigns, payouts] = await Promise.all([
      db.collection('advertisers').find({ status: 'pending_review' }, { projection: { _id: 0 } }).sort({ createdAt: 1 }).limit(100).toArray(),
      db.collection('monetization_payments').find({ status: 'pending_review' }, { projection: { _id: 0 } }).sort({ createdAt: 1 }).limit(100).toArray(),
      db.collection('ad_campaigns').find({ status: 'pending_review' }, { projection: { _id: 0 } }).sort({ createdAt: 1 }).limit(100).toArray(),
      db.collection('affiliate_payouts').find({ status: 'pending_review' }, { projection: { _id: 0 } }).sort({ createdAt: 1 }).limit(100).toArray(),
    ]);
    return json({ advertisers, payments, campaigns, payouts });
  }

  if (path[0] === 'admin' && path[1] === 'monetization' && path[2] === 'advertisers' && path[3] && method === 'PUT') {
    const { user, error } = await requireAdmin(request);
    if (error) return error;
    const body = await request.json();
    if (!['approved', 'rejected'].includes(body.status)) return json({ error: 'Estado de anunciante inválido.' }, 400);
    const updated = await db.collection('advertisers').updateOne(
      { id: path[3], status: 'pending_review' },
      { $set: { status: body.status, reviewedBy: user.id, reviewedAt: new Date().toISOString(), adminNote: String(body.note || '').slice(0, 500), updatedAt: new Date().toISOString() } }
    );
    if (!updated.modifiedCount) return json({ error: 'Anunciante no encontrado o ya revisado.' }, 409);
    return json({ ok: true, status: body.status });
  }

  if (path[0] === 'brand-campaigns' && !path[1] && method === 'GET') {
    if (!(await getMonetizationFeatures()).brandCampaignsEnabled) return json({ campaigns: [], disabled: true });
    const campaigns = await db.collection('brand_campaigns').find({ status: 'active' }, { projection: { _id: 0, advertiserId: 0, ownerUserId: 0, adminNote: 0, affiliateAttribution: 0 } }).sort({ createdAt: -1 }).limit(50).toArray();
    return json({ campaigns });
  }

  if (path[0] === 'brand-campaigns' && path[1] && path[2] === 'payment' && method === 'POST') {
    const { user, error } = await requireUser(request);
    if (error) return error;
    if (!(await getMonetizationFeatures()).brandCampaignsEnabled) return json({ error: 'Las campañas de marcas están temporalmente desactivadas.' }, 403);
    const campaign = await db.collection('brand_campaigns').findOne({ id: path[1], ownerUserId: user.id });
    if (!campaign) return json({ error: 'Campaña de marca no encontrada.' }, 404);
    if (campaign.status !== 'draft' || campaign.paymentStatus === 'verified') return json({ error: 'La campaña ya no admite este pago.' }, 409);
    const body = await request.json(), methodName = String(body.method || '').toLowerCase(), reference = String(body.reference || '').trim().slice(0, 200);
    if (!['transfermovil', 'usdc'].includes(methodName) || !reference) return json({ error: 'Selecciona Transfermóvil o USDC e introduce la referencia o hash.' }, 400);
    if ((campaign.currency === 'CUP' && methodName !== 'transfermovil') || (campaign.currency === 'USDC' && methodName !== 'usdc')) return json({ error: 'El método de pago debe corresponder a la moneda de la campaña.' }, 400);
    const pending = await db.collection('monetization_payments').findOne({ campaignId: campaign.id, status: 'pending_review' });
    if (pending) return json({ error: 'Ya existe un pago pendiente de revisión.' }, 409);
    const payment = { id: uuidv4(), campaignId: campaign.id, campaignType: 'brand', advertiserId: campaign.advertiserId, ownerUserId: user.id, amount: campaign.budget, currency: campaign.currency, method: methodName, reference, status: 'pending_review', createdAt: new Date().toISOString() };
    await db.collection('monetization_payments').insertOne(payment);
    await db.collection('brand_campaigns').updateOne({ id: campaign.id, ownerUserId: user.id, status: 'draft' }, { $set: { paymentStatus: 'pending_review', updatedAt: new Date().toISOString() } });
    const { _id, ...publicPayment } = payment;
    return json({ payment: publicPayment }, 201);
  }

  if (path[0] === 'brand-campaigns' && path[1] === 'mine' && method === 'GET') {
    const { user, error } = await requireUser(request);
    if (error) return error;
    const campaigns = await db.collection('brand_campaigns').find({ ownerUserId: user.id }, { projection: { _id: 0 } }).sort({ createdAt: -1 }).limit(100).toArray();
    return json({ campaigns });
  }

  if (path[0] === 'brand-campaigns' && !path[1] && method === 'POST') {
    const { user, error } = await requireUser(request);
    if (error) return error;
    if (!(await getMonetizationFeatures()).brandCampaignsEnabled) return json({ error: 'Las campañas de marcas están temporalmente desactivadas.' }, 403);
    const advertiser = await db.collection('advertisers').findOne({ ownerUserId: user.id, status: 'approved' });
    if (!advertiser) return json({ error: 'Se requiere un perfil de anunciante aprobado.' }, 403);
    const body = await request.json();
    const title = String(body.title || '').trim().slice(0, 140);
    const description = String(body.description || '').trim().slice(0, 2000);
    const objective = ['awareness', 'traffic', 'sales', 'engagement'].includes(body.objective) ? body.objective : null;
    const currency = String(body.currency || '').toUpperCase();
    const budget = Number(body.budget);
    const startsAt = Date.parse(body.startsAt), endsAt = Date.parse(body.endsAt);
    if (!title || !description || !objective || !['CUP', 'USDC'].includes(currency) || !Number.isFinite(budget) || budget <= 0 || !Number.isFinite(startsAt) || !Number.isFinite(endsAt) || endsAt <= startsAt) {
      return json({ error: 'Completa título, descripción, objetivo, presupuesto, moneda y fechas válidas.' }, 400);
    }
    const campaignAffiliateAttribution = body.affiliateCode ? await resolveAffiliateAttribution(body.affiliateCode, user.id) : null;
    if (body.affiliateCode && !campaignAffiliateAttribution) return json({ error: 'El código de afiliado no es válido o está inactivo.' }, 400);
    const campaign = { id: uuidv4(), advertiserId: advertiser.id, ownerUserId: user.id, title, description, objective, currency, budget, ...(campaignAffiliateAttribution ? { affiliateAttribution: campaignAffiliateAttribution } : {}), startsAt: new Date(startsAt).toISOString(), endsAt: new Date(endsAt).toISOString(), status: 'draft', paymentStatus: 'unpaid', participants: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    await db.collection('brand_campaigns').insertOne(campaign);
    const { _id, ...publicCampaign } = campaign;
    return json({ campaign: publicCampaign }, 201);
  }

  if (path[0] === 'admin' && path[1] === 'monetization' && path[2] === 'brand-campaigns' && path[3] && method === 'PUT') {
    const { user, error } = await requireAdmin(request);
    if (error) return error;
    const body = await request.json();
    if (!['active', 'rejected', 'paused'].includes(body.status)) return json({ error: 'Estado de campaña de marca inválido.' }, 400);
    const campaign = await db.collection('brand_campaigns').findOne({ id: path[3] });
    if (!campaign) return json({ error: 'Campaña no encontrada.' }, 404);
    if (body.status === 'active' && campaign.paymentStatus !== 'verified') return json({ error: 'No se puede activar una campaña de marca sin pago verificado.' }, 409);
    const now = new Date().toISOString();
    await db.collection('brand_campaigns').updateOne({ id: campaign.id }, { $set: { status: body.status, reviewedBy: user.id, reviewedAt: now, adminNote: String(body.note || '').slice(0, 500), updatedAt: now } });
    return json({ ok: true, status: body.status });
  }

  if (path[0] === 'brand-campaigns' && path[1] && path[2] === 'join' && method === 'POST') {
    const { user, error } = await requireUser(request);
    if (error) return error;
    if (!(await getMonetizationFeatures()).brandCampaignsEnabled) return json({ error: 'Las campañas de marcas están temporalmente desactivadas.' }, 403);
    if (user.accountType !== 'seller' || !user.businessId) return json({ error: 'Solo vendedores con negocio asociado pueden participar.' }, 403);
    const campaign = await db.collection('brand_campaigns').findOne({ id: path[1], status: 'active' });
    if (!campaign || Date.parse(campaign.endsAt) <= Date.now()) return json({ error: 'Campaña no disponible.' }, 404);
    const business = await db.collection('businesses').findOne({ id: user.businessId, userId: user.id });
    if (!business) return json({ error: 'Negocio no válido.' }, 403);
    await db.collection('brand_campaigns').updateOne(
      { id: campaign.id, status: 'active', 'participants.businessId': { $ne: business.id } },
      { $push: { participants: { businessId: business.id, businessName: business.name, userId: user.id, joinedAt: new Date().toISOString(), status: 'pending_review' } } }
    );
    return json({ ok: true, message: 'Solicitud de participación enviada.' });
  }

  return json({ error: 'Ruta no encontrada' }, 404);
}

async function handler(request, { params }) {
  try {
    const path = (params?.path || []).filter(Boolean);
    const method = request.method;
    return await route(request, method, path);
  } catch (e) {
    console.error('API error:', e);
    return json({ error: 'Error interno del servidor' }, 500);
  }
}

export const GET = handler;
export const POST = handler;
export const PUT = handler;
export const DELETE = handler;
export const OPTIONS = async () =>
  new NextResponse(null, { status: 204 });
