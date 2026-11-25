const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=process.env.SCAFFALE_ROOT||path.resolve(__dirname,'..'),ctx=vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(root,'book-navigation.js'),'utf8')+';globalThis.nav=BookNavigation',ctx);
const nav=ctx.nav,catalog=JSON.parse(fs.readFileSync(path.join(root,'library/catalog.json')));
const flatten=items=>items.flatMap(c=>[c,...flatten(c.children||[])]);
const expected={
 'itinerario-arte-4':[334,2,8], 'itinerario-arte-5':[360,2,11],
 'chimica-organica':[391,0,9], 'amaldi-2':[495,0,10], 'amaldi-3':[507,1,8], 'performer-2':[651,0,6],
 'forza-pensiero-2b':[580,4,17], 'forza-pensiero-3a':[724,6,24], 'forza-pensiero-3b':[684,10,29],
 'letteratura-3a':[484,2,9],
 'storia-2':[844,6,18], 'storia-3a':[532,3,10], 'storia-3b':[604,3,10],
};
const metas={};
for(const b of catalog){
 assert.ok(b.coverUrl&&fs.existsSync(path.join(root,b.coverUrl)),b.id+' cover');
 assert.ok(b.navigationUrl&&b.sourceSha256,b.id+' navigation');
 const m=JSON.parse(fs.readFileSync(path.join(root,b.navigationUrl)));nav.reviewed(m,m.pages,b.sourceSha256);
 assert.throws(()=>nav.reviewed(m,m.pages,'wrong-edition'));assert.throws(()=>nav.reviewed(m,m.pages-1,b.sourceSha256));
 for(let p=1;p<=m.pages;p++){assert.equal(nav.resolve(nav.label(p,m.labels),m.pages,m.labels),p);assert.equal(nav.resolve('PDF '+p,m.pages,m.labels),p);}
 const name=b.id.replace('included-',''),flat=flatten(m.chapters);metas[name]=m;
 if(expected[name])assert.deepEqual([m.pages,flat.filter(c=>c.kind==='section').length,flat.filter(c=>c.kind==='chapter').length],expected[name],name);
 for(const c of flat){assert.equal(nav.resolve(c.label,m.pages,m.labels),c.page,c.title);assert.ok(c.endPage===undefined||c.endPage>=c.page);}
}
const check=(book,pairs)=>{const m=metas[book];for(const [label,page] of pairs)assert.equal(nav.resolve(label,m.pages,m.labels),page,book+' '+label);};
check('chimica-organica',[['C 2',7],['C28',33],['C82',87],['C144',149],['B 2',150],['B54',202],['B114',262],['B192',340],['B216',364],['2',365],['15',378],['CLIL 1',379],['clil5',383],['E 2',384],['E7',389],['V',390]]);
assert.equal(nav.resolve('C1',391,metas['chimica-organica'].labels),null);assert.equal(nav.resolve('B1',391,metas['chimica-organica'].labels),null);
check('itinerario-arte-4',[['Copertina',1],['V',2],['X',7],['1',8],['2',9],['44',51],['68',75],['99',106],['100',107],['156',163],['192',199],['228',235],['266',273],['313',320],['315',322],['320',327],['326',333],['Crediti',334]]);
check('itinerario-arte-5',[['Copertina',1],['III',2],['X',9],['1',10],['2',11],['54',63],['100',109],['180',189],['229',238],['230',239],['304',313],['339',348],['350',359],['Crediti',360]]);
check('letteratura-3a',[['Copertina',1],['Il progetto',2],['I',3],['XVII',19],['2',20],['26',44],['112',130],['180',198],['330',348],['392',410],['464',482],['Risorse digitali',483],['Quarta di copertina',484]]);
check('amaldi-2',[['Copertina',1],['IV',2],['XI',9],['2',10],['40',48],['P1',49],['P4',52],['41',53],['P5',104],['92',106],['P7',194],['180',196],['P9',234],['218',236],['P11',339],['321',341],['P13',381],['361',383],['P15',425],['P16',426],['403',427],['420',444],['469',493],['470',494],['Crediti',495]]);
check('amaldi-3',[['27',35],['P 1',36],['P2',37],['28',38],['117',127],['P3',128],['P4',129],['118',130],['P5',184],['P6',185],['P7',280],['P8',281],['P9',329],['P10',330],['P11',376],['P12',377],['358',378],['486',506]]);
check('performer-2',[['III',2],['4',10],['80',86],['148',154],['238',244],['292',298],['352',358],['415',421],['TB 44.1',424],['TB44.3',426],['TB45.1',427],['TB105.2',650],['Crediti',651]]);
assert.equal(flatten(metas['performer-2'].chapters).filter(c=>c.kind==='topic').length,124);
assert.equal(flatten(metas['performer-2'].chapters).filter(c=>c.kind==='worksheet').length,62);
check('forza-pensiero-2b',[['Copertina',1],['I',3],['XIV',16],['1',17],['2',18],['274',290],['562',578],['Quarta di copertina',580]]);
check('forza-pensiero-3a',[['1',19],['55',73],['587',605],['704',722]]);
check('forza-pensiero-3b',[['1',19],['191',209],['555',573],['663',681],['664',682]]);
check('storia-2',[['2',20],['152',170],['811',829],['824',842]]);
check('storia-3a',[['2',18],['430',446],['456',472],['514',530]]);
check('storia-3b',[['2',16],['246',260],['540',554],['588',602]]);
assert.equal(flatten(metas['storia-3a'].chapters).find(c=>c.title.startsWith('10.5 ')).page,472,'Correct original index typo: heading starts on 456, not 457');
console.log('All 15 catalog books: cover assets, printed-page roundtrips, reviewed hierarchies, insert boundaries and edition guards passed');
