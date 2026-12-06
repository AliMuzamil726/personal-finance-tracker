import { useEffect, useState } from 'react'

const fmt = (n) => 'Rs ' + Number(n || 0).toLocaleString('en-PK', { maximumFractionDigits: 0 })
const today = () => new Date().toISOString().slice(0, 10)
const thisMonth = () => new Date().toISOString().slice(0, 7)

const TOKEN_KEY = 'finance_token'
const getToken = () => localStorage.getItem(TOKEN_KEY)

function authHeaders(extra = {}) {
  const token = getToken()
  return { ...extra, ...(token ? { Authorization: `Bearer ${token}` } : {}) }
}

async function api(path, options = {}) {
  const res = await fetch(path, {
    ...options,
    headers: authHeaders({ 'Content-Type': 'application/json', ...(options.headers || {}) }),
  })
  if (res.status === 401 && !path.includes('/api/auth/login')) {
    localStorage.removeItem(TOKEN_KEY)
    window.location.reload()
    throw new Error('Session expired. Please log in again.')
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    const detail = Array.isArray(body.detail)
      ? body.detail.map((d) => d.msg || JSON.stringify(d)).join('; ')
      : body.detail
    throw new Error(detail || `Request failed (${res.status})`)
  }
  return res.json()
}

async function downloadCsv(path, filename) {
  const res = await fetch(path, { headers: authHeaders() })
  if (!res.ok) throw new Error(`Export failed (${res.status})`)
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

const inputCls = 'w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400'
const labelCls = 'block text-[11px] font-semibold uppercase tracking-widest text-zinc-500 mb-1.5'

function Icon({ d }) {
  return (
    <svg className="h-5 w-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
      <path strokeLinecap="round" strokeLinejoin="round" d={d} />
    </svg>
  )
}

const NAV = [
  { id: 'dashboard', label: 'Dashboard', icon: 'M3 12l9-9 9 9M5 10v10h5v-6h4v6h5V10' },
  { id: 'transactions', label: 'Transactions', icon: 'M4 6h16M4 12h16M4 18h10' },
  { id: 'categories', label: 'Categories', icon: 'M7 7h.01M7 3h5l9 9-5 5-9-9V3z' },
  { id: 'report', label: 'Monthly Report', icon: 'M4 20V10M10 20V4M16 20v-7M22 20H2' },
]

function StatCard({ label, value, sub, tone = 'text-zinc-900' }) {
  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-5">
      <p className="text-[11px] font-semibold uppercase tracking-widest text-zinc-500">{label}</p>
      <p className={`mt-2 text-2xl font-bold tabular-nums ${tone}`}>{value}</p>
      {sub && <p className="mt-1 text-sm text-zinc-500">{sub}</p>}
    </div>
  )
}

function BarRow({ label, value, max, color }) {
  const pct = max > 0 ? Math.max(2, (value / max) * 100) : 0
  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="w-36 shrink-0 truncate text-zinc-700">{label}</span>
      <div className="h-2 flex-1 rounded-full bg-zinc-100">
        <div className="h-2 rounded-full" style={{ width: pct + '%', background: color }} />
      </div>
      <span className="w-28 shrink-0 text-right font-medium tabular-nums text-zinc-800">{fmt(value)}</span>
    </div>
  )
}

