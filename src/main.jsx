import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Apple, BookOpen, Check, Home, Leaf, Minus, Plus, Settings2, TrendingUp, X } from 'lucide-react';
import './styles.css';
import './pages.css';
import './theme.css';
import Elora from './Elora';
import FoodEditor, {mealGroups} from './FoodEditor';
import Progress from './Progress';
import './diary.css';
import Today from './Today';
import MobileMenu from './MobileMenu';
import './today.css';
import './workspace.css';
import PageTitle from './PageTitle';
import DiaryAccess from './DiaryAccess';
import { api, diaryChanged, downloadLegacyMeals, LegacyMealsError, loadDiary, localDate } from './api';

const showMacro = n => n == null ? 'Unrecorded' : fmt(n)+' g';
const fmt = n => new Intl.NumberFormat('en-US').format(n);

function App() {
  const [history, setHistory] = useState([]);
  const [day, setDay] = useState(() => localDate());
  const [goal, setGoal] = useState(2000);
  const [draftGoal, setDraftGoal] = useState(2000);
  const [ready, setReady] = useState(false);
  const [diaryInitialized, setDiaryInitialized] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [skipLegacyMeals, setSkipLegacyMeals] = useState(false);
  const [saving, setSaving] = useState(false);
  const pendingMeals = useRef(new Map());
  const [foodError, setFoodError] = useState(false);
  const meals = history.filter(entry => entry.day === day);
  const [modal, setModal] = useState(null);
  const [query, setQuery] = useState('');
  const [foodResults, setFoodResults] = useState([]);
  const [editor, setEditor] = useState(null);

  const [notice, setNotice] = useState('');
  const pages = ['Today','Food diary','Progress','Food library','Preferences'];
  const route = () => pages.find(page => page.toLowerCase().replace(' ', '-') === location.hash.slice(1).split('?')[0]) || 'Today';
  const [selectedNav, selectPage] = useState(route);
  const setSelectedNav = page => { location.hash = page.toLowerCase().replace(' ', '-'); };
  const [waterMl, setWaterMl] = useState(0);
  const [drinkMl,setDrinkMl] = useState(250);
  useEffect(() => {
    const navigate = () => { selectPage(route()); setModal(null); window.scrollTo(0,0); };
    window.addEventListener('hashchange', navigate);
    return () => window.removeEventListener('hashchange', navigate);
  }, []);
  useEffect(() => {
    if (!modal) return;
    const dialog = document.querySelector('[role="dialog"]');
    const previous = document.activeElement;
    const controls = () => [...dialog.querySelectorAll('button:not(:disabled), input, select')];
    controls()[0]?.focus();
    const handleKey = event => {
      if (event.key === 'Escape') setModal(null);
      if (event.key !== 'Tab') return;
      const items = controls();
      if (event.shiftKey && document.activeElement === items[0]) { event.preventDefault(); items.at(-1)?.focus(); }
      if (!event.shiftKey && document.activeElement === items.at(-1)) { event.preventDefault(); items[0]?.focus(); }
    };
    document.addEventListener('keydown', handleKey);
    return () => { document.removeEventListener('keydown', handleKey); previous?.focus(); };
  }, [modal]);
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem('daywell-theme') === 'dark');

  useEffect(() => {
    const updateDay = () => setDay(localDate());
    window.addEventListener('focus', updateDay);
    const timer = setInterval(updateDay, 30000);
    return () => { window.removeEventListener('focus', updateDay); clearInterval(timer); };
  }, []);
  useEffect(() => {
    let active = true;
    setReady(false);
    setLoadError(false);
    loadDiary(day, [], skipLegacyMeals).then(data => {
      if (active) { setWaterMl(data.ml ?? (data.glasses || 0)*250); setHistory(data.meals); setGoal(data.goal); setReady(true); setDiaryInitialized(true); }
    }).catch(error => { if (active) setLoadError(error); });
    return () => { active = false; };
  }, [day, retry, skipLegacyMeals]);
  useEffect(()=>{
    let active=true, sequence=0;
    const refresh=async event=>{
      if (event.key==='daywell-account-event') { location.reload(); return; }
      if (event.key!=='daywell-data-event' || !ready) return;
      const ticket=++sequence;
      try {
        const data=await api('/diary?day='+day);
        if(active && ticket===sequence){setHistory(data.meals);setGoal(data.goal);setWaterMl(data.ml);}
      } catch(error){if(active && [401,409].includes(error.status)) location.reload();}
    };
    const restore=event=>{if(event.persisted) location.reload();};
    window.addEventListener('storage',refresh);
    window.addEventListener('pageshow',restore);
    return ()=>{active=false;window.removeEventListener('storage',refresh);window.removeEventListener('pageshow',restore);};
  },[day,ready]);
  useEffect(() => { localStorage.setItem('daywell-theme', darkMode ? 'dark' : 'light'); }, [darkMode]);
  useEffect(() => {
    const controller = new AbortController();
    setFoodError(false);
    fetch(`/api/foods?q=${encodeURIComponent(query)}`, { signal: controller.signal })
      .then(r => { if (!r.ok) throw new Error(); return r.json(); })
      .then(setFoodResults).catch(() => {
        if (!controller.signal.aborted) { setFoodResults([]); setFoodError(true); }
      });
    return () => controller.abort();
  }, [query]);

  const daily = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

  async function save(action) {
    if (!ready || saving) return;
    setSaving(true);
    try { await action(); diaryChanged(); }
    catch { setNotice('Could not save your change. Please try again.'); }
    finally { setSaving(false); }
  }
  function addFood(food, meal) {
    return save(async () => {
      const date = editor?.day || localDate();
      if (food.id) {
        const updated = await api('/meals/'+encodeURIComponent(food.id),'PUT',{...food,meal});
        setHistory(prev=>prev.map(row=>row.id===updated.id?updated:row));
        setModal(null); setNotice('Food entry updated.'); return;
      }
      const key = JSON.stringify([date, meal, food]);
      if (!pendingMeals.current.has(key)) {
        pendingMeals.current.set(key, {
          ...food, id: crypto.randomUUID(), meal
        });
      }
      const entry = await api('/meals?day=' + date, 'POST', pendingMeals.current.get(key));
      pendingMeals.current.delete(key);
      setHistory(prev => prev.some(item => item.id === entry.id) ? prev : [...prev, entry]);
      setModal(null); setQuery('');
      setNotice(`${food.name} added to ${meal.toLowerCase()}`);
    });
  }
  function removeFood(id) { return save(async () => {
    await api('/meals/' + encodeURIComponent(id), 'DELETE');
    setHistory(prev => prev.filter(entry => entry.id !== id)); setModal(null);
  }); }
  function openGoal() { if (!ready) return; setDraftGoal(goal); setModal('goal'); }
  function saveGoal() { return save(async () => {
    const result = await api('/goal', 'PUT', { goal: Number(draftGoal) });
    setGoal(result.goal); setModal(null); setNotice('Your daily goal has been updated.');
  }); }
  function openAdd(meal='', food=null, date=day) {
    setNotice(''); setEditor({meal,food,day:date}); setQuery(''); setModal('add');
  }
  function editFood(food) { openAdd(food.meal,food,food.day); }
  function updateWater(undo) {
    return save(async()=>{
      const result=await api('/water?day='+day, undo?'DELETE':'POST', undo?undefined:{ml:Number(drinkMl)});
      setWaterMl(result.ml);
    });
  }


  const shellClass = 'daywell-shell' + (darkMode ? ' theme-dark' : '');
  if(loadError?.status===401) return <div className={shellClass}><DiaryAccess/></div>;
  return <div className={'app-shell '+shellClass}>
    <MobileMenu pages={pages} selected={selectedNav} navigate={setSelectedNav}/>
    <aside className="sidebar">
      <a className="brand" href="#today"><span className="brand-mark"><Leaf size={19} strokeWidth={2.5}/></span><span>Daywell</span></a>
      
      <nav className="nav-list" aria-label="Main navigation">{[{name:'Today', icon:Home},{name:'Food diary',icon:BookOpen},{name:'Progress',icon:TrendingUp},{name:'Food library',icon:Apple}].map(({name,icon:Icon})=><button key={name} aria-label={name} title={name} aria-current={selectedNav===name?"page":undefined} onClick={()=>setSelectedNav(name)} className={`nav-item ${selectedNav===name?'active':''}`}><Icon size={18}/><span>{name}</span></button>)}</nav>
      <div className="sidebar-spacer"/>
      <button className="profile" aria-current={selectedNav==='Preferences'?'page':undefined} onClick={()=>setSelectedNav('Preferences')}><Settings2 size={20}/><span className="profile-copy"><b>Preferences</b></span></button>
    </aside>

    <main className="main-area" id="top">
      <div className="content-wrap">
        {!ready && <div role="status" className="card">{loadError instanceof LegacyMealsError ? <>
          <p>Daywell couldn’t import the meals saved in this browser. Your original data is still available.</p>
          <button onClick={downloadLegacyMeals}>Download original meals</button>
          <button onClick={()=>setSkipLegacyMeals(true)}>Continue with an empty diary</button>
        </> : loadError ? <>Could not load your diary. <button onClick={()=>setRetry(n=>n+1)}>Try again</button></> : 'Loading your diary…'}</div>}
        {ready && selectedNav==='Today' && <Today daily={daily} meals={meals} goal={goal}
          openGoal={openGoal} openAdd={openAdd} editFood={editFood} waterMl={waterMl} drinkMl={drinkMl}
          setDrinkMl={setDrinkMl} updateWater={updateWater} saving={saving}/>}
        {ready && selectedNav==='Food diary'&&<DiaryPage history={history} goal={goal} key={day} openAdd={openAdd} editFood={editFood} daily={daily}/>}
        {ready && selectedNav==='Progress'&&<Progress goal={goal} day={day}/>}
        {ready && selectedNav==='Food library' && <FoodLibrary openAdd={openAdd} saving={saving}/>}
        {ready && selectedNav==='Preferences' && <section className="workspace-page preferences-page"><PageTitle title="Preferences"/><div className="settings-grid"><DiaryAccess signedIn/><div className="card setting-row"><div><h2>Appearance</h2><p>{darkMode?'Dark':'Light'} mode is active.</p></div><button className="add-food-btn" onClick={()=>setDarkMode(v=>!v)}>Switch to {darkMode?'light':'dark'}</button></div><div className="card setting-row"><div><h2>Daily calorie goal</h2><p>{fmt(goal)} kcal per day</p></div><button className="add-food-btn" onClick={openGoal}>Edit goal</button></div></div></section>}
      </div>
    </main>
    {diaryInitialized && <Elora/>}

    {notice&&<div className="toast" role="status"><span className="toast-check"><Check size={15}/></span>{notice}<button aria-label="Dismiss message" onClick={()=>setNotice('')}><X size={15}/></button></div>}
    {modal==='add' && <FoodEditor initial={editor} results={foodResults} query={query} setQuery={setQuery} searchError={foodError} saving={saving} onSave={addFood} onRemove={removeFood} close={()=>setModal(null)}/>}
    {modal==='goal'&&<div className="modal-backdrop" onMouseDown={e=>e.target===e.currentTarget&&setModal(null)}><section role="dialog" aria-modal="true" aria-labelledby="dialog-title" className="modal-card goal-modal"><div className="modal-header"><div><h2 id="dialog-title">Daily calorie goal</h2></div><button aria-label="Close dialog" className="close-modal" onClick={()=>setModal(null)}><X size={19}/></button></div><p className="goal-description">This target sets the calorie balance on Today.</p><div className="goal-stepper"><button aria-label="Decrease goal" onClick={()=>setDraftGoal(Math.max(1,Number(draftGoal)-50))}><Minus size={17}/></button><div><label>Calories per day<input aria-label="Daily calorie target" type="number" min="1" max="2147483647" step="1" value={draftGoal} onChange={e=>setDraftGoal(e.target.value)}/></label></div><button aria-label="Increase goal" onClick={()=>setDraftGoal(Number(draftGoal)+50)}><Plus size={17}/></button></div><button className="save-goal" disabled={saving || !Number.isInteger(Number(draftGoal)) || Number(draftGoal)<1 || Number(draftGoal)>2147483647} onClick={saveGoal}><Check size={16}/> Save goal</button></section></div>}
  </div>
}

