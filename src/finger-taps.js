// A palm resting on the tablet is the browser's first finger, and Android Chrome sends no click for any other one, so the
// finger that then taps a button did nothing (2027-01 hand fix, after 11's finger-taps.js). Such a tap is passed on here as
// one click on what was first pressed. detail:1 keeps the "already done on pointerdown" checks working.
const SLIP=14,TAP_MS=1000,TAPS='button,a[href],summary,label,[role="button"],.life-basket';
// While another finger carries a card, a second finger must not redraw the screen under it.
const CARRYING='.instrument-drag-ghost,.cargo-load-ghost,.life-ghost';
export function bindFingerTaps(win){
 const downs=new Map();let passedAt=-Infinity;
 win.addEventListener('pointerdown',e=>{
  passedAt=-Infinity;downs.delete(e.pointerId);
  const button=e.target.closest?.(TAPS);
  // Chrome also drops the primary click if the palm lands just AFTER the prediction.
  // Keep a single finger native unless a background touch joins it in the same dialog.
  const waitForPalm=e.isPrimary===true && e.pointerType==='touch' && button?.matches('.mission-card [data-plan]')
    ? button.closest('.story-layer') : null;
  if(e.isPrimary===false && e.pointerType==='touch' && !button){
   const layer=e.target.closest?.('.story-layer');
   if(layer)for(const d of downs.values())if(d.waitForPalm===layer)d.waitForPalm=null;
  }
  if(waitForPalm || (e.isPrimary===false && button)){
   downs.set(e.pointerId,{target:e.target,x:e.clientX,y:e.clientY,at:e.timeStamp,far:0,waitForPalm});
  }
 },true);
 win.addEventListener('pointermove',e=>{const d=downs.get(e.pointerId);if(d)d.far=Math.max(d.far,Math.hypot(e.clientX-d.x,e.clientY-d.y));},{capture:true,passive:true});
 win.addEventListener('pointercancel',e=>downs.delete(e.pointerId),true);
 win.addEventListener('pointerup',e=>{
  const d=downs.get(e.pointerId);downs.delete(e.pointerId);
  if(!d||d.waitForPalm||d.far>SLIP||e.timeStamp-d.at>TAP_MS||!d.target.isConnected||d.target.closest(':disabled')||win.document.querySelector(CARRYING))return;
  passedAt=e.timeStamp;
  d.target.dispatchEvent(new win.MouseEvent('click',{bubbles:true,cancelable:true,composed:true,view:win,detail:1,clientX:d.x,clientY:d.y}));
 });
 // A browser that does send its own click for that finger must not make it count twice.
 win.addEventListener('click',e=>{
  if(!e.isTrusted||e.detail===0||e.timeStamp-passedAt>500)return;
  passedAt=-Infinity;e.preventDefault();e.stopImmediatePropagation();
 },true);
}
