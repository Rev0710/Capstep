import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import './Landing.css';
import { useSession } from '../session.jsx';
import { Bar, Check, Circle, Logo, Ring, useTitle } from '../components/ui.jsx';

const steps = [
  ['Choose', 'Pick what you want to create and answer a few questions. Capstep prepares a roadmap that fits.'],
  ['Learn', 'See the languages and tools you need, why you need them and where to study each one.'],
  ['Track', 'Finish one task at a time, attach your proof and write down what you did each day.'],
  ['Report', 'Export a clean progress report for your panel before the pre-oral.'],
];

export default function Landing() {
  useTitle('');
  const { user, install } = useSession();
  const start = user ? (user.role === 'admin' ? '/admin' : '/app') : '/signup';
  // Sections rise in once as they scroll into view.
  const root = useRef(null);
  useEffect(() => {
    const items = root.current?.querySelectorAll('.reveal') || [];
    if (!('IntersectionObserver' in window)) { items.forEach((el) => el.classList.add('in')); return undefined; }
    const seen = new IntersectionObserver((entries) => entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); seen.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
    items.forEach((el) => seen.observe(el));
    return () => seen.disconnect();
  }, []);
  return (
    <div className="landing glassy" ref={root}>
      <div className="glass-blobs" aria-hidden="true"><i /><i /><i /></div>
      <header className="top">
        <Link to="/" aria-label="Capstep home"><Logo /></Link>
        <nav aria-label="Main">{user ? <Link to="/app">My projects</Link> : <><Link to="/login">Log in</Link><Link to="/signup" className="btn small">Sign up</Link></>}</nav>
      </header>
      <main>
        <section className="hero">
          <div>
            <h1>Your thesis project, one step at a time.</h1>
            <p>Capstep shows IT students what to build, what to study and how far they have gone, from the first idea to the defense.</p>
            <div className="row"><Link className="btn" to={start}>{user ? 'Open my projects' : 'Start my roadmap'}</Link>{install && <button className="btn line" onClick={install}>Install the app</button>}</div>
          </div>
          <div className="sample glass" aria-label="Example of a project dashboard">
            <p className="sample-tag">Example project</p>
            <div className="sample-top"><Ring percent={24} size={128} /><div><b>Clinic booking</b><p>Next: draw the database diagram</p></div></div>
            <ul>
              <li><Check /><span>Plan</span><b>15</b></li>
              <li className="now"><Circle /><span>Design</span><b>9 of 15</b></li>
              <li><Circle /><span>Build</span><b>0 of 40</b></li>
            </ul>
          </div>
        </section>
        <section className="band glass reveal">
          <h2>A guide, not a shortcut.</h2>
          <p>Capstep will not write your code or your chapters. It explains each step, checks your work and asks questions that help you think. You still do the work, and that is what makes the project yours.</p>
        </section>
        <section className="how reveal">
          <h2>How it works</h2>
          <ol>{steps.map(([t, d]) => <li key={t}><h3>{t}</h3><p>{d}</p></li>)}</ol>
        </section>
        <section className="panel-pitch reveal">
          <div>
            <h2>Ready when the panel asks, “What have you done so far?”</h2>
            <p>Your report shows the percentage and how it was computed, every finished task with its proof, your daily log and the work that remains.</p>
          </div>
          <div className="paper" aria-hidden="true">
            <div className="paper-head"><Logo size={22} /><b>24%</b></div>
            <p><b>Progress by phase</b></p>
            {[['Plan', 100], ['Design', 60], ['Build', 0]].map(([t, p]) => <div className="paper-row" key={t}><span>{t}</span><Bar percent={p} /><span>{p}%</span></div>)}
            <p><b>Finished work and proof</b></p>
            <p>Write the problem statement. Interviewed two clinic nurses about long queues.</p>
          </div>
        </section>
      </main>
      <footer className="reveal">
        <div><h2>Start with one small step today.</h2><Link className="btn" to={start}>{user ? 'Open my projects' : 'Create an account'}</Link></div>
        <p><Logo size={24} /> <Link to="/privacy">Privacy notice</Link></p>
      </footer>
    </div>
  );
}
