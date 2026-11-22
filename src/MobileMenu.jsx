import React,{useEffect,useRef,useState} from 'react';
import {Menu,Sprout} from 'lucide-react';

export default function MobileMenu({pages,selected,navigate}) {
  const [open,setOpen]=useState(false);
  const bar=useRef(null),trigger=useRef(null);
  useEffect(()=>{
    if(!open)return;
    function outside(e){if(!bar.current.contains(e.target))setOpen(false);}
    function escape(e){if(e.key==='Escape'){setOpen(false);trigger.current.focus();}}
    document.addEventListener('pointerdown',outside);document.addEventListener('focusin',outside);
    document.addEventListener('keydown',escape);
    return ()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('focusin',outside);document.removeEventListener('keydown',escape);};
  },[open]);
  return <div className="mobile-menu-bar" ref={bar}><a href="#today" aria-label="Daywell home" onClick={()=>setOpen(false)}><Sprout size={20}/>Daywell</a>
    <button ref={trigger} aria-expanded={open} aria-controls="daywell-mobile-links" onClick={()=>setOpen(!open)}><Menu size={18}/> Menu</button>
    <nav hidden={!open} id="daywell-mobile-links" aria-label="Main navigation">{pages.map(page=><button key={page} aria-current={selected===page?'page':undefined}
      onClick={()=>{navigate(page);setOpen(false);trigger.current.focus();}}>{page}</button>)}</nav>
  </div>;
}
