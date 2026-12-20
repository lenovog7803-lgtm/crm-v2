import { GlassLayer } from '../pages/managed/liquid-glass/glass-layer'

const optics = {
  light: 0.5,
  rim: 0.25,
  fresnel: 0.3,
  reflection: 0.22,
  caustic: 0,
  cursorLight: false,
  shadow: 0.4,
}

export default function CrmButton({ children, className = '', disabled, ...props }) {
  return (
    <button {...props} className={`crm-button ${className}`} disabled={disabled} data-glass-host="">
      <GlassLayer material="tinted" optics={optics} disabled={disabled} />
      {children}
    </button>
  )
}
