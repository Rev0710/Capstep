// Error reports with Sentry. Off until VITE_SENTRY_DSN is set when the app is built, so nothing is sent by default.
const dsn = import.meta.env.VITE_SENTRY_DSN;
const scrub = (text) => String(text || '').replace(/(\/adviser\/)[A-Za-z0-9_-]+/g, '$1[link]').replace(/([#?&](?:t|token|code)=)[^&#\s]+/g, '$1[hidden]');

export function startMonitor() {
  if (!dsn) return;
  import('@sentry/react').then((Sentry) => Sentry.init({
    dsn,
    environment: import.meta.env.MODE,
    sendDefaultPii: false,
    beforeSend(event) {
      delete event.user;
      if (event.request) { event.request.url = scrub(event.request.url); delete event.request.cookies; }
      return event;
    },
    beforeBreadcrumb(crumb) {
      if (crumb.data?.url) crumb.data.url = scrub(crumb.data.url);
      if (crumb.data?.to) crumb.data.to = scrub(crumb.data.to);
      if (crumb.data?.from) crumb.data.from = scrub(crumb.data.from);
      if (crumb.category === 'ui.input') return null; // never record typing
      return crumb;
    },
  })).catch(() => {});
}
