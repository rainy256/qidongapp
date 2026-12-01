import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bestFutureSpan,preserveElapsedPicks} from '../components/overlap-layout.mjs';
const cells=(counts,start=100)=>counts.map((count,i)=>({slot:start+i,count,memberNames:[]}));
test('quick join ignores elapsed high-density cells and chooses longest future peak',()=>{
 assert.deepEqual(bestFutureSpan(cells([3,3,0,1,2,2,0,2]),103),{from:104,to:106});
 assert.equal(bestFutureSpan(cells([3,3,0]),103),null);
});

test('saving future changes preserves elapsed picks, including marking unavailable',()=>{
 const saved=[{nightId:'today',from:100,to:110},{nightId:'tomorrow',from:148,to:152}];
 const draft=[{nightId:'today',from:100,to:104},{nightId:'tomorrow',from:150,to:155}];
 assert.deepEqual(preserveElapsedPicks(saved,draft,105,false).picks,[{nightId:'today',from:100,to:105},{nightId:'tomorrow',from:150,to:155}]);
 assert.deepEqual(preserveElapsedPicks(saved,draft,105,true).picks,[{nightId:'today',from:100,to:105}]);
});
