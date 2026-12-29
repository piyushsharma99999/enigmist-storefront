// Local browser integration tests. Every Shopify HTTP request is mocked;
// no real carts, customer details, charges or fulfilment requests are sent.
const {chromium}=require('playwright');
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../public');
const csp=fs.readFileSync(path.join(root,'_headers'),'utf8').split('\n').find(x=>x.includes('Content-Security-Policy:')).split('Content-Security-Policy: ')[1];
const server=http.createServer((req,res)=>{
  let file=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);
  if(file===root)file=path.join(root,'index.html');
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return;}
  const type={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png'}[path.extname(file)]||'application/octet-stream';
  res.writeHead(200,{'Content-Type':type,'Content-Security-Policy':csp});res.end(fs.readFileSync(file));
});
const front='https://cdn.shopify.com/mock/front.png', back='https://cdn.shopify.com/mock/back.png';
const variant=(n,size,available=true,price='75.00')=>({
  id:'gid://shopify/ProductVariant/'+n,title:'Black / '+size,availableForSale:available,
  selectedOptions:[{name:'Color',value:'Black'},{name:'Size',value:size}],
  price:{amount:price,currencyCode:'AUD'},image:{url:front,altText:'Front mockup'}
});
const product={
  id:'gid://shopify/Product/101',handle:'inner-static',title:'FILE 001 - INNER STATIC | Snow-Wash Hoodie',
  description:'The mind is never silent.',descriptionHtml:'<p>The mind is never silent.</p><table><tr><th>Size</th><td>M</td></tr></table><img src="https://not-allowed.example/x" onerror="window.bad=true"><script>window.bad=true</script>',
  productType:'Hoodie',availableForSale:true,images:{nodes:[{url:front,altText:'Front mockup'},{url:back,altText:'Back mockup'}]},
  variants:{nodes:[variant(111,'S'),variant(112,'M'),variant(113,'L',false)],pageInfo:{hasNextPage:true,endCursor:'v1'}}
};
const extra={id:'gid://shopify/Product/102',handle:'second-product',title:'Second T-shirt',description:'An original design.',descriptionHtml:'<p>Original design.</p>',productType:'T-shirt',availableForSale:true,images:{nodes:[{url:front,altText:'Second mockup'}]},variants:{nodes:[variant(222,'M',true,'49.95')],pageInfo:{hasNextPage:false,endCursor:null}}};
const fixture=fs.readFileSync(path.join(root,'images/products/product-11.png'));
const checkoutUrl='https://pb020b-jd.myshopify.com/checkouts/mock-test-only';
let cartRequests=[],failCart=true,failCatalogue=false, badCheckout=false, visitedCheckout=false;
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type,accept','Access-Control-Allow-Methods':'POST,OPTIONS'};
async function routeShopify(context){
  await context.route('https://pb020b-jd.myshopify.com/**',async route=>{
    const req=route.request();
    if(req.url()===checkoutUrl){visitedCheckout=true;await route.fulfill({status:200,contentType:'text/html',body:'<h1>Mock checkout</h1>'});return;}
    if(req.method()==='OPTIONS'){await route.fulfill({status:204,headers:cors});return;}
    assert.equal(req.method(),'POST');assert.equal(req.url(),'https://pb020b-jd.myshopify.com/api/2026-10/graphql.json');
    assert.equal(req.headers()['x-shopify-storefront-access-token'],undefined);
    const {query,variables}=req.postDataJSON();assert.equal(variables.country,'AU');
    let data;
    if(query.includes('query Catalogue')){
      if(failCatalogue){await route.fulfill({status:503,headers:cors,body:'Unavailable'});return;}
      data={products:variables.cursor?{nodes:[extra],pageInfo:{hasNextPage:false,endCursor:null}}:{nodes:[product],pageInfo:{hasNextPage:true,endCursor:'p1'}}};
    }else if(query.includes('query MoreVariants')){
      assert.equal(variables.id,product.id);assert.equal(variables.cursor,'v1');
      data={node:{variants:{nodes:[variant(114,'XL'),variant(115,'2XL')],pageInfo:{hasNextPage:false,endCursor:null}}}};
    }else if(query.includes('mutation CreateCart')){
      cartRequests.push(variables.input);
      data={cartCreate:failCart?{cart:null,userErrors:[{message:'Variant unavailable. Please choose another.'}],warnings:[]}:
        {cart:{checkoutUrl:badCheckout?'https://evil.example/checkout':checkoutUrl,totalQuantity:2},userErrors:[],warnings:[]}};
    }else throw Error('Unrecognised query');
    await route.fulfill({status:200,contentType:'application/json',headers:cors,body:JSON.stringify({data})});
  });
  await context.route('https://cdn.shopify.com/mock/**',route=>route.fulfill({status:200,contentType:'image/png',body:fixture}));
}
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:['--no-sandbox']});
  try{
    const context=await browser.newContext({viewport:{width:1440,height:900}});
    await routeShopify(context);
    const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(base); await page.locator('#products .product').nth(1).waitFor();
    assert.equal(await page.locator('#products .product').count(),2);
    assert.match(await page.locator('#products').innerText(),/\$75\.00 AUD/);
    assert.equal(await page.locator('.hero-visual img').getAttribute('src'),front);
    await page.getByRole('button',{name:'Hoodies',exact:true}).click();assert.equal(await page.locator('#products .product').count(),1);
    await page.getByRole('button',{name:/Add to wishlist/}).click();await page.getByRole('button',{name:'Wishlist (1)'}).click();
    assert.equal(await page.locator('#products .product').count(),1);
    await page.locator('#products .product a').click();await page.locator('#product-detail h1').waitFor();
    assert.equal(await page.locator('#product-detail h1').innerText(),product.title);
    assert.equal(await page.locator('.shopify-description table').count(),1);
    assert.equal(await page.locator('.shopify-description script,.shopify-description img').count(),0);
    assert.equal(await page.evaluate(()=>window.bad),undefined);
    await page.locator('[data-gallery="1"]').click();assert.equal(await page.locator('.zoom-button img').getAttribute('src'),back);
    assert.equal(await page.getByRole('button',{name:'L — Sold out'}).isDisabled(),true);
    assert.equal(await page.getByRole('button',{name:'2XL',exact:true}).count(),1);
    assert.equal(await page.getByRole('button',{name:'Add to bag'}).isDisabled(),true);
    await page.getByRole('button',{name:'M',exact:true}).click();await page.getByRole('button',{name:'Add to bag'}).click();
    assert.match(await page.locator('#modal').innerText(),/\$75\.00 AUD/);
    await page.getByRole('button',{name:'Increase quantity'}).click();
    assert.match(await page.locator('#modal').innerText(),/\$150\.00 AUD/);
    await page.getByRole('button',{name:'Close',exact:true}).click();
    await page.reload();await page.locator('#product-detail h1').waitFor();
    assert.equal(await page.locator('#bag').innerText(),'Bag (2)');await page.locator('#bag').click();
    await page.getByRole('button',{name:'Open Shopify test checkout'}).click();
    await page.getByRole('status').filter({hasText:'Variant unavailable'}).waitFor();
    assert.equal(page.url().startsWith(base),true);
    assert.deepEqual(cartRequests[0].lines,[{merchandiseId:'gid://shopify/ProductVariant/112',quantity:2}]);
    failCart=false;badCheckout=true;
    await page.getByRole('button',{name:'Open Shopify test checkout'}).click();
    await page.getByRole('status').filter({hasText:'unexpected checkout destination'}).waitFor();
    assert.equal(page.url().startsWith(base),true);
    badCheckout=false;
    await page.getByRole('button',{name:'Open Shopify test checkout'}).click();
    await page.waitForURL(checkoutUrl);assert.equal(visitedCheckout,true);
    assert.equal(errors.length,0,errors.join('\n'));
    // Mobile and failure regression.
    await page.setViewportSize({width:390,height:844});await page.goto(base);
    await page.locator('#products .product').nth(1).waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    failCatalogue=true;await page.reload();await page.getByRole('button',{name:'Try again'}).waitFor();
    assert.equal(await page.locator('#products .product').count(),0);
    failCatalogue=false;await page.getByRole('button',{name:'Try again'}).click();
    await page.locator('#products .product').nth(1).waitFor();
    // Production domain stays gated even with catalogue available.
    await context.route('https://enigmist.test/**',route=>{
      const pathname=new URL(route.request().url()).pathname;
      const file=path.join(root,pathname==='/'?'index.html':pathname);
      if(!fs.existsSync(file))return route.fulfill({status:404,body:''});
      const ext=path.extname(file);
      return route.fulfill({status:200,contentType:({'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png'})[ext],body:fs.readFileSync(file)});
    });
    await page.goto('https://enigmist.test');await page.locator('#products .product').first().waitFor();
    await page.locator('#products .product a').first().click();await page.getByRole('button',{name:'M',exact:true}).click();
    await page.getByRole('button',{name:'Add to bag'}).click();
    assert.equal(await page.getByRole('button',{name:'Checkout opens at launch'}).isDisabled(),true);
    assert.equal(cartRequests.length,3);
    console.log('PASS: paginated catalogue, product photos, variants, prices, wishlist, size table sanitizing, bag persistence, API error handling, safe mock checkout redirect, mobile layout, production checkout gate.');
    await context.close();
  }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exit(1)});