function DiaryPage({ history, goal, openAdd, editFood, daily }) {
  const dates = Array.from({length: 7}, (_, i) => localDate(i - 6));
  const dayLabel = value => new Date(value + 'T12:00:00').toLocaleDateString('en-US', {weekday: 'short', month: 'short', day: 'numeric'});
  const samples = dates.map(date => history.filter(m => m.day === date).reduce((sum, m) => sum + m.calories, 0));
  const selectedIndex = () => dates.indexOf(new URLSearchParams(location.hash.split('?')[1]).get('date'));
  const [day,setDay] = useState(()=>selectedIndex()<0?6:selectedIndex());
  const strip = useRef(null);
  useEffect(()=>{
    const follow = ()=>setDay(selectedIndex()<0?6:selectedIndex());
    window.addEventListener('hashchange',follow);
    return ()=>window.removeEventListener('hashchange',follow);
  },[]);
  useEffect(()=>{
    const container=strip.current;
    const active=container.children[day];
    const reveal=()=>{container.scrollLeft += active.getBoundingClientRect().left - container.getBoundingClientRect().left
      - (container.clientWidth-active.offsetWidth)/2;};
    reveal();
    const observer=new ResizeObserver(reveal);
    observer.observe(container);
    return ()=>observer.disconnect();
  },[day]);
  const today = day === 6;
  const rows = history.filter(m => m.day === dates[day]);
  const total = samples[day];
  const loggedDays = dates.filter(date => history.some(entry => entry.day === date)).length;
  const groups = new Set(rows.map(row => row.meal)).size;
  const addForDay = () => openAdd('',null,dates[day]);
  return <section className="workspace-page">
    <PageTitle title="Food diary" context={dayLabel(dates[day])}>
      <button className="today-action" onClick={addForDay}><Plus size={17}/> Add food</button>
    </PageTitle>
    <div className="journal-layout">
      <article className="today-tile journal-sheet">
        <h2>Last 7 days</h2>
        <div className="week-strip" ref={strip}>{dates.map((date,i)=>
          <button key={date} className="date-tab" aria-pressed={day===i} aria-label={dayLabel(date)+', '+(history.some(m=>m.day===date)?fmt(samples[i])+' kcal':'No entries')}
            onClick={()=>{setDay(i);location.hash='food-diary?date='+date;}}>
            <span>{dayLabel(date).split(',')[0]}</span><b>{Number(date.slice(-2))}</b>
            <small>{history.some(m=>m.day===date)?fmt(samples[i])+' kcal':'No entries'}</small>
          </button>)}</div>
        <div className="journal-day"><h2>{today?daily:dayLabel(dates[day])}</h2>
          <p>{rows.length} food {rows.length===1?'entry':'entries'} · {groups} meal {groups===1?'group':'groups'}</p></div>
        {rows.map(food=><button className="today-entry" key={food.id} onClick={()=>editFood(food)} aria-label={'Edit '+food.name}>
          <span className="entry-name"><b>{food.name}</b><small>{food.meal} · {food.time||'Just now'}</small>
            <small>{showMacro(food.protein)} protein · {showMacro(food.carbs)} carbs</small></span>
          <span className="entry-kcal"><b>{fmt(food.calories)}</b> kcal</span><span className="edit-label">Edit</span>
        </button>)}
        {!rows.length && <p className="today-empty">No meals logged for this day. <button onClick={addForDay}>Log a meal</button></p>}
      </article>
      <aside className="journal-aside">
        <section className="today-tile journal-total"><h2>Day total</h2>
          <strong>{fmt(total)} <small>kcal</small></strong><p>{Math.round(total/goal*100)}% of your {fmt(goal)} kcal goal</p></section>
        <section className="today-tile journal-week"><h2>Weekly activity</h2>
          <p>Meals logged on <b>{loggedDays} of 7 days</b></p>
          <div className="activity-week" aria-hidden="true">{dates.map((date,i)=><div key={date}>
            <i className={history.some(m=>m.day===date)?'logged':''}/><span>{dayLabel(date)[0]}</span></div>)}</div>
        </section>
      </aside>
    </div>
  </section>;
}

