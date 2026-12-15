const assert=require("node:assert/strict");
require("../public/solar.js");
const day=86400000,at=s=>Date.parse(s),fmt=new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",hour:"numeric",minute:"numeric",hourCycle:"h23"});
const winter=FoothillSolar.times(at("2026-12-15T20:00:00Z")),summer=FoothillSolar.times(at("2026-06-21T20:00:00Z"));
function close(t,reference){assert(Math.abs(t-at(reference))<8*60000)}
close(winter.rise,"2026-12-15T14:50:00Z");close(winter.set,"2026-12-16T00:44:00Z");
close(summer.rise,"2026-06-21T12:42:00Z");close(summer.set,"2026-06-22T03:07:00Z");
assert(summer.set-summer.rise>winter.set-winter.rise);
const before=FoothillSolar.times(at("2026-03-07T20:00:00Z")),after=FoothillSolar.times(at("2026-03-08T20:00:00Z"));
assert(fmt.format(before.rise).startsWith("06:"));assert(fmt.format(after.rise).startsWith("07:"));
const start=at("2026-12-15T20:00:00Z")-day,end=start+day,bands=FoothillSolar.bands(start,end);
assert.equal(bands[0].start,start);assert.equal(bands.at(-1).end,end);assert(bands.some(b=>b.day));assert(bands.some(b=>!b.day));
for(let i=1;i<bands.length;i++)assert.equal(bands[i].start,bands[i-1].end);
console.log("Solar tests passed: seasons, Pacific DST, and continuous day/night intervals.");
