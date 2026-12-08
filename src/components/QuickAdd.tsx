'use client'
import { useState } from 'react'
import { formatPence, toPence } from '@/lib/money'
import { signedPence, type QuickTransaction } from '@/lib/types'

interface Props {
  buttons: QuickTransaction[]
  onLog: (button: QuickTransaction) => void
  onRemove: (button: QuickTransaction) => void
  onMove: (button: QuickTransaction, direction: -1 | 1) => void
}

export function QuickAdd({ buttons, onLog, onRemove, onMove }: Props) {
  const [isEditing, setIsEditing] = useState(false)
  const editing = isEditing && buttons.length > 0

  return (
    <section className="bg-white dark:bg-gray-800 p-5 rounded-xl border dark:border-gray-700 shadow-sm">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-lg font-bold">Quick Add</h3>
        {buttons.length > 0 && (
          <button type="button" onClick={() => setIsEditing(!isEditing)} className="text-sm underline">
            {editing ? 'Done' : 'Edit'}
          </button>
        )}
      </div>

      {buttons.length === 0 ? (
        <p className="text-sm text-gray-500">
          No quick buttons yet. Tick &ldquo;Save as a quick button&rdquo; when you log a transaction to add one.
        </p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {buttons.map((b, i) => {
            const pence = signedPence(toPence(b.amount), b.type)
            const colour = pence < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
            return (
              <li key={b.id}>
                {editing ? (
                  <div className="flex items-center gap-1 border dark:border-gray-700 rounded-full pl-3 pr-1 py-1">
                    <span className="text-sm">
                      {b.title} <span className={colour}>{formatPence(pence, { signed: true })}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => onMove(b, -1)}
                      disabled={i === 0}
                      aria-label={`Move ${b.title} left`}
                      className="px-1.5 text-sm disabled:opacity-30"
                    >
                      ←
                    </button>
                    <button
                      type="button"
                      onClick={() => onMove(b, 1)}
                      disabled={i === buttons.length - 1}
                      aria-label={`Move ${b.title} right`}
                      className="px-1.5 text-sm disabled:opacity-30"
                    >
                      →
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemove(b)}
                      aria-label={`Remove ${b.title}`}
                      className="px-1.5 text-sm text-red-500"
                    >
                      ✕
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => onLog(b)}
                    className="border dark:border-gray-700 rounded-full px-4 py-2 text-sm hover:bg-gray-100 dark:hover:bg-gray-700 active:scale-95 transition"
                  >
                    {b.title} <span className={`font-semibold ${colour}`}>{formatPence(pence, { signed: true })}</span>
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