function LoginPage({ onLogin }) {
  const [form, setForm] = useState({ username: 'admin', password: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    if (!form.username.trim() || !form.password) {
      setError('Username and password are required.')
      return
    }
    setBusy(true); setError('')
    try {
      const data = await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: form.username.trim(), password: form.password }),
      })
      localStorage.setItem(TOKEN_KEY, data.access_token)
      onLogin(data.user)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-screen bg-white">
      <div className="hidden w-[44%] flex-col justify-between bg-zinc-900 px-10 py-10 text-white lg:flex xl:px-14">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-md bg-emerald-500 text-sm font-bold text-zinc-900">Rs</div>
          <div>
            <p className="font-bold leading-tight">Finance Tracker</p>
            <p className="text-xs text-zinc-400">Personal budget, in PKR</p>
          </div>
        </div>
        <div>
          <h1 className="max-w-md text-4xl font-bold leading-tight">Know where every rupee goes.</h1>
          <p className="mt-4 max-w-md text-sm leading-6 text-zinc-400">
            Track income and expenses, see your balance and savings rate, and review
            each month by category — all from your own records.
          </p>
          <ul className="mt-8 space-y-3 text-sm text-zinc-300">
            <li className="flex items-center gap-3"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />Income and expenses by category</li>
            <li className="flex items-center gap-3"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />Monthly report and savings rate</li>
            <li className="flex items-center gap-3"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />Search, filter and CSV export</li>
          </ul>
        </div>
        <p className="text-xs text-zinc-500">Amounts in Pakistani Rupees (PKR)</p>
      </div>

      <div className="flex flex-1 items-center justify-center px-4 py-10">
        <form onSubmit={submit} className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <div className="flex h-10 w-10 items-center justify-center rounded-md bg-zinc-900 text-sm font-bold text-white">Rs</div>
            <p className="font-bold text-zinc-900">Finance Tracker</p>
          </div>
          <h2 className="text-2xl font-bold text-zinc-900">Sign in</h2>
          <p className="mb-6 mt-1 text-sm text-zinc-500">Welcome back. Enter your details to continue.</p>
          {error && <div className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
          <div className="mb-4">
            <label className={labelCls}>Username</label>
            <input className={inputCls} required autoComplete="username" value={form.username}
              onChange={(e) => setForm({ ...form, username: e.target.value })} />
          </div>
          <div className="mb-5">
            <label className={labelCls}>Password</label>
            <input className={inputCls} type="password" required autoComplete="current-password"
              value={form.password} placeholder="Enter password"
              onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </div>
          <button disabled={busy}
            className="w-full rounded-md bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-60">
            {busy ? 'Signing in...' : 'Sign In'}
          </button>
          <p className="mt-4 text-center text-xs text-zinc-400">Demo login: admin / admin123</p>
        </form>
      </div>
    </div>
  )
}

