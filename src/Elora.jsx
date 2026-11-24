import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Send, Sparkles, X, Minimize2, Maximize2 } from 'lucide-react';

export default function Elora() {
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [mode, setMode] = useState(() => location.hash === '#elora-ai' ? 'compact' : 'closed');
  const dialog = useRef(null);
  const launcher = useRef(null);
  const thread = useRef(null);
  const lastTap = useRef(null);
  useEffect(() => {
    const resetGesture = event => {
      if (!lastTap.current?.target.contains(event.target)) lastTap.current = null;
    };
    document.addEventListener('pointerdown', resetGesture, true);
    return () => document.removeEventListener('pointerdown', resetGesture, true);
  }, []);
  useLayoutEffect(() => {
    const panel = dialog.current;
    if (panel.open) panel.close();
    if (mode === 'full') panel.showModal();
    if (mode === 'compact') panel.show();
    if (mode !== 'closed' && matchMedia('(pointer:fine)').matches)
      panel.querySelector('textarea')?.focus({preventScroll:true});
  }, [mode]);

  function close() {
    setMode('closed');
    launcher.current?.focus({preventScroll:true});
  }

  function onPointerClick(event) {
    if (event.detail === 0) return;
    const now = performance.now();
    if (lastTap.current?.target === event.currentTarget && now - lastTap.current.time < 450) {
      setMode('full');
      lastTap.current = null;
    } else lastTap.current = {target:event.currentTarget, time:now};
  }

  const controller = useRef(null);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => { if (mode !== 'closed') thread.current.scrollTop = thread.current.scrollHeight; }, [messages, mode]);

  async function send(event) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || controller.current) return;
    const turns = [...messages, {role:'user', text}];
    const context = turns.slice(-11).map(turn => ({...turn, text:turn.text.slice(0,8000)}));
    controller.current = new AbortController();
    setBusy(true); setError(''); setMessages(turns); setDraft('');
    try {
      const response = await fetch('/api/elora/chat', {method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({messages:context}), signal:controller.current.signal});
      const retryMessage = 'Elora couldn’t reply this time. Your question is ready to resend.';
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(typeof data?.detail === 'string' ? data.detail : retryMessage);
      }
      if (typeof data?.answer !== 'string' || !data.answer.trim()) throw new Error(retryMessage);
      setMessages([...turns, {role:'model', text:data.answer}]);
    } catch (err) {
      if (err.name !== 'AbortError') {
        setMessages(turns.slice(0,-1)); setDraft(text); setError(err instanceof TypeError ? 'Check your connection and send your question again.' : err.message);
      }
    } finally { controller.current = null; setBusy(false); }
  }

  return <>
    <button ref={launcher} className="elora-bubble" aria-label="Open Elora AI chat"
      aria-expanded={mode !== 'closed'} aria-controls="elora-chat"
      title="Open Elora AI · Double-click for full screen"
      onClick={event => { setMode(current => current === 'closed' ? 'compact' : current); onPointerClick(event); }}
      onKeyDown={e => { if (e.shiftKey && e.key === 'Enter') { e.preventDefault(); setMode('full'); } }}>
      <Sparkles aria-hidden="true"/>
    </button>
    <dialog ref={dialog} id="elora-chat" aria-labelledby="elora-title"
      className={`elora-chat elora-${mode}`}
      onCancel={e => { e.preventDefault(); close(); }}
      onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); close(); } }}>
      <header className="elora-head">
        <div onClick={onPointerClick}>
          <strong id="elora-title">Elora AI</strong><small>Health, food &amp; fitness</small>
        </div>
        {mode === 'compact' && <button aria-label="Expand chat" title="Expand chat" onClick={()=>setMode('full')}><Maximize2/></button>}
        {mode === 'full' && <button aria-label="Return to compact chat" onClick={() => setMode('compact')}><Minimize2/></button>}
        <button aria-label="Close chat" onClick={close}><X/></button>
      </header>
      <div ref={thread} className="elora-thread">
        {messages.length === 0 && <><h2>What’s on your mind?</h2>
          <div className="elora-prompts">{['How can I add protein to a vegetarian lunch?', 'How do I start a walking routine?', 'What can I eat before a workout?'].map(q =>
            <button key={q} onClick={() => {setDraft(q); dialog.current.querySelector('textarea').focus();}}>{q}</button>)}</div></>}
        <div role="log" aria-label="Conversation">{messages.map((m,i) =>
          <div className="elora-turn" key={i}><b>{m.role==='user'?'You':'Elora AI'}</b><p>{m.text}</p></div>)}</div>
        {busy && <p role="status">Elora is thinking…</p>}{error && <p role="alert">{error}</p>}
      </div>
      <form className="elora-compose" onSubmit={send}>
        <textarea id="elora-question" aria-label="Your question" rows="2" maxLength="4000" placeholder="Ask Elora a question…" value={draft} disabled={busy} onChange={e=>setDraft(e.target.value)} onKeyDown={e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter')e.currentTarget.form.requestSubmit();}}/>
        <button aria-label="Send message" disabled={busy||!draft.trim()}><Send size={18}/></button>
      </form>
    </dialog>
  </>;
}
