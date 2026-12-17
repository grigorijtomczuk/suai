const roles={agent:"",manager:"",admin:"",owner:"",tenant:""};
const demoPeople = {agent:"Алексей Соколов",manager:"Ольга Белова",admin:"Денис Климов",
  owner:"Мария Орлова",tenant:"Анна Волкова"};
const seed = [
  {id:"N-101", district:"N",address:"ул. Садовая, 12",rent:46000,status:"available",revision:2,owner:"Мария Орлова",rooms:2,area:49,checked:"2026-12-16",terms:"Без животных"},
  {id:"N-102", district:"N",address:"ул. Лесная, 8",rent:38000,status:"available",revision:1,owner:"Павел Фролов",rooms:1,area:34,checked:"2026-12-08",terms:"Долгосрочно"},
  {id:"S-201", district:"S",address:"ул. Полевая, 5",rent:45000,status:"available",revision:1,owner:"Павел Фролов",rooms:2,area:52,checked:"2026-12-15",terms:"Можно с детьми"},
  {id:"S-202", district:"S",address:"ул. Речная, 7",rent:37000,status:"withdrawn",revision:1,owner:"Мария Орлова",rooms:1,area:31,checked:"2026-12-10",terms:""}
];
const branchSeed = node => seed.filter(x=>x.district === (node==="north"?"N":"S")).map(x=>({...x}));
export const initial = {
  role:null, node:"office", offers:structuredClone(seed),
  replica:seed.map(x=>x.id==="N-101"?{...x,rent:42000,revision:1}:{...x}),
  branches:{north:branchSeed("north"),south:branchSeed("south")},
  pending:[{node:"north",id:"N-101",base:1}], receipts:[],
  requests:[
    {id:"З-024",name:"Анна Волкова",phone:"+7 900 000-10-24",district:"N",max:50000,rooms:1,status:"open",received:"2026-12-16T10:15",registered:"2026-12-16T10:20",note:"Рядом с транспортом"},
    {id:"З-025",name:"Илья Смирнов",phone:"+7 900 000-10-25",district:"S",max:49000,rooms:2,status:"open",received:"2026-12-16T11:00",registered:"2026-12-16T11:07",note:"Можно с детьми"}
  ],
  selections:[],
  viewings:[{id:"П-019",request:"З-024",offer:"N-101",start:"2026-12-18T15:00",end:"2026-12-18T15:30",place:"У подъезда",status:"agreed",note:""}],
  deals:[{request:"З-024",offer:"N-101",status:"negotiation",rent:46000,fee:23000,number:"",signed:"2026-12-17",from:"2026-12-20",to:"2027-06-20",reason:""}],
  notices:[{id:"С-019",viewing:"П-019",kind:"Согласование",status:"accepted"}],
  accounts:Object.entries(roles).map(([id,role])=>({id, name:demoPeople[id],role:id,status:"active"})),
  audit:[{time:"17.12.2026 10:30",actor:"Ольга Белова",action:"Изменена стоимость",target:"N-101"}],
  proposals:[], filter:{}, draft:{}
};
Object.assign(initial.branches.north[0],{rent:43500,revision:1});

initial.offers.forEach(p=>{p.owner_id = p.owner === demoPeople.owner ? "owner" : null;});
initial.requests[0].tenant_id = "tenant";
initial.viewings[0].agent_id = "agent";
initial.requests.forEach(r=>{r.agent_id="agent";});
initial.deals.forEach(d=>{d.agent_id="agent";});
