import test from 'node:test';import assert from 'node:assert/strict';
import {imageReferenceWarning} from '../public/image-references.js';
test('el aviso es informativo, no descarga ni modifica el HTML y distingue referencias e imágenes incrustadas',()=>{
 for(const html of ['<p>Sin imágenes</p>','<img src="https://example.test/a.png">','<img src="//example.test/a.png">','<!-- <img src="local.png"> -->','<div style="filter:url(#interno)"></div>'])assert.equal(imageReferenceWarning(html),'');
 for(const html of ['<img src="local.png">','<img src="cid:a">','<img src="blob:local">','<img src="file:///C:/a.png">','<img src="javascript:alert(1)">','<style>.a{background:url(../b.png)}</style>','<td background="fondo.png"></td>','<!--[if mso]><v:fill src="local.png"/><![endif]-->','<img src="&#102;ile:///a.png">','<img srcset="https://example.test/a.png 1x, local.png 2x">'])assert.match(imageReferenceWarning(html),/no se han subido/);
 assert.match(imageReferenceWarning('<img src="data:image/png;base64,aA==">'),/incrustadas.*cuota/);
 const html='<img src="cid:a"><img src="data:image/png;base64,aA==">';const original=html;assert.match(imageReferenceWarning(html),/CID/);assert.match(imageReferenceWarning(html),/incrustadas/);assert.equal(html,original);
});
