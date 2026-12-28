import { useState } from 'react';
import { api } from '../api.js';
import { Field, Problem, useAction } from './ui.jsx';

export default function AskGuide({ project, task }) {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const { run, busy, error } = useAction(async () => { setAnswer(''); setAnswer((await api.post(`/projects/${project._id}/ask`, { question, task })).answer); });
  if (!project.ai) return <p className="hint">The AI guide is not turned on yet. You can still finish tasks and export your report.</p>;
  return (
    <form className="ask" onSubmit={(e) => { e.preventDefault(); run(); }}>
      <Field label="Ask the AI guide" area rows="2" maxLength="800" value={question} onChange={(e) => setQuestion(e.target.value)} hint="It gives hints and topics to study. It will not do the work for you." />
      <Problem>{error?.message}</Problem>
      <button className="btn line" disabled={!!busy || question.trim().length < 5}>{busy ? 'Thinking…' : 'Ask for a hint'}</button>
      <div aria-live="polite">{answer && <div className="ai"><b>AI guide</b><p>{answer}</p><p className="fine">AI can be wrong. Check important advice in the official docs or with your adviser.</p></div>}</div>
    </form>
  );
}
