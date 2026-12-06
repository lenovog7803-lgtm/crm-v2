export function ActivityIndicator({ compact = false }) {
  return (
    <span aria-hidden="true" className={compact ? 'activity-dots activity-dots--small' : 'activity-dots'}>
      <span />
      <span />
      <span />
    </span>
  )
}

export function Loader({ label = 'Загрузка…', padding = 40, style }) {
  return (
    <div role="status" className="activity-loading" style={{ padding, ...style }}>
      <ActivityIndicator />
      {label && <span>{label}</span>}
    </div>
  )
}

export function InlineLoader({ label = 'Загрузка…' }) {
  return (
    <span role="status" className="activity-inline">
      <ActivityIndicator compact />
      {label}
    </span>
  )
}
