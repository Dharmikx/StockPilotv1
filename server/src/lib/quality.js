export function splitQuantities(total, ok, rejected, rework) {
  const values=[total,ok,rejected,rework];
  if(values.some(n=>!Number.isInteger(n)||n<0))throw Error('Quantities must be non-negative integers');
  if(ok+rejected+rework!==total)throw Error('OK + rejected + rework must equal total');
  return {total,ok,rejected,rework};
}
export function dispatchable(total,rejected,rework){
  if([total,rejected,rework].some(n=>!Number.isInteger(n)||n<0)||rejected+rework>total)throw Error('Invalid batch quantities');
  return total-rejected-rework;
}