function FoodLibrary({openAdd,saving}) {
  const [foods,setFoods]=useState([]);
  const [query,setQuery]=useState('');
  const [meal,setMeal]=useState('Snack');
  const [status,setStatus]=useState('Loading foods…');
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    let active=true;
    api('/foods').then(items=>{if(active){setFoods(items);setStatus('');}}).catch(()=>{if(active)setStatus('Food library unavailable.');});
    return ()=>{active=false;};
  },[retry]);
  const visible=foods.filter(f=>(f.name+' '+f.detail).toLowerCase().includes(query.trim().toLowerCase()));
  return <section className="workspace-page catalog-page"><PageTitle title="Food library"/><div className="library-tools"><label>Search foods<input placeholder="Food or serving" type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label><label>Add to meal<select value={meal} onChange={e=>setMeal(e.target.value)}>{mealGroups.map(m=><option key={m}>{m}</option>)}</select></label></div>{status && <p role="status">{status} {status.includes('unavailable')&&<button onClick={()=>setRetry(n=>n+1)}>Retry</button>}</p>}{!status&&!visible.length&&<p>No matching foods. <button onClick={()=>openAdd(meal,{name:query.trim()})}>Add “{query.trim()}” as a custom food</button></p>}<div className="library-grid">{visible.map(f=><article className="card food-tile" key={f.name}><h2>{f.name}</h2><p>{f.detail}</p><p className="tile-nutrition"><b>{fmt(f.calories)}</b> kcal · {showMacro(f.protein)} protein</p><button disabled={saving} className="add-food-btn" aria-label={`Add ${f.name} to ${meal.toLowerCase()}`} onClick={()=>openAdd(meal,f)}>Add to {meal.toLowerCase()}</button></article>)}</div></section>;
}

createRoot(document.getElementById('root')).render(<React.StrictMode><App/></React.StrictMode>);
