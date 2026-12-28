import { useEffect, useId, useState } from 'react';
import { Problem, useAction } from './ui.jsx';
import Avatar from './Avatar.jsx';

const when = (d) => new Date(d).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

// One task's comments. `load` and `send` come from the page, so the team and the adviser share this.
export default function Comments({ load, send, onSent, placeholder = 'Write a comment', disabledReason = '' }) {
  const [list, setList] = useState(null);
  const [failed, setFailed] = useState('');
  const [text, setText] = useState('');
  const id = useId();
  useEffect(() => { let live = true; load().then((r) => live && setList(r.comments)).catch((e) => live && setFailed(e.message)); return () => { live = false; }; }, []);
  const { run, busy, error } = useAction(async () => {
    const r = await send(text.trim());
    setList(r.comments);
    setText('');
    onSent?.(r);
  });
  return (
    <section className="comments" aria-label="Comments">
      <h3>Comments{list?.length ? ` (${list.length})` : ''}</h3>
      <Problem>{failed}</Problem>
      {list && list.length === 0 && <p className="hint">No comments yet.</p>}
      {list && list.length > 0 && <ol className="comment-list">{list.map((c) => (
        <li key={c._id} className={c.fromAdviser ? 'from-adviser' : c.mine ? 'mine' : ''}>
          <p className="comment-meta">{c.avatar !== undefined && <Avatar name={c.by} src={c.avatar} className="tiny" />}<b>{c.mine ? 'You' : c.by}</b>{c.fromAdviser && <span className="chip adviser">Adviser</span>}<time dateTime={c.at}>{when(c.at)}</time></p>
          <p className="keep">{c.text}</p>
        </li>))}</ol>}
      <form className="comment-form" onSubmit={(e) => { e.preventDefault(); if (text.trim().length >= 2 && !disabledReason) run(); }}>
        <label className="sr" htmlFor={id}>Your comment</label>
        <textarea id={id} rows="2" maxLength="1000" placeholder={placeholder} value={text} onChange={(e) => setText(e.target.value)} />
        <Problem>{disabledReason || error?.fields?.text || error?.message}</Problem>
        <button className="btn small" disabled={!!busy || text.trim().length < 2 || !!disabledReason}>{busy ? 'Sending…' : 'Send'}</button>
      </form>
    </section>
  );
}
