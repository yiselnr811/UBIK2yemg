'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Search, Smartphone, ShieldCheck, Code2, Globe2 } from 'lucide-react';

const TEXT = {
  es: {
    eyebrow: 'UBIK2YEMG Apps', title: 'Aplicaciones que te hacen la vida más fácil',
    subtitle: 'Descubre herramientas, juegos y soluciones Android de desarrolladores independientes.',
    search: 'Buscar aplicaciones o paquetes...', all: 'Todas', empty: 'Todavía no hay aplicaciones publicadas.',
    loading: 'Cargando catálogo...', error: 'No se pudo cargar el catálogo.',
    developers: 'Publica tu aplicación', verified: 'Publicación revisada manualmente',
    secure: 'Descargas de versiones aprobadas', categories: 'Categorías',
  },
  en: {
    eyebrow: 'UBIK2YEMG Apps', title: 'Apps that make life easier',
    subtitle: 'Discover Android tools, games and solutions from independent developers.',
    search: 'Search apps or package names...', all: 'All', empty: 'No apps have been published yet.',
    loading: 'Loading catalog...', error: 'The catalog could not be loaded.',
    developers: 'Publish your app', verified: 'Every release is manually reviewed',
    secure: 'Approved versions only', categories: 'Categories',
  },
};
const CATEGORIES = [
  ['games','🎮','Juegos','Games'],['education','📚','Educación','Education'],
  ['productivity','🧰','Productividad','Productivity'],['finance','💳','Finanzas','Finance'],
  ['business','🏪','Negocios','Business'],['tools','🔧','Herramientas','Tools'],
  ['communication','💬','Comunicación','Communication'],['entertainment','🎬','Entretenimiento','Entertainment'],
  ['ai','✨','Inteligencia artificial','Artificial intelligence'],['other','📦','Otros','Other'],
];

export default function AppsMarketplacePage() {
  const [lang,setLang] = useState('es');
  const [apps,setApps] = useState([]);
  const [query,setQuery] = useState('');
  const [category,setCategory] = useState('');
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  const t = TEXT[lang];

  useEffect(() => {
    const saved = localStorage.getItem('ubik2_lang');
    if (saved === 'en') setLang('en');
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const params = new URLSearchParams();
    if (query.trim()) params.set('q',query.trim());
    if (category) params.set('category',category);
    fetch('/api/apps?' + params.toString(), { headers: { Accept: 'application/json' } })
      .then(async r => { const data = await r.json(); if (!r.ok) throw new Error(data.error || t.error); return data; })
      .then(data => { if (active) { setApps(data.apps || []); setError(''); } })
      .catch(() => { if (active) setError(t.error); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [query,category,t.error]);

  return (
    <main className="min-h-screen bg-background text-foreground">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4">
          <Link href="/" className="font-bold tracking-tight text-primary">UBIK2YEMG</Link>
          <div className="flex items-center gap-3">
            <Link href="/developers" className="text-sm font-semibold text-primary">{t.developers}</Link>
            <button onClick={() => setLang(lang === 'es' ? 'en' : 'es')} className="rounded-lg border px-3 py-2 text-sm" aria-label="Change language">
              <Globe2 className="mr-1 inline h-4 w-4"/>{lang.toUpperCase()}
            </button>
          </div>
        </div>
      </header>
      <section className="brand-gradient text-white">
        <div className="mx-auto max-w-7xl px-4 py-14 md:py-20">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-sm"><Smartphone className="h-4 w-4"/>{t.eyebrow}</div>
          <h1 className="max-w-3xl text-3xl font-extrabold leading-tight md:text-5xl">{t.title}</h1>
          <p className="mt-4 max-w-2xl text-base text-white/90 md:text-lg">{t.subtitle}</p>
          <div className="mt-8 flex max-w-2xl items-center gap-2 rounded-xl bg-white p-2 text-slate-900 shadow-lg">
            <Search className="ml-2 h-5 w-5 text-slate-500"/>
            <input value={query} onChange={e=>setQuery(e.target.value)} placeholder={t.search} className="min-w-0 flex-1 bg-transparent px-2 py-3 text-sm outline-none"/>
          </div>
        </div>
      </section>
      <section className="mx-auto max-w-7xl px-4 py-8">
        <div className="mb-6 flex flex-wrap gap-2">
          <button onClick={()=>setCategory('')} className={`rounded-full border px-4 py-2 text-sm ${!category?'border-primary bg-primary text-white':'bg-card'}`}>{t.all}</button>
          {CATEGORIES.map(([id,icon,es,en])=><button key={id} onClick={()=>setCategory(id)} className={`rounded-full border px-4 py-2 text-sm ${category===id?'border-primary bg-primary text-white':'bg-card'}`}>{icon} {lang==='es'?es:en}</button>)}
        </div>
        <div className="mb-6 grid gap-3 sm:grid-cols-2">
          <div className="flex items-center gap-3 rounded-xl border bg-card p-4"><ShieldCheck className="h-7 w-7 text-emerald-600"/><div><p className="font-semibold">{t.verified}</p><p className="text-sm text-muted-foreground">{t.secure}</p></div></div>
          <div className="flex items-center gap-3 rounded-xl border bg-card p-4"><Code2 className="h-7 w-7 text-primary"/><div><p className="font-semibold">{t.developers}</p><p className="text-sm text-muted-foreground">{lang==='es'?'Centro de desarrolladores y publicación':'Developer center and publishing'}</p></div></div>
        </div>
        {loading ? <p className="py-16 text-center text-muted-foreground">{t.loading}</p> :
          error ? <p role="alert" className="py-16 text-center text-red-600">{error}</p> :
          apps.length === 0 ? <div className="rounded-2xl border border-dashed py-16 text-center"><Smartphone className="mx-auto mb-3 h-10 w-10 text-muted-foreground"/><p className="font-semibold">{t.empty}</p></div> :
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{apps.map(app=><Link key={app.id} href={`/apps/${app.slug}`} className="rounded-2xl border bg-card p-5 transition hover:-translate-y-0.5 hover:shadow-lg"><div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary"><Smartphone className="h-6 w-6"/></div><h2 className="font-bold">{app.title?.[lang] || app.title?.es}</h2><p className="mt-1 text-sm text-muted-foreground">{app.summary?.[lang] || app.summary?.es}</p><p className="mt-4 text-xs text-muted-foreground">{app.packageName}</p></Link>)}</div>
        }
      </section>
    </main>
  );
}
