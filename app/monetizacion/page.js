'use client';

import { useCallback, useEffect, useState } from 'react';
import { Megaphone, Users, Wallet, RefreshCw, PlusCircle, ExternalLink } from 'lucide-react';

const inputClass = 'w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white';
const cardClass = 'rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-950';

export default function MonetizacionPage() {
  const [token, setToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [advertiser, setAdvertiser] = useState(null);
  const [campaigns, setCampaigns] = useState([]);
  const [brandCampaigns, setBrandCampaigns] = useState([]);
  const [adminReview, setAdminReview] = useState(null);
  const [affiliate, setAffiliate] = useState(null);
  const [links, setLinks] = useState([]);
  const [commissions, setCommissions] = useState([]);
  const [payouts, setPayouts] = useState([]);
  const [availableBalances, setAvailableBalances] = useState({ CUP: 0, USDC: 0 });
  const [affiliateRates, setAffiliateRates] = useState({ marketplaceBps: 200, advertisingBps: 1000, brandCampaignBps: 1000, attributionDays: 30 });
  const [affiliateRateForm, setAffiliateRateForm] = useState({ marketplaceBps: '200', advertisingBps: '1000', brandCampaignBps: '1000' });
  const [monetizationFeatures, setMonetizationFeatures] = useState({ affiliatesEnabled: false, advertisingEnabled: false, brandCampaignsEnabled: false });
  const [advertiserForm, setAdvertiserForm] = useState({ name: '', kind: 'external_brand', contactEmail: '', website: '' });
  const [campaignForm, setCampaignForm] = useState({ name: '', format: 'banner', currency: 'CUP', budget: '', headline: '', description: '', imageUrl: '', targetUrl: '', startAt: '', endAt: '' });
  const [payoutForm, setPayoutForm] = useState({ amount: '', currency: 'CUP', method: 'transfermovil', destination: '' });
  const [brandForm, setBrandForm] = useState({ title: '', description: '', objective: 'sales', currency: 'CUP', budget: '', startsAt: '', endsAt: '' });

  const activeAffiliateCode = () => {
    const code = window.localStorage.getItem('ubik2_affiliate_code') || '';
    const savedAt = Number(window.localStorage.getItem('ubik2_affiliate_at') || 0);
    return code && savedAt && Date.now() - savedAt <= 30 * 86400000 ? code : undefined;
  };

  const api = useCallback(async (path, options = {}) => {
    const response = await fetch('/api/' + path, {
      method: options.method || 'GET',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: options.body ? JSON.stringify(options.body) : undefined,
      cache: 'no-store',
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'No se pudo completar la operación.');
    return data;
  }, [token]);

  const refresh = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const publicFeatureSettings = await api('monetization/features');
      setMonetizationFeatures({
        affiliatesEnabled: false, advertisingEnabled: false, brandCampaignsEnabled: false,
        ...(publicFeatureSettings.features || {}),
      });
      const [a, c, f, b, bm] = await Promise.all([
        api('advertisers'),
        api('ads/campaigns'),
        api('affiliates/dashboard'),
        api('brand-campaigns'),
        api('brand-campaigns/mine'),
      ]);
      setAdvertiser(a.advertiser || null);
      setCampaigns(c.campaigns || []);
      setBrandCampaigns([...new Map([...(b.campaigns || []), ...(bm.campaigns || [])].map((item) => [item.id, item])).values()]);
      setAffiliate(f.affiliate || null);
      setLinks(f.links || []);
      setCommissions(f.commissions || []);
      setPayouts(f.payouts || []);
      setAvailableBalances({ CUP: Number(f.availableBalances?.CUP || 0), USDC: Number(f.availableBalances?.USDC || 0) });
      if (f.rates) { setAffiliateRates(f.rates); setAffiliateRateForm({ marketplaceBps: String(f.rates.marketplaceBps), advertisingBps: String(f.rates.advertisingBps), brandCampaignBps: String(f.rates.brandCampaignBps) }); }
      try {
        setAdminReview(await api('admin/monetization/review'));
        const settings = await api('admin/monetization/settings');
        if (settings.rates) { setAffiliateRates(settings.rates); setAffiliateRateForm({ marketplaceBps: String(settings.rates.marketplaceBps), advertisingBps: String(settings.rates.advertisingBps), brandCampaignBps: String(settings.rates.brandCampaignBps) }); }
        if (settings.features) setMonetizationFeatures({ affiliatesEnabled: false, advertisingEnabled: false, brandCampaignsEnabled: false, ...settings.features });
      } catch { setAdminReview(null); }
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }, [api, token]);

  useEffect(() => {
    const saved = window.localStorage.getItem('ubik2_token') || '';
    setToken(saved);
  }, []);

  useEffect(() => { if (token) refresh(); }, [token, refresh]);

  async function submitAdvertiser(event) {
    event.preventDefault(); setMessage('Enviando solicitud…');
    try {
      const result = await api('advertisers', { method: 'POST', body: advertiserForm });
      setAdvertiser(result.advertiser); setMessage('Solicitud de anunciante enviada. Estado: ' + result.advertiser.status);
    } catch (error) { setMessage(error.message); }
  }

  async function submitCampaign(event) {
    event.preventDefault(); setMessage('Creando campaña…');
    try {
      const result = await api('ads/campaigns', { method: 'POST', body: {
        name: campaignForm.name, format: campaignForm.format, currency: campaignForm.currency,
        budget: Number(campaignForm.budget), startAt: campaignForm.startAt, endAt: campaignForm.endAt,
        creative: { headline: campaignForm.headline, description: campaignForm.description, imageUrl: campaignForm.imageUrl, targetUrl: campaignForm.targetUrl },
        ...(activeAffiliateCode() ? { affiliateCode: activeAffiliateCode() } : {}),
      }});
      setCampaigns((old) => [result.campaign, ...old]); setMessage('Campaña creada. Registra el pago para enviarla a revisión.');
    } catch (error) { setMessage(error.message); }
  }

  async function submitBrandCampaign(event) {
    event.preventDefault(); setMessage('Enviando campaña de marca…');
    try {
      const result = await api('brand-campaigns', { method: 'POST', body: { ...brandForm, budget: Number(brandForm.budget), ...(activeAffiliateCode() ? { affiliateCode: activeAffiliateCode() } : {}) } });
      setMessage('Campaña de marca enviada a revisión.'); setBrandCampaigns((old) => [result.campaign, ...old]);
    } catch (error) { setMessage(error.message); }
  }

  async function saveAffiliateRates(event) {
    event.preventDefault(); setMessage('Guardando porcentajes de afiliación…');
    try {
      const rates = { marketplaceBps: Number(affiliateRateForm.marketplaceBps), advertisingBps: Number(affiliateRateForm.advertisingBps), brandCampaignBps: Number(affiliateRateForm.brandCampaignBps) };
      const result = await api('admin/monetization/settings', { method: 'PUT', body: { rates } });
      setAffiliateRates(result.rates);
      setAffiliateRateForm({ marketplaceBps: String(result.rates.marketplaceBps), advertisingBps: String(result.rates.advertisingBps), brandCampaignBps: String(result.rates.brandCampaignBps) });
      setMessage('Porcentajes guardados correctamente.');
    } catch (error) { setMessage(error.message); }
  }

  async function saveMonetizationFeatures(nextFeatures) {
    setMonetizationFeatures(nextFeatures);
    setMessage('Guardando controles de monetización…');
    try {
      const result = await api('admin/monetization/settings', { method: 'PUT', body: { features: nextFeatures } });
      setMonetizationFeatures({ affiliatesEnabled: true, advertisingEnabled: true, brandCampaignsEnabled: true, ...(result.features || nextFeatures) });
      setMessage('Controles de monetización actualizados.');
    } catch (error) {
      setMessage(error.message);
      await refresh();
    }
  }

  async function reviewAdmin(path, status) {
    try { await api(path, { method: 'PUT', body: { status } }); setMessage('Revisión guardada.'); await refresh(); }
    catch (error) { setMessage(error.message); }
  }

  async function submitBrandPayment(campaign) {
    const method = window.prompt('Método de pago: escribe usdc o transfermovil');
    if (!method) return;
    const reference = window.prompt('Introduce la referencia o hash del pago');
    if (!reference) return;
    try {
      await api('brand-campaigns/' + campaign.id + '/payment', { method: 'POST', body: { method, reference } });
      setMessage('Pago de campaña de marca enviado para verificación.'); await refresh();
    } catch (error) { setMessage(error.message); }
  }

  async function joinBrandCampaign(id) {
    try { await api('brand-campaigns/' + id + '/join', { method: 'POST', body: {} }); setMessage('Solicitud de participación enviada.'); }
    catch (error) { setMessage(error.message); }
  }

  async function submitAffiliate(event) {
    event.preventDefault(); setMessage('Activando afiliación…');
    try { const result = await api('affiliates/register', { method: 'POST', body: {} }); setAffiliate(result.affiliate); setMessage('Perfil de afiliado activado.'); await refresh(); }
    catch (error) { setMessage(error.message); }
  }

  async function createLink() {
    setMessage('Generando enlace…');
    try { const result = await api('affiliates/links', { method: 'POST', body: { destinationType: 'marketplace' } }); setLinks((old) => [result.link, ...old]); setMessage('Enlace de afiliado creado.'); }
    catch (error) { setMessage(error.message); }
  }

  async function requestPayout(event) {
    event.preventDefault();
    const amount = Number(payoutForm.amount);
    const available = Number(availableBalances[payoutForm.currency] || 0);
    if (!Number.isFinite(amount) || amount <= 0 || amount > available) {
      setMessage('El importe supera el saldo disponible en ' + payoutForm.currency + '.');
      return;
    }
    setMessage('Enviando solicitud de retiro…');
    try { await api('affiliates/payouts', { method: 'POST', body: { ...payoutForm, amount } }); setMessage('Retiro enviado a revisión administrativa.'); await refresh(); }
    catch (error) { setMessage(error.message); }
  }

  async function submitAdPayment(campaign) {
    const method = window.prompt('Método de pago: escribe usdc o transfermovil');
    if (!method) return;
    const reference = window.prompt('Introduce la referencia o hash del pago');
    if (!reference) return;
    try {
      await api('ads/campaigns/' + campaign.id + '/payment', { method: 'POST', body: { method, reference } });
      setMessage('Comprobante enviado para verificación.'); await refresh();
    } catch (error) { setMessage(error.message); }
  }

  if (!token) return <main className="mx-auto max-w-3xl p-5"><section className={cardClass}><h1 className="text-2xl font-bold">Centro de monetización UBIK2</h1><p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Inicia sesión en UBIK2 YEMG para administrar anuncios, campañas y afiliación.</p><a className="mt-4 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-white" href="/">Ir al marketplace <ExternalLink size={16}/></a></section></main>;

  return <main className="mx-auto max-w-5xl space-y-5 p-4 sm:p-6">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div><p className="text-xs font-semibold uppercase tracking-widest text-blue-600">UBIK2 YEMG</p><h1 className="text-2xl font-bold text-slate-900 dark:text-white">Centro de monetización</h1><p className="text-sm text-slate-500">Publicidad, campañas comerciales y afiliados.</p></div>
      <button onClick={refresh} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm dark:border-slate-700"><RefreshCw size={16}/>{loading ? 'Actualizando…' : 'Actualizar'}</button>
    </header>
    {message && <p role="status" className="rounded-xl bg-blue-50 p-3 text-sm text-blue-900 dark:bg-blue-950 dark:text-blue-100">{message}</p>}
    {monetizationFeatures.advertisingEnabled && (
    <section className={cardClass}>
      <div className="mb-3 flex items-center gap-2"><Megaphone className="text-blue-600"/><h2 className="text-lg font-semibold">Perfil de anunciante</h2></div>
      {advertiser ? <p className="text-sm"><strong>{advertiser.name}</strong> · Estado: <strong>{advertiser.status}</strong> · Tipo: {advertiser.kind === 'external_brand' ? 'Marca externa' : 'Negocio del marketplace'}</p> :
        <form onSubmit={submitAdvertiser} className="grid gap-3 sm:grid-cols-2">
          <input className={inputClass} placeholder="Nombre comercial o marca" required value={advertiserForm.name} onChange={e=>setAdvertiserForm({...advertiserForm,name:e.target.value})}/>
          <select className={inputClass} value={advertiserForm.kind} onChange={e=>setAdvertiserForm({...advertiserForm,kind:e.target.value})}><option value="external_brand">Marca externa</option><option value="marketplace_business">Negocio de UBIK2</option></select>
          <input className={inputClass} type="email" placeholder="Correo de contacto" value={advertiserForm.contactEmail} onChange={e=>setAdvertiserForm({...advertiserForm,contactEmail:e.target.value})}/>
          <input className={inputClass} placeholder="Sitio web (opcional)" value={advertiserForm.website} onChange={e=>setAdvertiserForm({...advertiserForm,website:e.target.value})}/>
          <button className="rounded-xl bg-blue-600 px-4 py-2 font-medium text-white sm:col-span-2">Solicitar registro de anunciante</button>
        </form>}
    </section>
    )}
    {monetizationFeatures.advertisingEnabled && (
    <section className={cardClass}>
      <div className="mb-3 flex items-center gap-2"><Megaphone className="text-blue-600"/><h2 className="text-lg font-semibold">Crear publicidad</h2></div>
      <form onSubmit={submitCampaign} className="grid gap-3 sm:grid-cols-2">
        <input className={inputClass} required placeholder="Nombre de campaña" value={campaignForm.name} onChange={e=>setCampaignForm({...campaignForm,name:e.target.value})}/>
        <select className={inputClass} value={campaignForm.format} onChange={e=>setCampaignForm({...campaignForm,format:e.target.value})}><option value="banner">Banner</option><option value="sponsored_product">Producto patrocinado</option><option value="featured_business">Negocio destacado</option><option value="sponsored_post">Publicación patrocinada</option><option value="promotion">Promoción</option></select>
        <select className={inputClass} value={campaignForm.currency} onChange={e=>setCampaignForm({...campaignForm,currency:e.target.value})}><option value="CUP">CUP</option><option value="USDC">USDC</option></select>
        <input className={inputClass} type="number" min="0.01" step="0.01" required placeholder="Presupuesto" value={campaignForm.budget} onChange={e=>setCampaignForm({...campaignForm,budget:e.target.value})}/>
        <input className={inputClass} required placeholder="Título del anuncio" value={campaignForm.headline} onChange={e=>setCampaignForm({...campaignForm,headline:e.target.value})}/>
        <input className={inputClass} placeholder="URL de imagen (opcional)" value={campaignForm.imageUrl} onChange={e=>setCampaignForm({...campaignForm,imageUrl:e.target.value})}/>
        <input className={inputClass} required type="url" placeholder="URL de destino https://" value={campaignForm.targetUrl} onChange={e=>setCampaignForm({...campaignForm,targetUrl:e.target.value})}/>
        <input className={inputClass} placeholder="Descripción" value={campaignForm.description} onChange={e=>setCampaignForm({...campaignForm,description:e.target.value})}/>
        <label className="text-xs text-slate-500">Inicio<input className={inputClass} type="datetime-local" required value={campaignForm.startAt} onChange={e=>setCampaignForm({...campaignForm,startAt:e.target.value})}/></label>
        <label className="text-xs text-slate-500">Finalización<input className={inputClass} type="datetime-local" required value={campaignForm.endAt} onChange={e=>setCampaignForm({...campaignForm,endAt:e.target.value})}/></label>
        <button className="rounded-xl bg-blue-600 px-4 py-2 font-medium text-white sm:col-span-2">Crear campaña</button>
      </form>
      <div className="mt-4 space-y-2">{campaigns.map(c=><article key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-sm dark:border-slate-800"><div><strong>{c.name}</strong><p className="text-xs text-slate-500">{c.budget} {c.currency} · {c.status} · Pago: {c.paymentStatus}</p></div>{c.status==='draft' && <button onClick={()=>submitAdPayment(c)} className="rounded-lg border px-3 py-2 dark:border-slate-700">Enviar pago</button>}</article>)}</div>
    </section>
    )}
    {monetizationFeatures.brandCampaignsEnabled && (
    <section className={cardClass}>
      <div className="mb-3 flex items-center gap-2"><Megaphone className="text-blue-600"/><h2 className="text-lg font-semibold">UBIK2 Campaigns · Marcas y colaboraciones</h2></div>
      {advertiser?.status === 'approved' && <form onSubmit={submitBrandCampaign} className="grid gap-3 sm:grid-cols-2">
        <input className={inputClass} required placeholder="Nombre de la campaña" value={brandForm.title} onChange={e=>setBrandForm({...brandForm,title:e.target.value})}/>
        <select className={inputClass} value={brandForm.objective} onChange={e=>setBrandForm({...brandForm,objective:e.target.value})}><option value="sales">Ventas</option><option value="traffic">Tráfico</option><option value="awareness">Reconocimiento de marca</option><option value="engagement">Interacción</option></select>
        <textarea className={inputClass+" sm:col-span-2"} required placeholder="Describe la promoción y condiciones" value={brandForm.description} onChange={e=>setBrandForm({...brandForm,description:e.target.value})}/>
        <select className={inputClass} value={brandForm.currency} onChange={e=>setBrandForm({...brandForm,currency:e.target.value})}><option value="CUP">CUP</option><option value="USDC">USDC</option></select>
        <input className={inputClass} type="number" min="0.01" step="0.01" required placeholder="Presupuesto" value={brandForm.budget} onChange={e=>setBrandForm({...brandForm,budget:e.target.value})}/>
        <label className="text-xs text-slate-500">Inicio<input className={inputClass} type="datetime-local" required value={brandForm.startsAt} onChange={e=>setBrandForm({...brandForm,startsAt:e.target.value})}/></label>
        <label className="text-xs text-slate-500">Finalización<input className={inputClass} type="datetime-local" required value={brandForm.endsAt} onChange={e=>setBrandForm({...brandForm,endsAt:e.target.value})}/></label>
        <button className="rounded-xl bg-blue-600 px-4 py-2 text-white sm:col-span-2">Crear campaña de marca</button>
      </form>}
      <div className="mt-3 space-y-2">{brandCampaigns.map(c=><article key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-sm dark:border-slate-800"><div><strong>{c.title}</strong><p className="text-xs text-slate-500">{c.objective} · {c.budget} {c.currency} · {c.status} · Pago: {c.paymentStatus || '—'}</p></div>{c.status==='draft' && c.ownerUserId && <button onClick={()=>submitBrandPayment(c)} className="rounded-lg border px-3 py-2 dark:border-slate-700">Enviar pago</button>}{c.status==='active' && <button onClick={()=>joinBrandCampaign(c.id)} className="rounded-lg border px-3 py-2 dark:border-slate-700">Solicitar participación</button>}</article>)}</div>
    </section>
    )}
    {monetizationFeatures.affiliatesEnabled && (
    <section className={cardClass}>
      <div className="mb-3 flex items-center gap-2"><Users className="text-blue-600"/><h2 className="text-lg font-semibold">Programa de afiliados</h2></div>
      <div className="mb-3 grid gap-2 rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-900 sm:grid-cols-3">
        <p>Marketplace: <strong>{(affiliateRates.marketplaceBps / 100).toFixed(2)}%</strong></p>
        <p>Publicidad: <strong>{(affiliateRates.advertisingBps / 100).toFixed(2)}%</strong></p>
        <p>Campañas de marcas: <strong>{(affiliateRates.brandCampaignBps / 100).toFixed(2)}%</strong></p>
        <p className="sm:col-span-3 text-xs text-slate-500">Atribución válida durante 30 días. Las comisiones se calculan sobre el importe elegible sin impuestos ni gastos de entrega en ventas del marketplace.</p>
      </div>
      {!affiliate ? <button onClick={submitAffiliate} className="rounded-xl bg-blue-600 px-4 py-2 text-white">Activar mi perfil de afiliado</button> : <>
        <div className="mb-3 grid gap-2 text-sm sm:grid-cols-2">
          <p>Estado: <strong>{affiliate.status}</strong></p>
          <p>Disponible en CUP: <strong>{Number(availableBalances.CUP || 0).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} CUP</strong></p>
          <p>Disponible en USDC: <strong>{Number(availableBalances.USDC || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 6 })} USDC</strong></p>
        </div>
        <button onClick={createLink} className="mb-3 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-white"><PlusCircle size={16}/>Crear enlace</button>
        <div className="space-y-2">{links.map(link=><div key={link.id} className="break-all rounded-xl border p-3 text-sm dark:border-slate-800"><a className="text-blue-600 underline" href={link.url || ('/?ref='+link.code)}>{link.url || link.code}</a><p className="text-xs text-slate-500">{link.clicks || 0} clics</p></div>)}</div>
        <form onSubmit={requestPayout} className="mt-4 grid gap-2 sm:grid-cols-2">
          <input className={inputClass} type="number" min="0.01" step="0.01" required placeholder="Importe a retirar" value={payoutForm.amount} onChange={e=>setPayoutForm({...payoutForm,amount:e.target.value})}/>
          <label className="text-xs text-slate-500">Moneda · Disponible: {Number(availableBalances[payoutForm.currency] || 0).toLocaleString(payoutForm.currency === 'CUP' ? 'es-ES' : 'en-US', { minimumFractionDigits: 2, maximumFractionDigits: payoutForm.currency === 'CUP' ? 2 : 6 })} {payoutForm.currency}<select className={inputClass} value={payoutForm.currency} onChange={e=>setPayoutForm({...payoutForm,currency:e.target.value})}><option value="CUP">CUP</option><option value="USDC">USDC</option></select></label>
          <input className={inputClass} required placeholder="Método de pago" value={payoutForm.method} onChange={e=>setPayoutForm({...payoutForm,method:e.target.value})}/>
          <input className={inputClass} required placeholder="Destino de pago" value={payoutForm.destination} onChange={e=>setPayoutForm({...payoutForm,destination:e.target.value})}/>
          <button className="rounded-xl border px-4 py-2 sm:col-span-2 dark:border-slate-700"><Wallet size={16} className="mr-2 inline"/>Solicitar retiro</button>
        </form>
        <div className="mt-4 space-y-2">
          <h3 className="text-sm font-semibold">Historial de comisiones ({commissions.length})</h3>
          {commissions.length === 0 ? <p className="text-xs text-slate-500">Todavía no tienes comisiones registradas.</p> : commissions.map(item => <div key={item.id} className="flex flex-wrap justify-between gap-2 rounded-xl border p-3 text-sm dark:border-slate-800"><span>{item.sourceType === 'marketplace' ? 'Marketplace' : item.sourceType === 'advertising' ? 'Publicidad' : 'Campaña de marca'} · {item.status}</span><strong>{Number(item.amount || 0).toLocaleString('es-ES')} {item.currency}</strong></div>)}
        </div>
        <div className="mt-3 text-xs text-slate-500">Retiros solicitados: {payouts.length}</div>
      </>}
    </section>
    )}
    {adminReview && <section className={cardClass}>
      <h2 className="mb-3 text-lg font-semibold">Administración · Controles de monetización</h2>
      <p className="mb-3 text-xs text-slate-500">Desactivar una modalidad bloquea nuevas altas, campañas o atribuciones de comisiones. No elimina los registros ni modifica saldos ya generados.</p>
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        {[
          ['affiliatesEnabled', 'Programa de afiliados'],
          ['advertisingEnabled', 'Publicidad contratada'],
          ['brandCampaignsEnabled', 'Campañas de marcas'],
        ].map(([key, label]) => <label key={key} className="flex items-center gap-3 rounded-xl border p-3 text-sm dark:border-slate-700">
          <input type="checkbox" className="h-5 w-5" checked={!!monetizationFeatures[key]} onChange={(e) => saveMonetizationFeatures({ ...monetizationFeatures, [key]: e.target.checked })}/>
          <span>{label}<strong className="ml-2">{monetizationFeatures[key] ? 'Activa' : 'Desactivada'}</strong></span>
        </label>)}
      </div>
      <h2 className="mb-3 text-lg font-semibold">Administración · Porcentajes de afiliación</h2>
      <form onSubmit={saveAffiliateRates} className="mb-5 grid gap-3 sm:grid-cols-3">
        <label className="text-xs text-slate-500">Marketplace (%)<input className={inputClass} type="number" min="0" max="30" step="0.01" required value={(Number(affiliateRateForm.marketplaceBps) / 100).toString()} onChange={e=>setAffiliateRateForm({...affiliateRateForm,marketplaceBps:String(Number(e.target.value)*100)})}/></label>
        <label className="text-xs text-slate-500">Publicidad contratada (%)<input className={inputClass} type="number" min="0" max="30" step="0.01" required value={(Number(affiliateRateForm.advertisingBps) / 100).toString()} onChange={e=>setAffiliateRateForm({...affiliateRateForm,advertisingBps:String(Number(e.target.value)*100)})}/></label>
        <label className="text-xs text-slate-500">Campañas de marcas (%)<input className={inputClass} type="number" min="0" max="30" step="0.01" required value={(Number(affiliateRateForm.brandCampaignBps) / 100).toString()} onChange={e=>setAffiliateRateForm({...affiliateRateForm,brandCampaignBps:String(Number(e.target.value)*100)})}/></label>
        <button className="rounded-xl bg-blue-600 px-4 py-2 text-white sm:col-span-3">Guardar porcentajes</button>
      </form>
      <h2 className="mb-3 text-lg font-semibold">Administración · Revisiones de monetización</h2>
      {[['Anunciantes',adminReview.advertisers,'advertisers'],['Pagos publicitarios',adminReview.payments,'payments'],['Campañas publicitarias',adminReview.campaigns,'campaigns'],['Campañas de marca',adminReview.brandCampaigns,'brand-campaigns'],['Comisiones afiliadas',adminReview.commissions,'commissions'],['Retiros afiliados',adminReview.payouts,'payouts']].map(([label,items,kind])=><div key={kind} className="mb-4"><h3 className="mb-2 text-sm font-semibold">{label} ({items?.length || 0})</h3>{(items||[]).map(item=><div key={item.id} className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-sm dark:border-slate-800"><span>{item.name || item.title || item.reference || item.id} · {item.amount ? item.amount+' '+(item.currency||'') : item.status}</span><div className="flex gap-2">{kind==='payouts' && item.status==='approved' ? <button onClick={()=>reviewAdmin('admin/monetization/payouts/'+item.id,'paid')} className="rounded-lg bg-blue-600 px-3 py-1.5 text-white">Marcar pagado</button> : <><button onClick={()=>reviewAdmin('admin/monetization/'+kind+'/'+item.id,kind==='advertisers'?'approved':kind==='payments'?'verified':kind==='payouts'?'approved':kind==='commissions'?'approved':'active')} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-white">Aprobar</button>{item.status!=='approved' && <button onClick={()=>reviewAdmin('admin/monetization/'+kind+'/'+item.id,'rejected')} className="rounded-lg border px-3 py-1.5 dark:border-slate-700">Rechazar</button>}</>}</div></div>)}</div>)}
    </section>}
    <p className="text-xs text-slate-500">Las campañas requieren aprobación del anunciante, verificación del pago y moderación antes de publicarse. Las comisiones afiliadas solo se liquidarán tras confirmar una compra válida.</p>
  </main>;
}
