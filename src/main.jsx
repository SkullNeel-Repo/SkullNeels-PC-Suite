import React from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import '@fontsource/jetbrains-mono/600.css';
import '@fontsource/jetbrains-mono/700.css';
import '@fontsource/jetbrains-mono/800.css';
import '@fontsource/plus-jakarta-sans/400.css';
import '@fontsource/plus-jakarta-sans/500.css';
import '@fontsource/plus-jakarta-sans/600.css';
import '@fontsource/plus-jakarta-sans/700.css';
import '@fontsource/plus-jakarta-sans/800.css';
import '@fontsource/space-grotesk/400.css';
import '@fontsource/space-grotesk/500.css';
import '@fontsource/space-grotesk/600.css';
import '@fontsource/space-grotesk/700.css';
import App from './App';
import './index.css';

const isNativeElectronRuntime =
  typeof window !== 'undefined' &&
  typeof window.electronAPI !== 'undefined' &&
  window.electronAPI?.__isWebPreviewShim !== true &&
  window.electronAPI?.__isWebPreview !== true;

if (typeof document !== 'undefined' && isNativeElectronRuntime) {
  document.documentElement.dataset.electronFrameless = 'true';
}

function renderApp() {
  ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}

if (isNativeElectronRuntime) {
  renderApp();
} else {
  import('./utils/webElectronShim.mjs')
    .then(({ installWebElectronShim }) => {
      installWebElectronShim();
      renderApp();
    })
    .catch((err) => {
      console.error('Failed to load web electron shim:', err);
      renderApp();
    });
}
