import React, { Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import StockPilotIntro from './components/intro/StockPilotIntro.tsx';

const App = React.lazy(() => import('./App.jsx'));

createRoot(document.getElementById('root')).render(
  <>
    <StockPilotIntro />
    <Suspense fallback={<div style={{ minHeight: '100vh', background: '#0b1220' }} />}>
      <App />
    </Suspense>
  </>,
);
