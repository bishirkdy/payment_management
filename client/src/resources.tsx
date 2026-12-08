import { useEffect, useState, type FormEvent } from 'react';
import { api, apiBlob, apiUpload, type Row } from './api';
import { ExportCsv, Input, Notice, Section, Table, useLedger, useSave } from './v212';

const kinds = ['Office Assets', 'Documents & Registers', 'Printable Files'] as const;
export function Resources() {
  const { data } = useLedger('/resources');
  const { save, message } = useSave();
  const [search, setSearch] = useState<Record<string,string>>({});
  const [names, setNames] = useState<Record<string,string>>({});
  const [qty, setQty] = useState<Record<string,string>>({});
  const [file, setFile] = useState<File | null>(null);
  const [editing, setEditing] = useState<Row | null>(null);
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState<string[]>([]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const submit = async (e: FormEvent, kind: string) => {
    e.preventDefault();
    const name = names[kind]?.trim() || '';
    if (!name) return;
    let saved = false;
    if (editing?.kind === kind) {
      if (kind === 'Printable Files' && file) {
        const form = new FormData(); form.set('name', name); form.set('file', file);
        saved = !!(await apiUpload(`/resources/${editing._id}/file`, form));
      } else saved = await save(api(`/resources/${editing._id}`, 'PATCH', { name, ...(kind !== 'Printable Files' ? { qty: Number(qty[kind] || 0) } : {}) }));
    } else {
      const form = new FormData();
      form.set('kind', kind); form.set('name', name); form.set('qty', qty[kind] || '0');
      if (kind === 'Printable Files' && file) form.set('file', file);
      saved = !!(await apiUpload('/resources', form));
    }
    if (saved) { setEditing(null); setNames(prev => ({ ...prev, [kind]: '' })); setQty(prev => ({ ...prev, [kind]: '' })); setFile(null); }
  };
  const open = async (resource: Row) => {
    try { setError(''); setPreview(URL.createObjectURL(await apiBlob(`/resources/${resource._id}/file`))); }
    catch (err) { setError((err as Error).message); }
  };
  const download = async (resource: Row) => {
    try {
      setError(''); const blob = await apiBlob(`/resources/${resource._id}/file`);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = resource.fileName || 'document.pdf'; anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) { setError((err as Error).message); }
  };
  const report = kinds.map(k => ({ name:k, rows: (data || []).filter(r => r.kind === k) }));
  return <div className="space-y-5">
    <div className="no-print rounded-2xl bg-gradient-to-r from-[#123b50] to-[#087e83] p-6 text-white"><h2 className="font-serif text-2xl font-bold">Resources</h2><p>Office inventory, registers, and printable PDF files</p></div>
    <div className="no-print"><Notice text={message || error} /></div>
    <div className="no-print grid gap-4 lg:grid-cols-3">{kinds.map((kind, i) => {
      const rows = (data || []).filter(r => r.kind === kind && r.name.toLowerCase().includes((search[kind] || '').toLowerCase()));
      return <section key={kind} className={`v248-resource-card space-y-3 rounded-2xl border border-slate-200 p-4 shadow-sm ${['bg-gradient-to-br from-blue-50 to-white','bg-gradient-to-br from-emerald-50 to-white','bg-gradient-to-br from-violet-50 to-white'][i]}`}>
        <h3 className="text-lg font-bold text-[#153b50]">{kind}</h3>
        <form className="space-y-3" onSubmit={e => void submit(e, kind)}>
          <Input label="Name" required value={names[kind] || ''} onChange={v => setNames(prev => ({ ...prev, [kind]: v }))} />
          {kind !== 'Printable Files' ? <Input label="Quantity" type="number" value={qty[kind] || ''} onChange={v => setQty(prev => ({ ...prev, [kind]: v }))} /> : <label><span className="label">{editing ? 'Replace PDF (optional)' : 'Attach PDF (up to 5 MB)'}</span><input type="file" accept="application/pdf,.pdf" required={!editing} className="field" onChange={e => setFile(e.target.files?.[0] || null)} /></label>}
          <div className="flex gap-2"><button className="btn" type="submit">{editing?.kind === kind ? 'Save' : 'Add'}</button>{editing?.kind === kind && <button type="button" className="ghost" onClick={() => { setEditing(null); setNames(prev => ({ ...prev, [kind]: '' })); }}>Cancel</button>}</div>
        </form>
        <Input label="Search" value={search[kind] || ''} onChange={v => setSearch(prev => ({ ...prev, [kind]: v }))} />
        <button type="button" className="ghost w-full" onClick={() => setExpanded(current => current.includes(kind) ? current.filter(k => k !== kind) : [...current, kind])}>{expanded.includes(kind) ? 'Hide Full List' : `View Full List (${rows.length})`}</button>
        {expanded.includes(kind) && <div className="max-h-80 overflow-auto">{rows.map(r => <div className="border-b py-2" key={r._id}><strong>{r.name}</strong><p className="text-xs">{kind === 'Printable Files' ? r.fileName : `Quantity ${r.qty}`}</p><div className="flex flex-wrap gap-2"><button type="button" className="ghost" onClick={() => { setEditing(r); setNames(prev => ({ ...prev, [kind]: r.name })); setQty(prev => ({ ...prev, [kind]: String(r.qty || 0) })); }}>Edit</button><button type="button" className="ghost" onClick={() => { if (confirm(`Delete ${r.name}?`)) void save(api(`/resources/${r._id}`, 'DELETE')); }}>Delete</button>{r.fileId && <><button type="button" className="ghost" onClick={() => void open(r)}>Open / Print</button><button type="button" className="ghost" onClick={() => void download(r)}>Download</button></>}</div></div>)}{!rows.length && <p>No records</p>}</div>}
      </section>;
    })}</div>
    <Section title="Complete Resources Report · All Three Lists"><div className="flex flex-wrap gap-2 no-print"><ExportCsv name="complete-resources" headers={['Category','Name','Quantity / File']} rows={report.flatMap(g => g.rows.map(r => [g.name,r.name,r.kind === 'Printable Files' ? r.fileName || '' : r.qty]))} /><button type="button" className="ghost" onClick={() => window.print()}>Print / Save as PDF</button></div><div className="grid gap-4 lg:grid-cols-3">{report.map(g => <div key={g.name}><h3 className="font-bold text-[#155e75]">{g.name}</h3><Table headers={['Name','Quantity / File']} rows={g.rows.map(r => [r.name,r.kind === 'Printable Files' ? r.fileName : r.qty])} /></div>)}</div></Section>
    {preview && <div className="fixed inset-0 z-50 flex flex-col bg-slate-950/80 p-3" role="dialog" aria-modal="true" aria-label="Printable PDF"><div className="mb-2 flex justify-end gap-2"><button type="button" className="btn" onClick={() => { const frame = document.querySelector<HTMLIFrameElement>('#v248-pdf-preview'); frame?.contentWindow?.print(); }}>Print</button><button type="button" className="ghost" onClick={() => setPreview('')}>Close</button></div><iframe id="v248-pdf-preview" title="PDF preview" className="min-h-0 w-full flex-1 bg-white" src={preview} /></div>}
  </div>;
}
