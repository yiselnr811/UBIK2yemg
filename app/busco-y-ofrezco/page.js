'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRightLeft, Bell, Gift, HandHelping, Loader2, MapPin, MessageCircle, Plus, Search, Send, Tag, X } from 'lucide-react';
import { CUBA_PROVINCES, getCubanMunicipalities } from '@/lib/cuba-locations';

const CATEGORIES = [
  ['alimentos', 'Alimentos y productos básicos'],
  ['repuestos', 'Repuestos y vehículos'],
  ['tecnologia', 'Tecnología y electrodomésticos'],
  ['hogar', 'Hogar y muebles'],
  ['servicios', 'Servicios y reparaciones'],
  ['transporte', 'Transporte y logística'],
  ['viviendas', 'Viviendas y espacios'],
  ['agricultura', 'Agricultura y producción'],
  ['empleo', 'Empleo y oportunidades'],
  ['ropa', 'Ropa y artículos personales'],
  ['herramientas', 'Herramientas y equipos'],
  ['otros', 'Otros'],
];

const OPERATIONS = {
  busco: [['comprar', 'Comprar'], ['intercambiar', 'Intercambiar'], ['regalar', 'Recibir gratis'], ['prestar', 'Pedir prestado'], ['contratar', 'Contratar un servicio'], ['trabajar', 'Buscar trabajo']],
  ofrezco: [['vender', 'Vender'], ['intercambiar', 'Intercambiar'], ['regalar', 'Regalar'], ['prestar', 'Prestar'], ['trabajar', 'Ofrecer trabajo']],
};

const initialForm = {
  kind: 'busco',
  category: 'repuestos',
  operation: 'comprar',
  title: '',
  description: '',
  province: 'Camagüey',
  municipality: 'Camagüey',
  price: '',
  currency: 'CUP',
  quantity: '1',
  condition: 'no_aplica',
};

