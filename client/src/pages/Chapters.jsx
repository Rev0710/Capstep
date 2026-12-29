import { useOutletContext } from 'react-router-dom';
import ChapterList from '../components/Chapters.jsx';
import { Guide } from '../components/ui.jsx';

export default function Chapters() {
  const { project } = useOutletContext();
  return (
    <main className="page">
      <div className="head"><div><p className="eyebrow">Thesis manuscript</p><h1>Chapters</h1></div></div>
      <Guide id="chapters" why="Your adviser and panel see where each chapter stands, and every submitted version is kept."
        steps={[
          'Write each chapter in Google Docs or Drive and share it so your reviewer can open it.',
          'Paste the link and press Submit for review. Each submission is saved as a new version.',
          project.section ? 'Your instructor approves the chapter or asks for revisions with a note.' : 'The team leader approves the chapter or asks for revisions with a note.',
          'The leader can rename chapters, add more, and set a deadline for each one. Deadlines show on the Calendar.',
        ]} />
      <ChapterList base={`/projects/${project._id}/chapters`} />
    </main>
  );
}
