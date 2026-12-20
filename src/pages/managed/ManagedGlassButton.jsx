import { GlassButton } from './liquid-glass/glass-button'

// Tinted glass keeps the original springs and lighting without taking a DOM
// snapshot for each button. The file panel and the status lens handle refraction.
const optics = {
  cursorLight: false,
  light: 0.44,
  rim: 0.28,
  rimWidth: 0.7,
  fresnel: 0.35,
  reflection: 0.25,
  caustic: 0,
  shadow: 0.42,
}

export default function ManagedGlassButton({ accent = false, pull = false, className = '', ...props }) {
  return (
    <GlassButton {...props} material="tinted" optics={optics} pull={pull}
      className={`managed-glass-button${accent ? ' managed-glass-accent' : ''} ${className}`} />
  )
}
