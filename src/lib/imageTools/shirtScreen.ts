export type ShirtScreen = { color:string; tolerance:number; lpi:number; angle:number }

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
  const angle=settings.angle*Math.PI/180
  const c=Math.cos(angle)*settings.lpi/ppi, s=Math.sin(angle)*settings.lpi/ppi
  const limit=settings.tolerance
  const range=Math.max(1,Math.max(r,g,b,255-r,255-g,255-b)-limit)
  for(let i=0; i<rgba.length; i+=4) {
    if(!rgba[i+3]) continue
    const distance=Math.max(Math.abs(rgba[i]-r),Math.abs(rgba[i+1]-g),Math.abs(rgba[i+2]-b))
    if(distance<=limit) {rgba[i+3]=0;continue}
    const coverage=Math.min(1,(distance-limit)/range)*rgba[i+3]/255
    if(coverage===1) continue
    const x=(i/4)%width+.5, y=top+Math.floor(i/4/width)+.5
    const u=x*c+y*s, v=y*c-x*s
    const dx=Math.abs(u-Math.round(u)), dy=Math.abs(v-Math.round(v))
    const threshold=areas[Math.round((dx*dx+dy*dy)*8192)]
    rgba[i+3]=coverage>threshold ? 255 : 0
  }
}
