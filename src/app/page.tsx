'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase_client'
import { DEFAULT_DAY_START_HOUR, currentSpendingDay, formatDay, formatHour } from '@/lib/days'
import { formatPence, parseAmountToPence, penceToPounds, toPence } from '@/lib/money'
import {
  signedPence,
  type AllowanceSettings,
  type LoggableType,
  type QuickTransaction,
  type Transaction,
} from '@/lib/types'
import { QuickAdd } from '@/components/QuickAdd'
import { TransactionItem, type TransactionEdit } from '@/components/TransactionItem'
import { UndoToast, type Toast } from '@/components/UndoToast'

// Add any missing days' allowance (idempotent, done in the database), then load
// transactions, allowance settings and quick-add buttons.
async function loadDashboardData() {
  const supabase = createClient()
  const ensure = await supabase.rpc('ensure_allowance')
  const [txResult, settingsResult, quickResult] = await Promise.all([
    supabase
      .from('transactions')
      .select('*')
      .order('spent_on', { ascending: false })
      .order('created_at', { ascending: false }),
    supabase.from('allowance_settings').select('paused, daily_amount, day_start_hour').maybeSingle(),
    supabase
      .from('quick_transactions')
      .select('id, title, amount, type, sort_order')
      .order('sort_order')
      .order('created_at'),
  ])

  const error =
    txResult.error?.message ??
    (ensure.error && `Could not add daily allowance: ${ensure.error.message}`) ??
    settingsResult.error?.message ??
    (quickResult.error && `Could not load quick buttons: ${quickResult.error.message}`) ??
    ''

  return {
    error,
    transactions: (txResult.data as Transaction[] | null) ?? null,
    settings: (settingsResult.data as AllowanceSettings | null) ?? null,
    quickButtons: (quickResult.data as QuickTransaction[] | null) ?? null,
  }
}

