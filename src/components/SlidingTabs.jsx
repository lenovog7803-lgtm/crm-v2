import { useRef, useState, useLayoutEffect } from 'react'
import { useSpringPill } from '../hooks/useSpringPill'
import { GlassTabs } from '../pages/managed/liquid-glass/glass-tabs'
import '../pages/managed/managedGlass.css'

export function SlidingTabs({ options, value, onChange, fill, 'aria-label': label = 'Варианты', ...props }) {
  if (props.pillColor) return <ClassicTabs {...props} options={options} value={value} onChange={onChange} />

  const tabs = (
    <GlassTabs
      aria-label={label}
      className="managed-glass-trip-status crm-segmented"
      highlightClassName="managed-glass-status-highlight"
      options={options.map(option => ({ value: String(option.key), label: option.label }))}
      value={value == null ? null : String(value)}
      onValueChange={next => {
        const option = options.find(item => String(item.key) === next)
        if (option) onChange(option.key)
      }}
      subtle
    />
  )
  return fill ? <div className="glass-tabs-fill">{tabs}</div> : tabs
}

function ClassicTabs({ options, value, onChange, pillColor, activeColor = 'var(--fg-1366f0)', inactiveColor = 'var(--text-secondary)', fontSize = 12.5 }) {
  const btnRefs = useRef({})
  const thumbRef = useRef(null)
  const [rect, setRect] = useState(null)

  useLayoutEffect(() => {
    const el = btnRefs.current[value]
    if (el) setRect({ left: el.offsetLeft, width: el.offsetWidth })
  }, [value, options])
  useSpringPill(thumbRef, rect?.left, rect?.width, value)

  return (
    <div className={pillColor ? undefined : 'seg-track'} style={{ position: 'relative', display: 'flex', gap: pillColor ? 8 : 2 }}>
      {rect && (
        <div ref={thumbRef} className={pillColor ? undefined : 'seg-thumb'} style={{
          position: 'absolute', left: 0,  // место и ширину ставит пружина (useSpringPill)
          top: pillColor ? 0 : 3, bottom: pillColor ? 0 : 3,
          borderRadius: 99, background: pillColor,
          zIndex: 0,
        }} />
      )}
      {options.map(opt => (
        <button
          key={opt.key}
          ref={el => { btnRefs.current[opt.key] = el }}
          onClick={() => onChange(opt.key)}
          style={{
            position: 'relative', zIndex: 1, flexShrink: 0,
            padding: '6px 14px', borderRadius: 99, border: 'none', cursor: 'pointer',
            fontFamily: 'var(--font-sys)', fontSize, fontWeight: 600,
            background: 'transparent',
            color: opt.key === value ? activeColor : inactiveColor,
            transition: 'color 0.15s var(--ease)',
          }}
        >{opt.label}</button>
      ))}
    </div>
  )
}
