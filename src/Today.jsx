import React, {useState} from 'react';
import {ChartNoAxesColumn, Droplets, Pencil, Plus, Target} from 'lucide-react';
import PageTitle from './PageTitle';
import {mealGroups} from './FoodEditor';

const fmt = new Intl.NumberFormat('en-US', {maximumFractionDigits:1});
const targets = [['Protein',120],['Carbs',220],['Fat',65]];

export default function Today({daily, meals, goal, openGoal, openAdd, editFood, waterMl, drinkMl, setDrinkMl, updateWater, saving}) {
  const [filter,setFilter]=useState('All');
  const [waterForm,setWaterForm]=useState(false);
  const visible=filter==='All'?meals:meals.filter(m=>m.meal===filter);
  const sum=key=>meals.reduce((total,m)=>total+(m[key]??0),0);
  const eaten=sum('calories');
  const percent=Math.round(eaten/goal*100);

  return <section className="today-view">
    <PageTitle title="Today" context={daily}>
      <button className="today-action" onClick={()=>openAdd(filter==='All'?'':filter)}><Plus size={18}/> Add food</button></PageTitle>
    <div className="today-summary">
      <section className="today-tile today-balance">
        <h2><Target size={17}/> Calorie balance</h2>
        <div className="balance-body"><div><strong>{fmt.format(Math.max(0,goal-eaten))}</strong><p>kcal remaining</p></div>
          <div className="today-ring" style={{'--angle':Math.min(100,percent)+'%'}} aria-label={percent+'% of goal'}>{percent}%</div></div>
        <button className="balance-goal" onClick={openGoal} aria-label={'Edit daily calorie goal, '+goal+' kcal'}><span><b>{fmt.format(eaten)}</b> of {fmt.format(goal)} kcal eaten</span><Pencil size={14}/></button>
      </section>
      <section className="today-tile today-macros"><h2><ChartNoAxesColumn size={17}/> Macro breakdown</h2>
        {targets.map(([label,target])=>{const key=label.toLowerCase(), value=sum(key), recorded=meals.filter(m=>m[key]!=null).length;
          return <div className="today-macro" key={key}><div><span>{label}</span><span><b>{meals.length && !recorded?'Unrecorded':fmt.format(value)}</b> / {target} g{recorded>0&&recorded<meals.length?' · partial':''}</span></div>
            <div className={'today-track '+key}><i style={{width:Math.min(100,value/target*100)+'%'}}/></div></div>;})}
      </section>
    </div>
    <div className="today-lower">
      <section className="today-tile today-journal"><header><h2>Food diary</h2><small>{visible.length} food {visible.length===1?'entry':'entries'}</small></header>
        <div className="today-filters" role="group" aria-label="Filter food entries by meal">{['All',...mealGroups].map(m=><button key={m} aria-pressed={m===filter} onClick={()=>setFilter(m)}>{m}</button>)}</div>
        {visible.map(m=><button key={m.id} className="today-entry" aria-label={'Edit '+m.name} onClick={()=>editFood(m)}>
            <span className="entry-name"><b>{m.name}</b><small>{m.meal} · {m.time} · {m.servings!==1 && m.servings!=null?fmt.format(m.servings)+' × ':''}{m.detail||'1 serving'}</small></span>
            <span className="entry-kcal"><b>{fmt.format(m.calories)}</b> kcal</span><Pencil size={14}/></button>)}
        {!visible.length&&<p className="today-empty">No food entries{filter==='All'?' today':' for '+filter.toLowerCase()}. <button onClick={()=>openAdd(filter==='All'?'':filter)}>Add food</button></p>}
      </section>
      <section className="today-tile today-water"><header><h2>Hydration</h2><Droplets size={24}/></header>
        <div className="water-reading">{fmt.format(waterMl)} <small>ml today</small></div>
        <div className="today-glasses" aria-hidden="true">{Array.from({length:8},(_,i)=><i key={i} style={{'--fill':Math.max(0,Math.min(100,(waterMl/250-i)*100))+'%'}}/>)}</div>
        <p>1 glass = 250 ml</p>
        {!waterForm?<button className="water-trigger" onClick={()=>setWaterForm(true)}><Plus size={15}/> Log water</button>:
          <form onSubmit={e=>{e.preventDefault();updateWater(false);}}><label>Drink volume (ml)<input type="number" min="1" max="10000" step="1" required value={drinkMl} onChange={e=>setDrinkMl(e.target.value)}/></label><button className="water-trigger" disabled={saving}>Log water</button></form>}
        {waterMl>0&&<button className="water-undo" disabled={saving} onClick={()=>updateWater(true)}>Undo last drink</button>}
      </section>
    </div>
  </section>;
}
