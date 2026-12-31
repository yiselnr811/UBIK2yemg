'use client';

import React, { useEffect, useState, useCallback, useMemo, useId } from 'react';
import jsQR from 'jsqr';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogAction,
  AlertDialogCancel,
} from '@/components/ui/alert-dialog';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Search, ShoppingBag, Plus, LayoutDashboard, LogOut, Store, MessageCircle,
  MapPin, Crown, Trash2, Pencil, ArrowLeft, Check, Loader2, Instagram, Facebook,
  Heart, Share2, Flag, Filter, Globe, Sun, Moon, ShieldCheck, Phone, Mail,
  Send, Sparkles, ChevronRight, Tag, Clock, X, Menu, Star, TrendingUp,
  Leaf, ImageOff, ImageIcon,
  AlertCircle, CheckCircle, XCircle, CreditCard, Wallet, Copy,
} from 'lucide-react';
import { toast } from 'sonner';
import AadsFloatingAd from '@/components/AadsFloatingAd';
import { CUBA_PROVINCES, getCubanMunicipalities } from '@/lib/cuba-locations';

const OFFLINE_CATALOG_DB = 'ubik2-offline-catalog';
const OFFLINE_CATALOG_STORE = 'catalog';

function openOfflineCatalogDB() {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('IndexedDB no disponible'));
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(OFFLINE_CATALOG_DB, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(OFFLINE_CATALOG_STORE)) {
        db.createObjectStore(OFFLINE_CATALOG_STORE, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('No se pudo abrir el catálogo local'));
  });
}

async function readOfflineCatalog() {
  let db;
  try {
    db = await openOfflineCatalogDB();
    return await new Promise((resolve, reject) => {
      const request = db.transaction(OFFLINE_CATALOG_STORE, 'readonly')
        .objectStore(OFFLINE_CATALOG_STORE).get('home');
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    });
  } catch {
    return null;
  } finally {
    if (db) db.close();
  }
}

async function writeOfflineCatalog(data) {
  let db;
  try {
    db = await openOfflineCatalogDB();
    await new Promise((resolve, reject) => {
      const transaction = db.transaction(OFFLINE_CATALOG_STORE, 'readwrite');
      transaction.objectStore(OFFLINE_CATALOG_STORE).put({
        key: 'home',
        savedAt: Date.now(),
        ...data
      });
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
    return true;
  } catch (error) {
    console.warn('No se pudo guardar el catálogo sin conexión:', error);
    return false;
  } finally {
    if (db) db.close();
  }
}

const API = '/api';
const LOGO = '/logo.svg';

// ========= i18n =========
const TRANSLATIONS = {
  es: {
    slogan: 'Todo en un solo lugar.',
    cartTitle: "Mi carrito",
    cartSubtitle: "Revisa tus productos antes de pagar.",
    continueShopping: "Seguir comprando",
    emptyCart: "Tu carrito está vacío",
    emptyCartDesc: "Abre un producto y pulsa «Añadir al carrito».",
    viewProducts: "Ver productos",
    removeItem: "Quitar",
    estimatedSubtotal: "Subtotal estimado",
    serverCalculatesTotal: "El servidor calcula el importe definitivo al crear el pedido.",
    payCartCrypto: "Pagar carrito con crypto",
    productFallback: "Producto",
    languageLabel: "Idioma",
    legalLabel: "Legal",
    rightsReserved: "Todos los derechos reservados",
    loginRequired: "Necesitas iniciar sesión",
    subSlogan: 'Compra fácil. Vende rápido. Conectando compradores y vendedores.',
    searchPlaceholder: 'Buscar productos, servicios o categorías...',
    publish: 'Publicar anuncio',
    enter: 'Entrar',
    panel: 'Mi panel',
    admin: 'Admin',
    home: 'Inicio',
    categories: 'Categorías',
    allCategories: 'Todas',
    latest: 'Últimas publicaciones',
    recommended: 'Productos destacados',
    stats: 'Una comunidad creciendo',
    cta: 'Compra y vende fácil con UBIK2 YEMG',
    ctaSub: 'Publica tu anuncio en menos de un minuto. Es totalmente gratis para empezar.',
    publishFree: 'Publicar gratis',
    explore: 'Explorar marketplace',
    contact: 'Contactar',
    whatsapp: 'WhatsApp',
    telegram: 'Telegram',
    sms: 'SMS / Llamar',
    favorites: 'Favoritos',
    share: 'Compartir',
    report: 'Reportar',
    seller: 'Vendedor',
    verified: 'Verificado',
    seeStore: 'Ver tienda',
    products: 'productos',
    businesses: 'negocios',
    sellers: 'vendedores',
    privacyPolicy: 'Política de privacidad',
    terms: 'Términos y condiciones',
    officialContact: 'Contacto oficial',
    filters: 'Filtros',
    location: 'Ubicación',
    priceMin: 'Precio mínimo',
    priceMax: 'Precio máximo',
    date: 'Fecha',
    anytime: 'Cualquier fecha',
    last7: 'Últimos 7 días',
    last30: 'Últimos 30 días',
    last90: 'Últimos 90 días',
    clear: 'Limpiar',
    apply: 'Aplicar',
    noResults: 'No se encontraron resultados',
    inStock: 'Disponible',
    outOfStock: 'Agotado',
    featured: 'Destacado',
    new: 'Nuevo',
    // Crypto
    buyingWithCrypto: 'Comprar con Crypto',
    invoiceExpired: 'Factura expirada',
    pendingPayment: 'Pendiente de pago',
    txHashSubmitted: 'TxHash enviado - En verificación',
    paymentConfirmed: 'Pago confirmado y aprobado',
    paymentRejected: 'Pago rechazado',
    sendTxHash: 'Enviar hash de transacción',
    txHashPlaceholder: '0x... o hash de Tron (64 hex)',
    copyAddress: 'Copiar dirección',
    receiverAddress: 'Dirección receptora (solo depósito)',
    expectedAmount: 'Importe esperado',
    paymentDetails: 'Detalles del pago',
    orderSummary: 'Resumen del pedido',
    verificationNote: 'El administrador verificará la transacción en el blockchain. No se marca pagado solo por enviar el hash.',
    pendingVerification: 'En verificación',
    verificationDesc: 'Un administrador lo verificará manualmente en el explorer. Recibirás notificación cuando se apruebe o rechace.',
    paymentApproved: '¡Pago confirmado!',
    approvedDesc: 'Tu pedido ha sido marcado como pagado. El vendedor preparará tu pedido.',
    paymentRejectedDesc: 'Pago rechazado',
    rejectedDesc: 'Motivo: {reason}',
    stockRestored: 'El stock ha sido restaurado. Puedes crear un nuevo pedido.',
    invoiceExpiredDesc: 'El tiempo para pagar ha terminado. El stock ha sido restaurado.',
      accountSubtitle: 'Tu cuenta personal de UBIK2 YEMG',
    becomeSellerTitle: '¿Tienes algo para vender?',
    becomeSellerDesc: 'Conviértete en vendedor gratis y publica hasta 10 productos.',
    accountEmail: 'Email de tu cuenta',
    myOrdersInvoices: 'Mis pedidos y facturas',
    loadingOrders: 'Cargando tus pedidos…',
    noOrders: 'Todavía no tienes pedidos asociados a esta cuenta.',
    orderDate: 'Fecha',
    orderStatus: 'Estado del pedido',
    deliveryData: 'Datos de entrega',
    noProductDetails: 'No hay detalles de productos disponibles.',
    downloadInvoiceQR: 'Descargar factura PDF con QR',
    verifyInvoice: 'Verificar factura',
    invoiceNumber: 'Número de factura:',
    loadingInvoice: 'Cargando factura…',
    hideInvoice: 'Ocultar factura',
    viewPaymentInvoice: 'Ver factura de pago',
    sellerOrdersTitle: 'Pedidos y entregas',
    sellerOrdersDesc: 'Actualiza el envío de los pedidos de tu comercio. Solo puedes gestionar pedidos con el pago confirmado.',
    loadingSellerOrders: 'Cargando pedidos...',
    noSellerOrders: 'Todavía no hay pedidos para este comercio.',
    orderLabel: 'Pedido',
    dateUnavailable: 'Fecha no disponible',
    paymentConfirmedLabel: 'Pago confirmado',
    paymentPendingLabel: 'Pago pendiente',
    buyerConfirmedReceipt: 'El comprador confirmó la recepción.',
    awaitingBuyerReceipt: 'Entrega marcada. Pendiente de confirmación del comprador.',
    shippingStatus: 'Estado del envío',
    trackingNumber: 'Número de seguimiento',
    buyerNotes: 'Notas para el comprador',
    deliveryPhotos: 'Fotos de entrega (máximo 4 por actualización)',
    registeredPhotos: 'Fotos registradas',
    shippingHistory: 'Historial de estados',
    confirmDelivery: 'Confirmar entrega',
    deliveryConfirmSuccess: 'Entrega confirmada por el vendedor.',
    deliveryConfirmError: 'No se pudo confirmar la entrega.',
    saveTracking: 'Guardar seguimiento',
    saving: 'Guardando...',
    ordersLoadError: 'No se pudieron cargar los pedidos.',
    invoiceLoadError: 'No se pudo cargar la factura.',
    receiptError: 'No se pudo confirmar la recepción.',
    hashSent: 'Hash enviado. Pago pendiente de verificación.',
    hashError: 'No se pudo enviar el hash.',
    qrDownloadError: 'No se pudo descargar el QR.',
    invoiceIdMissing: 'La factura todavía no tiene identificador.',
    invalidInvoiceId: 'Esta factura todavía no tiene identificador válido.',
    trackingSaveError: 'No se pudo guardar el seguimiento.',
    addressLabel: 'Dirección',
    carrierPlaceholder: 'Ej. transportista local',
    deliveryNotesPlaceholder: 'Información sobre la preparación o entrega',
    photosWillUpload: 'Las fotos seleccionadas se subirán al guardar. Fotos ya registradas:',
    personalGreeting: 'Hola',
    basicPlan: 'Plan Básico',
    premiumPlan: 'Plan Premium',
    premiumActive: 'Premium activo',
    improvePlan: 'Mejorar plan',
    newProduct: 'Nuevo producto',
    totalProducts: 'Total productos',
    groupByCategory: 'Agrupar por categoría',
    noOutOfStock: '¡No tienes productos agotados! 🎉',
    noFeaturedProducts: 'No tienes productos destacados.',
    noActiveProducts: 'No tienes productos activos.',
    noPublishedProducts: 'Aún no tienes productos publicados.',
    publishFirst: 'Publica el primero',
    createProduct: 'Crear producto',
    noLogoTitle: 'Aún no tienes logo.',
    noLogoDesc: 'Súbelo ahora para que los compradores te encuentren más fácilmente y tu negocio se vea profesional. Se comprime y optimiza automáticamente.',
    saveWallets: 'Guardar billeteras',
    walletsNoTransfers: 'Guardar estos datos no activa transferencias automáticas.',
    productNotVisible: 'Este producto no será visible en el marketplace porque no tiene stock disponible. Edítalo y agrega stock para reactivarlo.',
    edit: 'Editar',
    product: 'Producto',
    total: 'Total',
    sellerLoadingError: 'No se pudieron cargar los pedidos.',
    trackingNumberLabel: 'Número de seguimiento',
      trackingSection: 'Seguimiento del envío',
      statusLabel: 'Estado',
      carrierLabel: 'Transportista',
      trackingLabel: 'Seguimiento',
      newOrderStatusPrompt: 'Nuevo estado de preparación/entrega:',
      invalidStatusMessage: 'Estado no válido. Usa uno de los estados indicados.',
      noCarrier: 'No indicado',
      trackingPending: 'Pendiente',
      shippingHistoryTitle: 'Historial del envío',
      deliveryPhotosTitle: 'Fotos de entrega',
      deliveryPhotoAlt: 'Foto de entrega',
      updateLabel: 'Actualización',
      carrierNotSpecified: 'Transportista no indicado',
      numberPending: 'Número pendiente',

      preparingOrder: 'Preparando pedido',
      shipped: 'Enviado',
      delivered: 'Entregado',
      markPreparing: 'Preparando', markOnWay: 'En camino', markDelivered: 'Marcar entregado', cancelOrder: 'Cancelar pedido', confirmCancelOrder: '¿Cancelar este pedido? Si ya fue pagado, no se realizará un reembolso automático; deberás gestionarlo por separado.', orderUpdated: 'Pedido actualizado'
    },
  en: {
    slogan: 'All in one place.',
    cartTitle: "My cart",
    cartSubtitle: "Review your products before paying.",
    continueShopping: "Continue shopping",
    emptyCart: "Your cart is empty",
    emptyCartDesc: "Open a product and press “Add to cart”.",
    viewProducts: "View products",
    removeItem: "Remove",
    estimatedSubtotal: "Estimated subtotal",
    serverCalculatesTotal: "The server calculates the final amount when creating the order.",
    payCartCrypto: "Pay cart with crypto",
    productFallback: "Product",
    languageLabel: "Language",
    legalLabel: "Legal",
    rightsReserved: "All rights reserved",
    loginRequired: "You need to sign in",
    subSlogan: 'Buy easy. Sell fast. Connecting buyers and sellers.',
    searchPlaceholder: 'Search products, services or categories...',
    publish: 'Post ad',
    enter: 'Sign in',
    panel: 'My panel',
    admin: 'Admin',
    home: 'Home',
    categories: 'Categories',
    allCategories: 'All',
    latest: 'Latest listings',
    recommended: 'Featured products',
    stats: 'A growing community',
    cta: 'Buy and sell easily with UBIK2 YEMG',
    ctaSub: 'Post your ad in less than a minute. Totally free to start.',
    publishFree: 'Post for free',
    explore: 'Explore marketplace',
    contact: 'Contact',
    whatsapp: 'WhatsApp',
    telegram: 'Telegram',
    sms: 'SMS / Call',
    favorites: 'Favorites',
    share: 'Share',
    report: 'Report',
    seller: 'Seller',
    verified: 'Verified',
    seeStore: 'View store',
    products: 'products',
    businesses: 'businesses',
    sellers: 'sellers',
    privacyPolicy: 'Privacy policy',
    terms: 'Terms and conditions',
    officialContact: 'Official contact',
    filters: 'Filters',
    location: 'Location',
    // Crypto
    buyingWithCrypto: 'Buy with Crypto',
    invoiceExpired: 'Invoice expired',
    pendingPayment: 'Pending payment',
    txHashSubmitted: 'TxHash submitted - Under verification',
    paymentConfirmed: 'Payment confirmed and approved',
    paymentRejected: 'Payment rejected',
    sendTxHash: 'Send transaction hash',
    txHashPlaceholder: '0x... or Tron hash (64 hex)',
    copyAddress: 'Copy address',
    receiverAddress: 'Receiver address (deposit only)',
    expectedAmount: 'Expected amount',
    paymentDetails: 'Payment details',
    orderSummary: 'Order summary',
    verificationNote: 'Admin will verify transaction on blockchain. Not marked paid just by sending hash.',
    pendingVerification: 'Under verification',
    verificationDesc: 'Admin will verify manually on explorer. You\'ll be notified when approved or rejected.',
    paymentApproved: 'Payment confirmed!',
    approvedDesc: 'Your order has been marked as paid. Seller will prepare your order.',
    paymentRejectedDesc: 'Payment rejected',
    rejectedDesc: 'Reason: {reason}',
    stockRestored: 'Stock restored. You can create a new order.',
    invoiceExpiredDesc: 'Payment time expired. Stock restored.',
    priceMin: 'Min price',
    priceMax: 'Max price',
    date: 'Date',
    anytime: 'Anytime',
    last7: 'Last 7 days',
    last30: 'Last 30 days',
    last90: 'Last 90 days',
    clear: 'Clear',
    apply: 'Apply',
    noResults: 'No results found',
    inStock: 'In stock',
    outOfStock: 'Out of stock',
    featured: 'Featured',
    new: 'New',
      accountSubtitle: 'Your personal UBIK2 YEMG account',
    becomeSellerTitle: 'Have something to sell?',
    becomeSellerDesc: 'Become a seller for free and publish up to 10 products.',
    accountEmail: 'Account email',
    myOrdersInvoices: 'My orders and invoices',
    loadingOrders: 'Loading your orders…',
    noOrders: "You don't have any orders associated with this account yet.",
    orderDate: 'Date',
    orderStatus: 'Order status',
    deliveryData: 'Delivery details',
    noProductDetails: 'No product details available.',
    downloadInvoiceQR: 'Download PDF invoice with QR',
    verifyInvoice: 'Verify invoice',
    invoiceNumber: 'Invoice number:',
    loadingInvoice: 'Loading invoice…',
    hideInvoice: 'Hide invoice',
    viewPaymentInvoice: 'View payment invoice',
    sellerOrdersTitle: 'Orders and deliveries',
    sellerOrdersDesc: "Update shipping for your store's orders. You can only manage orders with confirmed payment.",
    loadingSellerOrders: 'Loading orders...',
    noSellerOrders: 'There are no orders for this store yet.',
    orderLabel: 'Order',
    dateUnavailable: 'Date unavailable',
    paymentConfirmedLabel: 'Payment confirmed',
    paymentPendingLabel: 'Payment pending',
    buyerConfirmedReceipt: 'The buyer confirmed receipt.',
    awaitingBuyerReceipt: 'Delivery marked. Waiting for buyer confirmation.',
    shippingStatus: 'Shipping status',
    trackingNumber: 'Tracking number',
    buyerNotes: 'Notes for the buyer',
    deliveryPhotos: 'Delivery photos (up to 4 per update)',
    registeredPhotos: 'Registered photos',
    shippingHistory: 'Status history',
    confirmDelivery: 'Confirm delivery',
    deliveryConfirmSuccess: 'Delivery confirmed by the seller.',
    deliveryConfirmError: 'Could not confirm delivery.',
    saveTracking: 'Save tracking',
    saving: 'Saving...',
    ordersLoadError: "Couldn't load orders.",
    invoiceLoadError: "Couldn't load the invoice.",
    receiptError: "Couldn't confirm receipt.",
    hashSent: 'Hash submitted. Payment verification pending.',
    hashError: "Couldn't submit the hash.",
    qrDownloadError: "Couldn't download the QR.",
    invoiceIdMissing: "The invoice doesn't have an identifier yet.",
    invalidInvoiceId: "This invoice doesn't have a valid identifier yet.",
    trackingSaveError: "Couldn't save tracking information.",
    addressLabel: 'Address',
    carrierPlaceholder: 'e.g. local carrier',
    deliveryNotesPlaceholder: 'Information about preparation or delivery',
    photosWillUpload: 'Selected photos will be uploaded when saved. Already registered photos:',
    personalGreeting: 'Hello',
    basicPlan: 'Basic plan',
    premiumPlan: 'Premium plan',
    premiumActive: 'Premium active',
    improvePlan: 'Upgrade plan',
    newProduct: 'New product',
    totalProducts: 'Total products',
    groupByCategory: 'Group by category',
    noOutOfStock: 'No out-of-stock products! 🎉',
    noFeaturedProducts: 'You have no featured products.',
    noActiveProducts: 'You have no active products.',
    noPublishedProducts: "You haven't published any products yet.",
    publishFirst: 'Publish your first',
    createProduct: 'Create product',
    noLogoTitle: "You don't have a logo yet.",
    noLogoDesc: 'Upload one so buyers can find you more easily and your business looks professional. It is automatically compressed and optimized.',
    saveWallets: 'Save wallets',
    walletsNoTransfers: 'Saving this information does not enable automatic transfers.',
    productNotVisible: "This product won't be visible in the marketplace because it has no stock. Edit it and add stock to reactivate it.",
    edit: 'Edit',
    product: 'Product',
    total: 'Total',
    sellerLoadingError: "Couldn't load orders.",
    trackingNumberLabel: 'Tracking number',
      trackingSection: 'Shipment tracking',
      statusLabel: 'Status',
      carrierLabel: 'Carrier',
      trackingLabel: 'Tracking',
      newOrderStatusPrompt: 'New preparation/delivery status:',
      invalidStatusMessage: 'Invalid status. Use one of the listed statuses.',
      noCarrier: 'Not specified',
      trackingPending: 'Pending',
      shippingHistoryTitle: 'Shipment history',
      deliveryPhotosTitle: 'Delivery photos',
      deliveryPhotoAlt: 'Delivery photo',
      updateLabel: 'Update',
      carrierNotSpecified: 'Carrier not specified',
      numberPending: 'Number pending',

      preparingOrder: 'Preparing order',
      shipped: 'Shipped',
      delivered: 'Delivered',
      markPreparing: 'Preparing', markOnWay: 'On the way', markDelivered: 'Mark delivered', cancelOrder: 'Cancel order', confirmCancelOrder: 'Cancel this order? If it has been paid, no automatic refund will be issued; you must handle the refund separately.', orderUpdated: 'Order updated'
    },
  it: {
    slogan: 'Tutto in un solo posto.',
    cartTitle: "Il mio carrello",
    cartSubtitle: "Controlla i prodotti prima di pagare.",
    continueShopping: "Continua gli acquisti",
    emptyCart: "Il carrello è vuoto",
    emptyCartDesc: "Apri un prodotto e premi «Aggiungi al carrello».",
    viewProducts: "Vedi prodotti",
    removeItem: "Rimuovi",
    estimatedSubtotal: "Subtotale stimato",
    serverCalculatesTotal: "Il server calcola l'importo definitivo quando crea l'ordine.",
    payCartCrypto: "Paga il carrello con crypto",
    productFallback: "Prodotto",
    languageLabel: "Lingua",
    legalLabel: "Informazioni legali",
    rightsReserved: "Tutti i diritti riservati",
    loginRequired: "Devi accedere",
    subSlogan: 'Compra facile. Vendi veloce. Collegando acquirenti e venditori.',
    searchPlaceholder: 'Cerca prodotti, servizi o categorie...',
    publish: 'Pubblica annuncio',
    enter: 'Accedi',
    panel: 'Pannello',
    admin: 'Admin',
    home: 'Home',
    categories: 'Categorie',
    allCategories: 'Tutte',
    latest: 'Ultimi annunci',
    recommended: 'In evidenza',
    stats: 'Una comunità in crescita',
    cta: 'Compra e vendi facilmente con UBIK2 YEMG',
    ctaSub: "Pubblica il tuo annuncio in meno di un minuto. È gratis.",
    publishFree: 'Pubblica gratis',
    explore: 'Esplora marketplace',
    contact: 'Contatta',
    whatsapp: 'WhatsApp',
    telegram: 'Telegram',
    sms: 'SMS / Chiama',
    favorites: 'Preferiti',
    share: 'Condividi',
    report: 'Segnala',
    seller: 'Venditore',
    verified: 'Verificato',
    seeStore: 'Vedi negozio',
    products: 'prodotti',
    businesses: 'negozi',
    sellers: 'venditori',
    privacyPolicy: 'Privacy',
    terms: 'Termini',
    officialContact: 'Contatto ufficiale',
    filters: 'Filtri',
    location: 'Luogo',
    priceMin: 'Prezzo min',
    priceMax: 'Prezzo max',
    date: 'Data',
    anytime: 'Qualsiasi data',
    last7: 'Ultimi 7 giorni',
    last30: 'Ultimi 30 giorni',
    last90: 'Ultimi 90 giorni',
    clear: 'Pulisci',
    apply: 'Applica',
    noResults: 'Nessun risultato',
    inStock: 'Disponibile',
    outOfStock: 'Esaurito',
    featured: 'In evidenza',
    new: 'Nuovo',
    // Crypto
    buyingWithCrypto: 'Compra con Crypto',
    invoiceExpired: 'Fattura scaduta',
    pendingPayment: 'Pagamento in attesa',
    txHashSubmitted: 'TxHash inviato - In verifica',
    paymentConfirmed: 'Pagamento confermato e approvato',
    paymentRejected: 'Pagamento rifiutato',
    sendTxHash: 'Invia hash transazione',
    txHashPlaceholder: '0x... o hash Tron (64 hex)',
    copyAddress: 'Copia indirizzo',
    receiverAddress: 'Indirizzo ricevente (solo deposito)',
    expectedAmount: 'Importo atteso',
    paymentDetails: 'Dettagli pagamento',
    orderSummary: 'Riepilogo ordine',
    verificationNote: 'L\'admin verificherà la transazione sulla blockchain. Non segnato come pagato solo inviando l\'hash.',
    pendingVerification: 'In verifica',
    verificationDesc: 'L\'admin verificherà manualmente sull\'explorer. Sarai notificato quando approvato o rifiutato.',
    paymentApproved: 'Pagamento confermato!',
    approvedDesc: 'Il tuo ordine è stato segnato come pagato. Il venditore preparerà il tuo ordine.',
    paymentRejectedDesc: 'Pagamento rifiutato',
    rejectedDesc: 'Motivo: {reason}',
    stockRestored: 'Stock ripristinato. Puoi creare un nuovo ordine.',
    invoiceExpiredDesc: 'Tempo di pagamento scaduto. Stock ripristinato.',
      accountSubtitle: 'Il tuo account personale UBIK2 YEMG',
    becomeSellerTitle: 'Hai qualcosa da vendere?',
    becomeSellerDesc: 'Diventa venditore gratuitamente e pubblica fino a 10 prodotti.',
    accountEmail: 'Email del tuo account',
    myOrdersInvoices: 'I miei ordini e fatture',
    loadingOrders: 'Caricamento degli ordini…',
    noOrders: 'Non hai ancora ordini associati a questo account.',
    orderDate: 'Data',
    orderStatus: "Stato dell'ordine",
    deliveryData: 'Dati di consegna',
    noProductDetails: 'Nessun dettaglio dei prodotti disponibile.',
    downloadInvoiceQR: 'Scarica la fattura PDF con QR',
    verifyInvoice: 'Verifica fattura',
    invoiceNumber: 'Numero fattura:',
    loadingInvoice: 'Caricamento fattura…',
    hideInvoice: 'Nascondi fattura',
    viewPaymentInvoice: 'Visualizza fattura di pagamento',
    sellerOrdersTitle: 'Ordini e consegne',
    sellerOrdersDesc: 'Aggiorna la spedizione degli ordini del tuo negozio. Puoi gestire solo gli ordini con pagamento confermato.',
    loadingSellerOrders: 'Caricamento ordini...',
    noSellerOrders: 'Non ci sono ancora ordini per questo negozio.',
    orderLabel: 'Ordine',
    dateUnavailable: 'Data non disponibile',
    paymentConfirmedLabel: 'Pagamento confermato',
    paymentPendingLabel: 'Pagamento in attesa',
    buyerConfirmedReceipt: "L'acquirente ha confermato la ricezione.",
    awaitingBuyerReceipt: "Consegna segnata. In attesa della conferma dell'acquirente.",
    shippingStatus: 'Stato della spedizione',
    trackingNumber: 'Numero di tracciamento',
    buyerNotes: "Note per l'acquirente",
    deliveryPhotos: 'Foto della consegna (massimo 4 per aggiornamento)',
    registeredPhotos: 'Foto registrate',
    shippingHistory: 'Cronologia degli stati',
    confirmDelivery: 'Conferma consegna',
    deliveryConfirmSuccess: 'Consegna confermata dal venditore.',
    deliveryConfirmError: 'Impossibile confermare la consegna.',
    saveTracking: 'Salva tracciamento',
    saving: 'Salvataggio...',
    ordersLoadError: 'Impossibile caricare gli ordini.',
    invoiceLoadError: 'Impossibile caricare la fattura.',
    receiptError: 'Impossibile confermare la ricezione.',
    hashSent: 'Hash inviato. Verifica del pagamento in attesa.',
    hashError: "Impossibile inviare l'hash.",
    qrDownloadError: 'Impossibile scaricare il QR.',
    invoiceIdMissing: 'La fattura non ha ancora un identificativo.',
    invalidInvoiceId: 'Questa fattura non ha ancora un identificativo valido.',
    trackingSaveError: 'Impossibile salvare il tracciamento.',
    addressLabel: 'Indirizzo',
    carrierPlaceholder: 'es. corriere locale',
    deliveryNotesPlaceholder: 'Informazioni sulla preparazione o consegna',
    photosWillUpload: 'Le foto selezionate saranno caricate al salvataggio. Foto già registrate:',
    personalGreeting: 'Ciao',
    basicPlan: 'Piano Base',
    premiumPlan: 'Piano Premium',
    premiumActive: 'Premium attivo',
    improvePlan: 'Migliora piano',
    newProduct: 'Nuovo prodotto',
    totalProducts: 'Prodotti totali',
    groupByCategory: 'Raggruppa per categoria',
    noOutOfStock: 'Non hai prodotti esauriti! 🎉',
    noFeaturedProducts: 'Non hai prodotti in evidenza.',
    noActiveProducts: 'Non hai prodotti attivi.',
    noPublishedProducts: 'Non hai ancora pubblicato prodotti.',
    publishFirst: 'Pubblica il primo',
    createProduct: 'Crea prodotto',
    noLogoTitle: 'Non hai ancora un logo.',
    noLogoDesc: 'Caricalo affinché gli acquirenti possano trovarti più facilmente e la tua attività abbia un aspetto professionale. Viene compresso e ottimizzato automaticamente.',
    saveWallets: 'Salva portafogli',
    walletsNoTransfers: 'Salvare questi dati non attiva trasferimenti automatici.',
    productNotVisible: 'Questo prodotto non sarà visibile nel marketplace perché non ha scorte. Modificalo e aggiungi scorte per riattivarlo.',
    edit: 'Modifica',
    product: 'Prodotto',
    total: 'Totale',
    sellerLoadingError: 'Impossibile caricare gli ordini.',
    trackingNumberLabel: 'Numero di tracciamento',
      trackingSection: 'Tracciamento della spedizione',
      statusLabel: 'Stato',
      carrierLabel: 'Corriere',
      trackingLabel: 'Tracciamento',
      newOrderStatusPrompt: 'Nuovo stato di preparazione/consegna:',
      invalidStatusMessage: 'Stato non valido. Usa uno degli stati indicati.',
      noCarrier: 'Non indicato',
      trackingPending: 'In attesa',
      shippingHistoryTitle: 'Cronologia della spedizione',
      deliveryPhotosTitle: 'Foto della consegna',
      deliveryPhotoAlt: 'Foto della consegna',
      updateLabel: 'Aggiornamento',
      carrierNotSpecified: 'Corriere non indicato',
      numberPending: 'Numero in attesa',

      preparingOrder: "Preparazione dell'ordine",
      shipped: 'Spedito',
      delivered: 'Consegnato',
      markPreparing: 'In preparazione', markOnWay: 'In consegna', markDelivered: 'Segna come consegnato', cancelOrder: 'Annulla ordine', confirmCancelOrder: 'Annullare questo ordine? Se è già stato pagato, non verrà emesso alcun rimborso automatico; dovrai gestirlo separatamente.', orderUpdated: 'Ordine aggiornato'
    },
  ru: {
    slogan: 'Всё в одном месте.',
    cartTitle: "Моя корзина",
    cartSubtitle: "Проверьте товары перед оплатой.",
    continueShopping: "Продолжить покупки",
    emptyCart: "Корзина пуста",
    emptyCartDesc: "Откройте товар и нажмите «Добавить в корзину».",
    viewProducts: "Посмотреть товары",
    removeItem: "Удалить",
    estimatedSubtotal: "Предварительная сумма",
    serverCalculatesTotal: "Сервер рассчитает окончательную сумму при создании заказа.",
    payCartCrypto: "Оплатить корзину криптовалютой",
    productFallback: "Товар",
    languageLabel: "Язык",
    legalLabel: "Правовая информация",
    rightsReserved: "Все права защищены",
    loginRequired: "Войдите в аккаунт",
    subSlogan: 'Покупайте легко. Продавайте быстро. Соединяя покупателей и продавцов.',
    searchPlaceholder: 'Поиск товаров, услуг или категорий...',
    publish: 'Разместить',
    enter: 'Войти',
    panel: 'Панель',
    admin: 'Админ',
    home: 'Главная',
    categories: 'Категории',
    allCategories: 'Все',
    latest: 'Последние',
    recommended: 'Рекомендуем',
    stats: 'Растущее сообщество',
    cta: 'Покупайте и продавайте с UBIK2 YEMG',
    ctaSub: 'Разместите объявление меньше чем за минуту. Бесплатно.',
    publishFree: 'Разместить бесплатно',
    explore: 'Изучить маркетплейс',
    contact: 'Связаться',
    whatsapp: 'WhatsApp',
    telegram: 'Telegram',
    sms: 'SMS / Звонок',
    favorites: 'Избранное',
    share: 'Поделиться',
    report: 'Жалоба',
    seller: 'Продавец',
    verified: 'Проверен',
    seeStore: 'Магазин',
    products: 'товары',
    businesses: 'магазины',
    sellers: 'продавцы',
    privacyPolicy: 'Политика',
    terms: 'Условия',
    officialContact: 'Контакты',
    filters: 'Фильтры',
    location: 'Локация',
    priceMin: 'Мин цена',
    priceMax: 'Макс цена',
    date: 'Дата',
    anytime: 'Любая дата',
    last7: '7 дней',
    last30: '30 дней',
    last90: '90 дней',
    clear: 'Очистить',
    apply: 'Применить',
    noResults: 'Ничего не найдено',
    inStock: 'В наличии',
    outOfStock: 'Нет в наличии',
    featured: 'Топ',
    new: 'Новый',
    // Crypto
    buyingWithCrypto: 'Купить криптой',
    invoiceExpired: 'Счёт истёк',
    pendingPayment: 'Оплата ожидается',
    txHashSubmitted: 'TxHash отправлен — на проверке',
    paymentConfirmed: 'Оплата подтверждена и одобрена',
    paymentRejected: 'Оплата отклонена',
    sendTxHash: 'Отправить хэш транзакции',
    txHashPlaceholder: '0x... или хэш Tron (64 hex)',
    copyAddress: 'Копировать адрес',
    receiverAddress: 'Адрес получателя (только для депозита)',
    expectedAmount: 'Ожидаемая сумма',
    paymentDetails: 'Детали оплаты',
    orderSummary: 'Сводка заказа',
    verificationNote: 'Админ проверит транзакцию в блокчейне. Не помечается как оплачено просто отсылкой хэша.',
    pendingVerification: 'На проверке',
    verificationDesc: 'Админ проверит вручную в эксплорере. Вас уведомят при одобрении или отклонении.',
    paymentApproved: 'Оплата подтверждена!',
    approvedDesc: 'Ваш заказ помечен как оплаченный. Продавец подготовит заказ.',
    paymentRejectedDesc: 'Оплата отклонена',
    rejectedDesc: 'Причина: {reason}',
    stockRestored: 'Склад восстановлен. Можно создать новый заказ.',
    invoiceExpiredDesc: 'Время оплаты истекло. Склад восстановлен.',
      accountSubtitle: 'Ваша личная учётная запись UBIK2 YEMG',
    becomeSellerTitle: 'Есть что продать?',
    becomeSellerDesc: 'Станьте продавцом бесплатно и публикуйте до 10 товаров.',
    accountEmail: 'Электронная почта аккаунта',
    myOrdersInvoices: 'Мои заказы и счета',
    loadingOrders: 'Загрузка заказов…',
    noOrders: 'У вас пока нет заказов, связанных с этой учётной записью.',
    orderDate: 'Дата',
    orderStatus: 'Статус заказа',
    deliveryData: 'Данные доставки',
    noProductDetails: 'Нет доступных сведений о товарах.',
    downloadInvoiceQR: 'Скачать счёт PDF с QR',
    verifyInvoice: 'Проверить счёт',
    invoiceNumber: 'Номер счёта:',
    loadingInvoice: 'Загрузка счёта…',
    hideInvoice: 'Скрыть счёт',
    viewPaymentInvoice: 'Посмотреть счёт на оплату',
    sellerOrdersTitle: 'Заказы и доставка',
    sellerOrdersDesc: 'Обновляйте доставку заказов магазина. Управлять можно только заказами с подтверждённой оплатой.',
    loadingSellerOrders: 'Загрузка заказов...',
    noSellerOrders: 'У этого магазина пока нет заказов.',
    orderLabel: 'Заказ',
    dateUnavailable: 'Дата недоступна',
    paymentConfirmedLabel: 'Оплата подтверждена',
    paymentPendingLabel: 'Ожидается оплата',
    buyerConfirmedReceipt: 'Покупатель подтвердил получение.',
    awaitingBuyerReceipt: 'Доставка отмечена. Ожидается подтверждение покупателя.',
    shippingStatus: 'Статус доставки',
    trackingNumber: 'Номер отслеживания',
    buyerNotes: 'Примечания для покупателя',
    deliveryPhotos: 'Фото доставки (не более 4 за обновление)',
    registeredPhotos: 'Зарегистрированные фотографии',
    shippingHistory: 'История статусов',
    confirmDelivery: 'Подтвердить доставку',
    deliveryConfirmSuccess: 'Продавец подтвердил доставку.',
    deliveryConfirmError: 'Не удалось подтвердить доставку.',
    saveTracking: 'Сохранить отслеживание',
    saving: 'Сохранение...',
    ordersLoadError: 'Не удалось загрузить заказы.',
    invoiceLoadError: 'Не удалось загрузить счёт.',
    receiptError: 'Не удалось подтвердить получение.',
    hashSent: 'Хеш отправлен. Ожидается проверка платежа.',
    hashError: 'Не удалось отправить хеш.',
    qrDownloadError: 'Не удалось скачать QR.',
    invoiceIdMissing: 'У счёта пока нет идентификатора.',
    invalidInvoiceId: 'У этого счёта пока нет действительного идентификатора.',
    trackingSaveError: 'Не удалось сохранить отслеживание.',
    addressLabel: 'Адрес',
    carrierPlaceholder: 'например, местный перевозчик',
    deliveryNotesPlaceholder: 'Информация о подготовке или доставке',
    photosWillUpload: 'Выбранные фотографии будут загружены при сохранении. Уже зарегистрировано:',
    personalGreeting: 'Здравствуйте',
    basicPlan: 'Базовый план',
    premiumPlan: 'Премиум-план',
    premiumActive: 'Премиум активен',
    improvePlan: 'Улучшить план',
    newProduct: 'Новый товар',
    totalProducts: 'Всего товаров',
    groupByCategory: 'Группировать по категории',
    noOutOfStock: 'Нет товаров, которых нет в наличии! 🎉',
    noFeaturedProducts: 'У вас нет рекомендуемых товаров.',
    noActiveProducts: 'У вас нет активных товаров.',
    noPublishedProducts: 'Вы ещё не публиковали товары.',
    publishFirst: 'Опубликуйте первый',
    createProduct: 'Создать товар',
    noLogoTitle: 'У вас пока нет логотипа.',
    noLogoDesc: 'Загрузите его, чтобы покупатели легче находили вас, а ваш бизнес выглядел профессионально. Логотип автоматически сжимается и оптимизируется.',
    saveWallets: 'Сохранить кошельки',
    walletsNoTransfers: 'Сохранение этих данных не включает автоматические переводы.',
    productNotVisible: 'Этот товар не будет виден на маркетплейсе, потому что его нет в наличии. Отредактируйте товар и добавьте остаток, чтобы снова активировать его.',
    edit: 'Изменить',
    product: 'Товар',
    total: 'Итого',
    sellerLoadingError: 'Не удалось загрузить заказы.',
    trackingNumberLabel: 'Номер отслеживания',
      trackingSection: 'Отслеживание доставки',
      statusLabel: 'Статус',
      carrierLabel: 'Перевозчик',
      trackingLabel: 'Отслеживание',
      newOrderStatusPrompt: 'Новый статус подготовки/доставки:',
      invalidStatusMessage: 'Недопустимый статус. Выберите один из указанных статусов.',
      noCarrier: 'Не указан',
      trackingPending: 'Ожидается',
      shippingHistoryTitle: 'История доставки',
      deliveryPhotosTitle: 'Фото доставки',
      deliveryPhotoAlt: 'Фото доставки',
      updateLabel: 'Обновление',
      carrierNotSpecified: 'Перевозчик не указан',
      numberPending: 'Номер ожидается',

      preparingOrder: 'Заказ готовится',
      shipped: 'Отправлен',
      delivered: 'Доставлен',
      markPreparing: 'Готовится', markOnWay: 'В пути', markDelivered: 'Отметить доставленным', cancelOrder: 'Отменить заказ', confirmCancelOrder: 'Отменить этот заказ? Если он уже оплачен, автоматический возврат не выполняется; возврат нужно оформить отдельно.', orderUpdated: 'Заказ обновлён'
    },
};
const FLAGS = { es: '🇪🇸', en: '🇬🇧', it: '🇮🇹', ru: '🇷🇺' };
const LANG_NAMES = { es: 'Español', en: 'English', it: 'Italiano', ru: 'Русский' };

// Currency display map — flags + locales for prettier formatting.
const CURRENCY_INFO = {
  CUP:  { flag: '🇨🇺', label: 'CUP',  locale: 'es-ES', fractionDigits: 0 },
  MLC:  { flag: '💳', label: 'MLC',  locale: 'es-ES', fractionDigits: 2 },
  USD:  { flag: '🇺🇸', label: 'USD',  locale: 'en-US', fractionDigits: 2 },
  EUR:  { flag: '🇪🇺', label: 'EUR',  locale: 'es-ES', fractionDigits: 2 },
  GBP:  { flag: '🇬🇧', label: 'GBP',  locale: 'en-GB', fractionDigits: 2 },
  CAD:  { flag: '🇨🇦', label: 'CAD',  locale: 'en-CA', fractionDigits: 2 },
  MXN:  { flag: '🇲🇽', label: 'MXN',  locale: 'es-MX', fractionDigits: 2 },
  USDT: { flag: '💎', label: 'USDT', locale: 'en-US', fractionDigits: 2 },
  USDC: { flag: '💠', label: 'USDC', locale: 'en-US', fractionDigits: 2 },
};
const ALL_CURRENCIES = Object.keys(CURRENCY_INFO);

const CurrencyIcon = ({ currency, className = 'h-5 w-5' }) => {
  const code = String(currency || 'CUP').toUpperCase();
  const logo = code === 'USDT'
    ? '/coins/usdt.svg'
    : code === 'USDC'
      ? '/coins/usdc.svg'
      : null;

  if (logo) {
    return (
      <img
        src={logo}
        alt={`${code} logo`}
        className={`${className} inline-block shrink-0 object-contain align-middle`}
        loading="lazy"
      />
    );
  }

  const info = CURRENCY_INFO[code] || CURRENCY_INFO.CUP;
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center text-base leading-none align-middle"
      aria-hidden="true"
    >
      {info.flag}
    </span>
  );
};

const PriceWithCurrencyIcon = ({ value, currency = 'CUP', className = '' }) => {
  const code = String(currency || 'CUP').toUpperCase();
  const info = CURRENCY_INFO[code] || CURRENCY_INFO.CUP;
  const numericValue = Number(value);
  const formatted = new Intl.NumberFormat(info.locale, {
    minimumFractionDigits: info.fractionDigits,
    maximumFractionDigits: info.fractionDigits,
  }).format(Number.isFinite(numericValue) ? numericValue : 0);

  return (
    <span className={`inline-flex items-center gap-1 ${className}`}>
      <span>{formatted}</span>
      <CurrencyIcon currency={code} />
      <span>{info.label}</span>
    </span>
  );
};

const formatPrice = (n, currency = 'CUP') => {
  const num = Number(n || 0);
  const code = String(currency || 'CUP').toUpperCase();
  const info = CURRENCY_INFO[code] || CURRENCY_INFO.CUP;
  const formatted = new Intl.NumberFormat(info.locale, {
    minimumFractionDigits: info.fractionDigits,
    maximumFractionDigits: info.fractionDigits,
  }).format(num);

  return `${formatted} ${info.label}`;
};

// === Cloudinary thumbnail helper ===
// Injects a transformation segment into a Cloudinary URL so we serve tiny, optimized
// thumbnails (WebP/AVIF auto, auto-quality) instead of full-size logos. Falls back to
// the original URL if it is not a Cloudinary image.
const cdnThumb = (url, size = 200) => {
  if (!url || typeof url !== 'string') return url;
  if (!url.includes('res.cloudinary.com')) return url;
  // Avoid double-applying transformations.
  if (url.includes('/c_fill,') || url.includes(`/w_${size},`)) return url;
  return url.replace('/upload/', `/upload/c_fill,w_${size},h_${size},f_auto,q_auto/`);
};


// === Centralized contact links for "Contactar vendedor" buttons ===
// Builds a professional, dynamic message and detects which channels the seller has.
// Returns { msg, encoded, wa, tg, sms, waLink, tgLink, smsLink, anyAvailable }.
const buildContactLinks = (p) => {
  if (!p) return { anyAvailable: false };
  const b = p.business || {};
  const cleanPhone = (s) => String(s || '').replace(/[^0-9+]/g, '').replace(/^\+/, '');
  const wa = cleanPhone(b.whatsapp);
  const tgRaw = (b.telegram || '').trim();
  // El teléfono solo se habilita si el vendedor lo configuró explícitamente.
  const phoneRaw = String(b.sms || '').trim();
  const phone = phoneRaw.replace(/[^0-9+]/g, '');
  const sms = cleanPhone(phoneRaw);

  const name = p.name || 'tu producto';
  const price = formatPrice(p.price, p.currency);
  const location = (p.location || b.location || '').trim() || 'Cuba';

  // Professional template — kept compact, emoji-friendly, mobile-first
  const msg =
    `Hola 👋, vi tu producto en UBIK2:\n\n` +
    `🛒 ${name}\n` +
    `💲 Precio: ${price}\n` +
    `📍 Ubicación: ${location}\n\n` +
    `Me interesa obtener más información. ¿Sigue disponible?`;
  const encoded = encodeURIComponent(msg);

  // WhatsApp: wa.me link with prefilled text
  const waLink = wa ? `https://wa.me/${wa}?text=${encoded}` : '';
  // Telegram: t.me/<username> — Telegram doesn't support prefilled text via deep link reliably,
  // so we open the chat directly. Username can be "@user" or "user".
  const tgUser = tgRaw.replace(/^@/, '').replace(/^https?:\/\/(t\.me|telegram\.me)\//i, '');
  // Telegram puede ignorar el texto prellenado según el cliente; WhatsApp permanece intacto.
  const tgLink = tgUser ? `https://t.me/${tgUser}?text=${encoded}` : '';
  // SMS: spec is sms:NUMBER?body=... (iOS uses `&body=`, Android `?body=`; ?body works on both).
  const phoneLink = phone ? `tel:${phone}` : '';
  const smsLink = sms ? `sms:${sms}?body=${encoded}` : '';

  return {
    msg, encoded,
    wa, tg: tgUser, phone, sms,
    waLink, tgLink, phoneLink, smsLink,
    anyAvailable: !!(waLink || tgLink || phoneLink || smsLink),
  };
};

const timeAgo = (iso) => {
  if (!iso) return '';
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return 'ahora';
  if (diff < 3600) return `${Math.floor(diff / 60)}min`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  if (diff < 604800) return `${Math.floor(diff / 86400)}d`;
  return new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
};

// Resilient API helper with timeout + automatic retry (network-friendly for Cuba)
function api(path, { method = 'GET', body, token, timeout = 10000, retries = 1, signal } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const doFetch = (attempt) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeout);
    if (signal) signal.addEventListener('abort', () => ctrl.abort());
    return fetch(`${API}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    })
      .then(async (r) => {
        clearTimeout(timer);
        const data = await r.json().catch(() => ({}));
        if (!r.ok) {
          const details = data.details && typeof data.details === 'object'
            ? Object.entries(data.details)
                .map(([field, messages]) =>
                  `${field}: ${Array.isArray(messages) ? messages.join(', ') : String(messages)}`
                )
                .join('; ')
            : '';
          throw new Error(details
            ? `${data.error || `Error ${r.status}`} — ${details}`
            : (data.error || `Error ${r.status}`));
        }
        return data;
      })
      .catch((err) => {
        clearTimeout(timer);
        const isAbort = err?.name === 'AbortError';
        const isNetwork = err?.message === 'Failed to fetch' || err?.message?.includes('NetworkError');
        // Only retry on GET for transient network failures or timeouts
        if (attempt < retries && method === 'GET' && (isAbort || isNetwork)) {
          return new Promise((resolve) => setTimeout(resolve, 800 * (attempt + 1))).then(() => doFetch(attempt + 1));
        }
        if (isAbort) throw new Error('La conexión es lenta. Intenta de nuevo.');
        throw err;
      });
  };
  return doFetch(0);
}

// Detect slow connection (2G/slow-2g) to auto-enable data saver
function detectSlowConnection() {
  if (typeof navigator === 'undefined') return false;
  const c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  if (!c) return false;
  if (c.saveData) return true;
  return ['slow-2g', '2g'].includes(c.effectiveType);
}

const App = () => {
  // === State ===
  const [view, setView] = useState('home');
  const [sellerNavSection, setSellerNavSection] = useState('panel');
  const [sellerDashboardSection, setSellerDashboardSection] = useState('summary');
  const [buyerHomeSection, setBuyerHomeSection] = useState('home');
  const [productId, setProductId] = useState(null);
  const [businessId, setBusinessId] = useState(null);

  const [token, setToken] = useState(null);
  const [user, setUser] = useState(null);
  const [business, setBusiness] = useState(null);

  const [products, setProducts] = useState([]);
  const [isOnline, setIsOnline] = useState(true);
  const [offlineCatalogSavedAt, setOfflineCatalogSavedAt] = useState(null);
  const [usingOfflineCatalog, setUsingOfflineCatalog] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const updateConnection = () => setIsOnline(navigator.onLine);
    window.addEventListener('online', updateConnection);
    window.addEventListener('offline', updateConnection);
    updateConnection();
    return () => {
      window.removeEventListener('online', updateConnection);
      window.removeEventListener('offline', updateConnection);
    };
  }, []);
  const [featured, setFeatured] = useState([]);
  const [categories, setCategories] = useState([]);
  const [businessTypes, setBusinessTypes] = useState([]);
  const [stats, setStats] = useState({ productsCount: 0, businessesCount: 0, usersCount: 0, servicesCount: 0, activeBusinessesCount: 0 });
  const [settings, setSettings] = useState(null);
  const [monetizationFeatures, setMonetizationFeatures] = useState({
    affiliatesEnabled: false, advertisingEnabled: false, brandCampaignsEnabled: false,
  });

  const [query, setQuery] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [category, setCategory] = useState('');
  const [filters, setFilters] = useState({ location: '', businessName: '', country: '', province: '', municipality: '', businessType: '', subcategory: '', currency: '', physicalOnly: false, priceMin: '', priceMax: '', since: '', featuredOnly: false, availableOnly: true });
  const [loading, setLoading] = useState(false);

  // === Cuba/100K optimizations ===
  const [dataSaver, setDataSaver] = useState(false); // hides images, uses lite payloads
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  // === Search autocomplete ===
  const [suggestions, setSuggestions] = useState([]);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [suggestLoading, setSuggestLoading] = useState(false);

  // === Featured businesses for home ===
  const [topBusinesses, setTopBusinesses] = useState([]);

  const PAGE_SIZE = 12;

  const [lang, setLang] = useState('es');
  const [dark, setDark] = useState(false);
  const [favorites, setFavorites] = useState([]);
  const [cart, setCart] = useState([]);

  // Dialogs
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState('login');
  const [authForm, setAuthForm] = useState({
    accountType: 'buyer', // 'buyer' | 'seller'
    email: '', password: '', name: '',
    businessName: '', whatsapp: '', telegram: '', sms: '',
    location: '', description: '', logo: '',
  });
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotStep, setForgotStep] = useState(1);
  const [forgotData, setForgotData] = useState({ email: '', token: '', newPassword: '' });
  const [planOpen, setPlanOpen] = useState(false);
  const [paymentForm, setPaymentForm] = useState({ method: 'usdc', reference: '', screenshot: '' });
  const [productOpen, setProductOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const emptyProduct = {
    name: '', price: '', description: '', category: 'electronica', subcategory: '', stock: 1, image: '',
    available: true, featured: false, location: '', currency: 'CUP',
    showPublicContact: true, province: '', municipality: '', address: '', openingHours: '', closingHours: '',
    allowedPaymentMethods: [], taxMode: 'inherit', taxPercent: 0,
  };
  const [productForm, setProductForm] = useState(emptyProduct);
  const [legalOpen, setLegalOpen] = useState(null); // 'privacy' | 'terms' | 'contact'
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState(null);
  const [reportForm, setReportForm] = useState({ reason: '', details: '' });

  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [upgradeForm, setUpgradeForm] = useState({
    businessName: '', whatsapp: '', telegram: '', sms: '', location: '', description: '', logo: '',
  });

  const [detail, setDetail] = useState(null);
  const [bizDetail, setBizDetail] = useState(null);
  const [myProducts, setMyProducts] = useState([]);

  // Crypto checkout
  const [checkoutOrder, setCheckoutOrder] = useState(null);
  const [checkoutInvoice, setCheckoutInvoice] = useState(null);
  const [checkoutTxHash, setCheckoutTxHash] = useState('');
  const [checkoutSubmitting, setCheckoutSubmitting] = useState(false);
  const [cryptoConfig, setCryptoConfig] = useState(null);
  const [cryptoSelectorOpen, setCryptoSelectorOpen] = useState(false);
  const [cryptoSelectedKey, setCryptoSelectedKey] = useState('');
  const [checkoutPaymentMethod, setCheckoutPaymentMethod] = useState('crypto');
  const [cryptoPendingCheckout, setCryptoPendingCheckout] = useState(null);
  const [checkoutBusiness, setCheckoutBusiness] = useState(null);
  const [deliveryMethod, setDeliveryMethod] = useState('pickup');
  const canUseHomeDelivery = user?.plan === 'premium' && checkoutBusiness?.deliveryEnabled === true;
  const [cryptoRecipientData, setCryptoRecipientData] = useState({
    recipientId: '', name: '', address: '', email: '', phone: '',
    province: '', municipality: '',
  });

  // Admin
  const [adminData, setAdminData] = useState({ payments: [], users: [], products: [], stats: null, reports: [], orders: [], transfermovilEvents: [], carriers: [], smsGatewayDevices: [] });
  const [adminTab, setAdminTab] = useState('overview');
  const [adminSettings, setAdminSettings] = useState(null);

  const t = useMemo(() => TRANSLATIONS[lang] || TRANSLATIONS.es, [lang]);

  const getOrderStatusLabel = (status) => {
    const labels = {
      es: {
        pending_payment: 'Pago pendiente',
        paid: 'Pagado',
        auto_approved: 'Pago aprobado',
        processing: 'Preparando pedido',
        shipped: 'Enviado',
        delivered: 'Entregado',
        payment_failed: 'Pago fallido',
        cancelled: 'Cancelado',
        canceled: 'Cancelado',
        refunded: 'Reembolsado',
        confirmed_pending_release: 'Pago confirmado, pendiente de liberación',
        blocked_payment_verification: 'Verificación del pago bloqueada',
      },
      en: {
        pending_payment: 'Payment pending',
        paid: 'Paid',
        auto_approved: 'Payment approved',
        processing: 'Preparing order',
        shipped: 'Shipped',
        delivered: 'Delivered',
        payment_failed: 'Payment failed',
        cancelled: 'Cancelled',
        canceled: 'Cancelled',
        refunded: 'Refunded',
        confirmed_pending_release: 'Payment confirmed, awaiting release',
        blocked_payment_verification: 'Payment verification blocked',
      },
      it: {
        pending_payment: 'Pagamento in attesa',
        paid: 'Pagato',
        auto_approved: 'Pagamento approvato',
        processing: 'Preparazione dell’ordine',
        shipped: 'Spedito',
        delivered: 'Consegnato',
        payment_failed: 'Pagamento non riuscito',
        cancelled: 'Annullato',
        canceled: 'Annullato',
        refunded: 'Rimborsato',
        confirmed_pending_release: 'Pagamento confermato, in attesa di rilascio',
        blocked_payment_verification: 'Verifica del pagamento bloccata',
      },
      ru: {
        pending_payment: 'Ожидается оплата',
        paid: 'Оплачено',
        auto_approved: 'Платёж подтверждён',
        processing: 'Заказ готовится',
        shipped: 'Отправлен',
        delivered: 'Доставлен',
        payment_failed: 'Ошибка оплаты',
        cancelled: 'Отменён',
        canceled: 'Отменён',
        refunded: 'Возвращён',
        confirmed_pending_release: 'Оплата подтверждена, ожидается разблокировка',
        blocked_payment_verification: 'Проверка платежа заблокирована',
      },
    };

    return labels[lang]?.[status] || status || '—';
  };


  // === Boot ===
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const t = localStorage.getItem('ubik2_token');
    if (t) setToken(t);
    const queryRef = new URLSearchParams(window.location.search).get('ref');
    const savedRefAt = Number(localStorage.getItem('ubik2_affiliate_at') || 0);
    let affiliateCode = localStorage.getItem('ubik2_affiliate_code') || '';
    if (queryRef && /^[A-F0-9]{12}$/i.test(queryRef)) {
      affiliateCode = queryRef.toUpperCase();
      localStorage.setItem('ubik2_affiliate_code', affiliateCode);
      localStorage.setItem('ubik2_affiliate_at', String(Date.now()));
      const eventId = window.crypto?.randomUUID?.() || (Date.now() + '-' + Math.random().toString(16).slice(2));
      fetch('/api/affiliates/track/' + affiliateCode, { method: 'POST', headers: { 'X-Event-Id': eventId } }).catch(() => {});
    } else if (affiliateCode && (!savedRefAt || Date.now() - savedRefAt > 30 * 86400000)) {
      localStorage.removeItem('ubik2_affiliate_code');
      localStorage.removeItem('ubik2_affiliate_at');
      affiliateCode = '';
    }
    const sLang = localStorage.getItem('ubik2_lang');
    if (sLang && TRANSLATIONS[sLang]) setLang(sLang);
    const sDark = localStorage.getItem('ubik2_dark') === '1';
    setDark(sDark);
    document.documentElement.classList.toggle('dark', sDark);
    // Data saver: explicit pref wins; otherwise auto-detect slow conns
    const dsStored = localStorage.getItem('ubik2_data_saver');
    if (dsStored === '1') setDataSaver(true);
    else if (dsStored === '0') setDataSaver(false);
    else if (detectSlowConnection()) {
      setDataSaver(true);
      toast.success('Detectamos conexión lenta. Activamos modo ahorro de datos.', { duration: 4500 });
    }
    try {
      const fav = JSON.parse(localStorage.getItem('ubik2_favs') || '[]');
      setFavorites(Array.isArray(fav) ? fav : []);
    } catch {}
    try {
      const savedCart = JSON.parse(localStorage.getItem('ubik2_cart') || '[]');
      setCart(Array.isArray(savedCart) ? savedCart.filter((item) => item?.product?.id && Number(item.quantity) > 0) : []);
    } catch { setCart([]); }
    (async () => {
      try {
        const st = await api('/stats');
        setStats(st);
        if (st && (st.productsCount === 0 || st.businessesCount === 0)) {
          await api('/seed', { method: 'POST' }).catch(() => {});
          api('/stats').then((d) => setStats(d)).catch(() => {});
        }
      } catch {}
    })();
    api('/categories').then((d) => { setCategories(d.categories || []); setBusinessTypes(d.businessTypes || []); }).catch(() => {});
    api('/settings').then((d) => setSettings(d)).catch(() => {});
    api('/monetization/features')
      .then((d) => setMonetizationFeatures({
        affiliatesEnabled: false, advertisingEnabled: false, brandCampaignsEnabled: false,
        ...(d.features || {}),
      }))
      .catch(() => setMonetizationFeatures({
        affiliatesEnabled: false, advertisingEnabled: false, brandCampaignsEnabled: false,
      }));
  }, []);

  // === Live stats: refresh every 30s while the tab is visible (cheap, cached endpoint) ===
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const tick = () => {
      if (document.visibilityState !== 'visible') return;
      api('/stats').then((d) => setStats(d)).catch(() => {});
    };
    const id = setInterval(tick, 30000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    localStorage.setItem('ubik2_lang', lang);
  }, [lang]);

  // === Detect query params from shared links / email recovery ===
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const params = new URLSearchParams(window.location.search);
      const rt = params.get('reset_token');
      const sharedProductId = params.get('product');
      const sharedBusinessId = params.get('business');
      let cleaned = false;

      if (rt) {
        setForgotData((f) => ({ ...f, token: rt, newPassword: '' }));
        setForgotStep(2);
        setForgotOpen(true);
        cleaned = true;
      }
      if (sharedProductId) {
        setProductId(sharedProductId);
        setView('product');
        setDetail(null);
        api(`/products/${sharedProductId}`).then((d) => setDetail(d.product)).catch(() => {});
        cleaned = true;
      } else if (sharedBusinessId) {
        setBusinessId(sharedBusinessId);
        setView('business');
        setBizDetail(null);
        api(`/businesses/${sharedBusinessId}`).then((d) => setBizDetail(d)).catch(() => {});
        cleaned = true;
      }

      if (cleaned) {
        const url = new URL(window.location.href);
        url.searchParams.delete('reset_token');
        url.searchParams.delete('product');
        url.searchParams.delete('business');
        window.history.replaceState({}, '', url.pathname + (url.search || '') + url.hash);
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem('ubik2_dark', dark ? '1' : '0');
  }, [dark]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    localStorage.setItem('ubik2_data_saver', dataSaver ? '1' : '0');
  }, [dataSaver]);

  useEffect(() => {
    if (!token) { setUser(null); setBusiness(null); return; }
    api('/auth/me', { token })
      .then((d) => { setUser(d.user); setBusiness(d.business); })
      .catch(() => { setToken(null); localStorage.removeItem('ubik2_token'); });
  }, [token]);

  // === Fetch products ===
  const buildQuery = useCallback((extra = {}) => {
    const params = new URLSearchParams();
    if (query) params.set('q', query);
    if (category) params.set('category', category);
    if (filters.location) params.set('location', filters.location);
    if (filters.businessName) params.set('businessName', filters.businessName);
    if (filters.country) params.set('country', filters.country);
    if (filters.province) params.set('province', filters.province);
    if (filters.municipality) params.set('municipality', filters.municipality);
    if (filters.businessType) params.set('businessType', filters.businessType);
    if (filters.subcategory) params.set('subcategory', filters.subcategory);
    if (filters.currency) params.set('currency', filters.currency);
    if (filters.physicalOnly) params.set('physicalOnly', 'true');
    if (filters.priceMin) params.set('priceMin', filters.priceMin);
    if (filters.priceMax) params.set('priceMax', filters.priceMax);
    if (filters.since) params.set('since', filters.since);
    if (filters.featuredOnly) params.set('featured', 'true');
    // Data saver mode: ask backend to skip heavy base64 images
    if (dataSaver) params.set('lite', 'true');
    params.set('limit', String(PAGE_SIZE));
    Object.entries(extra).forEach(([k, v]) => params.set(k, v));
    return params.toString();
  }, [query, category, filters, dataSaver]);

  const refreshHome = useCallback(() => {
    setLoading(true);
    setPage(1);
    const hasFiltersOrQuery = !!(
      query || category || filters.location || filters.priceMin || filters.priceMax ||
      filters.since || filters.country || filters.province || filters.municipality ||
      filters.businessName || filters.businessType || filters.subcategory ||
      filters.currency || filters.physicalOnly || filters.featuredOnly || filters.availableOnly === false
    );
    const mainQ = buildQuery({ page: '1' });
    const featQ = dataSaver ? '/products?featured=true&lite=true&limit=8' : '/products?featured=true&limit=12';

    Promise.all([
      api(`/products?${mainQ}`),
      hasFiltersOrQuery ? Promise.resolve({ products: [], hasMore: false }) : api(featQ),
      hasFiltersOrQuery ? Promise.resolve({ businesses: [] }) : api('/businesses?limit=12'),
    ])
      .then(([all, feat, biz]) => {
        // No sustituir el catálogo local con respuestas incompletas.
        if (
          !all || !Array.isArray(all.products) ||
          !feat || !Array.isArray(feat.products) ||
          !biz || !Array.isArray(biz.businesses)
        ) {
          throw new Error('La API devolvió un catálogo incompleto. Se conservarán los datos anteriores.');
        }

        const nextProducts = all.products;
        const nextFeatured = feat.products;
        const nextBusinesses = biz.businesses;
        setProducts(nextProducts);
        setHasMore(!!all.hasMore);
        setFeatured(nextFeatured);
        setTopBusinesses(nextBusinesses);
        setUsingOfflineCatalog(false);
        setOfflineCatalogSavedAt(Date.now());

        // Guardamos únicamente el catálogo general, nunca resultados filtrados.
        if (!hasFiltersOrQuery) {
          void writeOfflineCatalog({
            products: nextProducts,
            featured: nextFeatured,
            topBusinesses: nextBusinesses,
            hasMore: !!all.hasMore
          });
        }
      })
      .catch(async (error) => {
        if (!hasFiltersOrQuery) {
          const saved = await readOfflineCatalog();
          if (saved && Array.isArray(saved.products)) {
            setProducts(saved.products);
            setFeatured(Array.isArray(saved.featured) ? saved.featured : []);
            setTopBusinesses(Array.isArray(saved.topBusinesses) ? saved.topBusinesses : []);
            setHasMore(false);
            setPage(1);
            setUsingOfflineCatalog(true);
            setOfflineCatalogSavedAt(saved.savedAt || null);
            return;
          }
        }
        toast.error(
          typeof navigator !== 'undefined' && !navigator.onLine
            ? 'Sin conexión y todavía no hay un catálogo guardado en este dispositivo.'
            : (error?.message || 'No se pudo cargar el catálogo.')
        );
      })
      .finally(() => setLoading(false));
  }, [buildQuery, query, category, filters, dataSaver]);

  const loadMore = useCallback(() => {
    if (loadingMore || !hasMore || !isOnline) return;
    setLoadingMore(true);
    const next = page + 1;
    const mainQ = buildQuery({ page: String(next) });
    api(`/products?${mainQ}`)
      .then((d) => {
        // No avanzar la paginación con una respuesta incompleta.
        if (!d || !Array.isArray(d.products)) {
          throw new Error('La API devolvió una página incompleta. Se conservarán los productos anteriores.');
        }

        const updatedProducts = [...products, ...d.products];
        setProducts(updatedProducts);
        setHasMore(!!d.hasMore);
        setPage(next);

        const hasActiveFilters = !!(
          query || category || filters.location || filters.priceMin ||
          filters.priceMax || filters.since || filters.country ||
          filters.province || filters.municipality || filters.businessName ||
          filters.businessType || filters.subcategory || filters.currency ||
          filters.physicalOnly || filters.featuredOnly ||
          filters.availableOnly === false
        );

        if (!hasActiveFilters) {
          void writeOfflineCatalog({
            products: updatedProducts,
            featured,
            topBusinesses,
            hasMore: !!d.hasMore
          });
        }
      })
      .catch((e) => toast.error(e.message))
      .finally(() => setLoadingMore(false));
  }, [
    loadingMore, hasMore, page, buildQuery, products, featured,
    topBusinesses, query, category, filters, isOnline
  ]);

  // === Autocomplete (debounced) ===
  useEffect(() => {
    let cancelled = false;
    const q = (searchInput || '').trim();

    if (q.length < 2) {
      setSuggestions([]);
      setSuggestLoading(false);
      return () => { cancelled = true; };
    }

    setSuggestLoading(true);
    const ctrl = new AbortController();

    const timer = setTimeout(() => {
      api(`/search/suggest?q=${encodeURIComponent(q)}`, {
        signal: ctrl.signal,
        retries: 0,
        timeout: 4000
      })
        .then((d) => {
          if (!cancelled) setSuggestions(d.suggestions || []);
        })
        .catch(() => {
          if (!cancelled && !ctrl.signal.aborted) setSuggestions([]);
        })
        .finally(() => {
          if (!cancelled) setSuggestLoading(false);
        });
    }, 280); // debounce ~280ms — gentle on Cuban networks

    return () => {
      cancelled = true;
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [searchInput]);

  const onSuggestionClick = useCallback((s) => {
    setSuggestOpen(false);
    setSearchInput('');
    if (s.type === 'category') {
      setCategory(s.value);
      setQuery('');
      setView('home');
    } else if (s.type === 'product') {
      // Fetch product detail like openProduct does (was the bug)
      setProductId(s.value); setView('product'); setDetail(null);
      api(`/products/${s.value}`).then((d) => setDetail(d.product)).catch((e) => toast.error(e.message));
    } else if (s.type === 'business') {
      setBusinessId(s.value); setView('business'); setBizDetail(null);
      api(`/businesses/${s.value}`).then((d) => setBizDetail(d)).catch((e) => toast.error(e.message));
    }
  }, []);

  useEffect(() => {
    if (view === 'home') refreshHome();
  }, [view, refreshHome]);

  // Al recuperar Internet, actualizar automáticamente el catálogo principal.
  useEffect(() => {
    const handleOnline = () => {
      if (view === 'home') refreshHome();
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [view, refreshHome]);

  // === Auth ===
  const handleAuth = async (e) => {
    e?.preventDefault();
    try {
      if (authMode === 'register') {
        if (!authForm.email || !authForm.password) return toast.error('Email y contraseña requeridos');
        if (authForm.accountType === 'seller' && (!authForm.businessName || !authForm.whatsapp)) {
          return toast.error('Para vender necesitas nombre del negocio y WhatsApp');
        }
        if (authForm.accountType === 'buyer' && !authForm.name) {
          return toast.error('Tu nombre es requerido');
        }
        const d = await api('/auth/register', { method: 'POST', body: authForm });
        localStorage.setItem('ubik2_token', d.token);
        setToken(d.token);
        setAuthOpen(false);
        toast.success(authForm.accountType === 'seller' ? '¡Bienvenido a UBIK2 YEMG!' : '¡Cuenta creada! Ya puedes guardar favoritos y contactar vendedores.');
        if (authForm.accountType === 'seller') setView('dashboard');
      } else {
        const d = await api('/auth/login', {
          method: 'POST',
          body: { email: authForm.email, password: authForm.password },
        });
        localStorage.setItem('ubik2_token', d.token);
        setToken(d.token);
        setAuthOpen(false);
        toast.success('Sesión iniciada');
      }
    } catch (err) {
      toast.error(err.message);
    }
  };

  // Upgrade buyer to seller
  const upgradeSeller = async (data) => {
    try {
      const d = await api('/auth/upgrade-seller', { method: 'POST', token, body: data });
      setUser(d.user);
      setBusiness(d.business);
      toast.success(d.message);
      setUpgradeOpen(false);
      setView('dashboard');
    } catch (err) {
      toast.error(err.message);
    }
  };
  const logout = () => {
    localStorage.removeItem('ubik2_token');
    setToken(null);
    setView('home');
    toast.success('Sesión cerrada');
  };

  // === Favorites ===
  const toggleFav = (id) => {
    setFavorites((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      localStorage.setItem('ubik2_favs', JSON.stringify(next));
      return next;
    });
  };

  // === Share ===
  const shareProduct = async (p) => {
    // SEO-friendly URL — server-rendered with OpenGraph metadata so WhatsApp/FB preview shows the product image+price.
    const url = `${window.location.origin}/product/${p.id}`;
    const currency = String(p.currency || 'CUP').toUpperCase();
    const rate = Number(settings?.usdRate);
    const hasCupApproximation =
      ['USD', 'USDT', 'USDC'].includes(currency) &&
      Number(p.price) > 0 &&
      Number.isFinite(rate) &&
      rate > 0;
    const cupApproximation = hasCupApproximation
      ? ` — ≈ ${new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 }).format(Number(p.price) * rate)} CUP`
      : '';
    const text = `${p.name} — ${formatPrice(p.price, p.currency)}${cupApproximation}`;
    if (navigator.share) {
      try { await navigator.share({ title: p.name, text, url }); return; } catch {}
    }
    try { await navigator.clipboard.writeText(url); toast.success('Enlace copiado'); }
    catch { toast.error('No se pudo compartir'); }
  };

  const shareBusiness = async (b) => {
    if (!b?.id) return;
    // SEO-friendly URL — server-rendered with OpenGraph metadata (logo, name, description).
    const url = `${window.location.origin}/b/${b.id}`;
    const text = b.description ? `${b.name} — ${b.description.slice(0, 120)}` : b.name;
    if (navigator.share) {
      try { await navigator.share({ title: b.name, text, url }); return; } catch {}
    }
    try { await navigator.clipboard.writeText(url); toast.success('Enlace del negocio copiado'); }
    catch { toast.error('No se pudo compartir'); }
  };

  // === Owner self-edit logo ===
  // Sends the new logo to /api/businesses/<id> (the backend uploads it to Cloudinary
  // and returns the CDN URL). Updates local state so the new logo appears instantly.
  const updateMyLogo = async (dataUrl) => {
    if (!business?.id) return;
    try {
      const updated = await api(`/businesses/${business.id}`, {
        method: 'PUT',
        token,
        body: { logo: dataUrl },
      });
      const newBiz = updated?.business || { ...business, logo: dataUrl };
      setBusiness(newBiz);
      toast.success('Logo actualizado');
    } catch (e) {
      toast.error(e?.message || 'No se pudo actualizar el logo');
    }
  };

  // === Product CRUD ===
  const compressImage = (file, maxSize = 1200, quality = 0.82) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onload = (e) => {
        const img = new Image();
        img.onerror = reject;
        img.onload = () => {
          let { width, height } = img;
          if (width > maxSize || height > maxSize) {
            if (width >= height) { height = Math.round((height * maxSize) / width); width = maxSize; }
            else { width = Math.round((width * maxSize) / height); height = maxSize; }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width; canvas.height = height;
          canvas.getContext('2d').drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    });


  // Logo-specific compressor: 512x512 max, WebP first with JPEG fallback for older browsers.
  // Logos are decorative thumbnails — we never need full HD here.
  const compressLogo = (file, maxSize = 512) =>
    new Promise((resolve, reject) => {
      if (!file) return reject(new Error('Archivo vacío'));
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onload = (e) => {
        const img = new Image();
        img.onerror = reject;
        img.onload = () => {
          let { width, height } = img;
          if (width > maxSize || height > maxSize) {
            if (width >= height) { height = Math.round((height * maxSize) / width); width = maxSize; }
            else { width = Math.round((width * maxSize) / height); height = maxSize; }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width; canvas.height = height;
          canvas.getContext('2d').drawImage(img, 0, 0, width, height);
          // Try WebP first (~30% smaller). Fall back to JPEG if the browser refuses.
          let out = null;
          try { out = canvas.toDataURL('image/webp', 0.85); } catch { out = null; }
          if (!out || !out.startsWith('data:image/webp')) {
            out = canvas.toDataURL('image/jpeg', 0.85);
          }
          resolve(out);
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    });

  const onProductImageFile = async (file) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) return toast.error('Solo se permiten imágenes');
    if (file.size > 8 * 1024 * 1024) return toast.error('La imagen debe pesar menos de 8MB');
    try {
      toast.loading('Procesando imagen...', { id: 'img' });
      const dataUrl = await compressImage(file);
      setProductForm((p) => ({ ...p, image: dataUrl }));
      toast.success('Imagen lista', { id: 'img' });
    } catch { toast.error('Error procesando la imagen', { id: 'img' }); }
  };

  const onScreenshotFile = (file) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) return toast.error('Máx 2MB');
    const reader = new FileReader();
    reader.onload = (e) => setPaymentForm((p) => ({ ...p, screenshot: e.target.result }));
    reader.readAsDataURL(file);
  };

  const openProductCreate = () => {
    setEditingProduct(null);
    setProductForm({ ...emptyProduct, location: business?.location || '', allowedPaymentMethods: getAvailableBusinessPaymentMethods(business) });
    setProductOpen(true);
  };
  const openProductEdit = (p) => {
    setEditingProduct(p);
    setProductForm({
      name: p.name, price: p.price, description: p.description || '', category: p.category, subcategory: p.subcategory || '',
      stock: p.stock, image: p.image || '', available: p.available, featured: !!p.featured,
      location: p.location || '', currency: p.currency || 'CUP',
      showPublicContact: p.showPublicContact !== false, // default true for legacy products
      province: p.province || '', municipality: p.municipality || '', address: p.address || '',
      openingHours: p.openingHours || '', closingHours: p.closingHours || '',
      allowedPaymentMethods: Array.isArray(p.allowedPaymentMethods) ? p.allowedPaymentMethods : getAvailableBusinessPaymentMethods(business),
      taxMode: p.taxPercent === null || p.taxPercent === undefined ? 'inherit' : 'custom',
      taxPercent: p.taxPercent ?? 0,
    });
    setProductOpen(true);
  };
  const submitProduct = async (e) => {
    e?.preventDefault();
    try {
      if (productForm.taxMode === 'custom' && String(productForm.taxPercent ?? '').trim() === '') {
        return toast.error('Introduce una tasa individual válida o selecciona heredar el impuesto general.');
      }
      const payload = { ...productForm, price: Number(productForm.price), stock: Number(productForm.stock), taxPercent: productForm.taxMode === 'custom' ? Number(productForm.taxPercent) : null };
      delete payload.taxMode;
      if (editingProduct) {
        await api(`/products/${editingProduct.id}`, { method: 'PUT', token, body: payload });
        toast.success('Producto actualizado');
      } else {
        await api('/products', { method: 'POST', token, body: payload });
        toast.success('Producto publicado');
      }
      setProductOpen(false);
      loadMyProducts();
      refreshHome();
    } catch (err) { toast.error(err.message); }
  };
  const deleteProduct = async (id) => {
    if (!confirm('¿Eliminar este producto?')) return;
    try {
      await api(`/products/${id}`, { method: 'DELETE', token });
      toast.success('Producto eliminado');
      loadMyProducts();
      refreshHome();
    } catch (err) { toast.error(err.message); }
  };

  const loadMyProducts = useCallback(() => {
    if (!token) return;
    api('/my/products', { token }).then((d) => setMyProducts(d.products || [])).catch(() => {});
  }, [token]);
  useEffect(() => { if (view === 'dashboard') loadMyProducts(); }, [view, loadMyProducts]);

  // === Detail nav ===
  const openProduct = async (id) => {
    setProductId(id); setView('product'); setDetail(null);
    try { const d = await api(`/products/${id}`); setDetail(d.product); }
    catch (e) { toast.error(e.message); }
  };
  const openBusiness = async (id) => {
    setBusinessId(id); setView('business'); setBizDetail(null);
    try { const d = await api(`/businesses/${id}`); setBizDetail(d); }
    catch (e) { toast.error(e.message); }
  };

  // === Plan ===
  const requestPremium = async () => {
    try {
      await api('/subscription', {
        method: 'POST', token,
        body: { plan: 'premium', ...paymentForm },
      });
      toast.success('Solicitud enviada. Un admin revisará tu pago.');
      setPlanOpen(false);
      setPaymentForm({ method: 'usdc', reference: '', screenshot: '' });
    } catch (err) { toast.error(err.message); }
  };

  // === Forgot ===
  const requestForgot = async () => {
    try {
      if (!forgotData.email) return toast.error('Ingresa tu email');
      await api('/auth/forgot', { method: 'POST', body: { email: forgotData.email } });
      toast.success('Revisa tu correo. Si está registrado, te enviamos instrucciones.');
      setForgotStep(2);
    } catch (err) { toast.error(err.message); }
  };
  const submitReset = async () => {
    try {
      await api('/auth/reset', { method: 'POST', body: { token: forgotData.token, newPassword: forgotData.newPassword } });
      toast.success('Contraseña actualizada');
      setForgotOpen(false); setForgotStep(1); setForgotData({ email: '', token: '', newPassword: '' });
      setAuthMode('login'); setAuthOpen(true);
    } catch (err) { toast.error(err.message); }
  };

  // === Crypto Checkout ===
  const fetchCryptoConfig = async () => {
    try {
      const config = await api('/payments/crypto/config');
      setCryptoConfig(config);
      return config;
    } catch (err) {
      toast.error('Error cargando configuración crypto: ' + err.message);
      return null;
    }
  };

  const saveCart = (nextCart) => {
    setCart(nextCart);
    try { localStorage.setItem('ubik2_cart', JSON.stringify(nextCart)); } catch {}
  };

  const addToCart = (product) => {
    if (!product?.id || product.available === false || (product.stock != null && (!Number.isFinite(Number(product.stock)) || Number(product.stock) <= 0))) {
      return toast.error('Producto sin stock o no disponible');
    }
    // El efectivo está disponible aunque el negocio no tenga pagos electrónicos.
    setCart((current) => {
      const currentBusiness = current[0]?.product?.businessId;
      if (currentBusiness && product.businessId && currentBusiness !== product.businessId) {
        toast.error('El carrito solo admite productos de una tienda por pedido.');
        return current;
      }
      const existing = current.find((item) => item.product.id === product.id);
      const next = existing
        ? current.map((item) => item.product.id === product.id ? { ...item, quantity: product.stock == null ? item.quantity + 1 : Math.min(Math.floor(Number(product.stock)), item.quantity + 1) } : item)
        : [...current, { product, quantity: 1 }];
      try { localStorage.setItem('ubik2_cart', JSON.stringify(next)); } catch {}
      toast.success('Producto añadido al carrito');
      return next;
    });
  };
  const updateCartQuantity = (productId, quantity) => saveCart(cart.map((item) => {
    if (item.product.id !== productId) return item;
    const requested = Math.max(1, Math.floor(Number(quantity) || 1));
    const stock = item.product.stock;
    if (stock == null) return { ...item, quantity: requested };
    const available = Number(stock);
    if (!Number.isFinite(available) || available < 0) return item;
    if (available === 0) return requested < item.quantity ? { ...item, quantity: requested } : item;
    return { ...item, quantity: Math.min(Math.floor(available), requested) };
  }));
  const removeFromCart = (productId) => saveCart(cart.filter((item) => item.product.id !== productId));

  const startCryptoCheckout = async (productOrItems, requestedMethod = 'crypto') => {
    if (!token) {
      toast.error('Inicia sesión para pagar; tu carrito se conservará.');
      setAuthMode('login'); setAuthOpen(true); return;
    }
    const checkoutItems = Array.isArray(productOrItems) ? productOrItems : [{ product: productOrItems, quantity: 1 }];
    if (!checkoutItems.length) return toast.error('El carrito está vacío');
    for (const item of checkoutItems) {
      const quantity = Number(item?.quantity);
      if (!item?.product?.id || !Number.isInteger(quantity) || quantity <= 0) {
        return toast.error('El carrito contiene un producto o una cantidad inválida.');
      }
    }

    setCheckoutSubmitting(true);
    try {
      let verifiedCheckoutItems;
      try {
        verifiedCheckoutItems = await Promise.all(checkoutItems.map(async (item) => {
          const response = await api(
            `/products/${encodeURIComponent(item.product.id)}`,
            { token }
          );
          const freshProduct = response?.product;
          if (!freshProduct?.id || freshProduct.id !== item.product.id) {
            throw new Error('Producto no encontrado');
          }
          return { ...item, product: freshProduct };
        }));
      } catch {
        toast.error('No se pudieron actualizar los productos. Comprueba tu conexión e inténtalo de nuevo. Tu carrito se conserva.');
        return;
      }

      for (const item of verifiedCheckoutItems) {
        const stock = item.product.stock;
        const quantity = Number(item.quantity);
        if (
          item.product.available === false ||
          (stock != null && (
            !Number.isFinite(Number(stock)) ||
            Number(stock) <= 0 ||
            Number(stock) < quantity
          ))
        ) {
          toast.error(`Stock insuficiente o producto no disponible: ${item.product.name || 'un producto'}`);
          return;
        }
      }

      const businessIds = [...new Set(
        verifiedCheckoutItems.map((item) => item.product.businessId).filter(Boolean)
      )];
      if (businessIds.length > 1) {
        toast.error('El carrito debe contener productos de una sola tienda.');
        return;
      }


      let businessInfo = null;
      if (businessIds[0]) {
        try {
          const businessRes = await api(`/businesses/${encodeURIComponent(businessIds[0])}`, { token });
          businessInfo = businessRes?.business || null;
        } catch {
          // La recogida sigue disponible aunque falle la consulta del negocio.
        }
      }
      setCheckoutBusiness(businessInfo);
      setDeliveryMethod('pickup');

      let config = cryptoConfig;
      if (!config) {
        try {
          config = await api('/payments/crypto/config');
          setCryptoConfig(config);
        } catch {
          config = null;
        }
      }

      if (!['crypto', 'transfermovil', 'enzona', 'cash'].includes(requestedMethod)) {
        toast.error('Método de pago no válido.');
        return;
      }

      for (const item of verifiedCheckoutItems) {
        // El catálogo público ya incluye los métodos calculados por la API.
        // No reconstruirlos desde businessInfo: el endpoint oculta
        // el teléfono de verificación de Transfermóvil al comprador.
        const productBusiness = item.product?.business;
        const itemBusinessMethods = getAvailableBusinessPaymentMethods(
          Array.isArray(productBusiness?.availablePaymentMethods)
            ? productBusiness
            : businessInfo
        );
        const productMethods = Array.isArray(item.product.allowedPaymentMethods)
          ? item.product.allowedPaymentMethods
          : itemBusinessMethods;

        if (requestedMethod !== 'cash' && (!itemBusinessMethods.includes(requestedMethod) || !productMethods.includes(requestedMethod))) {
          toast.error(`El producto "${item.product.name || 'seleccionado'}" no permite ese método de pago.`);
          return;
        }
      }

      const businessCryptoEnabled = businessInfo?.cryptoEnabled === true;
      const hasCrypto = businessCryptoEnabled && Array.isArray(config?.enabled) && config.enabled.length > 0;
      const hasTransfermovil = businessInfo?.transfermovilEnabled === true
        && Boolean(String(businessInfo?.transfermovilNumber || '').trim())
        && Boolean(String(businessInfo?.transfermovilName || '').trim())
        && Boolean(String(businessInfo?.transfermovilContactPhone || '').trim());
      const hasEnzona = businessInfo?.enzonaEnabled === true
        && Boolean(String(businessInfo?.enzonaRecipient || '').trim())
        && Boolean(String(businessInfo?.enzonaCardNumber || '').trim())
        && Boolean(String(businessInfo?.enzonaPhone || '').trim());

      if (requestedMethod !== 'cash' && !hasCrypto && !hasTransfermovil && !hasEnzona) {
        toast.error('Este negocio no tiene métodos de pago configurados.');
        return;
      }

      if (requestedMethod === 'crypto' && !hasCrypto) {
        toast.error('Este negocio no tiene criptomonedas habilitadas.');
        return;
      }
      if (requestedMethod === 'transfermovil' && !hasTransfermovil) {
        toast.error('Este negocio no tiene Transfermóvil configurado correctamente.');
        return;
      }
      if (requestedMethod === 'enzona' && !hasEnzona) {
        toast.error('Este negocio no tiene EnZona configurado correctamente.');
        return;
      }

      setCheckoutPaymentMethod(requestedMethod);
      setCryptoPendingCheckout({
        items: verifiedCheckoutItems,
        clearCart: Array.isArray(productOrItems),
      });
      if (hasCrypto) {
        setCryptoSelectedKey(`${config.enabled[0].currency}:${config.enabled[0].network}`);
      } else {
        setCryptoSelectedKey('');
      }
      setCryptoSelectorOpen(true);
    } finally {
      setCheckoutSubmitting(false);
    }
  };

  const confirmCryptoCheckout = async () => {
    if (!cryptoPendingCheckout) return;

    const recipient = {
      recipientId: cryptoRecipientData.recipientId.trim(),
      name: cryptoRecipientData.name.trim(),
      address: cryptoRecipientData.address.trim(),
      email: cryptoRecipientData.email.trim(),
      phone: cryptoRecipientData.phone.trim(),
      province: cryptoRecipientData.province.trim(),
      municipality: cryptoRecipientData.municipality.trim(),
    };

    if ([recipient.recipientId, recipient.name, recipient.email, recipient.phone].some((value) => !value)) {
      toast.error('Completa los datos del destinatario');
      return;
    }
    if (deliveryMethod === 'delivery' && !recipient.address) {
      toast.error('Introduce la dirección de entrega');
      return;
    }
    if (deliveryMethod === 'delivery' &&
        (!recipient.province || !recipient.municipality)) {
      toast.error('Selecciona la provincia y el municipio de entrega');
      return;
    }
    if (deliveryMethod === 'delivery' && !canUseHomeDelivery) {
      toast.error('La entrega a domicilio requiere un comprador Premium y un negocio con entregas habilitadas.');
      setDeliveryMethod('pickup');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient.email)) {
      toast.error('Introduce un correo electrónico válido');
      return;
    }

    const selectedNetwork = checkoutPaymentMethod === 'crypto'
      ? cryptoConfig?.enabled?.find(
          (network) => `${network.currency}:${network.network}` === cryptoSelectedKey
        )
      : null;

    if (checkoutPaymentMethod === 'crypto' && !selectedNetwork) {
      toast.error('Selecciona una red crypto habilitada');
      return;
    }
    if (!['crypto', 'transfermovil', 'enzona', 'cash'].includes(checkoutPaymentMethod)) {
      toast.error('Selecciona un método de pago válido');
      return;
    }

    setCheckoutSubmitting(true);
    try {
      const checkoutRequestStartedAt = Date.now();
      const orderRes = await api('/orders', {
        method: 'POST', token,
        body: {
          items: cryptoPendingCheckout.items.map(({ product, quantity }) => ({
            productId: product.id,
            quantity,
          })),
          shippingRecipientId: recipient.recipientId,
          shippingName: recipient.name,
          shippingPhone: recipient.phone,
          shippingAddress: deliveryMethod === 'delivery'
            ? recipient.address
            : `Recogida en el negocio: ${checkoutBusiness?.name || 'negocio'}`,
          ...(deliveryMethod === 'delivery' ? {
            shippingProvince: recipient.province,
            shippingMunicipality: recipient.municipality,
          } : {}),
          deliveryMethod,
          shippingEmail: recipient.email,
          shippingNotes: checkoutPaymentMethod === 'crypto'
            ? 'Pago con ' + selectedNetwork.currency + ' ' + selectedNetwork.network
            : checkoutPaymentMethod === 'cash'
              ? 'Pago en efectivo al recibir o recoger el pedido.'
              : 'Pago pendiente de revisión manual: ' + checkoutPaymentMethod,
          ...(localStorage.getItem('ubik2_affiliate_code') && Date.now() - Number(localStorage.getItem('ubik2_affiliate_at') || 0) <= 30 * 86400000 ? { affiliateCode: localStorage.getItem('ubik2_affiliate_code') } : {}),
          paymentMethod: checkoutPaymentMethod,
          ...(checkoutPaymentMethod === 'crypto' ? {
            cryptoCurrency: selectedNetwork.currency,
            cryptoNetwork: selectedNetwork.network,
          } : {}),
        },
      });
      const checkoutResponseReceivedAt = Date.now();
      const serverTimestamp = Date.parse(orderRes.serverNow);
      const serverClockOffsetMs = Number.isFinite(serverTimestamp)
        ? serverTimestamp - ((checkoutRequestStartedAt + checkoutResponseReceivedAt) / 2)
        : 0;
      setCheckoutOrder(orderRes.order);
      setCheckoutInvoice(orderRes.invoice
        ? { ...orderRes.invoice, serverClockOffsetMs }
        : orderRes.invoice);
      if (cryptoPendingCheckout.clearCart) saveCart([]);
      setCryptoSelectorOpen(false);
      setCryptoPendingCheckout(null);
      setView('checkout');
    } catch (err) {
      toast.error('Error creando pedido: ' + err.message);
    } finally {
      setCheckoutSubmitting(false);
    }
  };

  const closeCryptoSelector = () => {
    if (checkoutSubmitting) return;
    setCryptoSelectorOpen(false);
    setCryptoPendingCheckout(null);
    setCryptoSelectedKey('');
  };

  const submitTxHash = async () => {
    if (!checkoutTxHash.trim()) return toast.error('Ingresa el hash de transacción');
    if (!checkoutOrder?.cryptoInvoiceId) return toast.error('No hay factura asociada');

    setCheckoutSubmitting(true);
    try {
      const res = await api(`/orders/${checkoutOrder.id}/invoice/submit-tx`, {
        method: 'POST',
        token,
        body: { txHash: checkoutTxHash.trim() },
      });
      setCheckoutInvoice({
        ...res.invoice,
        serverClockOffsetMs: checkoutInvoice?.serverClockOffsetMs ?? 0,
      });
      toast.success('TxHash enviado. Pendiente de verificación.');
    } catch (err) {
      toast.error('Error enviando hash: ' + err.message);
    } finally {
      setCheckoutSubmitting(false);
    }
  };

  const cancelCheckout = () => {
    setCheckoutOrder(null);
    setCheckoutInvoice(null);
    setCheckoutTxHash('');
    setView('home');
  };

  // Admin crypto invoices
  const [rejectCryptoInvoiceId, setRejectCryptoInvoiceId] = useState(null);
  const [rejectCryptoReason, setRejectCryptoReason] = useState('');

  const loadAdminCryptoInvoices = async () => {
    try {
      const res = await api('/admin/crypto-invoices', { token });
      setAdminData((d) => ({ ...d, cryptoInvoices: res.invoices || [] }));
    } catch (err) {
      toast.error('Error cargando facturas crypto: ' + err.message);
    }
  };

  const onApproveCryptoInvoice = async (invoiceId) => {
    try {
      await api(`/admin/crypto-invoices/${invoiceId}/approve`, { method: 'POST', token });
      toast.success('Factura aprobada');
      loadAdminCryptoInvoices();
    } catch (err) {
      toast.error('Error aprobando: ' + err.message);
    }
  };

  const onRejectCryptoInvoice = async () => {
    if (!rejectCryptoInvoiceId) return;
    if (!rejectCryptoReason.trim()) return toast.error('Ingresa un motivo');
    try {
      await api(`/admin/crypto-invoices/${rejectCryptoInvoiceId}/reject`, {
        method: 'POST', token,
        body: { reason: rejectCryptoReason }
      });
      toast.success('Factura rechazada');
      setRejectCryptoInvoiceId(null);
      setRejectCryptoReason('');
      loadAdminCryptoInvoices();
    } catch (err) {
      toast.error('Error rechazando: ' + err.message);
    }
  };

  // === Report ===
  const submitReport = async () => {
    if (!reportForm.reason) return toast.error('Selecciona un motivo');
    try {
      await api('/reports', {
        method: 'POST', token,
        body: { productId: reportTarget?.productId, businessId: reportTarget?.businessId, ...reportForm },
      });
      toast.success('Reporte enviado');
      setReportOpen(false); setReportForm({ reason: '', details: '' });
    } catch (err) { toast.error(err.message); }
  };
  const openReport = (productId, businessId) => {
    setReportTarget({ productId, businessId });
    setReportForm({ reason: '', details: '' });
    setReportOpen(true);
  };

  // === Admin ===
  const [adminLoading, setAdminLoading] = useState(false);
  const adminLoadingRef = React.useRef(false);
  const loadAdmin = useCallback(async () => {
    if (!token || user?.role !== 'admin') return;
    // Guard: prevent overlapping/duplicate calls (anti-freeze)
    if (adminLoadingRef.current) return;
    adminLoadingRef.current = true;
    setAdminLoading(true);
    try {
      const [pays, usrs, prods, st, settingsRes, reps, cryptoInvoices, ordersRes, transfermovilEventsRes, carriersRes, smsGatewayDevicesRes] = await Promise.all([
        api('/admin/payments', { token }),
        api('/admin/users', { token }),
        api('/admin/products?lite=true', { token }).catch(() => api('/admin/products', { token })),
        api('/admin/stats', { token }),
        api('/admin/settings', { token }),
        api('/admin/reports', { token }).catch(() => ({ reports: [] })),
        api('/admin/crypto-invoices', { token }).catch(() => ({ invoices: [] })),
        api('/admin/orders', { token }).catch(() => ({ orders: [] })),
        api('/admin/transfermovil-events', { token }).catch(() => ({ events: [] })),
        api('/admin/carriers', { token }).catch(() => ({ carriers: [] })),
        api('/admin/sms-gateway/devices', { token }).catch(() => ({ devices: [] })),
      ]);
      setAdminData({
        payments: pays.payments || [], users: usrs.users || [],
        products: prods.products || [], stats: st, reports: reps.reports || [],
        cryptoInvoices: cryptoInvoices.invoices || [],
        orders: ordersRes.orders || [],
        transfermovilEvents: transfermovilEventsRes.events || [],
        carriers: carriersRes.carriers || [],
        smsGatewayDevices: smsGatewayDevicesRes.devices || [],
      });
      setAdminSettings(settingsRes.settings);
      // Keep global stats in sync with admin stats so home shows latest counters too
      if (st) setStats((prev) => ({
        ...prev,
        productsCount: st.products ?? st.productsCount ?? prev.productsCount ?? 0,
        businessesCount: st.businesses ?? st.businessesCount ?? prev.businessesCount ?? 0,
        usersCount: st.users ?? st.usersCount ?? prev.usersCount ?? 0,
      }));
    } catch (err) { toast.error(err.message); }
    finally { adminLoadingRef.current = false; setAdminLoading(false); }
  }, [token, user]);
  useEffect(() => { if (view === 'admin') loadAdmin(); }, [view, loadAdmin]);

  const approvePayment = async (id) => { try { await api(`/admin/payments/${id}/approve`, { method: 'POST', token }); toast.success('Aprobado'); loadAdmin(); } catch (e) { toast.error(e.message); } };
  const rejectPayment = async (id) => { const r = prompt('Motivo') || ''; try { await api(`/admin/payments/${id}/reject`, { method: 'POST', token, body: { reason: r } }); toast.success('Rechazado'); loadAdmin(); } catch (e) { toast.error(e.message); } };

  const adminReviewCarrier = async (id, status, reviewNotes = '') => {
    try {
      await api(`/admin/carriers/${encodeURIComponent(id)}`, {
        method: 'PUT',
        token,
        body: { status, reviewNotes },
      });
      toast.success(
        status === 'approved' ? 'Transportista aprobado'
          : status === 'rejected' ? 'Solicitud rechazada'
          : 'Transportista suspendido'
      );
      await loadAdmin();
    } catch (e) {
      toast.error(e.message);
    }
  };

  const adminRevokeSmsGatewayDevice = async (deviceId) => {
    if (!deviceId) return;
    if (!window.confirm('¿Revocar este dispositivo SMS Gateway? Dejará de poder enviar SMS a UBIK2YEMG.')) return;
    try {
      await api(`/admin/sms-gateway/devices/${encodeURIComponent(deviceId)}`, {
        method: 'DELETE',
        token,
      });
      toast.success('Dispositivo SMS Gateway revocado');
      await loadAdmin();
    } catch (e) {
      toast.error(e.message || 'No se pudo revocar el dispositivo');
    }
  };

  const adminUpdateOrder = async (order, status) => {
    const allowed = ['processing', 'shipped', 'delivered', 'cancelled'];
    if (!allowed.includes(status)) return;
    if (status === 'cancelled' && !window.confirm(t.confirmCancelOrder)) return;
    try {
      await api(`/admin/orders/${order.id}`, {
        method: 'PUT',
        token,
        body: {
          status,
          trackingNumber: order.trackingNumber || '',
          trackingCarrier: order.trackingCarrier || '',
          adminNotes: order.adminNotes || '',
        },
      });
      toast.success(t.orderUpdated);
      await loadAdmin();
    } catch (e) {
      toast.error(e.message || t.trackingSaveError);
    }
  };

  // Optimistic UI: update local state immediately, then sync from server. Prevents UI freeze when changing plan.
  const adminUpdateUser = async (id, patch) => {
    setAdminData((d) => ({ ...d, users: (d.users || []).map((u) => u.id === id ? { ...u, ...patch } : u) }));
    try { await api(`/admin/users/${id}`, { method: 'PUT', token, body: patch }); toast.success('Actualizado'); loadAdmin(); }
    catch (e) { toast.error(e.message); loadAdmin(); }
  };
  const adminDeleteProduct = async (id) => {
    if (!confirm('¿Eliminar?')) return;
    setAdminData((d) => ({
      ...d,
      products: (d.products || []).filter((p) => p.id !== id),
      stats: d.stats ? { ...d.stats, products: Math.max(0, (d.stats.products ?? 1) - 1) } : d.stats,
    }));
    setStats((s) => ({ ...s, productsCount: Math.max(0, (s?.productsCount ?? 1) - 1) }));
    try { await api(`/admin/products/${id}`, { method: 'DELETE', token }); toast.success('Eliminado'); loadAdmin(); refreshHome(); }
    catch (e) { toast.error(e.message); loadAdmin(); }
  };
  const adminDeleteUser = async (id, email) => {
    if (!confirm(`⚠️ Eliminar usuario ${email} y TODOS sus datos (negocio, productos, pagos)? Esta acción no se puede deshacer.`)) return;
    const targetUser = (adminData.users || []).find((u) => u.id === id);
    const hadBiz = !!targetUser?.business;
    const ownedProductsCount = (adminData.products || []).filter((p) => p.businessId === targetUser?.business?.id).length;
    setAdminData((d) => ({
      ...d,
      users: (d.users || []).filter((u) => u.id !== id),
      products: (d.products || []).filter((p) => p.businessId !== targetUser?.business?.id),
      stats: d.stats ? {
        ...d.stats,
        users: Math.max(0, (d.stats.users ?? 1) - 1),
        businesses: Math.max(0, (d.stats.businesses ?? 0) - (hadBiz ? 1 : 0)),
        products: Math.max(0, (d.stats.products ?? 0) - ownedProductsCount),
      } : d.stats,
    }));
    setStats((s) => ({
      ...s,
      usersCount: Math.max(0, (s?.usersCount ?? 1) - 1),
      businessesCount: Math.max(0, (s?.businessesCount ?? 0) - (hadBiz ? 1 : 0)),
      productsCount: Math.max(0, (s?.productsCount ?? 0) - ownedProductsCount),
    }));
    try { await api(`/admin/users/${id}`, { method: 'DELETE', token }); toast.success('Usuario eliminado'); loadAdmin(); refreshHome(); }
    catch (e) { toast.error(e.message); loadAdmin(); }
  };
  const adminUpdateBusiness = async (id, patch) => {
    try {
      await api(`/admin/businesses/${id}`, { method: 'PUT', token, body: patch });
      toast.success('Negocio actualizado');
      await loadAdmin();
      refreshHome();
      return true;
    } catch (e) {
      toast.error(e?.message || 'No se pudo guardar el negocio.');
      await loadAdmin();
      return false;
    }
  };
  const adminDeleteBusiness = async (id, name) => {
    if (!confirm(`Eliminar el negocio "${name}" y todos sus productos? El usuario se convertirá en comprador.`)) return;
    const ownedProductsCount = (adminData.products || []).filter((p) => p.businessId === id).length;
    setAdminData((d) => ({
      ...d,
      users: (d.users || []).map((u) => u.business?.id === id ? { ...u, business: null } : u),
      products: (d.products || []).filter((p) => p.businessId !== id),
      stats: d.stats ? {
        ...d.stats,
        businesses: Math.max(0, (d.stats.businesses ?? 1) - 1),
        products: Math.max(0, (d.stats.products ?? 0) - ownedProductsCount),
      } : d.stats,
    }));
    setStats((s) => ({
      ...s,
      businessesCount: Math.max(0, (s?.businessesCount ?? 1) - 1),
      productsCount: Math.max(0, (s?.productsCount ?? 0) - ownedProductsCount),
    }));
    try { await api(`/admin/businesses/${id}`, { method: 'DELETE', token }); toast.success('Negocio eliminado'); loadAdmin(); refreshHome(); }
    catch (e) { toast.error(e.message); loadAdmin(); }
  };
  const adminResolveReport = async (id, status) => { try { await api(`/admin/reports/${id}`, { method: 'PUT', token, body: { status } }); toast.success('Reporte actualizado'); loadAdmin(); } catch (e) { toast.error(e.message); } };
  const [savingSettings, setSavingSettings] = useState(false);
  const saveAdminSettings = async () => {
    if (savingSettings) return;
    setSavingSettings(true);
    try {
      const d = await api('/admin/settings', { method: 'PUT', token, body: adminSettings });
      setAdminSettings(d.settings);
      setSettings(d.settings);
      toast.success('Guardado ✓');
    } catch (e) { toast.error(e.message); }
    finally { setSavingSettings(false); }
  };

  const onSearch = (e) => {
    e?.preventDefault();
    setCategory('');
    setQuery(searchInput.trim());
    setSuggestOpen(false);
    if (view !== 'home') setView('home');
  };

  const resetFilters = () => {
    setCategory('');
    setFilters({ location: '', businessName: '', country: '', province: '', municipality: '', businessType: '', subcategory: '', currency: '', physicalOnly: false, priceMin: '', priceMax: '', since: '', featuredOnly: false, availableOnly: true });
    setQuery('');
    setSearchInput('');
  };

  return (
    <div className={`min-h-screen bg-background flex flex-col ${user && view !== 'checkout' ? 'pb-24 md:pb-0' : ''}`}>
      {/* ====== HEADER ====== */}
      <Header
        t={t} lang={lang} setLang={setLang} dark={dark} setDark={setDark}
        user={user} business={business} onLogout={logout}
        cartCount={cart.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0)}
        onLogin={() => { setAuthMode('login'); setAuthOpen(true); }}
        onRegister={() => { setAuthMode('register'); setAuthOpen(true); }}
        onPublish={() => {
          if (!user) { setAuthMode('register'); setAuthForm({ ...authForm, accountType: 'seller' }); setAuthOpen(true); }
          else if (!business) { setUpgradeOpen(true); }
          else { setView('dashboard'); setTimeout(openProductCreate, 100); }
        }}
        onUpgradeSeller={() => setUpgradeOpen(true)}
        searchInput={searchInput} setSearchInput={setSearchInput} onSearch={onSearch}
        setView={setView} favorites={favorites}
        dataSaver={dataSaver} setDataSaver={setDataSaver}
        suggestions={suggestions} suggestOpen={suggestOpen} setSuggestOpen={setSuggestOpen}
        suggestLoading={suggestLoading} onSuggestionClick={onSuggestionClick}
        usdRate={settings?.usdRate}
        monetizationFeatures={monetizationFeatures}
      />

      {/* ====== MAIN ====== */}
      <main className="flex-1">
        {(!isOnline || usingOfflineCatalog) && (
          <div role="status" aria-live="polite" className="mx-auto w-full max-w-7xl px-4 py-3">
            <div className="rounded-lg border border-amber-400/60 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100">
              <strong>{!isOnline ? 'Estás sin conexión.' : 'No se pudo actualizar el catálogo.'}</strong>
              {' '}Mostramos productos guardados en este dispositivo. Los precios, el stock y la disponibilidad pueden haber cambiado.
              {offlineCatalogSavedAt && (
                <div className="mt-1 text-xs opacity-80">
                  Última actualización guardada: {new Date(offlineCatalogSavedAt).toLocaleString('es-CU')}
                </div>
              )}
            </div>
          </div>
        )}
        {view === 'home' && (
          <Home
            t={t} stats={stats} categories={categories}
            category={category} setCategory={setCategory}
            featured={featured} products={products} loading={loading}
            topBusinesses={topBusinesses}
            filters={filters} setFilters={setFilters}
            onProduct={openProduct} onBusiness={openBusiness} onAddToCart={addToCart} usdRate={settings?.usdRate}
            favorites={favorites} toggleFav={toggleFav}
            onShare={shareProduct} onReport={openReport}
            onCTA={() => { if (!user) { setAuthMode('register'); setAuthOpen(true); } else { setView('dashboard'); } }}
            onOpenFilters={() => setFiltersOpen(true)}
            resetFilters={resetFilters}
            query={query} setQuery={setQuery} searchInput={searchInput} setSearchInput={setSearchInput} onSearch={onSearch}
            onPublish={() => {
              if (!user) { setAuthMode('register'); setAuthForm({ ...authForm, accountType: 'seller' }); setAuthOpen(true); }
              else if (!business) { setUpgradeOpen(true); }
              else { setView('dashboard'); setTimeout(openProductCreate, 100); }
            }}
            onRegister={() => { setAuthMode('register'); setAuthOpen(true); }}
            isLogged={!!user}
            token={token}
            user={user}
            business={business}
            onLoginNeeded={() => { setAuthMode('login'); setAuthOpen(true); }}
            dataSaver={dataSaver}
            hasMore={hasMore} loadingMore={loadingMore} onLoadMore={loadMore}
            suggestions={suggestions} suggestOpen={suggestOpen} setSuggestOpen={setSuggestOpen}
            suggestLoading={suggestLoading} onSuggestionClick={onSuggestionClick}
            onFavorites={() => setView('favorites')}
          />
        )}

        {view === 'product' && (
          <ProductDetail
            t={t} product={detail} onBack={() => setView('home')}
            onBusiness={openBusiness} favorites={favorites} toggleFav={toggleFav}
            onShare={shareProduct} onReport={openReport}
            token={token} isLogged={!!user}
            onLoginNeeded={() => { setAuthMode('login'); setAuthOpen(true); }}
            startCryptoCheckout={startCryptoCheckout}
            onAddToCart={addToCart}
            checkoutSubmitting={checkoutSubmitting}
            usdRate={settings?.usdRate}
          />
        )}

        {view === 'business' && (
          <BusinessDetail
            t={t} data={bizDetail} onBack={() => setView('home')} onProduct={openProduct}
            favorites={favorites} toggleFav={toggleFav}
            token={token} isLogged={!!user}
            onLoginNeeded={() => { setAuthMode('login'); setAuthOpen(true); }}
            onShareBusiness={shareBusiness} onShareProduct={shareProduct}
            onReport={openReport} onAddToCart={addToCart} usdRate={settings?.usdRate}
          />
        )}

        {view === 'cart' && <CartView t={t} lang={lang} items={cart} usdRate={settings?.usdRate} onBack={() => setView('home')} onUpdateQuantity={updateCartQuantity} onRemove={removeFromCart} onCheckout={startCryptoCheckout} submitting={checkoutSubmitting} />}

        {view === 'favorites' && (
          <FavoritesView
            t={t} favorites={favorites} onProduct={openProduct} toggleFav={toggleFav}
            onShare={shareProduct} onReport={openReport} onAddToCart={addToCart} usdRate={settings?.usdRate}
          />
        )}

        {view === 'checkout' && checkoutOrder && checkoutInvoice && (
          <CryptoCheckout
            t={t}
            order={checkoutOrder}
            invoice={checkoutInvoice}
            config={cryptoConfig}
            txHash={checkoutTxHash}
            setTxHash={setCheckoutTxHash}
            onSubmit={submitTxHash}
            onCancel={cancelCheckout}
            submitting={checkoutSubmitting}
            onBack={() => setView('home')}
          />
        )}

        {view === 'checkout' && checkoutOrder && !checkoutInvoice && (
          <ManualPaymentCheckout
            order={checkoutOrder}
            token={token}
            usdRate={settings?.usdRate}
            onOrderUpdate={setCheckoutOrder}
            onCancel={cancelCheckout}
            onBack={() => setView('home')}
          />
        )}

        {view === 'dashboard' && user && business && (
          <Dashboard
            user={user} business={business} products={myProducts} token={token}
            onNew={openProductCreate} onEdit={openProductEdit} onDelete={deleteProduct}
            onPlan={() => setPlanOpen(true)}
            onShareBusiness={() => shareBusiness(business)}
            compressLogo={compressLogo} compressImage={compressImage} onLogoChange={updateMyLogo} t={t} lang={lang}
            getOrderStatusLabel={getOrderStatusLabel}
            activeSection={sellerDashboardSection}
            onSectionChange={(section) => {
              setSellerDashboardSection(section);
              setSellerNavSection(
                section === 'summary' ? 'panel' :
                section === 'products' ? 'publish' :
                section === 'orders' ? 'orders' : 'more'
              );
            }}
          />
        )}
        {view === 'dashboard' && user && !business && (
          <BuyerDashboard t={t} lang={lang} user={user} token={token} getOrderStatusLabel={getOrderStatusLabel} showBecomeSeller onBecomeSeller={() => setUpgradeOpen(true)} onFavorites={() => setView('favorites')} favoritesCount={favorites.length} />
        )}
        {view === 'buyer-orders' && user && (
          <BuyerDashboard t={t} lang={lang} user={user} token={token} getOrderStatusLabel={getOrderStatusLabel} showBecomeSeller={!business} onBecomeSeller={() => setUpgradeOpen(true)} onFavorites={() => setView('favorites')} favoritesCount={favorites.length} />
        )}
        {view === 'dashboard' && !user && (
          <div className="container mx-auto py-32 text-center">
            <p className="text-muted-foreground mb-4">{t.loginRequired}</p>
            <Button onClick={() => { setAuthMode('login'); setAuthOpen(true); }}>Entrar</Button>
          </div>
        )}

        {view === 'admin' && user?.role === 'admin' && (
          <AdminDashboard
            t={t}
            data={adminData} settings={adminSettings} setSettings={setAdminSettings}
            onApprove={approvePayment} onReject={rejectPayment} onUpdateOrder={adminUpdateOrder}
            onUpdateUser={adminUpdateUser} onDeleteUser={adminDeleteUser}
            onReviewCarrier={adminReviewCarrier}
            onRevokeSmsGatewayDevice={adminRevokeSmsGatewayDevice}
            onUpdateBusiness={adminUpdateBusiness} onDeleteBusiness={adminDeleteBusiness}
            onDeleteProduct={adminDeleteProduct}
            onResolveReport={adminResolveReport}
            onSaveSettings={saveAdminSettings}
            savingSettings={savingSettings}
            tab={adminTab} setTab={setAdminTab} onRefresh={loadAdmin}
            compressLogo={compressLogo}
            businessTypes={businessTypes}
            onApproveCryptoInvoice={onApproveCryptoInvoice}
            onRejectCryptoInvoice={onRejectCryptoInvoice}
            rejectCryptoInvoiceId={rejectCryptoInvoiceId}
            setRejectCryptoInvoiceId={setRejectCryptoInvoiceId}
            rejectCryptoReason={rejectCryptoReason}
            setRejectCryptoReason={setRejectCryptoReason}
            getOrderStatusLabel={getOrderStatusLabel}
          />
        )}
      {user && view !== 'checkout' && (
        <nav className="ubik-bottom-nav" aria-label="Accesos rápidos">
          {(user.role === 'admin'
            ? [
                { label: 'Inicio', icon: Store, active: view === 'home', action: () => setView('home') },
                { label: 'Resumen', icon: LayoutDashboard, active: view === 'admin' && adminTab === 'overview', action: () => { setView('admin'); setAdminTab('overview'); } },
                { label: 'Pedidos', icon: ShoppingBag, active: view === 'admin' && adminTab === 'orders', action: () => { setAdminTab('orders'); setView('admin'); } },
                { label: 'Usuarios', icon: ShieldCheck, active: view === 'admin' && adminTab === 'users', action: () => { setAdminTab('users'); setView('admin'); } },
                {
                  label: 'Más',
                  icon: Menu,
                  active: view === 'admin' && ['payments', 'crypto-invoices', 'transfermovil', 'reports', 'products', 'settings', 'carriers', 'affiliates'].includes(adminTab),
                  menu: [
                    { label: 'Pagos locales', value: 'payments' },
                    { label: 'Facturas cripto', value: 'crypto-invoices' },
                    { label: 'Transfermóvil', value: 'transfermovil' },
                    { label: 'Reportes', value: 'reports' },
                    { label: 'Productos', value: 'products' },
                    { label: 'Configuración', value: 'settings' },
                    { label: 'Transportistas', value: 'carriers' },
                    { label: 'Afiliados y comisiones', value: 'affiliates' },
                  ],
                },
              ]
            : business
              ? [
                  { label: 'Inicio', icon: Store, active: view === 'home', action: () => setView('home') },
                  { label: 'Mi panel', icon: LayoutDashboard, active: view === 'dashboard' && sellerDashboardSection === 'summary', action: () => { setSellerNavSection('panel'); setSellerDashboardSection('summary'); setView('dashboard'); } },
                  { label: 'Publicar', icon: Plus, active: view === 'dashboard' && sellerDashboardSection === 'products', action: () => { setSellerNavSection('publish'); setSellerDashboardSection('products'); setView('dashboard'); setTimeout(openProductCreate, 150); } },
                  { label: 'Pedidos', icon: ShoppingBag, active: view === 'dashboard' && sellerDashboardSection === 'orders', action: () => { setSellerNavSection('orders'); setSellerDashboardSection('orders'); setView('dashboard'); } },
                  {
                    label: 'Más',
                    icon: Menu,
                    active: view === 'dashboard' || view === 'business' ? sellerNavSection === 'more' : false,
                    menu: [
                      { label: 'Mi tienda', target: 'business' },
                      { label: 'Datos del negocio y ubicación', section: 'business' },
                      { label: 'Inventario y productos', section: 'products' },
                      { label: 'Entregas a domicilio', section: 'business' },
                      { label: 'Transfermóvil y EnZona', section: 'payments' },
                      { label: 'Billeteras de criptomonedas', section: 'payments' },
                      { label: 'Personalizar panel', section: 'settings' },
                    ],
                  },
                ]
              : [
                  { label: 'Inicio', icon: Store, active: view === 'home' && buyerHomeSection === 'home', action: () => { setBuyerHomeSection('home'); setView('home'); } },
                  { label: 'Buscar', icon: Search, active: view === 'home' && buyerHomeSection === 'search', action: () => {
                    setBuyerHomeSection('search');
                    setView('home');
                    window.setTimeout(() => {
                      const visibleSearch = Array.from(
                        document.querySelectorAll('header input[role="combobox"]')
                      ).find((input) => input.getClientRects().length > 0);
                      visibleSearch?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                      visibleSearch?.focus();
                    }, 200);
                  } },
                  { label: 'Carrito', icon: ShoppingBag, active: view === 'cart', action: () => setView('cart') },
                  { label: 'Pedidos', icon: CreditCard, active: view === 'buyer-orders', action: () => setView('buyer-orders') },
                  { label: 'Mi cuenta', icon: LayoutDashboard, active: view === 'dashboard', action: () => setView('dashboard') },
                ]
          ).map((item) => {
            const Icon = item.icon;
            if (item.menu) {
              return (
                <DropdownMenu key={item.label}>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      className={`ubik-bottom-nav__item${item.active ? ' is-active' : ''}`}
                      aria-label={user.role === 'admin' ? 'Más secciones administrativas' : 'Más opciones del negocio'}
                    >
                      <Icon aria-hidden="true" />
                      <span>{item.label}</span>
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" side="top" className="w-64">
                    <DropdownMenuLabel>
                      {user.role === 'admin' ? 'Administración' : 'Mi negocio'}
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    {item.menu.map((entry) => (
                      <DropdownMenuItem
                        key={entry.value || entry.target || entry.section}
                        onSelect={() => {
                          if (user.role === 'admin') {
                            setView('admin');
                            setAdminTab(entry.value);
                            return;
                          }

                          setSellerNavSection('more');
                          if (entry.target === 'business') {
                            const id = business?.id;
                            if (id) {
                              openBusiness(id);
                            } else {
                              setSellerDashboardSection('summary');
                              setSellerNavSection('panel');
                              setView('dashboard');
                            }
                            return;
                          }

                          if (entry.section) {
                            setSellerDashboardSection(entry.section);
                            setView('dashboard');
                          }
                        }}
                      >
                        {entry.label}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              );
            }

            return (
              <button
                key={item.label}
                type="button"
                onClick={item.action}
                className={`ubik-bottom-nav__item${item.active ? ' is-active' : ''}`}
                aria-label={item.label}
                aria-current={item.active ? 'page' : undefined}
              >
                <Icon aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      )}

      </main>
      {/* Publicidad A-ADS solo en vistas públicas; nunca durante el pago ni en administración */}
      {['home', 'product', 'business', 'favorites'].includes(view) && (
        <AadsFloatingAd />
      )}

      {/* ====== FOOTER ====== */}
      <Footer t={t} settings={settings} onLegal={setLegalOpen} setLang={setLang} lang={lang} />

      {/* ====== DIALOGS ====== */}
      <AuthDialog
        open={authOpen} onOpenChange={setAuthOpen}
        mode={authMode} setMode={setAuthMode}
        form={authForm} setForm={setAuthForm}
        onSubmit={handleAuth}
        onForgot={() => { setAuthOpen(false); setForgotStep(1); setForgotOpen(true); }}
        compressLogo={compressLogo}
        businessTypes={businessTypes}
      />
      <UpgradeSellerDialog
        open={upgradeOpen} onOpenChange={setUpgradeOpen}
        form={upgradeForm} setForm={setUpgradeForm} onSubmit={() => upgradeSeller(upgradeForm)}
        compressLogo={compressLogo}
        businessTypes={businessTypes}
      />
      <ForgotDialog
        open={forgotOpen} onOpenChange={setForgotOpen}
        step={forgotStep} setStep={setForgotStep}
        data={forgotData} setData={setForgotData}
        onRequest={requestForgot} onSubmit={submitReset}
      />
      <ProductDialog
        open={productOpen} onOpenChange={setProductOpen}
        editing={editingProduct} form={productForm} setForm={setProductForm}
        onSubmit={submitProduct} onImageFile={onProductImageFile}
        categories={categories} isPremium={user?.plan === 'premium'}
        business={business}
      />
      <PlanDialog
        open={planOpen} onOpenChange={setPlanOpen}
        settings={settings} payment={paymentForm} setPayment={setPaymentForm}
        onSubmit={requestPremium} onScreenshotFile={onScreenshotFile}
        currentPlan={user?.plan}
      />
      <ReportDialog
        open={reportOpen} onOpenChange={setReportOpen}
        form={reportForm} setForm={setReportForm} onSubmit={submitReport}
      />
      <FiltersSheet
        open={filtersOpen} onOpenChange={setFiltersOpen}
        t={t} filters={filters} setFilters={setFilters} onApply={() => setFiltersOpen(false)}
        onClear={() => { setFilters({ location: '', businessName: '', country: '', province: '', municipality: '', businessType: '', subcategory: '', currency: '', physicalOnly: false, priceMin: '', priceMax: '', since: '', featuredOnly: false, availableOnly: true }); setFiltersOpen(false); }}
        categories={categories} category={category} businessTypes={businessTypes}
      />
      <Dialog
        open={cryptoSelectorOpen}
        onOpenChange={(open) => {
          if (open) {
            setCryptoSelectorOpen(true);
          } else {
            closeCryptoSelector();
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {checkoutPaymentMethod === 'transfermovil'
                ? 'Pago por Transfermóvil'
                : checkoutPaymentMethod === 'enzona'
                  ? 'Pago por EnZona'
                  : checkoutPaymentMethod === 'cash'
                    ? 'Pago por físico'
                    : 'Elige tu criptomoneda y red'}
            </DialogTitle>
            <DialogDescription>
              {checkoutPaymentMethod === 'cash' ? 'Pago por físico: pagarás directamente al recibir o recoger tu pedido.' : 'Selecciona cómo deseas pagar. El pedido se creará después de confirmar.'}
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[70vh] space-y-4 overflow-y-auto py-2 pr-1">
            <div className="space-y-3">
              <h3 className="font-semibold">Datos de la persona que recibirá el pedido</h3>

              <div className="space-y-3 rounded-lg border p-3">
                <p className="font-medium">¿Cómo recibirás tu pedido?</p>
                <label className="flex cursor-pointer items-start gap-2">
                  <input
                    type="radio"
                    name="delivery-method"
                    value="pickup"
                    checked={deliveryMethod === 'pickup'}
                    onChange={() => setDeliveryMethod('pickup')}
                    disabled={checkoutSubmitting}
                    className="mt-1"
                  />
                  <span>
                    <span className="font-medium">Recogida en el negocio</span>
                    <span className="block text-sm text-muted-foreground">
                      Opción disponible para todos los compradores.
                    </span>
                  </span>
                </label>

                {canUseHomeDelivery ? (
                  <label className="flex cursor-pointer items-start gap-2">
                    <input
                      type="radio"
                      name="delivery-method"
                      value="delivery"
                      checked={deliveryMethod === 'delivery'}
                      onChange={() => setDeliveryMethod('delivery')}
                      disabled={checkoutSubmitting}
                      className="mt-1"
                    />
                    <span>
                      <span className="font-medium">Entrega a domicilio</span>
                      <span className="block text-sm text-muted-foreground">
                        Disponible para tu cuenta Premium en este negocio.
                      </span>
                    </span>
                  </label>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    {user?.plan !== 'premium'
                      ? 'La entrega a domicilio requiere el plan Premium.'
                      : 'Este negocio no tiene habilitada la entrega a domicilio.'}
                  </p>
                )}
              </div>

              <div className="space-y-1">
                {(() => {
                  const items = cryptoPendingCheckout?.items || [];
                  if (!items.length) return null;
                  const currency = String(items[0]?.product?.currency || 'CUP').toUpperCase();
                  const roundMoney = (value) =>
                    Math.round((value + Number.EPSILON) * 100) / 100;
                  const subtotal = roundMoney(items.reduce(
                    (sum, item) => sum + (Number(item.product?.price) || 0) * (Number(item.quantity) || 0),
                    0
                  ));
                  const electronicPayment = checkoutPaymentMethod !== 'cash';
                  const taxAmount = electronicPayment ? roundMoney(items.reduce((sum, item) => {
                    const productRate = item.product?.taxPercent !== undefined && item.product?.taxPercent !== null
                      ? Number(item.product.taxPercent) : Number(checkoutBusiness?.taxPercent ?? 0);
                    return sum + roundMoney((Number(item.product?.price) || 0) * (Number(item.quantity) || 0) * productRate / 100);
                  }, 0)) : 0;
                  const taxableSubtotal = roundMoney(subtotal + taxAmount);
                  const rateValue = Number(settings?.usdRate);
                  const rate = Number.isFinite(rateValue) && rateValue > 0 ? rateValue : 120;
                  const feeCUP = deliveryMethod === 'delivery'
                    ? Number(checkoutBusiness?.deliveryFeeCUP ?? 0)
                    : 0;
                  const isLocalPayment = ['transfermovil', 'enzona'].includes(
                    String(checkoutPaymentMethod || '').toLowerCase()
                  );
                  const supportedCurrencies = ['USD', 'USDT', 'USDC'];
                  const localSubtotalCUP = currency === 'CUP'
                    ? taxableSubtotal
                    : supportedCurrencies.includes(currency)
                      ? roundMoney(taxableSubtotal * rate)
                      : null;
                  const localTotalCUP = localSubtotalCUP !== null &&
                    Number.isFinite(feeCUP) && feeCUP >= 0
                      ? roundMoney(localSubtotalCUP + feeCUP)
                      : null;

                  const fee = currency === 'CUP' ? roundMoney(feeCUP)
                    : supportedCurrencies.includes(currency) ? roundMoney(feeCUP / rate) : null;

                  return (
                    <div className="mb-3 space-y-1 rounded-lg border bg-muted/40 p-3 text-sm" aria-live="polite">
                      <p className="font-bold text-lg">{isLocalPayment ? 'Total a transferir' : 'Total a pagar'}: {isLocalPayment ? (localTotalCUP === null ? 'No disponible' : `${localTotalCUP.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} CUP`) : (fee === null ? 'No disponible' : `${roundMoney(taxableSubtotal + fee).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`)}</p>
                      <p className="text-xs text-muted-foreground">El servidor calcula y confirma el total definitivo.</p>
                    </div>
                  );
                })()}
                <Label htmlFor="crypto-recipient-id">ID del destinatario</Label>
                <Input id="crypto-recipient-id" autoComplete="off" maxLength={50}
                  value={cryptoRecipientData.recipientId}
                  onChange={(e) => setCryptoRecipientData((prev) => ({ ...prev, recipientId: e.target.value }))}
                  disabled={checkoutSubmitting} required placeholder="ID de identificación" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="crypto-recipient-name">Nombre y apellidos</Label>
                <Input id="crypto-recipient-name" autoComplete="name" maxLength={100}
                  value={cryptoRecipientData.name}
                  onChange={(e) => setCryptoRecipientData((prev) => ({ ...prev, name: e.target.value }))}
                  disabled={checkoutSubmitting} required placeholder="Nombre completo" />
              </div>
              {deliveryMethod === 'delivery' ? (
                <>
                <div className="space-y-1">
                  <Label>Provincia de entrega</Label>
                  <Select
                    value={cryptoRecipientData.province}
                    onValueChange={(province) => setCryptoRecipientData((prev) => ({
                      ...prev, province, municipality: '',
                    }))}
                    disabled={checkoutSubmitting}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Selecciona la provincia" />
                    </SelectTrigger>
                    <SelectContent>
                      {CUBA_PROVINCES.map((province) => (
                        <SelectItem key={province} value={province}>{province}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label>Municipio de entrega</Label>
                  <Select
                    value={cryptoRecipientData.municipality}
                    onValueChange={(municipality) => setCryptoRecipientData((prev) => ({
                      ...prev, municipality,
                    }))}
                    disabled={checkoutSubmitting || !cryptoRecipientData.province}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Selecciona el municipio" />
                    </SelectTrigger>
                    <SelectContent>
                      {getCubanMunicipalities(cryptoRecipientData.province).map((municipality) => (
                        <SelectItem key={municipality} value={municipality}>{municipality}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="crypto-recipient-address">Dirección de entrega</Label>
                  <Input id="crypto-recipient-address" autoComplete="street-address" maxLength={500}
                    value={cryptoRecipientData.address}
                    onChange={(e) => setCryptoRecipientData((prev) => ({ ...prev, address: e.target.value }))}
                    disabled={checkoutSubmitting} required placeholder="Calle, número, reparto y referencia" />
                </div>
                </>
              ) : (
                <p className="rounded-md bg-muted p-3 text-sm">
                  Recogerás el pedido en el negocio. No necesitas introducir una dirección de entrega.
                </p>
              )}
              <div className="space-y-1">
                <Label htmlFor="crypto-recipient-email">Correo electrónico</Label>
                <Input id="crypto-recipient-email" type="email" autoComplete="email" maxLength={254}
                  value={cryptoRecipientData.email}
                  onChange={(e) => setCryptoRecipientData((prev) => ({ ...prev, email: e.target.value }))}
                  disabled={checkoutSubmitting} required placeholder="correo@ejemplo.com" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="crypto-recipient-phone">Teléfono</Label>
                <Input id="crypto-recipient-phone" type="tel" autoComplete="tel" maxLength={20}
                  value={cryptoRecipientData.phone}
                  onChange={(e) => setCryptoRecipientData((prev) => ({ ...prev, phone: e.target.value }))}
                  disabled={checkoutSubmitting} required placeholder="+34 600 000 000" />
              </div>
            </div>
            {checkoutPaymentMethod === 'crypto' && (
            <div className="space-y-3 border-t pt-4">
              <h3 className="font-semibold">Método de pago</h3>
              {checkoutPaymentMethod !== 'transfermovil' && Array.isArray(cryptoConfig?.enabled) && cryptoConfig.enabled.length > 0 && (
                <label className="flex cursor-pointer items-start gap-2 rounded-md border p-3">
                  <input
                    type="radio"
                    name="checkout-payment-method"
                    checked={checkoutPaymentMethod === 'crypto'}
                    onChange={() => setCheckoutPaymentMethod('crypto')}
                    disabled={checkoutSubmitting}
                    className="mt-1"
                  />
                  <span>
                    <span className="font-medium">Criptomonedas</span>
                    <span className="block text-sm text-muted-foreground">Pago mediante una red crypto habilitada.</span>
                  </span>
                </label>
              )}
            </div>
            )}

            {checkoutPaymentMethod === 'transfermovil' && (
              <div className="rounded-md bg-muted p-3 text-sm space-y-1">
                <p className="font-semibold">Destinatario de Transfermóvil</p>
                <p>Tarjeta receptora: {checkoutBusiness?.transfermovilNumber}</p>
                <p>Titular: {checkoutBusiness?.transfermovilName}</p>
                <p>Móvil de contacto: {checkoutBusiness?.transfermovilContactPhone}</p>
                <p className="text-muted-foreground">El pedido quedará pendiente hasta que se revise el pago.</p>
              </div>
            )}
            {checkoutPaymentMethod === 'enzona' && (
              <div className="rounded-md bg-muted p-3 text-sm space-y-1">
                <p className="font-semibold">Datos para pagar por EnZona</p>
                <p>Destinatario: {checkoutBusiness?.enzonaRecipient}</p>
                <p>Tarjeta receptora: {checkoutBusiness?.enzonaCardNumber}</p>
                <p>Móvil de contacto: {checkoutBusiness?.enzonaPhone}</p>
                <p className="text-muted-foreground">El pedido quedará pendiente hasta que se revise el pago.</p>
              </div>
            )}

            {checkoutPaymentMethod === 'crypto' && (
              <div className="space-y-3 border-t pt-4">
              <Label htmlFor="crypto-network-select">Red de pago</Label>
            <Select
              value={cryptoSelectedKey}
              onValueChange={setCryptoSelectedKey}
              disabled={checkoutSubmitting}
            >
              <SelectTrigger id="crypto-network-select">
                <SelectValue placeholder="Selecciona una red" />
              </SelectTrigger>
              <SelectContent>
                {(cryptoConfig?.enabled || []).map((network) => {
                  const key = `${network.currency}:${network.network}`;
                  return (
                    <SelectItem key={key} value={key}>
                      <CurrencyIcon currency={network.currency} /> {network.label || `${network.currency} (${network.network})`}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
            {(() => {
              const items = cryptoPendingCheckout?.items || [];
              if (!items.length) return null;

              const roundMoney = (value) =>
                Math.round((value + Number.EPSILON) * 100) / 100;
              const subtotal = roundMoney(items.reduce(
                (sum, item) => sum + (Number(item.product?.price) || 0) * (Number(item.quantity) || 0),
                0
              ));
              const taxAmount = checkoutPaymentMethod === 'cash' ? 0 : roundMoney(items.reduce((sum, item) => {
                const rate = item.product?.taxPercent !== undefined && item.product?.taxPercent !== null
                  ? Number(item.product.taxPercent) : Number(checkoutBusiness?.taxPercent ?? 0);
                return sum + roundMoney((Number(item.product?.price) || 0) * (Number(item.quantity) || 0) * rate / 100);
              }, 0));
              const taxableSubtotal = roundMoney(subtotal + taxAmount);
              const orderCurrency = String(items[0]?.product?.currency || 'CUP').toUpperCase();
              const configuredRate = Number(settings?.usdRate);
              const usdRate = Number.isFinite(configuredRate) && configuredRate > 0
                ? configuredRate
                : 120;
              const feeCUP = deliveryMethod === 'delivery'
                ? Number(checkoutBusiness?.deliveryFeeCUP ?? 0)
                : 0;
              const fee = deliveryMethod !== 'delivery' ? 0
                : orderCurrency === 'CUP' ? roundMoney(feeCUP)
                : ['USD', 'USDT', 'USDC'].includes(orderCurrency) ? roundMoney(feeCUP / usdRate)
                : null;
              const total = fee === null ? taxableSubtotal : roundMoney(taxableSubtotal + fee);

              const amount = fee === null ? null
                : orderCurrency === 'CUP' ? total / usdRate
                : ['USD', 'USDT', 'USDC'].includes(orderCurrency) ? total
                : null;

              const selected = cryptoConfig?.enabled?.find(
                (network) => `${network.currency}:${network.network}` === cryptoSelectedKey
              );

              if (amount === null) {
                return (
                  <p className="text-sm text-destructive" role="alert">
                    No hay conversión configurada de {orderCurrency} a criptomonedas.
                  </p>
                );
              }

              return (
                <div className="rounded-md bg-muted p-3 space-y-1" aria-live="polite">
                  <p className="font-semibold">
                    Importe estimado: {amount.toLocaleString('es-ES', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 4
                    })} {selected?.currency || ''}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {selected?.network ? `Red: ${selected.network}. ` : ''}
                    El importe definitivo se confirmará al crear la factura.
                  </p>
                </div>
              );
            })()}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={checkoutSubmitting}
              onClick={closeCryptoSelector}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={checkoutSubmitting || (checkoutPaymentMethod === 'crypto' && !cryptoSelectedKey)}
              onClick={confirmCryptoCheckout}
            >
              {checkoutSubmitting ? 'Procesando...' : 'Confirmar y crear pedido'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <LegalDialog open={!!legalOpen} onOpenChange={(v) => !v && setLegalOpen(null)} kind={legalOpen} settings={settings} />
    </div>
  );
};

// ============ SUB COMPONENTS ============

// ============ LOGO UPLOADER ============
// Reusable logo upload control with preview, loader and remove button.
// Compresses to WebP/JPEG @ 512×512 max before passing the data URL to onChange.
// The backend turns base64 into a Cloudinary URL on save.
const LogoUploader = ({ value, onChange, compressLogo, label = 'Logo del negocio', size = 'md' }) => {
  const inputRef = React.useRef(null);
  const [busy, setBusy] = React.useState(false);
  const dims = size === 'sm' ? 'h-16 w-16' : size === 'lg' ? 'h-28 w-28' : 'h-20 w-20';
  const handleFile = async (file) => {
    if (!file) return;
    if (!(file.type || '').startsWith('image/')) { toast.error('Solo se permiten imágenes'); return; }
    if ((file.size || 0) > 5 * 1024 * 1024) { toast.error('El logo debe pesar menos de 5MB'); return; }
    setBusy(true);
    try {
      const dataUrl = await compressLogo(file);
      onChange(dataUrl);
    } catch {
      toast.error('No se pudo procesar la imagen');
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };
  return (
    <div>
      <Label className="text-sm">{label}</Label>
      <div className="mt-1 flex items-center gap-3">
        <div className={`${dims} rounded-2xl bg-muted border border-border overflow-hidden flex items-center justify-center relative shrink-0`}>
          {busy ? (
            <Loader2 className="h-6 w-6 text-[#1565C0] animate-spin" />
          ) : value ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={value}
              alt="logo preview"
              className="w-full h-full object-cover"
              loading="lazy"
              decoding="async"
            />
          ) : (
            <ImageIcon className="h-6 w-6 text-muted-foreground/50" />
          )}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => inputRef.current?.click()}
            >
              {busy ? (<><Loader2 className="h-3 w-3 mr-1 animate-spin" /> Subiendo...</>) : (value ? 'Cambiar logo' : 'Subir logo')}
            </Button>
            {value && !busy && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-destructive hover:text-destructive"
                onClick={() => onChange('')}
              >
                <X className="h-3 w-3 mr-1" /> Quitar
              </Button>
            )}
          </div>
          <p className="text-[11px] text-muted-foreground mt-1 leading-tight">
            JPG/PNG/WebP. Se comprime a ~512px (WebP) para carga rápida en móviles.
          </p>
        </div>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => handleFile(e.target.files?.[0])}
      />
    </div>
  );
};


const LogoSVG = ({ size = 40, showText = false, textWhite = false }) => (
  <img
    src="/ubik-logo-nuevo.jpg"
    width={Math.round(size * 2.7)}
    height={size}
    alt="UBIK2 YEMG"
    loading="eager"
    decoding="async"
    className="flex-shrink-0 object-contain"
    style={{ width: `${Math.round(size * 2.7)}px`, height: `${size}px` }}
  />
);

const Logo = ({ size = 'md', withText = false, onDark = false }) => {
  const px = size === 'lg' ? 56 : size === 'sm' ? 32 : 44;
  return (
    <div className="flex items-center gap-2.5">
      <LogoSVG size={px} />

    </div>
  );
};

const SearchBar = ({ value, onChange, onSubmit, placeholder, suggestions, open, setOpen, loading, onPick, usdRate, compact = false }) => {
  const [focused, setFocused] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const suggestionId = useId();
  const show = focused && open && (suggestions?.length > 0 || loading);

  useEffect(() => {
    setActiveIndex(-1);
  }, [value, suggestions]);

  const handleSearchKeyDown = (e) => {
    if (e.key === 'Escape') {
      setOpen(false);
      setActiveIndex(-1);
      return;
    }

    if (!suggestions?.length) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActiveIndex((current) => current >= suggestions.length - 1 ? 0 : current + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
      setActiveIndex((current) => current <= 0 ? suggestions.length - 1 : current - 1);
    } else if (e.key === 'Enter' && show && activeIndex >= 0 && activeIndex < suggestions.length) {
      e.preventDefault();
      onPick(suggestions[activeIndex]);
      setActiveIndex(-1);
    }
  };
  return (
    <div className="relative flex-1">
      <form onSubmit={(e) => { e.preventDefault(); setOpen(false); onSubmit(e); }}>
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground pointer-events-none" />
        <Input
          value={value}
          onChange={(e) => { onChange(e); setOpen(true); }}
          onFocus={() => { setFocused(true); setOpen(true); }}
          onBlur={() => setTimeout(() => setFocused(false), 180)}
          placeholder={placeholder}
          role="combobox"
          aria-label={placeholder || "Buscar productos y negocios"}
          aria-autocomplete="list"
          aria-haspopup="listbox"
          aria-expanded={Boolean(show)}
          aria-controls={suggestionId}
          aria-activedescendant={show && activeIndex >= 0 && activeIndex < suggestions.length ? `${suggestionId}-option-${activeIndex}` : undefined}
          onKeyDown={handleSearchKeyDown}
          className={compact ? 'pl-10 pr-20 h-11 text-base' : 'pl-10 pr-24 h-12 text-base bg-muted/40'}
          autoComplete="off"
        />
        <Button type="submit" size="sm" aria-label="Buscar" className="absolute right-1 top-1 h-10 min-w-11 px-3 brand-gradient text-white hover:opacity-90">
          Buscar
        </Button>
      </form>
      {show && (
        <div
          id={suggestionId}
          role="listbox"
          aria-label="Sugerencias de búsqueda"
          aria-busy={Boolean(loading)}
          className="absolute left-0 right-0 top-full mt-1 bg-popover border border-border rounded-md shadow-lg overflow-hidden z-50 max-h-80 overflow-y-auto"
        >
          {loading && suggestions.length === 0 && (
            <div role="status" aria-live="polite" className="p-3 text-xs text-muted-foreground flex items-center gap-2">
              <span className="inline-block h-3 w-3 rounded-full border-2 border-[#1565C0] border-t-transparent animate-spin" />
              Buscando sugerencias…
            </div>
          )}
          {suggestions.map((s, i) => (
            <button
              key={`${s.type}-${s.value}-${i}`}
              id={`${suggestionId}-option-${i}`}
              type="button"
              role="option"
              aria-selected={activeIndex === i}
              onMouseEnter={() => setActiveIndex(i)}
              aria-label={`${s.type === 'product' ? 'Producto' : s.type === 'business' ? 'Negocio' : 'Categoría'}: ${s.label}`}
              onMouseDown={(e) => { e.preventDefault(); onPick(s); setActiveIndex(-1); }}
              className="w-full text-left px-3 py-2 hover:bg-muted text-sm flex items-center justify-between gap-2 border-b last:border-b-0 border-border/40"
            >
              <span className="flex items-center gap-2 truncate">
                <span className="text-xs uppercase font-semibold text-muted-foreground w-16 flex-shrink-0">
                  {s.type === 'product' ? 'Producto' : s.type === 'business' ? 'Negocio' : 'Categoría'}
                </span>
                <span className="truncate">{s.label}</span>
              </span>
              {s.type === 'product' && s.price != null && (
                <span className="flex flex-col items-end gap-0.5 flex-shrink-0 max-w-[45%]">
                  <span className="text-xs font-bold text-[#1565C0] whitespace-nowrap">
                    <PriceWithCurrencyIcon value={s.price} currency={s.currency || 'CUP'} />
                  </span>
                  {['USD', 'USDT', 'USDC'].includes(String(s.currency || '').toUpperCase()) &&
                    Number(s.price) > 0 && Number(usdRate) > 0 && (
                    <span className="text-[11px] font-semibold text-muted-foreground whitespace-nowrap">
                      ≈ {new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 })
                        .format(Number(s.price) * Number(usdRate))} CUP
                    </span>
                  )}
                </span>
              )}
            </button>
          ))}
          {!loading && suggestions.length === 0 && (
            <div className="p-3 text-xs text-muted-foreground">Sin sugerencias. Pulsa Enter para buscar.</div>
          )}
        </div>
      )}
    </div>
  );
};

const Header = ({ t, lang, setLang, dark, setDark, user, business, onLogout, onLogin, onRegister, onPublish, onUpgradeSeller, searchInput, setSearchInput, onSearch, setView, favorites, cartCount = 0, dataSaver, setDataSaver, suggestions, suggestOpen, setSuggestOpen, suggestLoading, onSuggestionClick, usdRate, monetizationFeatures }) => {
  const isBuyer = user && !business;
  return (
  <header className="sticky top-0 z-40 bg-card border-b border-border shadow-sm">
    <div className="container mx-auto px-4 h-16 flex items-center gap-3">
      <button onClick={() => setView('home')} className="flex-shrink-0">
        <Logo />
      </button>

      <div className="hidden md:flex flex-1 max-w-2xl mx-2">
        <SearchBar
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          onSubmit={onSearch}
          placeholder={t.searchPlaceholder}
          suggestions={suggestions}
          open={suggestOpen}
          setOpen={setSuggestOpen}
          loading={suggestLoading}
          onPick={onSuggestionClick}
          usdRate={usdRate}
        />
      </div>

      <div className="flex items-center gap-1 ml-auto">
        {user && (monetizationFeatures?.affiliatesEnabled || monetizationFeatures?.advertisingEnabled || monetizationFeatures?.brandCampaignsEnabled) && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => { window.location.href = '/monetizacion'; }}
            className="hidden sm:inline-flex border-blue-600 text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950"
          >
            <TrendingUp className="h-4 w-4 mr-1" /> Monetizar
          </Button>
        )}
        <Button
          variant="outline"
          size="sm"
          onClick={() => { window.location.href = '/busco-y-ofrezco'; }}
          className="hidden sm:inline-flex border-emerald-600 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950"
        >
          <Search className="h-4 w-4 mr-1" /> BUSCO / OFREZCO
        </Button>
        <Button
          variant="default"
          size="sm"
          onClick={onPublish}
          className="hidden sm:flex bg-[#00A86B] hover:bg-[#008F5B] text-white font-semibold"
        >
          <Plus className="h-4 w-4 mr-1" /> {t.publish}
        </Button>

        <Button variant="ghost" size="icon" onClick={() => setView('favorites')} className="relative" aria-label={`Favoritos (${favorites.length})`} title="Favoritos">
          <Heart className="h-5 w-5" />
          {favorites.length > 0 && (
            <span className="absolute -top-1 -right-1 bg-[#00A86B] text-white text-[9px] rounded-full h-4 min-w-4 px-1 flex items-center justify-center font-bold">
              {favorites.length}
            </span>
          )}
        </Button>
        <Button variant="ghost" size="icon" onClick={() => setView('cart')} className="relative" aria-label="Abrir carrito" title="Carrito de compras">
          <ShoppingBag className="h-5 w-5" />
          {cartCount > 0 && <span className="absolute -top-1 -right-1 bg-amber-500 text-white text-[9px] rounded-full h-4 min-w-4 px-1 flex items-center justify-center font-bold">{cartCount}</span>}
        </Button>

        {/* Data saver toggle (ahorro de datos para conexiones lentas) */}
        <Button
          variant="ghost"
          size="icon"
          onClick={() => {
            setDataSaver(!dataSaver);
            toast.success(dataSaver ? 'Modo ahorro de datos: OFF' : 'Modo ahorro de datos: ON', { duration: 2200 });
          }}
          title={dataSaver ? 'Modo ahorro de datos activado (sin imágenes)' : 'Activar modo ahorro de datos'}
          className={dataSaver ? 'text-[#00A86B]' : ''}
          aria-label="Ahorro de datos"
        >
          {dataSaver ? <Leaf className="h-5 w-5" /> : <ImageIcon className="h-5 w-5" />}
        </Button>

        <Button variant="ghost" size="icon" onClick={() => setDark(!dark)} aria-label={dark ? "Activar tema claro" : "Activar tema oscuro"} title={dark ? "Activar tema claro" : "Activar tema oscuro"}>
          {dark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label={t.languageLabel} title={t.languageLabel}><Globe className="h-5 w-5" /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>{t.languageLabel}</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {Object.entries(LANG_NAMES).map(([k, n]) => (
              <DropdownMenuItem key={k} onClick={() => setLang(k)} className={lang === k ? 'bg-muted' : ''}>
                <span className="mr-2">{FLAGS[k]}</span> {n}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        {user ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="font-medium">
                <div className="h-7 w-7 rounded-full brand-gradient flex items-center justify-center text-white text-xs font-bold mr-1">
                  {(business?.name || user.email)[0]?.toUpperCase()}
                </div>
                <span className="hidden md:inline truncate max-w-32">{business?.name || user.email}</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>{business?.name || user.name || user.email}</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {!isBuyer && (
                <DropdownMenuItem onClick={() => setView('dashboard')}>
                  <LayoutDashboard className="h-4 w-4 mr-2" /> {t.panel}
                </DropdownMenuItem>
              )}
              {isBuyer && (
                <DropdownMenuItem onClick={onUpgradeSeller} className="text-[#00A86B] font-semibold">
                  <Store className="h-4 w-4 mr-2" /> Hazte vendedor
                </DropdownMenuItem>
              )}
              {isBuyer && (
                <DropdownMenuItem onClick={() => { window.location.href = '/transportista'; }}>
                  <MapPin className="h-4 w-4 mr-2" /> Solicitar ser transportista
                </DropdownMenuItem>
              )}
              {(monetizationFeatures?.affiliatesEnabled || monetizationFeatures?.advertisingEnabled || monetizationFeatures?.brandCampaignsEnabled) && (
                <DropdownMenuItem onClick={() => { window.location.href = '/monetizacion'; }}>
                  <TrendingUp className="h-4 w-4 mr-2 text-blue-600" /> Centro de monetización
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={() => setView('buyer-orders')}>
                <ShoppingBag className="h-4 w-4 mr-2" /> Mis compras y facturas
              </DropdownMenuItem>
              {user.role === 'admin' && (
                <DropdownMenuItem onClick={() => setView('admin')}>
                  <Crown className="h-4 w-4 mr-2 text-[#00A86B]" /> {t.admin}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={() => setView('favorites')}>
                <Heart className="h-4 w-4 mr-2" /> {t.favorites}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={onLogout} className="text-destructive">
                <LogOut className="h-4 w-4 mr-2" /> Cerrar sesión
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <>
            <Button variant="ghost" size="sm" onClick={onLogin} className="hidden sm:inline-flex">{t.enter}</Button>
            <Button size="sm" onClick={onRegister} className="brand-gradient text-white hover:opacity-90 sm:hidden">
              <Plus className="h-4 w-4" />
            </Button>
          </>
        )}
      </div>
    </div>

    {/* Mobile search with autocomplete */}
    <div className="md:hidden border-t border-border px-4 py-2 bg-muted/30">
      <SearchBar
        compact
        value={searchInput}
        onChange={(e) => setSearchInput(e.target.value)}
        onSubmit={onSearch}
        placeholder={t.searchPlaceholder}
        suggestions={suggestions}
        open={suggestOpen}
        setOpen={setSuggestOpen}
        loading={suggestLoading}
        onPick={onSuggestionClick}
        usdRate={usdRate}
      />
    </div>
  </header>
  );
};

// ============ HOME ============

function PublicInvoiceScanner({ token, user, business, onLoginNeeded }) {
  const [open, setOpen] = React.useState(false);
  const [scanning, setScanning] = React.useState(false);
  const [value, setValue] = React.useState('');
  const [invoice, setInvoice] = React.useState(null);
  const [error, setError] = React.useState('');
  const [loading, setLoading] = React.useState(false);
  const [resolvedInvoiceId, setResolvedInvoiceId] = React.useState('');
  const [actionsInfo, setActionsInfo] = React.useState(null);
  const [actionLoading, setActionLoading] = React.useState('');
  const [actionMessage, setActionMessage] = React.useState('');
  const videoRef = React.useRef(null);

  const stopCamera = React.useCallback(() => {
    const video = videoRef.current;
    if (video && video.srcObject) {
      video.srcObject.getTracks().forEach(track => track.stop());
      video.srcObject = null;
    }
  }, []);

  React.useEffect(() => () => stopCamera(), [stopCamera]);

  const lookup = async (input) => {
    const raw = String(input || '').trim();
    if (!raw) return;
    let token = raw;
    try {
      if (/^https?:\/\//i.test(raw)) {
        const url = new URL(raw);
        const match = url.pathname.match(/\/invoice\/([^/]+)/);
        if (!match) throw new Error('El QR no contiene un enlace de factura reconocido.');
        token = decodeURIComponent(match[1]);
      }
    } catch (e) {
      setError(e.message || 'Código QR no válido.');
      return;
    }

    if (!/^[0-9a-f-]{36}$/i.test(token)) {
      setError('Introduce un QR de factura o su identificador válido.');
      return;
    }

    setLoading(true);
    setError('');
    setInvoice(null);
    setResolvedInvoiceId('');
    setActionsInfo(null);
    setActionMessage('');
    try {
      const response = await fetch('/api/public/invoices/' + encodeURIComponent(token), {
        method: 'GET',
        cache: 'no-store'
      });
      const data = await response.json();
      if (!response.ok || !data.valid) {
        throw new Error(data.error || 'Factura no encontrada o no válida.');
      }
      setInvoice(data);
      setResolvedInvoiceId(token);
      setValue(raw);
      setScanning(false);
      stopCamera();
    } catch (e) {
      setError(e.message || 'No se pudo verificar la factura.');
    } finally {
      setLoading(false);
    }
  };

  React.useEffect(() => {
    if (!invoice || !resolvedInvoiceId || !token || !user) {
      setActionsInfo(null);
      return;
    }

    let cancelled = false;

    api('/invoices/' + encodeURIComponent(resolvedInvoiceId) + '/actions', {
      token,
      timeout: 12000,
      retries: 0,
    }).then(data => {
      if (!cancelled) {
        setActionsInfo(data);
        setActionMessage('');
      }
    }).catch(() => {
      if (!cancelled) {
        setActionsInfo(null);
        setActionMessage(
          'No se pudieron consultar las acciones. Comprueba que has iniciado sesión con la cuenta del comprador o del negocio vendedor.'
        );
      }
    });

    return () => { cancelled = true; };
  }, [invoice, resolvedInvoiceId, token, user]);

  const confirmQrAction = async (action) => {
    if (!token || !user || !actionsInfo?.orderId || !resolvedInvoiceId) {
      setActionMessage('Inicia sesión con la cuenta autorizada para continuar.');
      return;
    }

    setActionLoading(action);
    setActionMessage('');

    try {
      const isDelivery = action === 'delivery';
      if (
        isDelivery &&
        !actionsInfo.actions?.confirmDelivery
      ) {
        throw new Error('La entrega no está disponible para este pedido.');
      }
      if (
        !isDelivery &&
        !actionsInfo.actions?.confirmReceipt
      ) {
        throw new Error('La recepción no está disponible para este pedido.');
      }

      const path = isDelivery
        ? '/seller/orders/' + encodeURIComponent(actionsInfo.orderId) + '/confirm-delivery'
        : '/orders/' + encodeURIComponent(actionsInfo.orderId) + '/confirm-receipt';

      await api(path, {
        method: 'POST',
        token,
        body: { publicInvoiceId: resolvedInvoiceId },
        timeout: 15000,
        retries: 0,
      });

      const updated = await api(
        '/invoices/' + encodeURIComponent(resolvedInvoiceId) + '/actions',
        { token, timeout: 12000, retries: 0 }
      );

      setActionsInfo(updated);
      setActionMessage(
        isDelivery
          ? 'Entrega confirmada correctamente.'
          : 'Recepción confirmada correctamente.'
      );
    } catch (e) {
      setActionMessage(e.message || 'No se pudo registrar la confirmación.');
    } finally {
      setActionLoading('');
    }
  };

  React.useEffect(() => {
    if (!open || !scanning) return;
    let cancelled = false;
    let stream = null;
    let frame = null;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    const scanFrame = async () => {
      if (cancelled) return;
      const video = videoRef.current;
      if (video && ctx && video.readyState >= 2 && video.videoWidth > 0) {
        try {
          const width = Math.min(video.videoWidth, 640);
          const height = Math.max(1, Math.round(width * video.videoHeight / video.videoWidth));
          canvas.width = width;
          canvas.height = height;
          ctx.drawImage(video, 0, 0, width, height);
          const pixels = ctx.getImageData(0, 0, width, height);
          const code = jsQR(pixels.data, width, height, { inversionAttempts: 'attemptBoth' });
          if (code && code.data) {
            setValue(code.data);
            setScanning(false);
            await lookup(code.data);
            return;
          }
        } catch (_) {}
      }
      if (!cancelled) frame = requestAnimationFrame(scanFrame);
    };

    const start = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('Este navegador no permite acceder a la cámara. Utiliza una imagen QR o pega el enlace de la factura.');
        }
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false
        });
        if (cancelled) {
          stream.getTracks().forEach(track => track.stop());
          return;
        }
        const video = videoRef.current;
        if (!video) {
          stream.getTracks().forEach(track => track.stop());
          return;
        }
        video.srcObject = stream;
        await video.play();
        if (!cancelled) scanFrame();
      } catch (e) {
        setError(e.message || 'No se pudo abrir la cámara. Comprueba los permisos o utiliza una imagen QR.');
        setScanning(false);
      }
    };

    start();
    return () => {
      cancelled = true;
      if (frame) cancelAnimationFrame(frame);
      if (stream) stream.getTracks().forEach(track => track.stop());
      if (videoRef.current) videoRef.current.srcObject = null;
    };
  }, [open, scanning]);

  const scanImage = async (file) => {
    if (!file) return;
    setError('');
    let bitmap = null;
    let objectUrl = null;
    try {
      let source;
      if (typeof createImageBitmap === 'function') {
        bitmap = await createImageBitmap(file);
        source = bitmap;
      } else {
        objectUrl = URL.createObjectURL(file);
        source = await new Promise((resolve, reject) => {
          const image = new Image();
          image.onload = () => resolve(image);
          image.onerror = () => reject(new Error('No se pudo abrir la imagen seleccionada.'));
          image.src = objectUrl;
        });
      }

      const width = source.width || source.naturalWidth;
      const height = source.height || source.naturalHeight;
      if (!width || !height) throw new Error('La imagen no tiene dimensiones válidas.');

      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 1200 / Math.max(width, height));
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('No se pudo procesar la imagen.');

      ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(pixels.data, canvas.width, canvas.height, { inversionAttempts: 'attemptBoth' });
      if (!code || !code.data) {
        throw new Error('No se encontró un QR legible. Prueba con una imagen más nítida.');
      }
      setValue(code.data);
      await lookup(code.data);
    } catch (e) {
      setError(e.message || 'No se pudo leer esa imagen.');
    } finally {
      if (bitmap && typeof bitmap.close === 'function') bitmap.close();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    }
  };

  return (
    <div className="mt-4 mx-auto max-w-2xl rounded-2xl border border-white/30 bg-white/95 p-4 text-left text-gray-900 shadow-lg">
      <button type="button" onClick={() => { setOpen(!open); setError(''); }}
        className="w-full rounded-xl bg-[#1565C0] px-4 py-3 font-bold text-white">
        {open ? 'Cerrar verificador de facturas' : '📷 Escanear QR / verificar factura'}
      </button>
      {open && (
        <div className="mt-4 space-y-3">
          <p className="text-sm text-gray-700">Disponible sin iniciar sesión. Consultar una factura no confirma el pago ni libera fondos.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => { setError(''); setInvoice(null); setScanning(true); }}
              className="rounded-lg border px-3 py-2 text-sm font-semibold">Abrir cámara</button>
            <label className="cursor-pointer rounded-lg border px-3 py-2 text-sm font-semibold">
              Leer imagen QR
              <input type="file" accept="image/*" className="sr-only"
                onChange={e => scanImage(e.target.files?.[0])} />
            </label>
          </div>
          <video ref={videoRef} autoPlay playsInline muted
            className={scanning ? 'w-full max-h-64 rounded-xl bg-black object-contain' : 'hidden'} />
          <form onSubmit={e => { e.preventDefault(); lookup(value); }} className="flex gap-2">
            <input value={value} onChange={e => setValue(e.target.value)}
              placeholder="Pega el enlace o ID de la factura"
              className="min-w-0 flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm" />
            <button disabled={loading} className="rounded-lg bg-gray-900 px-3 py-2 text-sm font-bold text-white">
              {loading ? 'Verificando…' : 'Verificar'}
            </button>
          </form>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          {invoice && (
            <div className="space-y-2 rounded-xl border border-green-300 bg-green-50 p-3 text-sm">
              <h3 className="font-bold text-green-900">Factura válida según el servidor</h3>
              <p><b>Número:</b> {invoice.invoiceNumber || invoice.publicInvoiceId || '—'}</p>
              <p><b>Negocio:</b> {invoice.businessName || '—'}</p>
              <div><b>Productos:</b>
                {Array.isArray(invoice.items) && invoice.items.length
                  ? <ul className="list-disc pl-5">{invoice.items.map((item, i) =>
                      <li key={i}>{item.name || item.title || item.productName || 'Producto'} × {item.quantity ?? item.qty ?? 1}</li>
                    )}</ul>
                  : <p>Sin detalles de productos disponibles.</p>}
              </div>
              <p><b>Total original:</b> {invoice.total ?? '—'} {invoice.currency || '—'}</p>
              {['transfermovil', 'enzona'].includes(
                String(invoice.paymentMethod || '').toLowerCase()
              ) && (
                Number.isFinite(Number(invoice.localPaymentAmountCUP)) &&
                Number(invoice.localPaymentAmountCUP) > 0 ? (
                  <p className="font-bold text-green-800">
                    Importe a transferir: {formatMoney(Number(invoice.localPaymentAmountCUP), 'CUP')}
                  </p>
                ) : String(invoice.currency || 'CUP').toUpperCase() === 'CUP' &&
                  Number.isFinite(Number(invoice.total)) &&
                  Number(invoice.total) > 0 ? (
                  <p className="font-bold text-green-800">
                    Importe a transferir: {formatMoney(Number(invoice.total), 'CUP')}
                  </p>
                ) : (
                  <p className="font-semibold text-red-700">
                    Importe CUP no disponible. Confirma con soporte antes de pagar.
                  </p>
                )
              )}
              <p><b>Estado del pago:</b> {invoice.paymentStatus || 'No disponible'}</p>
              <p className="text-xs text-gray-700">
                La validez de la factura no demuestra por sí sola que el pago esté confirmado.
                Escanear el QR públicamente no modifica pedidos ni pagos.
              </p>

              {!token || !user ? (
                <button
                  type="button"
                  onClick={() => onLoginNeeded?.()}
                  className="w-full rounded-lg bg-blue-700 px-3 py-2 font-bold text-white"
                >
                  Iniciar sesión para confirmar entrega o recepción
                </button>
              ) : (
                <div className="space-y-2 border-t border-green-200 pt-3">
                  {actionsInfo?.actions?.confirmDelivery && (
                    <button
                      type="button"
                      disabled={!!actionLoading}
                      onClick={() => confirmQrAction('delivery')}
                      className="w-full rounded-lg bg-blue-700 px-3 py-2 font-bold text-white disabled:opacity-50"
                    >
                      {actionLoading === 'delivery'
                        ? 'Confirmando entrega…'
                        : 'Confirmar entrega (vendedor)'}
                    </button>
                  )}

                  {actionsInfo?.actions?.confirmReceipt && (
                    <button
                      type="button"
                      disabled={!!actionLoading}
                      onClick={() => confirmQrAction('receipt')}
                      className="w-full rounded-lg bg-green-700 px-3 py-2 font-bold text-white disabled:opacity-50"
                    >
                      {actionLoading === 'receipt'
                        ? 'Confirmando recepción…'
                        : 'Confirmar recepción (comprador)'}
                    </button>
                  )}

                  {actionsInfo && !actionsInfo.actions?.confirmDelivery &&
                    !actionsInfo.actions?.confirmReceipt && (
                      <p className="text-xs text-gray-700">
                        No hay acciones disponibles para esta cuenta en el estado actual de la factura.
                      </p>
                    )}
                </div>
              )}

              {actionMessage && (
                <p role="status" className="rounded-lg bg-white p-2 text-sm text-gray-800">
                  {actionMessage}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const Home = ({ t, stats, categories, category, setCategory, featured, products, loading, topBusinesses = [], filters, setFilters, onProduct, onBusiness, favorites, toggleFav, onShare, onReport, onCTA, onOpenFilters, resetFilters, query, setQuery, searchInput, setSearchInput, onSearch, onPublish, onRegister, isLogged, token, user, business, onLoginNeeded, dataSaver, hasMore, loadingMore, onLoadMore, suggestions, suggestOpen, setSuggestOpen, suggestLoading, onSuggestionClick, onFavorites, onAddToCart, usdRate }) => {
  const [showFeaturedProducts, setShowFeaturedProducts] = React.useState(true);
  const [showFeaturedBusinesses, setShowFeaturedBusinesses] = React.useState(true);
  const hasFiltersOrQuery = query || category || filters.location || filters.priceMin || filters.priceMax || filters.since || filters.subcategory || filters.businessType || filters.country || filters.province || filters.municipality || filters.businessName || filters.featuredOnly;

  return (
    <>
      {/* HERO - compact, mobile-app feel. Products + businesses visible in first viewport. */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 brand-gradient opacity-95" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_50%,rgba(255,255,255,0.15),transparent_50%)]" />
        <div className="relative container mx-auto px-4 pt-6 pb-10 md:pt-8 md:pb-12 text-white">
          <div className="max-w-3xl mx-auto text-center">
            <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight leading-tight drop-shadow">
              {t.slogan}
            </h1>
            <p className="text-white/90 mt-1 text-sm md:text-base">{t.subSlogan}</p>

            {/* Big prominent search — the main entry point */}
            <div className="mt-4 max-w-2xl mx-auto">
              <div className="relative bg-white rounded-2xl shadow-2xl p-2 text-gray-900 [&_input]:!text-gray-900 [&_input]:placeholder:!text-gray-500">
                <SearchBar
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  onSubmit={onSearch}
                  placeholder={t.searchPlaceholder}
                  suggestions={suggestions}
                  open={suggestOpen}
                  setOpen={setSuggestOpen}
                  loading={suggestLoading}
                  onPick={onSuggestionClick}
                  usdRate={usdRate}
                />
              </div>
            </div>

            <PublicInvoiceScanner token={token} user={user} business={business} onLoginNeeded={onLoginNeeded} />

            {/* CTA buttons compact */}
            <div className="mt-3 flex gap-2 justify-center max-w-xl mx-auto">
              <Button
                size="sm"
                onClick={onPublish}
                className="h-10 bg-[#00A86B] hover:bg-[#008F5B] text-white font-bold shadow-lg flex-1 md:flex-initial md:px-6"
              >
                <Plus className="h-4 w-4 mr-1.5" /> Publicar gratis
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => { window.location.href = '/busco-y-ofrezco'; }}
                className="h-10 bg-white/10 backdrop-blur-md border-white/50 text-white hover:bg-white/20 font-bold flex-1 md:flex-initial md:px-6"
              >
                <Search className="h-4 w-4 mr-1.5" /> BUSCO / OFREZCO
              </Button>
              {!isLogged && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={onRegister}
                  className="h-10 bg-white/10 backdrop-blur-md border-white/40 text-white hover:bg-white/20 font-bold flex-1 md:flex-initial md:px-6"
                >
                  <Store className="h-4 w-4 mr-1.5" /> Crear cuenta
                </Button>
              )}
            </div>

            {/* Trust signals - tiny inline */}
            <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 mt-4 text-white/90 text-[11px] md:text-xs">
              <div className="flex items-center gap-1"><ShieldCheck className="h-3.5 w-3.5" /> Seguro</div>
              <div className="flex items-center gap-1"><TrendingUp className="h-3.5 w-3.5" /> Rápido</div>
              <div className="flex items-center gap-1"><Sparkles className="h-3.5 w-3.5" /> Sin comisiones</div>
            </div>
          </div>
        </div>
      </section>

      {/* CATEGORIES - keep available while searching or filtering */}
      <section id="categories-section" className="container mx-auto px-4 mt-6 relative z-10">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">{t.categories}</h2>
            {category && (
              <Button variant="ghost" size="sm" onClick={() => setCategory('')} className="h-7">
                <X className="h-3 w-3 mr-1" /> {t.clear}
              </Button>
            )}
          </div>
          <div className="flex gap-2 overflow-x-auto pb-2 -mx-4 px-4" style={{ scrollbarWidth: 'thin' }}>
            {categories.map((c) => (
              <button
                key={c.id}
                onClick={() => {
                  setCategory(category === c.id ? '' : c.id);
                  setQuery('');
                  setSearchInput('');
                  setSuggestOpen(false);
                  setFilters({ ...filters, subcategory: '' });
                }}
                className={`shrink-0 flex flex-col items-center justify-center gap-1 min-w-[78px] py-2.5 px-3 rounded-2xl border-2 transition-all ${
                  category === c.id
                    ? 'border-[#1565C0] bg-[#1565C0]/10 shadow-md'
                    : 'border-border bg-card hover:border-[#1565C0]/40'
                }`}
              >
                <span className="text-2xl leading-none">{c.icon}</span>
                <span className={`text-[13px] font-semibold text-center leading-tight line-clamp-2 ${category === c.id ? 'text-[#1565C0]' : 'text-foreground'}`}>{c.name}</span>
              </button>
            ))}
          </div>
      </section>

      {/* FEATURED PRODUCTS - PRIMARY HERO CONTENT (above everything else on home) */}
      {!hasFiltersOrQuery && featured.length > 0 && (
        <section className="container mx-auto px-4 mt-8 mb-8">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-3">
              <h2 className="text-xl md:text-2xl font-extrabold flex items-center gap-2">
                <Star className="h-5 w-5 text-amber-500 fill-amber-500" /> Destacados
              </h2>
              <button type="button" onClick={() => setShowFeaturedProducts(v => !v)}
                aria-expanded={showFeaturedProducts}
                className="text-xs font-semibold rounded-lg border border-border px-3 py-2 hover:bg-muted">
                {showFeaturedProducts ? 'Ocultar' : 'Mostrar'}
              </button>
            </div>
            <span className="text-xs text-muted-foreground">{featured.length}</span>
          </div>
{showFeaturedProducts && (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 md:gap-4">
            {featured.map((p) => (
              <ProductCard key={p.id} p={p} onClick={() => onProduct(p.id)} isFav={favorites.includes(p.id)} onFav={() => toggleFav(p.id)} onShare={() => onShare(p)} onReport={() => onReport(p.id, null)} onAddToCart={onAddToCart} usdRate={usdRate} />
            ))}
          </div>
          )}
        </section>
      )}

      {/* FEATURED BUSINESSES - horizontal carousel */}
      {!hasFiltersOrQuery && topBusinesses.length > 0 && (
        <section className="container mx-auto px-4 mb-10">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-3">
              <h2 className="text-xl md:text-2xl font-extrabold flex items-center gap-2">
                <Store className="h-5 w-5 text-[#00A86B]" /> Negocios destacados
              </h2>
              <button type="button" onClick={() => setShowFeaturedBusinesses(v => !v)}
                aria-expanded={showFeaturedBusinesses}
                className="text-xs font-semibold rounded-lg border border-border px-3 py-2 hover:bg-muted">
                {showFeaturedBusinesses ? 'Ocultar' : 'Mostrar'}
              </button>
            </div>
            <span className="text-xs text-muted-foreground">{topBusinesses.length}</span>
          </div>
{showFeaturedBusinesses && (
          <div className="flex gap-3 overflow-x-auto pb-3 -mx-4 px-4 snap-x snap-mandatory" style={{ scrollbarWidth: 'thin' }}>
            {topBusinesses.map((b) => (
              <button
                key={b.id}
                onClick={() => onBusiness(b.id)}
                className="snap-start shrink-0 w-[180px] md:w-[210px] rounded-2xl border border-border bg-card overflow-hidden text-left hover:border-[#1565C0]/50 hover:shadow-lg transition group"
              >
                <div className="h-24 brand-gradient relative">
                  {b.logo ? (
                    <img
                      src={cdnThumb(b.logo, 240)}
                      alt={b.name}
                      loading="lazy"
                      decoding="async"
                      className="absolute left-1/2 -translate-x-1/2 -bottom-7 h-14 w-14 rounded-2xl object-cover border-4 border-card shadow-md bg-card"
                    />
                  ) : (
                    <div className="absolute left-1/2 -translate-x-1/2 -bottom-7 h-14 w-14 rounded-2xl bg-card border-4 border-card flex items-center justify-center text-2xl font-bold text-[#1565C0]">
                      {b.name?.[0]?.toUpperCase() || '?'}
                    </div>
                  )}
                </div>
                <div className="pt-9 px-3 pb-3 text-center">
                  <div className="font-bold text-sm line-clamp-1 flex items-center justify-center gap-1">
                    {b.name}
                    {b.verified && <ShieldCheck className="h-3.5 w-3.5 text-[#1565C0] shrink-0" />}
                  </div>
                  {b.location && (
                    <div className="text-[11px] text-muted-foreground line-clamp-1 mt-0.5 flex items-center justify-center gap-1">
                      <MapPin className="h-3 w-3" /> {b.location}
                    </div>
                  )}
                  <div className="mt-2 inline-flex items-center gap-1 text-[11px] bg-[#1565C0]/10 text-[#1565C0] font-semibold rounded-full px-2 py-0.5">
                    <ShoppingBag className="h-3 w-3" /> {b.productsCount} productos
                  </div>
                </div>
              </button>
            ))}
          </div>
          )}
        </section>
      )}

      {/* FILTERS BAR */}
      {hasFiltersOrQuery && (
        <section className="container mx-auto px-4 mt-6">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="text-xs">
              {products.length} resultado{products.length !== 1 ? 's' : ''}
            </Badge>
            {query && <Badge className="bg-[#1565C0] text-white">"{query}" <X className="h-3 w-3 ml-1 cursor-pointer" onClick={() => { setQuery(''); setSearchInput(''); }} /></Badge>}
            {category && <Badge className="bg-[#1565C0] text-white">{categories.find(c => c.id === category)?.name} <X className="h-3 w-3 ml-1 cursor-pointer" onClick={() => setCategory('')} /></Badge>}
            {filters.location && <Badge className="bg-[#1565C0] text-white">{filters.location}</Badge>}
            <Button variant="outline" size="sm" onClick={onOpenFilters}>
              <Filter className="h-3 w-3 mr-1" /> {t.filters}
            </Button>
            <Button variant="ghost" size="sm" onClick={resetFilters}>{t.clear}</Button>
          </div>
        </section>
      )}

      {/* PRODUCTS (search/filter results) */}
      <section className="container mx-auto px-4 mt-8 mb-12" id="explore">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl md:text-2xl font-bold">
            {hasFiltersOrQuery ? `Resultados (${products.length})` : t.latest}
          </h2>
          {!hasFiltersOrQuery && (
            <Button variant="outline" size="sm" onClick={onOpenFilters}>
              <Filter className="h-4 w-4 mr-1" /> {t.filters}
            </Button>
          )}
        </div>
        {loading ? <ProductGridSkeleton /> : products.length === 0 ? (
          <div className="text-center py-16">
            <ShoppingBag className="h-12 w-12 mx-auto text-muted-foreground/30 mb-3" />
            <p className="text-muted-foreground">{t.noResults}</p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 md:gap-4">
              {products.map((p) => (
                <ProductCard key={p.id} p={p} onClick={() => onProduct(p.id)} isFav={favorites.includes(p.id)} onFav={() => toggleFav(p.id)} onShare={() => onShare(p)} onReport={() => onReport(p.id, null)} onAddToCart={onAddToCart} usdRate={usdRate} />
              ))}
            </div>
            {hasMore && (
              <div className="flex justify-center mt-6">
                <Button
                  onClick={onLoadMore}
                  disabled={loadingMore}
                  variant="outline"
                  size="lg"
                  className="min-w-48 border-[#1565C0] text-[#1565C0] hover:bg-[#1565C0] hover:text-white"
                >
                  {loadingMore ? (
                    <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Cargando…</>
                  ) : (
                    <>Cargar más productos <ChevronRight className="h-4 w-4 ml-1" /></>
                  )}
                </Button>
              </div>
            )}
            {!hasMore && products.length > 12 && (
              <div className="text-center mt-6 text-xs text-muted-foreground">
                ✅ Has visto todos los productos disponibles
              </div>
            )}
          </>
        )}
      </section>

      {/* (Featured products were moved ABOVE the latest grid for better mobile UX) */}

      {/* STATS BANNER */}
      <section className="container mx-auto px-4 mb-12">
        <div className="rounded-2xl brand-gradient text-white p-6 md:p-10 text-center">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-white/80 mb-3">
            {t.stats} · <span className="text-white/60 text-[10px]">en tiempo real</span>
          </h3>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mt-4">
            {[
              { v: stats.productsCount || 0, l: 'Productos activos' },
              { v: stats.servicesCount || 0, l: 'Servicios' },
              { v: stats.activeBusinessesCount || 0, l: 'Negocios activos' },
              { v: stats.businessesCount || 0, l: 'Negocios totales' },
              { v: 250 + (Number(stats.usersCount) || 0), l: 'Usuarios' },
            ].map((s, i) => (
              <div key={i}>
                <div className="text-2xl md:text-4xl font-extrabold tabular-nums">{Number(s.v).toLocaleString('es-ES')}</div>
                <div className="text-xs md:text-sm text-white/90 mt-1">{s.l}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="container mx-auto px-4 mb-16">
        <Card className="overflow-hidden border-0 shadow-xl">
          <CardContent className="p-6 md:p-12 flex flex-col md:flex-row items-center justify-between gap-6">
            <div>
              <h3 className="text-2xl md:text-3xl font-extrabold">{t.cta}</h3>
              <p className="text-muted-foreground mt-2 max-w-xl">{t.ctaSub}</p>
            </div>
            <Button size="lg" onClick={onCTA} className="bg-[#00A86B] hover:bg-[#008F5B] text-white font-semibold px-8 h-12 text-base">
              <Plus className="h-5 w-5 mr-2" /> {t.publishFree}
            </Button>
          </CardContent>
        </Card>
      </section>
    </>
  );
};

// Métodos de pago disponibles según la configuración del negocio.
const getAvailableBusinessPaymentMethods = (business) => {
  if (!business) return [];

  // La API pública entrega la lista calculada con la configuración privada completa.
  if (Array.isArray(business.availablePaymentMethods)) {
    return business.availablePaymentMethods.filter(
      (method) => ['crypto', 'transfermovil', 'enzona'].includes(method)
    );
  }

  const methods = [];

  if (business.cryptoEnabled === true) methods.push('crypto');

  const tmReady = business.transfermovilEnabled === true && [
    business.transfermovilNumber,
    business.transfermovilName,
    business.transfermovilContactPhone,
    business.transfermovilVerificationPhone,
  ].every((value) => typeof value === 'string' && value.trim());

  if (tmReady) methods.push('transfermovil');

  const enzonaReady = business.enzonaEnabled === true && [
    business.enzonaRecipient,
    business.enzonaCardNumber,
    business.enzonaPhone,
  ].every((value) => typeof value === 'string' && value.trim());

  if (enzonaReady) methods.push('enzona');

  return methods;
};

const getProductPaymentMethods = (product) => {
  const businessMethods = getAvailableBusinessPaymentMethods(product?.business);
  const productMethods = Array.isArray(product?.allowedPaymentMethods)
    ? product.allowedPaymentMethods
    : businessMethods;

  // Solo permitir métodos configurados y habilitados actualmente en el negocio.
  return [...new Set(productMethods)].filter(
    (method) => businessMethods.includes(method)
  );
};

// ============ PRODUCT CARD ============
const ProductCard = ({ p, onClick, isFav, onFav, onShare, onReport, highlight, onAddToCart, usdRate }) => {
  const contactsHidden = p.contactsHidden === true || p.showPublicContact === false || p.business?.contactsHidden === true;
  const { waLink, tgLink, smsLink } = contactsHidden ? {} : buildContactLinks(p);

  return (
    <Card
      className={`overflow-hidden cursor-pointer group bg-card border-border hover:shadow-xl transition-all hover-lift fade-in-up ${highlight ? 'ring-1 ring-amber-400/40' : ''}`}
      onClick={onClick}
    >
      <div className="relative aspect-square overflow-hidden bg-muted">
        {p.image ? (
          <img
            src={p.image}
            alt={p.name}
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          />
        ) : p.hasImage ? (
          // Lite/data-saver mode: image not loaded — placeholder explaining why
          <div className="w-full h-full flex flex-col items-center justify-center text-muted-foreground/70 bg-gradient-to-br from-[#1565C0]/5 to-[#00A86B]/5">
            <ImageOff className="h-10 w-10 mb-1" />
            <span className="text-[10px] text-center px-2">Imagen omitida (ahorro de datos)</span>
          </div>
        ) : (
          <div className="w-full h-full flex items-center justify-center text-muted-foreground/40">
            <ShoppingBag className="h-12 w-12" />
          </div>
        )}
        {p.featured && (
          <Badge className="absolute top-2 left-2 bg-amber-500 text-black border-0 shadow-md text-[10px]">
            <Sparkles className="h-2.5 w-2.5 mr-1" /> Destacado
          </Badge>
        )}
        <button
          type="button"
          aria-label={isFav ? `Quitar ${p.name} de favoritos` : `Añadir ${p.name} a favoritos`}
          onClick={(e) => { e.stopPropagation(); onFav(); }}
          className="absolute top-2 right-2 h-11 w-11 rounded-full bg-white/90 backdrop-blur flex items-center justify-center shadow-md hover:scale-110 transition"
        >
          <Heart className={`h-5 w-5 ${isFav ? 'fill-red-500 text-red-500' : 'text-foreground'}`} />
        </button>
      </div>

      <CardContent className="p-3">
        <div className="text-xl md:text-2xl font-extrabold text-[#00A86B] leading-none"><PriceWithCurrencyIcon value={p.price} currency={p.currency} /></div>
        {['USD', 'USDT', 'USDC'].includes(String(p.currency || '').toUpperCase()) && Number(p.price) > 0 && Number(usdRate) > 0 && (
          <div className="text-xs font-semibold text-muted-foreground mt-1">
            {new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 }).format(Number(p.price) * Number(usdRate))} CUP
          </div>
        )}
        <div className="text-[15px] font-semibold mt-1.5 line-clamp-2 leading-snug min-h-[2.75rem]">{p.name}</div>
        <div
          className={`mt-2 flex items-center gap-1.5 text-xs font-semibold ${p.stock == null ? 'text-amber-700' : Number(p.stock) > 0 ? 'text-[#008F5B]' : 'text-red-600'}`}
          aria-label={p.stock == null ? 'Disponibilidad por confirmar' : Number(p.stock) > 0 ? 'Producto disponible' : 'Producto agotado'}
        >
          <span className={`h-2 w-2 rounded-full ${p.stock == null ? 'bg-amber-500' : Number(p.stock) > 0 ? 'bg-[#00A86B]' : 'bg-red-500'}`} aria-hidden="true" />
          {p.stock == null ? 'Consultar disponibilidad' : Number(p.stock) > 0 ? 'Disponible' : 'Agotado'}
        </div>
        {p.business?.name && (
          <div className="text-[13px] font-semibold text-[#1565C0] mt-1 truncate" title={p.business.name}>
            {p.business.name}
          </div>
        )}
        <div className="flex items-center justify-between mt-1 text-xs text-muted-foreground">
          <span className="flex items-center gap-0.5 truncate">
            <MapPin className="h-4 w-4 flex-shrink-0" />
            <span className="truncate">{p.location || p.business?.location || 'Cuba'}</span>
          </span>
          <span className="flex items-center gap-0.5 flex-shrink-0" suppressHydrationWarning>
            <Clock className="h-4 w-4" /> {timeAgo(p.createdAt)}
          </span>
        </div>
        {getProductPaymentMethods(p).length > 0 && (
          <button
            type="button"
            disabled={p.available === false || (p.stock != null && !(Number(p.stock) > 0))}
            onClick={(e) => { e.stopPropagation(); onAddToCart?.(p); }}
            className="mt-3 w-full h-11 rounded-lg bg-[#1565C0] hover:bg-[#0d4fa3] disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold flex items-center justify-center gap-2 transition"
          >
            <ShoppingBag className="h-4 w-4" />
            {p.stock == null || Number(p.stock) > 0 ? 'Añadir al carrito' : 'Sin stock'}
          </button>
        )}
        <div className="flex gap-1.5 mt-2.5" onClick={(e) => e.stopPropagation()}>
          {waLink && (
            <a href={waLink} target="_blank" rel="noopener noreferrer" className="flex-1 h-12 min-w-0 rounded-md bg-green-600 hover:bg-green-700 text-white flex flex-col items-center justify-center gap-0.5 transition" title="WhatsApp" aria-label={`Contactar por WhatsApp sobre ${p.name}`}>
              <MessageCircle className="h-4 w-4" /><span className="text-xs font-semibold">WhatsApp</span>
            </a>
          )}
          {tgLink && (
            <a href={tgLink} target="_blank" rel="noopener noreferrer" className="flex-1 h-12 min-w-0 rounded-md bg-sky-600 hover:bg-sky-700 text-white flex flex-col items-center justify-center gap-0.5 transition" title="Telegram" aria-label={`Contactar por Telegram sobre ${p.name}`}>
              <Send className="h-4 w-4" /><span className="text-xs font-semibold">Telegram</span>
            </a>
          )}
          {smsLink && (
            <a href={smsLink} className="flex-1 h-12 min-w-0 rounded-md bg-foreground hover:opacity-90 text-background flex flex-col items-center justify-center gap-0.5 transition" title="SMS" aria-label={`Enviar SMS sobre ${p.name}`}>
              <Phone className="h-4 w-4" /><span className="text-xs font-semibold">SMS</span>
            </a>
          )}
        </div>
      </CardContent>
    </Card>
  );
};

const ProductGridSkeleton = () => (
  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 md:gap-4">
    {Array.from({ length: 10 }).map((_, i) => (
      <Card key={i} className="overflow-hidden">
        <Skeleton className="aspect-square" />
        <CardContent className="p-3 space-y-2">
          <Skeleton className="h-6 w-1/2" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-3 w-2/3" />
        </CardContent>
      </Card>
    ))}
  </div>
);

// ============ PRODUCT DETAIL ============
const ProductDetail = ({ t, product, onBack, onBusiness, favorites, toggleFav, onShare, onReport, token, isLogged, onLoginNeeded, startCryptoCheckout, onAddToCart, checkoutSubmitting, usdRate }) => {
  if (!product) {
    return <div className="container mx-auto py-32 flex justify-center"><Loader2 className="h-8 w-8 animate-spin text-[#1565C0]" /></div>;
  }
  const contact = buildContactLinks(product);
  const { waLink, tgLink, phoneLink, smsLink, anyAvailable } = contact;
  const contactsHidden =
    product.contactsHidden === true ||
    product.showPublicContact === false ||
    product.business?.contactsHidden === true ||
    product.business?.showContactsPublicly === false;
  const isFav = favorites.includes(product.id);

  return (
    <section className="container mx-auto px-4 py-8">
      <Button variant="ghost" onClick={onBack} className="mb-4"><ArrowLeft className="h-4 w-4 mr-2" /> Volver</Button>

      <div className="grid md:grid-cols-2 gap-8">
        <div className="rounded-2xl overflow-hidden bg-card border border-border shadow-md">
          <img src={product.image || 'https://placehold.co/600x600?text=Sin+imagen'} alt={product.name} loading="eager" decoding="async" className="w-full aspect-square object-cover" />
        </div>
        <div>
          <div className="flex items-start gap-2 mb-3 flex-wrap">
            {product.featured && (
              <Badge className="bg-amber-500 text-black border-0"><Sparkles className="h-3 w-3 mr-1" /> {t.featured}</Badge>
            )}
            <Badge variant="outline" className="capitalize">{product.category}</Badge>
            {product.available === false || (product.stock != null && !(Number(product.stock) > 0))
              ? <Badge variant="destructive">{t.outOfStock}</Badge>
              : product.stock == null
                ? <Badge variant="outline">Consultar disponibilidad</Badge>
                : <Badge className="bg-green-500 text-white">{t.inStock}</Badge>}
          </div>
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-extrabold leading-tight break-words">{product.name}</h1>
          <div className="text-3xl sm:text-4xl md:text-5xl font-extrabold text-[#00A86B] mt-3 leading-tight"><PriceWithCurrencyIcon value={product.price} currency={product.currency} className="text-3xl sm:text-4xl md:text-5xl font-extrabold text-[#00A86B] leading-tight" /></div>
          {['USD', 'USDT', 'USDC'].includes(String(product.currency || '').toUpperCase()) &&
            Number(product.price) > 0 && Number(usdRate) > 0 && (
            <p className="mt-1 text-base font-semibold text-muted-foreground" aria-label="Precio aproximado en pesos cubanos">
              ≈ {new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 })
                .format(Number(product.price) * Number(usdRate))} CUP
            </p>
          )}

          <div className="flex flex-wrap items-center gap-4 mt-3 text-sm text-muted-foreground">
            {product.location && <span className="flex items-center gap-1"><MapPin className="h-4 w-4" /> {product.location}</span>}
            <span className="flex items-center gap-1" suppressHydrationWarning><Clock className="h-4 w-4" /> {timeAgo(product.createdAt)}</span>
          </div>

          <p className="mt-5 text-foreground/90 whitespace-pre-line leading-relaxed">{product.description}</p>

          {/* Action buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-6">
            <Button variant="outline" onClick={() => toggleFav(product.id)} className={isFav ? 'border-red-500 text-red-500' : ''}>
              <Heart className={`h-4 w-4 mr-2 ${isFav ? 'fill-current' : ''}`} /> {t.favorites}
            </Button>
            <Button variant="outline" onClick={() => onShare(product)}>
              <Share2 className="h-4 w-4 mr-2" /> {t.share}
            </Button>
            <Button variant="outline" onClick={() => onReport(product.id, null)} className="text-orange-500 border-orange-500/40 hover:bg-orange-50">
              <Flag className="h-4 w-4 mr-2" /> {t.report}
            </Button>
          </div>

          {/* Contact section */}
          <div className="mt-5 sm:mt-6 p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-[#1565C0]/5 via-card to-[#00A86B]/5 border border-border shadow-sm">
            {/* Mostrar solo los canales configurados y respetar la privacidad. */}
            {contactsHidden ? (() => {
              const province = product.province || product.business?.province;
              const municipality = product.municipality || product.business?.municipality;
              const address = product.address || product.business?.address;
              const opening = product.openingHours || product.business?.openingHours;
              const closing = product.closingHours || product.business?.closingHours;
              const locLine = [municipality, province].filter(Boolean).join(', ') || product.business?.location || product.location;
              return (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-[#1565C0] font-semibold">
                    <Store className="h-5 w-5" />
                    <span>Negocio físico</span>
                  </div>
                  <p className="text-sm leading-relaxed">
                    <b>Visita este negocio físicamente para más información o compras.</b>
                  </p>
                  {(address || locLine) && (
                    <div className="text-sm text-muted-foreground flex items-start gap-2">
                      <MapPin className="h-4 w-4 mt-0.5 flex-shrink-0 text-[#00A86B]" />
                      <span>{address && <>{address}<br /></>}{locLine}</span>
                    </div>
                  )}
                  {(opening || closing) && (
                    <div className="text-sm text-muted-foreground flex items-center gap-2">
                      <Clock className="h-4 w-4 text-[#00A86B]" />
                      <span>Horario: <b>{opening || '—'}</b> a <b>{closing || '—'}</b></span>
                    </div>
                  )}
                </div>
              );
            })() : (
              <div className="space-y-3">
                <div className="font-semibold text-base">Contactar vendedor</div>
                {anyAvailable ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {waLink && (
                      <a href={waLink} target="_blank" rel="noopener noreferrer" className="h-12 rounded-xl bg-green-500 hover:bg-green-600 text-white font-semibold flex items-center justify-center gap-2 transition shadow-sm">
                        <MessageCircle className="h-5 w-5" /> WhatsApp
                      </a>
                    )}
                    {tgLink && (
                      <a href={tgLink} target="_blank" rel="noopener noreferrer" className="h-12 rounded-xl bg-sky-500 hover:bg-sky-600 text-white font-semibold flex items-center justify-center gap-2 transition shadow-sm">
                        <Send className="h-5 w-5" /> Telegram
                      </a>
                    )}
                    {phoneLink && (
                      <a href={phoneLink} className="h-12 rounded-xl bg-foreground text-background hover:opacity-90 font-semibold flex items-center justify-center gap-2 transition shadow-sm">
                        <Phone className="h-5 w-5" /> Llamar
                      </a>
                    )}
                    {smsLink && (
                      <a href={smsLink} className="h-12 rounded-xl border border-border hover:bg-muted font-semibold flex items-center justify-center gap-2 transition shadow-sm">
                        <MessageCircle className="h-5 w-5" /> SMS
                      </a>
                    )}
                  </div>
                ) : (
                  <div className="text-sm text-muted-foreground">
                    Este vendedor no configuró canales de contacto.
                  </div>
                )}
              </div>
            )}

            {/* Las opciones de compra no dependen de los canales de contacto. */}
            {product.available !== false && (product.stock == null || Number(product.stock) > 0) && (
              <Button onClick={() => onAddToCart?.(product)} className="w-full h-12 rounded-xl mt-4 border border-[#00A86B] text-[#00A86B] font-bold" variant="outline">
                <ShoppingBag className="h-5 w-5 mr-2" /> Añadir al carrito
              </Button>
            )}

            {product.available !== false && (product.stock == null || Number(product.stock) > 0) && getProductPaymentMethods(product).includes('crypto') && (
              <Button
                onClick={() => startCryptoCheckout(product)}
                disabled={checkoutSubmitting}
                className="w-full h-14 rounded-xl mt-3 bg-amber-500 hover:bg-amber-600 text-white font-bold flex items-center justify-center gap-2 transition-all shadow-lg"
                aria-label="Comprar con criptomonedas"
              >
                {checkoutSubmitting ? <Loader2 className="h-5 w-5 animate-spin" /> : <CreditCard className="h-5 w-5" />}
                Comprar con Crypto
                <span className="text-xs opacity-80 ml-1">· USDT/USDC</span>
              </Button>
            )}
            {product.available !== false && (product.stock == null || Number(product.stock) > 0) && getProductPaymentMethods(product).includes('transfermovil') && (
              <Button
                onClick={() => startCryptoCheckout(product, 'transfermovil')}
                disabled={checkoutSubmitting}
                variant="outline"
                className="w-full h-14 rounded-xl mt-3 border-2 border-[#00A86B] text-[#008653] hover:bg-[#00A86B]/10 font-bold flex items-center justify-center gap-2"
                aria-label="Pagar con Transfermóvil"
              >
                <CreditCard className="h-5 w-5" />
                Pagar con Transfermóvil
              </Button>
            )}
            {product.available !== false && (product.stock == null || Number(product.stock) > 0) && (
              <Button onClick={() => startCryptoCheckout(product, 'cash')} disabled={checkoutSubmitting} variant="outline"
                className="w-full h-14 rounded-xl mt-3 border-2 border-emerald-600 text-emerald-700 hover:bg-emerald-50 font-bold flex items-center justify-center gap-2"
                aria-label="Pago por físico">
                <ShoppingBag className="h-5 w-5" /> Pago por físico
              </Button>
            )}
            {product.available !== false && (product.stock == null || Number(product.stock) > 0) && getProductPaymentMethods(product).includes('enzona') && (
              <Button
                onClick={() => startCryptoCheckout(product, 'enzona')}
                disabled={checkoutSubmitting}
                variant="outline"
                className="w-full h-14 rounded-xl mt-3 border-2 border-sky-500 text-sky-700 hover:bg-sky-500/10 font-bold flex items-center justify-center gap-2"
                aria-label="Pagar con EnZona"
              >
                <CreditCard className="h-5 w-5" />
                Pagar con EnZona
              </Button>
            )}
          </div>

          {/* Seller card */}
          {product.business && (
            <div className="mt-6 rounded-2xl border border-border bg-card p-4 cursor-pointer hover:bg-muted/40 transition" onClick={() => onBusiness(product.business.id)}>
              <div className="flex items-center gap-3">
                {product.business.logo ? (
                  <img
                    src={cdnThumb(product.business.logo, 120)}
                    alt={product.business.name || ''}
                    width={56}
                    height={56}
                    loading="lazy"
                    decoding="async"
                    className="h-14 w-14 rounded-full object-cover border"
                  />
                ) : (
                  <div className="h-14 w-14 rounded-full brand-gradient flex items-center justify-center text-white font-bold text-xl">
                    {product.business?.name?.[0]?.toUpperCase() || "N"}
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <div className="font-semibold flex items-center gap-1 flex-wrap">
                    {product.business.name}
                    {product.business.verified && <ShieldCheck className="h-4 w-4 text-[#1565C0]" />}
                  </div>
                  <div className="text-xs text-muted-foreground flex items-center gap-1">
                    <MapPin className="h-3 w-3" /> {product.business.location || 'Cuba'}
                  </div>
                </div>
                <ChevronRight className="h-5 w-5 text-muted-foreground" />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Reviews section - full width */}
      <Reviews productId={product.id} token={token} isLogged={isLogged} onLoginNeeded={onLoginNeeded} />
    </section>
  );
};

// ============ BUSINESS DETAIL ============
const BusinessDetail = ({ t, data, onBack, onProduct, favorites, toggleFav, token, isLogged, onLoginNeeded, onShareBusiness, onShareProduct, onReport, onAddToCart, usdRate }) => {
  if (!data) return <div className="container mx-auto py-32 flex justify-center"><Loader2 className="h-8 w-8 animate-spin text-[#1565C0]" /></div>;
  const { business, products } = data;
  const wa = (business.whatsapp || '').replace(/[^0-9+]/g, '').replace('+', '');
  const waLink = wa && `https://wa.me/${wa}`;
  return (
    <section className="container mx-auto px-4 py-8">
      <Button variant="ghost" onClick={onBack} className="mb-4"><ArrowLeft className="h-4 w-4 mr-2" /> Volver</Button>
      <Card className="overflow-hidden">
        <div className="h-32 brand-gradient" />
        <CardContent className="p-6">
          <div className="flex flex-col md:flex-row gap-6 items-start -mt-16 md:-mt-20">
            {business.logo ? (
              <img
                src={cdnThumb(business.logo, 512)}
                alt={business.name}
                width={128}
                height={128}
                loading="eager"
                fetchPriority="high"
                decoding="async"
                className="h-24 w-24 md:h-32 md:w-32 rounded-2xl object-cover border-4 border-card shadow-lg"
              />
            ) : (
              <div className="h-24 w-24 md:h-32 md:w-32 rounded-2xl brand-gradient border-4 border-card shadow-lg flex items-center justify-center text-white text-4xl font-bold">
                {business.name[0]?.toUpperCase()}
              </div>
            )}
            <div className="flex-1 md:pt-16">
              <h1 className="text-2xl md:text-3xl font-extrabold flex items-center gap-2 flex-wrap">
                {business.name}
                {business.verified && <ShieldCheck className="h-6 w-6 text-[#1565C0]" />}
              </h1>
              <p className="text-muted-foreground mt-1">{business.description}</p>
              <div className="flex flex-wrap gap-3 mt-3 text-sm text-muted-foreground">
                {business.location && <span className="flex items-center gap-1"><MapPin className="h-4 w-4" /> {business.location}</span>}
                {business.instagram && <span className="flex items-center gap-1"><Instagram className="h-4 w-4" /> {business.instagram}</span>}
                {business.facebook && <span className="flex items-center gap-1"><Facebook className="h-4 w-4" /> {business.facebook}</span>}
              </div>
              <div className="flex flex-wrap gap-2 mt-4">
                {waLink && (
                  <a href={waLink} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 px-5 h-11 rounded-xl bg-green-500 hover:bg-green-600 text-white font-semibold shadow">
                    <MessageCircle className="h-4 w-4" /> {t.contact}
                  </a>
                )}
                <Button
                  variant="outline"
                  className="h-11 rounded-xl font-semibold"
                  onClick={() => onShareBusiness?.(business)}
                >
                  <Share2 className="h-4 w-4 mr-2" /> Compartir negocio
                </Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <h2 className="text-xl font-bold mt-10 mb-4">Productos del negocio</h2>
      {products.length === 0 ? (
        <p className="text-muted-foreground">Este negocio aún no tiene productos.</p>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 md:gap-4">
          {products.map((p) => (
            <ProductCard
              key={p.id}
              p={{ ...p, business }}
              onClick={() => onProduct(p.id)}
              isFav={favorites.includes(p.id)}
              onFav={() => toggleFav(p.id)}
              onShare={() => onShareProduct?.({ ...p, business })}
              onReport={() => onReport?.(p.id, business.id)}
              onAddToCart={onAddToCart} usdRate={usdRate}
            />
          ))}
        </div>
      )}

      {/* Business reviews */}
      <Reviews businessId={business.id} token={token} isLogged={isLogged} onLoginNeeded={onLoginNeeded} />
    </section>
  );
};

// ============ FAVORITES ============
const FavoritesView = ({ t, favorites, onProduct, toggleFav, onShare, onReport, onAddToCart, usdRate }) => {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (favorites.length === 0) { setItems([]); setLoading(false); return; }
    Promise.all(favorites.map((id) => api(`/products/${id}`).then((d) => d.product).catch(() => null)))
      .then((arr) => setItems(arr.filter(Boolean)))
      .finally(() => setLoading(false));
  }, [favorites]);
  return (
    <section className="container mx-auto px-4 py-8">
      <h1 className="text-3xl font-extrabold mb-6 flex items-center gap-2">
        <Heart className="h-7 w-7 fill-red-500 text-red-500" /> {t.favorites} ({favorites.length})
      </h1>
      {loading ? <ProductGridSkeleton /> : items.length === 0 ? (
        <div className="text-center py-16">
          <Heart className="h-12 w-12 mx-auto text-muted-foreground/30 mb-3" />
          <p className="text-muted-foreground">No tienes favoritos aún. Toca el ❤️ en cualquier producto.</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 md:gap-4">
          {items.map((p) => (
            <ProductCard key={p.id} p={p} onClick={() => onProduct(p.id)} isFav={true} onFav={() => toggleFav(p.id)} onShare={() => onShare(p)} onReport={() => onReport(p.id, null)} onAddToCart={onAddToCart} usdRate={usdRate} />
          ))}
        </div>
      )}
    </section>
  );
};

// ============ REVIEWS ============
const StarRating = ({ value, onChange, size = 'md' }) => {
  const sizes = { sm: 'h-3.5 w-3.5', md: 'h-5 w-5', lg: 'h-6 w-6' };
  return (
    <div className="flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          disabled={!onChange}
          onClick={() => onChange?.(n)}
          className={onChange ? 'cursor-pointer hover:scale-110 transition' : 'cursor-default'}
        >
          <Star
            className={`${sizes[size]} ${n <= value ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground/30'}`}
          />
        </button>
      ))}
    </div>
  );
};

const Reviews = ({ productId, businessId, token, isLogged, onLoginNeeded }) => {
  const [data, setData] = useState({ reviews: [], average: 0, count: 0 });
  const [loading, setLoading] = useState(true);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    const q = productId ? `productId=${productId}` : `businessId=${businessId}`;
    api(`/reviews?${q}`)
      .then((d) => setData({ reviews: Array.isArray(d?.reviews) ? d.reviews : [], average: d?.average || 0, count: d?.count || 0 }))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [productId, businessId]);

  useEffect(() => { load(); }, [load]);

  const submit = async (e) => {
    e.preventDefault();
    if (!isLogged) return onLoginNeeded?.();
    if (rating < 1) return toast.error('Selecciona una calificación');
    setSubmitting(true);
    try {
      await api('/reviews', { method: 'POST', token, body: { productId, businessId, rating, comment } });
      toast.success('¡Gracias por tu reseña!');
      setRating(0); setComment('');
      load();
    } catch (err) { toast.error(err.message); }
    finally { setSubmitting(false); }
  };

  return (
    <div className="mt-8 rounded-2xl border border-border bg-card p-5 md:p-6">
      <div className="flex items-center justify-between flex-wrap gap-2 mb-4">
        <h3 className="text-xl font-bold flex items-center gap-2">
          <Star className="h-5 w-5 fill-amber-400 text-amber-400" />
          Reseñas
        </h3>
        {data.count > 0 && (
          <div className="flex items-center gap-2">
            <StarRating value={Math.round(data.average)} />
            <span className="text-sm font-bold">{data.average.toFixed(1)}</span>
            <span className="text-xs text-muted-foreground">· {data.count} reseña{data.count !== 1 ? 's' : ''}</span>
          </div>
        )}
      </div>

      {/* Add review form */}
      <form onSubmit={submit} className="space-y-2 mb-5 p-4 rounded-xl bg-muted/40">
        <Label className="text-xs">Tu calificación</Label>
        <StarRating value={rating} onChange={setRating} size="lg" />
        <Textarea
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="Cuéntanos tu experiencia (opcional, máx 500 caracteres)"
          rows={2}
          maxLength={500}
          className="bg-card"
        />
        <Button type="submit" size="sm" disabled={submitting} className="brand-gradient text-white">
          {submitting ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Star className="h-4 w-4 mr-1" />}
          {isLogged ? 'Publicar reseña' : 'Inicia sesión para reseñar'}
        </Button>
      </form>

      {/* Reviews list */}
      {loading ? (
        <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
      ) : data.reviews.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-4">Sé el primero en dejar una reseña.</p>
      ) : (
        <div className="space-y-3">
          {data.reviews.map((r) => (
            <div key={r.id} className="border-b border-border last:border-0 pb-3 last:pb-0">
              <div className="flex items-center gap-2 flex-wrap">
                <div className="h-8 w-8 rounded-full brand-gradient flex items-center justify-center text-white text-xs font-bold">
                  {r.userName?.[0]?.toUpperCase() || '?'}
                </div>
                <span className="font-semibold text-sm">{r.userName}</span>
                <StarRating value={r.rating} size="sm" />
                <span className="text-[10px] text-muted-foreground ml-auto" suppressHydrationWarning>{timeAgo(r.createdAt)}</span>
              </div>
              {r.comment && <p className="text-sm mt-2 ml-10 text-foreground/90">{r.comment}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// ============ SHOPPING CART ============
const CartView = ({ items, onBack, onUpdateQuantity, onRemove, onCheckout, submitting, t, lang, usdRate }) => {
  const currencyOf = (product) => String(product?.currency || 'CUP').toUpperCase();
  const currencies = [...new Set(items.map(({ product }) => currencyOf(product)))];
  const mixedCurrencies = currencies.length > 1;
  const hasUnavailableItems = items.some(({ product, quantity }) => {
    const stock = product?.stock;
    return product?.available === false ||
      (stock != null && (!Number.isFinite(Number(stock)) || Number(stock) <= 0 || Number(stock) < quantity));
  });
  const availableCartPaymentMethods = ['crypto', 'transfermovil', 'enzona'].filter(
    (method) => items.length > 0 &&
      items.every(({ product }) => getProductPaymentMethods(product).includes(method))
  );
  const total = items.reduce((sum, item) => sum + (Number(item.product?.price) || 0) * item.quantity, 0);
  const locale = lang === 'en' ? 'en-US' : lang === 'it' ? 'it-IT' : lang === 'ru' ? 'ru-RU' : 'es-ES';
  const money = (value) => Number(value).toLocaleString(locale, { maximumFractionDigits: 2 });
  const approximateCup = (product) => {
    const currency = currencyOf(product);
    const price = Number(product?.price);
    const rate = Number(usdRate);
    if (!['USD', 'USDT', 'USDC'].includes(currency) || !(price > 0) || !(rate > 0)) return null;
    return price * rate;
  };

  return (
    <section className="container mx-auto px-4 py-8 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold">{t.cartTitle}</h1>
          <p className="text-muted-foreground">{t.cartSubtitle}</p>
        </div>
        <Button variant="outline" onClick={onBack} className="w-full sm:w-auto min-h-11">{t.continueShopping}</Button>
      </div>
      {!items.length ? (
        <Card><CardContent className="p-10 text-center">
          <ShoppingBag className="h-12 w-12 mx-auto mb-3 text-muted-foreground"/>
          <h2 className="text-xl font-bold mb-2">{t.emptyCart}</h2>
          <p className="text-muted-foreground mb-4">{t.emptyCartDesc}</p>
          <Button onClick={onBack}>{t.viewProducts}</Button>
        </CardContent></Card>
      ) : <>
        <div className="space-y-3">
          {items.map(({ product, quantity }) => {
            const currency = currencyOf(product);
            const cup = approximateCup(product);
            return (
              <Card key={product.id}><CardContent className="p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                {product.image
                  ? <img src={product.image} alt={product.name || t.productFallback} className="w-16 h-16 sm:w-20 sm:h-20 shrink-0 rounded-lg object-cover bg-muted"/>
                  : <div className="w-16 h-16 sm:w-20 sm:h-20 shrink-0 rounded-lg bg-muted flex items-center justify-center"><ShoppingBag className="h-7 w-7"/></div>}
                <div className="flex-1 min-w-0 w-full">
                  <div className="font-bold leading-snug line-clamp-2 break-words">{product.name || t.productFallback}</div>
                  <div className="text-sm text-muted-foreground">{money(product.price)} {currency} c/u</div>
                  {product.available === false ? (
                    <p role="status" className="mt-2 text-sm font-medium text-red-600">Este producto no está disponible. Elimínalo para continuar.</p>
                  ) : product.stock == null ? (
                    <p role="status" className="mt-2 text-sm text-amber-700">Disponibilidad pendiente de confirmar con el vendedor.</p>
                  ) : Number(product.stock) <= 0 ? (
                    <p role="status" className="mt-2 text-sm font-medium text-red-600">Producto agotado. Puedes reducir la cantidad o eliminarlo.</p>
                  ) : Number(product.stock) < quantity ? (
                    <p role="status" className="mt-2 text-sm font-medium text-amber-700">Solo quedan {Number(product.stock)} unidades disponibles.</p>
                  ) : null}
                  {cup !== null && <div className="text-xs text-muted-foreground">Equivalente: {money(cup)} CUP c/u</div>}
                  <div className="flex flex-wrap items-center gap-2 mt-3">
                    <Button size="sm" className="h-10 min-w-10" variant="outline" aria-label="Disminuir cantidad" onClick={() => quantity <= 1 ? onRemove(product.id) : onUpdateQuantity(product.id, quantity - 1)}>−</Button>
                    <span className="min-w-8 text-center font-semibold tabular-nums">{quantity}</span>
                    <Button size="sm" className="h-10 min-w-10" variant="outline" aria-label="Aumentar cantidad" onClick={() => onUpdateQuantity(product.id, quantity + 1)} disabled={product.stock != null ? Number(product.stock) <= 0 || quantity >= Number(product.stock) : quantity >= 99}>+</Button>
                    <Button size="sm" variant="ghost" className="h-10 text-destructive" onClick={() => onRemove(product.id)}><Trash2 className="h-4 w-4 mr-1"/>{t.removeItem}</Button>
                  </div>
                </div>
                <div className="w-full sm:w-auto text-left sm:text-right font-bold whitespace-nowrap border-t sm:border-t-0 pt-2 sm:pt-0">
                  <div>{money((Number(product.price) || 0) * quantity)} {currency}</div>
                  {cup !== null && <div className="text-xs text-muted-foreground font-normal">{money(cup * quantity)} CUP</div>}
                </div>
              </CardContent></Card>
            );
          })}
        </div>
        <Card className="mt-5"><CardContent className="p-4 sm:p-5 flex flex-col gap-4">
          <div>
            <div className="text-sm text-muted-foreground">{t.estimatedSubtotal}</div>
            {mixedCurrencies ? (
              <>
                <div className="text-sm font-semibold text-amber-700">El carrito contiene monedas diferentes.</div>
                {currencies.map((currency) => {
                  const subtotal = items.filter(({ product }) => currencyOf(product) === currency)
                    .reduce((sum, item) => sum + (Number(item.product?.price) || 0) * item.quantity, 0);
                  return <div key={currency} className="text-xl font-extrabold">{money(subtotal)} {currency}</div>;
                })}
                <p className="text-xs text-muted-foreground mt-1">Para continuar, deja productos de una sola moneda en el carrito.</p>
              </>
            ) : (
              <>
                <div className="text-2xl font-extrabold">{money(total)} {currencies[0] || 'CUP'}</div>
                {currencies[0] && ['USD', 'USDT', 'USDC'].includes(currencies[0]) && Number(usdRate) > 0 &&
                  <div className="text-sm text-muted-foreground">Equivalente según la tasa configurada: {money(total * Number(usdRate))} CUP</div>}
                <p className="text-xs text-muted-foreground mt-1">{t.serverCalculatesTotal}</p>
              </>
            )}
          </div>
          <div className="flex w-full flex-col gap-3">
            {availableCartPaymentMethods.includes('crypto') && (
            <Button size="lg" disabled={submitting || mixedCurrencies || hasUnavailableItems} onClick={() => onCheckout(items, 'crypto')} className="brand-gradient text-white font-bold">
              {submitting ? <Loader2 className="h-4 w-4 mr-2 animate-spin"/> : <CreditCard className="h-4 w-4 mr-2"/>}
              {t.payCartCrypto}
            </Button>
            )}
            {availableCartPaymentMethods.includes('transfermovil') && (
            <Button size="lg" variant="outline" disabled={submitting || mixedCurrencies || hasUnavailableItems} onClick={() => onCheckout(items, 'transfermovil')} className="border-2 border-[#00A86B] text-[#008653] font-bold">
              <CreditCard className="h-4 w-4 mr-2"/>
              Pagar con Transfermóvil
            </Button>
            )}
            {availableCartPaymentMethods.includes('enzona') && (
            <Button size="lg" variant="outline" disabled={submitting || mixedCurrencies || hasUnavailableItems} onClick={() => onCheckout(items, 'enzona')} className="border-2 border-[#2563EB] text-[#1D4ED8] font-bold">
              <CreditCard className="h-4 w-4 mr-2"/>
              Pagar con EnZona
            </Button>
            )}
            <Button size="lg" variant="outline" disabled={submitting || mixedCurrencies || hasUnavailableItems} onClick={() => onCheckout(items, 'cash')} className="border-2 border-emerald-600 text-emerald-700 font-bold">
              <ShoppingBag className="h-4 w-4 mr-2"/> Pago por físico
            </Button>
          </div>
        </CardContent></Card>
      </>}
    </section>
  );
};

// ============ BUYER DASHBOARD ============
const BuyerDashboard = ({ user, token, showBecomeSeller = false, onBecomeSeller, onFavorites, favoritesCount, t, lang = 'es', getOrderStatusLabel }) => {
  const [orders, setOrders] = useState([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersError, setOrdersError] = useState('');
  const [openInvoiceId, setOpenInvoiceId] = useState(null);
  const [invoices, setInvoices] = useState({});
  const [invoiceLoading, setInvoiceLoading] = useState({});
  const [invoiceErrors, setInvoiceErrors] = useState({});
  const [invoiceTxHashes, setInvoiceTxHashes] = useState({});
  const [invoiceSubmitLoading, setInvoiceSubmitLoading] = useState({});
  const [invoiceSubmitMessages, setInvoiceSubmitMessages] = useState({});
  const [receiptConfirmLoading, setReceiptConfirmLoading] = useState({});
  const [receiptConfirmMessages, setReceiptConfirmMessages] = useState({});
  const [referenceDrafts, setReferenceDrafts] = useState({});
  const [referenceEditing, setReferenceEditing] = useState({});
  const [referenceSubmitting, setReferenceSubmitting] = useState({});
  const [referenceMessages, setReferenceMessages] = useState({});


  useEffect(() => {
    let cancelled = false;

    if (!token) {
      setOrders([]);
      setOrdersLoading(false);
      setOrdersError('Inicia sesión para consultar tus pedidos.');
      return () => { cancelled = true; };
    }

    const refreshOrders = (initial = false) => {
      if (initial) {
        setOrdersLoading(true);
        setOrdersError('');
      }
      api('/my/orders', { token })
        .then((data) => {
          if (!cancelled) setOrders(Array.isArray(data.orders) ? data.orders : []);
        })
        .catch((error) => {
          if (!cancelled && initial) setOrdersError(error?.message || t.ordersLoadError);
        })
        .finally(() => {
          if (!cancelled && initial) setOrdersLoading(false);
        });
    };

    refreshOrders(true);
    // Mantener actualizado el estado si el vendedor agota un producto
    // mientras el comprador tiene abierto el panel de pedidos.
    const refreshInterval = window.setInterval(() => refreshOrders(false), 30000);

    return () => {
      cancelled = true;
      window.clearInterval(refreshInterval);
    };
  }, [token]);

  const submitOrderPaymentReference = async (order, event) => {
    event.preventDefault();

    const orderId = order?.id;
    const reference = String(
      referenceDrafts[orderId] ?? order?.buyerTransactionReference ?? ''
    ).trim();

    if (!orderId) {
      toast.error('No se pudo identificar el pedido.');
      return;
    }

    if (!/^[A-Za-z0-9_-]{4,100}$/.test(reference)) {
      setReferenceMessages((prev) => ({
        ...prev,
        [orderId]: 'Introduce una referencia de 4 a 100 letras, números, guiones o guiones bajos.'
      }));
      return;
    }

    if (!token) {
      setReferenceMessages((prev) => ({
        ...prev,
        [orderId]: 'Inicia sesión para registrar la referencia.'
      }));
      return;
    }

    setReferenceSubmitting((prev) => ({ ...prev, [orderId]: true }));
    setReferenceMessages((prev) => ({ ...prev, [orderId]: '' }));

    try {
      const result = await api(
        `/orders/${encodeURIComponent(orderId)}/submit-payment-reference`,
        {
          method: 'POST',
          body: { transactionReference: reference },
          token,
        }
      );

      const isPaid = ['paid', 'auto_approved'].includes(result.status);

      setOrders((prev) => prev.map((item) =>
        item.id === orderId
          ? {
              ...item,
              buyerTransactionReference: reference,
              ...(isPaid ? { paymentStatus: 'paid', status: 'paid' } : {}),
            }
          : item
      ));

      setReferenceDrafts((prev) => ({ ...prev, [orderId]: reference }));
      setReferenceEditing((prev) => ({ ...prev, [orderId]: false }));
      setReferenceMessages((prev) => ({
        ...prev,
        [orderId]: result.message ||
          (isPaid
            ? 'Pago confirmado.'
            : 'Referencia guardada. El pago sigue pendiente de verificación.')
      }));
    } catch (error) {
      setReferenceMessages((prev) => ({
        ...prev,
        [orderId]: error?.message || 'No se pudo guardar la referencia.'
      }));
    } finally {
      setReferenceSubmitting((prev) => ({ ...prev, [orderId]: false }));
    }
  };

  const loadInvoice = async (order) => {
    if (openInvoiceId === order.id) {
      setOpenInvoiceId(null);
      return;
    }

    setOpenInvoiceId(order.id);
    if (invoices[order.id] || invoiceLoading[order.id]) return;

    setInvoiceLoading((prev) => ({ ...prev, [order.id]: true }));
    setInvoiceErrors((prev) => ({ ...prev, [order.id]: '' }));

    try {
      const data = await api(`/orders/${encodeURIComponent(order.id)}/invoice`, { token });
      setInvoices((prev) => ({ ...prev, [order.id]: data.invoice }));
    } catch (error) {
      setInvoiceErrors((prev) => ({
        ...prev,
        [order.id]: error?.message || t.invoiceLoadError,
      }));
    } finally {
      setInvoiceLoading((prev) => ({ ...prev, [order.id]: false }));
    }
  };


  const downloadOrderInvoice = async (order) => {
    try {
      const response = await fetch(
        `${API}/orders/${encodeURIComponent(order.id)}/invoice/pdf`,
        { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' }
      );
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || t.invoiceLoadError);
      }
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = `factura-${String(order.id || 'pedido').slice(0, 8)}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 30000);
    } catch (error) {
      toast.error(error?.message || t.invoiceLoadError);
    }
  };


  const downloadInvoiceQR = async (order) => {
    if (!order?.publicInvoiceId) {
      toast.error(t.invoiceIdMissing);
      return;
    }
    try {
      const response = await fetch(
        `${API}/public/invoices/${encodeURIComponent(order.publicInvoiceId)}/qr.png`,
        { cache: 'no-store' }
      );
      if (!response.ok) throw new Error(t.qrDownloadError);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `qr-factura-${String(order.publicInvoiceId).slice(0, 8)}.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (error) {
      toast.error(error?.message || 'Error descargando el QR.');
    }
  };

  const confirmOrderReceipt = async (order) => {
    if (!order?.publicInvoiceId) {
      setReceiptConfirmMessages((prev) => ({
        ...prev,
        [order.id]: t.invalidInvoiceId
      }));
      return;
    }

    setReceiptConfirmLoading((prev) => ({ ...prev, [order.id]: true }));
    setReceiptConfirmMessages((prev) => ({ ...prev, [order.id]: '' }));

    try {
      const data = await api(
        `/orders/${encodeURIComponent(order.id)}/confirm-receipt`,
        {
          method: 'POST',
          token,
          body: { publicInvoiceId: order.publicInvoiceId }
        }
      );

      if (data.order) {
        setOrders((prev) =>
          prev.map((item) => item.id === order.id ? data.order : item)
        );
      }

      setReceiptConfirmMessages((prev) => ({
        ...prev,
        [order.id]: data.message || 'Recepción confirmada correctamente.'
      }));
    } catch (error) {
      setReceiptConfirmMessages((prev) => ({
        ...prev,
        [order.id]: error?.message || t.receiptError
      }));
    } finally {
      setReceiptConfirmLoading((prev) => ({ ...prev, [order.id]: false }));
    }
  };

  const submitInvoiceTxHash = async (order) => {
    const txHash = (invoiceTxHashes[order.id] || '').trim();

    if (!txHash) {
      setInvoiceSubmitMessages((prev) => ({
        ...prev,
        [order.id]: 'Introduce el hash de la transacción.',
      }));
      return;
    }

    setInvoiceSubmitLoading((prev) => ({ ...prev, [order.id]: true }));
    setInvoiceSubmitMessages((prev) => ({ ...prev, [order.id]: '' }));

    try {
      const result = await api(
        `/orders/${encodeURIComponent(order.id)}/invoice/submit-tx`,
        {
          method: 'POST',
          token,
          body: { txHash },
        }
      );

      setInvoices((prev) => ({
        ...prev,
        [order.id]: result.invoice,
      }));

      setInvoiceTxHashes((prev) => ({
        ...prev,
        [order.id]: '',
      }));

      setInvoiceSubmitMessages((prev) => ({
        ...prev,
        [order.id]: result.message || t.hashSent,
      }));
    } catch (error) {
      setInvoiceSubmitMessages((prev) => ({
        ...prev,
        [order.id]: error?.message || t.hashError,
      }));
    } finally {
      setInvoiceSubmitLoading((prev) => ({
        ...prev,
        [order.id]: false,
      }));
    }
  };

  const formatMoney = (amount, currency = 'USD') => {
    const value = Number(amount);
    if (!Number.isFinite(value)) return `— ${currency}`;
    try {
      return new Intl.NumberFormat('es-ES', {
        style: 'currency',
        currency: currency || 'USD',
      }).format(value);
    } catch {
      return `${value.toFixed(2)} ${currency || 'USD'}`;
    }
  };

  const formatDate = (value) => {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? '—'
      : date.toLocaleString('es-ES');
  };

  return (
    <section className="container mx-auto px-4 py-8">
      <div className="mb-6">
        <h1 className="text-3xl font-extrabold">
          Hola, {user.name || user.email?.split('@')[0] || 'comprador'} 👋
        </h1>
        <p className="text-muted-foreground">{t.accountSubtitle}</p>
      </div>

      {showBecomeSeller && (
        <Card className="overflow-hidden border-0 shadow-xl mb-6 brand-gradient text-white">
          <CardContent className="p-6 md:p-8 flex flex-col md:flex-row items-center justify-between gap-4">
            <div><Badge className="bg-white/20 text-white border-0 mb-2">Plan PRO</Badge><h2 className="text-2xl md:text-3xl font-extrabold">{t.becomeSellerTitle}</h2><p className="text-white/90 mt-1 max-w-lg">{t.becomeSellerDesc}</p></div>
            <Button size="lg" onClick={onBecomeSeller} className="bg-white text-[#1565C0] hover:bg-white/90 font-bold h-12 px-6"><Store className="h-5 w-5 mr-2" /> Hazte vendedor</Button>
          </CardContent>
        </Card>
      )}

      <div className="grid md:grid-cols-3 gap-4">
        <Card
    role="button"
    tabIndex={0}
    aria-label={`Ver ${favoritesCount} productos guardados`}
    onClick={onFavorites}
    onKeyDown={(event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        onFavorites?.();
      }
    }}
    className="hover-lift cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00A86B] focus-visible:ring-offset-2"
  >
          <CardContent className="p-6">
            <Heart className="h-8 w-8 text-red-500 mb-2" />
            <div className="text-2xl font-bold">{favoritesCount}</div>
            <div className="text-sm text-muted-foreground">Productos guardados</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6">
            <Mail className="h-8 w-8 text-[#1565C0] mb-2" />
            <div className="text-sm font-semibold break-all">{user.email}</div>
            <div className="text-xs text-muted-foreground">{t.accountEmail}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6">
            <Sparkles className="h-8 w-8 text-amber-500 mb-2" />
            <div className="text-2xl font-bold capitalize">{user.plan || 'free'}</div>
            <div className="text-xs text-muted-foreground">Tu plan actual</div>
          </CardContent>
        </Card>
      </div>

      <Card
        role="button"
        tabIndex={0}
        aria-label="Solicitar ser transportista"
        onClick={() => { window.location.href = '/transportista'; }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            window.location.href = '/transportista';
          }
        }}
        className="mt-6 cursor-pointer border-[#00A86B]/30 hover:border-[#00A86B] hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00A86B]"
      >
        <CardContent className="p-5 flex items-center gap-4">
          <div className="rounded-full bg-[#00A86B]/10 p-3">
            <MapPin className="h-7 w-7 text-[#00A86B]" />
          </div>
          <div className="flex-1">
            <h2 className="font-bold text-lg">¿Quieres ser transportista?</h2>
            <p className="text-sm text-muted-foreground">
              Solicita tu incorporación para ofrecer servicios de transporte en UBIK2YEMG.
            </p>
          </div>
          <ChevronRight className="h-5 w-5 text-muted-foreground" />
        </CardContent>
      </Card>

      <div className="mt-8">
        <h2 className="text-xl sm:text-2xl font-bold tracking-tight mb-2">{t.myOrdersInvoices}</h2>
        <p className="text-sm text-muted-foreground mb-4">Consulta el estado de tus pedidos, pagos y facturas.</p>

        {ordersLoading && (
          <Card><CardContent className="p-6">{t.loadingOrders}</CardContent></Card>
        )}

        {!ordersLoading && ordersError && (
          <Card>
            <CardContent className="p-6">
              <p className="text-sm text-red-600">{ordersError}</p>
            </CardContent>
          </Card>
        )}

        {!ordersLoading && !ordersError && orders.length === 0 && (
          <Card>
            <CardContent className="p-6 text-muted-foreground">
              {t.noOrders}
            </CardContent>
          </Card>
        )}

        <div className="space-y-4">
          {orders.map((order) => (
            <Card key={order.id || order._id} className="border-border/80 shadow-sm transition-shadow duration-200 hover:shadow-md">
              <CardContent className="p-4 sm:p-5 space-y-4">
                <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
                  <div>
                    <h3 className="text-base sm:text-lg font-bold tracking-tight break-all">
                      Pedido {order.ubikCode || 'Código pendiente'}
                    </h3>
                    <p className="mt-1 text-xs text-muted-foreground break-all">
                      Referencia técnica: {order.publicInvoiceId || order.id || order._id}
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {t.orderDate}: {formatDate(order.createdAt)}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <div className="inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-950 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-100">
                        <span className="font-medium">{t.orderStatus}:</span>
                        <strong className="break-words">{getOrderStatusLabel(order.status || order.shippingStatus || 'pending_payment')}</strong>
                      </div>
                      <div className="inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-950 dark:border-green-900 dark:bg-green-950/40 dark:text-green-100">
                        <span className="font-medium">Estado del pago:</span>
                        <strong className="break-words">{getOrderStatusLabel(order.paymentStatus || 'pending_payment')}</strong>
                      </div>
                    </div>

                    {(order.cancellationReason === 'product_unavailable' || order.availabilityWarning) && (
                      <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200">
                        <strong>Producto agotado o no disponible.</strong>{' '}
                        {order.cancellationReason === 'product_unavailable'
                          ? 'El vendedor actualizó la disponibilidad antes de que pagaras. Este pedido fue cancelado, la reserva de inventario fue liberada y no debes realizar el pago. Vuelve al carrito, retira el producto agotado y crea un nuevo pedido con los demás artículos.'
                          : 'El vendedor actualizó la disponibilidad de un producto de este pedido. No realices una transferencia nueva. Si ya pagaste, conserva el comprobante y contacta al vendedor o a soporte para revisar el caso.'}
                      </div>
                    )}

                    {order.paymentMethod === 'cash' && order.paymentStatus === 'pending_payment' && (
                      <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                        <strong>Pago por físico:</strong> paga el total directamente al recibir el pedido o recogerlo en el negocio. No se añade impuesto a esta modalidad.
                      </div>
                    )}
                    {['transfermovil', 'enzona'].includes(order.paymentMethod) &&
                     order.paymentStatus === 'pending_payment' && (
                      <div className="mt-4 rounded-xl border border-blue-200/80 bg-blue-50/50 p-4 space-y-4 dark:border-blue-900 dark:bg-blue-950/20">
                        <h4 className="text-base font-bold tracking-tight">Referencia de transferencia</h4>

                        {order.buyerTransactionReference && !referenceEditing[order.id] ? (
                          <div className="space-y-3">
                            <p className="text-sm font-medium text-muted-foreground">Referencia registrada:</p>
                            <p className="rounded-lg border bg-background px-3 py-3 font-mono text-base font-semibold break-all">
                              {order.buyerTransactionReference}
                            </p>
                            <Button
                              type="button"
                              variant="outline"
                              className="min-h-11 w-full whitespace-normal text-sm sm:w-auto"
                              disabled={!!referenceSubmitting[order.id]}
                              onClick={() => {
                                setReferenceDrafts((prev) => ({
                                  ...prev,
                                  [order.id]: order.buyerTransactionReference || ''
                                }));
                                setReferenceEditing((prev) => ({
                                  ...prev,
                                  [order.id]: true
                                }));
                                setReferenceMessages((prev) => ({
                                  ...prev,
                                  [order.id]: ''
                                }));
                              }}
                            >
                              ✏️ Corregir número de transacción
                            </Button>
                          </div>
                        ) : (
                          <form
                            onSubmit={(event) => submitOrderPaymentReference(order, event)}
                            className="space-y-4"
                          >
                            <label
                              htmlFor={`order-reference-${order.id}`}
                              className="block text-sm font-semibold leading-6"
                            >
                              {order.buyerTransactionReference
                                ? 'Introduce la referencia correcta'
                                : 'Introduce la referencia real de la transferencia'}
                            </label>
                            <Input
                              id={`order-reference-${order.id}`}
                              value={
                                referenceDrafts[order.id] ??
                                order.buyerTransactionReference ??
                                ''
                              }
                              onChange={(event) => setReferenceDrafts((prev) => ({
                                ...prev,
                                [order.id]: event.target.value
                              }))}
                              maxLength={100}
                              autoComplete="off"
                              spellCheck={false}
                              placeholder="Número de transacción del comprobante"
                              className="min-h-12 bg-background text-base"
                              disabled={!!referenceSubmitting[order.id]}
                              required
                            />
                            <p className="rounded-lg bg-muted/60 p-3 text-sm leading-6 text-muted-foreground">
                              No introduzcas el número del pedido. El pago solo se confirmará si el sistema verifica una coincidencia válida.
                            </p>
                            <Button
                              type="submit"
                              className="min-h-11 w-full whitespace-normal font-semibold sm:w-auto"
                              disabled={
                                !!referenceSubmitting[order.id] ||
                                !String(
                                  referenceDrafts[order.id] ??
                                  order.buyerTransactionReference ??
                                  ''
                                ).trim()
                              }
                            >
                              {referenceSubmitting[order.id]
                                ? 'Comprobando…'
                                : order.buyerTransactionReference
                                  ? 'Guardar corrección'
                                  : 'Registrar referencia'}
                            </Button>
                            {order.buyerTransactionReference && (
                              <Button
                                type="button"
                                variant="ghost"
                                className="min-h-11 w-full sm:w-auto"
                                disabled={!!referenceSubmitting[order.id]}
                                onClick={() => {
                                  setReferenceDrafts((prev) => ({
                                    ...prev,
                                    [order.id]: order.buyerTransactionReference || ''
                                  }));
                                  setReferenceEditing((prev) => ({
                                    ...prev,
                                    [order.id]: false
                                  }));
                                  setReferenceMessages((prev) => ({
                                    ...prev,
                                    [order.id]: ''
                                  }));
                                }}
                              >
                                Cancelar
                              </Button>
                            )}
                          </form>
                        )}

                        {referenceMessages[order.id] && (
                          <p className="rounded-lg border bg-background p-3 text-sm leading-6 break-words" role="status">
                            {referenceMessages[order.id]}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="rounded-xl border bg-muted/30 p-4 md:min-w-52 md:text-right">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Total del pedido
                    </p>
                    <div className="mt-1 text-2xl font-bold tracking-tight">
                      {formatMoney(order.total, order.currency || 'USD')}
                    </div>
                    {['transfermovil', 'enzona'].includes(
                      String(order.paymentMethod || '').toLowerCase()
                    ) && (() => {
                      const savedAmount = Number(order.localPaymentAmountCUP);
                      const currency = String(order.currency || 'CUP').toUpperCase();
                      const localAmount =
                        Number.isFinite(savedAmount) && savedAmount > 0
                          ? savedAmount
                          : currency === 'CUP' &&
                            Number.isFinite(Number(order.total)) &&
                            Number(order.total) > 0
                            ? Number(order.total)
                            : null;

                      return localAmount != null ? (
                        <div className="mt-3 rounded-lg border border-green-200 bg-green-50 p-3 text-left dark:border-green-900 dark:bg-green-950/40">
                          <p className="text-xs font-semibold text-green-800 dark:text-green-300">
                            Importe a transferir en CUP
                          </p>
                          <p className="mt-1 text-lg font-bold text-green-900 dark:text-green-100">
                            {formatMoney(localAmount, 'CUP')}
                          </p>
                        </div>
                      ) : (
                        <div className="mt-1 text-sm font-semibold text-red-600">
                          Importe CUP no disponible. Confirma el importe con soporte antes de pagar.
                        </div>
                      );
                    })()}
                    <div className="text-sm text-muted-foreground">
                      {order.businessName || 'Comercio'}
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-border/80 p-3 sm:p-4">
                  <h4 className="mb-3 text-sm font-bold uppercase tracking-wide text-muted-foreground">
                    Productos del pedido
                  </h4>
                  {Array.isArray(order.items) && order.items.length > 0 ? (
                    <ul className="space-y-2">
                      {(Array.isArray(order.items) ? order.items.filter(Boolean) : []).map((item, index) => (
                        <li
                          key={item.productId || item.id || index}
                          className="flex flex-col gap-1 rounded-lg bg-muted/40 p-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                        >
                          <span className="text-sm font-medium break-words">
                            {item.productName || item.name || item.title || 'Producto'}
                          </span>
                          <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                            <span>Cantidad: {item.quantity ?? 1}</span>
                            <strong className="text-base text-foreground">
                              {formatMoney(
                                item.lineTotal ?? (Number(item.unitPrice || 0) * Number(item.quantity || 1)),
                                item.currency || order.currency || 'USD'
                              )}
                            </strong>
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted-foreground">{t.noProductDetails}</p>
                  )}
                </div>

                {order.shipping && (
                  <div className="rounded-xl border bg-muted/20 p-4 space-y-2">
                    <h4 className="text-base font-bold tracking-tight mb-2">{t.deliveryData}</h4>
                    {order.shipping.recipientId && <p className="text-sm">ID del destinatario: {order.shipping.recipientId}</p>}
                    {order.shipping.name && <p className="text-sm">Nombre: {order.shipping.name}</p>}
                    {order.shipping.email && <p className="text-sm">Correo electrónico: {order.shipping.email}</p>}
                    {order.shipping.phone && <p className="text-sm">Teléfono: {order.shipping.phone}</p>}
                    {order.shipping.address && <p className="text-sm">Dirección: {order.shipping.address}</p>}
                    {order.shipping.notes && <p className="text-sm">Notas: {order.shipping.notes}</p>}
                  </div>
                )}

                {order.trackingNumber && (
                  <p className="text-sm">
                    {t.trackingLabel}: {order.trackingNumber}
                    {order.trackingCarrier ? ` · ${order.trackingCarrier}` : ''}
                  </p>
                )}

                {/* Seguimiento del envío visible para el comprador */}
                {(order.shippingStatus || order.trackingNumber || order.trackingCarrier ||
                  (Array.isArray(order.statusHistory) && order.statusHistory.length > 0) ||
                  (Array.isArray(order.deliveryPhotos) && order.deliveryPhotos.length > 0)) && (
                  <div className="rounded-xl border border-blue-200/80 bg-blue-50/40 p-4 space-y-4 dark:border-blue-900 dark:bg-blue-950/20">
                    <h3 className="text-base font-bold tracking-tight">{t.trackingSection}</h3>
                    {order.shippingStatus && (
                      <p className="flex flex-wrap items-center gap-2 rounded-lg border bg-background p-3 text-sm">
                        <span className="font-medium text-muted-foreground">{t.statusLabel}:</span>
                        <strong className="rounded-full bg-blue-100 px-3 py-1 text-sm font-semibold text-blue-900 dark:bg-blue-900/60 dark:text-blue-100">
                          {getOrderStatusLabel(order.shippingStatus)}
                        </strong>
                      </p>
                    )}
                    {(order.trackingNumber || order.trackingCarrier) && (
                      <div className="rounded-lg border bg-background p-3 space-y-2 text-sm">
                        <p className="break-words">
                          <span className="font-medium text-muted-foreground">{t.carrierLabel}:</span>{' '}
                          <span className="font-semibold">{order.trackingCarrier || t.noCarrier}</span>
                        </p>
                        <p className="break-words">
                          <span className="font-medium text-muted-foreground">{t.trackingLabel}:</span>{' '}
                          <span className="font-mono font-semibold">{order.trackingNumber || t.trackingPending}</span>
                        </p>
                      </div>
                    )}
                    {Array.isArray(order.statusHistory) && order.statusHistory.length > 0 && (
                      <div className="space-y-2">
                        <h4 className="text-sm font-semibold tracking-tight">{t.shippingHistoryTitle}</h4>
                        {[...order.statusHistory].reverse().map((entry, index) => (
                          <div key={entry.id || `${entry.at || entry.createdAt || 'evento'}-${index}`}
                               className="rounded-r-lg border-l-4 border-blue-300 bg-background p-3 space-y-2 dark:border-blue-800">
                            <p className="text-sm font-medium">
                              {getOrderStatusLabel(entry.status || 'processing')}
                            </p>
                            {(entry.at || entry.createdAt) && (
                              <p className="text-xs text-muted-foreground">
                                {new Date(entry.at || entry.createdAt).toLocaleString()}
                              </p>
                            )}
                            {entry.trackingCarrier && (
                              <p className="text-sm">{t.carrierLabel}: {entry.trackingCarrier}</p>
                            )}
                            {entry.trackingNumber && (
                              <p className="text-sm">{t.trackingLabel}: {entry.trackingNumber}</p>
                            )}
                            {entry.notes && <p className="text-sm">{entry.notes}</p>}
                          </div>
                        ))}
                      </div>
                    )}
                    {Array.isArray(order.deliveryPhotos) && order.deliveryPhotos.length > 0 && (
                      <div className="space-y-2">
                        <h4 className="text-sm font-semibold tracking-tight">{t.deliveryPhotosTitle}</h4>
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                          {order.deliveryPhotos.map((photo, index) => (
                            <a key={`${photo}-${index}`} href={photo}
                               target="_blank" rel="noopener noreferrer"
                               className="block min-h-11 overflow-hidden rounded-xl border bg-background transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
                              <img src={photo} alt={`${t.deliveryPhotoAlt} ${index + 1}`}
                                   loading="lazy"
                                   className="h-32 w-full object-cover sm:h-36" />
                            </a>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}


                <div className="mt-4 rounded-xl border bg-muted/10 p-3 sm:p-4">
                  <h4 className="mb-3 text-sm font-semibold tracking-tight">
                    Documentos del pedido
                  </h4>
                  <div className="grid grid-cols-1 gap-3 sm:flex sm:flex-wrap sm:gap-2">
                    <Button
                      className="min-h-11 w-full justify-center sm:w-auto"
                      variant="outline"
                      onClick={() => downloadOrderInvoice(order)}
                    >
                      {t.downloadInvoiceQR}
                    </Button>

                    {order.publicInvoiceId && (
                      <Button
                        className="min-h-11 w-full justify-center sm:w-auto"
                        variant="outline"
                        onClick={() => downloadInvoiceQR(order)}
                      >
                        Descargar QR en PNG
                      </Button>
                    )}

                    {order.publicInvoiceId && (
                      <Button
                        className="min-h-11 w-full justify-center sm:w-auto"
                        variant="outline"
                        onClick={() =>
                          window.open(
                            `/invoice/${encodeURIComponent(order.publicInvoiceId)}`,
                            '_blank',
                            'noopener,noreferrer'
                          )
                        }
                      >
                        {t.verifyInvoice}
                      </Button>
                    )}
                  </div>
                </div>

                {order.publicInvoiceId && (
                  <div className="mt-3 rounded-lg border bg-muted/20 p-3">
                    <p className="text-xs font-semibold text-muted-foreground">
                      {t.invoiceNumber}
                    </p>
                    <p className="mt-1 break-all font-mono text-sm font-semibold leading-6 text-foreground">
                      {order.publicInvoiceId}
                    </p>
                  </div>
                )}

                {(
                  order.paymentStatus === 'paid' ||
                  order.status === 'paid' ||
                  order.status === 'delivered'
                ) && (
                  <>
                    {(order.shippingStatus === 'delivered' || order.status === 'delivered') &&
                     (
                       order.paymentStatus === 'paid' ||
                       order.status === 'paid' ||
                       (!order.paymentStatus && ['processing', 'shipped', 'delivered'].includes(order.status))
                     ) && (
                      <div className="mt-2 rounded-xl border border-border/80 bg-muted/20 p-3 sm:p-4 space-y-3">
                        {order.buyerReceiptConfirmation?.confirmedAt ? (
                          <p className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm font-semibold text-green-800 dark:border-green-900 dark:bg-green-950/30 dark:text-green-300" role="status" aria-live="polite">
                            Recepción confirmada.
                          </p>
                        ) : (
                          <Button
                            className="w-full sm:w-auto min-h-11 justify-center font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                            onClick={() => confirmOrderReceipt(order)}
                            disabled={
                              !!receiptConfirmLoading[order.id] ||
                              !order.publicInvoiceId
                            }
                          >
                            {receiptConfirmLoading[order.id]
                              ? 'Confirmando recepción…'
                              : 'Confirmar recepción'}
                          </Button>
                        )}
                        {receiptConfirmMessages[order.id] && (
                          <p className="rounded-lg border bg-muted/30 p-3 text-sm leading-6 break-words" role="status" aria-live="polite">
                            {receiptConfirmMessages[order.id]}
                          </p>
                        )}
                      </div>
                    )}
                  </>
                )}

                {order.cryptoInvoiceId && (
                  <div className="pt-2">
                    <Button
                      variant="outline"
                      className="min-h-11 w-full justify-center whitespace-normal sm:w-auto"
                      onClick={() => loadInvoice(order)}
                      disabled={!!invoiceLoading[order.id]}
                    >
                      {invoiceLoading[order.id]
                        ? t.loadingInvoice
                        : openInvoiceId === order.id
                          ? t.hideInvoice
                          : t.viewPaymentInvoice}
                    </Button>

                    {openInvoiceId === order.id && invoiceErrors[order.id] && (
                      <p className="mt-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm leading-6 text-destructive break-words" role="alert">
                        {invoiceErrors[order.id]}
                      </p>
                    )}

                    {openInvoiceId === order.id && invoices[order.id] && (
                      <div className="mt-3 space-y-4 rounded-xl border bg-card p-3 sm:p-4 break-words">
                        <h4 className="text-base font-bold tracking-tight">Factura de pago</h4>
                        <p className="text-sm">
                          Estado: <strong>{invoices[order.id].status || 'Pendiente'}</strong>
                        </p>
                        <div className="rounded-lg border border-primary/20 bg-primary/5 p-3">
                          <p className="text-xs font-semibold text-muted-foreground">Importe esperado</p>
                          <p className="mt-1 text-xl font-bold tracking-tight">
                            {Number(invoices[order.id].expectedAmount).toLocaleString('es-ES', {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 4
                            })} {invoices[order.id].currency || 'USDT'}
                          </p>
                        </div>
                        <div className="space-y-3 rounded-lg border bg-muted/20 p-3 text-sm">
                          <p><span className="font-semibold">Red:</span> {invoices[order.id].network || '—'}</p>
                          <div>
                            <p className="mb-1 font-semibold">Dirección de pago</p>
                            <p className="break-all rounded-md bg-background p-2 font-mono text-xs leading-5">
                              {invoices[order.id].receiverAddress || '—'}
                            </p>
                          </div>
                          <p><span className="font-semibold">Vence:</span> {formatDate(invoices[order.id].expiresAt)}</p>
                        </div>
                        {invoices[order.id].txHash && (
                          <p className="text-sm break-all">
                            Transacción enviada: {invoices[order.id].txHash}
                          </p>
                        )}

                        {!['approved', 'rejected', 'expired', 'submitted'].includes(
                          String(invoices[order.id].status || '').toLowerCase()
                        ) && (
                          <div className="space-y-3 rounded-lg border bg-muted/20 p-3">
                            <Label
                              htmlFor={`invoice-tx-${order.id}`}
                              className="text-sm font-semibold"
                            >
                              Hash de la transacción
                            </Label>
                            <Input
                              id={`invoice-tx-${order.id}`}
                              value={
                                invoiceTxHashes[order.id] ??
                                invoices[order.id].txHash ??
                                ''
                              }
                              onChange={(event) => {
                                const value = event.target.value;
                                setInvoiceTxHashes((prev) => ({
                                  ...prev,
                                  [order.id]: value,
                                }));
                              }}
                              placeholder="Pega aquí el hash de la operación"
                              autoComplete="off"
                              spellCheck={false}
                              className="min-h-11 w-full font-mono text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                              disabled={!!invoiceSubmitLoading[order.id]}
                            />
                            <Button
                              type="button"
                              className="min-h-11 w-full justify-center font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:w-auto"
                              onClick={() => submitInvoiceTxHash(order)}
                              disabled={
                                !!invoiceSubmitLoading[order.id] ||
                                !(invoiceTxHashes[order.id] ??
                                  invoices[order.id].txHash ??
                                  '').trim()
                              }
                            >
                              {invoiceSubmitLoading[order.id]
                                ? 'Enviando hash…'
                                : 'Enviar hash'}
                            </Button>
                            {invoiceSubmitMessages[order.id] && (
                              <p className="rounded-lg border bg-background p-3 text-sm leading-6 break-words" role="status" aria-live="polite">
                                {invoiceSubmitMessages[order.id]}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      </div>

      <Card className="mt-6 border-dashed">
        <CardContent className="p-6 text-center">
          <Crown className="h-10 w-10 mx-auto text-amber-500 mb-3" />
          <h3 className="text-xl font-bold mb-2">UBIK2 YEMG PRO — Próximamente</h3>
          <p className="text-muted-foreground max-w-lg mx-auto text-sm">
            Funciones premium para compradores: alertas de precios, búsquedas guardadas,
            contacto directo prioritario y mucho más.
          </p>
        </CardContent>
      </Card>
    </section>
  );
};

// ============ DASHBOARD (Seller) ============
const Dashboard = ({ user, business, products: rawProducts, onNew, onEdit, onDelete, onPlan, onShareBusiness, compressLogo, compressImage, onLogoChange, token, t, lang = 'es', getOrderStatusLabel, activeSection = 'summary', onSectionChange = () => {} }) => {

  const readPdfBlob = async (response, fallbackMessage) => {
    const blob = await response.blob();
    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    const signature = await blob.slice(0, 5).text();

    if (!response.ok || !contentType.includes('application/pdf') || signature !== '%PDF-') {
      let message = fallbackMessage;
      const body = await blob.text();
      try {
        const data = JSON.parse(body);
        if (data.error) message = data.error;
      } catch {}
      throw new Error(message);
    }

    return blob;
  };

  const downloadSellerOrdersReport = async () => {
    try {
      const response = await fetch(`${API}/seller/orders/export.pdf`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const blob = await readPdfBlob(
        response,
        'No se pudo generar el informe de pedidos.'
      );
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = 'pedidos-ultimas-24-horas.pdf';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 30000);
    } catch (error) {
      toast.error(error?.message || 'Error descargando el informe de pedidos.');
    }
  };
  const downloadOrderInvoice = async (order) => {
    try {
      const response = await fetch(
        `${API}/orders/${encodeURIComponent(order.id)}/invoice/pdf`,
        {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        }
      );

      const blob = await readPdfBlob(
        response,
        'No se pudo descargar la factura.'
      );

      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = `factura-${String(order.id || 'pedido').slice(0, 8)}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 30000);
    } catch (error) {
      toast.error(error?.message || 'Error descargando la factura.');
    }
  };

  const products = Array.isArray(rawProducts) ? rawProducts.filter((product) => product && typeof product === 'object') : [];
  const isPremium = user.plan === 'premium';
  const limit = isPremium ? '∞' : `${products.length}/10`;
  const [tab, setTab] = React.useState('all');
  const [groupByCategory, setGroupByCategory] = React.useState(false);
  const [sellerOrders, setSellerOrders] = React.useState([]);
  const [sellerOrdersLoading, setSellerOrdersLoading] = React.useState(true);
  const [sellerOrdersError, setSellerOrdersError] = React.useState('');
  const [sellerOrderForms, setSellerOrderForms] = React.useState({});
  const [sellerOrderSaving, setSellerOrderSaving] = React.useState({});
  const [sellerOrderMessage, setSellerOrderMessage] = React.useState({});
  const [sellerCarrierLookup, setSellerCarrierLookup] = React.useState({});
  const [sellerCarrierLoading, setSellerCarrierLoading] = React.useState({});
  const [sellerCarrierRequesting, setSellerCarrierRequesting] = React.useState({});


  const [cryptoPayoutWallets, setCryptoPayoutWallets] = React.useState({ ...(business?.cryptoPayoutWallets || {}) });
  const [walletSaving, setWalletSaving] = React.useState(false);
  const [walletMessage, setWalletMessage] = React.useState('');
  const [businessDescription, setBusinessDescription] = React.useState(business?.description || '');
  const [businessLocation, setBusinessLocation] = React.useState(business?.location || '');
  const [businessDeliveryFeeCUP, setBusinessDeliveryFeeCUP] = React.useState(String(business?.deliveryFeeCUP ?? 0));
  const [businessTaxPercent, setBusinessTaxPercent] = React.useState(String(business?.taxPercent ?? 0));
  const [transfermovilEnabled, setTransfermovilEnabled] = React.useState(business?.transfermovilEnabled === true);
  const [transfermovilNumber, setTransfermovilNumber] = React.useState(business?.transfermovilNumber || '');
  const [transfermovilName, setTransfermovilName] = React.useState(business?.transfermovilName || '');
  const [transfermovilContactPhone, setTransfermovilContactPhone] = React.useState(business?.transfermovilContactPhone || '');
  const [transfermovilAccount, setTransfermovilAccount] = React.useState(business?.transfermovilAccount || '');
  const [transfermovilVerificationPhone, setTransfermovilVerificationPhone] = React.useState(business?.transfermovilVerificationPhone || '');
  const [enzonaEnabled, setEnzonaEnabled] = React.useState(business?.enzonaEnabled === true);
  const [enzonaRecipient, setEnzonaRecipient] = React.useState(business?.enzonaRecipient || '');
  const [enzonaCardNumber, setEnzonaCardNumber] = React.useState(business?.enzonaCardNumber || '');
  const [enzonaPhone, setEnzonaPhone] = React.useState(business?.enzonaPhone || '');
  const [paymentSettingsSaving, setPaymentSettingsSaving] = React.useState(false);
  const [paymentSettingsMessage, setPaymentSettingsMessage] = React.useState('');
  const [smsGatewayDevices, setSmsGatewayDevices] = React.useState([]);
  const [smsGatewayDevicesLoading, setSmsGatewayDevicesLoading] = React.useState(false);
  const [smsGatewayMessage, setSmsGatewayMessage] = React.useState('');
  const [smsGatewayBusy, setSmsGatewayBusy] = React.useState(false);
  const [smsGatewayActivationCode, setSmsGatewayActivationCode] = React.useState(null);


  const [businessSaving, setBusinessSaving] = React.useState(false);
  const [businessMessage, setBusinessMessage] = React.useState('');
  const [identityVerification, setIdentityVerification] = React.useState(
    business?.identityVerification || user?.identityVerification || null
  );
  const [identityBusy, setIdentityBusy] = React.useState(false);
  const [identityMessage, setIdentityMessage] = React.useState('');
  const [showWallets, setShowWallets] = React.useState(true);
  const [showInventory, setShowInventory] = React.useState(true);

  React.useEffect(() => {
    setCryptoPayoutWallets({ ...(business?.cryptoPayoutWallets || {}) });
    setBusinessDescription(business?.description || '');
    setBusinessLocation(business?.location || '');
    setTransfermovilEnabled(business?.transfermovilEnabled === true);
    setTransfermovilNumber(business?.transfermovilNumber || '');
    setTransfermovilName(business?.transfermovilName || '');
    setTransfermovilContactPhone(business?.transfermovilContactPhone || '');
    setTransfermovilAccount(business?.transfermovilAccount || '');
    setTransfermovilVerificationPhone(business?.transfermovilVerificationPhone || '');
    setEnzonaEnabled(business?.enzonaEnabled === true);
    setEnzonaRecipient(business?.enzonaRecipient || '');
    setEnzonaCardNumber(business?.enzonaCardNumber || '');
    setEnzonaPhone(business?.enzonaPhone || '');

    if (typeof window !== 'undefined' && business?.id) {
      try {
        const saved = window.localStorage.getItem(`ubik-seller-sections-${business.id}`);
        if (saved) {
          const preferences = JSON.parse(saved);
          setShowWallets(preferences.showWallets !== false);
          setShowInventory(preferences.showInventory !== false);
        } else {
          setShowWallets(true);
          setShowInventory(true);
        }
      } catch {
        setShowWallets(true);
        setShowInventory(true);
      }
    }
  }, [business?.id]);

  React.useEffect(() => {
    setBusinessDeliveryFeeCUP(String(business?.deliveryFeeCUP ?? 0));
  }, [business?.id, business?.deliveryFeeCUP, business?.deliveryEnabled]);

  const saveSectionPreferences = (next) => {
    if (!business?.id || typeof window === 'undefined') return;
    try {
      const current = {
        showWallets,
        showInventory,
        ...next
      };
      window.localStorage.setItem(
        `ubik-seller-sections-${business.id}`,
        JSON.stringify(current)
      );
    } catch {}
  };

  const refreshIdentityVerification = async () => {
    if (!token || identityBusy) return;
    setIdentityBusy(true);
    setIdentityMessage('');
    try {
      const result = await api('/auth/me', { token, retries: 0 });
      const latest = result?.user?.identityVerification
        || result?.business?.identityVerification
        || null;
      setIdentityVerification(latest);
      setIdentityMessage(
        latest?.status === 'approved'
          ? 'Tu identidad está verificada.'
          : 'Estado de verificación actualizado.'
      );
    } catch (error) {
      setIdentityMessage(error?.message || 'No se pudo consultar el estado.');
    } finally {
      setIdentityBusy(false);
    }
  };

  const startIdentityVerification = async () => {
    if (!token || identityBusy) return;
    setIdentityBusy(true);
    setIdentityMessage('');
    try {
      const result = await api('/identity/didit/session', {
        method: 'POST',
        token,
        body: {},
        retries: 0,
        timeout: 20000
      });
      if (!result?.sessionUrl) {
        throw new Error('Didit no devolvió el enlace de verificación.');
      }
      setIdentityVerification({
        provider: 'didit',
        sessionId: result.sessionId,
        sessionUrl: result.sessionUrl,
        status: result.status || 'pending',
        startedAt: new Date().toISOString()
      });
      setIdentityMessage('Sesión creada. Pulsa el enlace para abrir Didit.');
    } catch (error) {
      setIdentityMessage(error?.message || 'No se pudo iniciar la verificación.');
    } finally {
      setIdentityBusy(false);
    }
  };

  const saveSellerPaymentSettings = async () => {
    if (!business?.id || paymentSettingsSaving) return;

    setPaymentSettingsSaving(true);
    setPaymentSettingsMessage('');

    try {
      const result = await api(`/businesses/${business.id}`, {
        method: 'PUT',
        token,
        body: {
          transfermovilEnabled,
          transfermovilNumber: transfermovilNumber.trim(),
          transfermovilName: transfermovilName.trim(),
          transfermovilContactPhone: transfermovilContactPhone.trim(),
          transfermovilAccount: transfermovilAccount.trim(),
          transfermovilVerificationPhone: transfermovilVerificationPhone.trim(),
          enzonaEnabled,
          enzonaRecipient: enzonaRecipient.trim(),
          enzonaCardNumber: enzonaCardNumber.trim(),
          enzonaPhone: enzonaPhone.trim()
        }
      });

      if (result?.error) throw new Error(result.error);

      setPaymentSettingsMessage('Configuración de pagos guardada correctamente.');
      toast.success('Configuración de pagos actualizada');
    } catch (error) {
      setPaymentSettingsMessage(error?.message || 'No se pudo guardar la configuración de pagos.');
    } finally {
      setPaymentSettingsSaving(false);
    }
  };


  const loadSmsGatewayDevices = async () => {
    if (!token || !business?.id) return;
    setSmsGatewayDevicesLoading(true);
    try {
      const result = await api('/sms-gateway/devices', {
        token, retries: 0, timeout: 15000
      });
      setSmsGatewayDevices(Array.isArray(result?.devices) ? result.devices : []);
    } catch (error) {
      setSmsGatewayMessage(error?.message || 'No se pudo consultar el teléfono vinculado.');
    } finally {
      setSmsGatewayDevicesLoading(false);
    }
  };

  const generateSmsGatewayCode = async () => {
    if (!token || !business?.id || smsGatewayBusy) return;
    setSmsGatewayBusy(true);
    setSmsGatewayMessage('');
    setSmsGatewayActivationCode(null);
    try {
      const result = await api('/sms-gateway/activation-codes', {
        method: 'POST', token, body: {}, retries: 0, timeout: 20000
      });
      if (!result?.activationCode) {
        throw new Error('El servidor no devolvió el código de activación.');
      }
      setSmsGatewayActivationCode({
        code: result.activationCode,
        expiresAt: result.expiresAt,
        enabledProviders: result.enabledProviders || []
      });
      setSmsGatewayMessage('Código generado. Introdúcelo en la aplicación Gateway SMS del teléfono.');
      await loadSmsGatewayDevices();
    } catch (error) {
      setSmsGatewayMessage(error?.message || 'No se pudo generar el código.');
    } finally {
      setSmsGatewayBusy(false);
    }
  };

  const revokeSmsGatewayDevice = async (deviceId) => {
    if (!deviceId || !token || smsGatewayBusy) return;
    if (!window.confirm('¿Revocar el teléfono vinculado? Dejará de enviar SMS a UBIK2YEMG.')) return;

    setSmsGatewayBusy(true);
    setSmsGatewayMessage('');
    try {
      await api(`/sms-gateway/devices/${encodeURIComponent(deviceId)}`, {
        method: 'DELETE', token, retries: 0, timeout: 15000
      });
      setSmsGatewayActivationCode(null);
      setSmsGatewayMessage('Teléfono revocado correctamente.');
      await loadSmsGatewayDevices();
    } catch (error) {
      setSmsGatewayMessage(error?.message || 'No se pudo revocar el teléfono.');
    } finally {
      setSmsGatewayBusy(false);
    }
  };

  React.useEffect(() => {
    setSmsGatewayDevices([]);
    setSmsGatewayActivationCode(null);
    setSmsGatewayMessage('');
    if (business?.id && token) loadSmsGatewayDevices();
  }, [business?.id, token]);

  const saveDeliveryFee = async () => {
    if (!business?.id || businessSaving) return;

    if (business?.deliveryEnabled !== true) {
      setBusinessMessage('El administrador debe habilitar las entregas primero.');
      return;
    }

    const fee = Number(businessDeliveryFeeCUP);
    if (
      businessDeliveryFeeCUP.trim() === '' ||
      !Number.isFinite(fee) ||
      fee < 0 ||
      fee > 1000000
    ) {
      setBusinessMessage('Introduce una tarifa válida entre 0 y 1000000 CUP.');
      return;
    }

    setBusinessSaving(true);
    setBusinessMessage('');

    try {
      const result = await api(`/businesses/${business.id}`, {
        method: 'PUT',
        token,
        body: {
          deliveryFeeCUP: Math.round((fee + Number.EPSILON) * 100) / 100
        }
      });

      if (result?.error) throw new Error(result.error);

      setBusinessMessage('Tarifa de entrega guardada correctamente.');
      toast.success('Tarifa de entrega actualizada');
    } catch (error) {
      setBusinessMessage(error?.message || 'No se pudo guardar la tarifa.');
    } finally {
      setBusinessSaving(false);
    }
  };

  const saveBusinessProfile = async () => {
    if (!business?.id || businessSaving) return;

    const fee = Number(businessDeliveryFeeCUP);
    const taxRate = Number(businessTaxPercent);
    if (String(businessTaxPercent).trim() === '' || !Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) {
      setBusinessMessage('El impuesto general debe estar entre 0 y 100%.');
      return;
    }
    if (
      business?.deliveryEnabled === true &&
      (!Number.isFinite(fee) || fee < 0 || fee > 1000000)
    ) {
      setBusinessMessage('La tarifa debe estar entre 0 y 1000000 CUP.');
      return;
    }

    setBusinessSaving(true);
    setBusinessMessage('');
    try {
      const result = await api(`/businesses/${business.id}`, {
        method: 'PUT',
        token,
        body: {
          description: businessDescription,
          location: businessLocation,
          taxPercent: Math.round((taxRate + Number.EPSILON) * 100) / 100,
          ...(business?.deliveryEnabled === true
            ? { deliveryFeeCUP: Math.round((fee + Number.EPSILON) * 100) / 100 }
            : {})
        }
      });
      if (result?.error) throw new Error(result.error);
      setBusinessMessage(business?.deliveryEnabled === true ? 'Información y tarifa guardadas correctamente.' : 'Descripción y ubicación guardadas correctamente.');
      toast.success('Información del negocio actualizada');
    } catch (error) {
      setBusinessMessage(error?.message || 'No se pudo guardar la información.');
    } finally {
      setBusinessSaving(false);
    }
  };

  const saveCryptoPayoutWallets = async () => {
    if (!business?.id || walletSaving) return;
    setWalletSaving(true);
    setWalletMessage('');
    try {
      const result = await api(`/businesses/${business.id}`, {
        method: 'PUT',
        token,
        body: { cryptoPayoutWallets }
      });
      if (result?.error) throw new Error(result.error);
      setWalletMessage('Billeteras guardadas correctamente.');
    } catch (error) {
      setWalletMessage(error?.message || 'No se pudieron guardar las billeteras.');
    } finally {
      setWalletSaving(false);
    }
  };


  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      setSellerOrdersLoading(true);
      setSellerOrdersError('');
      try {
        const result = await api('/seller/orders', { token });
        if (!cancelled) {
          setSellerOrders(Array.isArray(result?.orders) ? result.orders.filter((order) => order && typeof order === 'object') : []);
        }
      } catch (error) {
        if (!cancelled) {
          setSellerOrdersError(error?.message || t.sellerLoadingError);
        }
      } finally {
        if (!cancelled) setSellerOrdersLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [token, business?.id]);

  // Stats derived once
  const stats = React.useMemo(() => {
    const total = products.length;
    const outOfStock = products.filter((p) => !p.stock || p.stock <= 0).length;
    const active = products.filter((p) => p.stock > 0 && p.available !== false).length;
    const featured = products.filter((p) => p.featured).length;
    const byCategory = products.reduce((acc, p) => {
      acc[p.category] = (acc[p.category] || 0) + 1;
      return acc;
    }, {});
    return { total, outOfStock, active, featured, byCategory };
  }, [products]);

  // Filter products based on selected tab
  const visibleProducts = React.useMemo(() => {
    if (tab === 'active') return products.filter((p) => p.stock > 0 && p.available !== false);
    if (tab === 'out') return products.filter((p) => !p.stock || p.stock <= 0);
    if (tab === 'featured') return products.filter((p) => p.featured);
    return products;
  }, [products, tab]);

  // Optional category grouping
  const grouped = React.useMemo(() => {
    if (!groupByCategory) return null;
    const map = {};
    for (const p of visibleProducts) {
      const k = p.category || 'otros';
      (map[k] = map[k] || []).push(p);
    }
    return Object.entries(map).sort((a, b) => b[1].length - a[1].length);
  }, [visibleProducts, groupByCategory]);

  const renderProductCard = (p) => (
    <Card key={p.id} className={`overflow-hidden hover-lift ${(!p.stock || p.stock <= 0) ? 'ring-1 ring-orange-300' : ''}`}>
      <div className="aspect-video bg-muted overflow-hidden relative">
        {p.image && <img src={p.image} alt={p.name} loading="lazy" decoding="async" className="w-full h-full object-cover" />}
        {(!p.stock || p.stock <= 0) && (
          <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
            <Badge variant="destructive" className="font-bold text-xs">⚠️ Sin stock — Oculto</Badge>
          </div>
        )}
      </div>
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="font-semibold truncate">{p.name}</div>
            <div className="text-sm text-[#00A86B] font-bold"><PriceWithCurrencyIcon value={p.price} currency={p.currency} /></div>
            <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-1 mt-1">
              <Badge variant="outline" className="text-[10px]">{p.category}</Badge>
              <span>Stock: <b className={!p.stock || p.stock <= 0 ? 'text-orange-600' : ''}>{p.stock ?? 0}</b></span>
            </div>
          </div>
          {p.featured && <Badge className="bg-amber-500 text-black border-0"><Sparkles className="h-3 w-3" /></Badge>}
        </div>
        {(!p.stock || p.stock <= 0) && (
          <p className="text-[11px] text-orange-700 dark:text-orange-400 bg-orange-50 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-900 rounded-md p-2 mt-2">
            {t.productNotVisible}
          </p>
        )}
        <div className="flex gap-2 mt-3">
          <Button size="sm" variant="outline" className="flex-1" onClick={() => onEdit(p)}>
            <Pencil className="h-3 w-3 mr-1" /> Editar
          </Button>
          <Button size="sm" variant="outline" className="text-destructive border-destructive/40" onClick={() => onDelete(p.id)}>
            <Trash2 className="h-3 w-3" />
          </Button>
        </div>
      </CardContent>
    </Card>
  );

  return (
    <section className="container mx-auto px-4 py-8">
      <div id="sellerDashboardSummary" className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
        <div className="flex items-center gap-4 min-w-0">
          {business?.logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={cdnThumb(business.logo, 200)}
              alt={business.name}
              width={64}
              height={64}
              loading="eager"
              decoding="async"
              className="h-16 w-16 rounded-2xl object-cover border border-border shadow-sm shrink-0"
            />
          ) : (
            <div className="h-16 w-16 rounded-2xl brand-gradient flex items-center justify-center text-white text-2xl font-bold shrink-0">
              {business?.name?.[0]?.toUpperCase() || '?'}
            </div>
          )}
          <div className="min-w-0">
            <h1 className="text-2xl md:text-3xl font-extrabold truncate">Panel de {business?.name}</h1>
            <p className="text-muted-foreground text-sm">Gestiona tu catálogo y suscripción.</p>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 w-full md:w-auto">
          <Button
            variant="outline"
            className="min-h-11 w-full justify-center px-3 text-sm"
            onClick={() => onSectionChange('payments')}
          >
            Configurar pagos
          </Button>
          <Button
            variant="outline"
            className="min-h-11 w-full justify-center px-3 text-sm"
            onClick={() => onSectionChange('orders')}
          >
            {t.sellerOrdersTitle} ({sellerOrders.length})
          </Button>
          <Button variant="outline" onClick={onShareBusiness} title="Copiar enlace público del negocio" className="min-h-11 w-full justify-center px-3 text-sm">
            <Share2 className="h-4 w-4 mr-2" /> Compartir negocio
          </Button>
          <Button variant="outline" onClick={onPlan} className="min-h-11 w-full justify-center px-3 text-sm">
            <Crown className="h-4 w-4 mr-2 text-amber-500" /> {isPremium ? 'Premium activo' : 'Mejorar plan'}
          </Button>
          <Button onClick={() => { onSectionChange("products"); window.setTimeout(onNew, 150); }} className="col-span-2 sm:col-span-1 min-h-12 w-full sm:w-auto justify-center px-4 font-semibold shadow-sm bg-[#00A86B] hover:bg-[#008F5B] text-white">
            <Plus className="h-4 w-4 mr-2" /> Nuevo producto
          </Button>
        </div>
      </div>

      <nav aria-label="Secciones del panel del vendedor" className="mb-6 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {[
          { label: 'Resumen', target: 'summary' },
          { label: `Productos (${stats.total})`, target: 'products' },
          { label: `Pedidos (${sellerOrdersLoading ? '…' : sellerOrders.length})`, target: 'orders' },
          { label: 'Mi negocio', target: 'business' },
          { label: 'Cobros', target: 'payments' },
          { label: 'Configuración', target: 'settings' },
        ].map((item) => (
          <button
            key={item.target}
            type="button"
            aria-current={activeSection === item.target ? 'page' : undefined}
            onClick={() => onSectionChange(item.target)}
            className={`min-h-12 rounded-xl border px-3 py-3 text-sm font-semibold shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1565C0] focus-visible:ring-offset-2 ${
              activeSection === item.target
                ? 'border-[#1565C0] bg-blue-50 text-[#1565C0]'
                : 'border-gray-200 bg-card text-foreground hover:border-[#1565C0]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {activeSection === 'summary' && (
        <div className="mb-6 space-y-4 rounded-xl border border-gray-200 bg-card p-4 shadow-sm sm:p-5">
          <h2 className="text-lg font-bold">Resumen de tu negocio</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg bg-muted/40 p-3">
              <p className="text-xs text-muted-foreground">Productos</p>
              <p className="mt-1 text-2xl font-bold">{stats.total}</p>
            </div>
            <div className="rounded-lg bg-muted/40 p-3">
              <p className="text-xs text-muted-foreground">Activos</p>
              <p className="mt-1 text-2xl font-bold text-green-700">{stats.active}</p>
            </div>
            <div className="rounded-lg bg-muted/40 p-3">
              <p className="text-xs text-muted-foreground">Agotados</p>
              <p className="mt-1 text-2xl font-bold">{stats.outOfStock}</p>
            </div>
            <div className="rounded-lg bg-muted/40 p-3">
              <p className="text-xs text-muted-foreground">Pedidos</p>
              <p className="mt-1 text-2xl font-bold">{sellerOrdersLoading ? '…' : sellerOrders.length}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => onSectionChange('products')} className="min-h-11 rounded-lg bg-[#1565C0] px-4 py-2 font-semibold text-white">Ver productos</button>
            <button type="button" onClick={() => onSectionChange('orders')} className="min-h-11 rounded-lg border border-gray-300 px-4 py-2 font-semibold">Ver pedidos</button>
            <button type="button" onClick={() => onSectionChange('payments')} className="min-h-11 rounded-lg border border-gray-300 px-4 py-2 font-semibold">Configurar cobros</button>
          </div>
        </div>
      )}
      {activeSection === 'business' && (
        <>
      {/* === Quick logo edit (owner self-edit) === */}
      {onLogoChange && compressLogo && (
        <Card className={`mb-6 ${!business?.logo ? 'border-[#00A86B]/50 bg-[#00A86B]/5' : ''}`}>
          <CardContent className="p-4">
            {!business?.logo && (
              <div className="mb-3 flex items-start gap-2 text-sm">
                <Sparkles className="h-4 w-4 text-[#00A86B] shrink-0 mt-0.5" />
                <p>
                  <b>{t.noLogoTitle}</b> {t.noLogoDesc}
                </p>
              </div>
            )}
            <LogoUploader
              value={business?.logo || ''}
              onChange={onLogoChange}
              compressLogo={compressLogo}
              label={business?.logo ? 'Logo del negocio (toca para cambiar)' : 'Subir logo del negocio'}
            />
          </CardContent>
        </Card>
      )}


<div id="sellerBusinessProfile" className="mb-6 scroll-mt-24 rounded-xl border border-gray-200 bg-card p-4 shadow-sm sm:p-5">
  <h2 className="mb-3 text-lg font-bold tracking-tight">Mi negocio: descripción y ubicación</h2>
  <div className="grid grid-cols-1 gap-3">
    <label className="block text-sm font-medium">
      Descripción del negocio
      <textarea
        value={businessDescription}
        onChange={(event) => setBusinessDescription(event.target.value)}
        maxLength={1000}
        rows={3}
        className="mt-1 min-h-11 w-full rounded-lg border border-gray-300 bg-background px-3 py-2 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-1"
        placeholder="Describe tu negocio y lo que ofreces"
      />
    </label>
    <label className="block text-sm font-medium">
      Impuesto general para pagos electrónicos (%)
      <input type="number" min="0" max="100" step="0.01" inputMode="decimal" value={businessTaxPercent} onChange={(event) => setBusinessTaxPercent(event.target.value)} className="mt-1 w-full rounded-lg border border-gray-300 bg-background px-3 py-3 text-base" />
      <span className="mt-1 block text-xs text-muted-foreground">Se aplica a los productos que heredan esta tasa. Una tasa individual del producto, incluso 0%, tiene prioridad. Efectivo exento.</span>
    </label>
    <label className="block text-sm font-medium">
      Ubicación del negocio
      <input
        value={businessLocation}
        onChange={(event) => setBusinessLocation(event.target.value)}
        maxLength={200}
        className="mt-1 min-h-11 w-full rounded-lg border border-gray-300 bg-background px-3 py-2 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-1"
        placeholder="La Habana, Cuba"
      />
    </label>
    {business?.deliveryEnabled === true ? (
      <div id="sellerDeliverySettings" className="scroll-mt-24 rounded-lg border border-green-200 bg-green-50 p-4 space-y-3">
        <label className="block text-sm font-semibold">
          Tarifa de entrega a domicilio (CUP)
          <input
            type="number"
            min="0"
            max="1000000"
            step="0.01"
            inputMode="decimal"
            value={businessDeliveryFeeCUP}
            onChange={(event) => setBusinessDeliveryFeeCUP(event.target.value)}
            className="mt-1 w-full rounded-lg border border-gray-300 bg-background px-3 py-3 text-base"
            aria-describedby="delivery-fee-help"
          />
        </label>
        <p id="delivery-fee-help" className="text-xs text-gray-700">
          Introduce el costo del domicilio en CUP. Puedes usar 0 si no cobras por la entrega.
        </p>
        <button
          type="button"
          onClick={saveDeliveryFee}
          disabled={businessSaving}
          className="min-h-12 w-full rounded-lg bg-green-700 px-4 py-3 font-semibold text-white shadow-sm transition-colors hover:bg-green-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {businessSaving ? 'Guardando tarifa…' : 'Guardar tarifa de entrega'}
        </button>
      </div>
    ) : (
      <div id="sellerDeliverySettings" className="scroll-mt-24 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
        <strong>Entrega a domicilio no habilitada.</strong>
        <p className="mt-1">
          Solicita al administrador que autorice las entregas para tu negocio. Cuando estén habilitadas, podrás configurar aquí el costo en CUP.
        </p>
      </div>
    )}
  </div>
  <div className="mt-3 flex flex-wrap items-center gap-3">
    <button
      type="button"
      onClick={saveBusinessProfile}
      disabled={businessSaving}
      className="min-h-12 w-full rounded-lg bg-green-700 px-4 py-3 font-semibold text-white shadow-sm transition-colors hover:bg-green-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
    >
      {businessSaving ? 'Guardando…' : 'Guardar información'}
    </button>
    <span role="status" aria-live="polite" className="text-sm">{businessMessage}</span>
  </div>
</div>

        </>
      )}
            {activeSection === 'payments' && (
        <>
          <div id="sellerLocalPayments" className="mb-6 scroll-mt-24 rounded-xl border border-gray-200 bg-card p-4 shadow-sm sm:p-5">
  <h2 id="sellerPaymentSettings" className="mb-2 scroll-mt-6 text-lg font-bold tracking-tight">Configurar pagos por Transfermóvil y EnZona</h2>
  <p className="mb-4 text-sm text-gray-600">
    Introduce los datos de tu negocio que verá el comprador. Comprueba que sean correctos antes de habilitar cada método.
  </p>

  <div className="space-y-4">
    <section className="rounded-xl border border-gray-200 bg-muted/20 p-4 sm:p-5">
      <label className="flex items-center gap-2 font-semibold">
        <input
          type="checkbox"
          checked={transfermovilEnabled}
          onChange={(event) => setTransfermovilEnabled(event.target.checked)}
        />
        Habilitar Transfermóvil
      </label>

      <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
        <label className="block text-sm font-medium">
          Tarjeta receptora
          <input
            type="text"
            autoComplete="off"
            value={transfermovilNumber}
            onChange={(event) => setTransfermovilNumber(event.target.value)}
            maxLength={40}
            placeholder="Número de la tarjeta que recibirá el pago"
            className="mt-1 min-h-11 w-full rounded-lg border border-gray-300 bg-background px-3 py-2 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-1"
          />
        </label>

        <label className="block text-sm font-medium">
          Nombre del titular
          <input
            type="text"
            autoComplete="name"
            value={transfermovilName}
            onChange={(event) => setTransfermovilName(event.target.value)}
            maxLength={100}
            placeholder="Nombre del titular de la cuenta"
            className="mt-1 min-h-11 w-full rounded-lg border border-gray-300 bg-background px-3 py-2 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-1"
          />
        </label>

        <label className="block text-sm font-medium">
          Móvil de contacto
          <input
            type="tel"
            autoComplete="tel"
            value={transfermovilContactPhone}
            onChange={(event) => setTransfermovilContactPhone(event.target.value)}
            maxLength={30}
            placeholder="Número de contacto para el comprador"
            className="mt-1 min-h-11 w-full rounded-lg border border-gray-300 bg-background px-3 py-2 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-1"
          />
          <span className="mt-1 block text-xs text-gray-500">
            Este número se mostrará al comprador. Puede ser el mismo que el móvil de verificación.
          </span>
        </label>

        <label className="block text-sm font-medium md:col-span-2">
          Móvil para verificar
          <input
            type="tel"
            autoComplete="tel"
            value={transfermovilVerificationPhone}
            onChange={(event) => setTransfermovilVerificationPhone(event.target.value)}
            maxLength={30}
            placeholder="Número del móvil que recibe los SMS de Transfermóvil"
            className="mt-1 min-h-11 w-full rounded-lg border border-gray-300 bg-background px-3 py-2 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-1"
          />
          <span className="mt-1 block text-xs text-gray-500">
            Indica el teléfono donde se reciben los SMS utilizados para comprobar los pagos.
          </span>
        </label>
      </div>
    </section>

    <section className="rounded-xl border border-gray-200 bg-muted/20 p-4 sm:p-5">
      <label className="flex items-center gap-2 font-semibold">
        <input
          type="checkbox"
          checked={enzonaEnabled}
          onChange={(event) => setEnzonaEnabled(event.target.checked)}
        />
        Habilitar EnZona
      </label>

      <label className="mt-3 block text-sm font-medium">
        Destinatario EnZona
        <input
          type="text"
          autoComplete="off"
          value={enzonaRecipient}
          onChange={(event) => setEnzonaRecipient(event.target.value)}
          maxLength={150}
          placeholder="Usuario o destinatario para recibir el pago"
          className="mt-1 min-h-11 w-full rounded-lg border border-gray-300 bg-background px-3 py-2 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-1"
        />
      </label>

      <label className="mt-3 block text-sm font-medium">
        Número de tarjeta EnZona
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={enzonaCardNumber}
          onChange={(event) => setEnzonaCardNumber(event.target.value)}
          maxLength={60}
          placeholder="Número de tarjeta receptora"
          className="mt-1 min-h-11 w-full rounded-lg border border-gray-300 bg-background px-3 py-2 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-1"
        />
      </label>

      <label className="mt-3 block text-sm font-medium">
        Móvil asociado a EnZona
        <input
          type="tel"
          autoComplete="off"
          value={enzonaPhone}
          onChange={(event) => setEnzonaPhone(event.target.value)}
          maxLength={30}
          placeholder="Teléfono de contacto"
          className="mt-1 min-h-11 w-full rounded-lg border border-gray-300 bg-background px-3 py-2 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-1"
        />
      </label>
    </section>
  </div>

  <div className="mt-4 flex flex-wrap items-center gap-3">
    <button
      type="button"
      onClick={saveSellerPaymentSettings}
      disabled={paymentSettingsSaving}
      className="min-h-12 w-full rounded-lg bg-green-700 px-4 py-3 font-semibold text-white shadow-sm transition-colors hover:bg-green-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
    >
      {paymentSettingsSaving ? 'Guardando…' : 'Guardar configuración de pagos'}
    </button>
    <span role="status" aria-live="polite" className="text-sm">
      {paymentSettingsMessage}
    </span>
  </div>
  <section className="mt-6 rounded-xl border border-gray-200 bg-card p-4 shadow-sm sm:p-5">
    <h3 className="text-lg font-bold">Gateway SMS del negocio</h3>
    <p className="mt-2 text-sm text-gray-600">
      Vincula un único teléfono Android para recibir los SMS de Transfermóvil y EnZona.
      Los mensajes recibidos quedan pendientes de revisión; no se aprueban pagos automáticamente.
    </p>
    <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
      Guarda primero la configuración de pagos. Si habilitas ambos proveedores, deben utilizar
      el mismo número de teléfono físico. El móvil de contacto del comprador no sustituye al
      móvil que recibe los SMS.
    </div>

    <div className="mt-4 flex flex-wrap gap-2">
      <button
        type="button"
        onClick={loadSmsGatewayDevices}
        disabled={smsGatewayDevicesLoading || smsGatewayBusy}
        className="min-h-11 rounded-lg border border-gray-300 bg-background px-4 py-2 text-sm font-semibold disabled:opacity-50"
      >
        {smsGatewayDevicesLoading ? 'Consultando…' : 'Actualizar estado'}
      </button>
      <button
        type="button"
        onClick={generateSmsGatewayCode}
        disabled={smsGatewayBusy || smsGatewayDevices.some((device) => device.status === 'active')}
        className="min-h-11 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
      >
        {smsGatewayBusy ? 'Procesando…' : 'Generar código para el teléfono'}
      </button>
    </div>

    {smsGatewayActivationCode && (
      <div className="mt-4 rounded-lg border border-green-300 bg-green-50 p-4">
        <p className="text-sm font-semibold text-green-900">Código temporal de activación</p>
        <p className="my-3 break-all font-mono text-2xl font-bold tracking-widest text-green-950">
          {smsGatewayActivationCode.code}
        </p>
        <p className="text-sm text-green-900">
          Caduca: {smsGatewayActivationCode.expiresAt
            ? new Date(smsGatewayActivationCode.expiresAt).toLocaleString('es-ES')
            : 'en 10 minutos'}
        </p>
        <p className="mt-2 text-xs text-green-900">
          Introdúcelo en la APK Gateway SMS. Es de un solo uso. No compartas este código.
        </p>
      </div>
    )}

    <div className="mt-4">
      <h4 className="font-semibold">Teléfono vinculado</h4>
      {smsGatewayDevicesLoading ? (
        <p className="mt-2 text-sm text-gray-500">Consultando dispositivos…</p>
      ) : smsGatewayDevices.length === 0 ? (
        <p className="mt-2 text-sm text-gray-500">No hay teléfonos vinculados a este negocio.</p>
      ) : (
        <div className="mt-2 space-y-3">
          {smsGatewayDevices.map((device) => (
            <div key={device.id} className="rounded-lg border border-gray-200 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">{device.deviceName || 'Teléfono Android'}</span>
                <span className="text-xs font-semibold">
                  {device.status === 'active' ? 'Activo' : 'Revocado'}
                </span>
              </div>
              <p className="mt-2 text-xs text-gray-600">
                Proveedores: {(device.enabledProviders || []).join(', ') || 'No especificados'}
              </p>
              <p className="mt-1 text-xs text-gray-600">
                Activado: {device.activatedAt
                  ? new Date(device.activatedAt).toLocaleString('es-ES')
                  : 'No disponible'}
              </p>
              <p className="mt-1 text-xs text-gray-600">
                Última conexión: {device.lastSeenAt
                  ? new Date(device.lastSeenAt).toLocaleString('es-ES')
                  : 'Sin conexión registrada'}
              </p>
              {device.status === 'active' && (
                <button
                  type="button"
                  onClick={() => revokeSmsGatewayDevice(device.id)}
                  disabled={smsGatewayBusy}
                  className="mt-3 min-h-10 rounded-lg border border-red-300 px-3 py-2 text-sm font-semibold text-red-700 disabled:opacity-50"
                >
                  Revocar teléfono
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
    <p role="status" aria-live="polite" className="mt-3 text-sm text-gray-700">
      {smsGatewayMessage}
    </p>
  </section>

</div>

        </>
      )}
            {activeSection === 'settings' && (
        <>
          <div id="sellerPanelPreferences" className="mb-6 scroll-mt-24 rounded-xl border border-gray-200 bg-card p-4 shadow-sm sm:p-5">
  <h2 className="mb-2 text-lg font-bold tracking-tight">Personalizar panel del vendedor</h2>
  <p className="mb-4 text-sm text-muted-foreground">Elige qué secciones quieres ver mientras administras tu negocio.</p>
  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
    <button
      type="button"
      aria-pressed={showWallets}
      onClick={() => {
        const next = !showWallets;
        setShowWallets(next);
        saveSectionPreferences({ showWallets: next });
      }}
      className="min-h-12 w-full rounded-lg border border-gray-300 bg-background px-4 py-3 text-left text-sm font-semibold transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-2"
    >
      {showWallets ? 'Ocultar billeteras de cobro' : 'Mostrar billeteras de cobro'}
    </button>
    <button
      type="button"
      aria-pressed={showInventory}
      onClick={() => {
        const next = !showInventory;
        setShowInventory(next);
        saveSectionPreferences({ showInventory: next });
      }}
      className="min-h-12 w-full rounded-lg border border-gray-300 bg-background px-4 py-3 text-left text-sm font-semibold transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-2"
    >
      {showInventory ? 'Ocultar inventario' : 'Mostrar inventario'}
    </button>
  </div>
  <p className="mt-2 text-xs text-muted-foreground">
    Estas opciones solo ocultan o muestran secciones del panel. No eliminan productos ni cambian pagos o existencias.
  </p>
</div>

        </>
      )}
      {activeSection === 'payments' && showWallets && (
<div id="sellerCryptoWallets" className="mb-6 scroll-mt-24 rounded-xl border border-gray-200 bg-card p-4 shadow-sm sm:p-5">
  <h2 className="mb-2 text-lg font-bold tracking-tight">Billeteras para recibir pagos</h2>
  <p className="mb-4 text-sm text-gray-600">
    Configura las direcciones de destino de tu negocio. Deja vacío un campo para borrar esa dirección.
    {t.walletsNoTransfers}
  </p>
  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
    {[
      ['BASE', 'Base'],
      ['ARBITRUM', 'Arbitrum'],
      ['BEP20', 'BNB Smart Chain']
    ].map(([network, label]) => (
      <label key={network} className="block text-sm font-medium">
        {label}
        <input
          type="text"
          autoComplete="off"
          spellCheck={false}
          value={cryptoPayoutWallets[network] || ''}
          onChange={(event) => setCryptoPayoutWallets((previous) => ({
            ...previous,
            [network]: event.target.value
          }))}
          placeholder={`Dirección ${network}`}
          className="mt-1 min-h-12 w-full rounded-lg border border-gray-300 bg-background px-3 py-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-1"
        />
      </label>
    ))}
  </div>
  <div className="mt-4 flex flex-wrap items-center gap-3">
    <button
      type="button"
      onClick={saveCryptoPayoutWallets}
      disabled={walletSaving}
      className="min-h-12 w-full rounded-lg bg-blue-700 px-4 py-3 font-semibold text-white shadow-sm transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
    >
      {walletSaving ? 'Guardando…' : t.saveWallets}
    </button>
    <span role="status" aria-live="polite" className="text-sm">{walletMessage}</span>
  </div>
</div>
)}

{activeSection === 'payments' && !showWallets && (
  <div role="status" className="mb-6 rounded-xl border border-blue-200 bg-blue-50 p-4 dark:border-blue-900 dark:bg-blue-950/30">
    <p className="mb-3 text-sm">Las billeteras están ocultas en tus preferencias. Tus direcciones guardadas se conservan.</p>
    <button
      type="button"
      onClick={() => {
        setShowWallets(true);
        saveSectionPreferences({ showWallets: true });
      }}
      className="min-h-11 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2"
    >
      Mostrar billeteras de cobro
    </button>
  </div>
)}

{activeSection === 'products' && showInventory && (
<>
{/* Stats — 4 cards instead of 3 */}
      <div id="sellerInventory" className="mb-6 scroll-mt-24 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Card><CardContent className="p-4">
          <div className="text-[10px] text-muted-foreground uppercase tracking-wider">{t.totalProducts}</div>
          <div className="text-2xl font-bold mt-1">{stats.total}</div>
          <div className="text-[10px] text-muted-foreground mt-1">{isPremium ? 'Plan Premium ∞' : `Plan Básico — ${stats.total}/10`}</div>
        </CardContent></Card>
        <Card><CardContent className="p-4">
          <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Activos</div>
          <div className="text-2xl font-bold mt-1 text-green-600">{stats.active}</div>
          <div className="text-[10px] text-muted-foreground mt-1">Visibles en el marketplace</div>
        </CardContent></Card>
        <Card className={stats.outOfStock > 0 ? 'border-orange-300' : ''}><CardContent className="p-4">
          <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Agotados</div>
          <div className="text-2xl font-bold mt-1 text-orange-600">{stats.outOfStock}</div>
          <div className="text-[10px] text-muted-foreground mt-1">Ocultos automáticamente</div>
        </CardContent></Card>
        <Card><CardContent className="p-4">
          <div className="text-[10px] text-muted-foreground uppercase tracking-wider">Destacados</div>
          <div className="text-2xl font-bold mt-1 text-amber-500 flex items-center gap-1">{stats.featured} <Sparkles className="h-4 w-4" /></div>
          <div className="text-[10px] text-muted-foreground mt-1">{isPremium ? 'Activa destacado al editar' : 'Solo Premium'}</div>
        </CardContent></Card>
      </div>

      {/* Tabs */}
      <Tabs value={tab} onValueChange={setTab} className="mb-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <TabsList className="grid h-auto w-full grid-cols-2 gap-1 p-1 sm:grid-cols-4 lg:w-auto">
            <TabsTrigger className="min-h-11 px-2 text-xs sm:text-sm" value="all">Todos ({stats.total})</TabsTrigger>
            <TabsTrigger className="min-h-11 px-2 text-xs sm:text-sm" value="active">Activos ({stats.active})</TabsTrigger>
            <TabsTrigger className="min-h-11 px-2 text-xs sm:text-sm" value="out">
              Agotados {stats.outOfStock > 0 && <span className="ml-1 font-bold text-orange-600">({stats.outOfStock})</span>}
            </TabsTrigger>
            <TabsTrigger className="min-h-11 px-2 text-xs sm:text-sm" value="featured">Destacados ({stats.featured})</TabsTrigger>
          </TabsList>
          <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer">
            <input type="checkbox" checked={groupByCategory} onChange={(e) => setGroupByCategory(e.target.checked)} />
            {t.groupByCategory}
          </label>
        </div>
      </Tabs>

      {visibleProducts.length === 0 ? (
        <Card className="text-center py-12 border-dashed">
          <CardContent>
            <ShoppingBag className="h-12 w-12 mx-auto text-muted-foreground/40 mb-3" />
            <p className="text-muted-foreground mb-4">
              {tab === 'out' ? t.noOutOfStock :
               tab === 'featured' ? t.noFeaturedProducts :
               tab === 'active' ? t.noActiveProducts :
               t.noPublishedProducts}
            </p>
            <Button onClick={onNew} className="bg-[#00A86B] hover:bg-[#008F5B] text-white">
              <Plus className="h-4 w-4 mr-2" /> {tab === 'all' ? t.publishFirst : t.createProduct}
            </Button>
          </CardContent>
        </Card>
      ) : grouped ? (
        <div className="space-y-6">
          {grouped.map(([cat, items]) => (
            <div key={cat}>
              <h3 className="text-sm font-bold uppercase tracking-wider text-muted-foreground mb-2 flex items-center gap-2">
                <Tag className="h-3 w-3" /> {cat} <span className="text-xs font-normal">({items.length})</span>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {items.map(renderProductCard)}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleProducts.map(renderProductCard)}
        </div>
      )}

</>
)}

      {activeSection === 'products' && !showInventory && (
        <div role="status" className="mb-6 rounded-xl border border-blue-200 bg-blue-50 p-4 dark:border-blue-900 dark:bg-blue-950/30">
          <p className="mb-3 text-sm">El inventario está oculto en tus preferencias. Tus productos y existencias se conservan.</p>
          <button
            type="button"
            onClick={() => {
              setShowInventory(true);
              saveSectionPreferences({ showInventory: true });
            }}
            className="min-h-11 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2"
          >
            Mostrar inventario y productos
          </button>
        </div>
      )}

      {/* Seguimiento de pedidos del vendedor - Fase 5 */}
      {activeSection === 'orders' && (
      <section id="sellerOrdersPanelPhase5" className="mt-8 space-y-5 scroll-mt-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight sm:text-2xl">{t.sellerOrdersTitle}</h2>
          <p className="text-sm text-muted-foreground">
            {t.sellerOrdersDesc}
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full sm:w-auto"
              onClick={downloadSellerOrdersReport}
            >
              Descargar pedidos de las últimas 24 horas (PDF)
            </Button>
          </div>
        </div>

        {sellerOrdersLoading && (
          <Card><CardContent className="p-4 text-sm">{t.loadingSellerOrders}</CardContent></Card>
        )}

        {sellerOrdersError && (
          <Card className="border-destructive">
            <CardContent className="p-4 text-sm text-destructive">
              {sellerOrdersError}
              <Button size="sm" variant="outline" className="ml-3"
                onClick={async () => {
                  setSellerOrdersLoading(true);
                  setSellerOrdersError('');
                  try {
                    const result = await api('/seller/orders', { token });
                    setSellerOrders(Array.isArray(result?.orders) ? result.orders.filter((order) => order && typeof order === 'object') : []);
                  } catch (error) {
                    setSellerOrdersError(error?.message || t.sellerLoadingError);
                  } finally {
                    setSellerOrdersLoading(false);
                  }
                }}>
                Reintentar
              </Button>
            </CardContent>
          </Card>
        )}

        {!sellerOrdersLoading && !sellerOrdersError && sellerOrders.length === 0 && (
          <Card><CardContent className="p-5 text-sm text-muted-foreground">
            {t.noSellerOrders}
          </CardContent></Card>
        )}

        <div className="space-y-5">
          {sellerOrders.map((order) => {
            const form = sellerOrderForms[order.id] || {};
            const saving = Boolean(sellerOrderSaving[order.id]);
            const message = sellerOrderMessage[order.id];
            const photos = Array.isArray(order.deliveryPhotos) ? order.deliveryPhotos : [];
            const history = Array.isArray(order.statusHistory) ? [...order.statusHistory].reverse() : [];
            const paid = (order.paymentStatus || (order.status === 'paid' ? 'paid' : '')) === 'paid';
            const currentStatus = ['processing', 'shipped', 'delivered'].includes(order.shippingStatus)
              ? order.shippingStatus
              : (['processing', 'shipped', 'delivered'].includes(order.status) ? order.status : 'processing');
            const deliveryMethod = order.deliveryMethod || order.shipping?.deliveryMethod || 'pickup';
            const availableStatuses = currentStatus === 'delivered'
              ? ['delivered']
              : deliveryMethod === 'pickup'
                ? (currentStatus === 'processing' ? ['processing', 'delivered'] : [currentStatus, 'delivered'])
                : (currentStatus === 'processing' ? ['processing', 'shipped'] : ['shipped', 'delivered']);

            return (
              <Card key={order.id} className="overflow-hidden border-border/80 shadow-sm">
                <CardContent className="space-y-4 p-4 sm:p-5">
                  <div className="flex flex-col items-start justify-between gap-2 sm:flex-row sm:items-center">
                    <div>
                      <h3 className="font-bold">{t.orderLabel} #{order.ubikCode || 'Código pendiente'}</h3>
                      <p className="text-xs text-muted-foreground break-all">
                        Referencia técnica: {order.publicInvoiceId || order.id}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {order.createdAt ? new Date(order.createdAt).toLocaleString(({ es: 'es-ES', en: 'en-US', it: 'it-IT', ru: 'ru-RU' })[lang] || 'es-ES') : t.dateUnavailable}
                      </p>
                    </div>
                    <Badge variant={paid ? 'default' : 'outline'}>
                      {paid ? t.paymentConfirmedLabel : t.paymentPendingLabel}
                    </Badge>
                  </div>

                  <div className="space-y-2 break-words rounded-xl border border-border/80 bg-muted/30 p-3 text-sm [overflow-wrap:anywhere] sm:p-4">
                    <h4 className="font-semibold tracking-tight">Datos de entrega</h4>
                    <p>
                      <span className="font-medium">Destinatario:</span>{" "}
                      {order.shipping?.name || order.buyerName || "No indicado"}
                    </p>
                    <p>
                      <span className="font-medium">Teléfono:</span>{" "}
                      {order.shipping?.phone || order.buyerPhone || "No indicado"}
                    </p>
                    <p>
                      <span className="font-medium">Carnet/ID:</span>{" "}
                      {order.shipping?.recipientId || "No indicado"}
                    </p>
                    <p>
                      <span className="font-medium">Dirección:</span>{" "}
                      {order.shipping?.address || "No indicada"}
                    </p>
                    <p>
                      <span className="font-medium">Método:</span>{" "}
                      {{
                        pickup: "Recogida",
                        delivery: "Entrega a domicilio",
                      }[order.deliveryMethod || order.shipping?.deliveryMethod] ||
                        order.deliveryMethod ||
                        order.shipping?.deliveryMethod ||
                        "No indicado"}
                    </p>
                  </div>

                  <div className="flex">
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11 w-full sm:w-auto"
                      size="sm"
                      onClick={() => downloadOrderInvoice(order)}
                    >
                      Descargar factura PDF
                    </Button>
                  </div>

                  {paid && deliveryMethod === 'delivery' && (
                    <div className="space-y-3 rounded-xl border border-green-700/30 bg-green-50/50 p-3 dark:bg-green-950/10 sm:p-4">
                      <div>
                        <h4 className="font-semibold">Transporte a domicilio</h4>
                        <p className="text-sm text-muted-foreground">
                          Busca transportistas aprobados que cubran la recogida y el destino del pedido.
                        </p>
                      </div>

                      {(() => {
                        const lookup = sellerCarrierLookup[order.id] || {};
                        const activeService = lookup.carrierService || order.carrierService;
                        const activeStatus = activeService?.status;
                        const active = ['requested', 'accepted', 'picked_up', 'delivered'].includes(activeStatus);
                        const statusLabels = {
                          requested: 'Solicitud enviada. El primer transportista que acepte se quedará con el pedido.',
                          accepted: `Transportista asignado: ${activeService?.carrierName || 'Aceptado'}.`,
                          picked_up: 'El transportista ya recogió el pedido.',
                          delivered: 'El transportista marcó el pedido como entregado.',
                        };

                        return (
                          <div className="space-y-3">
                            {active ? (
                              <>

                              <p className="rounded-lg border border-green-700/30 bg-background p-3 text-sm font-medium" role="status">
                                {statusLabels[activeStatus] || 'El pedido tiene un servicio de transporte activo.'}
                              </p>
                              {lookup.sentCount > 0 && (
                                <p className="text-sm font-medium text-green-700 dark:text-green-400" role="status">
                                  Solicitud enviada a {lookup.sentCount} transportista(s). El primero que acepte se queda con el pedido.
                                </p>
                              )}

                              </>
                            ) : (
                              <>
                                <Button
                                  type="button"
                                  variant="outline"
                                  className="min-h-11 w-full sm:w-auto"
                                  disabled={Boolean(sellerCarrierLoading[order.id]) || saving}
                                  onClick={async () => {
                                    setSellerCarrierLoading(old => ({ ...old, [order.id]: true }));
                                    setSellerCarrierLookup(old => ({
                                      ...old,
                                      [order.id]: { loading: true, carriers: [] },
                                    }));
                                    try {
                                      const result = await api(
                                        `/seller/orders/${encodeURIComponent(order.id)}/carriers`,
                                        { token }
                                      );
                                      setSellerCarrierLookup(old => ({
                                        ...old,
                                        [order.id]: result,
                                      }));
                                    } catch (error) {
                                      setSellerCarrierLookup(old => ({
                                        ...old,
                                        [order.id]: { error: error?.message || 'No se pudieron buscar transportistas.' },
                                      }));
                                    } finally {
                                      setSellerCarrierLoading(old => ({ ...old, [order.id]: false }));
                                    }
                                  }}
                                >
                                  {sellerCarrierLoading[order.id] ? 'Buscando...' : 'Buscar transportistas compatibles'}
                                </Button>

                                {lookup.error && (
                                  <p className="text-sm text-destructive" role="alert">{lookup.error}</p>
                                )}

                                {Array.isArray(lookup.carriers) && (
                                  <div className="space-y-2">
                                    <p className="text-sm font-medium">
                                      {lookup.count || 0} transportista(s) compatible(s)
                                      {lookup.routeType ? ` · Ruta ${lookup.routeType}` : ''}
                                    </p>
                                    {lookup.carriers.map((carrier, index) => (
                                      <div key={`${carrier.name}-${index}`} className="rounded-lg border bg-background p-3 text-sm [overflow-wrap:anywhere]">
                                        <p className="font-semibold">{carrier.name}</p>
                                        <p className="text-muted-foreground">
                                          Vehículo: {carrier.vehicleType} · Modalidad: {carrier.transportMode}
                                        </p>
                                        <p className="text-muted-foreground">
                                          Recogida: {carrier.originCoverage}
                                        </p>
                                        <p className="text-muted-foreground">
                                          Entrega: {carrier.destinationCoverage}
                                        </p>
                                      </div>
                                    ))}
                                    {lookup.count > 0 && (
                                      <Button
                                        type="button"
                                        className="min-h-11 w-full bg-[#00A86B] font-semibold text-white hover:bg-[#008F5B] sm:w-auto"
                                        disabled={Boolean(sellerCarrierRequesting[order.id]) || saving}
                                        onClick={async () => {
                                          setSellerCarrierRequesting(old => ({ ...old, [order.id]: true }));
                                          try {
                                            const result = await api(
                                              `/seller/orders/${encodeURIComponent(order.id)}/carrier-request`,
                                              { method: 'POST', token }
                                            );
                                            setSellerCarrierLookup(old => ({
                                              ...old,
                                              [order.id]: {
                                                carrierService: result.carrierService,
                                                sentCount: result.compatibleCarrierCount,
                                                carriers: [],
                                                count: 0,
                                              },
                                            }));
                                            const refreshed = await api('/seller/orders', { token });
                                            setSellerOrders(Array.isArray(refreshed?.orders)
                                              ? refreshed.orders.filter(item => item && typeof item === 'object')
                                              : []);
                                          } catch (error) {
                                            setSellerCarrierLookup(old => ({
                                              ...old,
                                              [order.id]: { ...old[order.id], error: error?.message || 'No se pudo enviar la solicitud.' },
                                            }));
                                          } finally {
                                            setSellerCarrierRequesting(old => ({ ...old, [order.id]: false }));
                                          }
                                        }}
                                      >
                                        {sellerCarrierRequesting[order.id] ? 'Enviando solicitud...' : `Enviar solicitud a los ${lookup.count} compatibles`}
                                      </Button>
                                    )}
                                  </div>
                                )}


                              </>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  )}


                  {order.buyerReceiptConfirmation?.confirmedAt ? (
                    <p className="text-sm font-medium text-green-700">
                      {t.buyerConfirmedReceipt}
                    </p>
                  ) : currentStatus === 'delivered' ? (
                    <p className="text-sm text-amber-700">
                      {t.awaitingBuyerReceipt}
                    </p>
                  ) : null}

                  <div className="text-sm space-y-1">
                    {(Array.isArray(order.items) ? order.items : []).map((item, index) => (
                      <div key={item.id || item.productId || index} className="flex justify-between gap-3">
                        <span className="min-w-0 flex-1 break-words">{item.productName || item.name || item.title || 'Producto'}</span><span className="shrink-0 text-right font-medium">× {item.quantity || item.qty || 1}</span>
                      </div>
                    ))}
                    <div className="font-semibold pt-1">
                      Total: <PriceWithCurrencyIcon value={Number(order.total || order.totalCUP || 0)} currency={order.currency || 'CUP'} />
                    </div>
                  </div>

                  {order.trackingNumber && (
                    <p className="text-sm">
                      Seguimiento actual: <b>{order.trackingCarrier || t.carrierNotSpecified}</b>
                      {' · '}{order.trackingNumber}
                    </p>
                  )}

                  {!paid && (
                    <p className="text-sm text-amber-700 dark:text-amber-400">
                      No puedes actualizar el envío hasta que el pago esté confirmado.
                    </p>
                  )}

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-2 sm:col-span-2">
                      <Label>{t.shippingStatus}</Label>
                      <div className="flex flex-wrap gap-2">
                        {availableStatuses.map((statusOption) => (
                          <Button
                            key={statusOption}
                            type="button"
                            size="sm"
                            variant={(form.status || currentStatus) === statusOption ? 'default' : 'outline'}
                            className="min-h-11"
                            disabled={!paid || saving}
                            onClick={async () => {
                              if (!paid || saving) return;
                              setSellerOrderSaving((old) => ({ ...old, [order.id]: true }));
                              setSellerOrderMessage((old) => ({ ...old, [order.id]: null }));
                              try {
                                await api(`/seller/orders/${encodeURIComponent(order.id)}`, {
                                  method: 'PUT',
                                  token,
                                  body: {
                                    status: statusOption,
                                    trackingNumber: form.trackingNumber ?? order.trackingNumber ?? '',
                                    trackingCarrier: form.trackingCarrier ?? order.trackingCarrier ?? '',
                                    notes: form.notes || '',
                                    deliveryPhotos: form.deliveryPhotos || [],
                                  },
                                });
                                const refreshed = await api('/seller/orders', { token });
                                setSellerOrders(Array.isArray(refreshed?.orders) ? refreshed.orders.filter((item) => item && typeof item === 'object') : []);
                                setSellerOrderForms((old) => {
                                  const next = { ...old };
                                  delete next[order.id];
                                  return next;
                                });
                                setSellerOrderMessage((old) => ({
                                  ...old,
                                  [order.id]: { type: 'success', text: t.orderUpdated },
                                }));
                              } catch (error) {
                                setSellerOrderMessage((old) => ({
                                  ...old,
                                  [order.id]: { type: 'error', text: error?.message || t.trackingSaveError },
                                }));
                              } finally {
                                setSellerOrderSaving((old) => ({ ...old, [order.id]: false }));
                              }
                            }}
                          >
                            {{
                              processing: t.markPreparing,
                              shipped: t.markOnWay,
                              delivered: t.markDelivered,
                            }[statusOption] || statusOption}
                          </Button>
                        ))}
                      </div>
                    </div>
                    <div className="space-y-1">
                      <Label>Transportista</Label>
                      <Input
                        className="min-h-12 text-base focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-1"
                        maxLength={50}
                        placeholder="Ej. transportista local"
                        value={form.trackingCarrier ?? order.trackingCarrier ?? ''}
                        disabled={!paid || saving}
                        onChange={(e) => setSellerOrderForms((old) => ({
                          ...old,
                          [order.id]: { ...old[order.id], trackingCarrier: e.target.value }
                        }))}
                      />
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <Label>{t.trackingNumber}</Label>
                      <Input
                        className="min-h-12 text-base focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-1"
                        maxLength={100}
                        placeholder="Código o referencia del envío"
                        value={form.trackingNumber ?? order.trackingNumber ?? ''}
                        disabled={!paid || saving}
                        onChange={(e) => setSellerOrderForms((old) => ({
                          ...old,
                          [order.id]: { ...old[order.id], trackingNumber: e.target.value }
                        }))}
                      />
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <Label>{t.buyerNotes}</Label>
                      <textarea
                        className="min-h-24 w-full rounded-lg border border-input bg-background px-3 py-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-1"
                        maxLength={1000}
                        placeholder="Información sobre la preparación o entrega"
                        value={form.notes ?? ''}
                        disabled={!paid || saving}
                        onChange={(e) => setSellerOrderForms((old) => ({
                          ...old,
                          [order.id]: { ...old[order.id], notes: e.target.value }
                        }))}
                      />
                    </div>
                    <div className="space-y-3 rounded-xl border border-dashed border-border bg-muted/20 p-3 sm:col-span-2 sm:p-4">
                      <Label>{t.deliveryPhotos}</Label>
                      <Input
                        className="min-h-12 cursor-pointer py-2 text-sm focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-1 file:mr-3 file:rounded-md file:border-0 file:bg-muted file:px-3 file:py-2 file:text-sm file:font-semibold"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        multiple
                        disabled={!paid || saving}
                        onChange={async (e) => {
                          const files = Array.from(e.target.files || []).slice(0, 4);
                          if (e.target.files?.length > 4) {
                            toast.error('Selecciona como máximo 4 fotos por actualización.');
                          }
                          try {
                            const converted = await Promise.all(
                              files.map((file) => compressImage(file, 1000, 0.72))
                            );
                            const size = converted.reduce((sum, photo) => sum + photo.length, 0);
                            if (size > 3 * 1024 * 1024) {
                              throw new Error('Las fotos comprimidas superan 3 MB en total. Selecciona menos fotos.');
                            }
                            setSellerOrderForms((old) => ({
                              ...old,
                              [order.id]: { ...old[order.id], deliveryPhotos: converted }
                            }));
                          } catch (error) {
                            toast.error(error?.message || 'No se pudieron procesar las fotos.');
                            e.target.value = '';
                          }
                        }}
                      />
                      <p className="rounded-lg bg-muted/50 p-3 text-sm leading-relaxed text-muted-foreground">
                        Puedes seleccionar hasta 4 fotos por actualización. Se subirán al guardar.
                        Fotos registradas: <span className="font-semibold text-foreground">{photos.length}/12</span>.
                      </p>
                      {(form.deliveryPhotos || []).length > 0 && (
                        <p className="rounded-lg border border-green-600/20 bg-green-50 px-3 py-2 text-sm font-medium text-green-800 dark:bg-green-950/30 dark:text-green-300">{form.deliveryPhotos.length} foto(s) nuevas seleccionadas.</p>
                      )}
                    </div>
                  </div>

                  {message && (
                    <p role="status" aria-live="polite" className={`break-words rounded-lg border p-3 text-sm font-medium ${message.type === 'error' ? 'border-destructive/30 bg-destructive/5 text-destructive' : 'border-green-600/30 bg-green-50 text-green-800 dark:bg-green-950/30 dark:text-green-300'}`}>
                      {message.text}
                    </p>
                  )}

                  <Button
                    className="min-h-12 w-full bg-[#00A86B] px-5 py-3 font-semibold text-white shadow-sm transition-colors hover:bg-[#008F5B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                    disabled={!paid || saving}
                    onClick={async () => {
                      setSellerOrderSaving((old) => ({ ...old, [order.id]: true }));
                      setSellerOrderMessage((old) => ({ ...old, [order.id]: null }));
                      try {
                        const payload = {
                          status: form.status || currentStatus,
                          trackingNumber: form.trackingNumber ?? order.trackingNumber ?? '',
                          trackingCarrier: form.trackingCarrier ?? order.trackingCarrier ?? '',
                          notes: form.notes || '',
                          deliveryPhotos: form.deliveryPhotos || [],
                        };
                        await api(`/seller/orders/${encodeURIComponent(order.id)}`, {
                          method: 'PUT',
                          token,
                          body: payload,
                        });
                        const result = await api('/seller/orders', { token });
                        setSellerOrders(Array.isArray(result?.orders) ? result.orders.filter((order) => order && typeof order === 'object') : []);
                        setSellerOrderForms((old) => {
                          const next = { ...old };
                          delete next[order.id];
                          return next;
                        });
                        setSellerOrderMessage((old) => ({
                          ...old,
                          [order.id]: { type: 'success', text: 'Seguimiento guardado correctamente.' }
                        }));
                      } catch (error) {
                        setSellerOrderMessage((old) => ({
                          ...old,
                          [order.id]: { type: 'error', text: error?.message || t.trackingSaveError }
                        }));
                      } finally {
                        setSellerOrderSaving((old) => ({ ...old, [order.id]: false }));
                      }
                    }}
                  >
                    {saving ? t.saving : t.saveTracking}
                  </Button>

                  <div className="space-y-2">
                      {order.sellerDeliveryConfirmation?.confirmedAt ? (
                        <p className="text-sm font-medium text-green-700">
                          {t.deliveryConfirmSuccess}
                        </p>
                      ) : (
                        <Button
                          type="button"
                          variant="outline"
                          className="min-h-12 w-full border-green-700 px-4 py-3 font-semibold text-green-800 transition-colors hover:bg-green-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-2 dark:text-green-300 dark:hover:bg-green-950/30 sm:w-auto"
                          disabled={!paid || saving || !order.publicInvoiceId}
                          onClick={async () => {
                            setSellerOrderSaving((old) => ({ ...old, [order.id]: true }));
                            setSellerOrderMessage((old) => ({ ...old, [order.id]: null }));
                            try {
                              await api(`/seller/orders/${encodeURIComponent(order.id)}/confirm-delivery`, {
                                method: 'POST',
                                token,
                                body: { publicInvoiceId: order.publicInvoiceId },
                              });
                              const result = await api('/seller/orders', { token });
                              setSellerOrders(
                                Array.isArray(result?.orders)
                                  ? result.orders.filter((item) => item && typeof item === 'object')
                                  : []
                              );
                              setSellerOrderMessage((old) => ({
                                ...old,
                                [order.id]: { type: 'success', text: t.deliveryConfirmSuccess },
                              }));
                            } catch (error) {
                              setSellerOrderMessage((old) => ({
                                ...old,
                                [order.id]: {
                                  type: 'error',
                                  text: error?.message || t.deliveryConfirmError,
                                },
                              }));
                            } finally {
                              setSellerOrderSaving((old) => ({ ...old, [order.id]: false }));
                            }
                          }}
                        >
                          {saving ? t.saving : t.confirmDelivery}
                        </Button>
                      )}
                  </div>

                  {photos.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-sm font-semibold">{t.registeredPhotos}</h4>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {photos.map((photo, index) => (
                          <a key={`${photo}-${index}`} href={photo} target="_blank" rel="noreferrer" className="block rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-2">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={photo} alt={`${t.deliveryPhotoAlt} ${index + 1}`}
                              className="h-24 w-full rounded-md border object-cover" loading="lazy" />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}

                  {history.length > 0 && (
                    <details className="rounded-lg border border-border/80 p-3">
                      <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700">{t.shippingHistory}</summary>
                      <div className="mt-2 space-y-2">
                        {history.map((entry, index) => (
                          <div key={`${entry.at || index}-${index}`} className="border-l-2 pl-3 py-1 text-sm">
                            <div className="font-medium">
                              {getOrderStatusLabel(entry.status || 'processing')}
                              {entry.at ? ` · ${new Date(entry.at).toLocaleString()}` : ''}
                            </div>
                            {entry.notes && <p className="text-muted-foreground">{entry.notes}</p>}
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>
      )}

    </section>
  );
};


const AffiliateAdminPanel = () => {
  const [rates, setRates] = useState({ marketplaceBps: 200, advertisingBps: 1000, brandCampaignBps: 1000 });
  const [features, setFeatures] = useState({ affiliatesEnabled: true, advertisingEnabled: true, brandCampaignsEnabled: true });
  const [review, setReview] = useState({ affiliateProfiles: [], commissions: [], payouts: [] });
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  const request = useCallback(async (path, options = {}) => {
    const token = typeof window !== 'undefined' ? window.localStorage.getItem('ubik2_token') || '' : '';
    const response = await fetch('/api/' + path, {
      method: options.method || 'GET',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: options.body ? JSON.stringify(options.body) : undefined,
      cache: 'no-store',
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'No se pudo completar la operación.');
    return data;
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [settings, queues] = await Promise.all([
        request('admin/monetization/settings'),
        request('admin/monetization/review'),
      ]);
      setRates(settings.rates || { marketplaceBps: 200, advertisingBps: 1000, brandCampaignBps: 1000 });
      setFeatures({ affiliatesEnabled: true, advertisingEnabled: true, brandCampaignsEnabled: true, ...(settings.features || {}) });
      setReview({
        affiliateProfiles: queues.affiliateProfiles || [],
        commissions: queues.commissions || [],
        payouts: queues.payouts || [],
      });
      setMessage('');
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }, [request]);

  useEffect(() => { refresh(); }, [refresh]);

  const saveRates = async () => {
    setSaving(true);
    try {
      const result = await request('admin/monetization/settings', {
        method: 'PUT',
        body: { rates },
      });
      setRates(result.rates);
      setMessage('Porcentajes guardados. Las nuevas comisiones utilizarán estas tasas.');
    } catch (error) {
      setMessage(error.message);
    } finally {
      setSaving(false);
    }
  };

  const saveFeatures = async (nextFeatures) => {
    setSaving(true);
    setFeatures(nextFeatures);
    try {
      const result = await request('admin/monetization/settings', { method: 'PUT', body: { features: nextFeatures } });
      setFeatures({ affiliatesEnabled: true, advertisingEnabled: true, brandCampaignsEnabled: true, ...(result.features || nextFeatures) });
      setMessage('Controles de monetización guardados. Los datos y saldos existentes se conservan.');
    } catch (error) {
      setMessage(error.message);
      await refresh();
    } finally { setSaving(false); }
  };

  const reviewItem = async (kind, id, status) => {
    try {
      await request('admin/monetization/' + kind + '/' + encodeURIComponent(id), {
        method: 'PUT',
        body: { status },
      });
      setMessage('Cambio guardado correctamente.');
      await refresh();
    } catch (error) {
      setMessage(error.message);
    }
  };

  const pct = (value) => (Number(value || 0) / 100).toFixed(2);
  const setPct = (field, value) => setRates((old) => ({ ...old, [field]: Math.round(Number(value || 0) * 100) }));

  return (
    <div className="space-y-5">
      <Card>
        <CardContent className="p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold">Configuración de comisiones</h2>
              <p className="text-sm text-muted-foreground">Los porcentajes se guardan en la configuración central del programa y se aplican a las nuevas comisiones.</p>
            </div>
            <Button type="button" variant="outline" onClick={refresh} disabled={loading}>Actualizar</Button>
          </div>
          <div className="rounded-xl border border-border p-3 space-y-3">
            <div><h3 className="font-semibold">Activar o desactivar modalidades</h3><p className="text-xs text-muted-foreground">Desactivar bloquea nuevas altas, campañas y comisiones futuras. No borra perfiles, registros ni saldos ya generados.</p></div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                ['affiliatesEnabled', 'Programa de afiliados'],
                ['advertisingEnabled', 'Publicidad contratada'],
                ['brandCampaignsEnabled', 'Campañas de marcas'],
              ].map(([key, label]) => <label key={key} className="flex items-center gap-2 rounded-lg border border-border p-3 text-sm cursor-pointer">
                <input type="checkbox" className="h-5 w-5" checked={!!features[key]} disabled={saving || loading} onChange={(e) => saveFeatures({ ...features, [key]: e.target.checked })}/>
                <span>{label}<strong className="block">{features[key] ? 'Activa' : 'Desactivada'}</strong></span>
              </label>)}
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div><Label>Marketplace (%)</Label><Input type="number" min="0" max="30" step="0.01" value={pct(rates.marketplaceBps)} onChange={(e) => setPct('marketplaceBps', e.target.value)} /></div>
            <div><Label>Publicidad contratada (%)</Label><Input type="number" min="0" max="30" step="0.01" value={pct(rates.advertisingBps)} onChange={(e) => setPct('advertisingBps', e.target.value)} /></div>
            <div><Label>Campañas de marcas (%)</Label><Input type="number" min="0" max="30" step="0.01" value={pct(rates.brandCampaignBps)} onChange={(e) => setPct('brandCampaignBps', e.target.value)} /></div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" onClick={saveRates} disabled={saving || loading}>{saving ? 'Guardando…' : 'Guardar porcentajes'}</Button>
            <span className="text-xs text-muted-foreground">Límite permitido por el servidor: 0–30% por categoría.</span>
          </div>
          {message && <p role="status" className="rounded-md border border-border bg-muted/40 p-3 text-sm">{message}</p>}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {[
          ['Afiliados registrados', review.affiliateProfiles.length],
          ['Comisiones por revisar', review.commissions.length],
          ['Retiros en revisión', review.payouts.filter((item) => item.status === 'pending_review').length],
        ].map(([label, value]) => <Card key={label}><CardContent className="p-4"><p className="text-xs text-muted-foreground">{label}</p><p className="text-2xl font-bold">{value}</p></CardContent></Card>)}
      </div>

      <Card>
        <CardContent className="p-4 space-y-3">
          <h2 className="text-lg font-bold">Afiliados registrados</h2>
          {review.affiliateProfiles.length === 0 ? <p className="text-sm text-muted-foreground">No hay perfiles de afiliados registrados.</p> :
            review.affiliateProfiles.map((affiliate) => <div key={affiliate.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3">
              <div><p className="font-semibold">{affiliate.name || affiliate.email || affiliate.userId}</p><p className="text-xs text-muted-foreground">{affiliate.email || affiliate.userId} · Alta: {affiliate.createdAt ? new Date(affiliate.createdAt).toLocaleDateString() : '—'}</p></div>
              <Badge variant={affiliate.status === 'active' ? 'default' : 'secondary'}>{affiliate.status || 'sin estado'}</Badge>
            </div>)}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-4 space-y-3">
          <h2 className="text-lg font-bold">Comisiones pendientes de revisión</h2>
          {review.commissions.length === 0 ? <p className="text-sm text-muted-foreground">No hay comisiones pendientes.</p> :
            review.commissions.map((commission) => <div key={commission.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-border p-3">
              <div className="min-w-0"><p className="font-semibold">{commission.amount} {commission.currency} · {commission.sourceType || 'marketplace'}</p><p className="text-xs text-muted-foreground break-all">Afiliado: {commission.userId} · Base: {commission.baseAmount} · Tasa: {pct(commission.commissionRateBps)}%</p></div>
              <div className="flex gap-2"><Button size="sm" onClick={() => reviewItem('commissions', commission.id, 'approved')}>Aprobar</Button><Button size="sm" variant="outline" className="text-destructive" onClick={() => reviewItem('commissions', commission.id, 'rejected')}>Rechazar</Button></div>
            </div>)}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-4 space-y-3">
          <div><h2 className="text-lg font-bold">Solicitudes de retiro</h2><p className="text-xs text-muted-foreground">La aprobación administrativa no realiza una transferencia. Los retiros siguen bloqueados por configuración de producción hasta una habilitación independiente.</p></div>
          {review.payouts.length === 0 ? <p className="text-sm text-muted-foreground">No hay retiros pendientes.</p> :
            review.payouts.map((payout) => <div key={payout.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-border p-3">
              <div className="min-w-0"><p className="font-semibold">{payout.amount} {payout.currency}</p><p className="text-xs text-muted-foreground break-all">Afiliado: {payout.userId} · Método: {payout.method || '—'} · Estado: {payout.status}</p><p className="text-xs text-muted-foreground break-all">Destino: {payout.destination || '—'}</p></div>
              <div className="flex flex-wrap gap-2">
                {payout.status === 'pending_review' && <><Button size="sm" onClick={() => reviewItem('payouts', payout.id, 'approved')}>Aprobar solicitud</Button><Button size="sm" variant="outline" className="text-destructive" onClick={() => reviewItem('payouts', payout.id, 'rejected')}>Rechazar</Button></>}
                {payout.status === 'approved' && <Button size="sm" variant="outline" onClick={() => reviewItem('payouts', payout.id, 'paid')}>Marcar pagado</Button>}
              </div>
            </div>)}
        </CardContent>
      </Card>
    </div>
  );
};

// ============ ADMIN ============
const AdminDashboard = ({ t, data, settings, setSettings, onApprove, onReject, onUpdateOrder, onUpdateUser, onDeleteUser, onUpdateBusiness, onDeleteBusiness, onDeleteProduct, onResolveReport, onSaveSettings, savingSettings, tab, setTab, onRefresh, compressLogo, businessTypes, onApproveCryptoInvoice, onRejectCryptoInvoice, rejectCryptoInvoiceId, setRejectCryptoInvoiceId, rejectCryptoReason, setRejectCryptoReason, getOrderStatusLabel, onReviewCarrier, onRevokeSmsGatewayDevice }) => {
  const [editBiz, setEditBiz] = useState(null);
  const payments = Array.isArray(data?.payments) ? data.payments.filter(Boolean) : [];
  const users = Array.isArray(data?.users) ? data.users.filter(Boolean) : [];
  const products = Array.isArray(data?.products) ? data.products.filter(Boolean) : [];
  const orders = Array.isArray(data?.orders) ? data.orders.filter(Boolean) : [];
  const stats = data?.stats ?? null;
  const reports = Array.isArray(data?.reports) ? data.reports.filter(Boolean) : [];
  const pending = payments.filter((p) => p?.status === 'pending');
  const pendingReports = reports.filter((r) => r?.status === 'pending');
  const cryptoInvoices = Array.isArray(data?.cryptoInvoices) ? data.cryptoInvoices.filter(Boolean) : [];
  const transfermovilEvents = Array.isArray(data?.transfermovilEvents) ? data.transfermovilEvents.filter(Boolean) : [];
  const carriers = Array.isArray(data?.carriers) ? data.carriers.filter(Boolean) : [];
  const smsGatewayDevices = Array.isArray(data?.smsGatewayDevices) ? data.smsGatewayDevices.filter(Boolean) : [];
  const pendingCarriers = carriers.filter((c) => c.status === 'pending');
  const transfermovilPending = transfermovilEvents.filter((event) =>
    ['pending_review', 'matching_reference', 'paid_reconciliation_error'].includes(event?.status)
  ).length;
  const cryptoPending = cryptoInvoices.filter((i) => i.status === 'submitted' || i.status === 'pending').length;
  return (
    <section className="container mx-auto px-4 py-8">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-3xl font-extrabold flex items-center gap-2"><Crown className="h-7 w-7 text-amber-500" /> Administración</h1>
          <p className="text-muted-foreground">Gestiona usuarios, productos, pagos y reportes.</p>
        </div>
        <Button variant="outline" onClick={onRefresh}>Actualizar</Button>
      </div>
      {stats && (
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-3 mb-6">
          {[
            { l: 'Productos', v: stats.products },
            { l: 'Negocios', v: stats.businesses },
            { l: 'Usuarios', v: stats.users },
            { l: 'Pagos pend.', v: stats.pendingPayments, hl: stats.pendingPayments > 0 },
            { l: 'Pagos OK', v: stats.approvedPayments },
            { l: 'Reportes pend.', v: pendingReports.length, hl: pendingReports.length > 0 },
          ].map((s, i) => (
            <Card key={i} className={s.hl ? 'border-amber-500 bg-amber-50' : ''}>
              <CardContent className="p-4">
                <div className="text-xs text-muted-foreground">{s.l}</div>
                <div className="text-2xl font-bold mt-1">{s.v}</div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="flex h-auto flex-wrap gap-1">
          <TabsTrigger value="overview">Resumen</TabsTrigger>
          <TabsTrigger value="payments">Pagos {pending.length > 0 && <Badge className="ml-2 bg-amber-500 text-black border-0">{pending.length}</Badge>}</TabsTrigger>
          <TabsTrigger value="crypto-invoices">Crypto Invoices {cryptoPending > 0 && <Badge className="ml-2 bg-blue-500 text-white border-0">{cryptoPending}</Badge>}</TabsTrigger>
          <TabsTrigger value="transfermovil">
            Transfermóvil {transfermovilPending > 0 && <Badge className="ml-2 bg-amber-500 text-black border-0">{transfermovilPending}</Badge>}
          </TabsTrigger>
          <TabsTrigger value="orders">Pedidos ({orders.length})</TabsTrigger>
          <TabsTrigger value="reports">Reportes {pendingReports.length > 0 && <Badge className="ml-2 bg-red-500 text-white border-0">{pendingReports.length}</Badge>}</TabsTrigger>
          <TabsTrigger value="users">Usuarios</TabsTrigger>
          <TabsTrigger value="products">Productos</TabsTrigger>
          <TabsTrigger value="settings">Configuración</TabsTrigger>
          <TabsTrigger value="sms-gateway">Gateway SMS ({smsGatewayDevices.length})</TabsTrigger>
          <TabsTrigger value="affiliates">Afiliados</TabsTrigger>
          <TabsTrigger value="carriers">Transportistas {pendingCarriers.length > 0 && <Badge className="ml-2 bg-amber-500 text-black border-0">{pendingCarriers.length}</Badge>}</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="mt-4 space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            {[
              { label: 'Productos', value: stats?.products ?? products.length, tab: 'products', icon: Store },
              { label: 'Negocios', value: stats?.businesses ?? '—', tab: 'users', icon: LayoutDashboard },
              { label: 'Usuarios', value: stats?.users ?? users.length, tab: 'users', icon: ShieldCheck },
              { label: 'Pagos pendientes', value: pending.length, tab: 'payments', icon: CreditCard },
              { label: 'Facturas cripto pendientes', value: cryptoPending, tab: 'crypto-invoices', icon: Wallet },
              { label: 'Transfermóvil por revisar', value: transfermovilPending, tab: 'transfermovil', icon: CheckCircle },
              { label: 'Pedidos', value: orders.length, tab: 'orders', icon: ShoppingBag },
              { label: 'Reportes pendientes', value: pendingReports.length, tab: 'reports', icon: AlertCircle },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => setTab(item.tab)}
                  className="min-h-24 rounded-xl border border-border bg-card p-4 text-left transition-colors hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <span className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {item.label}
                  </span>
                  <span className="mt-2 block text-2xl font-bold">{item.value}</span>
                  <span className="mt-1 block text-xs text-primary">Abrir sección →</span>
                </button>
              );
            })}
          </div>
        </TabsContent>

        <TabsContent value="payments" className="mt-4 space-y-3">
          {payments.length === 0 ? <p className="text-muted-foreground text-center py-12">No hay pagos.</p> : payments.map((p) => (
            <Card key={p.id}>
              <CardContent className="p-4 flex flex-col md:flex-row gap-3 md:items-center">
                <div className="flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{p.business?.name || '—'}</span>
                    <span className="text-xs text-muted-foreground">{p.user?.email}</span>
                    <Badge variant={p.status === 'pending' ? 'default' : p.status === 'approved' ? 'secondary' : 'destructive'}>{p.status}</Badge>
                  </div>
                  <div className="text-xs text-muted-foreground mt-1">{p.plan} · {p.paymentMethod?.toUpperCase()} · ${p.amount} · ref: {p.reference || 's/ref'}</div>
                  {p.screenshot && (
                    <a
                      href={p.screenshot}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Click para ver comprobante completo"
                      className="inline-block mt-2 rounded-md overflow-hidden border border-border transition-all hover:ring-2 hover:ring-[#1565C0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-2"
                    >
                      <img
                        src={p.screenshot}
                        alt="Comprobante de pago"
                        loading="lazy"
                        decoding="async"
                        className="max-h-24 cursor-zoom-in"
                      />
                    </a>
                  )}
                </div>
                {p.status === 'pending' && (
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => onApprove(p.id)} className="min-h-11 px-4 bg-green-500 hover:bg-green-600 text-white"><Check className="h-4 w-4 mr-1" /> Aprobar</Button>
                    <Button size="sm" variant="outline" onClick={() => onReject(p.id)} className="min-h-11 px-4 text-destructive border-destructive/40">Rechazar</Button>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </TabsContent>

        <TabsContent value="crypto-invoices" className="mt-4 space-y-3">
          {cryptoInvoices.length === 0 ? <p className="text-muted-foreground text-center py-12">No hay facturas crypto.</p> : cryptoInvoices.map((inv) => (
            <Card key={inv.id}>
              <CardContent className="p-4 flex flex-col md:flex-row gap-3 md:items-center">
                <div className="flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{inv.business?.name || '—'}</span>
                    <span className="text-xs text-muted-foreground">{inv.buyer?.email}</span>
                    <Badge variant={
                      inv.status === 'pending' ? 'default' :
                      inv.status === 'submitted' ? 'outline' :
                      inv.status === 'approved' ? 'secondary' :
                      inv.status === 'rejected' ? 'destructive' : 'default'
                    }>{inv.status}</Badge>
                  </div>
                  <div className="text-xs text-muted-foreground mt-1">
                    {inv.currency} {inv.network} · {Number(inv.expectedAmount).toLocaleString('es-ES', {minimumFractionDigits: 2, maximumFractionDigits: 4})} {inv.currency} · {inv.txHash ? inv.txHash.slice(0, 16) + '...' : 'sin hash'}
                  </div>
                  {inv.txHash && (
                    <a
                      href={({TRC20: `https://tronscan.org/#/transaction/${inv.txHash}`, ERC20: `https://etherscan.io/tx/${inv.txHash}`, POLYGON: `https://polygonscan.com/tx/${inv.txHash}`, BASE: `https://basescan.org/tx/${inv.txHash}`, ARBITRUM: `https://arbiscan.io/tx/${inv.txHash}`, BEP20: `https://bscscan.com/tx/${inv.txHash}`}[inv.network] || `https://etherscan.io/tx/${inv.txHash}`)}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Ver en explorer"
                      className="inline-block mt-2 rounded-sm py-2 text-sm text-blue-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-700 focus-visible:ring-offset-2"
                    >
                      Ver transacción en explorer
                    </a>
                  )}
                </div>
                {(inv.status === 'pending' || inv.status === 'submitted') && (
                  <div className="flex gap-2 flex-wrap">
                    {inv.status === 'submitted' && (
                      <Button size="sm" onClick={() => onApproveCryptoInvoice(inv.id)} className="min-h-11 px-4 bg-green-500 hover:bg-green-600 text-white">
                        <Check className="h-4 w-4 mr-1" /> Aprobar
                      </Button>
                    )}
                    {inv.status === 'submitted' && (
                      <Button size="sm" variant="outline" onClick={() => { setRejectCryptoInvoiceId(inv.id); setRejectCryptoReason(''); }} className="text-destructive border-destructive/40">
                        Rechazar
                      </Button>
                    )}
                    {inv.status === 'pending' && (
                      <Button size="sm" variant="outline" onClick={() => { setRejectCryptoInvoiceId(inv.id); setRejectCryptoReason(''); }} className="text-destructive border-destructive/40">
                        Rechazar (expirada)
                      </Button>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}

          {rejectCryptoInvoiceId && (
            <AlertDialog open onOpenChange={(open) => { if (!open) { setRejectCryptoInvoiceId(null); setRejectCryptoReason(''); } }}>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Rechazar factura crypto</AlertDialogTitle>
                  <AlertDialogDescription>
                    Ingresa el motivo del rechazo. El stock del pedido será restaurado.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <Textarea
                  value={rejectCryptoReason}
                  onChange={(e) => setRejectCryptoReason(e.target.value)}
                  placeholder="Motivo (ej: hash no encontrado, importe incorrecto, red errónea)"
                  rows={3}
                  className="mb-4"
                />
                <AlertDialogAction onClick={onRejectCryptoInvoice}>Rechazar</AlertDialogAction>
                <AlertDialogCancel onClick={() => { setRejectCryptoInvoiceId(null); setRejectCryptoReason(''); }}>Cancelar</AlertDialogCancel>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </TabsContent>

        <TabsContent value="transfermovil" className="mt-4 space-y-3">
          <div className="rounded-md border p-3 text-sm">
            <p className="font-semibold">Revisión manual de SMS</p>
            <p className="text-muted-foreground">
              Recibir un mensaje no confirma el pago. Comprueba el importe,
              el destinatario y la referencia antes de gestionar cualquier pedido.
            </p>
          </div>
          {transfermovilEvents.length === 0 ? (
            <p className="text-muted-foreground text-center py-12">
              No hay SMS registrados para revisar.
            </p>
          ) : transfermovilEvents.map((event) => (
            <Card key={event._id}>
              <CardContent className="p-4 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={event.status === 'pending_review' ? 'default' : 'secondary'}>
                    {event.status || 'sin estado'}
                  </Badge>
                  <span className="text-xs text-muted-foreground">
                    Recibido: {event.receivedAt ? new Date(event.receivedAt).toLocaleString('es-ES') : 'fecha no disponible'}
                  </span>
                </div>
                <p className="text-sm">
                  <span className="font-semibold">Remitente:</span> {event.sender || 'No indicado'}
                </p>
                <div className="rounded-md bg-muted p-3 text-sm whitespace-pre-wrap break-words">
                  {event.smsText || 'Mensaje vacío'}
                </div>
                {event.matchedOrderId && (
                  <p className="text-sm">
                    <span className="font-semibold">Pedido relacionado:</span> {event.matchedOrderId}
                  </p>
                )}
                {event.reviewNotes && (
                  <p className="text-sm text-muted-foreground">
                    <span className="font-semibold">Notas:</span> {event.reviewNotes}
                  </p>
                )}
              </CardContent>
            </Card>
          ))}
        </TabsContent>

        <TabsContent value="orders" className="mt-4 space-y-3">
          {orders.length === 0 ? (
            <p className="text-muted-foreground text-center py-12">Todavía no hay pedidos.</p>
          ) : orders.map((order) => (
            <Card key={order.id} className="border-border/80 shadow-sm">
              <CardContent className="p-4 sm:p-5 space-y-4">
                <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
                  <div>
                    <h3 className="text-base sm:text-lg font-bold tracking-tight break-all">Pedido #{String(order.id || '').slice(-12)}</h3>
                    <p className="text-sm text-muted-foreground">
                      {order.createdAt ? new Date(order.createdAt).toLocaleString('es-ES') : 'Fecha no disponible'}
                    </p>
                    <p className="mt-2 text-sm font-medium break-words">Comprador: {order.shipping?.name || order.buyerName || '—'}</p>
                    <p className="text-sm break-all">Correo: {order.buyerEmail || order.shipping?.email || '—'}</p>
                    <p className="text-sm break-words">Teléfono: {order.shipping?.phone || '—'}</p>
                  </div>
                  <div className="rounded-xl border bg-muted/30 p-3 space-y-2 md:min-w-52 md:text-right">
                    <Badge>{typeof getOrderStatusLabel === 'function' ? getOrderStatusLabel(order.status || 'pending_payment') : (order.status || 'Pendiente')}</Badge>
                    <p className="text-xl font-bold tracking-tight tabular-nums">
                      {order.currency || 'USD'} {Number(order.total ?? order.subtotal ?? 0).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {(['processing', 'shipped', 'delivered'].includes(order.shippingStatus || order.status) ? [] : ['processing']).map((status) => (
                        <Button key={status} size="sm" disabled={(order.paymentStatus || order.status) !== 'paid' && order.status !== 'paid'} onClick={() => onUpdateOrder(order, status)}>{t.markPreparing}</Button>
                      ))}
                      {((order.shippingStatus || order.status) !== 'shipped' && (order.shippingStatus || order.status) !== 'delivered' && order.status !== 'cancelled') && (
                        <Button size="sm" variant="outline" disabled={(order.paymentStatus || order.status) !== 'paid' && order.status !== 'paid'} onClick={() => onUpdateOrder(order, 'shipped')}>{t.markOnWay}</Button>
                      )}
                      {(order.shippingStatus || order.status) !== 'delivered' && order.status !== 'cancelled' && (
                        <Button size="sm" variant="outline" disabled={(order.paymentStatus || order.status) !== 'paid' && order.status !== 'paid'} onClick={() => onUpdateOrder(order, 'delivered')}>{t.markDelivered}</Button>
                      )}
                      {!['cancelled', 'delivered'].includes(order.shippingStatus || order.status) && (
                        <Button size="sm" variant="destructive" onClick={() => onUpdateOrder(order, 'cancelled')}>{t.cancelOrder}</Button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border p-3 sm:p-4">
                  <h4 className="font-semibold mb-1">Dirección de entrega</h4>
                  <p className="text-sm leading-6 break-words">{order.shipping?.address || 'No especificada'}</p>
                  {order.shipping?.notes && <p className="text-sm text-muted-foreground mt-1">Indicaciones: {order.shipping.notes}</p>}
                </div>

                <div>
                  <h4 className="font-semibold mb-2">Productos comprados</h4>
                  {(Array.isArray(order.items) ? order.items.filter(Boolean) : []).length === 0 ? (
                    <p className="text-sm text-muted-foreground">El pedido no contiene artículos visibles.</p>
                  ) : (
                    <div className="space-y-2">
                      {(Array.isArray(order.items) ? order.items.filter(Boolean) : []).map((item, index) => (
                        <div key={item.productId || index} className="flex flex-col gap-1 border-b pb-3 text-sm sm:flex-row sm:justify-between sm:gap-3">
                          <span>{item.productName || 'Producto'} × {Number(item.quantity || 0)}</span>
                          <span className="font-medium">
                            {order.currency || item.currency || 'USD'} {Number(item.lineTotal ?? (Number(item.unitPrice || 0) * Number(item.quantity || 0))).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {(order.trackingNumber || order.trackingCarrier) && (
                  <p className="text-sm">
                    {t.trackingLabel}: {order.trackingCarrier || t.carrierNotSpecified} · {order.trackingNumber || t.numberPending}
                  </p>
                )}
                {order.adminNotes && <p className="text-sm text-muted-foreground">Notas: {order.adminNotes}</p>}
              </CardContent>
            </Card>
          ))}
        </TabsContent>

        <TabsContent value="reports" className="mt-4 space-y-3">
          {reports.length === 0 ? <p className="text-muted-foreground text-center py-12">Sin reportes.</p> : reports.map((r) => (
            <Card key={r.id}>
              <CardContent className="p-4 flex flex-col md:flex-row gap-3 md:items-center">
                <div className="flex-1">
                  <div className="font-semibold">{r.reason}</div>
                  <div className="text-xs text-muted-foreground">{r.details}</div>
                  <div className="text-[10px] text-muted-foreground mt-1">
                    {r.productId ? `Producto: ${r.productId}` : `Negocio: ${r.businessId}`} · {new Date(r.createdAt).toLocaleString('es-ES')}
                  </div>
                </div>
                <Badge variant={r.status === 'pending' ? 'default' : 'secondary'}>{r.status}</Badge>
                {r.status === 'pending' && (
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => onResolveReport(r.id, 'resolved')} aria-label="Marcar reporte como resuelto" className="min-h-11 min-w-11 bg-green-500 text-white"><Check className="h-4 w-4" /></Button>
                    <Button size="sm" variant="outline" onClick={() => onResolveReport(r.id, 'dismissed')} className="min-h-11 px-4">Descartar</Button>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </TabsContent>

        <TabsContent value="users" className="mt-4 space-y-3">
          {users.map((u) => (
            <Card key={u.id}>
              <CardContent className="p-3 sm:p-4 flex flex-col md:flex-row gap-3 md:items-center">
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-sm sm:text-base break-all flex items-center gap-2 flex-wrap">
                    {u.email}
                    {u.role === 'admin' && <Badge className="bg-amber-500 text-black border-0">admin</Badge>}
                    {u.accountType === 'buyer' && <Badge variant="outline">comprador</Badge>}
                    {u.suspended && <Badge variant="destructive">suspendido</Badge>}
                  </div>
                  <div className="text-sm text-muted-foreground break-words [overflow-wrap:anywhere]">
                    {u.business ? (
                      <div className="space-y-1">
                        <div>🏪 {u.business.name || 'Negocio sin nombre'} · {u.business.location || u.business.address || 'Ubicación no indicada'}</div>
                        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
                          <span>Impuesto: <b>{Number(u.business.taxPercent || 0)}%</b></span>
                          <span>Ventas: <b>{u.business.sellingApproved === true ? 'Autorizadas' : 'No autorizadas'}</b></span>
                          <span>Verificación: <b>{u.business.verified === true ? 'Verificado' : 'Pendiente'}</b></span>
                          <span>Entregas: <b>{u.business.deliveryEnabled === true ? 'Habilitadas' : 'Deshabilitadas'}</b></span>
                        </div>
                      </div>
                    ) : '🛍️ Sin negocio'} · Plan: <b>{u.plan}</b> · {u.name || '—'}
                    {u.business && (
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        {u.business.verified ? (
                          <Badge className="bg-green-600 text-white border-0">Verificado</Badge>
                        ) : (
                          <Badge variant="outline" className="border-amber-500 text-amber-600">Pendiente de verificación</Badge>
                        )}
                        {u.business.verified && u.business.verifiedAt && (
                          <span className="text-[10px] text-muted-foreground">
                            Verificado el {new Date(u.business.verifiedAt).toLocaleString('es-ES')}
                          </span>
                        )}
                      </div>
                    )}

                  </div>
                </div>
                <div className="flex flex-col sm:flex-row gap-2 flex-wrap w-full md:w-auto">
                  <Select value={u.plan} onValueChange={(v) => onUpdateUser(u.id, { plan: v })}>
                    <SelectTrigger className="min-h-11 w-full sm:w-28"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="free">Free</SelectItem>
                      <SelectItem value="basico">Básico</SelectItem>
                      <SelectItem value="premium">Premium</SelectItem>
                    </SelectContent>
                  </Select>
                  {u.business && (
                    <Button size="sm" variant="outline" onClick={() => setEditBiz(u.business)}>
                      <Pencil className="h-3 w-3 mr-1" /> Consultar / editar negocio
                    </Button>
                  )}
                  <Button size="sm" variant="outline" onClick={() => onUpdateUser(u.id, { suspended: !u.suspended })}>
                    {u.suspended ? 'Reactivar' : 'Suspender'}
                  </Button>
                  {u.business && (
                    <Button size="sm" variant="outline" onClick={() => onDeleteBusiness(u.business.id, u.business.name)} className="text-orange-600 border-orange-500/40">
                      <Trash2 className="h-3 w-3 mr-1" /> Negocio
                    </Button>
                  )}
                  {u.role !== 'admin' && (
                    <Button size="sm" variant="outline" onClick={() => onDeleteUser(u.id, u.email)} className="text-destructive border-destructive/40">
                      <Trash2 className="h-3 w-3 mr-1" /> Usuario
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
          <BusinessEditDialog biz={editBiz} onClose={() => setEditBiz(null)} onSave={async (id, patch) => { const saved = await onUpdateBusiness(id, patch); if (saved) setEditBiz(null); return saved; }} compressLogo={compressLogo} businessTypes={businessTypes} />
        </TabsContent>

        <TabsContent value="products" className="mt-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {products.map((p) => (
              <Card key={p.id} className="overflow-hidden">
                <div className="aspect-[4/3] sm:aspect-video bg-muted flex items-center justify-center">
                  {p.image && <img src={p.image} alt={p.name} className="w-full h-full object-cover" />}
                </div>
                <CardContent className="p-3">
                  <div className="font-semibold text-sm sm:text-base whitespace-normal break-words">{p.name}</div>
                  <div className="text-sm text-muted-foreground whitespace-normal break-words [overflow-wrap:anywhere]">{p.business?.name} · <PriceWithCurrencyIcon value={p.price} currency={p.currency} /></div>
                  <Button size="sm" variant="outline" onClick={() => onDeleteProduct(p.id)} className="mt-3 min-h-11 w-full text-destructive border-destructive/40">
                    <Trash2 className="h-3 w-3 mr-1" /> Eliminar
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="sms-gateway" className="mt-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold">Dispositivos SMS Gateway</h2>
              <p className="text-sm text-muted-foreground">
                Móviles vinculados a los negocios para recibir SMS de Transfermóvil y EnZona.
              </p>
            </div>
            <Button size="sm" variant="outline" className="min-h-11 w-full sm:w-auto" onClick={onRefresh}>
              Actualizar dispositivos
            </Button>
          </div>

          {smsGatewayDevices.length === 0 ? (
            <Card>
              <CardContent className="p-6 text-center text-muted-foreground">
                No hay dispositivos SMS Gateway registrados.
              </CardContent>
            </Card>
          ) : smsGatewayDevices.map((device) => (
            <Card key={device.id} className="overflow-hidden">
              <CardContent className="p-3 sm:p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold break-words">
                    {device.deviceName || 'Móvil sin nombre'}
                  </div>
                  <Badge variant={device.status === 'active' ? 'default' : 'secondary'}>
                    {device.status === 'active' ? 'Activo' : device.status === 'revoked' ? 'Revocado' : device.status || 'Sin estado'}
                  </Badge>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm [&>div]:min-w-0 [&>div]:break-words [&>div]:[overflow-wrap:anywhere]">
                  <div><span className="text-muted-foreground">Negocio:</span> {device.business?.name || device.businessId || '—'}</div>
                  <div><span className="text-muted-foreground">Correo:</span> {device.owner?.email || '—'}</div>
                  <div><span className="text-muted-foreground">Proveedores:</span> {Array.isArray(device.enabledProviders) && device.enabledProviders.length ? device.enabledProviders.join(', ') : '—'}</div>
                  <div><span className="text-muted-foreground">Activado:</span> {device.activatedAt ? new Date(device.activatedAt).toLocaleString() : '—'}</div>
                  <div><span className="text-muted-foreground">Última conexión:</span> {device.lastSeenAt ? new Date(device.lastSeenAt).toLocaleString() : 'Nunca'}</div>
                  {device.revokedAt && <div><span className="text-muted-foreground">Revocado:</span> {new Date(device.revokedAt).toLocaleString()}</div>}
                </div>
                {device.status === 'active' && (
                  <div className="border-t border-border pt-3">
                    <Button
                      size="sm"
                      variant="outline"
                      className="min-h-11 w-full sm:w-auto text-destructive border-destructive/40"
                      onClick={() => onRevokeSmsGatewayDevice?.(device.id)}
                    >
                      Revocar dispositivo
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </TabsContent>

        <TabsContent value="carriers" className="mt-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold">Solicitudes de transportistas</h2>
              <p className="text-sm text-muted-foreground">
                {pendingCarriers.length} pendientes · {carriers.length} registros en total
              </p>
            </div>
            <Button size="sm" variant="outline" className="min-h-11 w-full sm:w-auto" onClick={onRefresh}>Actualizar</Button>
          </div>

          {carriers.length === 0 ? (
            <Card><CardContent className="p-6 text-center text-muted-foreground">
              No hay solicitudes de transportistas.
            </CardContent></Card>
          ) : carriers.map((c) => (
            <Card key={c.id} className="overflow-hidden">
              <CardContent className="p-3 sm:p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-base break-words">{c.fullName || 'Sin nombre'}</div>
                  <Badge variant={c.status === 'approved' ? 'default' : c.status === 'rejected' || c.status === 'suspended' ? 'destructive' : 'secondary'}>
                    {({
                      pending: 'Pendiente',
                      approved: 'Aprobado',
                      active: 'Activo',
                      rejected: 'Rechazado',
                      suspended: 'Suspendido',
                    })[c.status] || c.status || 'Sin estado'}
                  </Badge>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm [&>div]:min-w-0 [&>div]:break-words [&>div]:[overflow-wrap:anywhere]">
                  <div><span className="text-muted-foreground">Correo:</span> {c.userEmail || '—'}</div>
                  <div><span className="text-muted-foreground">Teléfono:</span> {c.phone || '—'}</div>
                  <div><span className="text-muted-foreground">Vehículo:</span> {c.vehicleType || '—'}</div>
                  <div><span className="text-muted-foreground">Matrícula:</span> {c.vehiclePlate || '—'}</div>
                  <div><span className="text-muted-foreground">Provincia:</span> {c.province || '—'}</div>
                  <div><span className="text-muted-foreground">Modalidad:</span> {c.transportMode || '—'}</div>
                </div>

                <div className="text-sm break-words [overflow-wrap:anywhere]">
                  <span className="text-muted-foreground">Municipios:</span>{' '}
                  {Array.isArray(c.municipalities) ? c.municipalities.join(', ') : '—'}
                </div>

                {c.experience && <p className="text-sm"><span className="text-muted-foreground">Experiencia:</span> {c.experience}</p>}
                {c.availability && <p className="text-sm"><span className="text-muted-foreground">Disponibilidad:</span> {c.availability}</p>}
                {c.reviewNotes && <p className="text-sm text-muted-foreground">Observaciones administrativas: {c.reviewNotes}</p>}

                <div className="grid grid-cols-1 sm:flex sm:flex-wrap gap-2 pt-3 border-t border-border">
                  {c.status === 'pending' && (
                    <>
                      <Button size="sm" onClick={() => onReviewCarrier?.(c.id, 'approved', '')}>
                        <Check className="h-4 w-4 mr-1" /> Aprobar
                      </Button>
                      <Button size="sm" variant="outline" className="text-destructive" onClick={() => {
                        const reason = window.prompt('Motivo del rechazo:');
                        if (reason !== null) onReviewCarrier?.(c.id, 'rejected', reason.trim());
                      }}>
                        <XCircle className="h-4 w-4 mr-1" /> Rechazar
                      </Button>
                    </>
                  )}

                  {(c.status === 'suspended' || c.status === 'rejected') && (
                    <Button size="sm" onClick={() => onReviewCarrier?.(c.id, 'approved', '')}>
                      <Check className="h-4 w-4 mr-1" /> Aprobar / Reactivar
                    </Button>
                  )}

                  {c.status === 'approved' && (
                    <Button size="sm" variant="outline" className="text-destructive" onClick={() => {
                      const reason = window.prompt('Motivo de la suspensión:');
                      if (reason !== null) onReviewCarrier?.(c.id, 'suspended', reason.trim());
                    }}>
                      <AlertCircle className="h-4 w-4 mr-1" /> Suspender
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </TabsContent>

        <TabsContent value="affiliates" className="mt-4">
          <AffiliateAdminPanel />
        </TabsContent>

        <TabsContent value="settings" className="mt-4">
          {settings && (
            <Card>
              <CardContent className="p-4 sm:p-6 space-y-4 max-w-2xl">
                <div className="rounded-md border border-border p-3 space-y-2">
                  <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer">
                    <input type="checkbox" checked={settings.sellerSalesEnabled !== false} onChange={(e) => setSettings({ ...settings, sellerSalesEnabled: e.target.checked })} />
                    Permitir ventas en el marketplace
                  </label>
                  <p className="text-xs text-muted-foreground">Si se desactiva, se bloquean el catálogo público y la creación de pedidos. La autorización individual de cada negocio se configura en Editar negocio.</p>
                </div>
                <div>
                  <Label>Wallet USDC</Label>
                  <Input value={settings.usdcWallet || ''} onChange={(e) => setSettings({ ...settings, usdcWallet: e.target.value })} className="min-h-11 font-mono" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div><Label>Red USDC</Label><Input value={settings.usdcNetwork || ''} onChange={(e) => setSettings({ ...settings, usdcNetwork: e.target.value })} /></div>
                  <div><Label>Tasa de cambio (CUP por 1 USD)</Label><Input type="number" min="0.01" max="10000" step="0.01" value={settings.usdRate ?? 120} onChange={(e) => setSettings({ ...settings, usdRate: e.target.value === '' ? '' : Number(e.target.value) })} placeholder="Ej: 120" /><p className="text-xs text-muted-foreground">Se utiliza para calcular el equivalente en CUP de precios en USD, USDT y USDC, y los pagos locales.</p></div>
                  <div><Label>Precio Premium (USD)</Label><Input type="number" step="0.01" value={settings.premiumPriceUSD ?? 0} onChange={(e) => setSettings({ ...settings, premiumPriceUSD: Number(e.target.value) })} /></div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div><Label>Precio Premium (CUP)</Label><Input type="number" step="1" value={settings.premiumPriceCUP ?? 0} onChange={(e) => setSettings({ ...settings, premiumPriceCUP: Number(e.target.value) })} placeholder="Ej: 3500" /></div>
                  <div className="flex items-end gap-2">
                    <label className="flex items-center gap-2 text-sm border border-border rounded-md p-2 w-full cursor-pointer hover:bg-muted/50">
                      <input type="checkbox" checked={settings.plansEnabled !== false} onChange={(e) => setSettings({ ...settings, plansEnabled: e.target.checked })} />
                      <Sparkles className="h-4 w-4 text-amber-500" /> Suscripciones activas
                    </label>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div><Label>Transfermóvil - Nombre</Label><Input value={settings.transfermovilName || ''} onChange={(e) => setSettings({ ...settings, transfermovilName: e.target.value })} /></div>
                  <div><Label>Transfermóvil - Número</Label><Input value={settings.transfermovilNumber || ''} onChange={(e) => setSettings({ ...settings, transfermovilNumber: e.target.value })} /></div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div><Label>Teléfono oficial</Label><Input value={settings.contactPhone || ''} onChange={(e) => setSettings({ ...settings, contactPhone: e.target.value })} /></div>
                  <div><Label>Email oficial</Label><Input value={settings.contactEmail || ''} onChange={(e) => setSettings({ ...settings, contactEmail: e.target.value })} /></div>
                </div>
                <div>
                  <Label>URL Facebook oficial</Label>
                  <Input
                    value={settings.facebookUrl || ''}
                    onChange={(e) => setSettings({ ...settings, facebookUrl: e.target.value })}
                    placeholder="https://www.facebook.com/profile.php?id=61590279593760"
                  />
                  <p className="text-[10px] text-muted-foreground mt-1">Aparece en footer, contacto y comprobantes. Si dejas vacío, se usa el oficial por defecto.</p>
                </div>
                <Button onClick={onSaveSettings} disabled={savingSettings} className="min-h-12 w-full sm:w-auto brand-gradient text-white disabled:opacity-60">
                  {savingSettings ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Guardando…</> : 'Guardar cambios'}
                </Button>
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>
    </section>
  );
};

// ============ FOOTER ============
const Footer = ({ t, settings, onLegal, setLang, lang }) => (
  <footer className="bg-card border-t border-border mt-16">
    <div className="container mx-auto px-4 py-10">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
        <div className="col-span-2">
          <Logo size="lg" />
          <p className="text-sm text-muted-foreground mt-3 max-w-md">{t.subSlogan}</p>
        </div>
        <div>
          <h4 className="font-semibold text-sm mb-3">{t.officialContact}</h4>
          {settings && (
            <div className="space-y-2 text-sm text-muted-foreground">
              <a href={`tel:${settings.contactPhone}`} className="flex items-center gap-2 hover:text-foreground"><Phone className="h-4 w-4" /> {settings.contactPhone}</a>
              <a href={`mailto:${settings.contactEmail}`} className="flex items-center gap-2 hover:text-foreground break-all"><Mail className="h-4 w-4" /> {settings.contactEmail}</a>
              <a
                href={settings.facebookUrl || 'https://www.facebook.com/profile.php?id=61590279593760'}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 hover:text-foreground"
                aria-label="Facebook UBIK2 YEMG"
              >
                <Facebook className="h-4 w-4 text-[#1877F2]" /> Facebook UBIK2 YEMG
              </a>
            </div>
          )}
        </div>
        <div>
          <h4 className="font-semibold text-sm mb-3">{t.legalLabel}</h4>
          <div className="space-y-2 text-sm text-muted-foreground">
            <button onClick={() => onLegal('privacy')} className="block hover:text-foreground">{t.privacyPolicy}</button>
            <button onClick={() => onLegal('terms')} className="block hover:text-foreground">{t.terms}</button>
            <button onClick={() => onLegal('contact')} className="block hover:text-foreground">{t.officialContact}</button>
          </div>
          <div className="mt-4">
            <div className="text-xs text-muted-foreground mb-1">{t.languageLabel}</div>
            <div className="flex gap-1">
              {Object.entries(FLAGS).map(([k, f]) => (
                <button key={k} onClick={() => setLang(k)} className={`text-xl p-1 rounded ${lang === k ? 'ring-2 ring-[#1565C0]' : 'opacity-60 hover:opacity-100'}`}>{f}</button>
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="mt-8 pt-6 border-t border-border text-xs text-muted-foreground flex flex-col md:flex-row justify-between gap-2">
        <div>© {new Date().getFullYear()} UBIK2YEMG · {t.rightsReserved}</div>
        <div className="flex gap-4">USDC · Transfermóvil · WhatsApp · Telegram · SMS</div>
      </div>
    </div>
  </footer>
);

// ============ DIALOGS ============
const AuthDialog = ({ open, onOpenChange, mode, setMode, form, setForm, onSubmit, onForgot, compressLogo, businessTypes = [] }) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
      <DialogHeader>
        <div className="flex justify-center mb-2">
          <div className="rounded-2xl bg-black p-3 shadow-md">
            <LogoSVG size={48} />
          </div>
        </div>
        <DialogTitle className="text-center text-2xl">{mode === 'login' ? 'Bienvenido' : 'Crea tu cuenta'}</DialogTitle>
        <DialogDescription className="text-center">
          {mode === 'login' ? 'Accede a tu cuenta.' : 'Elige el tipo de cuenta que necesitas.'}
        </DialogDescription>
      </DialogHeader>
      <Tabs value={mode} onValueChange={setMode}>
        <TabsList className="grid grid-cols-2 w-full">
          <TabsTrigger value="login">Entrar</TabsTrigger>
          <TabsTrigger value="register">Registrarme</TabsTrigger>
        </TabsList>
        <form onSubmit={onSubmit} className="space-y-3 mt-4">
          {mode === 'register' && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setForm({ ...form, accountType: 'buyer' })}
                className={`p-3 rounded-xl border-2 text-left transition ${form.accountType === 'buyer' ? 'border-[#1565C0] bg-[#1565C0]/5' : 'border-border hover:border-[#1565C0]/40'}`}
              >
                <div className="text-2xl mb-1">🛍️</div>
                <div className="font-semibold text-sm">Comprador</div>
                <div className="text-[10px] text-muted-foreground">Para buscar y guardar productos</div>
              </button>
              <button
                type="button"
                onClick={() => setForm({ ...form, accountType: 'seller' })}
                className={`p-3 rounded-xl border-2 text-left transition ${form.accountType === 'seller' ? 'border-[#00A86B] bg-[#00A86B]/5' : 'border-border hover:border-[#00A86B]/40'}`}
              >
                <div className="text-2xl mb-1">🏪</div>
                <div className="font-semibold text-sm">Vendedor</div>
                <div className="text-[10px] text-muted-foreground">Para publicar productos</div>
              </button>
            </div>
          )}
          <div><Label>Email *</Label><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required /></div>
          <div><Label>Contraseña *</Label><Input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required /></div>
          {mode === 'register' && form.accountType === 'buyer' && (
            <div><Label>Tu nombre *</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required placeholder="Ej: Juan Pérez" /></div>
          )}
          {mode === 'register' && form.accountType === 'seller' && (
            <>
              <div><Label>Nombre del negocio *</Label><Input value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} required placeholder="Ej: Mi tienda" /></div>
              <LogoUploader value={form.logo || ''} onChange={(v) => setForm({ ...form, logo: v })} compressLogo={compressLogo} />
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label>Tipo de negocio</Label>
                  <Select value={form.businessType || 'tienda'} onValueChange={(v) => setForm({ ...form, businessType: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {businessTypes.map((bt) => (<SelectItem key={bt.id} value={bt.id}>{bt.icon} {bt.name}</SelectItem>))}
                    </SelectContent>
                  </Select>
                </div>
                <div><Label>País</Label><Input value={form.country || 'Cuba'} onChange={(e) => setForm({ ...form, country: e.target.value })} placeholder="Cuba" /></div>
              </div>
              <div><Label>WhatsApp * (formato internacional)</Label><Input value={form.whatsapp} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} required placeholder="+5355555555" /></div>
              <div className="grid grid-cols-2 gap-2">
                <div><Label>Telegram (@usuario)</Label><Input value={form.telegram} onChange={(e) => setForm({ ...form, telegram: e.target.value })} placeholder="@usuario" /></div>
                <div><Label>SMS / Llamada</Label><Input value={form.sms} onChange={(e) => setForm({ ...form, sms: e.target.value })} placeholder="+5355555555" /></div>
              </div>
              <div><Label>Ubicación</Label><Input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="La Habana, Cuba" /></div>
              <div><Label>Descripción</Label><Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} /></div>
            </>
          )}
          <DialogFooter>
            <Button type="submit" className="w-full brand-gradient text-white hover:opacity-90">
              {mode === 'login' ? 'Entrar' : (form.accountType === 'seller' ? 'Crear cuenta de vendedor' : 'Crear cuenta gratis')}
            </Button>
          </DialogFooter>
          {mode === 'login' && (
            <button type="button" onClick={onForgot} className="text-xs text-[#1565C0] hover:underline w-full text-center">
              ¿Olvidaste tu contraseña?
            </button>
          )}
        </form>
      </Tabs>
    </DialogContent>
  </Dialog>
);

const UpgradeSellerDialog = ({ open, onOpenChange, form, setForm, onSubmit, compressLogo, businessTypes = [] }) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2 text-2xl">
          <Store className="h-6 w-6 text-[#00A86B]" /> Conviértete en vendedor
        </DialogTitle>
        <DialogDescription>
          Completa los datos de tu negocio para empezar a publicar productos.
        </DialogDescription>
      </DialogHeader>
      <form onSubmit={(e) => { e.preventDefault(); onSubmit(); }} className="space-y-3">
        <div><Label>Nombre del negocio *</Label><Input value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} required placeholder="Ej: Mi tienda" /></div>
        <LogoUploader value={form.logo || ''} onChange={(v) => setForm({ ...form, logo: v })} compressLogo={compressLogo} />
        <div className="grid grid-cols-2 gap-2">
          <div>
            <Label>Tipo de negocio</Label>
            <Select value={form.businessType || 'tienda'} onValueChange={(v) => setForm({ ...form, businessType: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {businessTypes.map((bt) => (<SelectItem key={bt.id} value={bt.id}>{bt.icon} {bt.name}</SelectItem>))}
              </SelectContent>
            </Select>
          </div>
          <div><Label>País</Label><Input value={form.country || 'Cuba'} onChange={(e) => setForm({ ...form, country: e.target.value })} placeholder="Cuba" /></div>
        </div>
        <div><Label>WhatsApp *</Label><Input value={form.whatsapp} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} required placeholder="+5355555555" /></div>
        <div className="grid grid-cols-2 gap-2">
          <div><Label>Telegram</Label><Input value={form.telegram} onChange={(e) => setForm({ ...form, telegram: e.target.value })} placeholder="@usuario" /></div>
          <div><Label>SMS</Label><Input value={form.sms} onChange={(e) => setForm({ ...form, sms: e.target.value })} placeholder="+5355555555" /></div>
        </div>
        <div><Label>Ubicación</Label><Input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="La Habana, Cuba" /></div>
        <div><Label>Descripción</Label><Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} /></div>
        <Button type="submit" className="w-full bg-[#00A86B] hover:bg-[#008F5B] text-white">
          <Store className="h-4 w-4 mr-2" /> Activar mi cuenta de vendedor
        </Button>
      </form>
    </DialogContent>
  </Dialog>
);

const ForgotDialog = ({ open, onOpenChange, step, setStep, data, setData, onRequest, onSubmit }) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="max-w-md">
      <DialogHeader>
        <DialogTitle>Recuperar contraseña</DialogTitle>
        <DialogDescription>
          {step === 1
            ? 'Ingresa tu email y te enviaremos un enlace para restablecer tu contraseña.'
            : 'Revisa tu correo (incluida la carpeta de spam). Haz clic en el enlace recibido o pega el token aquí.'}
        </DialogDescription>
      </DialogHeader>
      {step === 1 ? (
        <div className="space-y-3">
          <div><Label>Email</Label><Input type="email" value={data.email} onChange={(e) => setData({ ...data, email: e.target.value })} placeholder="tu@correo.com" /></div>
          <Button onClick={onRequest} className="w-full brand-gradient text-white">Enviar instrucciones</Button>
          <p className="text-xs text-muted-foreground text-center">
            Si el correo está registrado en UBIK2 YEMG, recibirás un mensaje en pocos minutos.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="text-xs bg-green-50 border border-green-200 text-green-800 rounded-md p-3">
            📧 Te enviamos un correo con un enlace de recuperación. El enlace caduca en <strong>30 minutos</strong>.
          </div>
          <div>
            <Label>Token (del correo)</Label>
            <Input value={data.token} onChange={(e) => setData({ ...data, token: e.target.value })} className="font-mono text-xs" placeholder="Pega aquí el token del correo" />
            <p className="text-xs text-muted-foreground mt-1">También puedes hacer clic directamente en el botón del correo.</p>
          </div>
          <div>
            <Label>Nueva contraseña</Label>
            <Input type="password" value={data.newPassword} onChange={(e) => setData({ ...data, newPassword: e.target.value })} placeholder="Mínimo 6 caracteres" />
          </div>
          <Button onClick={onSubmit} className="w-full brand-gradient text-white">Actualizar contraseña</Button>
          <button type="button" onClick={() => setStep(1)} className="text-xs text-[#1565C0] hover:underline w-full text-center">
            ¿No recibiste el correo? Reintentar
          </button>
        </div>
      )}
    </DialogContent>
  </Dialog>
);

const ProductDialog = ({ open, onOpenChange, editing, form, setForm, onSubmit, onImageFile, categories, isPremium, business }) => {
  const hidingContacts = form.showPublicContact === false;
  // Effective values (form override > business fallback)
  const eff = (k) => form[k] || business?.[k] || '';
  const missing = hidingContacts ? [
    !eff('province') && 'provincia',
    !eff('municipality') && 'municipio',
    !eff('address') && 'dirección',
    !eff('openingHours') && 'horario apertura',
    !eff('closingHours') && 'horario cierre',
  ].filter(Boolean) : [];
  const handleSubmit = (e) => {
    e.preventDefault();
    if (hidingContacts && missing.length) {
      toast.error(`Si ocultas los contactos debes agregar dirección física y horarios del negocio. Faltan: ${missing.join(', ')}.`);
      return;
    }
    onSubmit(e);
  };
  return (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>{editing ? 'Editar producto' : 'Publicar producto'}</DialogTitle>
        <DialogDescription>Completa los datos para mostrar tu producto en el marketplace.</DialogDescription>
      </DialogHeader>
      <form onSubmit={handleSubmit} className="space-y-3">
        <div><Label>Nombre *</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></div>
        <div className="grid grid-cols-3 gap-2">
          <div className="col-span-2">
            <Label>Precio *</Label>
            <Input
              type="number"
              min={form.currency === 'CUP' ? '1' : '0.01'}
              step={form.currency === 'CUP' ? '1' : '0.01'}
              inputMode="decimal"
              value={form.price}
              onChange={(e) => setForm({ ...form, price: e.target.value })}
              required
              placeholder={form.currency === 'CUP' ? 'Ej: 2500' : 'Ej: 25.00'}
            />
          </div>
          <div>
            <Label>Moneda</Label>
            <Select value={form.currency || 'CUP'} onValueChange={(v) => setForm({ ...form, currency: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {ALL_CURRENCIES.map((code) => (
                  <SelectItem key={code} value={code}>
                    <CurrencyIcon currency={code} /> {code}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 space-y-2">
          <Label>Impuesto del producto</Label>
          <Select value={form.taxMode || 'inherit'} onValueChange={(v) => setForm({ ...form, taxMode: v })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="inherit">Usar impuesto general del negocio</SelectItem>
              <SelectItem value="custom">Definir tasa propia</SelectItem>
            </SelectContent>
          </Select>
          {form.taxMode === 'custom' && <Input aria-label="Impuesto individual del producto (%)" type="number" min="0" max="100" step="0.01" value={form.taxPercent ?? 0} onChange={(e) => setForm({ ...form, taxPercent: e.target.value })} />}
          <p className="text-xs text-muted-foreground">La tasa individual sustituye la general. Puedes indicar 0% para eximir este producto en pagos electrónicos. El efectivo nunca lleva impuesto.</p>
        </div>
        <div>
          <Label htmlFor="product-stock">Unidades disponibles</Label>
          <Input
            id="product-stock"
            type="number"
            min="0"
            step="1"
            inputMode="numeric"
            value={form.stock}
            onChange={(e) => setForm({ ...form, stock: e.target.value })}
            aria-describedby="product-stock-help"
          />
          <p id="product-stock-help" className="mt-1 text-xs text-muted-foreground">
            Indica cuántas unidades tienes. Escribe 0 si está agotado.
          </p>
        </div>
        <div><Label>Categoría *</Label>
          <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v, subcategory: '' })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {categories.map((c) => (<SelectItem key={c.id} value={c.id}>{c.icon} {c.name}</SelectItem>))}
            </SelectContent>
          </Select>
        </div>
        {(() => {
          const cat = categories.find((c) => c.id === form.category);
          const subs = cat?.children || [];
          if (subs.length === 0) return null;
          return (
            <div>
              <Label>Subcategoría</Label>
              <Select value={form.subcategory || '__none__'} onValueChange={(v) => setForm({ ...form, subcategory: v === '__none__' ? '' : v })}>
                <SelectTrigger><SelectValue placeholder="Opcional — afina la búsqueda" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">— Sin subcategoría —</SelectItem>
                  {subs.map((s) => (<SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>))}
                </SelectContent>
              </Select>
            </div>
          );
        })()}
        <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-3">
          <div>
            <Label className="text-sm font-semibold">Métodos de pago para este producto</Label>
            <p className="text-xs text-muted-foreground mt-1">
              Selecciona entre los métodos habilitados y configurados en tu negocio.
            </p>
          </div>
          {getAvailableBusinessPaymentMethods(business).length === 0 ? (
            <p className="text-sm text-amber-700">
              No hay métodos de pago configurados en este negocio.
            </p>
          ) : (
            getAvailableBusinessPaymentMethods(business).map((method) => {
              const labels = {
                crypto: 'Criptomonedas (USDT/USDC)',
                transfermovil: 'Transfermóvil',
                enzona: 'EnZona',
              };
              const selected = Array.isArray(form.allowedPaymentMethods)
                ? form.allowedPaymentMethods
                : getAvailableBusinessPaymentMethods(business);

              return (
                <label key={method} className="flex items-center gap-3 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-[#1565C0]"
                    checked={selected.includes(method)}
                    onChange={(e) => {
                      const next = e.target.checked
                        ? [...selected.filter((item) => item !== method), method]
                        : selected.filter((item) => item !== method);
                      setForm({ ...form, allowedPaymentMethods: next });
                    }}
                  />
                  <span>{labels[method]}</span>
                </label>
              );
            })
          )}
        </div>
        <div><Label>Ubicación</Label><Input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="La Habana, Cuba" /></div>
        <div>
          <Label>Imagen del producto (opcional)</Label>
          <div className="space-y-2">
            <Input type="file" accept="image/*" aria-label="Seleccionar imagen del producto" onChange={(e) => onImageFile(e.target.files?.[0])} className="file:bg-[#1565C0] file:text-white file:rounded-md file:border-0 file:px-3 file:py-1 cursor-pointer" />
            <div className="flex items-center gap-2"><div className="flex-1 h-px bg-border" /><span className="text-[10px] text-muted-foreground uppercase">o URL</span><div className="flex-1 h-px bg-border" /></div>
            <Input aria-label="URL de imagen del producto" value={form.image?.startsWith('data:') ? '' : form.image} onChange={(e) => setForm({ ...form, image: e.target.value })} placeholder="https://..." />
            {form.image && (
              <div className="relative inline-block">
                <img src={form.image} alt={form.name ? `Vista previa de ${form.name}` : "Vista previa del producto"} className="h-24 w-24 object-cover rounded-lg border" />
                <button type="button" aria-label="Quitar imagen del producto" title="Quitar imagen" onClick={() => setForm({ ...form, image: '' })} className="absolute -top-2 -right-2 h-8 w-8 rounded-full bg-red-500 text-white text-base flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1565C0]">×</button>
              </div>
            )}
          </div>
        </div>
        <div><Label>Descripción</Label><Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={3} /></div>

        {/* === Privacy toggle (per-product) === */}
        <div className="rounded-md border border-border bg-muted/30 p-3 space-y-2">
          <label className="flex items-center justify-between gap-2 cursor-pointer">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#1565C0]" />
              <span className="text-sm font-semibold">Mostrar contactos en esta publicación</span>
            </div>
            <input
              type="checkbox"
              checked={form.showPublicContact !== false}
              onChange={(e) => setForm({ ...form, showPublicContact: e.target.checked })}
              className="h-4 w-4"
            />
          </label>
          <p className="text-[11px] text-muted-foreground">
            Si lo desactivas, en <b>esta publicación</b> los clientes verán <b>producto, precio, dirección, horarios</b> pero NO WhatsApp/Teléfono/SMS/Messenger. Útil para atraer clientes físicamente al negocio.
          </p>
          {hidingContacts && (
            <div className="text-[11px] bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-200 rounded p-2">
              ⚠️ Si ocultas los contactos debes agregar dirección física y horarios del negocio.
              {missing.length > 0 ? <> Faltan: <b>{missing.join(', ')}</b>.</> : <> Datos OK ✅</>}
            </div>
          )}
        </div>

        {/* === Physical info — required when contacts hidden. Inherit from business if blank === */}
        {hidingContacts && (
          <div className="space-y-2 border-l-2 border-[#1565C0]/40 pl-3">
            <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Datos físicos del negocio {business && <span className="font-normal normal-case">(se reutilizan del negocio si los dejas vacíos)</span>}</div>
            <div className="grid grid-cols-2 gap-2">
              <div><Label>Provincia *</Label><Input value={form.province ?? business?.province ?? ''} onChange={(e) => setForm({ ...form, province: e.target.value })} placeholder="La Habana" /></div>
              <div><Label>Municipio *</Label><Input value={form.municipality ?? business?.municipality ?? ''} onChange={(e) => setForm({ ...form, municipality: e.target.value })} placeholder="Plaza" /></div>
            </div>
            <div><Label>Dirección exacta *</Label><Input value={form.address ?? business?.address ?? ''} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="Calle 23 e/ L y M" /></div>
            <div className="grid grid-cols-2 gap-2">
              <div><Label>Hora apertura *</Label><Input type="time" value={form.openingHours ?? business?.openingHours ?? ''} onChange={(e) => setForm({ ...form, openingHours: e.target.value })} /></div>
              <div><Label>Hora cierre *</Label><Input type="time" value={form.closingHours ?? business?.closingHours ?? ''} onChange={(e) => setForm({ ...form, closingHours: e.target.value })} /></div>
            </div>
          </div>
        )}

        {isPremium && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.featured} onChange={(e) => setForm({ ...form, featured: e.target.checked })} />
            <Sparkles className="h-4 w-4 text-amber-500" /> Producto destacado (Premium)
          </label>
        )}
        <DialogFooter>
          <Button type="submit" className="w-full brand-gradient text-white">{editing ? 'Guardar' : 'Publicar'}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
  );
};

const PlanDialog = ({ open, onOpenChange, settings, payment, setPayment, onSubmit, onScreenshotFile, currentPlan }) => {
  const priceUSD = settings?.premiumPriceUSD;
  const priceCUP = settings?.premiumPriceCUP;
  const plansEnabled = settings?.plansEnabled !== false;
  const isAlreadyPremium = currentPlan === 'premium';
  return (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2 text-2xl"><Crown className="h-6 w-6 text-amber-500" /> Pásate a Premium</DialogTitle>
        <DialogDescription>
          {isAlreadyPremium ? 'Tu plan actual es Premium ⭐. Puedes renovar o cambiar método de pago.' : 'Desbloquea todas las funciones del marketplace.'}
        </DialogDescription>
      </DialogHeader>
      {!plansEnabled && (
        <div className="rounded-md border border-amber-300 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200 text-sm p-3">
          ⚠️ Las suscripciones están temporalmente desactivadas. Vuelve más tarde.
        </div>
      )}
      <div className="grid md:grid-cols-2 gap-3">
        <Card className={!isAlreadyPremium ? 'ring-2 ring-muted' : ''}><CardContent className="p-5">
          <div className="flex items-center justify-between">
            <Badge variant="secondary">Plan Básico</Badge>
            {!isAlreadyPremium && <Badge className="bg-blue-500 text-white text-[10px]">TU PLAN</Badge>}
          </div>
          <h3 className="text-2xl font-bold mt-2">Gratis</h3>
          <ul className="text-sm text-muted-foreground space-y-1.5 mt-3">
            <li className="flex gap-2"><Check className="h-4 w-4 text-green-500" /> Hasta 10 productos</li>
            <li className="flex gap-2"><Check className="h-4 w-4 text-green-500" /> Marketplace público</li>
            <li className="flex gap-2"><Check className="h-4 w-4 text-green-500" /> WhatsApp/Telegram/SMS</li>
          </ul>
        </CardContent></Card>
        <Card className={`border-[#00A86B] bg-[#00A86B]/5 ${isAlreadyPremium ? 'ring-2 ring-[#00A86B]' : ''}`}><CardContent className="p-5">
          <div className="flex items-center justify-between">
            <Badge className="bg-[#00A86B] text-white">Premium</Badge>
            {isAlreadyPremium && <Badge className="bg-amber-500 text-black text-[10px]"><Crown className="h-3 w-3 mr-1 inline" /> TU PLAN</Badge>}
          </div>
          <div className="mt-2 space-y-0.5">
            {priceUSD != null && Number(priceUSD) > 0 ? (
              <h3 className="text-2xl font-bold">${Number(priceUSD).toFixed(2)} <span className="text-sm font-normal text-muted-foreground">USDC / mes</span></h3>
            ) : null}
            {priceCUP != null && Number(priceCUP) > 0 ? (
              <h3 className="text-xl font-bold">{Number(priceCUP).toLocaleString('es-ES')} <span className="text-sm font-normal text-muted-foreground">CUP / mes (Transfermóvil)</span></h3>
            ) : null}
            {(!priceUSD || Number(priceUSD) <= 0) && (!priceCUP || Number(priceCUP) <= 0) && (
              <div className="text-sm text-muted-foreground italic">
                El administrador aún no configuró los precios. Vuelve más tarde.
              </div>
            )}
          </div>
          <ul className="text-sm space-y-1.5 mt-3">
            <li className="flex gap-2"><Check className="h-4 w-4 text-green-500" /> Productos ilimitados</li>
            <li className="flex gap-2"><Check className="h-4 w-4 text-green-500" /> Destacar productos</li>
            <li className="flex gap-2"><Check className="h-4 w-4 text-green-500" /> Sin publicidad</li>
            <li className="flex gap-2"><Check className="h-4 w-4 text-green-500" /> Prioridad en búsquedas</li>
            <li className="flex gap-2"><Check className="h-4 w-4 text-green-500" /> Estadísticas avanzadas</li>
          </ul>
        </CardContent></Card>
      </div>
      <div className="space-y-3 mt-4">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setPayment({ ...payment, method: 'usdc' })}
            className={`rounded-lg p-3 border text-sm transition ${payment.method === 'usdc' ? 'border-[#1565C0] bg-[#1565C0]/5' : 'border-border'}`}
          >
            💎 USDC {priceUSD ? <span className="font-bold ml-1">${Number(priceUSD).toFixed(2)}</span> : null}
          </button>
          <button
            type="button"
            onClick={() => setPayment({ ...payment, method: 'transfermovil' })}
            className={`rounded-lg p-3 border text-sm transition ${payment.method === 'transfermovil' ? 'border-[#1565C0] bg-[#1565C0]/5' : 'border-border'}`}
          >
            📱 Transfermóvil {priceCUP ? <span className="font-bold ml-1">{Number(priceCUP).toLocaleString('es-ES')} CUP</span> : null}
          </button>
        </div>
        {payment.method === 'usdc' && settings && (
          <div className="rounded-lg border bg-amber-50 dark:bg-amber-950/30 p-3 text-xs">
            <div className="font-semibold text-amber-700 dark:text-amber-300 mb-1">Wallet USDC ({settings.usdcNetwork || 'BASE'})</div>
            <div className="font-mono break-all">{settings.usdcWallet || '— sin configurar —'}</div>
            {priceUSD ? <div className="mt-2">Monto a transferir: <b>${Number(priceUSD).toFixed(2)} USDC</b></div> : null}
          </div>
        )}
        {payment.method === 'transfermovil' && settings && (
          <div className="rounded-lg border bg-amber-50 dark:bg-amber-950/30 p-3 text-xs">
            <div className="font-semibold text-amber-700 dark:text-amber-300 mb-1">Transfermóvil</div>
            <div>Nombre: <b>{settings.transfermovilName || '— sin configurar —'}</b></div>
            <div>Número: <b>{settings.transfermovilNumber || '— sin configurar —'}</b></div>
            {priceCUP ? <div className="mt-2">Monto a transferir: <b>{Number(priceCUP).toLocaleString('es-ES')} CUP</b></div> : null}
          </div>
        )}
        <div><Label className="text-xs">Hash / Referencia del pago</Label><Input value={payment.reference} onChange={(e) => setPayment({ ...payment, reference: e.target.value })} placeholder="0x... o número de operación" /></div>
        <div>
          <Label className="text-xs">Captura del pago (máx 2MB)</Label>
          <Input type="file" accept="image/*" onChange={(e) => onScreenshotFile(e.target.files?.[0])} />
          {payment.screenshot && <img src={payment.screenshot} alt="" loading="lazy" className="mt-2 max-h-32 rounded-lg border" />}
        </div>
        <Button onClick={onSubmit} disabled={!plansEnabled} className="w-full brand-gradient text-white disabled:opacity-50">
          {plansEnabled ? 'Enviar solicitud de pago' : 'Suscripciones desactivadas'}
        </Button>
      </div>
    </DialogContent>
  </Dialog>
  );
};

const REPORT_REASONS = ['Spam o estafa', 'Producto prohibido', 'Información falsa', 'Contenido ofensivo', 'Precio engañoso', 'Otro'];
const ReportDialog = ({ open, onOpenChange, form, setForm, onSubmit }) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="max-w-md">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2"><Flag className="h-5 w-5 text-orange-500" /> Reportar</DialogTitle>
        <DialogDescription>Ayúdanos a mantener UBIK2 YEMG seguro.</DialogDescription>
      </DialogHeader>
      <div className="space-y-3">
        <div>
          <Label>Motivo *</Label>
          <Select value={form.reason} onValueChange={(v) => setForm({ ...form, reason: v })}>
            <SelectTrigger><SelectValue placeholder="Selecciona un motivo" /></SelectTrigger>
            <SelectContent>
              {REPORT_REASONS.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label>Detalles</Label>
          <Textarea value={form.details} onChange={(e) => setForm({ ...form, details: e.target.value })} placeholder="Describe el problema..." rows={3} maxLength={1000} />
        </div>
        <Button onClick={onSubmit} className="w-full bg-orange-500 hover:bg-orange-600 text-white">Enviar reporte</Button>
      </div>
    </DialogContent>
  </Dialog>
);

const FiltersSheet = ({ open, onOpenChange, t, filters, setFilters, onApply, onClear, categories = [], category, businessTypes = [] }) => {
  const selectedCat = categories.find((c) => c.id === category);
  const subs = selectedCat?.children || [];
  return (
  <Sheet open={open} onOpenChange={onOpenChange}>
    <SheetContent className="overflow-y-auto">
      <SheetHeader>
        <SheetTitle className="flex items-center gap-2"><Filter className="h-5 w-5" /> {t.filters}</SheetTitle>
      </SheetHeader>
      <div className="space-y-4 mt-6">
        {/* ===== UBICACIÓN ===== */}
        <div className="rounded-lg border border-border p-3 space-y-2 bg-muted/30">
          <div className="text-xs font-bold uppercase text-muted-foreground">📍 Ubicación</div>
          <div className="grid grid-cols-2 gap-2">
            <div><Label className="text-xs">País</Label><Input value={filters.country || ''} onChange={(e) => setFilters({ ...filters, country: e.target.value })} placeholder="Cuba" /></div>
            <div><Label className="text-xs">Provincia</Label><Input value={filters.province || ''} onChange={(e) => setFilters({ ...filters, province: e.target.value })} placeholder="La Habana" /></div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div><Label className="text-xs">Municipio</Label><Input value={filters.municipality || ''} onChange={(e) => setFilters({ ...filters, municipality: e.target.value })} placeholder="Plaza" /></div>
            <div><Label className="text-xs">Dirección / Zona</Label><Input value={filters.location} onChange={(e) => setFilters({ ...filters, location: e.target.value })} placeholder="Vedado..." /></div>
          </div>
        </div>

        {/* ===== NEGOCIO ===== */}
        <div className="rounded-lg border border-border p-3 space-y-2 bg-muted/30">
          <div className="text-xs font-bold uppercase text-muted-foreground">🏪 Negocio</div>
          <div><Label className="text-xs">Nombre del negocio</Label><Input value={filters.businessName || ''} onChange={(e) => setFilters({ ...filters, businessName: e.target.value })} placeholder="Ej: Cafetería La Esquina" /></div>
          <div>
            <Label className="text-xs">Tipo de negocio</Label>
            <Select value={filters.businessType || '__all__'} onValueChange={(v) => setFilters({ ...filters, businessType: v === '__all__' ? '' : v })}>
              <SelectTrigger><SelectValue placeholder="Cualquiera" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">— Cualquier tipo —</SelectItem>
                {businessTypes.map((bt) => (<SelectItem key={bt.id} value={bt.id}>{bt.icon} {bt.name}</SelectItem>))}
              </SelectContent>
            </Select>
          </div>
          <label className="flex items-center gap-2 text-sm border border-border rounded-md p-2 cursor-pointer hover:bg-muted/50 bg-card">
            <input type="checkbox" checked={!!filters.physicalOnly} onChange={(e) => setFilters({ ...filters, physicalOnly: e.target.checked })} />
            <Store className="h-4 w-4 text-[#1565C0]" /> Solo negocios físicos
          </label>
        </div>

        {/* ===== CATEGORÍA / SUBCATEGORÍA ===== */}
        {subs.length > 0 && (
          <div className="rounded-lg border border-border p-3 space-y-2 bg-muted/30">
            <div className="text-xs font-bold uppercase text-muted-foreground">🗂️ Subcategoría · {selectedCat.icon} {selectedCat.name}</div>
            <Select value={filters.subcategory || '__all__'} onValueChange={(v) => setFilters({ ...filters, subcategory: v === '__all__' ? '' : v })}>
              <SelectTrigger><SelectValue placeholder="Todas las subcategorías" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">— Todas —</SelectItem>
                {subs.map((s) => (<SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>))}
              </SelectContent>
            </Select>
          </div>
        )}

        {/* ===== PRECIO / MONEDA ===== */}
        <div className="rounded-lg border border-border p-3 space-y-2 bg-muted/30">
          <div className="text-xs font-bold uppercase text-muted-foreground">💰 Precio</div>
          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-2 grid grid-cols-2 gap-2">
              <div><Label className="text-xs">{t.priceMin}</Label><Input type="number" value={filters.priceMin} onChange={(e) => setFilters({ ...filters, priceMin: e.target.value })} placeholder="0" /></div>
              <div><Label className="text-xs">{t.priceMax}</Label><Input type="number" value={filters.priceMax} onChange={(e) => setFilters({ ...filters, priceMax: e.target.value })} placeholder="∞" /></div>
            </div>
            <div>
              <Label className="text-xs">Moneda</Label>
              <Select value={filters.currency || '__all__'} onValueChange={(v) => setFilters({ ...filters, currency: v === '__all__' ? '' : v })}>
                <SelectTrigger><SelectValue placeholder="Todas" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">Todas</SelectItem>
                  {ALL_CURRENCIES.map((code) => (<SelectItem key={code} value={code}><CurrencyIcon currency={code} /> {code}</SelectItem>))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <p className="text-[10px] text-muted-foreground">El rango se aplica en la moneda del producto.</p>
        </div>

        {/* ===== OTROS ===== */}
        <div className="grid grid-cols-2 gap-2">
          <label className="flex items-center gap-2 text-sm border border-border rounded-md p-2 cursor-pointer hover:bg-muted/50">
            <input type="checkbox" checked={!!filters.featuredOnly} onChange={(e) => setFilters({ ...filters, featuredOnly: e.target.checked })} />
            <Star className="h-4 w-4 text-amber-500" /> Solo destacados
          </label>
          <label className="flex items-center gap-2 text-sm border border-border rounded-md p-2 cursor-pointer hover:bg-muted/50">
            <input type="checkbox" checked={filters.availableOnly !== false} onChange={(e) => setFilters({ ...filters, availableOnly: e.target.checked })} />
            <Check className="h-4 w-4 text-green-600" /> Disponibles
          </label>
        </div>
        <div>
          <Label className="text-xs">{t.date}</Label>
          <Select value={filters.since || 'all'} onValueChange={(v) => setFilters({ ...filters, since: v === 'all' ? '' : new Date(Date.now() - Number(v) * 86400000).toISOString() })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t.anytime}</SelectItem>
              <SelectItem value="7">{t.last7}</SelectItem>
              <SelectItem value="30">{t.last30}</SelectItem>
              <SelectItem value="90">{t.last90}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex gap-2 pt-4">
          <Button variant="outline" onClick={onClear} className="flex-1">{t.clear}</Button>
          <Button onClick={onApply} className="flex-1 brand-gradient text-white">{t.apply}</Button>
        </div>
      </div>
    </SheetContent>
  </Sheet>
  );
};

const ManualPaymentCheckout = ({ order, token, onOrderUpdate, onCancel, onBack }) => {
  const method = order?.paymentMethod;
  const details = order?.paymentDetails || {};

  // Priorizar el importe CUP calculado por el servidor.
  // Compatibilidad con pedidos antiguos que no guardaron ese campo.
  const savedLocalAmount = Number(order?.localPaymentAmountCUP);
  const orderCurrency = String(order?.currency || 'CUP').toUpperCase();
  const originalSubtotal = Number(order?.subtotal);
  const deliveryFeeCUP = Number(order?.deliveryFeeCUP ?? 0);
  // No usar la tasa actual para reconstruir importes de pedidos antiguos.
  const conversionRate = Number(order?.deliveryFeeUsdRate);

  const derivedLocalAmountCUP = orderCurrency === 'CUP'
    ? (Number.isFinite(Number(order?.total)) && Number(order.total) > 0
        ? Number(order.total)
        : null)
    : ['USD', 'USDT', 'USDC'].includes(orderCurrency) &&
      Number.isFinite(originalSubtotal) &&
      originalSubtotal > 0 &&
      Number.isFinite(conversionRate) &&
      conversionRate > 0 &&
      Number.isFinite(deliveryFeeCUP) &&
      deliveryFeeCUP >= 0
        ? Math.round((originalSubtotal * conversionRate + deliveryFeeCUP + Number.EPSILON) * 100) / 100
        : null;

  const localPaymentAmountCUP =
    Number.isFinite(savedLocalAmount) && savedLocalAmount > 0
      ? savedLocalAmount
      : derivedLocalAmountCUP;
  const [transactionReference, setTransactionReference] = useState(
    order?.buyerTransactionReference || ''
  );
  const [submittingReference, setSubmittingReference] = useState(false);
  const [editingReference, setEditingReference] = useState(
    !order?.buyerTransactionReference
  );

  const submitTransactionReference = async (event) => {
    event.preventDefault();

    const reference = transactionReference.trim();

    if (!/^[A-Za-z0-9_-]{4,100}$/.test(reference)) {
      return toast.error('Introduce la referencia real de la operación: entre 4 y 100 letras, números, guiones o guiones bajos.');
    }

    if (!token) {
      return toast.error('Inicia sesión para registrar la referencia del pago.');
    }

    if (order?.paymentStatus !== 'pending_payment') {
      return toast.error('Este pedido ya no está pendiente de pago.');
    }

    setSubmittingReference(true);

    try {
      const result = await api(
        `/orders/${encodeURIComponent(order.id)}/submit-payment-reference`,
        {
          method: 'POST',
          body: { transactionReference: reference },
          token,
        }
      );

      const isPaid = ['paid', 'auto_approved'].includes(result.status);

      onOrderUpdate?.({
        ...order,
        buyerTransactionReference: reference,
        ...(isPaid ? { paymentStatus: 'paid', status: 'paid' } : {}),
      });

      setEditingReference(false);

      if (isPaid) {
        toast.success(result.message || 'El pago figura como confirmado.');
      } else {
        toast.success(result.message || 'Referencia guardada. El pedido sigue pendiente de verificación.');
      }
    } catch (error) {
      toast.error(error?.message || 'No se pudo registrar la referencia.');
    } finally {
      setSubmittingReference(false);
    }
  };

  const formatTotal = (value, currency) => {
    const amount = Number(value);
    return Number.isFinite(amount)
      ? `${amount.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency || ''}`
      : '—';
  };

  if (method === 'cash') {
    return (
      <section className="container mx-auto max-w-2xl px-4 py-8">
        <Button variant="ghost" onClick={onBack} className="mb-4"><ArrowLeft className="mr-2 h-4 w-4" /> Volver</Button>
        <Card className="overflow-hidden shadow-xl">
          <div className="brand-gradient p-6 text-center text-white">
            <h1 className="mb-2 text-2xl font-bold">Pedido con pago en efectivo</h1>
            <p>Pedido #{String(order.id || '').slice(0, 8).toUpperCase()}</p>
          </div>
          <CardContent className="space-y-4 p-6">
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-emerald-900">
              <p className="font-semibold">Paga en efectivo al recibir o recoger tu pedido.</p>
              <p className="mt-1 text-sm">No se aplica impuesto a los pagos en efectivo.</p>
            </div>
            <div className="rounded-lg border p-4">
              <p className="text-sm text-muted-foreground">Total a pagar</p>
              <p className="text-2xl font-bold">{formatTotal(order.total, order.currency)}</p>
              <p className="mt-2 text-sm">Entrega: {order.deliveryMethod === 'delivery' ? 'A domicilio' : 'Recogida en el negocio'}</p>
              <p className="text-sm">Estado: pendiente de pago en efectivo</p>
            </div>
            <Button onClick={onCancel} className="w-full">Volver al inicio</Button>
          </CardContent>
        </Card>
      </section>
    );
  }

  return (
    <section className="container mx-auto max-w-2xl px-4 py-8">
      <Button variant="ghost" onClick={onBack} className="mb-4">
        <ArrowLeft className="mr-2 h-4 w-4" /> Volver
      </Button>
      <Card className="overflow-hidden shadow-xl">
        <div className="brand-gradient p-6 text-center text-white">
          <h1 className="mb-2 text-2xl font-bold">
            {method === 'transfermovil' ? 'Pago por Transfermóvil' : 'Pago por EnZona'}
          </h1>
          <p>Pedido #{String(order.id || '').slice(0, 8).toUpperCase()}</p>
        </div>
        <CardContent className="space-y-5 p-6">
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-900">
            <p className="font-semibold">Estado: pendiente de pago y revisión</p>
            <p className="mt-1 text-sm">
              Realiza la transferencia con los datos que aparecen abajo. El pedido no se confirmará automáticamente.
            </p>
          </div>
          <div className="space-y-2 rounded-lg border p-4">
            <p className="text-sm text-muted-foreground">
              {localPaymentAmountCUP != null
                ? 'Importe exacto a transferir (CUP)'
                : 'Importe no disponible'}
            </p>
            {localPaymentAmountCUP != null ? (
              <p className="text-2xl font-bold">
                {formatTotal(localPaymentAmountCUP, 'CUP')}
              </p>
            ) : (
              <p className="text-sm font-semibold text-red-600">
                No se puede calcular el importe en CUP de forma segura.
                No realices la transferencia. Vuelve atrás e intenta crear el pedido nuevamente.
              </p>
            )}
            {method === 'transfermovil' ? (
              <>
                <p><strong>Tarjeta receptora:</strong> {details.recipientNumber || 'No disponible'}</p>
                <p><strong>Titular:</strong> {details.recipientName || 'No disponible'}</p>
                <p><strong>Móvil de contacto:</strong> {details.recipientContactPhone || 'No configurado por el vendedor'}</p>
              </>
            ) : (
              <>
                <p><strong>Destinatario de EnZona:</strong> {details.recipient || 'No disponible'}</p>
                <p><strong>Tarjeta receptora:</strong> {details.cardNumber || 'No disponible'}</p>
                <p><strong>Móvil de contacto:</strong> {details.phone || 'No disponible'}</p>
              </>
            )}
            <p><strong>Referencia del pedido:</strong> {order.publicInvoiceId || order.id}</p>
          </div>
          <div className="space-y-3 rounded-lg border p-4">
            {order?.buyerTransactionReference && !editingReference ? (
              <div className="space-y-3">
                <p className="text-sm font-semibold">Referencia enviada</p>
                <p className="break-all rounded-md bg-muted p-3 font-mono text-sm">
                  {order.buyerTransactionReference}
                </p>
                {order.paymentStatus === 'pending_payment' && (
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    disabled={submittingReference}
                    onClick={() => {
                      setTransactionReference(order.buyerTransactionReference || '');
                      setEditingReference(true);
                    }}
                  >
                    ✏️ Corregir número de transacción
                  </Button>
                )}
              </div>
            ) : order.paymentStatus === 'pending_payment' ? (
              <form onSubmit={submitTransactionReference} className="space-y-3">
                <label htmlFor="transfer-transaction-reference" className="block text-sm font-semibold">
                  {order?.buyerTransactionReference
                    ? 'Introduce la referencia correcta'
                    : 'Referencia real de la transferencia'}
                </label>
                <input
                  id="transfer-transaction-reference"
                  type="text"
                  value={transactionReference}
                  onChange={(event) => setTransactionReference(event.target.value)}
                  maxLength={100}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="Ej.: número de transacción del comprobante"
                  disabled={submittingReference}
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                  required
                />
                <p className="text-xs text-muted-foreground">
                  Introduce el número de transacción del comprobante, no el número de pedido.
                </p>
                <Button
                  type="submit"
                  disabled={submittingReference || !transactionReference.trim()}
                  className="w-full"
                >
                  {submittingReference
                    ? 'Comprobando referencia…'
                    : order?.buyerTransactionReference
                      ? 'Actualizar referencia'
                      : 'Enviar referencia de pago'}
                </Button>
                {order?.buyerTransactionReference && (
                  <Button
                    type="button"
                    variant="ghost"
                    className="w-full"
                    disabled={submittingReference}
                    onClick={() => {
                      setTransactionReference(order.buyerTransactionReference || '');
                      setEditingReference(false);
                    }}
                  >
                    Cancelar corrección
                  </Button>
                )}
              </form>
            ) : (
              <p className="text-sm font-semibold text-green-700">
                El sistema registra este pedido como pagado. La referencia ya no se puede modificar.
              </p>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            Conserva el comprobante. La referencia se comparará con el SMS recibido por el sistema. Si falta información o hay discrepancias, el pedido seguirá pendiente de revisión. Un SMS por sí solo no constituye una prueba bancaria criptográfica.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={onCancel}>Volver al inicio</Button>
          </div>
        </CardContent>
      </Card>
    </section>
  );
};

const CryptoCheckout = ({ t, order, invoice, config, txHash, setTxHash, onSubmit, onCancel, submitting, onBack }) => {
  const [clockNow, setClockNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setClockNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  if (!order || !invoice) return null;

  const clockOffset = Number(invoice.serverClockOffsetMs);
  const effectiveServerNow = clockNow + (
    Number.isFinite(clockOffset) ? clockOffset : 0
  );
  const timeLeft = Date.parse(invoice.expiresAt) - effectiveServerNow;
  const expired = timeLeft <= 0;
  const minutes = Math.max(0, Math.ceil(timeLeft / 60000));
  const seconds = Math.max(0, Math.floor((timeLeft % 60000) / 1000));

  const formatAmount = (amountRaw, decimals = invoice.decimals) => {
    const raw = String(amountRaw ?? '');
    if (!/^\d+$/.test(raw) || !Number.isInteger(decimals) || decimals < 0) return '—';

    const padded = raw.padStart(decimals + 1, '0');
    const integerPart = decimals > 0 ? padded.slice(0, -decimals) : padded;
    let fractionalPart = decimals > 0
      ? padded.slice(-decimals)
      : '';

    if (String(invoice.originalOrderCurrency || '').toUpperCase() === 'CUP') {
      // Los pedidos CUP convertidos a cripto se generan con 4 decimales.
      fractionalPart = fractionalPart.slice(0, 4).padEnd(4, '0');
    } else {
      // Monedas distintas de CUP y facturas antiguas: formato anterior.
      fractionalPart = fractionalPart.replace(/0+$/, '');
      if (fractionalPart.length < 2) {
        fractionalPart = fractionalPart.padEnd(2, '0');
      }
    }

    const groupedInteger = integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return `${groupedInteger},${fractionalPart}`;
  };

  const copyToClipboard = (text, label) => {
    navigator.clipboard.writeText(text);
    toast.success(`${label} copiado al portapapeles`);
  };

  return (
    <section className="container mx-auto px-4 py-8 max-w-2xl">
      <Button variant="ghost" onClick={onBack} className="mb-4">
        <ArrowLeft className="h-4 w-4 mr-2" /> Volver
      </Button>

      <Card className="overflow-hidden shadow-xl">
        <div className="brand-gradient p-6 text-white text-center">
          <h1 className="text-2xl font-bold mb-2">Pago con Criptomonedas</h1>
          <p className="opacity-90">Pedido #{order.id.slice(0, 8).toUpperCase()}</p>
        </div>

        <CardContent className="p-6 space-y-6">
          {/* Status indicator */}
          <div className={`p-4 rounded-xl text-center ${expired ? 'bg-red-50 dark:bg-red-950/30 border border-red-200' : invoice.status === 'submitted' ? 'bg-amber-50 dark:bg-amber-950/30 border border-amber-200' : 'bg-blue-50 dark:bg-blue-950/30 border border-blue-200'}`}>
            {expired && (
              <div className="flex items-center justify-center gap-2 text-red-700 dark:text-red-300">
                <AlertCircle className="h-5 w-5" />
                <span className="font-semibold">Factura expirada</span>
              </div>
            )}
            {invoice.status === 'pending' && !expired && (
              <div className="flex items-center justify-center gap-2 text-blue-700 dark:text-blue-300">
                <Clock className="h-5 w-5 animate-pulse" />
                <span className="font-semibold">Pendiente de pago</span>
                <span className="font-mono bg-white/50 dark:bg-black/20 px-2 py-0.5 rounded">
                  {minutes}:{seconds.toString().padStart(2, '0')}
                </span>
              </div>
            )}
            {invoice.status === 'submitted' && (
              <div className="flex items-center justify-center gap-2 text-amber-700 dark:text-amber-300">
                <Loader2 className="h-5 w-5 animate-spin" />
                <span className="font-semibold">TxHash enviado - En verificación</span>
              </div>
            )}
            {invoice.status === 'approved' && (
              <div className="flex items-center justify-center gap-2 text-green-700 dark:text-green-300">
                <CheckCircle className="h-5 w-5" />
                <span className="font-semibold">Pago confirmado y aprobado</span>
              </div>
            )}
            {invoice.status === 'rejected' && (
              <div className="flex items-center justify-center gap-2 text-red-700 dark:text-red-300">
                <XCircle className="h-5 w-5" />
                <span className="font-semibold">Pago rechazado</span>
                {invoice.rejectReason && <span className="text-sm ml-2">{invoice.rejectReason}</span>}
              </div>
            )}
          </div>

          {/* Payment Details */}
          <div className="space-y-4 border-t border-b border-border py-4">
            <h3 className="font-semibold text-lg flex items-center gap-2">
              <CreditCard className="h-5 w-5" /> Detalles del pago
            </h3>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-muted-foreground">Moneda</p>
                <p className="font-semibold">{invoice.currency} ({invoice.network})</p>
              </div>
              <div>
                <p className="text-muted-foreground">Red</p>
                <p className="font-semibold">{config?.enabled?.find(n => n.key === invoice.network + '_' + invoice.currency)?.label || invoice.network}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Importe esperado</p>
                <p className="font-semibold text-xl">{formatAmount(invoice.expectedAmountRaw, invoice.decimals)} {invoice.currency}</p>
              </div>
              <div>
                <p className="text-muted-foreground">En unidades mínimas</p>
                <p className="font-mono text-xs break-all [overflow-wrap:anywhere] leading-relaxed">{invoice.expectedAmountRaw}</p>
              </div>
            </div>
          </div>

          {/* Receiver Address */}
          <div className="space-y-3 p-4 bg-muted/30 rounded-xl">
            <h3 className="font-semibold flex items-center gap-2">
              <Wallet className="h-5 w-5" /> Dirección receptora (solo depósito)
            </h3>
            <div className="flex gap-2 flex-wrap">
              <code className="flex-1 min-w-0 bg-background p-3 rounded border border-border text-sm font-mono break-all">{invoice.receiverAddress}</code>
              <Button variant="outline" size="sm" onClick={() => copyToClipboard(invoice.receiverAddress, 'Dirección')}>
                <Copy className="h-4 w-4 mr-1" /> Copiar
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Envía exactamente <b>{formatAmount(invoice.expectedAmountRaw, invoice.decimals)} {invoice.currency}</b> a esta dirección en la red <b>{invoice.network}</b>.
              <br />Contrato: <code className="text-xs font-mono break-all">{invoice.tokenContract}</code>
            </p>
          </div>

          {/* Order Summary */}
          <div className="space-y-2">
            <h3 className="font-semibold flex items-center gap-2">
              <ShoppingBag className="h-5 w-5" /> Resumen del pedido
            </h3>
            <div className="rounded-lg border border-border p-4">
              {order.items.map((item, i) => (
                <div key={i} className="flex justify-between text-sm py-1 border-b last:border-0">
                  <span>{item.productName} x{item.quantity}</span>
                  <span className="font-medium">{Number(item.lineTotal).toLocaleString('es-ES')} {item.currency}</span>
                </div>
              ))}
              <div className="flex justify-between font-semibold text-lg pt-2 border-t">
                <span>Total</span>
                <span>{Number(order.total).toLocaleString('es-ES')} {order.currency}</span>
              </div>
            </div>
          </div>

          {/* Submit TxHash */}
          {invoice.status === 'pending' && !expired && (
            <div className="space-y-3 p-4 bg-green-50 dark:bg-green-950/30 border border-green-200 rounded-xl">
              <h3 className="font-semibold flex items-center gap-2 text-green-700 dark:text-green-300">
                <Send className="h-5 w-5" /> Enviar hash de transacción
              </h3>
              <p className="text-sm text-green-600 dark:text-green-400">
                Después de enviar el pago desde tu wallet, copia el hash (TXID) del explorer y pégalo aquí.
              </p>
              <div className="flex gap-2">
                <Input
                  value={txHash}
                  onChange={(e) => setTxHash(e.target.value)}
                  placeholder="0x... o hash de Tron (64 hex)"
                  className="flex-1 font-mono text-sm"
                  disabled={submitting}
                />
                <Button onClick={onSubmit} disabled={submitting || !txHash.trim()} className="whitespace-nowrap">
                  {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4 mr-1" />} Enviar
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                El administrador verificará la transacción en el blockchain. No se marca pagado solo por enviar el hash.
              </p>
            </div>
          )}

          {invoice.status === 'submitted' && (
            <div className="space-y-2 p-4 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 rounded-xl">
              <h3 className="font-semibold flex items-center gap-2 text-amber-700 dark:text-amber-300">
                <Clock className="h-5 w-5" /> En verificación
              </h3>
              <p className="text-sm">Tu hash <code className="font-mono break-all">{invoice.txHash}</code> ha sido enviado.</p>
              <p className="text-sm text-amber-600 dark:text-amber-400">
                Un administrador lo verificará manualmente en el explorer ({({TRC20: 'Tronscan', ERC20: 'Etherscan', POLYGON: 'Polygonscan', BASE: 'Basescan', ARBITRUM: 'Arbiscan', BEP20: 'BscScan'}[invoice.network] || 'explorer')}).
                Recibirás notificación cuando se apruebe o rechace.
              </p>
            </div>
          )}

          {invoice.status === 'approved' && (
            <div className="space-y-2 p-4 bg-green-50 dark:bg-green-950/30 border border-green-200 rounded-xl">
              <h3 className="font-semibold flex items-center gap-2 text-green-700 dark:text-green-300">
                <CheckCircle className="h-5 w-5" /> ¡Pago confirmado!
              </h3>
              <p className="text-sm">Tu pedido ha sido marcado como <b>pagado</b>. El vendedor preparará tu pedido.</p>
              <p className="text-xs text-muted-foreground">Hash confirmado: <code className="font-mono break-all">{invoice.txHash}</code></p>
            </div>
          )}

          {invoice.status === 'rejected' && (
            <div className="space-y-2 p-4 bg-red-50 dark:bg-red-950/30 border border-red-200 rounded-xl">
              <h3 className="font-semibold flex items-center gap-2 text-red-700 dark:text-red-300">
                <XCircle className="h-5 w-5" /> Pago rechazado
              </h3>
              <p className="text-sm">Motivo: {invoice.rejectReason || 'No especificado'}</p>
              <p className="text-sm">El stock ha sido restaurado. Puedes crear un nuevo pedido.</p>
              <Button variant="outline" onClick={onCancel}>Volver al inicio</Button>
            </div>
          )}

          {expired && invoice.status === 'pending' && (
            <div className="space-y-2 p-4 bg-red-50 dark:bg-red-950/30 border border-red-200 rounded-xl">
              <h3 className="font-semibold flex items-center gap-2 text-red-700 dark:text-red-300">
                <AlertCircle className="h-5 w-5" /> Factura expirada
              </h3>
              <p className="text-sm">El tiempo para pagar ha terminado. El stock ha sido restaurado.</p>
              <Button variant="outline" onClick={onCancel}>Volver al inicio</Button>
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
};

const LegalDialog = ({ open, onOpenChange, kind, settings }) => {
  const titles = {
    privacy: 'Política de Privacidad',
    terms: 'Términos y Condiciones',
    contact: 'Contacto Oficial',
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{titles[kind] || ''}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 text-sm text-muted-foreground leading-relaxed">
          {kind === 'privacy' && (
            <>
              <p><b>UBIK2 YEMG</b> respeta tu privacidad. Esta política describe cómo recopilamos y usamos tu información.</p>
              <p><b>Información que recopilamos:</b> email, nombre de negocio, número de contacto (WhatsApp/Telegram/SMS), ubicación, productos publicados.</p>
              <p><b>Uso:</b> para mostrarte como vendedor a compradores potenciales y facilitar la conexión directa entre las partes.</p>
              <p><b>No compartimos</b> tu información con terceros sin tu consentimiento.</p>
              <p><b>Cookies:</b> usamos almacenamiento local para guardar tu sesión, idioma y favoritos.</p>
              <p><b>Contacto:</b> {settings?.contactEmail}</p>
            </>
          )}
          {kind === 'terms' && (
            <>
              <p>Al usar <b>UBIK2 YEMG</b> aceptas estos términos.</p>
              <p><b>1. Marketplace:</b> UBIK2 YEMG es una plataforma que conecta compradores y vendedores. No participamos en las transacciones.</p>
              <p><b>2. Contenido prohibido:</b> está prohibido publicar productos ilegales, armas, drogas, contenido para adultos, productos falsificados o información engañosa.</p>
              <p><b>3. Responsabilidad:</b> el vendedor es responsable de la calidad, descripción y entrega del producto. El comprador es responsable del pago acordado.</p>
              <p><b>4. Suscripciones:</b> el plan Premium es de pago mensual. Los pagos manuales son revisados por administradores.</p>
              <p><b>5. Reportes:</b> los usuarios pueden reportar publicaciones inapropiadas. Nos reservamos el derecho de eliminar contenido y suspender cuentas.</p>
              <p><b>6. Modificaciones:</b> nos reservamos el derecho de modificar estos términos.</p>
            </>
          )}
          {kind === 'contact' && settings && (
            <>
              <p>Para soporte, reclamaciones, negociaciones o reportes:</p>
              <a href={`tel:${settings.contactPhone}`} className="flex items-center gap-3 p-4 rounded-xl bg-muted hover:bg-muted/70 transition">
                <Phone className="h-5 w-5 text-[#1565C0]" />
                <div><div className="font-semibold text-foreground">Teléfono</div><div>{settings.contactPhone}</div></div>
              </a>
              <a href={`mailto:${settings.contactEmail}`} className="flex items-center gap-3 p-4 rounded-xl bg-muted hover:bg-muted/70 transition">
                <Mail className="h-5 w-5 text-[#1565C0]" />
                <div><div className="font-semibold text-foreground">Email</div><div className="break-all">{settings.contactEmail}</div></div>
              </a>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

const BusinessEditDialog = ({ biz, onClose, onSave, compressLogo, businessTypes = [] }) => {
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (biz) {
      // Pre-load existing values, defaulting new fields safely so admin can edit without losing data
      setForm({
        showContactsPublicly: true, // default visible
        cryptoEnabled: false, // requiere activación administrativa
        province: '', municipality: '', address: '', openingHours: '', closingHours: '', messenger: '',
        commissionRateBps: 300,
        taxPercent: 0,
        ...biz,
      });
    }
  }, [biz]);
  if (!biz || !form) return null;
  const hidingContacts = form.showContactsPublicly === false;
  const missing = hidingContacts ? [
    !form.province && 'provincia',
    !form.municipality && 'municipio',
    !form.address && 'dirección',
    !form.openingHours && 'horario apertura',
    !form.closingHours && 'horario cierre',
  ].filter(Boolean) : [];
  const handleSave = async () => {
    if (saving) return;
    if (!Number.isInteger(Number(form.commissionRateBps)) || Number(form.commissionRateBps) < 0 || Number(form.commissionRateBps) > 3000) {
      toast.error('La comisión debe estar entre 0 % y 30 %.');
      return;
    }
    if (!Number.isFinite(Number(form.taxPercent)) || Number(form.taxPercent) < 0 || Number(form.taxPercent) > 100) {
      toast.error('El impuesto general debe estar entre 0 % y 100 %.');
      return;
    }
    if (hidingContacts && missing.length) {
      toast.error(`Si ocultas los contactos debes agregar dirección física y horarios. Faltan: ${missing.join(', ')}.`);
      return;
    }
    setSaving(true);
    try {
      await onSave(biz.id, form);
    } catch (e) {
      toast.error(e?.message || 'No se pudo guardar el negocio.');
    } finally {
      setSaving(false);
    }
  };
  return (
    <Dialog open={!!biz} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Store className="h-5 w-5" /> Editar negocio
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <LogoUploader value={form.logo || ''} onChange={(v) => setForm({ ...form, logo: v })} compressLogo={compressLogo} />
          <div><Label>Nombre *</Label><Input value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label>Tipo de negocio</Label>
              <Select value={form.businessType || 'tienda'} onValueChange={(v) => setForm({ ...form, businessType: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {businessTypes.map((bt) => (<SelectItem key={bt.id} value={bt.id}>{bt.icon} {bt.name}</SelectItem>))}
                </SelectContent>
              </Select>
            </div>
            <div><Label>País</Label><Input value={form.country || ''} onChange={(e) => setForm({ ...form, country: e.target.value })} placeholder="Cuba" /></div>
          </div>
          <div><Label>Descripción</Label><Textarea value={form.description || ''} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} /></div>
          <div className="rounded-md border border-border p-3 space-y-2">
            <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer">
              <input type="checkbox" checked={form.sellingApproved === true} onChange={(e) => setForm({ ...form, sellingApproved: e.target.checked })} />
              Autorizar este negocio para vender
            </label>
            <p className="text-xs text-muted-foreground">Si está desactivado, el negocio no puede publicar productos ni recibir pedidos, aunque haya configurado métodos de pago.</p>
          </div>

          {/* === Privacy toggle === */}
          <div className="rounded-md border border-border bg-muted/30 p-3 space-y-2">
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#1565C0]" />
                <span className="text-sm font-semibold">Mostrar contactos públicamente</span>
              </div>
              <input
                type="checkbox"
                checked={form.showContactsPublicly !== false}
                onChange={(e) => setForm({ ...form, showContactsPublicly: e.target.checked })}
                className="h-4 w-4"
              />
            </label>
            <p className="text-[11px] text-muted-foreground">
              Si lo desactivas, los compradores verán: <b>productos, dirección, horarios y descripción</b>, pero <b>NO</b> verán tus contactos digitales. Útil para negocios físicos.
            </p>
            {hidingContacts && (
              <div className="text-[11px] bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-200 rounded p-2">
                ⚠️ Si ocultas los contactos debes agregar dirección física y horarios. {missing.length > 0 && <>Faltan: <b>{missing.join(', ')}</b>.</>}
              </div>
            )}
          </div>

          {/* El administrador siempre puede consultar y editar los contactos. */}
          <div className="rounded-md border border-border p-3 space-y-2">
            <p className="text-xs text-muted-foreground">Estos datos permanecen visibles para administración aunque los contactos estén ocultos a los compradores.</p>
              <div className="grid grid-cols-2 gap-2">
                <div><Label>WhatsApp</Label><Input value={form.whatsapp || ''} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} placeholder="+5355..." /></div>
                <div><Label>Telegram</Label><Input value={form.telegram || ''} onChange={(e) => setForm({ ...form, telegram: e.target.value })} placeholder="@usuario" /></div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div><Label>SMS</Label><Input value={form.sms || ''} onChange={(e) => setForm({ ...form, sms: e.target.value })} placeholder="+5355..." /></div>
                <div><Label>Messenger (URL)</Label><Input value={form.messenger || ''} onChange={(e) => setForm({ ...form, messenger: e.target.value })} placeholder="m.me/..." /></div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div><Label>Instagram</Label><Input value={form.instagram || ''} onChange={(e) => setForm({ ...form, instagram: e.target.value })} /></div>
                <div><Label>Facebook</Label><Input value={form.facebook || ''} onChange={(e) => setForm({ ...form, facebook: e.target.value })} /></div>
              </div>
          </div>

          {/* === Physical location (mandatory when hiding contacts) === */}
          <div className="grid grid-cols-2 gap-2">
            <div><Label>Provincia {hidingContacts && '*'}</Label><Input value={form.province || ''} onChange={(e) => setForm({ ...form, province: e.target.value })} placeholder="La Habana" /></div>
            <div><Label>Municipio {hidingContacts && '*'}</Label><Input value={form.municipality || ''} onChange={(e) => setForm({ ...form, municipality: e.target.value })} placeholder="Plaza" /></div>
          </div>
          <div><Label>Dirección exacta {hidingContacts && '*'}</Label><Input value={form.address || ''} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="Calle 23 e/ L y M" /></div>
          <div className="grid grid-cols-2 gap-2">
            <div><Label>Hora apertura {hidingContacts && '*'}</Label><Input type="time" value={form.openingHours || ''} onChange={(e) => setForm({ ...form, openingHours: e.target.value })} /></div>
            <div><Label>Hora cierre {hidingContacts && '*'}</Label><Input type="time" value={form.closingHours || ''} onChange={(e) => setForm({ ...form, closingHours: e.target.value })} /></div>
          </div>
          <div><Label>Ubicación / Ciudad (visible)</Label><Input value={form.location || ''} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="La Habana, Cuba" /></div>

          <div className="rounded-md border border-border bg-muted/30 p-3 space-y-2">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <span className="text-sm font-semibold">Aceptar pagos en criptomonedas</span>
              <input
                type="checkbox"
                checked={form.cryptoEnabled === true}
                onChange={(e) => setForm({ ...form, cryptoEnabled: e.target.checked })}
                className="h-4 w-4"
              />
            </label>
            <p className="text-[11px] text-muted-foreground">
              Permite pagar con USDT o USDC si la plataforma tiene redes habilitadas.
            </p>
          </div>
          <div className="rounded-md border border-border p-3 space-y-3">
            <h3 className="font-semibold">Pago por Transfermóvil</h3>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.transfermovilEnabled === true}
                onChange={(e) => setForm({ ...form, transfermovilEnabled: e.target.checked })}
              />
              Habilitar Transfermóvil
            </label>
            <div>
              <Label>Tarjeta receptora</Label>
              <Input
                value={form.transfermovilNumber || ''}
                maxLength={40}
                onChange={(e) => setForm({ ...form, transfermovilNumber: e.target.value })}
                placeholder="Número de la tarjeta que recibirá el pago"
              />
            </div>
            <div>
              <Label>Nombre del titular</Label>
              <Input
                value={form.transfermovilName || ''}
                maxLength={100}
                onChange={(e) => setForm({ ...form, transfermovilName: e.target.value })}
                placeholder="Nombre del titular"
              />
            </div>
            <div>
              <Label>Cuenta Transfermóvil (si corresponde)</Label>
              <Input value={form.transfermovilAccount || ""} maxLength={100} onChange={(e) => setForm({ ...form, transfermovilAccount: e.target.value })} placeholder="Cuenta receptora" />
            </div>
            <div>
              <Label>Móvil de contacto</Label>
              <Input
                type="tel"
                value={form.transfermovilContactPhone || ''}
                maxLength={30}
                onChange={(e) => setForm({ ...form, transfermovilContactPhone: e.target.value })}
                placeholder="Número de contacto visible para el comprador"
              />
            </div>
            <div>
              <Label>Móvil para verificar</Label>
              <Input
                type="tel"
                value={form.transfermovilVerificationPhone || ''}
                maxLength={30}
                onChange={(e) => setForm({ ...form, transfermovilVerificationPhone: e.target.value })}
                placeholder="Teléfono que recibe los SMS de Transfermóvil"
              />
            </div>
          </div>

          <div className="rounded-md border border-border p-3 space-y-3">
            <h3 className="font-semibold">Pago por EnZona</h3>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.enzonaEnabled === true}
                onChange={(e) => setForm({ ...form, enzonaEnabled: e.target.checked })}
              />
              Habilitar EnZona
            </label>
            <div>
              <Label>Destinatario EnZona</Label>
              <Input
                value={form.enzonaRecipient || ''}
                maxLength={150}
                onChange={(e) => setForm({ ...form, enzonaRecipient: e.target.value })}
                placeholder="Teléfono, cuenta o identificador receptor"
              />
            </div>
            <div>
              <Label>Número de tarjeta EnZona</Label>
              <Input
                type="text"
                inputMode="numeric"
                value={form.enzonaCardNumber || ''}
                maxLength={60}
                onChange={(e) => setForm({ ...form, enzonaCardNumber: e.target.value })}
                placeholder="Número de tarjeta receptora"
              />
            </div>
            <div>
              <Label>Móvil asociado a EnZona</Label>
              <Input
                type="tel"
                value={form.enzonaPhone || ''}
                maxLength={30}
                onChange={(e) => setForm({ ...form, enzonaPhone: e.target.value })}
                placeholder="Teléfono de contacto"
              />
            </div>
          </div>

          <div className="rounded-md border border-border bg-muted/30 p-3 space-y-2">
            <Label>Impuesto general del negocio (%)</Label>
            <Input
              type="number"
              min="0"
              max="100"
              step="0.01"
              value={form.taxPercent ?? 0}
              onChange={(e) => setForm({ ...form, taxPercent: e.target.value === '' ? '' : Number(e.target.value) })}
            />
            <p className="text-[11px] text-muted-foreground">
              Se aplica a pagos electrónicos. El pago por físico permanece exento.
            </p>
          </div>
          <div className="rounded-md border border-border bg-muted/30 p-3 space-y-2">
            <Label>Comisión por venta (%)</Label>
            <Input
              type="number"
              min="0"
              max="30"
              step="0.01"
              value={(Number(form.commissionRateBps ?? 300) / 100).toFixed(2)}
              onChange={(e) => setForm({ ...form, commissionRateBps: e.target.value === '' ? '' : Math.round(Number(e.target.value) * 100) })}
            />
            <p className="text-[11px] text-muted-foreground">
              Predeterminada: 3 %. Admite del 0 % al 30 %. El cambio solo afecta a nuevas facturas.
            </p>
          </div>
          <div className="rounded-md border border-border bg-muted/30 p-3 space-y-2">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <span className="text-sm font-semibold">Permitir entregas</span>
              <input
                type="checkbox"
                checked={form.deliveryEnabled === true}
                onChange={(e) => setForm({ ...form, deliveryEnabled: e.target.checked })}
                className="h-4 w-4"
              />
            </label>
            <p className="text-[11px] text-muted-foreground">
              Solo habilita entregas si el negocio está verificado. El vendedor configura su tarifa en CUP; el comprador necesita plan Premium.
            </p>
          </div>

          <div>
            <Label>Tarifa de entrega (CUP)</Label>
            <Input type="number" min="0" max="1000000" step="1" value={form.deliveryFeeCUP ?? 0} onChange={(e) => setForm({ ...form, deliveryFeeCUP: e.target.value === "" ? "" : Number(e.target.value) })} />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={!!form.verified} onChange={(e) => setForm({ ...form, verified: e.target.checked })} />
            <ShieldCheck className="h-4 w-4 text-[#1565C0]" /> Marcar como verificado
          </label>
          <Button onClick={handleSave} disabled={saving} className="w-full brand-gradient text-white">{saving ? 'Guardando…' : 'Guardar cambios'}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default App;
