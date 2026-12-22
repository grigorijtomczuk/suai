// Merge one or both district fragments while holding the office write lock.
export function synchronize(state, branch) {
  const chosen=state.pending.filter(q=>!branch||q.node===branch);
  for(const q of chosen){
    const local=state.branches[q.node].find(x=>x.id===q.id);
    let office=state.offers.find(x=>x.id===q.id);
    const version=office?.revision??0;
    let decision="office_wins";
    if(!office&&q.base===0){
      office={...local,revision:1};
      state.offers.push(office);
      decision="inserted";
    } else if(office&&version===q.base&&office.status!=="rented"&&local.status!=="rented"){
      Object.assign(office,{address:local.address,rent:local.rent,status:local.status,revision:version+1});
      decision="applied";
    }
    state.receipts.unshift({...q,office:version,result:office.revision,proposed:local.rent,accepted:office.rent,decision});
  }
  state.pending=state.pending.filter(q=>!chosen.includes(q));
  for(const node of branch?[branch]:["north","south"]){
    state.branches[node]=state.offers.filter(o=>o.district===(node==="north"?"N":"S")).map(o=>({...o}));
  }
  return chosen.length;
}
