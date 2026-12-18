export type ShirtScreen = {
  color:string; tolerance:number; lpi:number; angle:number
  pixelGrid?:boolean; restoreInk?:number; minimumDot?:number; cleanBackground?:boolean
}
export const DEFAULT_SHIRT_SCREEN:ShirtScreen = {
  color:'#000000',tolerance:Math.round(255*.08),lpi:35,angle:22.5,
  pixelGrid:true,restoreInk:50,minimumDot:3,cleanBackground:true,
}

export function screenGeometry(settings:ShirtScreen,ppi:number) {
  const rad=settings.angle*Math.PI/180
  if(settings.pixelGrid) {
    const pitch=ppi/settings.lpi
    const x=Math.round(Math.cos(rad)*pitch),y=Math.round(Math.sin(rad)*pitch)
    const square=x*x+y*y
    if(square>0) return {c:x/square,s:y/square,lpi:ppi/Math.sqrt(square),angle:Math.atan2(y,x)*180/Math.PI}
  }
  return {c:Math.cos(rad)*settings.lpi/ppi,s:Math.sin(rad)*settings.lpi/ppi,lpi:settings.lpi,angle:settings.angle}
}

// Area of a circle inside one square screen cell. Subtract the four
// circular segments outside the cell when neighbouring round dots touch.
// Tabulation avoids transcendental functions on every pixel of an A3.
const areas=Float32Array.from({length:4097},(_,i)=>{
  const r2=i/8192
  const outside=r2>.25 ? 4*(r2*Math.acos(.5/Math.sqrt(r2))-.5*Math.sqrt(r2-.25)) : 0
  return Math.PI*r2-outside
})

// Absolute print coordinates keep adjacent PNG strips in phase.
export function screenStrip(rgba: Uint8ClampedArray, width:number, top:number, ppi:number, settings:ShirtScreen) {
  const rgb=parseInt(settings.color.slice(1),16)
  const r=rgb>>16, g=(rgb>>8)&255, b=rgb&255
  const {c,s}=screenGeometry(settings,ppi)
  const limit=settings.tolerance
  const range=Math.max(1,Math.max(r,g,b,255-r,255-g,255-b)-limit)
  const restore=Math.max(0,Math.min(1,(settings.restoreInk??0)/100))
  const min=Math.max(0,Math.min(1,(settings.minimumDot??0)/100))
  const normalize=(value:number,base:number)=>value>=base ? (value-base)/Math.max(1,255-base) : (base-value)/Math.max(1,base)
  const cutoff=limit/255

  for(let i=0; i<rgba.length; i+=4) {
    if(!rgba[i+3]) continue
    const distance=Math.max(Math.abs(rgba[i]-r),Math.abs(rgba[i+1]-g),Math.abs(rgba[i+2]-b))
    if(distance<=limit) {rgba[i+3]=0;continue}
    // Directional gamut distance allows saturated artwork to remain solid
    // even when the shirt is itself a saturated colour. Old saved screens
    // use the original mapping until recalculated with the new preset.
    const density=settings.restoreInk!==undefined ? Math.max(normalize(rgba[i],r),normalize(rgba[i+1],g),normalize(rgba[i+2],b)) : 0
    const opacity=settings.restoreInk!==undefined ? Math.min(1,Math.max(0,(density-cutoff)/(1-cutoff))) : Math.min(1,(distance-limit)/range)
    const coverage=opacity*rgba[i+3]/255
    if(coverage>=1) continue
    if(coverage<min) {rgba[i+3]=0;continue}
    // Approximate the ink colour that, mixed optically with exposed cloth,
    // reproduces the original tone. Interpolate 50% by default to retain colour.
    if(restore>0 && opacity>0) {
      const boost=1+restore*(1/opacity-1)
      rgba[i]=r+(rgba[i]-r)*boost
      rgba[i+1]=g+(rgba[i+1]-g)*boost
      rgba[i+2]=b+(rgba[i+2]-b)*boost
    }
    const x=(i/4)%width+.5, y=top+Math.floor(i/4/width)+.5
    const u=x*c+y*s, v=y*c-x*s
    const dx=Math.abs(u-Math.round(u)), dy=Math.abs(v-Math.round(v))
    const threshold=areas[Math.round((dx*dx+dy*dy)*8192)]
    rgba[i+3]=coverage>threshold ? 255 : 0
  }
}
