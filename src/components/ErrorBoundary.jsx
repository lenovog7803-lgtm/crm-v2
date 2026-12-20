import CrmButton from './CrmButton'
import { Component } from 'react';

const isModuleLoadError = error =>
  /failed to fetch dynamically imported module|error loading dynamically imported module|importing a module script failed|unable to preload css|failed to load module script/i
    .test(error?.message || '');

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error, info) {
    console.error('[ErrorBoundary]', error, info);
  }
  render() {
    if (this.state.error) {
      const needsRefresh = isModuleLoadError(this.state.error);
      return (
        <div style={{ background: 'var(--surface)', borderRadius: 20, padding: 24, border: '1px solid rgba(var(--rgb-224-71-59), 0.25)' }}>
          <div style={{ fontFamily: 'var(--font-sys)', fontWeight: 700, fontSize: 17, color: 'var(--fg-e0473b)', marginBottom: 8 }}>
            {needsRefresh ? 'Раздел не загрузился' : 'Ошибка в разделе'}
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 14, fontFamily: 'var(--font-mono)' }}>
            {needsRefresh
              ? 'Обновите CRM, чтобы заново загрузить файлы раздела.'
              : String(this.state.error?.message || this.state.error)}
          </div>
          <CrmButton
            onClick={() => {
              if (needsRefresh) {
                if (this.props.onRefresh) this.props.onRefresh();
                else window.location.reload();
              } else {
                this.setState({ error: null });
              }
            }}
            className="btn-primary"
          >
            {needsRefresh ? 'Обновить CRM' : 'Попробовать снова'}
          </CrmButton>
        </div>
      );
    }
    return this.props.children;
  }
}
