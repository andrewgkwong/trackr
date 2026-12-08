'use client'
import { useState } from 'react'
import { formatDay } from '@/lib/days'
import { formatPence, parseAmountToPence, penceToInput, toPence } from '@/lib/money'
import type { LoggableType, Transaction } from '@/lib/types'

export interface TransactionEdit {
  title: string
  pence: number // positive; the type decides the sign
  type: LoggableType
  spent_on: string
}

interface Props {
  transaction: Transaction
  /** Latest day that can be chosen (today's spending day). */
  maxDay: string
  onSave: (t: Transaction, edit: TransactionEdit) => Promise<string | null>
  onDelete: (t: Transaction) => void
}

export function TransactionItem({ transaction: t, maxDay, onSave, onDelete }: Props) {
  const pence = toPence(t.amount)
  const [isEditing, setIsEditing] = useState(false)
  const [title, setTitle] = useState(t.title)
  const [amount, setAmount] = useState(penceToInput(pence))
  const [type, setType] = useState<LoggableType>(t.type === 'manual' ? 'manual' : 'expense')
  const [day, setDay] = useState(t.spent_on)
  const [error, setError] = useState('')
  const [isSaving, setIsSaving] = useState(false)

  function startEditing() {
    setTitle(t.title)
    setAmount(penceToInput(pence))
    setType(t.type === 'manual' ? 'manual' : 'expense')
    setDay(t.spent_on)
    setError('')
    setIsEditing(true)
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    const parsed = parseAmountToPence(amount)
    if (parsed === null) {
      setError('Enter an amount like 3.20.')
      return
    }
    setIsSaving(true)
    const err = await onSave(t, { title: title.trim(), pence: parsed, type, spent_on: day })
    setIsSaving(false)
    if (err) setError(err)
    else setIsEditing(false)
  }

  if (isEditing) {
    const id = `edit-${t.id}`
    return (
      <form onSubmit={handleSave} className="p-3 border dark:border-gray-700 rounded-lg space-y-2">
        <div className="flex gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input type="radio" name={`${id}-type`} checked={type === 'expense'} onChange={() => setType('expense')} />
            Expense
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name={`${id}-type`} checked={type === 'manual'} onChange={() => setType('manual')} />
            Top-up
          </label>
        </div>
        <label htmlFor={`${id}-title`} className="sr-only">Description</label>
        <input
          id={`${id}-title`}
          type="text"
          required
          className="w-full border dark:border-gray-700 bg-transparent p-2 rounded text-sm"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <div className="flex gap-2">
          <label htmlFor={`${id}-amount`} className="sr-only">Amount (£)</label>
          <input
            id={`${id}-amount`}
            type="text"
            inputMode="decimal"
            required
            className="w-1/2 min-w-0 border dark:border-gray-700 bg-transparent p-2 rounded text-sm"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
          <label htmlFor={`${id}-day`} className="sr-only">Day</label>
          <input
            id={`${id}-day`}
            type="date"
            required
            max={maxDay}
            className="w-1/2 min-w-0 border dark:border-gray-700 bg-transparent p-2 rounded text-sm"
            value={day}
            onChange={(e) => setDay(e.target.value)}
          />
        </div>
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={isSaving}
            className="bg-blue-600 text-white px-3 py-1.5 rounded text-sm font-medium hover:bg-blue-700 disabled:opacity-60"
          >
            {isSaving ? 'Saving...' : 'Save'}
          </button>
          <button type="button" onClick={() => setIsEditing(false)} className="px-3 py-1.5 text-sm underline">
            Cancel
          </button>
        </div>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      </form>
    )
  }

  return (
    <div className="flex justify-between items-center gap-3 p-3 border dark:border-gray-700 rounded-lg">
      <div className="min-w-0">
        <p className="font-semibold truncate">{t.title}</p>
        <p className="text-xs text-gray-500">
          {t.category} • {formatDay(t.spent_on)}
        </p>
      </div>
      <div className="flex items-center gap-3 shrink-0">
        <span className={`font-bold ${pence >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
          {formatPence(pence, { signed: true })}
        </span>
        {t.type !== 'allowance' && (
          <>
            <button type="button" onClick={startEditing} className="text-xs hover:underline">
              Edit
            </button>
            <button type="button" onClick={() => onDelete(t)} className="text-xs text-red-500 hover:underline">
              Delete
            </button>
          </>
        )}
      </div>
    </div>
  )
}
