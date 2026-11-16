import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

void fetch("/api/reach", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ path: window.location.pathname || "/" }),
  keepalive: true
}).catch(() => {});
