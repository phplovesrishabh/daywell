import React,{useState} from 'react';
import {api,accountChanged,downloadLegacyMeals} from './api';

export default function DiaryAccess({signedIn=false}) {
  const [code,setCode]=useState('');
  const [issued,setIssued]=useState('');
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const legacy=localStorage.getItem('daywell-meals')!==null;
  async function act(task) {
    setBusy(true);setMessage('');
    try {await task();}
    catch(e){setMessage(e.status===401?'That recovery code was not recognized.':e.status===409?'Refresh to use the active diary.':'Could not complete this action. Please try again.');}
    finally{setBusy(false);}
  }
  if(!signedIn) return <main className="access-page"><section className="card access-card"><h1>Open your diary</h1>
    <p>Daywell stores your entries on its server. This browser stays signed in until you sign out. On a shared device, sign out in Preferences before handing it to someone else.</p>
    <p>Keep a recovery code from Preferences in your password manager before logging real meals. It opens your diary on another device or after clearing site data. Anyone with the code can access your diary.</p>
    <button className="add-food-btn" disabled={busy} onClick={()=>act(async()=>{await api('/session/new','POST');accountChanged();})}>Create a diary</button>
    <form onSubmit={e=>{e.preventDefault();act(async()=>{await api('/session/restore','POST',{code:code.trim()});accountChanged();});}}>
    <label>Recovery code<input type="password" autoComplete="off" required value={code} onChange={e=>setCode(e.target.value)}/></label>
    <button disabled={busy}>Recover diary</button></form>{message&&<p role="alert">{message}</p>}</section></main>;
  return <section className="card access-card"><h2>Diary access</h2><p>Save your recovery code privately. You’ll need it to return after signing out or losing this browser. Generating a code replaces any earlier one.</p>
    <button disabled={busy} onClick={()=>act(async()=>{setIssued((await api('/session/recovery','POST')).code);})}>Generate recovery code</button>
    {issued&&<label>Save this recovery code<input readOnly value={issued} onFocus={e=>e.target.select()}/></label>}
    {legacy&&<p>Signing out clears the old browser copy of your meals. <button onClick={downloadLegacyMeals}>Download original meals</button></p>}
    <button disabled={busy} onClick={()=>act(async()=>{
      const state=await api('/session/recovery-status');
      if(!state.available){setMessage('Generate and save a recovery code before signing out.');return;}
      await api('/session','DELETE');
      for(const key of ['daywell-meals','daywell-goal','daywell-diary'])localStorage.removeItem(key);
      accountChanged();
    })}>Sign out of this browser</button>{message&&<p role="status">{message}</p>}</section>;
}
