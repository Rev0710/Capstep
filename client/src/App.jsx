import { lazy, Suspense, useEffect } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { useSession } from './session.jsx';
import { Loading, Problem } from './components/ui.jsx';
import Shell from './components/Shell.jsx';
import Landing from './pages/Landing.jsx';
import { Login, Signup, Privacy } from './pages/Entry.jsx';

const Projects = lazy(() => import('./pages/Projects.jsx'));
const NewProject = lazy(() => import('./pages/NewProject.jsx'));
const Project = lazy(() => import('./pages/Project.jsx'));
const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));
const Roadmap = lazy(() => import('./pages/Roadmap.jsx'));
const Daily = lazy(() => import('./pages/Daily.jsx'));
const Tools = lazy(() => import('./pages/Tools.jsx'));
const Report = lazy(() => import('./pages/Report.jsx'));
const Team = lazy(() => import('./pages/Team.jsx'));
const Join = lazy(() => import('./pages/Join.jsx'));
const Details = lazy(() => import('./pages/Details.jsx'));
const Account = lazy(() => import('./pages/Account.jsx'));
const Admin = lazy(() => import('./pages/Admin.jsx'));
const Forgot = lazy(() => import('./pages/Forgot.jsx'));
const Help = lazy(() => import('./pages/Help.jsx'));

function Private({ admin }) {
  const { user, offline, retry } = useSession();
  const { pathname } = useLocation();
  if (user === undefined) return <Loading />;
  if (offline) return <main className="page"><Problem onRetry={retry}>{offline}</Problem></main>;
  if (!user) return <Navigate to="/login" replace state={{ from: pathname }} />;
  if (admin && user.role !== 'admin') return <Navigate to="/app" replace />;
  return <Outlet />;
}

export default function App() {
  const { pathname } = useLocation();
  useEffect(() => { if (!location.hash) scrollTo(0, 0); }, [pathname]);
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/forgot" element={<Forgot />} />
        <Route element={<Private />}>
          <Route element={<Shell />}>
            <Route path="/app" element={<Projects />} />
            <Route path="/join/:code?" element={<Join />} />
            <Route path="/app/new" element={<NewProject />} />
            <Route path="/app/p/:id" element={<Project />}>
              <Route index element={<Dashboard />} />
              <Route path="roadmap" element={<Roadmap />} />
              <Route path="daily" element={<Daily />} />
              <Route path="tools" element={<Tools />} />
              <Route path="report" element={<Report />} />
              <Route path="team" element={<Team />} />
              <Route path="details" element={<Details />} />
            </Route>
            <Route path="/account" element={<Account />} />
            <Route path="/help" element={<Help />} />
            <Route element={<Private admin />}><Route path="/admin/:tab?" element={<Admin />} /></Route>
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
