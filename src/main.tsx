import { initTheme } from './kit';
import {StrictMode, Component, ErrorInfo, ReactNode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { registerServiceWorker } from './lib/pwa';
import { startPoSyncOnLogin } from './lib/poSync';
import PoSyncAdminButton from './PoSyncAdminButton';

console.log('Main.tsx loading...');
registerServiceWorker();

// Global uncaught error display helper
function showErrorOnScreen(title: string, message: string, stack?: string) {
  const rootEl = document.getElementById('root');
  if (rootEl) {
    rootEl.innerHTML = `
      <div style="padding: 24px; max-width: 600px; margin: 40px auto; background-color: #fef2f2; border: 1px solid #fee2e2; border-radius: 12px; font-family: system-ui, -apple-system, sans-serif; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.1);">
        <h1 style="color: #991b1b; font-size: 20px; font-weight: 700; margin-bottom: 12px;">${title}</h1>
        <p style="color: #7f1d1d; font-size: 14px; font-weight: 500; margin-bottom: 16px;">${message}</p>
        ${stack ? `<pre style="background-color: #f8fafc; border: 1px solid #e2e8f0; padding: 12px; border-radius: 8px; font-family: monospace; font-size: 12px; overflow-x: auto; color: #334155; line-height: 1.5;">${stack}</pre>` : ''}
        <button onclick="window.location.reload()" style="background-color: #dc2626; color: white; border: none; padding: 10px 18px; border-radius: 6px; font-size: 14px; font-weight: 600; cursor: pointer; transition: background 0.2s;">Recarregar Aplicativo</button>
      </div>
    `;
  }
}

// Global event listeners
window.addEventListener('error', (event) => {
  console.error('Captured uncaught error:', event.error);
  showErrorOnScreen(
    'Erro não tratado no Sistema',
    event.message || 'Ocorreu um erro inesperado no código.',
    event.error?.stack || 'Nenhum stacktrace disponível.'
  );
});

window.addEventListener('unhandledrejection', (event) => {
  console.error('Captured unhandled promise rejection:', event.reason);
  showErrorOnScreen(
    'Falha em Promessa Assíncrona',
    event.reason?.message || String(event.reason),
    event.reason?.stack || 'Nenhum stacktrace disponível.'
  );
});

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ErrorBoundary caught an error:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: '24px', maxWidth: '600px', margin: '40px auto', backgroundColor: '#fef2f2', border: '1px solid #fee2e2', borderRadius: '12px', fontFamily: 'system-ui, -apple-system, sans-serif', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)' }}>
          <h1 style={{ color: '#991b1b', fontSize: '20px', fontWeight: 700, marginBottom: '12px' }}>Erro de Renderização no Aplicativo</h1>
          <p style={{ color: '#7f1d1d', fontSize: '14px', fontWeight: 500, marginBottom: '16px' }}>{this.state.error?.message || 'Ocorreu uma falha ao renderizar a tela.'}</p>
          {this.state.error?.stack && (
            <pre style={{ backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', padding: '12px', borderRadius: '8px', fontFamily: 'monospace', fontSize: '12px', overflowX: 'auto', color: '#334155', lineHeight: '1.5', whiteSpace: 'pre-wrap' }}>
              {this.state.error.stack}
            </pre>
          )}
          <button onClick={() => window.location.reload()} style={{ backgroundColor: '#dc2626', color: 'white', border: 'none', padding: '10px 18px', borderRadius: '6px', fontSize: '14px', fontWeight: '600', cursor: 'pointer', marginTop: '16px' }}>
            Recarregar Aplicativo
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

try {
  initTheme();
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>,
  );
} catch (error) {
  console.error('Failed to render app:', error);
  showErrorOnScreen(
    'Falha crítica de inicialização',
    error instanceof Error ? error.message : String(error),
    error instanceof Error ? error.stack : undefined
  );
}

// Tarefa 11b: sincronização com o PO no login + botão discreto para admin (falha aqui nunca derruba o app).
try {
  startPoSyncOnLogin();
  const poSyncEl = document.createElement('div');
  poSyncEl.id = 'po-sync-root';
  document.body.appendChild(poSyncEl);
  createRoot(poSyncEl).render(<PoSyncAdminButton />);
} catch (error) {
  console.error('PO sync não iniciado:', error);
}
