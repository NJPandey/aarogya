import React from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';

import '@fontsource-variable/manrope';
import '@fontsource-variable/newsreader';
import '@fontsource-variable/newsreader/wght-italic.css';
import '@/app/globals.css';
import './demo.css';
import { Providers } from '@/components/providers';
import { installLocalDemoApi } from './local-api';
import { DemoRoutes } from './routes';
import { LocalDemoBar } from './local-demo-bar';

installLocalDemoApi();

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('AarogyaOS demo root is missing.');
createRoot(rootElement).render(
  <React.StrictMode>
    <HashRouter>
      <Providers>
        <DemoRoutes />
        <LocalDemoBar />
      </Providers>
    </HashRouter>
  </React.StrictMode>,
);
