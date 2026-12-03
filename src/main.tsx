import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { installMobileApi } from './platform/mobileApi';

// On Android there is no local server; route `/api/*` to a local JSON file.
installMobileApi();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