export default function App() {
  const [view, setView] = useState('dashboard')
  const [dash, setDash] = useState(null)
  const [categories, setCategories] = useState([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [user, setUser] = useState(null)
  const [authChecked, setAuthChecked] = useState(false)
  const [loading, setLoading] = useState(false)

  const loadAll = async () => {
    setLoading(true)
    try {
      const [d, c] = await Promise.all([api('/api/dashboard'), api('/api/categories')])
      setDash(d); setCategories(c); setError('')
    } catch (e) {
      setError('Could not reach the backend. Make sure it is running on port 8000. ' + e.message)
    } finally {
      setLoading(false)
    }
  }

  // Route guard: validate the stored token before showing the app.
  useEffect(() => {
    if (!getToken()) { setAuthChecked(true); return }
    api('/api/auth/me')
      .then((u) => setUser(u))
      .catch(() => localStorage.removeItem(TOKEN_KEY))
      .finally(() => setAuthChecked(true))
  }, [])
  useEffect(() => { if (user) loadAll() }, [user])

  const flash = (msg) => { setNotice(msg); setTimeout(() => setNotice(''), 3000) }
  const logout = () => {
    localStorage.removeItem(TOKEN_KEY)
    setUser(null); setDash(null); setView('dashboard')
  }

  if (!authChecked) {
    return <div className="flex min-h-screen items-center justify-center bg-white text-zinc-500">Loading...</div>
  }
  if (!user) return <LoginPage onLogin={setUser} />

  return (
    <div className="flex min-h-screen bg-white">
      <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col bg-zinc-900 text-zinc-300">
        <div className="px-5 pb-2 pt-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-md bg-emerald-500 text-sm font-bold text-zinc-900">Rs</div>
            <div>
              <p className="font-bold leading-tight text-white">Finance Tracker</p>
              <p className="text-xs text-zinc-400">Personal budget</p>
            </div>
          </div>
        </div>
        <nav className="flex-1 space-y-1 px-3 py-4">
          {NAV.map((item) => (
            <button key={item.id} onClick={() => setView(item.id)}
              className={`flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left text-sm font-medium ${
                view === item.id ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:bg-zinc-800/60 hover:text-zinc-100'}`}>
              <Icon d={item.icon} /> {item.label}
            </button>
          ))}
        </nav>
        <div className="border-t border-zinc-800 px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-800 text-sm font-bold uppercase text-emerald-400">
              {user.username.slice(0, 1)}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-white">{user.username}</p>
              <p className="text-xs text-zinc-500">Amounts in PKR</p>
            </div>
          </div>
          <button onClick={logout}
            className="mt-3 text-sm font-medium text-zinc-400 hover:text-white">Log out</button>
        </div>
      </aside>

      <main className="min-w-0 flex-1 bg-white px-6 py-6 lg:px-10">
        {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
        {notice && <div className="mb-4 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">{notice}</div>}

        {view === 'dashboard' && dash && <Dashboard dash={dash} categories={categories} go={setView} />}
        {view === 'transactions' && (
          <Transactions categories={categories}
            reload={loadAll} flash={flash} setError={setError} />
        )}
        {view === 'categories' && (
          <Categories categories={categories} reload={loadAll} flash={flash} setError={setError} />
        )}
        {view === 'report' && <MonthlyReport setError={setError} />}
        {loading && !dash && <p className="text-zinc-500">Loading...</p>}
        {!dash && !error && !loading && view === 'dashboard' && (
          <p className="text-zinc-500">No dashboard data yet.</p>
        )}
      </main>
    </div>
  )
}

function Dashboard({ dash, categories = [], go }) {
  const maxTrend = Math.max(1, ...dash.monthly_trend.flatMap((m) => [m.income, m.expense]))
  const expenseCats = dash.by_category.filter((c) => c.type === 'expense').slice(0, 6)
  const maxCat = Math.max(1, ...expenseCats.map((c) => c.total))
  const colorFor = (name) => (categories.find((c) => c.name === name && c.type === 'expense') || {}).color || '#18181b'
  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900">Overview</h1>
          <p className="text-sm text-zinc-500">Your income, spending and savings at a glance.</p>
        </div>
        <button onClick={() => go('transactions')}
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-700">
          + Add Transaction
        </button>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <section className="rounded-2xl bg-zinc-900 p-6 text-white sm:p-7 xl:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-zinc-400">Total Balance</p>
            <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
              dash.savings_rate >= 0 ? 'bg-emerald-500/15 text-emerald-400' : 'bg-red-500/15 text-red-400'}`}>
              Savings rate {dash.savings_rate}%
            </span>
          </div>
          <p className="mt-3 text-4xl font-bold tabular-nums tracking-tight sm:text-5xl">{fmt(dash.balance)}</p>
          <div className="mt-7 grid grid-cols-3 divide-x divide-zinc-800 border-t border-zinc-800 pt-5">
            <div className="pr-4">
              <p className="text-[11px] font-semibold uppercase tracking-widest text-zinc-500">Income this month</p>
              <p className="mt-1 font-semibold tabular-nums text-emerald-400">+{fmt(dash.income_this_month)}</p>
            </div>
            <div className="px-4">
              <p className="text-[11px] font-semibold uppercase tracking-widest text-zinc-500">Expenses this month</p>
              <p className="mt-1 font-semibold tabular-nums text-red-400">-{fmt(dash.expense_this_month)}</p>
            </div>
            <div className="pl-4">
              <p className="text-[11px] font-semibold uppercase tracking-widest text-zinc-500">Transactions</p>
              <p className="mt-1 font-semibold tabular-nums text-white">
                {dash.transaction_count}
                <span className="ml-2 text-xs font-normal text-zinc-500">{dash.category_count} categories</span>
              </p>
            </div>
          </div>
        </section>

        <div className="grid gap-4">
          <section className="rounded-lg border border-zinc-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-widest text-zinc-500">Total Income</p>
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-50 font-bold text-emerald-600">+</span>
            </div>
            <p className="mt-2 text-2xl font-bold tabular-nums text-emerald-600">{fmt(dash.total_income)}</p>
            <p className="mt-1 text-sm text-zinc-500">{fmt(dash.income_this_month)} this month</p>
          </section>
          <section className="rounded-lg border border-zinc-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-widest text-zinc-500">Total Expenses</p>
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-red-50 font-bold text-red-600">−</span>
            </div>
            <p className="mt-2 text-2xl font-bold tabular-nums text-red-600">{fmt(dash.total_expense)}</p>
            <p className="mt-1 text-sm text-zinc-500">{fmt(dash.expense_this_month)} this month</p>
          </section>
        </div>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-5">
        <section className="rounded-lg border border-zinc-200 bg-white p-5 xl:col-span-3">
          <div className="mb-4 flex items-baseline justify-between gap-3">
            <h2 className="font-semibold text-zinc-900">Spending by Category</h2>
            <button onClick={() => go('report')} className="text-sm font-medium text-emerald-700 hover:underline">
              Monthly report
            </button>
          </div>
          <div className="space-y-4">
            {expenseCats.map((c) => {
              const pct = dash.total_expense > 0 ? Math.round((c.total / dash.total_expense) * 100) : 0
              return (
                <div key={c.category}>
                  <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
                    <span className="flex min-w-0 items-center gap-2 font-medium text-zinc-800">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: colorFor(c.category) }} />
                      <span className="truncate">{c.category}</span>
                      <span className="text-xs font-normal text-zinc-400">{c.count} entries</span>
                    </span>
                    <span className="shrink-0 tabular-nums text-zinc-800">
                      {fmt(c.total)} <span className="text-xs text-zinc-400">({pct}%)</span>
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-zinc-100">
                    <div className="h-2 rounded-full"
                      style={{ width: Math.max(2, (c.total / maxCat) * 100) + '%', background: colorFor(c.category) }} />
                  </div>
                </div>
              )
            })}
            {expenseCats.length === 0 && <p className="text-sm text-zinc-500">No expenses yet.</p>}
          </div>
        </section>

        <section className="rounded-lg border border-zinc-200 bg-white p-5 xl:col-span-2">
          <h2 className="mb-1 font-semibold text-zinc-900">Income vs Expenses</h2>
          <p className="mb-4 text-xs text-zinc-500">
            <span className="mr-3"><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-emerald-600" />Income</span>
            <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-red-500" />Expenses</span>
          </p>
          {dash.monthly_trend.length === 0 && <p className="text-sm text-zinc-500">No transactions yet.</p>}
          <div className="flex h-44 items-end gap-4">
            {dash.monthly_trend.map((m) => (
              <div key={m.month} className="flex flex-1 flex-col items-center gap-2">
                <div className="flex h-36 items-end gap-1">
                  <div title={`Income ${fmt(m.income)}`} className="w-5 rounded-t bg-emerald-600"
                    style={{ height: Math.max(3, (m.income / maxTrend) * 100) + '%' }} />
                  <div title={`Expenses ${fmt(m.expense)}`} className="w-5 rounded-t bg-red-500"
                    style={{ height: Math.max(3, (m.expense / maxTrend) * 100) + '%' }} />
                </div>
                <span className="text-xs text-zinc-500">{m.month}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="mt-6 rounded-lg border border-zinc-200 bg-white p-5">
        <div className="mb-2 flex items-baseline justify-between gap-3">
          <h2 className="font-semibold text-zinc-900">Recent Transactions</h2>
          <button onClick={() => go('transactions')} className="text-sm font-medium text-emerald-700 hover:underline">
            View all
          </button>
        </div>
        {dash.recent.length === 0 && <p className="py-6 text-center text-sm text-zinc-500">No transactions yet.</p>}
        <ul className="divide-y divide-zinc-100">
          {dash.recent.map((t) => (
            <li key={t.id} className="flex items-center gap-3 py-3">
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-bold ${
                t.type === 'income' ? 'bg-emerald-50 text-emerald-600' : 'bg-red-50 text-red-600'}`}>
                {t.type === 'income' ? '+' : '−'}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-zinc-900">{t.description || t.category}</p>
                <p className="text-xs text-zinc-500">{t.category} · {t.payment_method} · {t.date}</p>
              </div>
              <span className={`shrink-0 text-sm font-semibold tabular-nums ${
                t.type === 'income' ? 'text-emerald-600' : 'text-red-600'}`}>
                {t.type === 'income' ? '+' : '-'}{fmt(t.amount)}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

function TxTable({ rows, onEdit, onDelete }) {
  if (!rows.length) return <p className="py-6 text-center text-sm text-zinc-500">No transactions found.</p>
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-zinc-200 text-xs uppercase tracking-wide text-zinc-500">
            <th className="py-2 pr-3">Date</th><th className="py-2 pr-3">Description</th>
            <th className="py-2 pr-3">Category</th><th className="py-2 pr-3">Method</th>
            <th className="py-2 pr-3 text-right">Amount</th>
            {onEdit && <th className="py-2 text-right">Actions</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => (
            <tr key={t.id} className="border-b border-zinc-100 hover:bg-zinc-50">
              <td className="whitespace-nowrap py-2.5 pr-3 text-zinc-600">{t.date}</td>
              <td className="py-2.5 pr-3 font-medium text-zinc-800">{t.description || '-'}</td>
              <td className="py-2.5 pr-3">
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                  t.type === 'income' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
                  {t.category}
                </span>
              </td>
              <td className="py-2.5 pr-3 text-zinc-600">{t.payment_method}</td>
              <td className={`whitespace-nowrap py-2.5 pr-3 text-right font-semibold ${
                t.type === 'income' ? 'text-emerald-700' : 'text-red-600'}`}>
                {t.type === 'income' ? '+' : '-'}{fmt(t.amount)}
              </td>
              {onEdit && (
                <td className="whitespace-nowrap py-2.5 text-right">
                  <button onClick={() => onEdit(t)} className="mr-2 font-medium text-emerald-700 hover:underline">Edit</button>
                  <button onClick={() => onDelete(t)} className="font-medium text-red-600 hover:underline">Delete</button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const emptyTx = { type: 'expense', category: 'Food', amount: '', date: today(), description: '', payment_method: 'Cash' }

function Transactions({ categories, reload, flash, setError }) {
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState('')
  const [sortBy, setSortBy] = useState('date')
  const [sortDir, setSortDir] = useState('desc')
  const [form, setForm] = useState(emptyTx)
  const [editingId, setEditingId] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const pageSize = 10
  const totalPages = Math.max(1, Math.ceil(total / pageSize))

  const load = async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({
        page, page_size: pageSize, search, type: typeFilter,
        sort_by: sortBy, sort_dir: sortDir,
      })
      const data = await api(`/api/transactions?${params}`)
      setRows(data.items); setTotal(data.total)
    } catch (e) { setError(e.message) } finally { setLoading(false) }
  }
  useEffect(() => { load() }, [page, search, typeFilter, sortBy, sortDir])

  const catsForType = categories.filter((c) => c.type === form.type)
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  const submit = async (e) => {
    e.preventDefault()
    if (!form.category) { setFormError('Please select a category.'); return }
    if (!form.amount || Number(form.amount) <= 0) {
      setFormError('Amount must be greater than 0.'); return
    }
    if (!form.date) { setFormError('Date is required.'); return }
    setSaving(true); setFormError('')
    try {
      const payload = { ...form, amount: Number(form.amount) }
      if (editingId) {
        await api(`/api/transactions/${editingId}`, { method: 'PUT', body: JSON.stringify(payload) })
        flash('Transaction updated.')
      } else {
        await api('/api/transactions', { method: 'POST', body: JSON.stringify(payload) })
        flash('Transaction added.')
      }
      setForm(emptyTx); setEditingId(null); load(); reload()
    } catch (err) { setFormError(err.message) } finally { setSaving(false) }
  }

  const remove = async (t) => {
    if (!window.confirm(`Delete "${t.description || t.category}" (${fmt(t.amount)})?`)) return
    try {
      await api(`/api/transactions/${t.id}`, { method: 'DELETE' })
      flash('Transaction deleted.'); load(); reload()
    } catch (err) { setError(err.message) }
  }

  const exportCsv = async () => {
    try {
      const params = new URLSearchParams({ search, type: typeFilter })
      await downloadCsv(`/api/transactions/export.csv?${params}`, 'transactions.csv')
      flash('Transactions exported to CSV.')
    } catch (err) { setError(err.message) }
  }

  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight text-zinc-900">Transactions</h1>
      <p className="mb-6 text-sm text-zinc-500">Add, edit and search every income and expense entry.</p>

      <form onSubmit={submit} className="mb-6 rounded-lg border border-zinc-200 bg-white p-5">
        <h2 className="mb-4 font-semibold text-zinc-900">{editingId ? 'Edit Transaction' : 'Add Transaction'}</h2>
        {formError && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{formError}</div>}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className={labelCls}>Type</label>
            <select className={inputCls} value={form.type}
              onChange={(e) => {
                const type = e.target.value
                const first = categories.find((c) => c.type === type)
                setForm((f) => ({ ...f, type, category: first ? first.name : '' }))
              }}>
              <option value="expense">Expense</option>
              <option value="income">Income</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Category</label>
            <select className={inputCls} value={form.category} onChange={(e) => set('category', e.target.value)} required>
              <option value="">Select category...</option>
              {catsForType.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>Amount (PKR)</label>
            <input className={inputCls} type="number" min="0.01" step="any" required
              value={form.amount} onChange={(e) => set('amount', e.target.value)} placeholder="e.g. 5000" />
          </div>
          <div>
            <label className={labelCls}>Date</label>
            <input className={inputCls} type="date" required value={form.date} onChange={(e) => set('date', e.target.value)} />
          </div>
          <div>
            <label className={labelCls}>Payment Method</label>
            <select className={inputCls} value={form.payment_method} onChange={(e) => set('payment_method', e.target.value)}>
              {['Cash', 'Bank Transfer', 'Debit Card', 'EasyPaisa', 'JazzCash'].map((m) => <option key={m}>{m}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>Description</label>
            <input className={inputCls} value={form.description} onChange={(e) => set('description', e.target.value)}
              placeholder="What was this for?" />
          </div>
        </div>
        <div className="mt-4 flex gap-2">
          <button disabled={saving}
            className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-60">
            {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Add Transaction'}
          </button>
          {editingId && (
            <button type="button" onClick={() => { setForm(emptyTx); setEditingId(null) }}
              className="rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50">
              Cancel
            </button>
          )}
        </div>
      </form>

      <section className="rounded-lg border border-zinc-200 bg-white p-5">
        <div className="mb-4 flex flex-wrap gap-3">
          <input className={`${inputCls} max-w-xs`} placeholder="Search description, category..."
            value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} />
          <select className={`${inputCls} w-40`} value={typeFilter}
            onChange={(e) => { setTypeFilter(e.target.value); setPage(1) }}>
            <option value="">All types</option><option value="income">Income</option><option value="expense">Expenses</option>
          </select>
          <select className={`${inputCls} w-44`} value={`${sortBy}:${sortDir}`}
            onChange={(e) => { const [b, d] = e.target.value.split(':'); setSortBy(b); setSortDir(d); setPage(1) }}>
            <option value="date:desc">Newest first</option>
            <option value="date:asc">Oldest first</option>
            <option value="amount:desc">Amount: high to low</option>
            <option value="amount:asc">Amount: low to high</option>
            <option value="category:asc">Category A-Z</option>
          </select>
          <button onClick={exportCsv}
            className="rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50">
            Export CSV
          </button>
          <span className="ml-auto self-center text-sm text-zinc-500">{total} records</span>
        </div>
        {loading ? (
          <p className="py-6 text-center text-sm text-zinc-500">Loading transactions...</p>
        ) : (
          <TxTable rows={rows}
            onEdit={(t) => { setForm({ ...t }); setEditingId(t.id); window.scrollTo({ top: 0, behavior: 'smooth' }) }}
            onDelete={remove} />
        )}
        <div className="mt-4 flex items-center justify-between text-sm text-zinc-600">
          <button disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}
            className="rounded-md border border-zinc-300 px-3 py-1.5 font-medium hover:bg-zinc-50 disabled:opacity-50">
            Previous
          </button>
          <span>Page {page} of {totalPages}</span>
          <button disabled={page >= totalPages || loading} onClick={() => setPage(page + 1)}
            className="rounded-md border border-zinc-300 px-3 py-1.5 font-medium hover:bg-zinc-50 disabled:opacity-50">
            Next
          </button>
        </div>
      </section>
    </div>
  )
}

function Categories({ categories, reload, flash, setError }) {
  const [form, setForm] = useState({ name: '', type: 'expense', color: '#059669' })
  const [editingId, setEditingId] = useState(null)
  const [search, setSearch] = useState('')
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    if (!form.name.trim()) { setFormError('Category name is required.'); return }
    setSaving(true); setFormError('')
    try {
      if (editingId) {
        await api(`/api/categories/${editingId}`, { method: 'PUT', body: JSON.stringify(form) })
        flash('Category updated. Existing transactions were renamed too.')
      } else {
        await api('/api/categories', { method: 'POST', body: JSON.stringify(form) })
        flash('Category added.')
      }
      setForm({ name: '', type: 'expense', color: '#059669' }); setEditingId(null); reload()
    } catch (err) { setFormError(err.message) } finally { setSaving(false) }
  }
  const remove = async (c) => {
    if (!window.confirm(`Delete category "${c.name}"? Existing transactions keep their label.`)) return
    try { await api(`/api/categories/${c.id}`, { method: 'DELETE' }); flash('Category deleted.'); reload() }
    catch (err) { setError(err.message) }
  }
  const shown = categories.filter((c) => c.name.toLowerCase().includes(search.toLowerCase()))

  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight text-zinc-900">Categories</h1>
      <p className="mb-6 text-sm text-zinc-500">Organise income and expenses into your own categories.</p>
      <form onSubmit={submit} className="mb-6 rounded-lg border border-zinc-200 bg-white p-5">
        <h2 className="mb-4 font-semibold text-zinc-900">{editingId ? 'Edit Category' : 'Add Category'}</h2>
        {formError && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{formError}</div>}
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className={labelCls}>Name</label>
            <input className={inputCls} required value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Freelance" />
          </div>
          <div>
            <label className={labelCls}>Type</label>
            <select className={inputCls} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
              <option value="expense">Expense</option><option value="income">Income</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Colour</label>
            <input className={`${inputCls} h-10`} type="color" value={form.color}
              onChange={(e) => setForm({ ...form, color: e.target.value })} />
          </div>
        </div>
        <div className="mt-4 flex gap-2">
          <button disabled={saving}
            className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-60">
            {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Add Category'}
          </button>
          {editingId && (
            <button type="button" onClick={() => { setEditingId(null); setForm({ name: '', type: 'expense', color: '#059669' }) }}
              className="rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700">Cancel</button>
          )}
        </div>
      </form>

      <section className="rounded-lg border border-zinc-200 bg-white p-5">
        <input className={`${inputCls} mb-4 max-w-xs`} placeholder="Search categories..."
          value={search} onChange={(e) => setSearch(e.target.value)} />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((c) => (
            <div key={c.id} className="flex items-center gap-3 rounded-lg border border-zinc-200 px-4 py-3">
              <span className="h-4 w-4 shrink-0 rounded" style={{ background: c.color }} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-zinc-800">{c.name}</p>
                <p className="text-xs capitalize text-zinc-500">{c.type}</p>
              </div>
              <button onClick={() => { setForm({ name: c.name, type: c.type, color: c.color }); setEditingId(c.id) }}
                className="text-sm font-medium text-emerald-700 hover:underline">Edit</button>
              <button onClick={() => remove(c)} className="text-sm font-medium text-red-600 hover:underline">Delete</button>
            </div>
          ))}
        </div>
        {shown.length === 0 && <p className="py-6 text-center text-sm text-zinc-500">No categories found.</p>}
      </section>
    </div>
  )
}

function MonthlyReport({ setError }) {
  const [month, setMonth] = useState(thisMonth())
  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!month) return
    setLoading(true)
    api(`/api/reports/monthly?month=${month}`)
      .then(setReport).catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [month, setError])

  if (loading && !report) return <p className="text-zinc-500">Loading report...</p>
  if (!report) return <p className="text-zinc-500">No report data available.</p>
  const maxIncome = Math.max(1, ...report.income_by_category.map((c) => c.total))
  const maxExpense = Math.max(1, ...report.expense_by_category.map((c) => c.total))

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900">Monthly Report</h1>
          <p className="text-sm text-zinc-500">Income vs expenses by category for the selected month.</p>
        </div>
        <input type="month" className={`${inputCls} w-44`} value={month} onChange={(e) => setMonth(e.target.value)} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Income" value={fmt(report.total_income)} tone="text-emerald-600" />
        <StatCard label="Expenses" value={fmt(report.total_expense)} tone="text-red-600" />
        <StatCard label="Balance" value={fmt(report.balance)}
          tone={report.balance >= 0 ? 'text-emerald-700' : 'text-red-600'} />
        <StatCard label="Savings Rate" value={`${report.savings_rate}%`}
          sub={`${report.transaction_count} transactions this month`} />
      </div>

      {report.transaction_count === 0 && (
        <p className="mt-4 rounded-lg border border-zinc-200 bg-white px-4 py-3 text-sm text-zinc-500">
          No transactions recorded in {report.month} yet.
        </p>
      )}
      {report.top_expense && (
        <p className="mt-4 rounded-lg border border-zinc-200 bg-white px-4 py-3 text-sm text-zinc-700">
          Largest expense: <strong>{report.top_expense.description || report.top_expense.category}</strong>
          {' '}({report.top_expense.category}) — {fmt(report.top_expense.amount)} on {report.top_expense.date}
        </p>
      )}

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <section className="rounded-lg border border-zinc-200 bg-white p-5">
          <h2 className="mb-4 font-semibold text-zinc-900">Income by Category</h2>
          <div className="space-y-3">
            {report.income_by_category.map((c) => (
              <BarRow key={c.category} label={`${c.category} (${c.count})`} value={c.total} max={maxIncome} color="#059669" />
            ))}
            {report.income_by_category.length === 0 && <p className="text-sm text-zinc-500">No income this month.</p>}
          </div>
        </section>
        <section className="rounded-lg border border-zinc-200 bg-white p-5">
          <h2 className="mb-4 font-semibold text-zinc-900">Expenses by Category</h2>
          <div className="space-y-3">
            {report.expense_by_category.map((c) => (
              <BarRow key={c.category} label={`${c.category} (${c.count})`} value={c.total} max={maxExpense} color="#dc2626" />
            ))}
            {report.expense_by_category.length === 0 && <p className="text-sm text-zinc-500">No expenses this month.</p>}
          </div>
        </section>
      </div>
    </div>
  )
}
