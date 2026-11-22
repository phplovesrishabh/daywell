import React, { useState } from 'react';
import { X } from 'lucide-react';

export const mealGroups = ['Breakfast', 'Lunch', 'Dinner', 'Snack'];
const nutrients = [['calories','Calories','kcal'],['protein','Protein','g'],['carbs','Carbs','g'],['fat','Fat','g']];

function clockValue(time) {
  if (/^\d{2}:\d{2}$/.test(time)) return time;
  const match = /^(\d+):(\d{2})\s*(AM|PM)$/i.exec(time || '');
  if (match) return String(Number(match[1]) % 12 + (match[3].toUpperCase()==='PM' ? 12 : 0)).padStart(2,'0') + ':' + match[2];
  return new Date().toTimeString().slice(0,5);
}

export default function FoodEditor({initial, results, query, setQuery, searchError, saving, onSave, onRemove, close}) {
  const dateLabel = new Date(initial.day+'T12:00').toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'});
  const [returning,setReturning]=useState(false);
  const editing = Boolean(initial.food?.id);
  const [food,setFood] = useState(initial.food || {});
  const [meal,setMeal] = useState(initial.meal || '');
  const [quantity,setQuantity] = useState(initial.food?.servings || 1);
  const [unit,setUnit] = useState('servings');
  const [time,setTime] = useState(()=>clockValue(initial.food?.time));
  const [searching,setSearching] = useState(!initial.food);
  const [name,setName] = useState(initial.food?.name || '');
  const [values,setValues] = useState(()=>Object.fromEntries(nutrients.map(([key])=>[
    key, initial.food?.[key] == null ? '' : initial.food[key] / (initial.food.servings || 1)
  ])));
  const grams = Number(/·\s*(\d+(?:\.\d+)?)g\s*$/.exec(food.detail || '')?.[1]);
  const servings = unit==='grams' ? quantity / grams : Number(quantity);
  const totals = Object.fromEntries(nutrients.map(([key])=>[key, values[key]==='' ? null : Number(values[key])*servings]));
  const invalid = key => values[key]!=='' && (!Number.isFinite(totals[key]) || Number(values[key])<0);
  const invalidPortion = !Number.isFinite(servings) || servings<=0;
  const invalidNutrition = nutrients.some(([key])=>invalid(key));
  function selectFood(item) {
    setReturning(false);
    setFood(item); setName(item.name || ''); setQuantity(1); setUnit('servings'); setSearching(false);
    setValues(Object.fromEntries(nutrients.map(([key])=>[key,item[key] ?? ''])));
  }
  function submit(e) {
    e.preventDefault();
    if (!name.trim() || !meal || invalidPortion || invalidNutrition || values.calories==='') return;
    onSave({...food, name:name.trim(), detail:food.detail || 'Custom entry', emoji:food.emoji || '🍽️',
      servings, time, ...totals}, meal);
  }
  return <div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget && !saving) close();}}>
    <section className="modal-card food-editor" role="dialog" aria-modal="true" aria-labelledby="dialog-title">
      <div className="modal-header"><h2 id="dialog-title">{editing?'Edit food entry':'Add food'} for {dateLabel}</h2>
        <button type="button" className="close-modal" aria-label="Close dialog" onClick={close}><X size={18}/></button></div>
      <form onSubmit={submit}>
        <label>Meal<select required value={meal} onChange={e=>setMeal(e.target.value)}><option value="">Choose a meal</option>{mealGroups.map(m=><option key={m}>{m}</option>)}</select></label>
        {searching ? <><label>Search foods<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Food name"/></label>
          <div className="search-results">{results.map(f=><button type="button" className="search-result" key={f.name} onClick={()=>selectFood(f)}><b>{f.name}</b><small>{f.detail} · {f.calories} kcal</small></button>)}</div>
          {searchError && <p role="status">Food search is unavailable.</p>}
          <button type="button" onClick={()=>returning?setSearching(false):selectFood({name:query.trim()})}>{returning?'Return to food draft':query.trim()?'Add “'+query.trim()+'” as a custom food':'Enter a custom food'}</button></> : <>
          <label>Food name<input required maxLength={256} value={name} onChange={e=>setName(e.target.value)}/></label>
          {food.detail && <p>One serving · {food.detail}</p>}
          <div className="entry-fields"><label>{unit==='grams'?'Weight (g)':'Serving count'}<input type="number" min="0.000001" step="any" required value={quantity} onChange={e=>setQuantity(e.target.value)}/></label>
          {grams>0 && <label>Portion unit<select value={unit} onChange={e=>{setQuantity(e.target.value==='grams'?servings*grams:servings);setUnit(e.target.value);}}><option value="servings">Servings</option><option value="grams">Grams</option></select></label>}
          <label>Time<input required type="time" value={time} onChange={e=>setTime(e.target.value)}/></label></div>
          <fieldset><legend>Nutrition per serving</legend><div className="entry-fields">{nutrients.map(([key,label,u])=><label key={key}>{label} ({u})<input aria-invalid={invalid(key)} required={key==='calories'} type="number" step="any" min="0" placeholder={key==='calories'?'':'Optional'} value={values[key]} onChange={e=>setValues({...values,[key]:e.target.value})}/>{invalid(key)&&<small>Enter zero or a positive number.</small>}</label>)}</div></fieldset>
          <div className="portion-preview" aria-live="polite"><b>For this portion</b><p>{invalidNutrition || invalidPortion?'Correct the highlighted values to see your portion.':nutrients.map(([key,label,u])=>label+' '+(totals[key]==null?'unrecorded':Number(totals[key].toFixed(2))+' '+u)).join(' · ')}</p></div>
          <div className="entry-actions">{editing?<button type="button" disabled={saving} onClick={()=>onRemove(food.id)}>Remove entry</button>:<button type="button" onClick={()=>{setReturning(true);setSearching(true);}}>Choose another food</button>}
          <button className="add-food-btn" disabled={saving || invalidNutrition || invalidPortion} type="submit">{editing?'Save changes':'Add food entry'} for {dateLabel}</button></div></>}
      </form>
    </section></div>;
}
