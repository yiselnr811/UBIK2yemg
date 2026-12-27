'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, BadgeCheck, Building2, Code2, Globe2, ShieldCheck } from 'lucide-react';

const copy = {
  es: {
    title:'Centro de desarrolladores', intro:'Publica aplicaciones Android en UBIK2YEMG Apps.',
    note:'La solicitud será revisada por nuestro equipo. No podrás publicar ni subir archivos hasta que tu perfil sea aprobado.',
    name:'Nombre público o estudio', kind:'Tipo de cuenta', individual:'Persona', company:'Empresa',
    country:'País', email:'Correo de contacto', website:'Sitio web (opcional)', accept:'Acepto las condiciones para desarrolladores y la política de publicación.',
    submit:'Enviar solicitud', login:'Inicia sesión en UBIK2YEMG para solicitar acceso.',
    pending:'Tu solicitud está pendiente de revisión.', approved:'Tu perfil está aprobado. Ya puedes registrar aplicaciones.',
    rejected:'Tu solicitud no fue aprobada. Contacta con soporte para conocer el motivo.',
    error:'No se pudo completar la operación.', success:'Solicitud enviada correctamente.',
    back:'Volver a la tienda', apps:'Ir a mis aplicaciones', status:'Estado del perfil',
  },
  en: {
    title:'Developer Center', intro:'Publish Android apps on UBIK2YEMG Apps.',
    note:'Your application will be reviewed by our team. Publishing and file uploads remain unavailable until approval.',
    name:'Public name or studio', kind:'Account type', individual:'Individual', company:'Company',
    country:'Country', email:'Contact email', website:'Website (optional)', accept:'I accept the developer terms and publishing policy.',
    submit:'Submit application', login:'Sign in to UBIK2YEMG to request developer access.',
    pending:'Your application is awaiting review.', approved:'Your profile is approved. You can register apps.',
    rejected:'Your application was not approved. Contact support for details.',
    error:'The operation could not be completed.', success:'Application submitted successfully.',
    back:'Back to store', apps:'Go to my apps', status:'Profile status',
  },
};

export default function DevelopersPage(){
  const [lang,setLang]=useState('es');
  const [token,setToken]=useState('');
  const [profile,setProfile]=useState(null);
  const [form,setForm]=useState({displayName:'',accountKind:'individual',country:'',contactEmail:'',website:'',acceptedTerms:false});
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const t=copy[lang];
  useEffect(()=>{
    const saved=localStorage.getItem('ubik2_lang');
    if(saved==='en')setLang('en');
    const auth=localStorage.getItem('ubik2_token')||'';
    setToken(auth);
    if(auth)fetch('/api/developer/profile',{headers:{Authorization:`Bearer ${auth}`}})
      .then(r=>r.json()).then(d=>{if(d.profile)setProfile(d.profile);}).catch(()=>{});
  },[]);
  const submit=async(e)=>{
    e.preventDefault();setBusy(true);setMessage('');
    try{
      const r=await fetch('/api/developer/profile',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify(form)});
      const d=await r.json();
      if(!r.ok)throw new Error(d.error||t.error);
      setProfile(d.profile);setMessage(t.success);
    }catch(err){setMessage(err.message||t.error);}
    finally{setBusy(false);}
  };
  return <main className="min-h-screen bg-background text-foreground">
    <header className="border-b bg-card"><div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4"><Link href="/apps" className="font-bold text-primary">UBIK2YEMG Apps</Link><button onClick={()=>setLang(lang==='es'?'en':'es')} className="rounded-lg border px-3 py-2 text-sm"><Globe2 className="mr-1 inline h-4 w-4"/>{lang.toUpperCase()}</button></div></header>
    <section className="mx-auto max-w-4xl px-4 py-10">
      <Link href="/apps" className="mb-6 inline-flex items-center gap-2 text-sm text-primary"><ArrowLeft className="h-4 w-4"/>{t.back}</Link>
      <div className="rounded-2xl border bg-card p-6 shadow-sm md:p-8">
        <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary"><Code2 className="h-7 w-7"/></div>
        <h1 className="text-3xl font-extrabold">{t.title}</h1><p className="mt-2 text-muted-foreground">{t.intro}</p>
        <div className="my-6 flex gap-3 rounded-xl bg-primary/5 p-4 text-sm"><ShieldCheck className="h-5 w-5 shrink-0 text-primary"/><p>{t.note}</p></div>
        {!token ? <p className="rounded-xl border p-4">{t.login} <Link href="/" className="font-semibold text-primary">UBIK2YEMG</Link></p> :
          profile ? <div className="space-y-4"><div className="rounded-xl border p-4"><p className="text-sm text-muted-foreground">{t.status}</p><p className="mt-1 flex items-center gap-2 text-lg font-bold"><BadgeCheck className="h-5 w-5 text-primary"/>{profile.status}</p><p className="mt-2 text-sm text-muted-foreground">{profile.status==='approved'?t.approved:profile.status==='rejected'?t.rejected:t.pending}</p></div>{profile.status==='approved'&&<Link href="/developer/apps" className="inline-flex rounded-lg bg-primary px-5 py-3 font-semibold text-white">{t.apps}</Link>}</div> :
          <form onSubmit={submit} className="grid gap-4 md:grid-cols-2">
            <label className="grid gap-1 text-sm font-medium md:col-span-2">{t.name}<input required minLength={2} maxLength={80} value={form.displayName} onChange={e=>setForm({...form,displayName:e.target.value})} className="rounded-lg border bg-background px-3 py-3 font-normal"/></label>
            <label className="grid gap-1 text-sm font-medium">{t.kind}<select value={form.accountKind} onChange={e=>setForm({...form,accountKind:e.target.value})} className="rounded-lg border bg-background px-3 py-3 font-normal"><option value="individual">{t.individual}</option><option value="company">{t.company}</option></select></label>
            <label className="grid gap-1 text-sm font-medium">{t.country}<input required maxLength={80} value={form.country} onChange={e=>setForm({...form,country:e.target.value})} className="rounded-lg border bg-background px-3 py-3 font-normal"/></label>
            <label className="grid gap-1 text-sm font-medium">{t.email}<input required type="email" maxLength={254} value={form.contactEmail} onChange={e=>setForm({...form,contactEmail:e.target.value})} className="rounded-lg border bg-background px-3 py-3 font-normal"/></label>
            <label className="grid gap-1 text-sm font-medium">{t.website}<input type="url" value={form.website} onChange={e=>setForm({...form,website:e.target.value})} className="rounded-lg border bg-background px-3 py-3 font-normal"/></label>
            <label className="flex items-start gap-3 text-sm md:col-span-2"><input required type="checkbox" checked={form.acceptedTerms} onChange={e=>setForm({...form,acceptedTerms:e.target.checked})} className="mt-1"/>{t.accept}</label>
            {message&&<p role="status" className="text-sm text-primary md:col-span-2">{message}</p>}
            <button disabled={busy} className="rounded-lg bg-primary px-5 py-3 font-semibold text-white disabled:opacity-50 md:col-span-2">{busy?'...':t.submit}</button>
          </form>}
      </div>
    </section>
  </main>;
}
