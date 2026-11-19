import type { Option } from '@/utils'

interface EnumSelectProps<K extends string> {
  id?: string
  options: readonly Option<K>[]
  value: K | undefined
  onChange: (value: K) => void
  placeholder?: string
  disabled?: boolean
}

export function EnumSelect<K extends string>({ options, value, onChange, placeholder, ...rest }: EnumSelectProps<K>) {
  return (
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value as K)} {...rest}>
      {placeholder && (
        <option value='' disabled>
          {placeholder}
        </option>
      )}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  )
}
