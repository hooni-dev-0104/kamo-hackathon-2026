import assert from 'node:assert/strict';
import test from 'node:test';
import {koreanMapEmbedUrl,koreanMapSearchUrl} from '../lib/map-links';
test('embedded maps and outbound map links request Korean and preserve their location',()=>{
 const embed=new URL(koreanMapEmbedUrl(48.8584,2.2945));assert.equal(embed.hostname,'www.google.com');assert.equal(embed.searchParams.get('hl'),'ko');assert.equal(embed.searchParams.get('output'),'embed');assert.equal(embed.searchParams.get('q'),'48.8584,2.2945');
 const search=new URL(koreanMapSearchUrl('파리 에펠탑 & 전망대'));assert.equal(search.searchParams.get('hl'),'ko');assert.equal(search.searchParams.get('query'),'파리 에펠탑 & 전망대');
 for(const point of [[NaN,1],[91,0],[0,181]])assert.throws(()=>koreanMapEmbedUrl(point[0],point[1]));
});
