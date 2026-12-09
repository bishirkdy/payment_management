import { useState, useEffect, type ReactNode, type FormEvent, type CSSProperties } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Link,
  NavLink,
  Route,
  Routes,
  Navigate,
  useNavigate,
  useLocation,
} from "react-router-dom";
import { api, apiBlob, apiUpload, setToken, today, rupees, paise, type Row } from "./api";
import { People, PaymentsV212, VoucherV212, DayBookV212, CashBookV212, HandoverV212, CategoryV212, StatusV212, PressOrders, ExportCsv, V212Reports } from './v212';
import { OfficeBoxing } from './v248';
import { DigitalBooks, DigitalReceipts } from './digital';
import { Resources } from './resources';

const navGroups = [
  { name: 'Overview', tabs: ['Overview'], color: '#1e3a8a', bg: '#eff6ff' },
  { name: 'Contacts', tabs: ['Profile','People'], color: '#0369a1', bg: '#f0f9ff' },
  { name: 'Inventory', tabs: ['Book','Box'], color: '#3730a3', bg: '#eef2ff' },
  { name: 'Transactions', tabs: ['Bill','Payments','Voucher','Digital Receipts'], color: '#15803d', bg: '#f0fdf4' },
  { name: 'Accounts', tabs: ['Day Book','Cash Book','Handover'], color: '#166534', bg: '#ecfdf5' },
  { name: 'Management', tabs: ['Category','Status','Reports','Special Note'], color: '#075985', bg: '#e0f2fe' },
  { name: 'Resources', tabs: ['Resources'], color: '#115e59', bg: '#ecfdf5' },
  { name: 'Search', tabs: ['Search'], color: '#075985', bg: '#f0f9ff' },
];
const path = (label: string) => "/" + label.toLowerCase().replaceAll(" ", "-");
function useData<T = Row[]>(url: string, key = url) {
  return useQuery<T>({ queryKey: [key], queryFn: () => api<T>(url) });
}
function Button({
  children,
  onClick,
  secondary = false,
  disabled = false,
}: {
  children: ReactNode;
  onClick?: () => void;
  secondary?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type={onClick ? "button" : "submit"}
      onClick={onClick}
      disabled={disabled}
      className={secondary ? "ghost" : "btn"}
    >
      {children}
    </button>
  );
}
function Field({
  label,
  value,
  onChange,
  type = "text",
  placeholder = "",
  required = false,
}: {
  label: string;
  value: string | number;
  onChange: (v: string) => void;
  type?: string;
  placeholder?: string;
  required?: boolean;
}) {
  return (
    <label>
      <span className="label">{label}</span>
      <input
        className="field"
        type={type}
        required={required}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
    </label>
  );
}
function Select({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: string[];
}) {
  return (
    <label>
      <span className="label">{label}</span>
      <select
        className="field"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((o) => (
          <option key={o} value={o}>
            {o || "Select"}
          </option>
        ))}
      </select>
    </label>
  );
}
function Suggest({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: string[];
}) {
  const listId = `suggest-${label.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-")}`;
  return (
    <label>
      <span className="label">{label}</span>
      <input
        className="field"
        list={listId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete="off"
      />
      <datalist id={listId}>
        {options.map((o) => <option key={o} value={o} />)}
      </datalist>
    </label>
  );
}
function useAction() {
  const client = useQueryClient();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  async function act<T>(promise: Promise<T>, message = "Saved") {
    setError("");
    setNotice("");
    try {
      const result = await promise;
      await client.invalidateQueries();
      setNotice(message);
      return result;
    } catch (e) {
      setError((e as Error).message);
      return undefined;
    }
  }
  return { act, error, notice, setError };
}
function Feedback({ error, notice }: { error?: string; notice?: string }) {
  return (
    <>
      {error && (
        <p
          role="alert"
          className="rounded-xl bg-red-50 p-3 text-sm text-red-800"
        >
          {error}
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="rounded-xl bg-teal-50 p-3 text-sm text-teal-800"
        >
          {notice}
        </p>
      )}
    </>
  );
}
function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="card space-y-4">
      <h2 className="text-lg font-bold text-teal-900">{title}</h2>
      {children}
    </section>
  );
}
function List({
  rows,
  columns,
}: {
  rows: Row[] | undefined;
  columns: [string, (row: Row) => ReactNode][];
}) {
  return (
    <div className="overflow-x-auto">
      {rows?.length ? (
        <table>
          <thead>
            <tr>
              {columns.map(([name]) => (
                <th key={name}>{name}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row._id}>
                {columns.map(([name, render]) => (
                  <td key={name}>{render(row)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="py-5 text-sm text-slate-500">No records yet.</p>
      )}
    </div>
  );
}
function Login({
  onLogin,
}: {
  onLogin: (token: string, role: string) => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { act, error } = useAction();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const result = await act(
      api<{ token: string; user: { role: string } }>("/auth/login", "POST", {
        email,
        password,
      }),
      "Signed in",
    );
    if (result) onLogin(result.token, result.user.role);
  };
  return (
    <main className="min-h-screen grid place-items-center p-5">
      <form onSubmit={submit} className="card w-full max-w-md space-y-5">
        <div
          className="text-3xl font-bold text-teal-800"
          style={{ fontFamily: "Georgia,serif" }}
        >
          CM Memorial Centre Madavoor
        </div>
        <p>Accounts And Receipt Management</p>
        <Field
          label="Email"
          type="email"
          value={email}
          onChange={setEmail}
          required
        />
        <Field
          label="Password"
          type="password"
          value={password}
          onChange={setPassword}
          required
        />
        <Feedback error={error} />
        <Button>Sign in</Button>
      </form>
    </main>
  );
}
type TypeRibbon = { type: string; total: number; available: number; issued: number; transferStock: number };
function Overview() {
  const { data, isLoading, error } =
    useData<Record<string, number> & { bookTypes?: TypeRibbon[]; boxTypes?: TypeRibbon[] }>("/overview");
  const [reveal, setReveal] = useState(false);
  const [expanded, setExpanded] = useState('');
  if (isLoading) return <p>Loading overview…</p>;
  if (error) return <Feedback error={error.message} />;
  const cards: [string, number, string, string][] = [
    ["Profile", data?.totalProfiles || 0, "profile", `Active ${data?.activeProfiles || 0} · Archive ${data?.archivedProfiles || 0} · Reactive ${data?.reactiveProfiles || 0}`],
    ["People", data?.totalPeople || 0, "people", `Active ${data?.activePeople || 0}`],
    ["Books", data?.bookStock || 0, "book", `Issued ${data?.booksInHand || 0}`],
    ["Box", data?.boxStock || 0, "box", `Issued ${data?.boxesInHand || 0}`],
  ];
  return (
    <div className="space-y-5">
      <div className="v248-dashboard flex flex-wrap items-stretch justify-center gap-2 border-y border-slate-300 py-3">
        {cards.slice(0,2).map(([title,value,to]) => <div key={to} className="v248-stat"><Link to={`/${to}`} className="block" title={`Open ${title}`}><span>{title}</span><strong>{value}</strong></Link><button type="button" aria-label={`Show ${title} details`} onClick={() => setExpanded(expanded === title ? '' : title)}>+</button></div>)}
        <section className="v248-hand"><Link to="/handover" className="font-bold">Handover →</Link><button type="button" onClick={() => setReveal(!reveal)} aria-pressed={reveal}>{reveal ? rupees(data?.handOverPaise) : '₹'}</button>{reveal && <small>Cash {rupees(data?.cashPaise)} · Voucher {rupees(data?.voucherPaise)} · Digital bank {rupees(data?.bankPaise)}</small>}</section>
        {cards.slice(2).map(([title,value,to]) => <div key={to} className="v248-stat"><Link to={`/${to}`} className="block" title={`Open ${title}`}><span>{title}</span><strong>{value}</strong></Link><button type="button" aria-label={`Show ${title} details`} onClick={() => setExpanded(expanded === title ? '' : title)}>+</button></div>)}
      </div>
      {expanded && <div className="mx-auto w-fit rounded border border-slate-300 bg-white px-4 py-2 text-sm text-[#173650]">{expanded}: {cards.find(c => c[0] === expanded)?.[3]}</div>}
      {expanded && (expanded === 'Books' || expanded === 'Box') && (
        <div className="flex flex-wrap justify-center gap-2">
          {((expanded === 'Books' ? data?.bookTypes : data?.boxTypes) || []).map(item => (
            <div key={item.type} className="v248-stat" title={`${item.type}: total ${item.total}, available ${item.available}, issued ${item.issued}${expanded === 'Box' ? `, transfer stock ${item.transferStock}` : ''}`}>
              <span>{item.type}</span><strong>{expanded === 'Books' ? item.available : item.available}</strong>
              <small>Issued {item.issued}{expanded === 'Box' && item.transferStock ? ` · Transfer ${item.transferStock}` : ''}</small>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
const blank = {
  name: "",
  houseName: "",
  mobile: "",
  place: "",
  localBodyType: "",
  localBodyName: "",
  ward: "",
  area: "",
  landmark: "",
  pin: "",
  district: "",
  state: "",
  country: "",
  fatherName: "",
  fatherMobile: "",
  fatherPlace: "",
  fatherAddress: { country: 'India', state: '', district: '', localBodyType: '', localBodyName: '', ward: '', pin: '', area: '' },
  education: "",
  joiningDate: "",
  archiveDate: "",
  endingDate: "",
  referral: "",
  work: {
    country: "",
    state: "",
    district: "",
    localBodyType: "",
    localBodyName: "",
    department: "",
    ward: "",
    pins: [] as string[],
    areas: [] as string[],
  },
  salary: { general: 0, nercha: 0, yatheem: 0, box: 0, allowancePaise: 0, generalCommissionTwo: 0, generalAllowanceTwoPaise: 0 },
};
function Profile() {
  const location = useLocation();
  const navigate = useNavigate();
  const linkedId = new URLSearchParams(location.search).get('id');
  const { data: linkedProfile } = useData<Row>(linkedId ? `/profiles/${linkedId}` : '/departments', `profile-link-${linkedId}`);
  const { act, error, notice } = useAction();
  const [query, setQuery] = useState("");
  const { data: matches } = useData<Row[]>(
    `/profiles?q=${encodeURIComponent(query)}`,
  );
  const { data: departments } = useData<Row[]>('/departments');
  const departmentOptions = ['', ...new Set([
    'Admin', 'Management', 'Office', 'Field Executive',
    ...(departments || []).map((d) => d.name),
  ].filter(Boolean))];
  const { data: allProfiles } = useData<Row[]>('/profiles?limit=100', 'profile-suggestions');
  const uniq = (values: unknown[]) => [...new Set(values.map((v) => String(v || '').trim()).filter(Boolean))];
  const personalOptions = (key: string, parentKey?: string, parentValue?: string) => uniq(
    (allProfiles || [])
      .filter((p) => !parentKey || !parentValue || String(p[parentKey] || '').trim() === parentValue)
      .map((p) => p[key]),
  );
  const workOptions = (key: string, parentKey?: string, parentValue?: string) => {
    const rows = (allProfiles || []).filter((p) => !parentKey || !parentValue || String(p.work?.[parentKey] || '').trim() === parentValue);
    if (key === 'pins' || key === 'areas') return uniq(rows.flatMap((p) => p.work?.[key] || []));
    return uniq(rows.map((p) => p.work?.[key]));
  };
  const fatherOptions = (key: string, parentKey?: string, parentValue?: string) => uniq(
    (allProfiles || []).filter(p => !parentKey || !parentValue || String(p.fatherAddress?.[parentKey] || p[parentKey] || '').trim() === parentValue).map(p => p.fatherAddress?.[key] || p[key]),
  );
  const [selected, setSelected] = useState<Row | null>(null);
  const { data: reactivations } = useQuery<Row[]>({ queryKey: ['reactivation-history', selected?._id], enabled: !!selected?._id, queryFn: () => api(`/profiles/${selected?._id}/reactivation`) });
  const [form, setForm] = useState<typeof blank>(structuredClone(blank));
  const [panel, setPanel] = useState("");
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState("Active");
  useEffect(() => {
    if (linkedId && linkedProfile && linkedProfile._id === linkedId && selected?._id !== linkedId && !dirty) {
      setSelected(linkedProfile);
       setForm({ ...structuredClone(blank), ...linkedProfile, work: { ...blank.work, ...linkedProfile.work }, fatherAddress: { ...blank.fatherAddress, ...linkedProfile.fatherAddress }, salary: { ...blank.salary, ...linkedProfile.salary } });
      setStatus(linkedProfile.status);
      setPanel('Personal Information');
    }
  }, [linkedId, linkedProfile, selected?._id, dirty]);
  const pick = (p: Row) => {
    if (dirty && !confirm("Discard unsaved profile changes?")) return;
    setSelected(p);
    setForm({
      ...structuredClone(blank),
      ...p,
      work: { ...blank.work, ...p.work },
      fatherAddress: { ...blank.fatherAddress, ...p.fatherAddress },
      salary: { ...blank.salary, ...p.salary },
    });
    setStatus(p.status);
    setDirty(false);
    setPanel("");
  };
  const clear = () => {
    if (dirty && !confirm("Discard unsaved profile changes?")) return;
    if (linkedId) navigate('/profile', { replace: true });
    setSelected(null);
    setForm(structuredClone(blank));
    setStatus("Active");
    setDirty(false);
    setPanel("");
    setQuery("");
  };
  const set = (key: keyof typeof blank, value: any) => {
    setForm((f) => ({ ...f, [key]: value }));
    setDirty(true);
  };
  const work = (key: keyof typeof blank.work, value: any) =>
    set("work", { ...form.work, [key]: value });
  const father = (key: keyof typeof blank.fatherAddress, value: string) =>
    set("fatherAddress", { ...form.fatherAddress, [key]: value });
  const save = async () => {
    const payload = {
      ...form,
      salary:
        form.work.department === "Field Executive" ? form.salary : undefined,
    };
    const result = await act(
      api<Row>(
        selected ? `/profiles/${selected._id}` : "/profiles",
        selected ? "PATCH" : "POST",
        payload,
      ),
    );
    if (result) {
      setSelected(result);
      setDirty(false);
    }
  };
  const fields = (names: (keyof typeof blank)[]) =>
    names.map((k) =>
      typeof form[k] === "string" ? (
        <Field
          key={k}
          label={String(k)}
          value={form[k] as string}
          onChange={(v) => set(k, v)}
          required={k === "name"}
        />
      ) : null,
    );
  const sections = [
    "Personal Information",
    "Work Information",
    "Salary Information",
    "Partner Ledger",
    "Book Records",
    "Box & Collection",
    "Referral, Relief & Assets",
    "Profile Status",
    "Family & Education",
  ];
  return (
    <div className="space-y-5">
      <Panel title="Find or create profile">
        <div className="gridform">
          <Field
            label="Search name, mobile, place or PIN"
            value={query}
            onChange={setQuery}
          />
          <div className="flex items-end">
            <Button onClick={clear} secondary>
              New Blank Profile
            </Button>
          </div>
        </div>
        {query && (
          <div className="max-h-40 overflow-auto">
            {matches?.map((p) => (
              <button
                key={p._id}
                onClick={() => pick(p)}
                className="block w-full border-b p-2 text-left hover:bg-teal-50"
              >
                {p.name} · {p.code} · {p.mobile}
              </button>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <strong>
            {selected ? `${selected.code} · ${selected.name}` : "New profile"}
          </strong>
          <span>{status}</span>
          <Button onClick={save} disabled={!form.name.trim()}>
            Save Profile
          </Button>
        </div>
        <Feedback error={error} notice={notice} />
      </Panel>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {sections.map((s) => (
          <button
            key={s}
            onClick={() => setPanel(panel === s ? "" : s)}
            className={`min-h-14 rounded-lg border p-3 text-left text-base font-semibold ${panel === s ? "border-[#17365d] bg-[#17365d] text-white" : "border-slate-200 bg-white text-[#17365d] hover:bg-slate-50"}`}
          >
            {s}
          </button>
        ))}
      </div>
      {panel && (
        <Panel title={panel}>
          <Button onClick={() => setPanel("")} secondary>
            Close / All Sub-Headings
          </Button>
          {panel === sections[0] && (
            <div className="gridform">
              {fields(["name", "houseName", "mobile", "place", "landmark", "joiningDate", "archiveDate", "endingDate"])}
              <Suggest label="Country" value={form.country} onChange={(v) => set("country", v)} options={personalOptions("country")} />
              <Suggest label="State" value={form.state} onChange={(v) => set("state", v)} options={personalOptions("state", "country", form.country)} />
              <Suggest label="District" value={form.district} onChange={(v) => set("district", v)} options={personalOptions("district", "state", form.state)} />
              <Suggest label="Local body type" value={form.localBodyType} onChange={(v) => set("localBodyType", v)} options={personalOptions("localBodyType", "district", form.district)} />
              <Suggest label="Local body name" value={form.localBodyName} onChange={(v) => set("localBodyName", v)} options={personalOptions("localBodyName", "localBodyType", form.localBodyType)} />
              <Suggest label="Ward / division" value={form.ward} onChange={(v) => set("ward", v)} options={personalOptions("ward", "localBodyName", form.localBodyName)} />
              <Suggest label="PIN code" value={form.pin} onChange={(v) => set("pin", v)} options={personalOptions("pin", "ward", form.ward)} />
              <Suggest label="Area" value={form.area} onChange={(v) => set("area", v)} options={personalOptions("area", "ward", form.ward)} />
            </div>
          )}
          {panel === sections[1] && (
            <div className="gridform">
              <Suggest label="Work country" value={form.work.country} onChange={(v) => work("country", v)} options={workOptions("country")} />
              <Suggest label="Work state" value={form.work.state} onChange={(v) => work("state", v)} options={workOptions("state", "country", form.work.country)} />
              <Suggest label="Work district" value={form.work.district} onChange={(v) => work("district", v)} options={workOptions("district", "state", form.work.state)} />
              <Suggest label="Local body type" value={form.work.localBodyType} onChange={(v) => work("localBodyType", v)} options={workOptions("localBodyType", "district", form.work.district)} />
              <Suggest label="Local body name" value={form.work.localBodyName} onChange={(v) => work("localBodyName", v)} options={workOptions("localBodyName", "localBodyType", form.work.localBodyType)} />
              <Suggest label="Ward / division" value={form.work.ward} onChange={(v) => work("ward", v)} options={workOptions("ward", "localBodyName", form.work.localBodyName)} />
              <Select
                label="department"
                value={form.work.department}
                onChange={(v) => work("department", v)}
                options={departmentOptions}
              />
              {(["pins", "areas"] as const).map((k) => (
                <label key={k}><span className="label">{k === 'pins' ? 'PIN codes' : 'Areas'} (comma-separated)</span><input className="field" list={`work-${k}-suggestions`} value={form.work[k].join(', ')} onChange={e => work(k, [...new Set(e.target.value.split(',').map(t => t.trim()).filter(Boolean))])} /><datalist id={`work-${k}-suggestions`}>{workOptions(k,'ward',form.work.ward).map(value => <option key={value} value={value} />)}</datalist></label>
              ))}
            </div>
          )}
          {panel === sections[2] &&
            (form.work.department === "Field Executive" ? (
              <div className="gridform">
                {(["general", "nercha", "yatheem", "box"] as const).map((k) => (
                  <Field
                    key={k}
                    label={`${k} commission %`}
                    type="number"
                    value={form.salary[k] / 100}
                    onChange={(v) =>
                      set("salary", {
                        ...form.salary,
                        [k]: Math.round(Number(v) * 100),
                      })
                    }
                  />
                ))}
                <Field
                  label="General allowance ₹"
                  type="number"
                  value={form.salary.allowancePaise / 100}
                  onChange={(v) =>
                    set("salary", { ...form.salary, allowancePaise: paise(v) })
                  }
                />
                <Field label="General commission two %" type="number" value={form.salary.generalCommissionTwo / 100} onChange={v => set('salary', { ...form.salary, generalCommissionTwo: Math.round(Number(v) * 100) })} />
                <Field label="General allowance two ₹" type="number" value={form.salary.generalAllowanceTwoPaise / 100} onChange={v => set('salary', { ...form.salary, generalAllowanceTwoPaise: paise(v) })} />
              </div>
            ) : (
              <div>
                Salary is available to Field Executives.{" "}
                <Button onClick={() => work("department", "Field Executive")}>
                  Set Field Executive
                </Button>
              </div>
            ))}
          {panel === sections[3] && (
            <SubLedger id={selected?._id} kind="partner-ledger" />
          )}
          {panel === sections[4] && (
            <History id={selected?._id} kind="book-history" />
          )}
          {panel === sections[5] && (
            <>
              <History id={selected?._id} kind="box-history" />
              <BoxSummary id={selected?._id} />
              {selected && ['office','field executive'].includes(String(form.work.department).toLowerCase()) && <OfficeBoxing profileId={selected._id} />}
            </>
          )}
          {panel === sections[6] && (
            <>
              <Field
                label="Referral"
                value={form.referral}
                onChange={(v) => set("referral", v)}
              />
              <SubLedger id={selected?._id} kind="reliefs" />
              <SubLedger id={selected?._id} kind="assets" />
            </>
          )}
          {panel === sections[7] && (
            <div className="space-y-3">
              {selected?.reactivatedFromId && <p>Reactivated from <Link className="text-teal-800 underline" to={`/profile?id=${selected.reactivatedFromId}`}>original archived profile</Link>.</p>}
              {selected?.reactivatedToId && <p>Original profile preserved. <Link className="text-teal-800 underline" to={`/profile?id=${selected.reactivatedToId}`}>Open linked active profile</Link>.</p>}
              {(reactivations || []).map(r => <p key={r._id} className="text-sm">{r.date} · {r.fromProfileId?.name} → {r.toProfileId?.name} · {r.bookIds?.length || 0} books · {r.boxIds?.length || 0} boxes · {r.customerIds?.length || 0} customers · transferred ledger balance {rupees(r.balancePaise)}</p>)}
              <div className="flex gap-3 items-end">
              <Select
                label="Status"
                value={status}
                onChange={setStatus}
                options={["Active", "Archive", "Closed"]}
              />
              <Button
                onClick={async () => {
                  if (selected) {
                    const reactivating = selected.status === 'Archive' && status === 'Active';
                    const result = await act<Row>(reactivating
                      ? api(`/profiles/${selected._id}/reactivate`, 'POST', { date: today() })
                      : api(`/profiles/${selected._id}/status`, "PATCH", { status }));
                    if (result) { setSelected(result); setStatus(result.status); if (reactivating) navigate(`/profile?id=${result._id}`); }
                  }
                }}
              >
                Apply Status
              </Button>
              </div>
            </div>
          )}
           {panel === sections[8] && <div className="gridform">{fields(['fatherName','fatherMobile','fatherPlace','education'])}{(['country','state','district','localBodyType','localBodyName','ward','pin','area'] as const).map((key, index, keys) => <Suggest key={key} label={`Father's ${key}`} value={form.fatherAddress[key]} onChange={v => father(key,v)} options={fatherOptions(key,index ? keys[index - 1] : undefined,index ? form.fatherAddress[keys[index - 1]] : undefined)} />)}</div>}
        </Panel>
      )}
    </div>
  );
}
function History({ id, kind }: { id?: string; kind: string }) {
  const { data } = useData<Row[]>(
    id ? `/profiles/${id}/${kind}` : "/departments",
    `${kind}-${id}`,
  );
  return id ? (
    <List
      rows={data}
      columns={[
        ["Date", (r) => r.date],
        ["Action", (r) => r.action],
        ["Details", (r) => r.bookId?.bookNo || r.qty || ""],
      ]}
    />
  ) : (
    <p>Save a profile first.</p>
  );
}
function BoxSummary({ id }: { id?: string }) {
  const { data } = useData<Record<string, number>>(
    id ? `/profiles/${id}/box-summary` : "/departments",
    `box-summary-${id}`,
  );
  return id ? (
    <p>
      Issued {data?.issued || 0} · Returned {data?.returned || 0} · Paid{" "}
      {data?.paid || 0} · Collection balance {data?.balance || 0} · Physical in
      hand {data?.physicalInHand || 0}
    </p>
  ) : null;
}
function SubLedger({ id, kind }: { id?: string; kind: string }) {
  const { data } = useData<Row[]>(
    id ? `/profiles/${id}/${kind}` : "/departments",
    `${kind}-${id}`,
  );
  const { act, error, notice } = useAction();
  const [amount, setAmount] = useState("");
  const [name, setName] = useState("");
  const [type, setType] = useState("Given");
  const [assetCode, setAssetCode] = useState('');
  const [entryDate, setEntryDate] = useState(today());
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!id) return;
    const body =
      kind === "assets"
        ? { name, code: assetCode, valuePaise: paise(amount), givenDate: entryDate }
        : kind === "reliefs"
          ? {
              date: entryDate,
              note: name,
              product: "",
              amountPaise: paise(amount),
            }
          : { date: entryDate, type, note: name, amountPaise: paise(amount) };
    const result = await act(api(`/profiles/${id}/${kind}`, "POST", body));
    if (result) {
      setAmount("");
      setName("");
      setAssetCode('');
    }
  };
  return id ? (
    <div className="space-y-2">
      <h3 className="font-semibold">{kind}</h3>
      <form onSubmit={submit} className="gridform">
        <Field
          label={kind === "assets" ? "Asset name" : "Note"}
          value={name}
          onChange={setName}
          required
        />
        {kind === 'assets' && <Field label="Asset number / code" value={assetCode} onChange={setAssetCode} required />}
        <Field
          label="Amount ₹"
          type="number"
          value={amount}
          onChange={setAmount}
          required
        />
        <Field label="Date" type="date" value={entryDate} onChange={setEntryDate} />
        {kind === "partner-ledger" && (
          <Select
            label="Type"
            value={type}
            onChange={setType}
            options={["Given", "Recovered"]}
          />
        )}
        <div className="self-end">
          <Button>Add entry</Button>
        </div>
      </form>
      <Feedback error={error} notice={notice} />
      <List
        rows={data}
        columns={[
          ["Date", (r) => r.date || r.givenDate || r.name],
          ["Type", (r) => r.type || r.product || r.code],
          ["Amount", (r) => rupees(r.amountPaise ?? r.valuePaise)],
          ...(kind === 'assets' ? [['Status', (r: Row) => r.returnedAt ? `Returned ${r.returnDate} · ${r.returnReason}` : 'In hand'],['Action', (r: Row) => r.returnedAt ? '—' : <Button secondary onClick={async () => { const reason = prompt('Reason for return'); if (reason?.trim()) await act(api(`/profiles/${id}/assets/${r._id}/return`, 'POST', { returnDate: today(), returnReason: reason.trim() })); }}>Return</Button>]] as [string, (r: Row) => ReactNode][] : []),
        ]}
      />
      {kind === "partner-ledger" && (
        <p className="font-semibold">
          Balance:{" "}
          {rupees(
            data?.reduce(
              (sum, r) =>
                sum + (r.type === "Given" ? r.amountPaise : -r.amountPaise),
              0,
            ),
          )}
        </p>
      )}
    </div>
  ) : (
    <p>Save a profile first.</p>
  );
}

function Stock({ entity }: { entity: "books" | "boxes" }) {
  const { data: records } = useData<Row[]>(`/${entity}`);
  const { data: profiles } = useData<Row[]>("/profiles?limit=100");
  const { data: boxTypes } = useData<string[]>('/box-types');
  const { act, error, notice } = useAction();
  const [tab, setTab] = useState("");
  const [type, setType] = useState("General");
  const [boxType, setBoxType] = useState('Box');
  const [prefix, setPrefix] = useState(entity === "boxes" ? "Q" : "");
  const [start, setStart] = useState("1");
  const [count, setCount] = useState("1");
  const [leaves, setLeaves] = useState("100");
  const [numbering, setNumbering] = useState("Single");
  const [preview, setPreview] = useState<string[]>([]);
  const [profileId, setProfile] = useState("");
  const [action, setAction] = useState("issue");
  const [ids, setIds] = useState<string[]>([]);
  const [qty, setQty] = useState("1");
  const [entryDate, setEntryDate] = useState(today());
  const generateBody = {
    type: entity === "boxes" ? boxType : type,
    prefix,
    start: Number(start),
    count: Number(count),
    numbering,
    leavesPerBook: Number(leaves),
  };
  const generation = async (save: boolean) => {
    const result = await act(
      api<any>(
        `/${entity}/generate${save ? "" : "/preview"}`,
        "POST",
        generateBody,
      ),
      save ? "Stock created" : "Preview ready",
    );
    if (result) {
      if (save) {
        setIds([]);
        setPreview([]);
      } else setPreview(result);
    }
  };
  const move = async () => {
    const body =
      entity === "books"
        ? { profileId, ids, date: entryDate }
        : { profileId, qty: Number(qty), boxType, date: entryDate };
    const result = await act(
      api(`/${entity}/${action}`, "POST", body),
      "Movement recorded",
    );
    if (result) setIds([]);
  };
  const tabs =
    entity === "books"
      ? ["Book Generate", "Issue & Return", "Stock & Balance"]
      : ["Box Create & Stock", "Issue, Return & Balance"];
  return (
    <div className="space-y-5">
      <PressOrders mode={entity === 'books' ? 'Book' : 'Box'} />
      {entity === 'books' && <DigitalBooks />}
      {entity === 'boxes' && <OfficeBoxing />}
      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <Button
            key={t}
            secondary={tab !== t}
            onClick={() => setTab(tab === t ? "" : t)}
          >
            {t}
          </Button>
        ))}
      </div>
      {tab && (
        <Panel title={tab}>
          <Feedback error={error} notice={notice} />
          {tab === tabs[0] && (
            <>
              <div className="gridform">
                {entity === "books" && (
                  <Select
                    label="Book type"
                    value={type}
                    onChange={(v) => {
                      setType(v);
                      if (v === "Box") setPrefix("Q");
                    }}
                    options={["General", "Nercha", "Yatheem", "Box"]}
                  />
                )}
                {entity === 'boxes' && <Select label="Box type" value={boxType} onChange={setBoxType} options={boxTypes || ['Box']} />}
                <Field
                  label="Serial prefix"
                  value={type === "Box" && entity === "books" ? "Q" : prefix}
                  onChange={setPrefix}
                />
                <Field
                  label="Start number"
                  type="number"
                  value={start}
                  onChange={setStart}
                />
                <Field
                  label="Count (1–500)"
                  type="number"
                  value={count}
                  onChange={setCount}
                />
                {entity === "books" && (
                  <Field
                    label="Leaves / book"
                    type="number"
                    value={leaves}
                    onChange={setLeaves}
                  />
                )}
                <Select
                  label="Numbering"
                  value={numbering}
                  onChange={setNumbering}
                  options={["Single", "PairedAB"]}
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button secondary onClick={() => generation(false)}>
                  Preview
                </Button>
                <Button onClick={() => generation(true)}>Create stock</Button>
              </div>
              {preview.length > 0 && (
                <p className="break-all text-sm">
                  {preview.length} serials: {preview.slice(0, 25).join(", ")}
                  {preview.length > 25 ? " …" : ""}
                </p>
              )}
            </>
          )}
          {tab === tabs[1] && (
            <>
              <div className="gridform">
                <label>
                  <span className="label">Profile</span>
                  <select
                    className="field"
                    value={profileId}
                    onChange={(e) => setProfile(e.target.value)}
                  >
                    <option value="">Select profile</option>
                    {profiles?.map((p) => (
                      <option key={p._id} value={p._id}>
                        {p.name} · {p.code}
                      </option>
                    ))}
                  </select>
                </label>
                <Select
                  label="Action"
                  value={action}
                  onChange={(v) => {
                    setAction(v);
                    setIds([]);
                  }}
                  options={
                    entity === "books"
                      ? ["issue", "return"]
                      : ["issue", "return", "paid"]
                  }
                />
                {entity === "boxes" && (
                  <><Select label="Box type" value={boxType} onChange={setBoxType} options={boxTypes || ['Box']} /><Field label="Quantity" type="number" value={qty} onChange={setQty} /></>
                )}
                <Field
                  label="Date"
                  type="date"
                  value={entryDate}
                  onChange={setEntryDate}
                />
              </div>
              {entity === "books" && (
                <div className="max-h-56 overflow-auto rounded-xl border p-3">
                  {records
                    ?.filter((r) =>
                      action === "issue"
                        ? ["Fresh", "Returned", "Partial"].includes(r.status)
                        : r.status === "Issued" && r.holderId === profileId,
                    )
                    .map((r) => (
                      <label key={r._id} className="flex gap-2 border-b py-1">
                        <input
                          type="checkbox"
                          checked={ids.includes(r._id)}
                          onChange={() =>
                            setIds((current) =>
                              current.includes(r._id)
                                ? current.filter((id) => id !== r._id)
                                : [...current, r._id],
                            )
                          }
                        />
                        {r.bookNo} · {r.type} · {r.status}{r.status === 'Partial' ? ` · ${r.remainingLeaves?.length || 0} remaining leaves` : ''}
                      </label>
                    ))}
                </div>
              )}
              <Button
                disabled={!profileId || (entity === "books" && !ids.length)}
                onClick={move}
              >
                Apply {action}
              </Button>
            </>
          )}
          {(tab === tabs[2] || (entity === "boxes" && tab === tabs[0])) && (
            <List
              rows={records}
              columns={[
                ["Serial", (r) => r.bookNo || r.boxNo],
                ["Type", (r) => r.type],
                [
                  "Leaf range",
                  (r) => (r.leafStart ? `${r.leafStart}–${r.leafEnd}` : "—"),
                ],
                ["Status", (r) => r.status],
                [
                  "Holder",
                  (r) =>
                    profiles?.find((p) => p._id === r.holderId)?.name || "—",
                ],
              ]}
            />
          )}
        </Panel>
      )}
    </div>
  );
}

function Receipt({ bill }: { bill: Row }) {
  return (
    <article className="mx-auto max-w-3xl bg-white p-8 text-slate-900">
      <header className="mb-6 border-b pb-4 text-center">
        <h2
          style={{ fontFamily: "Georgia,serif" }}
          className="text-2xl font-bold text-teal-800"
        >
          CMC MADAVOOR
        </h2>
        <p>Official Receipt · #{bill.billNo}</p>
      </header>
      <div className="flex justify-between">
        <p>
          {bill.personNameSnapshot}
          <br />
          {bill.mode}
        </p>
        <p>
          Transaction date: {bill.date}
          <br />
          Printed: {new Date().toLocaleString("en-IN")}
        </p>
      </div>
      <p className="my-3">{bill.bankNote}</p>
      <div className="overflow-x-auto">
        <table>
          <thead>
            <tr>
              {[
                "Category",
                "Rate",
                "Collected",
                "Comm.",
                "Net Comm.",
                "Allow.",
                "Net",
              ].map((x) => (
                <th key={x}>{x}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {bill.categoryRows?.map((r: Row) => (
              <tr key={r.category}>
                <td>{r.category}</td>
                <td>{(r.rateBps || 0) / 100}%</td>
                <td>{rupees(r.collectedPaise)}</td>
                <td>{rupees(r.commissionPaise)}</td>
                <td>{rupees(r.netAfterCommissionPaise)}</td>
                <td>{rupees(r.allowancePaise)}</td>
                <td>{rupees(r.netPaise)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-5 font-bold">
        Collected: {rupees(bill.collectedPaise)} · Net payable:{" "}
        {rupees(bill.netAmountPaise)}
      </div>
      {bill.mode === 'Commission' && <p className="mt-2 text-sm">Bank {rupees(bill.bankPaise)} · Advance applied {rupees(bill.advanceAppliedPaise)} · Cash received {rupees(bill.paidCashPaise)} · Current bill shortfall <strong>{rupees(bill.currentDebtPaise ?? bill.settlement?.currentDebtPaise)}</strong> · Allowance cut {rupees(bill.allowanceCutPaise ?? bill.settlement?.allowanceCutPaise)} · Category {bill.categoryCode || bill.settlement?.categoryCode || 'Uncategorized'}</p>}
      {bill.mode === 'Commission' && <p className="text-sm">Extension {bill.extensionDays || 0} days · {bill.items?.map((item: Row) => `${item.bookNo} ${item.group || 'G1'}: ${item.overdueDays || 0} overdue days`).join(' · ') || 'No book status'}</p>}
      <p className="text-sm">{bill.items?.filter((item: Row) => item.collectionMode !== 'Skip').map((item: Row) => `${item.bookNo} · ${item.collectionMode} · leaves ${(item.leaves || []).join(', ')}`).join(' | ')}</p>
      <p className="mt-5 text-sm">
        Books:{" "}
        {bill.bookSnapshot?.map((b: Row) => b.bookNo).join(", ") || "None"}
        <br />
        Box issued: {bill.boxSnapshot?.issued || 0}, returned:{" "}
        {bill.boxSnapshot?.returned || 0}, paid: {bill.boxSnapshot?.paid || 0}
      </p>
      {bill.voidedAt && (
        <p className="mt-5 font-bold text-red-700">VOID · {bill.voidReason}</p>
      )}
    </article>
  );
}
function BillScreen() {
  const { data: profiles } = useData<Row[]>("/profiles?limit=100");
  const { data: bills } = useData<Row[]>("/bills");
  const { data: pendingBills } = useData<Row[]>("/bills/pending");
  const { data: books } = useData<Row[]>("/books?limit=100");
  const { act, error, notice } = useAction();
  const [profileId, setProfile] = useState("");
  const [billPanel, setBillPanel] = useState('Create Bill');
  const [billSearch, setBillSearch] = useState('');
  const [mode, setMode] = useState("Non-Commission");
  const [entryDate, setEntryDate] = useState(today());
  const [bankNote, setBankNote] = useState("");
  const [bank, setBank] = useState('');
  const [cash, setCash] = useState('');
  const [advance, setAdvance] = useState('');
  const [extensionDays, setExtensionDays] = useState('0');
  const [bankVerified, setBankVerified] = useState(false);
  const [bookVerified, setBookVerified] = useState(false);
  const [pendingId, setPendingId] = useState('');
  const [letter, setLetter] = useState<File | null>(null);
  const [drafts, setDrafts] = useState<
    Record<string, { collectionMode: string; amount: string; group?: string; selectedLeaves?: string }>
  >({});
  const [preview, setPreview] = useState<Row | null>(null);
  const [printed, setPrinted] = useState<Row | null>(null);
  const assigned =
    books?.filter((b) => b.holderId === profileId && b.status === "Issued") ||
    [];
  const body = {
    profileId,
    date: entryDate,
    mode,
    bankNote,
    bankPaise: paise(bank),
    cashPaise: mode === 'Commission' ? paise(cash) : undefined,
    advanceAppliedPaise: paise(advance),
    extensionDays: Number(extensionDays),
    bankVerified,
    bookVerified,
    ...(pendingId ? { pendingId } : {}),
    items: assigned.map((b) => ({
      bookId: b._id,
      collectionMode: drafts[b._id]?.collectionMode || "Skip",
      group: drafts[b._id]?.group || 'G1',
      selectedLeaves: (drafts[b._id]?.selectedLeaves || '').split(/[\s,;]+/).filter(Boolean).map(Number),
      amountPaise: paise(drafts[b._id]?.amount || "0"),
    })),
  };
  const action = async (save: boolean) => {
    const result = await act(
      api<Row>(save ? "/bills" : "/bills/preview", "POST", body),
      save ? "Bill saved" : "Preview ready",
    );
    if (result) {
      setPreview(
        save
          ? result
          : {
              ...result,
              personNameSnapshot: profiles?.find((p) => p._id === profileId)
                ?.name,
              date: entryDate,
              mode,
              bankNote,
            },
      );
      if (save) {
        setPrinted(result);
        setDrafts({});
        setPendingId('');
      }
    }
  };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">{['Create Bill','Pending','History','Archive','Search'].map(label => <Button key={label} secondary={billPanel !== label} onClick={() => setBillPanel(label)}>{label}</Button>)}</div>
      {billPanel === 'Create Bill' && <>
      <Panel title="Create bill">
        <div className="flex flex-wrap gap-2"><Button secondary={mode !== 'Commission'} onClick={() => setMode('Commission')}>Field · Field Executive</Button><Button secondary={mode !== 'Non-Commission'} onClick={() => setMode('Non-Commission')}>Non Field · Other Departments</Button></div>
        <div className="gridform">
          <label>
            <span className="label">Profile</span>
            <select
              className="field"
              value={profileId}
              onChange={(e) => {
                setProfile(e.target.value);
                setDrafts({});
                setPreview(null);
              }}
            >
              <option value="">Select profile</option>
              {profiles?.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.name} · {p.code}
                </option>
              ))}
            </select>
          </label>
          <Field
            label="Transaction date"
            value={entryDate}
            onChange={setEntryDate}
            type="date"
          />
           <Field label="Bank / note" value={bankNote} onChange={setBankNote} />
           {mode === 'Commission' && <><Field label="Bank amount ₹" type="number" value={bank} onChange={setBank} /><Field label="Valid advance applied ₹" type="number" value={advance} onChange={setAdvance} /><Field label="Cash received ₹" type="number" value={cash} onChange={setCash} /></>}
           {mode === 'Commission' && <Field label="Extension days" type="number" value={extensionDays} onChange={setExtensionDays} />}
         </div>
         {mode === 'Commission' && <div className="flex flex-wrap gap-4"><label><input type="checkbox" checked={bankVerified} onChange={e => setBankVerified(e.target.checked)} /> Bank records reverified</label><label><input type="checkbox" checked={bookVerified} onChange={e => setBookVerified(e.target.checked)} /> Book records reverified</label></div>}
         {pendingId && <p className="text-sm text-amber-800">Reopened pending bill · {entryDate}. Reverify bank and books before saving.</p>}
        <List
          rows={assigned}
          columns={[
            ["Book", (b) => b.bookNo],
            ["Type", (b) => b.type],
              ["Leaves", (b) => `${b.leafStart}–${b.leafEnd}${b.remainingLeaves?.length ? ` · ${b.remainingLeaves.length} remaining` : ''}`],
              ...(mode === 'Commission' ? [["Period", (b: Row) => <select className="field" aria-label={`Period for ${b.bookNo}`} value={drafts[b._id]?.group || 'G1'} onChange={e => setDrafts(s => ({ ...s, [b._id]: { ...s[b._id], collectionMode: s[b._id]?.collectionMode || 'Skip', amount: s[b._id]?.amount || '', group: e.target.value } }))}><option value="G1">G1 · 40 days</option><option value="G2">G2 · 70 days</option></select>]] as [string, (row: Row) => ReactNode][] : []),
            [
              "State",
              (b) => (
                <select
                  className="field"
                  value={drafts[b._id]?.collectionMode || "Skip"}
                  onChange={(e) =>
                    setDrafts((s) => ({
                      ...s,
                      [b._id]: {
                         collectionMode: e.target.value,
                          amount: s[b._id]?.amount || "",
                          group: s[b._id]?.group || 'G1',
                          selectedLeaves: s[b._id]?.selectedLeaves || '',
                      },
                    }))
                  }
                >
                   {["Skip", "Collected", "Partial", "Lost"].map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              ),
            ],
            ["Partial leaves", (b) => drafts[b._id]?.collectionMode === 'Partial' ? <input className="field min-w-36" aria-label={`Partial leaves for ${b.bookNo}`} placeholder="101, 102" value={drafts[b._id]?.selectedLeaves || ''} onChange={e => setDrafts(s => ({ ...s, [b._id]: { ...s[b._id], amount: s[b._id]?.amount || '', collectionMode: 'Partial', group: s[b._id]?.group || 'G1', selectedLeaves: e.target.value } }))} /> : '—'],
            [
              "Amount ₹",
              (b) => (
                <input
                  className="field min-w-28"
                  type="number"
                  min="0"
                  step="0.01"
                  value={drafts[b._id]?.amount || ""}
                  onChange={(e) =>
                    setDrafts((s) => ({
                      ...s,
                      [b._id]: {
                        collectionMode:
                           Number(e.target.value) > 0
                             ? ['Partial','Lost'].includes(s[b._id]?.collectionMode || '')
                               ? s[b._id]!.collectionMode
                               : "Collected"
                            : "Skip",
                          amount: e.target.value,
                          group: s[b._id]?.group || 'G1',
                          selectedLeaves: s[b._id]?.selectedLeaves || '',
                      },
                    }))
                  }
                />
              ),
            ],
          ]}
        />
         <div className="flex gap-2">
           <Button secondary onClick={async () => { const saved = await act<Row>(api('/bills/pending', 'POST', body), 'Saved as Pending'); if (saved) { setPendingId(''); setBillPanel('Pending'); } }} disabled={!profileId || !assigned.length}>Save Pending</Button>
          <Button
            secondary
            onClick={() => action(false)}
             disabled={!profileId || !assigned.length}
          >
            Preview
          </Button>
          <Button
            onClick={() => action(true)}
             disabled={!profileId || !assigned.length || (mode === 'Commission' && (!bankVerified || !bookVerified || cash === ''))}
          >
            Save bill
          </Button>
        </div>
        <Feedback error={error} notice={notice} />
      </Panel>
      {preview && (
        <div className="card">
          <Receipt bill={preview} />
        </div>
      )}
       </>}
       {billPanel === 'Pending' && <Panel title="Pending Bills"><List rows={pendingBills} columns={[
         ['Profile', r => r.profileId?.name || 'Unknown'],
         ['Saved date', r => r.date],
         ['Mode', r => r.payload?.mode],
         ['Action', r => <div className="flex flex-wrap gap-2"><Button onClick={async () => {
           const result = await act<Row>(api(`/bills/pending/${r._id}/reopen`, 'POST', {}), 'Pending bill reopened with today’s billing date');
           if (!result) return;
           const v = result.draft.payload;
           setProfile(v.profileId); setMode(v.mode); setEntryDate(v.date); setBankNote(v.bankNote || ''); setBank(String((v.bankPaise || 0) / 100)); setCash(String((v.cashPaise || 0) / 100)); setAdvance(String((v.advanceAppliedPaise || 0) / 100)); setExtensionDays(String(v.extensionDays || 0));
            setDrafts(Object.fromEntries((v.items || []).map((item: Row) => [String(item.bookId), { collectionMode: item.collectionMode, amount: String(item.amountPaise / 100), group: item.group || 'G1', selectedLeaves: (item.selectedLeaves || []).join(', ') }])));
           setBankVerified(false); setBookVerified(false); setPendingId(r._id); setPreview({ ...result.preview, personNameSnapshot: r.profileId?.name, date: v.date, mode: v.mode }); setBillPanel('Create Bill');
         }}>Reopen & recalculate</Button><Button secondary onClick={() => { if (confirm('Cancel this pending bill?')) void act(api(`/bills/pending/${r._id}`, 'DELETE'), 'Pending bill cancelled'); }}>Cancel</Button></div>],
       ]} /></Panel>}
       {billPanel === 'Search' && <Field label="Search profile name or bill number" value={billSearch} onChange={setBillSearch} />}
       {!['Create Bill','Pending'].includes(billPanel) && <Panel title={billPanel === 'Archive' ? 'Archived bills' : 'Saved bills'}>
        <List
          rows={bills?.filter(r => billPanel === 'Archive' ? !!r.archivedAt : billPanel === 'Search' ? `${r.billNo} ${r.personNameSnapshot}`.toLowerCase().includes(billSearch.toLowerCase()) : !r.archivedAt)}
          columns={[
            ["Bill #", (r) => r.billNo],
            ["Date", (r) => r.date],
            ["Profile", (r) => r.personNameSnapshot],
             ["Net", (r) => rupees(r.netAmountPaise)],
             ["Current debt", (r) => rupees(r.currentDebtPaise)],
            [
              "Action",
              (r) => (
                <div className="flex gap-2"><Button secondary onClick={() => setPrinted(r)}>View / Print</Button>{billPanel !== 'Search' && <Button secondary onClick={async () => { if (billPanel === 'Archive' || confirm(`Archive bill #${r.billNo}?`)) await act(api(`/bills/${r._id}/${billPanel === 'Archive' ? 'restore' : 'archive'}`, 'POST', billPanel === 'Archive' ? {} : { mode: 'Complete', note: '' })); }}>{billPanel === 'Archive' ? 'Restore' : 'Archive'}</Button>}</div>
              ),
            ],
          ]}
        />
        <Feedback error={error} notice={notice} />
      </Panel>
      }
       {printed && (
         <div className="card no-print">
           <Receipt bill={printed} />
           {printed.mode === 'Commission' && printed._id && <div className="mt-4 rounded border border-slate-300 p-3"><h3 className="font-semibold">📎 Debt Permission Letter</h3><p>Current bill debt {rupees(printed.currentDebtPaise)} · {printed.debtPermissionConfirmedAt ? 'Done' : printed.debtPermissionFileId ? 'Attached — confirm with Done' : 'No letter attached'}</p><input aria-label="Attach debt permission letter" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={e => setLetter(e.target.files?.[0] || null)} /><div className="flex flex-wrap gap-2 pt-2"><Button secondary disabled={!letter} onClick={async () => { if (!letter) return; const data = new FormData(); data.append('file', letter); const updated = await act<Row>(apiUpload(`/bills/${printed._id}/debt-permission/file`, data) as Promise<Row>, 'Letter attached'); if (updated) { setPrinted(updated); setLetter(null); } }}>Attach</Button>{printed.debtPermissionFileId && <><Button secondary onClick={async () => { try { const blob = await apiBlob(`/bills/${printed._id}/debt-permission/file`); const url = URL.createObjectURL(blob); window.open(url, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(url), 60000); } catch (e) { alert((e as Error).message); } }}>Preview</Button>{!printed.debtPermissionConfirmedAt && <Button onClick={async () => { const updated = await act<Row>(api(`/bills/${printed._id}/debt-permission/done`, 'POST', {}), 'Permission confirmed'); if (updated) setPrinted(updated); }}>Done</Button>}</>}</div></div>}
          <div className="flex gap-2">
            <Button onClick={() => window.print()}>Print document</Button>
            <Button
              secondary
              onClick={() =>
                navigator.clipboard.writeText(
                  `CM Memorial Centre Madavoor Receipt #${printed.billNo}: ${rupees(printed.netAmountPaise)}`,
                )
              }
            >
              Copy summary
            </Button>
            <Button secondary onClick={() => setPrinted(null)}>
              Close
            </Button>
          </div>
        </div>
      )}
      {printed && (
        <div className="print-only hidden">
          <Receipt bill={printed} />
        </div>
      )}
    </div>
  );
}

function Ledger({ kind }: { kind: "payments" | "vouchers" }) {
  const { data } = useData<Row[]>(`/${kind}`);
  const { act, error, notice } = useAction();
  const [entryDate, setEntryDate] = useState(today());
  const [party, setParty] = useState("");
  const [amount, setAmount] = useState("");
  const [option, setOption] = useState(
    kind === "payments" ? "Cash" : "Receipt",
  );
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const result = await act(
      api(`/${kind}`, "POST", {
        date: entryDate,
        party,
        amountPaise: paise(amount),
        [kind === "payments" ? "method" : "type"]: option,
      }),
    );
    if (result) {
      setAmount("");
      setParty("");
    }
  };
  const total =
    data
      ?.filter((r) => !r.reversedAt)
      .reduce(
        (s, r) =>
          s +
          (kind === "vouchers" && r.type === "Payment"
            ? -r.amountPaise
            : kind === "payments" && r.method !== "Cash"
              ? 0
              : r.amountPaise),
        0,
      ) || 0;
  return (
    <Panel title={kind === "payments" ? "Incoming Payments" : "Voucher Ledger"}>
      <p className="text-2xl font-bold text-teal-900">
        {kind === "payments" ? "In-hand cash" : "Voucher balance"}:{" "}
        {rupees(total)}
      </p>
      <form className="gridform" onSubmit={submit}>
        <Field
          label="Date"
          value={entryDate}
          onChange={setEntryDate}
          type="date"
        />
        <Field
          label="Party / particulars"
          value={party}
          onChange={setParty}
          required
        />
        <Select
          label={kind === "payments" ? "Method" : "Type"}
          value={option}
          onChange={setOption}
          options={
            kind === "payments"
              ? ["Cash", "Bank", "UPI"]
              : ["Receipt", "Payment"]
          }
        />
        <Field
          label="Amount ₹"
          type="number"
          value={amount}
          onChange={setAmount}
          required
        />
        <div className="self-end">
          <Button>Save entry</Button>
        </div>
      </form>
      <Feedback error={error} notice={notice} />
      <List
        rows={data}
        columns={[
          ["Date", (r) => r.date],
          ["Party", (r) => r.party],
          ["Type", (r) => r.method || r.type],
          [
            "Amount",
            (r) =>
              `${r.type === "Payment" ? "−" : "+"}${rupees(r.amountPaise)}`,
          ],
          ["Status", (r) => (r.reversedAt ? "Reversed" : "Active")],
        ]}
      />
    </Panel>
  );
}

function Reports() {
  const { data: summary } = useData<Row[]>("/reports/bill-summary");
  const [district, setDistrict] = useState("");
  const [living, setLiving] = useState("");
  const [worked, setWorked] = useState("");
  const [cutoff, setCutoff] = useState(today());
  const { data: geography } = useData<Row[]>(
    `/reports/geography?district=${encodeURIComponent(district)}&living=${encodeURIComponent(living)}&worked=${encodeURIComponent(worked)}`,
  );
  const { data: latest } = useData<Row[]>(
    `/reports/last-bill?cutoff=${cutoff}`,
  );
  return (
    <div className="space-y-5">
      <V212Reports />
      <div className="no-print space-y-5">
      <Panel title="Bill totals">
        <ExportCsv name="bill-summary" headers={['Mode','Count','Net']} rows={(summary || []).map(r => [r.mode,r.count,Number(r.netPaise||0)/100])} />
        <List
          rows={summary?.map((r, i) => ({ ...r, _id: String(i) }))}
          columns={[
            ["Mode", (r) => r.mode],
            ["Count", (r) => r.count],
            ["Net", (r) => rupees(r.netPaise)],
          ]}
        />
      </Panel>
      <Panel title="District, Living & Worked Area Filter">
        <div className="gridform">
          <Field label="District" value={district} onChange={setDistrict} />
          <Field
            label="Living terms (comma-separated)"
            value={living}
            onChange={setLiving}
          />
          <Field
            label="Worked terms (comma-separated)"
            value={worked}
            onChange={setWorked}
          />
        </div>
        <ExportCsv name="geography" headers={['Profile','District','Work district']} rows={(geography || []).map(r => [r.name,r.district || '',r.work?.district || ''])} />
        <List
          rows={geography}
          columns={[
            ["Profile", (r) => r.name],
            ["District", (r) => r.district],
            ["Work district", (r) => r.work?.district],
          ]}
        />
      </Panel>
      <Panel title="Last Generated Bill By">
        <Field
          label="Cutoff date"
          type="date"
          value={cutoff}
          onChange={setCutoff}
        />
        <ExportCsv name="last-bill" headers={['Profile','Status','Last bill','Number']} rows={(latest || []).map(r => [r.profile?.name || '',r.generated ? 'Generated' : 'Not Generated',r.lastDate || 'Never',r.billNo || ''])} />
        <List
          rows={latest?.map((r, i) => ({
            ...r,
            _id: r.profile?._id || String(i),
          }))}
          columns={[
            ["Profile", (r) => r.profile?.name],
            ["Status", (r) => (r.generated ? "Generated" : "Not Generated")],
            ["Last bill", (r) => r.lastDate || "Never"],
            ["Number", (r) => r.billNo || "—"],
          ]}
        />
      </Panel>
      </div>
    </div>
  );
}
const locationFields = ["country", "state", "district", "localBodyType", "localBodyName", "pin", "ward", "area"] as const;
type LocationField = typeof locationFields[number];
const locationLabels: Record<LocationField, string> = {
  country: "Country",
  state: "State",
  district: "District",
  localBodyType: "Local body type",
  localBodyName: "Local body name",
  pin: "PIN code",
  ward: "Ward / division",
  area: "Area",
};
function profileLocationValues(p: Row, key: LocationField): string[] {
  const source = key === "ward" || key === "area" || key === "pin" ? p.work?.[key] : p[key] ?? p.work?.[key];
  return (Array.isArray(source) ? source : String(source || "").split(","))
    .map((v) => String(v).trim())
    .filter(Boolean);
}
function Search() {
  const [mode, setMode] = useState("");
  const [q, setQ] = useState("");
  const [structure, setStructure] = useState<Record<string, string>>({});
  const { data: profiles } = useData<Row[]>("/profiles?limit=100", "search-profiles");
  const url =
    mode === "Book Number Lookup"
      ? "/search/books"
      : "/search/leaves";
  const { data, error } = useData<Row[]>(
    `${url}?q=${encodeURIComponent(q)}`,
    `${mode}:${q}`,
  );
  const matches = (profiles || []).filter((p) =>
    locationFields.every((key) => {
      const wanted = (structure[key] || "").trim().toLowerCase();
      if (!wanted) return true;
      return profileLocationValues(p, key).some((v) => v.toLowerCase().includes(wanted));
    }),
  );
  const options = (key: LocationField) => {
    const index = locationFields.indexOf(key);
    const parents = locationFields.slice(0, index).map((k) => (structure[k] || "").trim().toLowerCase());
    return [...new Set((profiles || [])
      .filter((p) => locationFields.slice(0, index).every((k, i) => !parents[i] || profileLocationValues(p, k).some((v) => v.toLowerCase() === parents[i])))
      .flatMap((p) => profileLocationValues(p, key)))].sort();
  };
  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-teal-900 p-7 text-white">
        <h2 className="text-2xl font-bold">Find records quickly</h2>
        <p>Search the full address hierarchy, book serials and inclusive leaf ranges.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {["Locations & Areas", "Book Number Lookup", "Leaf Number Lookup"].map(
          (m) => (
            <Button
              key={m}
              secondary={mode !== m}
              onClick={() => {
                setMode(m);
                setQ("");
              }}
            >
              {m}
            </Button>
          ),
        )}
      </div>
      {mode === "Locations & Areas" && (
        <Panel title="Dependent location search">
          <p className="text-sm text-slate-600">Each field suggests only the values that match the fields above it. Suggestions come from saved profile and work addresses.</p>
          <div className="gridform">
            {locationFields.map((key) => (
              <Suggest
                key={key}
                label={locationLabels[key]}
                value={structure[key] || ""}
                onChange={(v) => setStructure((s) => ({ ...s, [key]: v }))}
                options={options(key)}
              />
            ))}
          </div>
          <Button secondary onClick={() => setStructure({})}>Clear filters</Button>
          <h3 className="font-bold">{matches.length} matching profiles</h3>
          <List
            rows={matches}
            columns={[
              ["Profile", (r) => r.name],
              ["Phone", (r) => r.mobile],
              ["Address", (r) => [r.place, r.localBodyName, r.pin, r.district].filter(Boolean).join(", ")],
              ["Work", (r) => [r.work?.localBodyName, r.work?.ward, r.work?.district].filter(Boolean).join(", ")],
            ]}
          />
        </Panel>
      )}
      {(mode === "Book Number Lookup" || mode === "Leaf Number Lookup") && (
        <Panel title={`${mode} · ${data?.length || 0} matches`}>
          <Field
            label="Search"
            value={q}
            onChange={setQ}
            placeholder={mode === "Leaf Number Lookup" ? "100 or 100-150" : "Book number"}
          />
          <Feedback error={error?.message} />
          <List
            rows={data?.map((r, i) => ({ ...r, _id: r._id || String(i) }))}
            columns={[
              ["Book", (r) => r.bookNo],
              ["Type", (r) => r.type],
              ["Leaves", (r) => `${r.leafStart}–${r.leafEnd}`],
              ["Status", (r) => r.status],
              ["Holder", (r) => r.holderId?.name || "—"],
            ]}
          />
        </Panel>
      )}
    </div>
  );
}
function Notes() {
  const [scope, setScope] = useState('Office');
  const [profileId, setProfileId] = useState('');
  const { data: profiles } = useData<Row[]>('/profiles?limit=100');
  const { data } = useData<Row[]>(`/special-notes${scope === 'Profile' && profileId ? `?profileId=${encodeURIComponent(profileId)}` : ''}`);
  const { act, error, notice } = useAction();
  const [entryDate, setEntryDate] = useState(today());
  const [editing, setEditing] = useState<Record<string, string>>({});
  const [filterDate, setFilterDate] = useState('');
  const [allNotes, setAllNotes] = useState(true);
  const [focusId, setFocusId] = useState('');
  useEffect(() => {
    if (focusId) { document.querySelector<HTMLInputElement>(`[data-note-id="${focusId}"]`)?.focus(); setFocusId(''); }
  }, [data, focusId]);
  const save = async (id: string) => {
    if (editing[id] !== undefined)
      await act(
        api(`/special-notes/${id}`, "PATCH", { text: editing[id] }),
        "Note saved",
      );
  };
  return (
    <Panel title="Special Note">
      <div className="flex gap-2"><Button secondary={scope !== 'Office'} onClick={() => { setScope('Office'); setAllNotes(true); }}>Office</Button><Button secondary={scope !== 'Profile'} onClick={() => { setScope('Profile'); setAllNotes(true); }}>Profile</Button></div>
      {scope === 'Profile' && <label><span className="label">Profile</span><select className="field" value={profileId} onChange={e => setProfileId(e.target.value)}><option value="">Select profile</option>{profiles?.map(p => <option key={p._id} value={p._id}>{p.name}</option>)}</select></label>}
      {(scope === 'Office' || profileId) && <>
      <div className="flex flex-wrap items-end gap-2">
        <Field
          label="Date"
          type="date"
          value={entryDate}
          onChange={setEntryDate}
        />
        <Button
          onClick={async () => { const created = await act(api<Row>('/special-notes', 'POST', { date: entryDate, text: '', ...(scope === 'Profile' ? { profileId } : {}) })); if (created) setFocusId(created._id); }}
        >
          + New Note
        </Button>
      </div>
      <div className="flex flex-wrap items-end gap-2"><Field label="Filter Date" value={filterDate} onChange={v => { setFilterDate(v); setAllNotes(false); }} type="date" /><Button secondary onClick={() => { setFilterDate(today()); setAllNotes(false); }}>Today</Button><Button secondary onClick={() => { setFilterDate(''); setAllNotes(true); }}>All Notes</Button></div>
      <Feedback error={error} notice={notice} />
      {data?.filter(n => allNotes || !filterDate || n.date === filterDate).map((n, i) => (
        <div key={n._id} className="border-b py-3">
          <p className="mb-2 text-xs text-slate-500">
            {n.date} · {new Date(n.createdAt).toLocaleTimeString("en-IN")}
          </p>
          <div className="flex gap-2">
            <input
              className="field"
              aria-label={`Note ${i + 1}`}
              data-note-id={n._id}
              value={editing[n._id] ?? n.text}
              onChange={(e) =>
                setEditing((v) => ({ ...v, [n._id]: e.target.value }))
              }
              onBlur={() => save(n._id)}
              onKeyDown={async (e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  await save(n._id);
                  const created = await act(api<Row>('/special-notes', 'POST', { date: n.date, text: '', ...(scope === 'Profile' ? { profileId } : {}) }));
                  if (created) setFocusId(created._id);
                }
              }}
            />
            <Button secondary onClick={() => save(n._id)}>
              Save
            </Button>
            <Button
              secondary
              onClick={() => {
                if (confirm("Delete this note?"))
                  void act(api(`/special-notes/${n._id}`, "DELETE"));
              }}
            >
              Delete
            </Button>
          </div>
        </div>
      ))}
      </>}
    </Panel>
  );
}

export default function App() {
  const [role, setRole] = useState("");
  const [ready, setReady] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const [selectedGroup, setSelectedGroup] = useState('Overview');
  useEffect(() => {
    const group = navGroups.find(g => g.tabs.some(tab => location.pathname === path(tab)));
    if (group) setSelectedGroup(group.name);
  }, [location.pathname]);
  useEffect(() => {
    api<{ token: string; user: { role: string } }>("/auth/refresh", "POST")
      .then((r) => {
        setToken(r.token);
        setRole(r.user.role);
      })
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);
  const [clock, setClock] = useState(new Date());
  useEffect(() => {
    const timer = setInterval(() => setClock(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);
  if (!ready) return <p className="p-8">Loading…</p>;
  if (!role)
    return (
      <Login
        onLogin={(token, newRole) => {
          setToken(token);
          setRole(newRole);
          navigate("/overview");
        }}
      />
    );
  return (
    <>
      <div className="shell v248-header sticky top-0 z-20">
        <div className="v248-header-inner mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-4 px-5 py-3">
          <Link to="/overview"><strong className="v248-brand block font-serif text-2xl">CM Memorial Centre Madavoor</strong><span className="block text-sm font-semibold text-slate-600">Accounts And Receipt Management</span></Link>
          <div className="v248-clock text-right"><strong className="block">{clock.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })}</strong><span className="block text-xs">{clock.toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' })}</span><span className="text-xs">{role} · <Link to="/change-password" className="underline">Change Password</Link> · <button className="underline" onClick={async () => { await api('/auth/logout','POST'); setToken(''); setRole(''); }}>Sign out</button></span></div>
        </div>
        <nav aria-label="Main navigation" className="v248-nav"><div className="mx-auto flex max-w-[1320px] flex-wrap justify-center gap-2 px-3 py-2">
          {navGroups.map(group => <button type="button" key={group.name} aria-pressed={selectedGroup === group.name} className="v248-tab" style={{ '--tab-bg': group.bg, '--tab-color': group.color } as CSSProperties} onClick={() => { setSelectedGroup(group.name); if (!group.tabs.some(tab => location.pathname === path(tab))) navigate(path(group.tabs[0])); }}>{group.name}</button>)}
        </div></nav>
        {navGroups.find(group => group.name === selectedGroup)?.tabs.length !== 1 && <nav aria-label="Section navigation" className="v248-subnav mx-auto flex max-w-[1320px] flex-wrap justify-center gap-2 px-3 py-2">{navGroups.find(group => group.name === selectedGroup)?.tabs.map(label => <NavLink key={label} to={path(label)} className={({ isActive }) => `v248-subtab ${isActive ? 'active' : ''}`}>{label}</NavLink>)}</nav>}
      </div>
      <main className="mx-auto max-w-[1320px] space-y-5 px-4 py-5">
        <Routes>
          <Route path="/" element={<Navigate to="/overview" />} />
          <Route path="/overview" element={<Overview />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/people" element={<People />} />
          <Route path="/book" element={<Stock entity="books" />} />
          <Route path="/box" element={<Stock entity="boxes" />} />
          <Route path="/bill" element={<BillScreen />} />
          <Route path="/payments" element={<PaymentsV212 />} />
          <Route path="/voucher" element={<VoucherV212 />} />
          <Route path="/digital-receipts" element={<DigitalReceipts />} />
          <Route path="/day-book" element={<DayBookV212 />} />
          <Route path="/cash-book" element={<CashBookV212 />} />
          <Route path="/handover" element={<HandoverV212 />} />
          <Route path="/category" element={<CategoryV212 />} />
          <Route path="/status" element={<StatusV212 />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/resources" element={<Resources />} />
          <Route path="/search" element={<Search />} />
          <Route path="/special-note" element={<Notes />} />
        </Routes>
      </main>
    </>
  );
}
