const DISPLAY_DIGITS = 4
const subscripts = '₀₁₂₃₄₅₆₇₈₉'
const groupInteger = (value: string) => value.replace(/\B(?=(\d{3})+(?!\d))/g, ',')

export interface CompactDecimal {
  head: string
  subscript?: string
  tail?: string
  exact: string
}

export function compactDecimal(value: string | number): CompactDecimal {
  const input = String(value)
  const match = /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]?\d{1,3}))?$/i.exec(input.replaceAll(',', ''))
  if (!match) return { head: input, exact: input }

  const [, sign, integer, decimal = '', exponent = '0'] = match
  const digits = integer + decimal
  const point = integer.length + Number(exponent)
  const normalized = point <= 0 ? '0'.repeat(-point) + digits : digits.padEnd(point, '0')
  const whole = (normalized.slice(0, Math.max(0, point)) || '0').replace(/^0+(?=\d)/, '')
  const fraction = normalized.slice(Math.max(0, point)).replace(/0+$/, '')
  const exact = sign + groupInteger(whole) + (fraction ? `.${fraction}` : '')

  if (fraction.length <= DISPLAY_DIGITS) return { head: exact, exact }

  const zeros = whole === '0' ? fraction.search(/[1-9]/) : -1
  if (zeros >= DISPLAY_DIGITS) {
    return { head: `${sign}0.0`, subscript: String(zeros), tail: fraction.slice(zeros, zeros + DISPLAY_DIGITS), exact }
  }
  return { head: `${sign}${groupInteger(whole)}.${fraction.slice(0, DISPLAY_DIGITS)}`, subscript: fraction[DISPLAY_DIGITS], exact }
}

export function compactDecimalText(value: string | number) {
  const { head, subscript, tail = '' } = compactDecimal(value)
  if (subscript === undefined) return head
  return head + [...subscript].map(digit => subscripts[Number(digit)]).join('') + tail
}
