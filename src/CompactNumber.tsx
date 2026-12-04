import { compactDecimal } from './core/format/decimal'

export function CompactNumber({ value }: { value: string | number }) {
  const { head, subscript, tail, exact } = compactDecimal(value)
  if (subscript === undefined) return head
  return <span className="compact-number" title={exact}>
    {head}<sub>{subscript}</sub>{tail}
  </span>
}
