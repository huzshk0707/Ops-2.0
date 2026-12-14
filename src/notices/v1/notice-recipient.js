// Oaktown-ops v0.5.6 (d1c01a3) · see docs/NOTICES-PARITY.md
 const current=value=>/^(?:Current(?:\s*-\s*month to month)?|Ending soon)$/i.test(String(value||'').trim());
 const full=value=>String(value||'').trim().replace(/\s+/g,' ');
 /** @param {string} unitId @param {Partial<import("../directory").Directory>} [data] */
 function fromUnit(unitId,{tenancies=[],parties=[],people=[]}={}){
  const active=tenancies.filter(t=>t.unit_id===unitId&&current(t.status));
  if(!active.length)return {name:'',reason:'No current tenancy recorded; review recipient manually.'};
  if(active.length!==1)return {name:'',reason:'More than one current tenancy; verify the correct occupants.'};
  const tenantIds=new Set(parties.filter(p=>p.tenancy_id===active[0].id&&String(p.party_role||'').toLowerCase()==='tenant'&&!p.to_date).map(p=>p.person_id));
  const names=[...new Set(people.filter(p=>tenantIds.has(p.id)).map(p=>full(p.display_name)).filter(Boolean))];
  if(names.length!==tenantIds.size)return {name:'',reason:'Incomplete or ambiguous tenant links. Verify manually.'};
  if(!names.length)return {name:'',reason:'No named tenants linked to the current tenancy.'};
  return {name:names.join(' and '),reason:'Imported current-tenancy names · verify all recipients before generating.'};
 }
export { fromUnit };
