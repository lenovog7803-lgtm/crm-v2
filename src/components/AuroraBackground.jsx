export default function AuroraBackground({ orbARef, orbBRef }) {
  return (
    <div className="aurora-bg" aria-hidden="true">
      <div ref={orbARef} className="aurora-orb-a" />
      <div ref={orbBRef} className="aurora-orb-b" />
    </div>
  )
}
