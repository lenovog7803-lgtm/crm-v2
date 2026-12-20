import CrmButton from '../components/CrmButton'
import { GlassLayer } from './managed/liquid-glass/glass-layer'
import { useState } from 'react'
import { useAuth } from '../AuthContext'
import { ActivityIndicator } from '../components/Loader'
import { useShake } from '../components/Transitions'
import AuroraBackground from '../components/AuroraBackground'

const loginOptics = { cursorLight: false, rim: 0.18, reflection: 0.18, caustic: 0, light: 0.42 }

export default function Login() {
  const { signIn } = useAuth()
  const [login, setLogin] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [cardRef, shake] = useShake()

  const handleSubmit = async event => {
    event.preventDefault()
    if (loading) return
    setLoading(true)
    setShowPassword(false)
    setError('')
    try {
      await signIn(login.trim(), password)
    } catch (error) {
      setError(error.status === 401
        ? 'Неверный логин или пароль'
        : error instanceof TypeError || error.name === 'TimeoutError'
          ? 'Нет связи с сервером CRM. Проверьте подключение и повторите вход.'
          : 'Сервер не смог выполнить вход. Попробуйте ещё раз.')
      shake()
      setLoading(false)
    }
  }

  return (
    <main className="login-screen">
      <AuroraBackground />
      <section ref={cardRef} className="login-card" aria-labelledby="login-title">
        <header className="login-heading">
          <div className="login-brand-icon" aria-hidden="true" data-glass-host="">
            <GlassLayer material="tinted" optics={loginOptics} swell={false} />
            <span className="login-brand-mark" />
          </div>
          <h1 id="login-title">A2 Group CRM</h1>
        </header>
        <form className="login-form" onSubmit={handleSubmit} aria-busy={loading}>
          <label className="login-field">
            <span>Логин</span>
            <div className="login-control" data-glass-host="">
              <GlassLayer material="tinted" optics={loginOptics} swell={false} />
              <input name="username" value={login} onChange={event => setLogin(event.target.value)}
                autoComplete="username" autoCapitalize="none" spellCheck={false} required readOnly={loading} />
            </div>
          </label>
          <div className="login-field">
            <label htmlFor="login-password">Пароль</label>
            <div className="login-control login-password" data-glass-host="">
              <GlassLayer material="tinted" optics={loginOptics} swell={false} />
              <input id="login-password" name="password" type={showPassword ? 'text' : 'password'}
                value={password} onChange={event => setPassword(event.target.value)}
                autoComplete="current-password" required readOnly={loading} />
              <CrmButton type="button" className="login-password-toggle" onClick={() => setShowPassword(value => !value)}
                disabled={loading} aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}>
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
                  strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z" />
                  <circle cx="12" cy="12" r="2.6" />
                  {showPassword && <path d="m3 3 18 18" />}
                </svg>
              </CrmButton>
            </div>
          </div>
          {error && <p className="login-error" role="alert">{error}</p>}
          <CrmButton type="submit" className="btn-primary login-submit" disabled={loading}>
            {loading && <ActivityIndicator compact />}
            <span role={loading ? 'status' : undefined}>{loading ? 'Входим…' : 'Войти'}</span>
          </CrmButton>
        </form>
      </section>
    </main>
  )
}
