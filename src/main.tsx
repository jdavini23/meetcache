import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import * as Sentry from '@sentry/react';
import { Analytics } from '@vercel/analytics/react';
import { SpeedInsights } from '@vercel/speed-insights/react';
import App from './App.tsx';
import './index.css';
import { applyPageMeta } from './lib/seo';
import { redactAnalyticsUrl, redactErrorReportUrl } from './lib/analytics';

applyPageMeta();

const sentryDsn = import.meta.env.VITE_SENTRY_DSN;
if (sentryDsn) {
  Sentry.init({
    dsn: sentryDsn,
    environment: import.meta.env.VITE_SENTRY_ENVIRONMENT ?? import.meta.env.MODE,
    sendDefaultPii: false,
    beforeSend(event) {
      if (event.request) {
        event.request.data = undefined;
        event.request.headers = {};
        event.request.cookies = undefined;
        event.request.query_string = undefined;
        if (event.request.url) event.request.url = redactErrorReportUrl(event.request.url);
      }
      event.user = undefined;
      return event;
    },
    beforeBreadcrumb(breadcrumb) {
      if (breadcrumb.category === 'navigation' && breadcrumb.data) {
        for (const key of ['from', 'to']) {
          if (typeof breadcrumb.data[key] === 'string') breadcrumb.data[key] = redactErrorReportUrl(breadcrumb.data[key]);
        }
      }
      return breadcrumb.category === 'xhr' || breadcrumb.category === 'fetch' ? null : breadcrumb;
    },
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <Analytics beforeSend={redactAnalyticsUrl} />
    <SpeedInsights beforeSend={(event) => ({ ...event, url: redactAnalyticsUrl({ type: 'pageview', url: event.url }).url })} />
  </StrictMode>,
);
