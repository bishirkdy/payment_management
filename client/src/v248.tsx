import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, paise, rupees, today, type Row } from './api';
import { DateRange, ExportCsv, Input, Notice, Section, Select, Table, useLedger, useSave } from './v212';

const conditions = ['Fresh', 'Medium', 'Used', 'Damaged'];
export function OfficeBoxing({ profileId: fixedProfileId }: { profileId?: string }) {
  const { data: me } = useQuery<{ role: string; profileId?: string; department?: string }>({ queryKey: ['me'], queryFn: () => api('/auth/me') });
  const { data: profiles } = useLedger('/profiles?limit=100');
  const eligible = (profiles || []).filter(p => ['office', 'field executive'].includes(String(p.work?.department || '').trim().toLowerCase()));
  const [chosenId, setChosenId] = useState('');
  const profileId = fixedProfileId || (me?.role === 'Admin' ? chosenId : me?.profileId || '');
  const profile = eligible.find(p => p._id === profileId);
  const isOffice = String(profile?.work?.department || '').toLowerCase() === 'office';
  const { data: sequences } = useLedger('/office/sequences');
  const { data: customers } = useLedger(`/office/customers?profileId=${profileId}`);
  const { data: boxes } = useLedger(`/office/boxes?profileId=${profileId}`);
  const { data: types } = useQuery<string[]>({ queryKey: ['box-types'], queryFn: () => api('/box-types') });
  const { data: events } = useLedger(`/office/events?profileId=${profileId}`);
  const { data: collections } = useLedger(`/office/collections?${profileId ? `creditedProfileId=${profileId}` : ''}`);
  const { data: collectedBy } = useLedger(`/office/collections?${profileId ? `collectedByProfileId=${profileId}` : ''}`);
  const { data: transfers } = useLedger(`/office/transfers?profileId=${profileId}`);
  const { data: transferStock } = useLedger(`/office/transfer-stock?profileId=${profileId}`);
  const { data: duplicates } = useLedger(`/office/customers/multiple?profileId=${profileId}`);
  const { save, message } = useSave();
  const [tab, setTab] = useState('Customers');
  const [name, setName] = useState(''), [mobile, setMobile] = useState(''), [address, setAddress] = useState('');
  const [customerId, setCustomerId] = useState(''), [number, setNumber] = useState(''), [boxId, setBoxId] = useState('');
  const [condition, setCondition] = useState('Fresh'), [amount, setAmount] = useState(''), [search, setSearch] = useState('');
  const [from, setFrom] = useState(''), [to, setTo] = useState('');
  const [prefix, setPrefix] = useState(''), [start, setStart] = useState('1');
  const [stockType, setStockType] = useState('Box'), [qty, setQty] = useState('1');
  const [separator, setSeparator] = useState('-');
  const [transferMode, setTransferMode] = useState('ReturnOnly'), [replacementBoxId, setReplacementBoxId] = useState('');
  const { data: lookup } = useLedger(`/office/lookup?q=${encodeURIComponent(search)}`);
  const config = (sequences || []).find(s => s.profileId === profileId);
  const chosenCustomer = (customers || []).find(c => c._id === customerId);
  const available = (boxes || []).filter(b => !b.customerId && !b.transferPending);
  const issued = (boxes || []).filter(b => !!b.customerId);
  const currentBox = (boxes || []).find(b => b.officeNumber === number || b._id === boxId);
  const selectedCustomerBoxes = issued.filter(b => b.customerId?._id === customerId);
  const createCustomer = async (e: FormEvent) => {
    e.preventDefault();
    if (await save(api('/office/customers', 'POST', { profileId, name, mobile, address }))) {
      setName(''); setMobile(''); setAddress('');
    }
  };
  const moveCustomerBox = async (action: 'issue' | 'return') => {
    if (!customerId) return;
    const payload = { profileId, date: today(), ...(isOffice ? { number } : { boxId }), ...(action === 'return' ? { condition } : {}) };
    if (await save(api(`/office/customers/${customerId}/${action}`, 'POST', payload))) { setNumber(''); setBoxId(''); }
  };
  const recordCollection = async () => {
    if (await save(api('/office/collections', 'POST', { collectorProfileId: profileId, date: today(), amountPaise: paise(amount), ...(number ? { number } : boxId ? { boxId } : { customerId }) }))) {
      setAmount(''); setNumber(''); setBoxId('');
    }
  };
  const transfer = async () => {
    if (await save(api('/office/transfers', 'POST', { destinationProfileId: profileId, date: today(), ...(number ? { number } : { boxId }), amountPaise: paise(amount), condition, mode: transferMode, ...(transferMode === 'Replacement' ? { replacementBoxId } : {}) }))) {
      setNumber(''); setBoxId(''); setAmount(''); setReplacementBoxId('');
    }
  };
  const range = (rows: Row[]) => rows.filter(r => (!from || r.date >= from) && (!to || r.date <= to));
  return <div className="space-y-4">
    <Section title="Customer Boxing · Office & Field Executive">
      {!fixedProfileId && me?.role === 'Admin' && <label className="block max-w-md"><span className="label">Acting profile</span><select className="field" value={chosenId} onChange={e => { setChosenId(e.target.value); setCustomerId(''); setNumber(''); }}><option value="">Select Office or Field Executive</option>{eligible.map(p => <option key={p._id} value={p._id}>{p.name} · {p.work?.department}</option>)}</select></label>}
      {profile ? <p className="text-sm text-slate-600">{profile.name} · {profile.work?.department} {config && `· Numbering ${config.prefix}-${config.next} next`}</p> : <p>Select an Office or Field Executive profile to begin.</p>}
      <div className="flex flex-wrap gap-2">{['Customers','Collection','Transfer','Transferred Issues','Multiple Office Customers','History','Inventory'].map(t => <button type="button" key={t} className={tab === t ? 'btn' : 'ghost'} onClick={() => setTab(t)}>{t}</button>)}</div>
      <Notice text={message} />
    </Section>
    {profileId && tab === 'Customers' && <Section title="Customers · Create / Issue / Return">
      <form className="gridform" onSubmit={createCustomer}><Input label="Customer name" value={name} onChange={setName} required /><Input label="Mobile" value={mobile} onChange={setMobile} /><Input label="Address" value={address} onChange={setAddress} /><button className="btn self-end">Create Customer</button></form>
      <Input label="Search customer" value={search} onChange={setSearch} />
      <label className="block"><span className="label">Customer</span><select className="field" value={customerId} onChange={e => setCustomerId(e.target.value)}><option value="">Select a customer</option>{(customers || []).filter(c => `${c.name} ${c.mobile}`.toLowerCase().includes(search.toLowerCase())).map(c => <option key={c._id} value={c._id}>{c.name} · {c.mobile}</option>)}</select></label>
      {chosenCustomer && <div className="gridform"><div className="sm:col-span-2"><p className="font-bold">{chosenCustomer.name} · {chosenCustomer.mobile} · {chosenCustomer.status}</p><p className="text-sm">Boxes currently with this customer: {selectedCustomerBoxes.map(b => b.officeNumber || b.boxNo).join(', ') || 'None'}</p></div>
        {isOffice ? <Input label="Box number (required)" value={number} onChange={setNumber} /> : <label><span className="label">Select box</span><select className="field" value={boxId} onChange={e => setBoxId(e.target.value)}><option value="">Select</option>{(currentBox ? [currentBox] : [...available, ...selectedCustomerBoxes]).map(b => <option key={b._id} value={b._id}>{b.officeNumber || b.boxNo} · {b.type} {b.customerId ? '(with customer)' : '(in hand)'}</option>)}</select></label>}
        <Select label="Return condition" value={condition} onChange={setCondition} values={conditions} /><div className="flex items-end gap-2"><button type="button" className="btn" onClick={() => void moveCustomerBox('issue')}>Issue</button><button type="button" className="ghost" onClick={() => void moveCustomerBox('return')}>Return</button></div>
      </div>}
      <Table headers={['Customer','Mobile','Status','Boxes']} rows={(customers || []).map(c => [c.name,c.mobile,c.status,(boxes || []).filter(b => b.customerId?._id === c._id).map(b => b.officeNumber || b.boxNo).join(', ') || '—'])} />
    </Section>}
    {profileId && ['Collection','Transfer'].includes(tab) && <Section title={tab === 'Collection' ? 'Collection · Search Customer or Box' : 'Transfer · Return at this profile'}>
      <Input label="Lookup box number, customer name or mobile" value={search} onChange={setSearch} />
      <Table headers={['Number','Type','Customer','Owner','Select']} rows={(lookup || []).map(b => [b.officeNumber || b.boxNo,b.type,b.customer?.name ? `${b.customer.name} · ${b.customer.mobile || ''}` : 'In hand',eligible.find(p => p._id === b.holderId)?.name || 'Other profile',<button type="button" className="ghost" onClick={() => { setNumber(b.officeNumber || ''); setBoxId(b._id); setCustomerId(b.customerId || ''); }}>Select</button>])} />
      <div className="gridform"><Input label="Box number" value={number} onChange={setNumber} /><Input label="Collection ₹" value={amount} onChange={setAmount} type="number" />{tab === 'Transfer' && <><Select label="Returned condition" value={condition} onChange={setCondition} values={conditions} /><Select label="Transfer mode" value={transferMode} onChange={setTransferMode} values={['ReturnOnly','Replacement']} />{transferMode === 'Replacement' && <label><span className="label">Outgoing replacement (in hand)</span><select className="field" value={replacementBoxId} onChange={e => setReplacementBoxId(e.target.value)}><option value="">Select replacement</option>{available.map(b => <option key={b._id} value={b._id}>{b.officeNumber || b.boxNo} · {b.type} · {b.condition}</option>)}</select></label>}</>}</div>
      <button className="btn" type="button" onClick={() => void (tab === 'Collection' ? recordCollection() : transfer())}>{tab === 'Collection' ? 'Save collection (no stock change)' : transferMode === 'Replacement' ? 'Return & issue replacement' : 'Return only to transfer stock'}</button>
      <p className="text-sm text-slate-600">Collections credit the original owner without moving stock. Office returns retire their old number and stay locked in In Hand Transfer Stock until the next serial is confirmed.</p>
      <DateRange {...{from,to,setFrom,setTo}} />
      {tab === 'Collection' && <><h3 className="font-bold">Credited to {profile?.name}</h3><Table headers={['Date','Customer','Collector','Box','Amount']} rows={range(collections || []).map(r => [r.date,r.customerId?.name,r.collectedByProfileId?.name,r.boxNumber || 'Unnumbered',rupees(r.amountPaise)])} /><h3 className="font-bold">Collected by {profile?.name}</h3><Table headers={['Date','Customer','Credited office / profile','Box','Amount']} rows={range(collectedBy || []).map(r => [r.date,r.customerId?.name,r.creditedProfileId?.name,r.boxNumber || 'Unnumbered',rupees(r.amountPaise)])} /></>}
    </Section>}
    {profileId && tab === 'Transferred Issues' && <Section title="Transferred Issues · In Hand Transfer Stock">
      <DateRange {...{from,to,setFrom,setTo}} />
      <Table headers={['Date','Action','Customer','From','Old Number','New Number','Condition','Customer moved']} rows={range((transfers || []).filter(r => String(r.toProfileId) === profileId)).map(r => [r.date,r.action,r.customerId?.name || '—',eligible.find(p => p._id === r.fromProfileId)?.name || 'Other profile',r.officeNumberBefore || 'Unnumbered',r.officeNumberAfter || 'Pending',r.condition,r.customerTransferred ? 'Yes' : 'No'])} />
      <h3 className="font-semibold">Number required before issue</h3>
      <Table headers={['Original stock','Type','Condition','From','Action']} rows={(transferStock || []).map(b => [b.boxNo,b.type,b.condition,eligible.find(p => p._id === b.transferFromProfileId)?.name || 'Other profile',isOffice ? <button type="button" className="btn" onClick={() => { if (confirm(`Assign the next Office serial to ${b.boxNo}?`)) void save(api(`/office/transfer-stock/${b._id}/assign-number`, 'POST', { profileId, date: today() })); }}>Confirm next serial {config ? `${config.prefix}${config.separator ?? '-'}${config.next}` : '—'}</button> : 'Unnumbered Field stock'])} />
      {(transfers || []).filter(r => r.action === 'TransferReturn' && String(r.toProfileId) === profileId && !r.customerTransferred).map(event => <div className="rounded border p-3" key={event._id}><p>{event.customerId?.name} · Returned from {eligible.find(p => p._id === event.fromProfileId)?.name || 'another profile'} · {event.officeNumberBefore || 'Unnumbered'}</p><p className="text-sm">A replacement moves this customer to {profile?.name}. Office replacements require an assigned serial.</p><div className="flex flex-wrap gap-2"><select aria-label={`Replacement for ${event.customerId?.name}`} className="field max-w-sm" value={replacementBoxId} onChange={e => setReplacementBoxId(e.target.value)}><option value="">Select in-hand replacement</option>{available.map(b => <option value={b._id} key={b._id}>{b.officeNumber || b.boxNo} · {b.type}</option>)}</select><button type="button" className="btn" disabled={!replacementBoxId} onClick={() => void save(api(`/office/transfers/${event._id}/replacement`, 'POST', { destinationProfileId: profileId, replacementBoxId, date: today() }))}>Issue replacement</button></div></div>)}
    </Section>}
    {profileId && tab === 'Multiple Office Customers' && <Section title="Multiple Office Customers"><Table headers={['Customer','Mobile','Other profiles']} rows={(duplicates || []).map(c => [c.name,c.mobile,c.otherProfiles.join(', ')])} /></Section>}
    {profileId && tab === 'History' && <Section title="Office Box History"><DateRange {...{from,to,setFrom,setTo}} /><Table headers={['Date','Action','Customer','Old number','New number','Condition']} rows={range(events || []).map(e => [e.date,e.action,e.customerId?.name || '—',e.officeNumberBefore || '—',e.officeNumberAfter || '—',e.condition || '—'])} /><ExportCsv name="office-box-history" headers={['Date','Action','Customer','Old number','New number','Condition']} rows={range(events || []).map(e => [e.date,e.action,e.customerId?.name || '',e.officeNumberBefore || '',e.officeNumberAfter || '',e.condition || ''])} /></Section>}
    {profileId && tab === 'Inventory' && <Section title="Office Inventory · Stock and Numbering">
      {isOffice && !config && me?.role === 'Admin' && me.department?.toLowerCase() !== 'management' && <div className="gridform"><Input label="Office prefix (letters/numbers)" value={prefix} onChange={setPrefix} /><Input label="Starting number" type="number" value={start} onChange={setStart} /><Select label="Separator (L1 or L-1)" value={separator} onChange={setSeparator} values={['-','']} /><button type="button" className="btn self-end" onClick={() => void save(api('/office/sequences', 'POST', { profileId, prefix, start: Number(start), separator }))}>Set starting number</button></div>}
      {isOffice && !config && <p className="text-amber-800">An admin must set the starting prefix and number before box stock can be issued here.</p>}
      <div className="gridform"><Select label="Stock type" value={stockType} onChange={setStockType} values={types || ['Box']} /><Input label="Quantity to issue from central stock" value={qty} onChange={setQty} type="number" /><button type="button" className="btn self-end" onClick={() => void save(api('/boxes/issue', 'POST', { profileId, qty: Number(qty), date: today(), boxType: stockType }))}>Issue box stock</button></div>
      <Table headers={['Office number','Original stock number','Type','Condition','Location']} rows={(boxes || []).map(b => [b.officeNumber || (b.transferPending ? 'Pending new serial' : 'Unnumbered'),b.boxNo,b.type,b.condition,b.customerId ? b.customerId.name : b.transferPending ? 'In Hand Transfer Stock' : 'In hand'])} />
      {me?.role === 'Admin' && <AssignedAccounts profileId={profileId} />}
    </Section>}
  </div>;
}

function AssignedAccounts({ profileId }: { profileId: string }) {
  const { data: accounts } = useQuery<Row[]>({ queryKey: ['office-users'], queryFn: () => api('/users') });
  const { save, message } = useSave();
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [role, setRole] = useState('Accountant');
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (await save(api('/users', 'POST', { email, password, role, profileId }))) { setEmail(''); setPassword(''); }
  };
  return <div className="mt-5 space-y-3 border-t pt-4"><h3 className="font-bold">Users assigned to this profile</h3><form className="gridform" onSubmit={submit}><Input label="Email" type="email" value={email} onChange={setEmail} required /><label><span className="label">Password (12+ characters)</span><input className="field" type="password" value={password} minLength={12} required onChange={e => setPassword(e.target.value)} /></label><Select label="Role" value={role} onChange={setRole} values={['Accountant','Viewer']} /><button className="btn self-end">Create account</button></form><Notice text={message} /><Table headers={['Email','Role','Active']} rows={(accounts || []).filter(user => user.profileId === profileId).map(user => [user.email,user.role,user.active ? 'Yes' : 'No'])} /></div>;
}
