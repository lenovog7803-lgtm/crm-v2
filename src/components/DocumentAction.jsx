import { useIsMobile } from '../hooks/useIsMobile'
import { GlassActionButton } from '../pages/managed/liquid-glass/glass-action-button'
import '../pages/managed/managedGlass.css'

const optics = { cursorLight: false, shadow: 0.08, light: 0.16, rim: 0, fresnel: 0, reflection: 0.05, caustic: 0 }

export default function DocumentAction(props) {
  const mobile = useIsMobile()
  return (
    <GlassActionButton size={mobile ? 'lg' : 'sm'} material="tinted" className="crm-document-action" optics={optics}
      pendingLabel="Готовлю…" successLabel="Готово" errorLabel="Повторить" resetAfter={1400} {...props} />
  )
}