export default function BuscoYOfrezcoPage() {
  const [token, setToken] = useState('');
  const [publications, setPublications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [filterKind, setFilterKind] = useState('all');
  const [query, setQuery] = useState('');
  const [provinceFilter, setProvinceFilter] = useState('');
  const [form, setForm] = useState(initialForm);
  const [selected, setSelected] = useState(null);
  const [proposalMessage, setProposalMessage] = useState('');
  const [sendingProposal, setSendingProposal] = useState(false);
  const [myData, setMyData] = useState(null);
  const [showMine, setShowMine] = useState(false);
  const [notice, setNotice] = useState('');
  const [reportTarget, setReportTarget] = useState(null);
  const [reportReason, setReportReason] = useState('fraud');
  const [reportDetails, setReportDetails] = useState('');
  const [sendingReport, setSendingReport] = useState(false);

  const api = useCallback(async (path, options = {}) => {
    const response = await fetch('/api/' + path, {
      method: options.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      ...(options.body ? { body: JSON.stringify(options.body) } : {}),
      cache: 'no-store',
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'No se pudo completar la solicitud.');
    return data;
  }, [token]);

  const loadPublications = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (filterKind !== 'all') params.set('kind', filterKind);
      if (provinceFilter) params.set('province', provinceFilter);
      if (query.trim()) params.set('q', query.trim());
      const data = await api('busco/publications?' + params.toString());
      setPublications(data.publications || []);
    } catch (error) {
      setNotice(error.message);
    } finally {
      setLoading(false);
    }
  }, [api, filterKind, provinceFilter, query]);

  useEffect(() => {
    try { setToken(localStorage.getItem('ubik2_token') || ''); } catch {}
  }, []);

  useEffect(() => { loadPublications(); }, [loadPublications]);

  const municipalities = useMemo(() => getCubanMunicipalities(form.province), [form.province]);

  const updateForm = (key, value) => {
    setForm((current) => {
      const next = { ...current, [key]: value };
      if (key === 'kind') next.operation = OPERATIONS[value][0][0];
      if (key === 'province') next.municipality = getCubanMunicipalities(value)[0] || '';
      return next;
    });
  };

  const submitPublication = async (event) => {
    event.preventDefault();
    if (!token) {
      setNotice('Inicia sesión en UBIK2YEMG para publicar. Puedes explorar los anuncios sin iniciar sesión.');
      return;
    }
    setPublishing(true);
    setNotice('');
    try {
      const payload = {
        ...form,
        price: form.price.trim() ? Number(form.price) : undefined,
        quantity: Math.max(1, Number(form.quantity) || 1),
      };
      await api('busco/publications', { method: 'POST', body: payload });
      setForm(initialForm);
      setShowForm(false);
      setNotice('¡Publicación creada! Ya aparece en BUSCO Y OFREZCO.');
      await loadPublications();
    } catch (error) {
      setNotice(error.message);
    } finally {
      setPublishing(false);
    }
  };

  const openMine = async () => {
    if (!token) {
      setNotice('Inicia sesión para consultar tus publicaciones y propuestas.');
      return;
    }
    try {
      const data = await api('busco/mine');
      setMyData(data);
      setShowMine(true);
    } catch (error) { setNotice(error.message); }
  };

  const reviewProposal = async (proposalId, status) => {
    try {
      await api('busco/proposals/' + encodeURIComponent(proposalId), { method: 'PUT', body: { status } });
      const refreshed = await api('busco/mine');
      setMyData(refreshed);
      setNotice(status === 'accepted' ? 'Propuesta aceptada.' : 'Propuesta rechazada.');
    } catch (error) { setNotice(error.message); }
  };

  const closePublication = async (publicationId) => {
    try {
      await api('busco/publications/' + encodeURIComponent(publicationId), { method: 'PUT', body: { status: 'closed' } });
      const refreshed = await api('busco/mine');
      setMyData(refreshed);
      await loadPublications();
      setNotice('Publicación cerrada.');
    } catch (error) { setNotice(error.message); }
  };

  const sendProposal = async (event) => {
    event.preventDefault();
    if (!token) {
      setNotice('Inicia sesión para responder a una publicación.');
      return;
    }
    setSendingProposal(true);
    try {
      await api('busco/proposals', { method: 'POST', body: { publicationId: selected.id, message: proposalMessage } });
      setSelected(null);
      setProposalMessage('');
      setNotice('Propuesta enviada. El propietario podrá revisarla desde su cuenta.');
    } catch (error) { setNotice(error.message); }
    finally { setSendingProposal(false); }
  };

  const submitReport = async (event) => {
    event.preventDefault();
    if (!token) {
      setNotice('Inicia sesión para denunciar una publicación.');
      setReportTarget(null);
      return;
    }
    setSendingReport(true);
    try {
      await api('busco/reports', {
        method: 'POST',
        body: { publicationId: reportTarget.id, reason: reportReason, details: reportDetails },
      });
      setReportTarget(null);
      setReportDetails('');
      setNotice('Denuncia enviada. El equipo de UBIK2YEMG la revisará.');
    } catch (error) {
      setNotice(error.message);
    } finally {
      setSendingReport(false);
    }
  };

  const money = (item) => item.price == null ? '' : new Intl.NumberFormat('es-CU', { maximumFractionDigits: 2 }).format(item.price) + ' ' + (item.currency || 'CUP');

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto max-w-6xl px-4 py-5 sm:py-8">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <Link href="/" className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-emerald-700 dark:text-slate-300">
            <ArrowLeft className="h-4 w-4" /> Volver a UBIK2YEMG
          </Link>
          <button onClick={openMine} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold hover:border-emerald-500 dark:border-slate-700 dark:bg-slate-900">
            Mis publicaciones y propuestas
          </button>
        </div>

        <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-800 via-emerald-700 to-blue-800 p-5 text-white shadow-lg sm:p-8">
          <div className="max-w-3xl">
            <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold tracking-wide">
              <HandHelping className="h-4 w-4" /> MÓDULO DE UBIK2YEMG
            </div>
            <h1 className="text-3xl font-black tracking-tight sm:text-4xl">BUSCO Y OFREZCO</h1>
            <p className="mt-2 max-w-2xl text-sm text-white/90 sm:text-base">Publica lo que necesitas o lo que tienes. Conectamos personas, comercios y oportunidades en toda Cuba.</p>
            <div className="mt-5 flex flex-wrap gap-2">
              <button onClick={() => { setForm({ ...initialForm, kind: 'busco' }); setShowForm(true); }} className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-bold text-emerald-800 shadow hover:bg-emerald-50">
                <Search className="h-4 w-4" /> Publicar BUSCO
              </button>
              <button onClick={() => { setForm({ ...initialForm, kind: 'ofrezco', operation: 'vender' }); setShowForm(true); }} className="inline-flex items-center gap-2 rounded-xl border border-white/70 bg-white/10 px-4 py-3 text-sm font-bold text-white hover:bg-white/20">
                <Plus className="h-4 w-4" /> Publicar OFREZCO
              </button>
            </div>
          </div>
        </section>

        {notice && <div role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-100">{notice}</div>}

        {showForm && (
          <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-xl font-bold">Crear publicación</h2>
              <button onClick={() => setShowForm(false)} aria-label="Cerrar formulario" className="rounded-lg p-2 hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-5 w-5" /></button>
            </div>
            <form onSubmit={submitPublication} className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-medium">Tipo de publicación
                <select value={form.kind} onChange={(e) => updateForm('kind', e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-3 dark:border-slate-700 dark:bg-slate-950">
                  <option value="busco">BUSCO</option><option value="ofrezco">OFREZCO</option>
                </select>
              </label>
              <label className="text-sm font-medium">Modalidad
                <select value={form.operation} onChange={(e) => updateForm('operation', e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-3 dark:border-slate-700 dark:bg-slate-950">
                  {OPERATIONS[form.kind].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <label className="text-sm font-medium">Categoría
                <select value={form.category} onChange={(e) => updateForm('category', e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-3 dark:border-slate-700 dark:bg-slate-950">
                  {CATEGORIES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <label className="text-sm font-medium">Título
                <input required minLength={4} maxLength={120} value={form.title} onChange={(e) => updateForm('title', e.target.value)} placeholder="Ej. Busco batería para moto Suzuki AX100" className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-3 dark:border-slate-700 dark:bg-slate-950" />
              </label>
              <label className="text-sm font-medium sm:col-span-2">Descripción
                <textarea required minLength={8} maxLength={2000} rows={3} value={form.description} onChange={(e) => updateForm('description', e.target.value)} placeholder="Explica las características, condiciones o detalles importantes..." className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-3 dark:border-slate-700 dark:bg-slate-950" />
              </label>
              <label className="text-sm font-medium">Provincia
                <select value={form.province} onChange={(e) => updateForm('province', e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-3 dark:border-slate-700 dark:bg-slate-950">
                  {CUBA_PROVINCES.map((value) => <option key={value}>{value}</option>)}
                </select>
              </label>
              <label className="text-sm font-medium">Municipio
                <select value={form.municipality} onChange={(e) => updateForm('municipality', e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-3 dark:border-slate-700 dark:bg-slate-950">
                  {municipalities.map((value) => <option key={value}>{value}</option>)}
                </select>
              </label>
              <label className="text-sm font-medium">Precio (opcional)
                <input type="number" min="0.01" step="0.01" value={form.price} onChange={(e) => updateForm('price', e.target.value)} placeholder="Déjalo vacío si no aplica" className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-3 dark:border-slate-700 dark:bg-slate-950" />
              </label>
              <label className="text-sm font-medium">Moneda
                <select value={form.currency} onChange={(e) => updateForm('currency', e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-3 dark:border-slate-700 dark:bg-slate-950">
                  {['CUP', 'MLC', 'USD', 'EUR'].map((value) => <option key={value}>{value}</option>)}
                </select>
              </label>
              <label className="text-sm font-medium">Cantidad
                <input type="number" min="1" max="100000" value={form.quantity} onChange={(e) => updateForm('quantity', e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-3 dark:border-slate-700 dark:bg-slate-950" />
              </label>
              <label className="text-sm font-medium">Estado del artículo
                <select value={form.condition} onChange={(e) => updateForm('condition', e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-3 dark:border-slate-700 dark:bg-slate-950">
                  <option value="no_aplica">No aplica</option><option value="nuevo">Nuevo</option><option value="usado">Usado</option>
                </select>
              </label>
              <div className="flex items-end sm:col-span-2">
                <button disabled={publishing} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 font-bold text-white hover:bg-emerald-800 disabled:opacity-60 sm:w-auto">
                  {publishing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Publicar gratis
                </button>
              </div>
            </form>
          </section>
        )}

        {showMine && myData && (
          <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-bold">Mi actividad</h2><button onClick={() => setShowMine(false)} className="text-sm text-emerald-700">Cerrar</button></div>
            <h3 className="mb-2 font-semibold">Mis publicaciones ({myData.publications?.length || 0})</h3>
            {(myData.publications || []).map((item) => <div key={item.id} className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800"><div><strong>{item.title}</strong><span className="ml-2 text-xs text-slate-500">{item.status}</span></div>{item.status === 'active' && <button onClick={() => closePublication(item.id)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold dark:border-slate-600">Cerrar publicación</button>}</div>)}
            <h3 className="mb-2 mt-4 font-semibold">Propuestas recibidas ({myData.incomingProposals?.length || 0})</h3>
            {(myData.incomingProposals || []).map((item) => <div key={item.id} className="mb-2 rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800"><div className="flex flex-wrap justify-between gap-2"><strong>{item.publicationTitle}</strong><span className="text-xs text-slate-500">{item.status}</span></div><p className="mt-1">{item.message}</p>{item.status === 'pending' && <div className="mt-3 flex gap-2"><button onClick={() => reviewProposal(item.id, 'accepted')} className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white">Aceptar</button><button onClick={() => reviewProposal(item.id, 'rejected')} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold dark:border-slate-600">Rechazar</button></div>}</div>)}
            <h3 className="mb-2 mt-4 font-semibold">Propuestas enviadas ({myData.outgoingProposals?.length || 0})</h3>
            {(myData.outgoingProposals || []).map((item) => <div key={item.id} className="mb-2 rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800"><strong>{item.publicationTitle}</strong><p className="mt-1">{item.message}</p><span className="text-xs text-slate-500">Estado: {item.status}</span></div>)}
          </section>
        )}

        <section className="mt-7">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div><h2 className="text-2xl font-extrabold">Oportunidades publicadas</h2><p className="mt-1 text-sm text-slate-500">Solicitudes y ofertas activas en Cuba.</p></div>
            <span className="text-sm text-slate-500">{publications.length} resultados</span>
          </div>
          <div className="mb-4 grid gap-2 rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-[1fr_190px_190px]">
            <div className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar necesidad, producto o servicio..." className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-950" /></div>
            <select value={filterKind} onChange={(e) => setFilterKind(e.target.value)} className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"><option value="all">BUSCO y OFREZCO</option><option value="busco">Solo BUSCO</option><option value="ofrezco">Solo OFREZCO</option></select>
            <select value={provinceFilter} onChange={(e) => setProvinceFilter(e.target.value)} className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"><option value="">Toda Cuba</option>{CUBA_PROVINCES.map((value) => <option key={value}>{value}</option>)}</select>
          </div>
          {loading ? <div className="flex items-center justify-center gap-2 py-12 text-slate-500"><Loader2 className="h-5 w-5 animate-spin" /> Cargando publicaciones...</div> : publications.length === 0 ? <div className="rounded-2xl border border-dashed border-slate-300 py-12 text-center text-slate-500 dark:border-slate-700">Todavía no hay publicaciones con estos filtros. ¡Puedes ser el primero!</div> : (
            <div className="grid gap-3 md:grid-cols-2">
              {publications.map((item) => (
                <article key={item.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <span className={`rounded-full px-3 py-1 text-xs font-bold ${item.kind === 'busco' ? 'bg-emerald-100 text-emerald-800' : 'bg-blue-100 text-blue-800'}`}>{item.kind === 'busco' ? 'BUSCO' : 'OFREZCO'}</span>
                    <span className="text-xs text-slate-500">{CATEGORIES.find(([value]) => value === item.category)?.[1] || item.category}</span>
                  </div>
                  <h3 className="text-lg font-bold">{item.title}</h3>
                  <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-sm text-slate-600 dark:text-slate-300">{item.description}</p>
                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{item.municipality}, {item.province}</span>
                    <span className="inline-flex items-center gap-1"><Tag className="h-3.5 w-3.5" />{item.operation}</span>
                    {money(item) && <strong className="text-emerald-700 dark:text-emerald-400">{money(item)}</strong>}
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
                    <span className="text-xs text-slate-500">{item.authorName || 'Usuario UBIK2YEMG'}</span>
                    <div className="flex items-center gap-2">
                      <button onClick={() => { setReportTarget(item); setReportReason('fraud'); setReportDetails(''); }} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-600 hover:border-rose-400 hover:text-rose-700 dark:border-slate-700 dark:text-slate-300">Denunciar</button>
                      <button onClick={() => { setSelected(item); setProposalMessage(''); }} className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 dark:bg-slate-700"><MessageCircle className="h-4 w-4" /> Responder</button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {reportTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <form onSubmit={submitReport} className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl dark:bg-slate-900">
              <div className="mb-3 flex items-start justify-between gap-3">
                <div><h2 className="text-lg font-bold">Denunciar publicación</h2><p className="mt-1 text-sm text-slate-500">{reportTarget.title}</p></div>
                <button type="button" onClick={() => setReportTarget(null)} aria-label="Cerrar"><X className="h-5 w-5" /></button>
              </div>
              <label className="block text-sm font-medium">Motivo
                <select value={reportReason} onChange={(e) => setReportReason(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-3 dark:border-slate-700 dark:bg-slate-950">
                  <option value="fraud">Posible estafa o fraude</option>
                  <option value="misleading">Información engañosa</option>
                  <option value="prohibited">Producto o servicio prohibido</option>
                  <option value="spam">Spam o publicación repetida</option>
                  <option value="other">Otro motivo</option>
                </select>
              </label>
              <label className="mt-3 block text-sm font-medium">Detalles (opcional)
                <textarea rows={3} maxLength={1000} value={reportDetails} onChange={(e) => setReportDetails(e.target.value)} placeholder="Explica brevemente el problema..." className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-3 text-sm dark:border-slate-700 dark:bg-slate-950" />
              </label>
              <button disabled={sendingReport} className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-rose-700 px-4 py-3 font-bold text-white disabled:opacity-60">{sendingReport ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Enviar denuncia</button>
              <p className="mt-2 text-xs text-slate-500">Puedes denunciar cada publicación una sola vez. Las denuncias son privadas.</p>
            </form>
          </div>
        )}

        {selected && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <form onSubmit={sendProposal} className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl dark:bg-slate-900">
              <div className="mb-3 flex items-start justify-between gap-3"><div><h2 className="text-lg font-bold">Responder publicación</h2><p className="mt-1 text-sm text-slate-500">{selected.title}</p></div><button type="button" onClick={() => setSelected(null)} aria-label="Cerrar"><X className="h-5 w-5" /></button></div>
              <textarea required minLength={3} maxLength={1000} rows={4} value={proposalMessage} onChange={(e) => setProposalMessage(e.target.value)} placeholder="Escribe tu propuesta o pregunta..." className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm dark:border-slate-700 dark:bg-slate-950" />
              <button disabled={sendingProposal} className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 font-bold text-white disabled:opacity-60">{sendingProposal ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Enviar propuesta</button>
              <p className="mt-2 text-xs text-slate-500">La propuesta se envía de forma privada dentro de UBIK2YEMG.</p>
            </form>
          </div>
        )}

        <footer className="mt-10 border-t border-slate-200 pt-5 text-center text-xs text-slate-500 dark:border-slate-800">
          BUSCO Y OFREZCO by YEMG · Módulo de UBIK2YEMG · Cuba
        </footer>
      </div>
    </main>
  );
}