export default function BudgetDashboard() {
  const [user, setUser] = useState<User | null>(null)
  const [authReady, setAuthReady] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [authError, setAuthError] = useState('')
  const [isSigningIn, setIsSigningIn] = useState(false)
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [quickButtons, setQuickButtons] = useState<QuickTransaction[]>([])
  const [loadError, setLoadError] = useState('')
  const [title, setTitle] = useState('')
  const [amount, setAmount] = useState('')
  const [transType, setTransType] = useState<LoggableType>('expense')
  // '' means "the current spending day"; set to back-date a transaction.
  const [spentOn, setSpentOn] = useState('')
  const [saveAsQuick, setSaveAsQuick] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [settings, setSettings] = useState<AllowanceSettings | null>(null)
  const [isTogglingPause, setIsTogglingPause] = useState(false)
  const [toast, setToast] = useState<Toast | null>(null)
  const toastCounter = useRef(0)

  useEffect(() => {
    const supabase = createClient()
    let mounted = true

    supabase.auth.getSession().then(({ data, error }) => {
      if (!mounted) return
      if (error) setAuthError(error.message)
      setUser(data.session?.user ?? null)
      setAuthReady(true)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
      if (!session?.user) {
        setTransactions([])
        setQuickButtons([])
      }
      setAuthReady(true)
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [])

  // Bump to reload the dashboard (after any change, or when returning to the tab).
  const [reloadKey, setReloadKey] = useState(0)
  const reload = () => setReloadKey((k) => k + 1)

  const userId = user?.id
  useEffect(() => {
    if (!userId) return
    let active = true

    loadDashboardData().then((result) => {
      if (!active) return
      setLoadError(result.error)
      if (result.transactions) setTransactions(result.transactions)
      if (result.quickButtons) setQuickButtons(result.quickButtons)
      setSettings(result.settings)
    })

    return () => {
      active = false
    }
  }, [userId, reloadKey])

  // Pick up a new day's allowance when you come back to the tab.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') setReloadKey((k) => k + 1)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])

  const closeToast = useCallback(() => setToast(null), [])
  function showToast(message: string, undo?: () => Promise<void>) {
    toastCounter.current += 1
    setToast({ id: toastCounter.current, message, undo })
  }

  const dayStartHour = settings?.day_start_hour ?? DEFAULT_DAY_START_HOUR

  // ---- Transactions ---------------------------------------------------------

  /** Insert a transaction and return the saved row. amountPence is signed. */
  async function insertTransaction(fields: {
    title: string
    amountPence: number
    type: LoggableType
    spent_on: string
    category?: string
    created_at?: string
  }) {
    if (!user) return { row: null, error: 'Not signed in.' }
    const { data, error } = await createClient()
      .from('transactions')
      .insert({
        title: fields.title,
        amount: penceToPounds(fields.amountPence),
        category: fields.category ?? 'General',
        type: fields.type,
        user_id: user.id,
        spent_on: fields.spent_on,
        ...(fields.created_at ? { created_at: fields.created_at } : {}),
      })
      .select()
      .single()
    return { row: (data as Transaction | null) ?? null, error: error?.message ?? null }
  }

  async function deleteTransactionById(id: string) {
    const { error } = await createClient().from('transactions').delete().eq('id', id)
    return error?.message ?? null
  }

  /** Toast for a just-logged transaction, with undo (deletes it again). */
  function toastLogged(row: Transaction) {
    showToast(`Logged ${row.title} ${formatPence(toPence(row.amount), { signed: true })}`, async () => {
      const error = await deleteTransactionById(row.id)
      if (error) setLoadError(error)
      else showToast(`Removed ${row.title}`)
      reload()
    })
  }

  async function handleAddTransaction(e: React.FormEvent) {
    e.preventDefault()
    setSaveError('')
    const pence = parseAmountToPence(amount)
    if (pence === null) {
      setSaveError('Enter an amount like 3.20.')
      return
    }

    setIsSaving(true)
    try {
      const trimmedTitle = title.trim()
      const { row, error } = await insertTransaction({
        title: trimmedTitle,
        amountPence: signedPence(pence, transType),
        type: transType,
        spent_on: spentOn || currentSpendingDay(dayStartHour),
      })
      if (error || !row) {
        setSaveError(error ?? 'Could not save transaction.')
        return
      }

      if (saveAsQuick) await addQuickButton(trimmedTitle, pence, transType)

      setTitle('')
      setAmount('')
      setSpentOn('')
      setSaveAsQuick(false)
      toastLogged(row)
      reload()
    } finally {
      setIsSaving(false)
    }
  }

  async function handleSaveEdit(t: Transaction, edit: TransactionEdit): Promise<string | null> {
    const before = { title: t.title, amount: t.amount, type: t.type, spent_on: t.spent_on }
    const { error } = await createClient()
      .from('transactions')
      .update({
        title: edit.title,
        amount: penceToPounds(signedPence(edit.pence, edit.type)),
        type: edit.type,
        spent_on: edit.spent_on,
      })
      .eq('id', t.id)
    if (error) return error.message

    reload()
    showToast(`Updated ${edit.title}`, async () => {
      const { error: undoError } = await createClient().from('transactions').update(before).eq('id', t.id)
      if (undoError) setLoadError(undoError.message)
      else showToast(`Restored ${before.title}`)
      reload()
    })
    return null
  }

  async function handleDelete(t: Transaction) {
    const error = await deleteTransactionById(t.id)
    if (error) {
      setLoadError(error)
      return
    }
    setTransactions((list) => list.filter((x) => x.id !== t.id))
    reload()
    showToast(`Deleted ${t.title}`, async () => {
      // Put it back as it was (same day, amount and timestamp; it gets a new id).
      const { error: undoError } = await insertTransaction({
        title: t.title,
        amountPence: toPence(t.amount),
        type: t.type === 'manual' ? 'manual' : 'expense',
        spent_on: t.spent_on,
        category: t.category,
        created_at: t.created_at,
      })
      if (undoError) setLoadError(undoError)
      else showToast(`Restored ${t.title}`)
      reload()
    })
  }

  // ---- Quick-add buttons ----------------------------------------------------

  async function handleQuickLog(b: QuickTransaction) {
    const { row, error } = await insertTransaction({
      title: b.title,
      amountPence: signedPence(toPence(b.amount), b.type),
      type: b.type,
      spent_on: currentSpendingDay(dayStartHour),
    })
    if (error || !row) {
      setLoadError(error ?? `Could not log ${b.title}.`)
      return
    }
    toastLogged(row)
    reload()
  }

  async function addQuickButton(buttonTitle: string, pence: number, type: LoggableType) {
    const exists = quickButtons.some(
      (b) => b.title.toLowerCase() === buttonTitle.toLowerCase() && toPence(b.amount) === pence && b.type === type,
    )
    if (exists) return
    const nextOrder = quickButtons.reduce((max, b) => Math.max(max, b.sort_order), -1) + 1
    const { error } = await createClient()
      .from('quick_transactions')
      .insert({ title: buttonTitle, amount: penceToPounds(pence), type, sort_order: nextOrder })
    if (error) setLoadError(`Saved the transaction, but not the quick button: ${error.message}`)
  }

  async function handleRemoveQuick(b: QuickTransaction) {
    const { error } = await createClient().from('quick_transactions').delete().eq('id', b.id)
    if (error) {
      setLoadError(error.message)
      return
    }
    setQuickButtons((list) => list.filter((x) => x.id !== b.id))
    showToast(`Removed button ${b.title}`, async () => {
      const { error: undoError } = await createClient()
        .from('quick_transactions')
        .insert({ title: b.title, amount: b.amount, type: b.type, sort_order: b.sort_order })
      if (undoError) setLoadError(undoError.message)
      reload()
    })
  }

  async function handleMoveQuick(b: QuickTransaction, direction: -1 | 1) {
    const from = quickButtons.findIndex((x) => x.id === b.id)
    const to = from + direction
    if (from < 0 || to < 0 || to >= quickButtons.length) return

    const reordered = [...quickButtons]
    ;[reordered[from], reordered[to]] = [reordered[to], reordered[from]]
    const renumbered = reordered.map((x, i) => ({ ...x, sort_order: i }))
    setQuickButtons(renumbered)

    const supabase = createClient()
    const changed = renumbered.filter((x) => quickButtons.find((old) => old.id === x.id)?.sort_order !== x.sort_order)
    const results = await Promise.all(
      changed.map((x) => supabase.from('quick_transactions').update({ sort_order: x.sort_order }).eq('id', x.id)),
    )
    const failed = results.find((r) => r.error)
    if (failed?.error) {
      setLoadError(failed.error.message)
      reload()
    }
  }

  // ---- Allowance & auth -----------------------------------------------------

  async function handleTogglePause() {
    if (!settings) return
    setIsTogglingPause(true)
    const { error } = await createClient().rpc('set_allowance_paused', { p_paused: !settings.paused })
    setIsTogglingPause(false)
    if (error) {
      setLoadError(error.message)
      return
    }
    // Reloading runs ensure_allowance, so resuming adds today's allowance straight away.
    reload()
  }

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault()
    setAuthError('')
    setIsSigningIn(true)

    try {
      const { data, error } = await createClient().auth.signInWithPassword({ email, password })
      if (error) {
        setAuthError(error.message)
        return
      }

      setUser(data.user)
      setAuthReady(true)
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Could not sign in.')
    } finally {
      setIsSigningIn(false)
    }
  }

  async function handleSignOut() {
    const { error } = await createClient().auth.signOut()
    if (error) setAuthError(error.message)
  }

  if (!authReady) {
    return <main className="min-h-screen bg-gray-50 dark:bg-gray-900 p-6 text-gray-900 dark:text-gray-100">Loading...</main>
  }

  if (!user) {
    return (
      <main className="min-h-screen bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-gray-100 p-6 flex items-center justify-center">
        <form onSubmit={handleSignIn} className="w-full max-w-sm bg-white dark:bg-gray-800 p-6 rounded-xl border dark:border-gray-700 shadow-sm space-y-4">
          <h1 className="text-xl font-bold">Sign in to Trackr</h1>
          <div>
            <label htmlFor="email" className="block text-sm mb-1">Email</label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              className="w-full border dark:border-gray-700 bg-transparent p-2 rounded"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="password" className="block text-sm mb-1">Password</label>
            <input
              id="password"
              type="password"
              required
              autoComplete="current-password"
              className="w-full border dark:border-gray-700 bg-transparent p-2 rounded"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <button type="submit" disabled={isSigningIn} className="w-full bg-blue-600 text-white py-2 rounded font-medium hover:bg-blue-700 disabled:cursor-wait disabled:opacity-60">
            {isSigningIn ? 'Signing in...' : 'Sign in'}
          </button>
          {authError && <p role="alert" className="text-sm text-red-600">{authError}</p>}
        </form>
      </main>
    )
  }

  // All totals are in whole pence.
  const balancePence = transactions.reduce((acc, t) => acc + toPence(t.amount), 0)

  // Left to spend today = today's allowance + today's top-ups - today's expenses,
  // where "today" is the spending day (before 4am still counts as yesterday).
  const today = currentSpendingDay(dayStartHour)
  const todays = transactions.filter((t) => t.spent_on === today)
  const sumOf = (type: Transaction['type']) =>
    todays.filter((t) => t.type === type).reduce((acc, t) => acc + toPence(t.amount), 0)
  const allowanceToday = sumOf('allowance')
  const topUpsToday = sumOf('manual')
  const spentToday = -sumOf('expense')
  const leftToday = allowanceToday + topUpsToday - spentToday
  const dailyAmount = toPence(settings?.daily_amount ?? 40)

  return (
    <main className="min-h-screen bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-gray-100 p-4 sm:p-6 pb-24">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-bold">Trackr</h1>
          <button type="button" onClick={handleSignOut} className="text-sm underline">
            Sign out
          </button>
        </div>

        {loadError && <p role="alert" className="text-sm text-red-600">{loadError}</p>}

        {/* Central Balance Display */}
        <div className="bg-white dark:bg-gray-800 p-8 rounded-2xl border dark:border-gray-700 shadow-sm text-center">
          <h2 className="text-sm uppercase tracking-wide text-gray-500 dark:text-gray-400 font-semibold mb-2">
            Current Balance
          </h2>
          <div className={`text-5xl font-extrabold ${balancePence >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
            {formatPence(balancePence)}
          </div>
        </div>

        {/* Today */}
        <div className="bg-white dark:bg-gray-800 p-5 rounded-xl border dark:border-gray-700 shadow-sm flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-sm text-gray-500">Left to Spend Today</p>
            <p className={`text-2xl font-bold ${leftToday >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
              {formatPence(leftToday)}
            </p>
            <p className="text-xs text-gray-500 mt-1">
              {formatPence(allowanceToday)} allowance
              {topUpsToday !== 0 && ` + ${formatPence(topUpsToday)} top-ups`}
              {' '}− {formatPence(spentToday)} spent · {formatDay(today)}, until {formatHour(dayStartHour)}
            </p>
            <p className="text-xs text-gray-500">
              {settings?.paused
                ? `Daily ${formatPence(dailyAmount)} is paused`
                : `${formatPence(dailyAmount)} is added to your balance each day`}
            </p>
          </div>
          <button
            type="button"
            onClick={handleTogglePause}
            disabled={!settings || isTogglingPause}
            aria-pressed={settings?.paused ?? false}
            className="shrink-0 text-sm border dark:border-gray-700 px-3 py-2 rounded hover:bg-gray-100 dark:hover:bg-gray-700 disabled:opacity-60"
          >
            {settings?.paused ? 'Resume daily allowance' : 'Pause daily allowance'}
          </button>
        </div>

        <QuickAdd
          buttons={quickButtons}
          onLog={handleQuickLog}
          onRemove={handleRemoveQuick}
          onMove={handleMoveQuick}
        />

        {/* One column on phones, two side by side from md up. grid-cols-1 (not
            the implicit auto column) and min-w-0 keep each box to the screen
            width instead of growing to fit long descriptions. */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* New Transaction Form */}
          <form onSubmit={handleAddTransaction} className="min-w-0 bg-white dark:bg-gray-800 p-6 rounded-xl border dark:border-gray-700 shadow-sm space-y-4">
            <h3 className="text-lg font-bold">Log Transaction</h3>

            <div className="flex gap-4">
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="type"
                  checked={transType === 'expense'}
                  onChange={() => setTransType('expense')}
                />
                Expense
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="type"
                  checked={transType === 'manual'}
                  onChange={() => setTransType('manual')}
                />
                Manual Top-up
              </label>
            </div>

            <div>
              <label htmlFor="tx-title" className="block text-sm mb-1">Description</label>
              <input
                id="tx-title"
                type="text"
                required
                className="w-full border dark:border-gray-700 bg-transparent p-2 rounded"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            <div>
              <label htmlFor="tx-amount" className="block text-sm mb-1">Amount (£)</label>
              <input
                id="tx-amount"
                type="text"
                inputMode="decimal"
                placeholder="0.00"
                required
                className="w-full border dark:border-gray-700 bg-transparent p-2 rounded"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>

            <div>
              <label htmlFor="tx-day" className="block text-sm mb-1">Day</label>
              <input
                id="tx-day"
                type="date"
                required
                max={today}
                className="block w-full min-w-0 max-w-full border dark:border-gray-700 bg-transparent p-2 rounded"
                value={spentOn || today}
                onChange={(e) => setSpentOn(e.target.value === today ? '' : e.target.value)}
              />
              <p className="text-xs text-gray-500 mt-1">
                Anything logged before {formatHour(dayStartHour)} counts towards the day before.
              </p>
            </div>

            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={saveAsQuick} onChange={(e) => setSaveAsQuick(e.target.checked)} />
              Save as a quick button
            </label>

            <button
              type="submit"
              disabled={isSaving}
              className="w-full bg-blue-600 text-white py-2 rounded font-medium hover:bg-blue-700 disabled:cursor-wait disabled:opacity-60"
            >
              {isSaving ? 'Saving...' : 'Save Transaction'}
            </button>
            {saveError && <p role="alert" className="text-sm text-red-600">{saveError}</p>}
          </form>

          {/* Transaction History List */}
          <div className="min-w-0 bg-white dark:bg-gray-800 p-6 rounded-xl border dark:border-gray-700 shadow-sm">
            <h3 className="text-lg font-bold mb-4">Recent Activity</h3>
            <div className="space-y-3 max-h-[450px] overflow-y-auto">
              {transactions.map((t) => (
                <TransactionItem
                  key={t.id}
                  transaction={t}
                  maxDay={today}
                  onSave={handleSaveEdit}
                  onDelete={handleDelete}
                />
              ))}
            </div>
          </div>
        </div>
      </div>

      <UndoToast toast={toast} onClose={closeToast} />
    </main>
  )
}
