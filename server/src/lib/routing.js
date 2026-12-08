export function availableToTransfer(okQuantity, transferredQuantity) {
 if(!Number.isInteger(okQuantity)||!Number.isInteger(transferredQuantity)||okQuantity<0||transferredQuantity<0||transferredQuantity>okQuantity)throw Error('Invalid setup transfer balance');
 return okQuantity-transferredQuantity;
}
export function validatePartialTransfer(okQuantity, transferredQuantity, requestedQuantity) {
 if(!Number.isInteger(requestedQuantity)||requestedQuantity<=0)throw Error('Transfer quantity must be a positive integer');
 if(requestedQuantity>availableToTransfer(okQuantity,transferredQuantity))throw Error('Transfer exceeds untransferred OK parts');
 return true;
}
export function setupTotals(records,reworks=[]) {
 const t={processed:0,ok:0,rejected:0,rework:0};
 for(const r of records){t.processed+=r.quantity;t.ok+=r.okQuantity;t.rejected+=r.rejectedQuantity;t.rework+=r.reworkQuantity;}
 for(const r of reworks){t.ok+=r.recoveredOk;t.rejected+=r.rejected;t.rework-=r.recoveredOk+r.rejected;}
 if(t.rework<0)throw Error('Rework resolution exceeds pending quantity');
 return t;
}
