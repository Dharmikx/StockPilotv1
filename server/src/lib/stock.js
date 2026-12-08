// Stock is changed only inside a transaction; negative inventory is forbidden.
export function nextQuantity(current,delta){
 if(!Number.isInteger(current)||!Number.isInteger(delta))throw new Error('Quantities must be integers');
 const next=current+delta;
 if(next<0)throw new Error('Insufficient stock');
 return next;
}
export function orderTotal(lines){return lines.reduce((sum,line)=>sum+line.quantity*line.unitCost,0)}
