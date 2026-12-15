/* Approximate NOAA solar equations, fixed Sierra Madre foothills reference.
   Standard apparent horizon; actual sunshine varies with terrain. All timestamps UTC. */
(function(root){
 const LAT=34.17,LON=-118.05,DAY=86400000,rad=Math.PI/180;
 const dateFmt=new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",year:"numeric",month:"numeric",day:"numeric"});
 function calendar(t){const p=Object.fromEntries(dateFmt.formatToParts(new Date(t)).map(x=>[x.type,x.value]));return Date.UTC(+p.year,+p.month-1,+p.day)}
 function forDate(day){
  const y=new Date(day).getUTCFullYear(),length=(Date.UTC(y+1,0,1)-Date.UTC(y,0,1))/DAY,g=2*Math.PI/length*((day-Date.UTC(y,0,1))/DAY);
  const eq=229.18*(.000075+.001868*Math.cos(g)-.032077*Math.sin(g)-.014615*Math.cos(2*g)-.040849*Math.sin(2*g));
  const decl=.006918-.399912*Math.cos(g)+.070257*Math.sin(g)-.006758*Math.cos(2*g)+.000907*Math.sin(2*g)-.002697*Math.cos(3*g)+.00148*Math.sin(3*g);
  const ha=Math.acos(Math.cos(90.833*rad)/(Math.cos(LAT*rad)*Math.cos(decl))-Math.tan(LAT*rad)*Math.tan(decl))/rad;
  return {rise:day+(720-4*(LON+ha)-eq)*60000,set:day+(720-4*(LON-ha)-eq)*60000};
 }
 function times(t=Date.now()){return forDate(calendar(t))}
 function bands(start,end){
  const out=[],cuts=[start,end];
  for(let d=calendar(start);d<=calendar(end);d+=DAY){const {rise,set}=forDate(d);for(const t of [rise,set])if(t>start&&t<end)cuts.push(t)}
  cuts.sort((a,b)=>a-b);
  for(let i=1;i<cuts.length;i++){const a=cuts[i-1],b=cuts[i],mid=(a+b)/2,{rise,set}=times(mid);out.push({start:a,end:b,day:mid>=rise&&mid<set})}
  return out;
 }
 root.FoothillSolar={times,bands};
})(globalThis);
