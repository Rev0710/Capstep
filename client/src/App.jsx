import { lazy, Suspense, useEffect } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { useSession } from './session.jsx';
import { AskHost, Loading, Problem } from './components/ui.jsx';
import UpdateBar from './components/UpdateBar.jsx';
import Landing from './pages/Landing.jsx';

const Shell = lazy(() => import('./components/Shell.jsx'));
// Log in and Sign up are one page, so switching between them slides instead of reloading.
const Auth = lazy(() => import('./pages/Entry.jsx').then((m) => ({ default: m.Auth })));
const Privacy = lazy(() => import('./pages/Entry.jsx').then((m) => ({ default: m.Privacy })));
const Projects = lazy(() => import('./pages/Projects.jsx'));
const NewProject = lazy(() => import('./pages/NewProject.jsx'));
const Project = lazy(() => import('./pages/Project.jsx'));
const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));
const Roadmap = lazy(() => import('./pages/Roadmap.jsx'));
const Calendar = lazy(() => import('./pages/Calendar.jsx'));
const Timeline = lazy(() => import('./pages/Timeline.jsx'));
const Defense = lazy(() => import('./pages/Defense.jsx'));
const Chat = lazy(() => import('./pages/Chat.jsx'));
const Daily = lazy(() => import('./pages/Daily.jsx'));
const Tools = lazy(() => import('./pages/Tools.jsx'));
const Report = lazy(() => import('./pages/Report.jsx'));
const History = lazy(() => import('./pages/History.jsx'));
const Chapters = lazy(() => import('./pages/Chapters.jsx'));
const Team = lazy(() => import('./pages/Team.jsx'));
const Join = lazy(() => import('./pages/Join.jsx'));
const Details = lazy(() => import('./pages/Details.jsx'));
const Account = lazy(() => import('./pages/Account.jsx'));
const AdminShell = lazy(() => import('./components/AdminShell.jsx'));
const AdminHome = lazy(() => import('./pages/AdminHome.jsx'));
const AdminProjects = lazy(() => import('./pages/AdminProjects.jsx').then((m) => ({ default: m.AdminProjects })));
const AdminProject = lazy(() => import('./pages/AdminProjects.jsx').then((m) => ({ default: m.AdminProject })));
const AdminNews = lazy(() => import('./pages/AdminNews.jsx'));
const AdminUsers = lazy(() => import('./pages/Admin.jsx').then((m) => ({ default: m.AdminUsers })));
const AdminReports = lazy(() => import('./pages/Admin.jsx').then((m) => ({ default: m.AdminReports })));
const AdminRoadmaps = lazy(() => import('./pages/Admin.jsx').then((m) => ({ default: m.AdminRoadmaps })));
const AdminActivity = lazy(() => import('./pages/Admin.jsx').then((m) => ({ default: m.AdminActivity })));
const Forgot = lazy(() => import('./pages/Forgot.jsx'));
const Help = lazy(() => import('./pages/Help.jsx'));
const Adviser = lazy(() => import('./pages/Adviser.jsx'));
const Sections = lazy(() => import('./pages/Sections.jsx'));
const VerifyLink = lazy(() => import('./pages/Verify.jsx'));
const ConfirmEmail = lazy(() => import('./pages/Verify.jsx').then((m) => ({ default: m.ConfirmEmail })));

function Private({ admin, staff }) {
  const { user, offline, retry } = useSession();
  const { pathname } = useLocation();
  if (user === undefined) return <Loading />;
  if (offline) return <main className="page"><Problem onRetry={retry}>{offline}</Problem></main>;
  if (!user) return <Navigate to="/login" replace state={{ from: pathname }} />;
  if (admin && user.role !== 'admin') return <Navigate to="/app" replace />;
  if (staff && !['instructor', 'admin'].includes(user.role)) return <Navigate to="/app" replace />;
  return <Outlet />;
}

// Projects open after the email is confirmed (only when email checks are on).
function Verified() {
  const { user } = useSession();
  return user.emailVerified === false ? <ConfirmEmail /> : <Outlet />;
}

export default function App() {
  const { pathname } = useLocation();
  useEffect(() => { if (!location.hash) scrollTo(0, 0); }, [pathname]);
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<Auth />} />
        <Route path="/signup" element={<Auth />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/forgot" element={<Forgot />} />
        <Route path="/adviser/:token" element={<Adviser />} />
        <Route path="/verify" element={<VerifyLink />} />
        <Route element={<Private />}>
          <Route element={<Shell />}>
            <Route element={<Verified />}>
            <Route path="/app" element={<Projects />} />
            <Route path="/join/:code?" element={<Join />} />
            <Route path="/app/new" element={<NewProject />} />
            <Route path="/app/p/:id" element={<Project />}>
              <Route index element={<Dashboard />} />
              <Route path="roadmap" element={<Roadmap />} />
              <Route path="chat" element={<Chat />} />
              <Route path="timeline" element={<Timeline />} />
              <Route path="calendar" element={<Calendar />} />
              <Route path="daily" element={<Daily />} />
              <Route path="tools" element={<Tools />} />
              <Route path="defense" element={<Defense />} />
              <Route path="chapters" element={<Chapters />} />
              <Route path="history" element={<History />} />
              <Route path="report" element={<Report />} />
              <Route path="team" element={<Team />} />
              <Route path="details" element={<Details />} />
            </Route>
            </Route>
            <Route path="/account" element={<Account />} />
            <Route path="/help" element={<Help />} />
            <Route element={<Private staff />}><Route path="/sections/:sid?" element={<Sections />} /><Route path="/sections/:sid/p/:pid" element={<Sections />} /></Route>
          </Route>
          {/* The admin console has its own layout and menu. */}
          <Route element={<Private admin />}>
            <Route path="/admin" element={<AdminShell />}>
              <Route index element={<AdminHome />} />
              <Route path="projects" element={<AdminProjects />} />
              <Route path="projects/:pid" element={<AdminProject />} />
              <Route path="sections/:sid?" element={<Sections />} />
              <Route path="sections/:sid/p/:pid" element={<Sections />} />
              <Route path="users" element={<AdminUsers />} />
              <Route path="reports" element={<AdminReports />} />
              <Route path="announcements" element={<AdminNews />} />
              <Route path="roadmaps" element={<AdminRoadmaps />} />
              <Route path="activity" element={<AdminActivity />} />
              <Route path="account" element={<Account />} />
              <Route path="*" element={<Navigate to="/admin" replace />} />
            </Route>
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <AskHost />
      <UpdateBar />
    </Suspense>
  );
}
