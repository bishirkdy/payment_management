import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, paise, rupees, today, type Row } from './api';
import { ExportCsv, Input, Notice, Section, Table, useLedger, useSave } from './v212';

function useOffices() {
  const { data: me } = useQuery<{ id: string; role: string; cashier?: boolean; profileId?: string }>({ queryKey: ['me'], queryFn: () => api('/auth/me') });
  const { data: profiles } = useLedger('/profiles?limit=100');
  return { me, offices: (profiles || []).filter(p => String(p.work?.department || '').trim().toLowerCase() === 'office') };
}
function OfficePicker({ value, onChange, offices }: { value: string; onChange: (v: string) => void; offices: Row[] }) {
  return <label className="block max-w-md"><span className="label">Office Profile</span><select className="field" value={value} onChange={e => onChange(e.target.value)}><option value="">Select Office</option>{offices.map(p => <option key={p._id} value={p._id}>{p.name} · {p.code}</option>)}</select></label>;
}
export function DigitalBooks() {
  const { me, offices } = useOffices();
  const [chosen, setChosen] = useState('');
  const profileId = me?.role === 'Admin' ? chosen : me?.profileId || '';
  const { data: books } = useLedger(`/digital/books${profileId ? `?profileId=${profileId}` : ''}`);
  const { data: movements } = useLedger(`/digital/movements${profileId ? `?profileId=${profileId}` : ''}`);
  const { save, message } = useSave();
  const [type, setType] = useState(''), [start, setStart] = useState('1'), [count, setCount] = useState('1'), [firstLeaf, setFirstLeaf] = useState('1'), [size, setSize] = useState('100');
  const [limit, setLimit] = useState(''), [selected, setSelected] = useState<string[]>([]), [action, setAction] = useState('issue');
  const profile = offices.find(p => p._id === profileId);
  const eligible = (books || []).filter(b => action === 'issue' ? ['Available','Returned'].includes(b.status) : b.status === 'Issued' && b.holderId === profileId);
  const create = async (e: FormEvent) => { e.preventDefault(); if (await save(api('/digital/books', 'POST', { type, start: Number(start), count: Number(count), firstLeaf: Number(firstLeaf), leavesPerBook: Number(size) }))) setFirstLeaf(String(Number(firstLeaf) + Number(count) * Number(size))); };
  return <div className="space-y-4">
    <Section title="Digital Receipt · Create Books / Allocate Leaves">
      {me?.role === 'Admin' && <form onSubmit={create} className="gridform"><Input label="Book type" value={type} onChange={setType} required /><Input label="First book number" value={start} onChange={setStart} type="number" required /><Input label="Book count" value={count} onChange={setCount} type="number" required /><Input label="First leaf number" value={firstLeaf} onChange={setFirstLeaf} type="number" required /><Input label="Leaves per book" value={size} onChange={setSize} type="number" required /><button className="btn self-end">Create Digital Books</button></form>}
      <Notice text={message} />
      {me?.role === 'Admin' && <OfficePicker value={chosen} onChange={v => { setChosen(v); setSelected([]); }} offices={offices} />}
      {profileId && <><p>Office limit: {profile?.digitalBookLimit ?? 'First issue establishes the limit'} · In hand: {(books || []).filter(b => b.status === 'Issued' && b.holderId === profileId).length}</p>
        {me?.role === 'Admin' && <div className="flex items-end gap-2"><Input label="Set office digital-book limit" type="number" value={limit} onChange={setLimit} /><button type="button" className="ghost" onClick={() => void save(api(`/digital/profiles/${profileId}/limit`, 'PATCH', { limit: Number(limit) }))}>Set Limit</button></div>}
        <div className="flex flex-wrap gap-3"><label><input type="radio" checked={action === 'issue'} onChange={() => { setAction('issue'); setSelected([]); }} /> Issue</label><label><input type="radio" checked={action === 'return'} onChange={() => { setAction('return'); setSelected([]); }} /> Return</label></div>
        <div className="max-h-52 overflow-auto rounded-xl border p-3">{eligible.map(b => <label key={b._id} className="block border-b p-2"><input type="checkbox" checked={selected.includes(b._id)} onChange={() => setSelected(current => current.includes(b._id) ? current.filter(id => id !== b._id) : [...current, b._id])} /> {b.type} · #{b.bookNo} · Leaves {b.leafStart}–{b.leafEnd} · {b.status}</label>)}</div>
        <button type="button" className="btn" disabled={!selected.length} onClick={async () => { if (await save(api(`/digital/books/${action}`, 'POST', { profileId, ids: selected, date: today() }))) setSelected([]); }}>Apply {action}</button>
      </>}
    </Section>
    <Section title="Digital Book Stock / Movement History"><Table headers={['Type','Book','Leaves','Status','Office']} rows={(books || []).map(b => [b.type,b.bookNo,`${b.leafStart}–${b.leafEnd}`,b.status,offices.find(p => p._id === b.holderId)?.name || 'Central stock'])} /><Table headers={['Date','Action','Book']} rows={(movements || []).map(m => [m.date,m.action,m.bookId?.bookNo || '—'])} /></Section>
  </div>;
}

export function DigitalReceipts() {
  const { me, offices } = useOffices();
  const [chosen, setChosen] = useState('');
  const profileId = me?.role === 'Admin' ? chosen : me?.profileId || '';
  const { data: books } = useLedger(`/digital/books${profileId ? `?profileId=${profileId}` : ''}`);
  const { data: receipts } = useLedger(`/digital/receipts${profileId ? `?profileId=${profileId}` : ''}`);
  const { data: handovers } = useLedger(`/digital/handovers${profileId ? `?profileId=${profileId}` : ''}`);
  const { data: assignedHandovers } = useQuery<Row[]>({ queryKey: ['digital-assigned'], enabled: !!me?.cashier, queryFn: () => api('/digital/handovers?assignedToMe=1') });
  const { data: cashiers } = useLedger('/users/cashiers');
  const { data: balance } = useQuery<{ cashPaise: number; bankPaise: number; pendingCashPaise: number; pendingBankPaise: number; settledCashPaise: number; settledBankPaise: number; availableCashPaise: number; availableBankPaise: number }>({ queryKey: ['digital-balance', profileId], enabled: !!profileId, queryFn: () => api(`/digital/balances?profileId=${profileId}`) });
  const { save, message } = useSave();
  const [bookId, setBook] = useState(''), [leaf, setLeaf] = useState(''), [date, setDate] = useState(today()), [name, setName] = useState(''), [place, setPlace] = useState(''), [cash, setCash] = useState(''), [bank, setBank] = useState('');
  const [toUserId, setToUserId] = useState(''), [payCash, setPayCash] = useState(''), [payBank, setPayBank] = useState(''), [printed, setPrinted] = useState<Row | null>(null);
  const issued = (books || []).filter(b => b.status === 'Issued' && b.holderId === profileId);
  const selected = issued.find(b => b._id === bookId);
  const submit = async (e: FormEvent) => { e.preventDefault(); const saved = await save(api('/digital/receipts', 'POST', { profileId, bookId, leaf: Number(leaf), date, name, place, cashPaise: paise(cash), bankPaise: paise(bank) })); if (saved) { setLeaf(''); setName(''); setPlace(''); setCash(''); setBank(''); } };
  const handover = async (e: FormEvent) => { e.preventDefault(); if (await save(api('/digital/handovers', 'POST', { profileId, date, to: cashiers?.find(user => user._id === toUserId)?.email, toUserId, cashPaise: paise(payCash), bankPaise: paise(payBank) }))) { setPayCash(''); setPayBank(''); } };
  return <div className="space-y-4">
    <div className="no-print space-y-4"><Section title="Digital Receipts · Office Balance">
      {me?.role === 'Admin' && <OfficePicker value={chosen} onChange={v => { setChosen(v); setBook(''); }} offices={offices} />}
      {profileId ? <div className="space-y-1"><p>In hand cash <strong>{rupees(balance?.cashPaise)}</strong> · In hand bank <strong>{rupees(balance?.bankPaise)}</strong></p><p className="text-sm text-slate-600">Pending handovers cash {rupees(balance?.pendingCashPaise)} · bank {rupees(balance?.pendingBankPaise)}. Cash and bank enter the main accounts only after the Cashier marks the handover <strong>Done</strong>.</p><p className="text-sm text-slate-600">Settled cash {rupees(balance?.settledCashPaise)} · Settled bank {rupees(balance?.settledBankPaise)} · Available to hand over cash {rupees(balance?.availableCashPaise)} · bank {rupees(balance?.availableBankPaise)}</p></div> : <p>Select an Office profile.</p>}
      <Notice text={message} />
    </Section>
    {profileId && <><Section title="Create Digital Receipt"><form className="gridform" onSubmit={submit}><label><span className="label">Issued receipt book</span><select className="field" required value={bookId} onChange={e => setBook(e.target.value)}><option value="">Select issued book</option>{issued.map(b => <option key={b._id} value={b._id}>{b.type} #{b.bookNo} · Leaves {b.leafStart}–{b.leafEnd}</option>)}</select></label><Input label={`Leaf number${selected ? ` (${selected.leafStart}–${selected.leafEnd})` : ''}`} type="number" value={leaf} onChange={setLeaf} required /><Input label="Date" value={date} onChange={setDate} type="date" required /><Input label="Name" value={name} onChange={setName} required /><Input label="Place" value={place} onChange={setPlace} /><Input label="Cash ₹" value={cash} onChange={setCash} type="number" /><Input label="Bank ₹" value={bank} onChange={setBank} type="number" /><button className="btn self-end">Save Receipt</button></form></Section>
    <Section title="Receipt History"><ExportCsv name="digital-receipts" headers={['Date','Book','Leaf','Name','Place','Cash','Bank']} rows={(receipts || []).map(r => [r.date,r.bookNoSnapshot,r.leaf,r.name,r.place || '',Number(r.cashPaise || 0)/100,Number(r.bankPaise || 0)/100])} /><Table headers={['Date','Book','Leaf','Name','Place','Cash','Bank','Print']} rows={(receipts || []).map(r => [r.date,r.bookNoSnapshot,r.leaf,r.name,r.place,rupees(r.cashPaise),rupees(r.bankPaise),<button type="button" className="ghost" onClick={() => { setPrinted(r); setTimeout(() => window.print(), 50); }}>Print</button>])} /></Section>
    <Section title="Digital Handover"><p className="text-sm text-slate-600">Recording a handover creates a pending request. Only its designated receiving Cashier may mark it Done; the submitter cannot confirm their own handover.</p><form onSubmit={handover} className="gridform"><label><span className="label">Receiving Cashier</span><select className="field" required value={toUserId} onChange={e => setToUserId(e.target.value)}><option value="">Select authorised Cashier</option>{(cashiers || []).filter(user => user._id !== me?.id).map(user => <option key={user._id} value={user._id}>{user.email}</option>)}</select></label><Input label="Cash ₹" value={payCash} onChange={setPayCash} type="number" /><Input label="Bank ₹" value={payBank} onChange={setPayBank} type="number" /><button className="btn self-end">Record Pending Handover</button></form><Notice text={message} /><Table headers={['Date','To','Cash','Bank','Status','Action']} rows={(handovers || []).map(h => [h.date,h.to,rupees(h.cashPaise),rupees(h.bankPaise),h.status || 'Done',h.status === 'Pending' && h.toUserId === me?.id && me?.cashier ? <button type="button" className="btn" onClick={() => void save(api(`/digital/handovers/${h._id}/done`, 'POST', {}))}>Mark Done</button> : h.status === 'Pending' && !h.toUserId && me?.role === 'Admin' ? <button type="button" className="ghost" disabled={!toUserId} onClick={() => void save(api(`/digital/handovers/${h._id}/recipient`, 'POST', { toUserId }))}>Assign selected Cashier</button> : h.doneAt ? new Date(h.doneAt).toLocaleDateString('en-IN') : '—'])} /></Section></>}
    {me?.cashier && <Section title="Digital Handovers Awaiting This Cashier"><Table headers={['Office','Date','Cash','Bank','Status','Action']} rows={(assignedHandovers || []).map(h => [h.profileId?.name || 'Office',h.date,rupees(h.cashPaise),rupees(h.bankPaise),h.status || 'Done',h.status === 'Pending' ? <button className="btn" type="button" onClick={() => void save(api(`/digital/handovers/${h._id}/done`, 'POST', {}))}>Mark Done</button> : '—'])} /></Section>}
    </div>
    {printed && <article className="digital-receipt-print print-only hidden mx-auto max-w-lg bg-white p-8 text-slate-900"><h2 className="text-center font-serif text-2xl font-bold">CM Memorial Centre Madavoor</h2><p className="mt-4 font-bold">Digital Receipt · {printed.typeSnapshot} #{printed.bookNoSnapshot} / Leaf {printed.leaf}</p><p>Date: {printed.date}</p><p>Name: {printed.name}</p><p>Place: {printed.place || '—'}</p><hr className="my-4" /><p>Cash: {rupees(printed.cashPaise)}</p><p>Bank: {rupees(printed.bankPaise)}</p><p className="mt-3 text-xl font-bold">Total: {rupees((printed.cashPaise || 0) + (printed.bankPaise || 0))}</p></article>}
  </div>;
}
