import { useState, useEffect, type ReactNode, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Link,
  NavLink,
  Route,
  Routes,
  Navigate,
  useNavigate,
} from "react-router-dom";
import { api, setToken, today, rupees, paise, type Row } from "./api";

const nav = [
  "Overview",
  "Profile",
  "Book",
  "Box",
  "Bill",
  "Payments",
  "Voucher",
  "Reports",
  "Search",
  "Special Note",
  "Change Password",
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
          CMC MADAVOOR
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
function Overview() {
  const { data, isLoading, error } =
    useData<Record<string, number>>("/overview");
  if (isLoading) return <p>Loading overview…</p>;
  if (error) return <Feedback error={error.message} />;
  const cards: [string, number, string][] = [
    ["Active Profiles", data?.activeProfiles || 0, "profile"],
    ["Books In-Hand", data?.booksInHand || 0, "book"],
    ["Boxes In-Hand", data?.boxesInHand || 0, "box"],
    ["Pending Bills (estimate)", data?.pendingBillsEstimate || 0, "bill"],
  ];
  return (
    <div className="space-y-5">
      <Link
        to="/voucher"
        className="block rounded-2xl bg-teal-900 p-7 text-white shadow-lg"
      >
        <p className="text-sm opacity-80">Hand Over · open Voucher →</p>
        <p className="mt-2 text-4xl font-bold">{rupees(data?.handOverPaise)}</p>
        <div className="mt-4 flex gap-8 text-sm">
          <span>Cash {rupees(data?.cashPaise)}</span>
          <span>Voucher {rupees(data?.voucherPaise)}</span>
        </div>
      </Link>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map(([title, value, to]) => (
          <Link
            key={title}
            to={"/" + to}
            className="card hover:border-teal-500"
          >
            <span className="text-sm text-slate-500">{title}</span>
            <p className="mt-2 text-3xl font-bold text-teal-900">{value}</p>
          </Link>
        ))}
      </div>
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
  landmark: "",
  pin: "",
  district: "",
  state: "",
  referral: "",
  work: {
    country: "",
    state: "",
    district: "",
    localBodyType: "",
    localBodyName: "",
    department: "",
    pins: [] as string[],
    areas: [] as string[],
  },
  salary: { general: 0, nercha: 0, yatheem: 0, box: 0, allowancePaise: 0 },
};
function Profile() {
  const { act, error, notice } = useAction();
  const [query, setQuery] = useState("");
  const { data: matches } = useData<Row[]>(
    `/profiles?q=${encodeURIComponent(query)}`,
  );
  const [selected, setSelected] = useState<Row | null>(null);
  const [form, setForm] = useState<typeof blank>(structuredClone(blank));
  const [panel, setPanel] = useState("");
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState("Active");
  const pick = (p: Row) => {
    if (dirty && !confirm("Discard unsaved profile changes?")) return;
    setSelected(p);
    setForm({
      ...structuredClone(blank),
      ...p,
      work: { ...blank.work, ...p.work },
      salary: { ...blank.salary, ...p.salary },
    });
    setStatus(p.status);
    setDirty(false);
    setPanel("");
  };
  const clear = () => {
    if (dirty && !confirm("Discard unsaved profile changes?")) return;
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
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {sections.map((s) => (
          <button
            key={s}
            onClick={() => setPanel(panel === s ? "" : s)}
            className={`rounded-xl p-4 text-left text-sm font-semibold shadow-sm ${panel === s ? "bg-teal-700 text-white" : "bg-white"}`}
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
              {fields([
                "name",
                "houseName",
                "mobile",
                "place",
                "localBodyType",
                "localBodyName",
                "landmark",
                "pin",
                "district",
                "state",
              ])}
            </div>
          )}
          {panel === sections[1] && (
            <div className="gridform">
              {(
                [
                  "country",
                  "state",
                  "district",
                  "localBodyType",
                  "localBodyName",
                  "department",
                ] as const
              ).map((k) => (
                <Field
                  key={k}
                  label={k}
                  value={form.work[k]}
                  onChange={(v) => work(k, v)}
                />
              ))}
              {(["pins", "areas"] as const).map((k) => (
                <Field
                  key={k}
                  label={`Work ${k} (comma-separated)`}
                  value={form.work[k].join(", ")}
                  onChange={(v) =>
                    work(k, [
                      ...new Set(
                        v
                          .split(",")
                          .map((t) => t.trim())
                          .filter(Boolean),
                      ),
                    ])
                  }
                />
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
            <div className="flex gap-3 items-end">
              <Select
                label="Status"
                value={status}
                onChange={setStatus}
                options={["Active", "Archive", "Closed"]}
              />
              <Button
                onClick={async () => {
                  if (selected)
                    await act(
                      api(`/profiles/${selected._id}/status`, "PATCH", {
                        status,
                      }),
                    );
                }}
              >
                Apply Status
              </Button>
            </div>
          )}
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
  const [entryDate, setEntryDate] = useState(today());
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!id) return;
    const body =
      kind === "assets"
        ? { name, code: "", valuePaise: paise(amount) }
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
        <Field
          label="Amount ₹"
          type="number"
          value={amount}
          onChange={setAmount}
          required
        />
        {kind !== "assets" && (
          <Field
            label="Date"
            type="date"
            value={entryDate}
            onChange={setEntryDate}
          />
        )}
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
          ["Date", (r) => r.date || r.name],
          ["Type", (r) => r.type || r.product || r.code],
          ["Amount", (r) => rupees(r.amountPaise ?? r.valuePaise)],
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
  const { act, error, notice } = useAction();
  const [tab, setTab] = useState("");
  const [type, setType] = useState("General");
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
    type: entity === "boxes" ? "Box" : type,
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
        : { profileId, qty: Number(qty), boxType: "Box", date: entryDate };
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
                  <Field
                    label="Quantity"
                    type="number"
                    value={qty}
                    onChange={setQty}
                  />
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
                        ? ["Fresh", "Returned"].includes(r.status)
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
                        {r.bookNo} · {r.type} · {r.status}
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
  const { data: books } = useData<Row[]>("/books?limit=100");
  const { act, error, notice } = useAction();
  const [profileId, setProfile] = useState("");
  const [mode, setMode] = useState("Non-Commission");
  const [entryDate, setEntryDate] = useState(today());
  const [bankNote, setBankNote] = useState("");
  const [drafts, setDrafts] = useState<
    Record<string, { collectionMode: string; amount: string }>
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
    items: assigned.map((b) => ({
      bookId: b._id,
      collectionMode: drafts[b._id]?.collectionMode || "Skip",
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
      }
    }
  };
  return (
    <div className="space-y-5">
      <Panel title="Create bill">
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
          <Select
            label="Mode"
            value={mode}
            onChange={setMode}
            options={["Non-Commission", "Commission"]}
          />
          <Field
            label="Transaction date"
            value={entryDate}
            onChange={setEntryDate}
            type="date"
          />
          <Field label="Bank / note" value={bankNote} onChange={setBankNote} />
        </div>
        <List
          rows={assigned}
          columns={[
            ["Book", (b) => b.bookNo],
            ["Type", (b) => b.type],
            ["Leaves", (b) => `${b.leafStart}–${b.leafEnd}`],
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
                      },
                    }))
                  }
                >
                  {["Skip", "Collected", "Partial"].map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              ),
            ],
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
                            ? s[b._id]?.collectionMode === "Partial"
                              ? "Partial"
                              : "Collected"
                            : "Skip",
                        amount: e.target.value,
                      },
                    }))
                  }
                />
              ),
            ],
          ]}
        />
        <div className="flex gap-2">
          <Button
            secondary
            onClick={() => action(false)}
            disabled={!profileId || !assigned.length}
          >
            Preview
          </Button>
          <Button
            onClick={() => action(true)}
            disabled={!profileId || !assigned.length}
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
      <Panel title="Saved bills">
        <List
          rows={bills}
          columns={[
            ["Bill #", (r) => r.billNo],
            ["Date", (r) => r.date],
            ["Profile", (r) => r.personNameSnapshot],
            ["Net", (r) => rupees(r.netAmountPaise)],
            [
              "Action",
              (r) => (
                <Button secondary onClick={() => setPrinted(r)}>
                  View / Print
                </Button>
              ),
            ],
          ]}
        />
      </Panel>
      {printed && (
        <div className="card no-print">
          <Receipt bill={printed} />
          <div className="flex gap-2">
            <Button onClick={() => window.print()}>Print document</Button>
            <Button
              secondary
              onClick={() =>
                navigator.clipboard.writeText(
                  `CMC MADAVOOR Receipt #${printed.billNo}: ${rupees(printed.netAmountPaise)}`,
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
      <Panel title="Bill totals">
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
  );
}
function Search() {
  const [mode, setMode] = useState("");
  const [q, setQ] = useState("");
  const url =
    mode === "Locations & Areas"
      ? "/search/locations"
      : mode === "Book Number Lookup"
        ? "/search/books"
        : "/search/leaves";
  const { data, error } = useData<Row[]>(
    `${url}?q=${encodeURIComponent(q)}`,
    `${mode}:${q}`,
  );
  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-teal-900 p-7 text-white">
        <h2 className="text-2xl font-bold">Find records quickly</h2>
        <p>Search locations, book serials and inclusive leaf ranges.</p>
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
      {mode && (
        <Panel title={`${mode} · ${data?.length || 0} matches`}>
          <Field
            label="Search"
            value={q}
            onChange={setQ}
            placeholder={
              mode === "Leaf Number Lookup" ? "100 or 100-150" : "Start typing"
            }
          />
          <Feedback error={error?.message} />
          <List
            rows={data?.map((r, i) => ({ ...r, _id: r._id || String(i) }))}
            columns={
              mode === "Locations & Areas"
                ? [
                    ["Label", (r) => r.label],
                    ["Profiles", (r) => r.count],
                  ]
                : [
                    ["Book", (r) => r.bookNo],
                    ["Type", (r) => r.type],
                    ["Leaves", (r) => `${r.leafStart}–${r.leafEnd}`],
                    ["Status", (r) => r.status],
                    ["Holder", (r) => r.holderId?.name || "—"],
                  ]
            }
          />
        </Panel>
      )}
    </div>
  );
}
function Notes() {
  const { data } = useData<Row[]>("/special-notes");
  const { act, error, notice } = useAction();
  const [entryDate, setEntryDate] = useState(today());
  const [editing, setEditing] = useState<Record<string, string>>({});
  const save = async (id: string) => {
    if (editing[id] !== undefined)
      await act(
        api(`/special-notes/${id}`, "PATCH", { text: editing[id] }),
        "Note saved",
      );
  };
  return (
    <Panel title="Special Note">
      <div className="flex flex-wrap items-end gap-2">
        <Field
          label="Date"
          type="date"
          value={entryDate}
          onChange={setEntryDate}
        />
        <Button
          onClick={() =>
            act(api("/special-notes", "POST", { date: entryDate, text: "" }))
          }
        >
          + New Note
        </Button>
      </div>
      <Feedback error={error} notice={notice} />
      {data?.map((n, i) => (
        <div key={n._id} className="border-b py-3">
          <p className="mb-2 text-xs text-slate-500">
            {n.date} · {new Date(n.createdAt).toLocaleTimeString("en-IN")}
          </p>
          <div className="flex gap-2">
            <input
              className="field"
              aria-label={`Note ${i + 1}`}
              value={editing[n._id] ?? n.text}
              onChange={(e) =>
                setEditing((v) => ({ ...v, [n._id]: e.target.value }))
              }
              onBlur={() => save(n._id)}
              onKeyDown={async (e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  await save(n._id);
                  await act(
                    api("/special-notes", "POST", { date: n.date, text: "" }),
                  );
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
    </Panel>
  );
}

export default function App() {
  const [role, setRole] = useState("");
  const [ready, setReady] = useState(false);
  const navigate = useNavigate();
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
      <div className="shell sticky top-0 z-20 border-b bg-white/95 backdrop-blur">
        <div className="mx-auto max-w-7xl px-4 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
            <Link to="/overview" className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-teal-700 font-bold text-white">
                CMC
              </span>
              <span
                style={{ fontFamily: "Georgia,serif" }}
                className="font-bold text-teal-900"
              >
                CMC MADAVOOR{" "}
                <small className="block font-sans text-xs font-normal text-slate-500">
                  Accounts And Receipt Management
                </small>
              </span>
            </Link>
            <span className="text-xs text-slate-500">
              {clock.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} ·{" "}
              {role}{" "}
              <button
                className="ml-2 text-teal-700 underline"
                onClick={async () => {
                  await api("/auth/logout", "POST");
                  setToken("");
                  setRole("");
                }}
              >
                Sign out
              </button>
            </span>
          </div>
          <nav
            aria-label="Main navigation"
            className="flex gap-1 overflow-x-auto pb-2"
          >
            {nav.map((label) => (
              <NavLink
                key={label}
                to={path(label)}
                className={({ isActive }) =>
                  `tab ${isActive ? "bg-teal-700 text-white" : "text-slate-600 hover:bg-slate-100"}`
                }
              >
                {label}
              </NavLink>
            ))}
          </nav>
        </div>
      </div>
      <main className="mx-auto max-w-7xl space-y-5 px-4 py-7">
        <Routes>
          <Route path="/" element={<Navigate to="/overview" />} />
          <Route path="/overview" element={<Overview />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/book" element={<Stock entity="books" />} />
          <Route path="/box" element={<Stock entity="boxes" />} />
          <Route path="/bill" element={<BillScreen />} />
          <Route path="/payments" element={<Ledger kind="payments" />} />
          <Route path="/voucher" element={<Ledger kind="vouchers" />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/search" element={<Search />} />
          <Route path="/special-note" element={<Notes />} />
        </Routes>
      </main>
    </>
  );
}
