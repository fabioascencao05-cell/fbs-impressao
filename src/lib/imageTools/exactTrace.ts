// Native pixel boundaries for flat marks. Each colour gets one compound
// path with separate contours for islands and holes. Skip continuous-tone
// inputs and bound the graph size before handing off to the general tracer.
export function exactTrace({width:w,height:h,data}:ImageData) {
  const colors=new Set<number>()
  const pixel=(i:number)=>data[i*4+3] ? (data[i*4]<<16)+(data[i*4+1]<<8)+data[i*4+2] : -1
  for(let i=0;i<w*h;i++){
    if(data[4*i+3]===0) continue
    if(data[4*i+3]!==255 || colors.add(pixel(i)).size>32) return
  }
  if(!colors.size) return
  const stride=w+1
  const layers=new Map<number,Map<number,number[]>>()
  for(const rgb of colors) layers.set(rgb,new Map())
  let count=0
  function edge(map:Map<number,number[]>,a:number,b:number) {
    const ends=map.get(a)
    if(ends) ends.push(b)
    else map.set(a,[b])
    count++
  }
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
    if(count>180000) return
    const i=y*w+x, rgb=pixel(i)
    if(rgb<0) continue
    const map=layers.get(rgb)!
    const a=y*stride+x,b=a+1,c=b+stride,d=a+stride
    if(!y||pixel(i-w)!==rgb) edge(map,a,b)
    if(x===w-1||pixel(i+1)!==rgb) edge(map,b,c)
    if(y===h-1||pixel(i+w)!==rgb) edge(map,c,d)
    if(!x||pixel(i-1)!==rgb) edge(map,d,a)
  }
  let body=''
  for(const [rgb,map] of layers) {
    let path=''
    for(const start of map.keys()) {
      while(map.has(start)) {
        path+='M'+start%stride+' '+Math.floor(start/stride)
        let at=start, direction=0
        do {
          const ends=map.get(at)
          if(!ends?.length) return
          const next=ends.pop()!
          if(!ends.length) map.delete(at)
          if(direction && next-at!==direction) path+=Math.abs(direction)===1?'H'+at%stride:'V'+Math.floor(at/stride)
          direction=next-at
          at=next
        } while(at!==start)
        path+='Z'
      }
    }
    body+='<path fill="#'+rgb.toString(16).padStart(6,'0')+'" fill-rule="evenodd" d="'+path+'"/>'
  }
  return '<svg>'+body+'</svg>'
}
