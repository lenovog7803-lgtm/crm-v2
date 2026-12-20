import { lazy, Suspense } from 'react'
import { useIsMobile } from '../hooks/useIsMobile'
import { prefersReducedMotion } from '../motion'

const GradientBackground = lazy(() => import('./GradientBackground'))

let webGLAvailable
const hasWebGL = () => {
  if (webGLAvailable !== undefined) return webGLAvailable
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    webGLAvailable = !!gl
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    return webGLAvailable
  } catch { return false }
}

// Слой живого градиента под всем интерфейсом. Телефон, «уменьшить движение» и браузеры без WebGL —
// остаётся обычный светлый фон (aurora), чтобы не садить батарею и не дёргать вестибулярку.
export default function GradientLayer(props) {
  const isMobile = useIsMobile()
  if (isMobile || prefersReducedMotion() || !hasWebGL()) return null
  return (
    <div className="gradient-layer" aria-hidden="true">
      <Suspense fallback={null}><GradientBackground {...props} /></Suspense>
    </div>
  )
}
