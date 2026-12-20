import { Checkbox } from '../pages/managed/liquid-glass/controls/Checkbox'
import '../pages/managed/managedGlass.css'
import { haptic } from '../motion'

export default function CheckCircle({ checked, onChange, color, size = 18 }) {
  const change = next => {
    haptic(8)
    onChange?.({ target: { checked: next } })
  }

  return <Checkbox label="" ariaLabel="Задача выполнена" shape="circle"
    size={size <= 18 ? 'sm' : size <= 24 ? 'md' : 'lg'} checked={!!checked}
    onChange={change} color={color === 'var(--fg-1e9e5a)' ? '#278667' : color} swell={1.12} />
}
