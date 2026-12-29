import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import './Chat.css';
import { Link, useOutletContext } from 'react-router-dom';
import { api, shrinkImage } from '../api.js';
import Avatar from '../components/Avatar.jsx';
import { ask, Loading, Problem, useAction } from '../components/ui.jsx';
import { setUnread } from '../chatUnread.js';

const CHECK_EVERY = 4000; // ms between checks for new messages while the chat is open
const EDIT_MINUTES = 15; // the server uses the same limit
const dayOf = (d) => new Date(d).toLocaleDateString('en-CA');
const dayLabel = (d) => {
  const day = dayOf(d);
  const today = dayOf(new Date());
  const yesterday = dayOf(Date.now() - 86_400_000);
  return day === today ? 'Today' : day === yesterday ? 'Yesterday' : new Date(d).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
};
const time = (d) => new Date(d).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const isTemp = (m) => String(m.id).startsWith('tmp-');
const canEdit = (m) => m.mine && !isTemp(m) && !m.image && Date.now() - new Date(m.at) < EDIT_MINUTES * 60_000;
const names = (list) => (list.length <= 2 ? list.join(' and ') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);

// Makes web addresses in a message clickable.
function Linked({ text }) {
  return text.split(/(https?:\/\/[^\s<]+)/g).map((part, i) => (i % 2 ? <a key={i} href={part} target="_blank" rel="noreferrer noopener">{part}</a> : part));
}

// Sending → Sent → Delivered → Seen, for your own messages. Message ids grow with time, so comparing them tells which came first.
function statusOf(m, receipts) {
  if (m.failed) return { kind: 'failed', label: 'Not sent' };
  if (isTemp(m)) return { kind: 'sending', label: 'Sending' };
  const id = String(m.id);
  const seen = receipts.filter((r) => r.seen && String(r.seen) >= id).map((r) => r.name);
  if (seen.length) return { kind: 'seen', label: receipts.length > 1 ? (seen.length < receipts.length ? `Seen by ${names(seen)}` : 'Seen by everyone') : 'Seen' };
  if (receipts.some((r) => r.delivered && String(r.delivered) >= id)) return { kind: 'delivered', label: 'Delivered' };
  return { kind: 'sent', label: 'Sent' };
}
function StatusMark({ status }) {
  const two = status.kind === 'delivered' || status.kind === 'seen';
  return (
    <span className={`msg-status ${status.kind}`} title={status.label}>
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {status.kind === 'sending' ? <><circle cx="12" cy="12" r="8" /><path d="M12 8v4l3 2" /></> : two ? <><path d="M18 6 7 17l-5-5" /><path d="m22 10-7.5 7.5L13 16" /></> : <path d="M20 6 9 17l-5-5" />}
      </svg>
      <span className="sr">{status.label}</span>
    </span>
  );
}

