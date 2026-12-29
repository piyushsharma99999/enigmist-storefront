// Node unit tests: exercise the exact storefront adapter with mocked HTTP responses.
// Run: node tests/shopify-api.cjs
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const code=fs.readFileSync(path.join(__dirname,'../public/products.js'),'utf8');
const v=(n,available=true,price='75.00')=>({id:'gid://shopify/ProductVariant/'+n,title:'Black / M',
  availableForSale:available,selectedOptions:[{name:'Color',value:'Black'},{name:'Size',value:'M'}],
  price:{amount:price,currencyCode:'AUD'},image:{url:'https://cdn.shopify.com/hoodie.png',altText:'Front'}});
const p=(n,title,variants)=>({id:'gid://shopify/Product/'+n,handle:'item-'+n,title,description:'Description',
  descriptionHtml:'<p>Description</p>',productType:'',availableForSale:true,
  images:{nodes:[{url:'https://cdn.shopify.com/hoodie.png',altText:'Front'},{url:'https://evil.example/image.png'}]},
  variants:{nodes:variants,pageInfo:{hasNextPage:n===1,endCursor:n===1?'next-variant':null}}});
const mk=(hostname='localhost',publicToken='')=>{
  const calls=[];let responses=[];
  const context=vm.createContext({location:{hostname,protocol:'https:'},URL,AbortSignal,fetch:async(url,options)=>{
    if(url==='storefront-config.json')return {ok:true,status:200,json:async()=>({publicStorefrontToken:publicToken})};
    calls.push({url,options,body:JSON.parse(options.body)});
    const reply=responses.shift();if(!reply)throw Error('unexpected request');
    return {ok:reply.status===undefined||reply.status===200,status:reply.status||200,json:async()=>reply.body};
  }});
  vm.runInContext(code,context);
  return {calls,setResponses:r=>{responses=[...r]},run:s=>vm.runInContext(s,context)};
};
const ok=data=>({body:{data}});const plain=x=>JSON.parse(JSON.stringify(x));
(async()=>{
  const a=mk();
  a.setResponses([
    ok({products:{nodes:[p(1,'INNER STATIC Hoodie',[v(11),v(12,false)])],pageInfo:{hasNextPage:true,endCursor:'next'}}}),
    ok({node:{variants:{nodes:[v(13),v(14,true,'bad')],pageInfo:{hasNextPage:false,endCursor:null}}}}),
    ok({products:{nodes:[p(2,'Signature T-shirt',[v(21,true,'49.95')])],pageInfo:{hasNextPage:false,endCursor:null}}})
  ]);
  const products=plain(await a.run('loadShopifyCatalogue()'));
  assert.equal(products.length,2);assert.equal(products[0].type,'Hoodie');assert.equal(products[1].type,'T-shirt');
  assert.equal(products[0].variants.length,3);assert.equal(products[0].variants[0].price,75);
  assert.equal(products[0].variants[1].available,false);assert.equal(products[0].images.length,1);
  assert.equal(a.calls[2].body.variables.cursor,'next');
  assert.equal(a.calls[1].body.variables.cursor,'next-variant');
  assert.equal(a.calls[0].body.variables.country,'AU');
  assert.equal(a.calls[0].url,'https://pb020b-jd.myshopify.com/api/2026-10/graphql.json');
  assert.equal(a.calls[0].options.headers['X-Shopify-Storefront-Access-Token'],undefined);
  assert.equal(a.calls[0].options.credentials,'omit');
  const line='[{merchandiseId:"gid://shopify/ProductVariant/11",quantity:2}]';
  a.setResponses([ok({cartCreate:{cart:{checkoutUrl:'https://pb020b-jd.myshopify.com/checkouts/test',totalQuantity:2},userErrors:[],warnings:[]}})]);
  assert.equal(await a.run('createShopifyCheckout('+line+')'),'https://pb020b-jd.myshopify.com/checkouts/test');
  assert.deepEqual(a.calls[3].body.variables.input,{lines:[{merchandiseId:'gid://shopify/ProductVariant/11',quantity:2}],buyerIdentity:{countryCode:'AU'}});
  a.setResponses([ok({cartCreate:{cart:null,userErrors:[{message:'Out of stock'}],warnings:[]}})]);
  await assert.rejects(a.run('createShopifyCheckout('+line+')'),/Out of stock/);
  a.setResponses([ok({cartCreate:{cart:{checkoutUrl:'https://evil.example/pay',totalQuantity:2},userErrors:[],warnings:[]}})]);
  await assert.rejects(a.run('createShopifyCheckout('+line+')'),/unexpected checkout/);
  a.setResponses([ok({cartCreate:{cart:{checkoutUrl:'https://pb020b-jd.myshopify.com/checkouts/test',totalQuantity:1},userErrors:[],warnings:[]}})]);
  await assert.rejects(a.run('createShopifyCheckout('+line+')'),/bag has changed/);
  await assert.rejects(a.run('createShopifyCheckout([{merchandiseId:"bad",quantity:100}])'),/Invalid shopping bag/);
  const authenticated=mk('localhost','00000000000000000000000000000000');
  authenticated.setResponses([ok({shop:{name:'ENIGMIST'}})]);
  assert.equal((await authenticated.run('shopifyRequest("{ shop { name } }")')).shop.name,'ENIGMIST');
  assert.equal(authenticated.calls[0].options.headers['X-Shopify-Storefront-Access-Token'],'00000000000000000000000000000000');
  const rejected=mk('localhost','shpat_not-a-real-private-token');
  await assert.rejects(rejected.run('shopifyRequest("{ shop { name } }")'),/Invalid public Storefront token/);
  assert.equal(rejected.calls.length,0);
  for (const host of ['enigmist.com','www.enigmist.com']) {
    const site=mk(host,'00000000000000000000000000000000');
    site.setResponses([ok({cartCreate:{cart:{checkoutUrl:'https://pb020b-jd.myshopify.com/checkouts/test',totalQuantity:2},userErrors:[],warnings:[]}})]);
    assert.equal(await site.run('createShopifyCheckout('+line+')'),'https://pb020b-jd.myshopify.com/checkouts/test');
    assert.equal(site.calls[0].options.headers['X-Shopify-Storefront-Access-Token'],'00000000000000000000000000000000');
  }
  const configure=require('../configure-storefront.cjs');
  const fixtureToken='a'.repeat(32);
  await assert.rejects(configure(''),/Set SHOPIFY/);
  await assert.rejects(configure(fixtureToken,async()=>({ok:false,status:401})),/401/);
  const reply=nodes=>async()=>({ok:true,json:async()=>({data:{products:{nodes}}})});
  await assert.rejects(configure(fixtureToken,reply([])),/No sellable/);
  assert.equal(JSON.parse(await configure(fixtureToken,reply([{availableForSale:true}]))).publicStorefrontToken,fixtureToken);
  const publicSite=mk('unapproved.example');
  await assert.rejects(publicSite.run('createShopifyCheckout('+line+')'),/not open/);
  assert.equal(publicSite.calls.length,0);
  a.setResponses([{status:503,body:{}}]);await assert.rejects(a.run('loadShopifyCatalogue()'),/503/);
  a.setResponses([{body:{errors:[{message:'Permission denied'}]}}]);await assert.rejects(a.run('loadShopifyCatalogue()'),/Permission denied/);
  assert.equal(a.run('safeShopifyImage("https://evil.example/image.png")'),'');
  assert.equal(a.run('safeShopifyImage("javascript:alert(1)")'),'');
  assert.throws(()=>a.run('safeCheckoutUrl("https://pb020b-jd.myshopify.com.evil.example")'),/unexpected checkout/);
  console.log('PASS: Shopify query pagination, variant normalization, price and currency, strict image URLs, AU cart input, no secrets, error handling, unsafe checkout rejection and production hosts, build validation and preview gate.');
})().catch(e=>{console.error(e);process.exit(1)});
