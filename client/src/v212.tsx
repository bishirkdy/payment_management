import { useState, type FormEvent, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api, paise, rupees, today, type Row } from './api';

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="card space-y-4"><h2 className="text-lg font-bold text-teal-900">{title}</h2>{children}</section>;
}
export function Input({ label, value, onChange, type = 'text', required = false }: { label: string; value: string; onChange: (v: string) => void; type?: string; required?: boolean }) {
  return <label><span className="label">{label}</span><input className="field" type={type} value={value} required={required} onChange={e => onChange(e.target.value)} /></label>;
}
export function Select({ label, value, onChange, values }: { label: string; value: string; onChange: (v: string) => void; values: string[] }) {
  return <label><span className="label">{label}</span><select className="field" value={value} onChange={e => onChange(e.target.value)}>{values.map(x => <option key={x}>{x}</option>)}</select></label>;
}
export function Table({ headers, rows }: { headers: string[]; rows: ReactNode[][] }) {
  return <div className="overflow-x-auto"><table><thead><tr>{headers.map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>)}</tbody></table>{!rows.length && <p className="p-4 text-sm text-slate-500">No records found.</p>}</div>;
}
export function useLedger(url: string) { return useQuery<Row[]>({ queryKey: [url], queryFn: () => api<Row[]>(url) }); }
export function useSave() {
  const cache = useQueryClient();
  const [message, setMessage] = useState('');
  const save = async (request: Promise<unknown>) => {
    try { await request; await cache.invalidateQueries(); setMessage('Saved'); return true; }
    catch (error) { setMessage((error as Error).message); return false; }
  };
  return { save, message };
}
export function Notice({ text }: { text: string }) { return text && <p role="status" className="rounded bg-slate-100 p-2 text-sm">{text}</p>; }
export function ExportCsv({ name, headers, rows }: { name: string; headers: string[]; rows: (string | number)[][] }) {
  const download = () => {
    const quote = (value: string | number) => `"${String(value ?? '').replace(/^[=+@\-\t\r]/, "'$&").replaceAll('"', '""')}"`;
    const csv = '\uFEFF' + [headers, ...rows].map(row => row.map(quote).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = `${name}.csv`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return <button className="ghost" type="button" onClick={download}>Download CSV</button>;
}

export function People() {
  const { data } = useLedger('/people'); const { save, message } = useSave();
  const [name, setName] = useState(''), [mobile, setMobile] = useState(''), [place, setPlace] = useState(''), [search, setSearch] = useState(''), [selectedId, setSelectedId] = useState(''), [from, setFrom] = useState(''), [to, setTo] = useState('');
  const { data: history } = useQuery<Row[]>({ queryKey: ['people-payments', selectedId], queryFn: () => api(`/people/${selectedId}/payments`), enabled: !!selectedId });
  const submit = async (e: FormEvent) => { e.preventDefault(); if (await save(api('/people', 'POST', { name, mobile, place }))) { setName(''); setMobile(''); setPlace(''); } };
  const people = (data || []).filter(p => `${p.name} ${p.mobile} ${p.place}`.toLowerCase().includes(search.toLowerCase()));
  const rows = (history || []).filter(r => (!from || r.date >= from) && (!to || r.date <= to));
  const selected = people.find(p => p._id === selectedId);
  return <div className="space-y-5"><Section title="People · Add Person"><form className="gridform" onSubmit={submit}><Input label="Name" value={name} onChange={setName} required /><Input label="Mobile Number" value={mobile} onChange={setMobile} required /><Input label="Place / Address" value={place} onChange={setPlace} /><button className="btn self-end">Save Person</button></form><Notice text={message} /></Section><Section title="People Directory"><Input label="Search name, mobile or place" value={search} onChange={setSearch} /><ExportCsv name="people" headers={['Name','Mobile','Place','Status']} rows={people.map(p => [p.name,p.mobile,p.place,p.status])} /><Table headers={['Name','Mobile','Place','Status','Action']} rows={people.map(p => [<button className="text-teal-800 underline" onClick={() => setSelectedId(p._id)}>{p.name}</button>,p.mobile,p.place,p.status,<button className="ghost" onClick={() => void save(api(`/people/${p._id}`, 'PATCH', { status: p.status === 'Trash' ? 'Active' : 'Trash' }))}>{p.status === 'Trash' ? 'Restore' : 'Trash'}</button>])} /></Section>{selected && <Section title={`${selected.name} · People Payment Sheet`}><DateRange {...{from,to,setFrom,setTo}} /><ExportCsv name="people-payment-sheet" headers={['Date','Direction','Cash','Voucher','Note']} rows={rows.map(r => [r.date,r.direction,Number(r.cashPaise||0)/100,Number(r.voucherPaise||0)/100,r.note || ''])} /><Table headers={['Date','Direction','Cash','Voucher','Note']} rows={rows.map(r => [r.date,r.direction,rupees(r.cashPaise),rupees(r.voucherPaise),r.note])} /><button className="ghost" onClick={() => setSelectedId('')}>Close sheet</button></Section>}</div>;
}

export function PaymentsV212() {
  const { data } = useLedger('/payments'), { data: profiles } = useLedger('/profiles?limit=100'), { data: people } = useLedger('/people');
  const { data: overview } = useQuery<Record<string, number>>({ queryKey: ['overview'], queryFn: () => api('/overview') });
  const { save, message } = useSave();
  const [date, setDate] = useState(today()), [category, setCategory] = useState('Profile'), [party, setParty] = useState(''), [direction, setDirection] = useState('Receive'), [cash, setCash] = useState(''), [voucher, setVoucher] = useState(''), [description, setDescription] = useState(''), [note, setNote] = useState('');
  const choices = category === 'Profile' ? profiles || [] : people || [];
  const selected = choices.find(p => p._id === party);
  const submit = async (e: FormEvent) => { e.preventDefault(); if (!selected) return;
    if (await save(api('/payments', 'POST', { date, category, party: selected.name, ...(category === 'Profile' ? { profileId: selected._id } : { personId: selected._id }), direction, cashPaise: paise(cash), voucherPaise: paise(voucher), description, note }))) { setCash(''); setVoucher(''); setNote(''); setDescription(''); }
  };
  return <div className="space-y-5"><Section title="Payments · Pay / Add & Pay"><p>In-hand cash {rupees(overview?.cashPaise)} · In-hand voucher {rupees(overview?.voucherPaise)}</p><form className="gridform" onSubmit={submit}><Input label="Date" type="date" value={date} onChange={setDate} /><Select label="Category" value={category} onChange={v => { setCategory(v); setParty(''); }} values={['Profile','People']} /><Select label="Direction" value={direction} onChange={setDirection} values={['Receive','Pay']} /><label><span className="label">{category} name</span><select className="field" required value={party} onChange={e => setParty(e.target.value)}><option value="">Select {category}</option>{choices.map(p => <option key={p._id} value={p._id}>{p.name} · {p.mobile}</option>)}</select></label><Input label="Cash ₹" type="number" value={cash} onChange={setCash} /><Input label="Voucher ₹" type="number" value={voucher} onChange={setVoucher} /><Input label="Description" value={description} onChange={setDescription} /><Input label="Note" value={note} onChange={setNote} /><button className="btn self-end">Save Payment</button></form><Notice text={message} /></Section><Section title="Payment Sheet"><ExportCsv name="payments" headers={['Date','Category','Name','Direction','Cash','Voucher']} rows={(data || []).map(p => [p.date,p.category,p.party,p.direction,Number(p.cashPaise || 0) / 100,Number(p.voucherPaise || 0) / 100])} /><Table headers={['Date','Category','Name','Direction','Cash','Voucher','Status']} rows={(data || []).map(p => [p.date,p.category,p.party,p.direction || 'Receive',rupees(p.cashPaise == null && p.method === 'Cash' ? p.amountPaise : p.cashPaise),rupees(p.voucherPaise),p.reversedAt ? 'Reversed' : 'Active'])} /></Section></div>;
}

export function VoucherV212() {
  const { data } = useLedger('/vouchers'); const { data: overview } = useQuery<Record<string, number>>({ queryKey: ['overview'], queryFn: () => api('/overview') });
  const { save, message } = useSave(); const [date, setDate] = useState(today()), [description, setDescription] = useState(''), [amount, setAmount] = useState('');
  const submit = async (e: FormEvent) => { e.preventDefault(); if (await save(api('/vouchers', 'POST', { date, party: description, description, amountPaise: paise(amount), type: 'Conversion' }))) { setAmount(''); setDescription(''); } };
  return <div className="space-y-5"><Section title="Voucher · Convert cash to voucher"><p>Available cash {rupees(overview?.cashPaise)} · Voucher {rupees(overview?.voucherPaise)}</p><form className="gridform" onSubmit={submit}><Input label="Date" type="date" value={date} onChange={setDate} /><Input label="Description" value={description} onChange={setDescription} /><Input label="Amount ₹" type="number" required value={amount} onChange={setAmount} /><button className="btn self-end">Add Voucher</button></form><Notice text={message} /></Section><Section title="Voucher History"><Table headers={['Date','Description','Cash change','Voucher change']} rows={(data || []).map(v => [v.date,v.description || v.party,rupees(v.type === 'Conversion' ? -v.amountPaise : 0),rupees(v.type === 'Payment' ? -v.amountPaise : v.amountPaise)])} /></Section></div>;
}

export function HandoverV212() {
  const { data } = useLedger('/handovers'); const { data: overview } = useQuery<Record<string, number>>({ queryKey: ['overview'], queryFn: () => api('/overview') }); const { save, message } = useSave();
  const [by, setBy] = useState(''), [to, setTo] = useState(''), [cash, setCash] = useState(''), [voucher, setVoucher] = useState('');
  const submit = async (e: FormEvent) => { e.preventDefault(); if (await save(api('/handovers', 'POST', { date: today(), by, to, cashPaise: paise(cash), voucherPaise: paise(voucher) }))) { setCash(''); setVoucher(''); } };
  return <div className="space-y-5"><Section title="Handover"><p>In-hand cash {rupees(overview?.cashPaise)} · Voucher {rupees(overview?.voucherPaise)}</p><form className="gridform" onSubmit={submit}><Input label="Handover By" value={by} onChange={setBy} required /><Input label="Handover To" value={to} onChange={setTo} required /><Input label="Pay Cash ₹" type="number" value={cash} onChange={setCash} /><Input label="Pay Voucher ₹" type="number" value={voucher} onChange={setVoucher} /><button className="btn self-end">Done</button></form><p>After proposed handover: Cash {rupees((overview?.cashPaise || 0) - paise(cash))} · Voucher {rupees((overview?.voucherPaise || 0) - paise(voucher))}</p><Notice text={message} /></Section><Section title="Handover Status"><ExportCsv name="handovers" headers={['Date','By','To','Cash','Voucher']} rows={(data || []).map(h => [h.date,h.by,h.to,Number(h.cashPaise || 0)/100,Number(h.voucherPaise || 0)/100])} /><Table headers={['Date','By','To','Cash','Voucher','Cash balance','Voucher balance']} rows={(data || []).map(h => [h.date,h.by,h.to,rupees(h.cashPaise),rupees(h.voucherPaise),rupees(h.balanceCashPaise),rupees(h.balanceVoucherPaise)])} /></Section></div>;
}

export function DateRange({ from, to, setFrom, setTo }: { from: string; to: string; setFrom: (v: string) => void; setTo: (v: string) => void }) { return <div className="gridform"><Input label="From Date" type="date" value={from} onChange={setFrom} /><Input label="To Date" type="date" value={to} onChange={setTo} /></div>; }
export function DayBookV212() {
  const [from, setFrom] = useState(''), [to, setTo] = useState(''); const { data, error } = useLedger(`/day-book?from=${from}&to=${to}`);
  return <Section title="Day Book · Transactions"><DateRange {...{from,to,setFrom,setTo}} /><Notice text={error?.message || ''} /><ExportCsv name="day-book" headers={['Date','Type','Party','Cash','Voucher','Bank','Bill']} rows={(data || []).map(r => [r.date,r.type,r.party,Number(r.cashPaise||0)/100,Number(r.voucherPaise||0)/100,Number(r.bankPaise||0)/100,Number(r.billPaise||0)/100])} /><Table headers={['Date','Type','Particulars','Cash','Voucher','Bank','Bill net']} rows={(data || []).map(r => [r.date,r.type,r.party,rupees(r.cashPaise),rupees(r.voucherPaise),rupees(r.bankPaise),r.billPaise ? rupees(r.billPaise) : '—'])} /></Section>;
}
export function CashBookV212() {
  const [from, setFrom] = useState(''), [to, setTo] = useState(''); const { data, error } = useQuery<{ opening: { cashPaise: number; voucherPaise: number }; rows: Row[] }>({ queryKey: ['cash-book',from,to], queryFn: () => api(`/cash-book?from=${from}&to=${to}`) });
  return <Section title="Cash Book"><DateRange {...{from,to,setFrom,setTo}} /><p>Opening cash {rupees(data?.opening.cashPaise)} · Voucher {rupees(data?.opening.voucherPaise)}</p><Notice text={error?.message || ''} /><ExportCsv name="cash-book" headers={['Date','Particulars','Cash','Voucher','Cash balance','Voucher balance']} rows={(data?.rows || []).map(r => [r.date,r.particulars,Number(r.cashPaise||0)/100,Number(r.voucherPaise||0)/100,Number(r.balanceCashPaise||0)/100,Number(r.balanceVoucherPaise||0)/100])} /><Table headers={['Date','Particulars','Cash','Voucher','Cash balance','Voucher balance']} rows={(data?.rows || []).map(r => [r.date,r.particulars,rupees(r.cashPaise),rupees(r.voucherPaise),rupees(r.balanceCashPaise),rupees(r.balanceVoucherPaise)])} /></Section>;
}
export function CategoryV212() {
  const { data } = useLedger('/categories'); const [category, setCategory] = useState('All'), [name, setName] = useState('');
  const rows = (data || []).filter(r => (category === 'All' || r.category === category) && r.name.toLowerCase().includes(name.toLowerCase()));
  return <Section title="Category Management"><p>Field bill classification and exception register. Bills without V212 category facts remain Uncategorized.</p><div className="gridform"><Input label="Profile name" value={name} onChange={setName} /><Select label="Category" value={category} onChange={setCategory} values={['All','C1','C2','C3','C4','C5','Uncategorized']} /></div><ExportCsv name="categories" headers={['Date','Profile','Bill','Collection','Category','Reason']} rows={rows.map(r => [r.date,r.name,r.billNo,Number(r.totalPaise||0)/100,r.category,r.reason])} /><Table headers={['Date','Profile','Bill','Collection','Category','Reason']} rows={rows.map(r => [r.date,r.name,r.billNo,rupees(r.totalPaise),r.category,r.reason])} /></Section>;
}
export function StatusV212() {
  const [q, setQ] = useState(''), [mode, setMode] = useState('Active'); const { data } = useLedger(`/status?q=${encodeURIComponent(q)}`); const { save, message } = useSave();
  const rows = (data || []).filter(p => mode === 'All' || (mode === 'Reactive' ? p.reactivatedFrom && p.status === 'Active' : p.status === mode));
  return <Section title="Profile Status"><div className="gridform"><Input label="Search profile name or mobile" value={q} onChange={setQ} /><Select label="Status" value={mode} onChange={setMode} values={['Active','Archive','Reactive','Closed','All']} /></div><Notice text={message} /><ExportCsv name="profile-status" headers={['Code','Name','Mobile','Status']} rows={rows.map(p => [p.code,p.name,p.mobile,p.status])} /><Table headers={['Code','Profile','Mobile','Status','Action']} rows={rows.map(p => [p.code,<Link to={`/profile?id=${p._id}`}>{p.name}</Link>,p.mobile,p.status,<button className="ghost" onClick={() => void save(api(`/profiles/${p._id}/status`, 'PATCH', { status: p.status === 'Archive' ? 'Active' : 'Archive' }))}>{p.status === 'Archive' ? 'Reactivate' : 'Archive'}</button>])} /></Section>;
}

export function PressOrders({ mode }: { mode: 'Book' | 'Box' }) {
  const { data } = useLedger('/press-orders'); const { save, message } = useSave();
  const { data: boxTypes } = useQuery<string[]>({ queryKey: ['/box-types'], queryFn: () => api('/box-types') });
  const [newType, setNewType] = useState('');
  const [open, setOpen] = useState(false), [pressName, setPressName] = useState(''), [type, setType] = useState(mode === 'Box' ? 'Box' : 'General'), [prefix, setPrefix] = useState(mode === 'Box' ? 'Q' : ''), [start, setStart] = useState('1'), [count, setCount] = useState('1'), [leaves, setLeaves] = useState('100'), [price, setPrice] = useState('0'), [numbering, setNumbering] = useState('Single');
  const submit = async (e: FormEvent) => { e.preventDefault(); if (await save(api('/press-orders', 'POST', { date: today(), pressName, mode, type, prefix, start: Number(start), count: Number(count), leavesPerBook: mode === 'Book' ? Number(leaves) : undefined, numbering, amountPerBookPaise: paise(price) }))) { setPressName(''); setOpen(false); } };
  const orders = (data || []).filter(o => o.mode === mode);
  return <Section title={`${mode} · Press Order / Receive`}><button type="button" className="ghost" onClick={() => setOpen(!open)}>{open ? 'Close order form' : '+ New press order'}</button>{mode === 'Box' && <div className="flex items-end gap-2"><Input label="New box type" value={newType} onChange={setNewType} /><button className="ghost" type="button" onClick={async () => { if (newType.trim() && await save(api('/box-types', 'POST', { name: newType.trim() }))) { setType(newType.trim()); setNewType(''); } }}>Create Type</button></div>}{open && <form className="gridform" onSubmit={submit}><Input label="Press Name" value={pressName} onChange={setPressName} required /><Select label="Type" value={type} onChange={setType} values={mode === 'Box' ? boxTypes || ['Box'] : ['General','Nercha','Yatheem','Box']} /><Input label="Book Serial" value={prefix} onChange={setPrefix} /><Input label="Starting Number" value={start} onChange={setStart} type="number" /><Input label="Need Count" value={count} onChange={setCount} type="number" /><Select label="Numbering" value={numbering} onChange={setNumbering} values={['Single','PairedAB']} />{mode === 'Book' && <Input label="Leaves Per Book" value={leaves} onChange={setLeaves} type="number" />}<Input label="Amount Per Book ₹" value={price} onChange={setPrice} type="number" /><p>Total: {rupees(paise(price) * Number(count || 0))}</p><button className="btn self-end">Order</button></form>}<Notice text={message} /><Table headers={['Date','Press','Type','Count','Amount','Status','Action']} rows={orders.map(o => [o.date,o.pressName,o.type,o.count,rupees(o.amountPerBookPaise * o.count),o.receivedAt ? `Received ${o.receiveDate}` : 'Ordered',o.receivedAt ? '—' : <button className="btn" type="button" onClick={() => void save(api(`/press-orders/${o._id}/receive`, 'POST', { date: today() }))}>Receive</button>])} /></Section>;
}

const reportTypes = ['Profile with Mobile','Profile with Address','People with Mobile','People','Books with Type','Box with Type','Books with Type and Stock','Boxes with Type and Stock','Profile Advance & Balance','People Advance & Balance','Active Profile','Archive Profile','Reactive Profile','Handover Report','Books with Serial, Type & Number','Archive Bill','Books','Trash','Book Collection'];
export function V212Reports() {
  const [type, setType] = useState('Profile with Mobile'), [q, setQ] = useState(''), [from, setFrom] = useState(''), [to, setTo] = useState('');
  const { data, error, isLoading } = useQuery<{ type: string; headers: string[]; rows: (string | number)[][]; total: number }>({ queryKey: ['v212-reports', type, q, from, to], queryFn: () => api(`/reports/v212?type=${encodeURIComponent(type)}&q=${encodeURIComponent(q)}&from=${from}&to=${to}`) });
  return <div className="v212-print-report"><Section title={`V212 Reports · ${type}`}><div className="no-print space-y-3"><div className="gridform"><Select label="Select Report Type" value={type} onChange={setType} values={reportTypes} /><Input label="Search Name" value={q} onChange={setQ} /></div><DateRange {...{from,to,setFrom,setTo}} /><Notice text={error?.message || ''} /></div>{isLoading && <p>Loading report…</p>}{data && <><p>{data.total} matching rows{data.total > data.rows.length && ` (first ${data.rows.length} shown)`}</p><div className="no-print flex gap-2"><ExportCsv name={`report-${type.replaceAll(' ', '-').toLowerCase()}`} headers={data.headers} rows={data.rows} /><button type="button" className="ghost" onClick={() => window.print()}>Print / Save as PDF</button></div><Table headers={data.headers} rows={data.rows} /></>}</Section></div>;
}
