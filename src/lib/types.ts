export type TransactionType = 'allowance' | 'expense' | 'manual'
/** The types you can log yourself (allowances are added automatically). */
export type LoggableType = Exclude<TransactionType, 'allowance'>

export interface Transaction {
  id: string
  created_at: string
  title: string
  /** Pounds, as numeric(12,2). Negative for expenses. Use toPence() before maths. */
  amount: number | string
  category: string
  type: TransactionType
  allowance_date: string | null
  /** YYYY-MM-DD: the spending day this counts towards. */
  spent_on: string
  user_id: string
}

export interface AllowanceSettings {
  paused: boolean
  daily_amount: number | string
  day_start_hour: number
}

export interface QuickTransaction {
  id: string
  title: string
  /** Pounds, always positive; type decides the sign when logged. */
  amount: number | string
  type: LoggableType
  sort_order: number
}

/** Expenses are stored negative, top-ups positive. */
export function signedPence(pence: number, type: LoggableType) {
  return type === 'expense' ? -Math.abs(pence) : Math.abs(pence)
}
