import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import '@fontsource-variable/archivo/standard.css';
import './styles.css';
import App from './App.jsx';
import { SessionProvider } from './session.jsx';
import { startMotion } from './motion.js';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <SessionProvider>
        <App />
      </SessionProvider>
    </BrowserRouter>
  </StrictMode>,
);
startMotion(document.getElementById('root'));
