'use strict';
// The visual layer has no network calls, identifiers or customer data.
(() => {
 const header=document.querySelector('.header'),progress=document.querySelector('#readingProgress');
 let scheduled=false;
 function paintScroll(){scheduled=false;header?.classList.toggle('is-scrolled',scrollY>20);if(progress){const distance=document.documentElement.scrollHeight-innerHeight;progress.style.transform='scaleX('+(distance>0?Math.max(0,Math.min(1,scrollY/distance)):0)+')'}}
 addEventListener('scroll',()=>{if(!scheduled){scheduled=true;requestAnimationFrame(paintScroll)}},{passive:true});
 addEventListener('resize',paintScroll,{passive:true});paintScroll();
 function activeLinks(){for(const link of document.querySelectorAll('#mainNav a')){const url=new URL(link.href,location.origin);const active=url.pathname===location.pathname&&!url.hash;if(active)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current')}}
 document.addEventListener('mmk:ready',()=>{activeLinks();if(location.pathname==='/'&&'IntersectionObserver' in window){const observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){for(const link of document.querySelectorAll('#mainNav a')){if(new URL(link.href).hash==='#'+entry.target.id)link.setAttribute('aria-current','location');else link.removeAttribute('aria-current')}}},{rootMargin:'-20% 0px -60% 0px'});for(const id of ['collection','categories','studio']){const section=document.getElementById(id);if(section)observer.observe(section)}}});
 const reduce=()=>document.body.classList.contains('reduce-motion')||matchMedia('(prefers-reduced-motion: reduce)').matches;
 if(matchMedia('(hover:hover) and (pointer:fine)').matches){
  let point=null,queued=false,previous=null;
  document.addEventListener('pointermove',event=>{if(reduce())return;const target=event.target.closest('.hero-product,.category-card');if(!target){if(previous){previous.style.removeProperty('--glow-x');previous.style.removeProperty('--glow-y');previous=null}return}point={target,x:event.clientX,y:event.clientY};if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;if(!point||reduce())return;const {target,x,y}=point,rect=target.getBoundingClientRect();if(previous&&previous!==target){previous.style.removeProperty('--glow-x');previous.style.removeProperty('--glow-y')}target.style.setProperty('--glow-x',Math.max(0,Math.min(100,(x-rect.left)/rect.width*100))+'%');target.style.setProperty('--glow-y',Math.max(0,Math.min(100,(y-rect.top)/rect.height*100))+'%');previous=target})},{passive:true});
 }
})();
