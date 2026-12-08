'use client'
import { useEffect, useState } from 'react'

export interface Toast {
  /** Changes for every new toast, so the dismiss timer restarts. */
  id: number
  message: string
  undo?: () => Promise<void>
}

const VISIBLE_MS = 7000

export function UndoToast({ toast, onClose }: { toast: Toast | null; onClose: () => void }) {
  const [isUndoing, setIsUndoing] = useState(false)

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(onClose, VISIBLE_MS)
    return () => clearTimeout(timer)
  }, [toast, onClose])

  if (!toast) return null

  async function handleUndo() {
    if (!toast?.undo) return
    setIsUndoing(true)
    try {
      await toast.undo()
    } finally {
      setIsUndoing(false)
    }
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-md flex items-center justify-between gap-4 rounded-lg bg-gray-900 text-white dark:bg-gray-100 dark:text-gray-900 px-4 py-3 shadow-lg"
    >
      <span className="text-sm">{toast.message}</span>
      <div className="flex items-center gap-3 shrink-0">
        {toast.undo && (
          <button
            type="button"
            onClick={handleUndo}
            disabled={isUndoing}
            className="text-sm font-semibold underline disabled:opacity-60"
          >
            {isUndoing ? 'Undoing...' : 'Undo'}
          </button>
        )}
        <button type="button" onClick={onClose} aria-label="Dismiss" className="text-sm opacity-70 hover:opacity-100">
          ✕
        </button>
      </div>
    </div>
  )
}
