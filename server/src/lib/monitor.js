// Error reports with Sentry (sentry.io). Off until SENTRY_DSN is set, so nothing is sent by default.
let Sentry = null;

// Secret links and codes must never leave the server inside an error report.
const scrub = (text) => String(text || '').replace(/(\/adviser\/)[A-Za-z0-9_-]+/g, '$1[link]').replace(/([#?&](?:t|token|code)=)[^&#\s]+/g, '$1[hidden]');

export async function startMonitor() {
  if (!process.env.SENTRY_DSN) return;
  Sentry = await import('@sentry/node');
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.NODE_ENV || 'development',
    sendDefaultPii: false,
    tracesSampleRate: 0,
    beforeSend(event) {
      delete event.user;
      if (event.request) {
        delete event.request.cookies;
        delete event.request.data; // passwords and proof text stay private
        if (event.request.headers) for (const h of ['cookie', 'authorization']) delete event.request.headers[h];
        event.request.url = scrub(event.request.url);
        event.request.query_string = undefined;
      }
      if (event.transaction) event.transaction = scrub(event.transaction);
      return event;
    },
  });
  console.log('Error reports are on (Sentry).');
}

export function reportError(err, req) {
  if (!Sentry) return;
  Sentry.withScope((scope) => {
    scope.setTag('method', req?.method || '');
    scope.setTag('path', scrub(req?.baseUrl + (req?.route?.path || '')));
    Sentry.captureException(err);
  });
}
