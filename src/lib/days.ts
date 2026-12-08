export const DEFAULT_DAY_START_HOUR = 4

const londonDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/London',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/**
 * The spending day (YYYY-MM-DD) right now: the UK date of (now - dayStartHour
 * hours), so 00:30 still counts as the day before. Matches the database's
 * current_spending_day().
 */
export function currentSpendingDay(dayStartHour: number, now = Date.now()) {
  return londonDay.format(new Date(now - dayStartHour * 60 * 60 * 1000))
}

/** "Tue 8 Dec" for a YYYY-MM-DD day. */
export function formatDay(day: string) {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
}

export function formatHour(hour: number) {
  return hour === 0 ? 'midnight' : `${hour}am`
}