// Team chat: only the leader and members see it. New messages, edits and deletes are checked every few seconds while it is open.
export default function Chat() {
  const { project } = useOutletContext();
  const base = `/projects/${project._id}/chat`;
  const [messages, setMessages] = useState(null);
  const [receipts, setReceipts] = useState([]);
  const [more, setMore] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [text, setText] = useState('');
  const [task, setTask] = useState('');
  const [linking, setLinking] = useState(false);
  const [editing, setEditing] = useState(null); // { id, text }
  const [, tick] = useState(0); // redraws so Edit disappears after 15 minutes
  const list = useRef(null);
  const stick = useRef(true); // follow new messages while the reader is at the bottom
  const keep = useRef(null); // keeps the place when older messages load above
  const since = useRef(''); // server time of the last check, to catch edits and deletes after it
  const file = useRef(null);
  const tempCount = useRef(0);
  const leader = project.me.role === 'owner';
  const real = messages?.filter((m) => !isTemp(m)) || [];
  const lastId = real.length ? real.at(-1).id : '';

  // Adds or updates messages. Messages still sending stay at the bottom.
  const merge = useCallback((fresh, { remove = [] } = {}) => setMessages((old) => {
    const gone = new Set(remove.map(String));
    const byId = new Map(fresh.map((m) => [String(m.id), m]));
    const kept = (old || []).filter((m) => !gone.has(String(m.id))).map((m) => (byId.has(String(m.id)) ? { ...m, ...byId.get(String(m.id)) } : m));
    const have = new Set(kept.map((m) => String(m.id)));
    const added = fresh.filter((m) => !have.has(String(m.id)) && !gone.has(String(m.id)));
    return [...kept.filter((m) => !isTemp(m)), ...added, ...kept.filter(isTemp)];
  }), []);

  const load = useCallback(() => {
    setLoadError('');
    api.get(base).then((r) => {
      setMessages(r.messages); setMore(r.more); setReceipts(r.receipts || []); since.current = r.now;
      setUnread(project._id, 0);
    }).catch((e) => setLoadError(e.message));
  }, [base, project._id]);
  useEffect(load, [load]);

  // The regular check, only while this tab is visible.
  const loaded = messages !== null;
  useEffect(() => {
    if (!loaded) return undefined;
    const timer = setInterval(() => {
      tick((n) => n + 1);
      if (document.visibilityState !== 'visible') return;
      const q = lastId ? `?after=${lastId}&since=${encodeURIComponent(since.current)}` : '';
      api.get(base + q).then((r) => {
        since.current = r.now;
        setReceipts(r.receipts || []);
        if (r.messages.length || r.changed?.length || r.deleted?.length) merge([...(r.changed || []), ...r.messages], { remove: r.deleted || [] });
        setUnread(project._id, 0);
      }).catch(() => {});
    }, CHECK_EVERY);
    return () => clearInterval(timer);
  }, [base, lastId, loaded, merge, project._id]);

  // Scroll: stay at the bottom for new messages; keep the place when older ones load.
  useLayoutEffect(() => {
    const box = list.current;
    if (!box) return;
    if (keep.current != null) { box.scrollTop = box.scrollHeight - keep.current; keep.current = null; }
    else if (stick.current) box.scrollTop = box.scrollHeight;
  }, [messages]);
  const onScroll = () => { const box = list.current; stick.current = box.scrollHeight - box.scrollTop - box.clientHeight < 80; };

  // Sending shows the message at once with a clock, then a check when saved, or "Not sent" with Retry.
  const deliver = async (temp) => {
    try {
      const r = temp.blob ? await api.post(`${base}/images`, temp.blob) : await api.post(base, { text: temp.text, ...(temp.taskId ? { task: temp.taskId } : {}) });
      if (temp.image) URL.revokeObjectURL(temp.image);
      setMessages((old) => old.filter((m) => m.id !== temp.id));
      merge([r.message]);
    } catch (e) {
      setMessages((old) => old.map((m) => (m.id === temp.id ? { ...m, failed: e.message || 'Could not send.' } : m)));
    }
  };
  const queue = (extra) => {
    const temp = { id: `tmp-${++tempCount.current}`, at: new Date().toISOString(), mine: true, by: 'You', text: '', task: null, image: '', ...extra };
    stick.current = true;
    setMessages((old) => [...(old || []), temp]);
    deliver(temp);
  };
  const retry = (m) => { setMessages((old) => old.map((x) => (x.id === m.id ? { ...x, failed: '' } : x))); deliver({ ...m, failed: '' }); };
  const discard = (m) => { if (m.image) URL.revokeObjectURL(m.image); setMessages((old) => old.filter((x) => x.id !== m.id)); };

  const send = (e) => {
    e.preventDefault();
    const body = text.trim();
    if (!body && !task) return;
    const t = project.tasks.find((x) => String(x._id) === task);
    queue({ text: body, taskId: task, task: t ? { id: t._id, title: t.title } : null });
    setText(''); setTask(''); setLinking(false);
  };
  const onKey = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) send(e); };

  const { run, busy, error, setError } = useAction(async (what, arg) => {
    if (what === 'older') {
      const r = await api.get(`${base}?before=${real[0].id}`);
      keep.current = list.current.scrollHeight - list.current.scrollTop;
      setMessages((old) => [...r.messages, ...old]);
      setMore(r.more);
    }
    if (what === 'picture') {
      const blob = await shrinkImage(arg);
      queue({ blob, image: URL.createObjectURL(blob) });
    }
    if (what === 'delete') {
      await api.del(`${base}/${arg.id}`).catch((e) => { if (e.status !== 404) throw e; });
      merge([], { remove: [arg.id] });
    }
    if (what === 'edit') {
      const r = await api.patch(`${base}/${editing.id}`, { text: editing.text });
      merge([r.message]);
      setEditing(null);
    }
  });
  const pick = (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) run('picture', f); };
  const startEdit = (m) => { setError(null); setEditing({ id: m.id, text: m.text }); };
  const stopEdit = () => { setEditing(null); setError(null); };
  const editKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); stopEdit(); }
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); run('edit'); }
  };

  return (
    <main className="page chat-page">
      <div className="head"><div><p className="eyebrow">{project.people.length} {project.people.length === 1 ? 'person' : 'people'} in this chat</p><h1>Team chat</h1></div>
        <ul className="chat-people" aria-label="People in this chat">{project.people.map((p) => <li key={p.id} title={p.name}><Avatar name={p.name} src={p.avatar} className="tiny" /></li>)}</ul>
      </div>
      {project.people.length === 1 && <p className="tip">Only you are here for now. <Link to="../team">Invite teammates</Link> to talk with them. Advisers and instructors never see this chat.</p>}

      <section className="panel chat-box" aria-label="Messages">
        <div className="chat-list" ref={list} onScroll={onScroll} role="log" aria-live="polite" aria-relevant="additions">
          {loadError && <Problem onRetry={load}>{loadError}</Problem>}
          {!messages && !loadError && <Loading />}
          {more && <button className="link chat-older" disabled={!!busy} onClick={() => run('older')}>{busy === 'older' ? 'Loading…' : 'Show older messages'}</button>}
          {messages?.length === 0 && <div className="chat-empty"><b>No messages yet.</b><p className="hint">Say hello, share a screenshot, or link a task to ask about it.</p></div>}
          {messages?.map((m, i) => {
            const prev = messages[i - 1];
            const newDay = !prev || dayOf(prev.at) !== dayOf(m.at);
            const joined = !newDay && prev && (m.mine ? prev.mine : String(prev.authorId) === String(m.authorId)) && new Date(m.at) - new Date(prev.at) < 5 * 60_000;
            const status = m.mine ? statusOf(m, receipts) : null;
            const isEditing = editing?.id === m.id;
            return (
              <Fragment key={m.id}>
                {newDay && <p className="chat-day"><span>{dayLabel(m.at)}</span></p>}
                <div className={`msg${m.mine ? ' mine' : ''}${joined ? ' joined' : ''}${isTemp(m) ? ' pending' : ''}${m.failed ? ' failed' : ''}${isEditing ? ' editing' : ''}`}>
                  {!m.mine && (joined ? <span className="msg-gap" /> : <Avatar name={m.by} src={m.avatar} className="tiny" />)}
                  <div className="msg-body">
                    {!joined && <p className="msg-meta">{!m.mine && <b>{m.by}</b>}<time dateTime={m.at}>{time(m.at)}</time></p>}
                    {isEditing ? (
                      <form className="msg-edit" onSubmit={(e) => { e.preventDefault(); run('edit'); }}>
                        <textarea aria-label="Edit message" maxLength="2000" rows="2" autoFocus value={editing.text} onChange={(e) => setEditing({ ...editing, text: e.target.value })} onKeyDown={editKey} />
                        <Problem>{error?.message}</Problem>
                        <div className="row"><button type="button" className="link" onClick={stopEdit}>Cancel</button><button className="btn small" disabled={!!busy}>{busy === 'edit' ? 'Saving…' : 'Save'}</button></div>
                      </form>
                    ) : m.text && <p className="bubble keep"><Linked text={m.text} /></p>}
                    {m.task && <Link className="msg-task" to={`../roadmap?task=${m.task.id}`}><span aria-hidden="true">↗</span> {m.task.title}</Link>}
                    {m.image && <a className="msg-image" href={isTemp(m) ? undefined : m.image} target="_blank" rel="noreferrer"><img src={m.image} alt={`Picture from ${m.by}`} loading="lazy" /></a>}
                    {m.failed ? (
                      <p className="msg-failed" role="alert">Not sent. <button type="button" className="link" onClick={() => retry(m)}>Retry</button> · <button type="button" className="link" onClick={() => discard(m)}>Remove</button></p>
                    ) : !isEditing && (
                      <p className="msg-foot">
                        {m.editedAt && <span className="msg-edited" title={`Edited ${time(m.editedAt)}`}>edited</span>}
                        {canEdit(m) && <button className="link msg-action" disabled={!!busy} onClick={() => startEdit(m)}>Edit</button>}
                        {!isTemp(m) && (m.mine || leader) && <button className="link msg-action" disabled={!!busy} onClick={() => ask(m.mine ? 'Delete your message for everyone? Your team will no longer see it.' : `Delete this message from ${m.by} for everyone? Your team will no longer see it.`, { yes: 'Delete', danger: true }).then((ok) => ok && run('delete', m))}>Delete</button>}
                        {status && <StatusMark status={status} />}
                      </p>
                    )}
                  </div>
                </div>
              </Fragment>
            );
          })}
        </div>

        <form className="chat-compose" onSubmit={send}>
          <Problem>{!editing && error?.message}</Problem>
          {linking && <div className="chat-task">
            <label htmlFor="chat-task">Link a task</label>
            <select id="chat-task" value={task} onChange={(e) => setTask(e.target.value)}>
              <option value="">Choose a task…</option>
              {project.tasks.map((t) => <option key={t._id} value={t._id}>{t.title}</option>)}
            </select>
            <button type="button" className="link" onClick={() => { setTask(''); setLinking(false); }}>Cancel</button>
          </div>}
          <div className="chat-row">
            <button type="button" className="chat-tool" aria-label="Send a picture" title="Send a picture" disabled={busy === 'picture'} onClick={() => file.current.click()}>
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="10" r="2" /><path d="M21 16l-5-5-9 8" /></svg>
            </button>
            <input ref={file} className="sr" type="file" accept="image/*" tabIndex="-1" aria-hidden="true" onChange={pick} />
            <button type="button" className={`chat-tool${linking ? ' on' : ''}`} aria-label="Link a task" aria-pressed={linking} title="Link a task" onClick={() => setLinking(!linking)}>
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1" /></svg>
            </button>
            <textarea aria-label="Message" rows="1" maxLength="2000" placeholder="Write a message…" value={text} onChange={(e) => { setText(e.target.value); if (error && !editing) setError(null); }} onKeyDown={onKey} />
            <button className="btn" disabled={!text.trim() && !task}>Send</button>
          </div>
          <p className="hint chat-hint">Enter sends, Shift + Enter adds a new line. You can edit a message for {EDIT_MINUTES} minutes. Only your team sees this chat.</p>
        </form>
      </section>
    </main>
  );
}
