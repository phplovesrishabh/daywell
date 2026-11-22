import React, {useEffect,useState} from 'react';
import PageTitle from './PageTitle';
import {api,localDate} from './api';

const metrics = {calories:['Calories','kcal'],protein:['Protein','g'],carbs:['Carbs','g'],fat:['Fat','g'],water:['Water','ml']};
const format = new Intl.NumberFormat(undefined,{maximumFractionDigits:1});

export default function Progress({goal,day}) {
  const [length,setLength]=useState(7);
  const [offset,setOffset]=useState(0);
  const [metric,setMetric]=useState('calories');
  const [result,setResult]=useState(null);
  const [failed,setFailed]=useState(false);
  const [retry,setRetry]=useState(0);
  const end=localDate(-offset);
  useEffect(()=>{
    let active=true;
    setResult(null);setFailed(false);
    api('/progress?day='+end+'&days='+(length*2)).then(data=>{if(active)setResult(data);})
      .catch(()=>{if(active)setFailed(true);});
    return ()=>{active=false;};
  },[end,length,retry,day]);
  const periods=Array.from({length:length*2},(_,i)=>{
    const date=localDate(i-length*2+1-offset);
    const meals=result?.meals.find(m=>m.day===date);
    const value=metric==='water'?result?.water.find(w=>w.day===date)?.ml:meals?.[metric];
    const partial=meals && meals[metric+'_count']<meals.entries;
    return {date,value,partial,entries:meals?.entries || 0};
  });
  const rows=periods.slice(length);
  const previous=periods.slice(0,length).filter(r=>r.value!=null);
  const previousAverage=previous.length?previous.reduce((sum,r)=>sum+r.value,0)/previous.length:null;
  const logged=rows.filter(r=>r.value!=null);
  const entries=rows.reduce((sum,r)=>sum+r.entries,0);
  const max=Math.max(1,metric==='calories'?goal:0,...logged.map(r=>r.value));
  const [label,unit]=metrics[metric];
  return <section className="workspace-page"><PageTitle title="Progress"/>
    <div className="library-tools"><label>Date range<select value={length} onChange={e=>{setLength(Number(e.target.value));setOffset(0);}}>{[7,14,30].map(n=><option key={n} value={n}>{n} days</option>)}</select></label>
    <label>Measure<select value={metric} onChange={e=>setMetric(e.target.value)}>{Object.entries(metrics).map(([id,[title]])=><option key={id} value={id}>{title}</option>)}</select></label>
    <button onClick={()=>setOffset(offset+length)}>Previous period</button><button disabled={!offset} onClick={()=>setOffset(Math.max(0,offset-length))}>Next period</button></div>
    <article className="card report"><h2>{label}</h2><p className="report-period">{rows[0].date} – {end}</p>
    {failed?<p role="alert">Couldn’t load progress. <button onClick={()=>setRetry(retry+1)}>Retry</button></p>:!result?<p role="status">Loading progress…</p>:<>
    <p>{metric==='water'
      ? logged.length ? logged.length+' water-logging '+(logged.length===1?'day':'days')+' · '+format.format(logged.reduce((sum,row)=>sum+row.value,0))+' ml' : 'No water logged in this period'
      : logged.length+' '+(logged.length===1?'day':'days')+' logged · '+entries+' food '+(entries===1?'entry':'entries')}</p>
    {rows.map(r=><div className="report-row" key={r.date}><span>{new Date(r.date+'T12:00').toLocaleDateString(undefined,{month:'short',day:'numeric'})}</span><progress value={r.value??0} max={max} aria-label={label+' on '+r.date}/><b>{r.value==null?(r.entries && metric!=='water'?'Unrecorded':'No entries'):format.format(r.value)+' '+unit+(r.partial?' (partial)':'')}</b></div>)}
    <div className="report-comparison"><p>Average per logged day · {logged.length?format.format(logged.reduce((n,r)=>n+r.value,0)/logged.length)+' '+unit:'—'}</p><p>Previous {length} days · {previousAverage==null?'No logged values':format.format(previousAverage)+' '+unit+' per logged day'}</p></div></>}</article></section>;
}
