import { Switch as GlassSwitch } from '../pages/managed/liquid-glass/controls/Switch'
import '../pages/managed/managedGlass.css'
import { haptic } from '../motion'

export default function Switch({ checked, onChange, disabled, color, size = 'md', title, 'aria-label': ariaLabel }) {
  // Existing CRM handlers receive a checkbox-shaped change event.
  const change = next => {
    haptic(8)
    onChange?.({ target: { checked: next, value: next }, currentTarget: { checked: next } })
  }

  return <GlassSwitch label="" ariaLabel={ariaLabel || title} title={title} checked={!!checked}
    onChange={change} disabled={disabled} size={size} color={color} lensScale={1.16} refraction={11} knobBounce={0.1} />
}
