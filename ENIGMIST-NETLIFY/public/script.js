const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g,
  c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const money = (n, currency = 'AUD') => new Intl.NumberFormat('en-AU', {
  style:'currency', currency, currencyDisplay:'symbol'
}).format(n);
const MAX_QTY = 10, MAX_ITEMS = 100;
const CART_KEY = 'enigmist-shopify-bag-v1', WISH_KEY = 'enigmist-shopify-wishlist-v1';
const modal = document.querySelector('#modal'), grid = document.querySelector('#products');
const search = document.querySelector('#search'), detailRoot = document.querySelector('#product-detail');
const bagButton = document.querySelector('#bag');
let products = [], cart = [], wishlist = [], filter = 'All', savedOnly = false;
let currentProduct = null, selectedVariant = '', selectedImage = 0;
let catalogueStatus = 'loading', checkoutBusy = false, changedBag = false;

function read(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw || raw.length > 65536) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, MAX_ITEMS) : [];
  } catch { return []; }
}
function persist() {
  try {
    localStorage.setItem(CART_KEY, JSON.stringify(cart));
    localStorage.setItem(WISH_KEY, JSON.stringify(wishlist));
  } catch {}
  bagButton.textContent = 'Bag (' + cart.reduce((n,x)=>n+x.qty,0) + ')';
  const b = document.querySelector('#wishlist-toggle');
  if (b) {
    b.textContent = (savedOnly ? 'Show all' : 'Wishlist') + ' (' + wishlist.length + ')';
    b.setAttribute('aria-pressed', String(savedOnly));
  }
}
function findProduct(handle) { return products.find(p=>p.handle===handle); }
function findVariant(id) {
  for(const p of products) {
    const variant = p.variants.find(v=>v.id===id);
    if(variant) return {p, variant};
  }
  return null;
}
function normaliseCart(items) {
  const result = new Map();
  for (const item of items) {
    if (!item || !Number.isSafeInteger(item.qty) || item.qty < 1 ||
        !findVariant(item.variantId)?.variant.available) { changedBag = true; continue; }
    const prior = result.get(item.variantId)?.qty || 0;
    result.set(item.variantId, {variantId:item.variantId, qty:Math.min(MAX_QTY,prior+item.qty)});
  }
  return [...result.values()];
}
function productUrl(p) { return 'product.html?handle=' + encodeURIComponent(p.handle); }
function imageSrc(p, index=0) { return p.images[index]?.url || 'images/brand/identity.png'; }
function imageMarkup(p, index=0) {
  const alt = p.images[index]?.alt || p.name;
  return '<img class="product-image" src="' + escapeHtml(imageSrc(p,index)) +
    '" alt="' + escapeHtml(alt) + '" loading="lazy">';
}
function art(p, index=0) { return '<div class="art">' + imageMarkup(p,index) + '</div>'; }
function priceText(p) {
  const available=p.variants.filter(v=>v.available);
  const variants=available.length?available:p.variants;
  if(!variants.length) return 'Price unavailable';
  const sorted=[...variants].sort((a,b)=>a.price-b.price);
  const initial=sorted[0], range=sorted.some(v=>v.price!==initial.price || v.currency!==initial.currency);
  return (range?'From ':'')+money(initial.price,initial.currency)+' '+initial.currency;
}
function heart(p) {
  const saved=wishlist.includes(p.handle);
  return '<button class="heart" data-wish="'+escapeHtml(p.handle)+'" aria-label="'+
    (saved?'Remove from':'Add to')+' wishlist: '+escapeHtml(p.name)+'" aria-pressed="'+saved+'">'+(saved?'♥':'♡')+'</button>';
}
function card(p) {
  return '<article class="product"><a href="'+productUrl(p)+'">'+art(p)+'<h3>'+
    escapeHtml(p.name)+'</h3><span class="muted">'+escapeHtml(p.type)+' · '+
    escapeHtml(priceText(p))+(p.available?'':' · Sold out')+'</span></a>'+heart(p)+'</article>';
}
function render() {
  if (!grid) return;
  if(catalogueStatus==='loading') {grid.innerHTML='<p role="status">Loading the collection…</p>';return;}
  if(catalogueStatus==='error') {grid.innerHTML='<p role="status">The collection could not load. <button data-action="retry">Try again</button></p>';return;}
  const q=search.value.trim().toLowerCase();
  const matches=products.filter(p=>(filter==='All'||p.type===filter)&&
    (!savedOnly||wishlist.includes(p.handle))&&[p.name,p.type,p.description].join(' ').toLowerCase().includes(q));
  grid.innerHTML=matches.map(card).join('')||(products.length?'<p>No matching products.</p>':'<p>Our first collection is coming soon.</p>');
}
function updateHero() {
  const p=products[0], image=document.querySelector('.hero-visual img'), label=document.querySelector('.hero-image-label');
  if(!p||!image||!label) return;
  image.src=imageSrc(p); image.alt=p.images[0]?.alt||p.name;
  label.firstElementChild.textContent=p.name;
  label.lastElementChild.textContent='COLLECTION 001';
}
function variantLabel(v, p) {
  const options=v.options.filter(o=>p.variants.some(other=>
    other.options.find(x=>x.name===o.name)?.value!==o.value));
  return options.length ? options.map(o=>o.value).join(' / ') : (v.title==='Default Title'?'One size':v.title);
}
function updateWish() {
  const b=document.querySelector('#detail-wish');
  if(b&&currentProduct) {
    const saved=wishlist.includes(currentProduct.handle);
    b.textContent=saved?'♥ Saved to wishlist':'♡ Save to wishlist';
    b.setAttribute('aria-pressed',String(saved));
  }
}
// Preserve Shopify's size tables and formatting while removing all executable or remote content.
function safeDescription(p) {
  if(!p.descriptionHtml) return '<p>'+escapeHtml(p.description)+'</p>';
  const parsed=new DOMParser().parseFromString(p.descriptionHtml,'text/html');
  const out=document.createElement('div');
  const allowed=new Set(['P','DIV','BR','H2','H3','H4','H5','STRONG','B','EM','I','U','S','UL','OL','LI','BLOCKQUOTE','TABLE','THEAD','TBODY','TFOOT','TR','TH','TD','CAPTION','HR','SPAN']);
  const blocked=new Set(['SCRIPT','STYLE','IFRAME','OBJECT','EMBED','SVG','MATH','TEMPLATE','IMG','VIDEO','AUDIO','INPUT','FORM','BUTTON','LINK','META','BASE']);
  function visit(node,parent) {
    if(node.nodeType===3){parent.append(document.createTextNode(node.textContent));return;}
    if(node.nodeType!==1||blocked.has(node.tagName))return;
    const element=allowed.has(node.tagName)?document.createElement(node.tagName.toLowerCase()):parent;
    if(element!==parent){
      if(node.tagName==='TH'||node.tagName==='TD')for(const a of ['colspan','rowspan']){
        const n=Number(node.getAttribute(a));if(Number.isInteger(n)&&n>1&&n<=20)element.setAttribute(a,String(n));
      }
      parent.append(element);
    }
    node.childNodes.forEach(child=>visit(child,element));
  }
  parsed.body.childNodes.forEach(node=>visit(node,out));
  return out.innerHTML||'<p>'+escapeHtml(p.description)+'</p>';
}
function renderDetail() {
  if (!detailRoot) return;
  if (catalogueStatus==='loading') {detailRoot.innerHTML='<p role="status">Loading the product…</p>';return;}
  if (catalogueStatus==='error') {detailRoot.innerHTML='<p role="status">The product could not load. <button data-action="retry">Try again</button></p>';return;}
  const params=new URLSearchParams(location.search);
  currentProduct=findProduct(params.get('handle')) || products.find(p=>p.id===params.get('id'));
  if(!currentProduct) {detailRoot.innerHTML='<h2>Product not found</h2><p>Return to the collection to see available pieces.</p>';return;}
  const p=currentProduct;
  document.title=p.name+' — ENIGMIST';
  const v=p.variants.find(x=>x.id===selectedVariant);
  const images=p.images.map((img,i)=>'<button class="gallery-thumb" data-gallery="'+i+
    '" aria-label="View product image '+(i+1)+'" aria-pressed="'+(i===selectedImage)+'"><img src="'+
    escapeHtml(img.url)+'" alt="'+escapeHtml(img.alt||p.name)+'"></button>').join('');
  const variantButtons=p.variants.map(x=>'<button data-variant="'+escapeHtml(x.id)+'" aria-pressed="'+
    (x.id===selectedVariant)+'" '+(x.available?'':'disabled')+'>'+escapeHtml(variantLabel(x,p))+
    (x.available?'':' — Sold out')+'</button>').join('');
  detailRoot.innerHTML='<div class="product-layout"><div><button class="zoom-button" data-action="zoom" aria-label="Enlarge product image">'+
    art(p,selectedImage)+'</button><div class="gallery-thumbnails" role="group" aria-label="Product photographs">'+images+
    '</div><p class="muted">Click image to enlarge</p></div><div><span class="eyebrow">Collection 001 / '+
    escapeHtml(p.type)+'</span><h1>'+escapeHtml(p.name)+'</h1><p id="variant-price">'+
    escapeHtml(v?money(v.price,v.currency)+' '+v.currency:priceText(p))+'</p><div class="shopify-description">'+
    safeDescription(p)+'</div><strong>Select option</strong><div class="size-options" role="group" aria-label="Product options">'+
    (variantButtons||'<p>No available options.</p>')+'</div><p id="size-status" role="status" class="muted">'+
    (v?escapeHtml(v.options.map(o=>o.name+': '+o.value).join(' · ')||v.title):'Choose an available option to continue.')+
    '</p><button class="primary" data-action="add" '+(v?.available?'':'disabled')+'>'+ (p.available?'Add to bag':'Sold out')+
    '</button><button data-wish="'+escapeHtml(p.handle)+'" id="detail-wish"></button>'+
    '<details><summary>Shipping and taxes</summary><p>Enter your delivery address at checkout to see shipping options and the final total.</p></details></div></div>';
  const related=document.querySelector('#related');
  related.innerHTML=products.filter(x=>x.handle!==p.handle).map(card).join('');
  if(!related.children.length) related.previousElementSibling.hidden=true;
  updateWish();
}
function show(html, drawer=false) {
  modal.classList.toggle('drawer',drawer);
  modal.innerHTML='<button class="close" data-action="close" aria-label="Close">✕</button>'+html;
  if(!modal.open) modal.showModal();
}
function bag(message='') {
  if(catalogueStatus!=='ready') {show('<h2>Your bag</h2><p>Wait for the collection to finish loading.</p>',true);return;}
  const totals=new Map();
  const rows=cart.map((x,i)=>{
    const found=findVariant(x.variantId); if(!found) return '';
    const {p,variant:v}=found;
    totals.set(v.currency,(totals.get(v.currency)||0)+v.price*x.qty);
    const image=v.image?.url||imageSrc(p);
    return '<div class="cartline"><a href="'+productUrl(p)+'"><img class="cart-thumb" src="'+escapeHtml(image)+
      '" alt="'+escapeHtml(p.name)+'"></a><div class="cart-info"><strong>'+escapeHtml(p.name)+
      '</strong><p class="muted">'+escapeHtml(v.options.map(o=>o.value).join(' / ')||v.title)+' · '+
      escapeHtml(money(v.price*x.qty,v.currency))+'</p><button data-remove="'+i+'">Remove</button></div><div>'+
      '<button data-minus="'+i+'" aria-label="Decrease quantity">−</button> '+x.qty+
      ' <button data-plus="'+i+'" aria-label="Increase quantity" '+(x.qty>=MAX_QTY?'disabled':'')+'>+</button></div></div>';
  }).join('');
  const subtotal=[...totals].map(([currency,total])=>money(total,currency)+' '+currency).join(' + ')||money(0)+' AUD';
  const notice=message|| (changedBag?'Unavailable items were removed from your bag.':'');
  changedBag=false;
  const checkout=cart.length?(ENIGMIST_SHOPIFY.checkoutEnabled?
    '<button class="primary" data-action="checkout" '+(checkoutBusy?'disabled':'')+'>'+
    (checkoutBusy?'Connecting to Shopify…':'Continue to checkout')+'</button>':
    '<button class="primary" disabled>Checkout unavailable on this domain</button>'):'';
  show('<h2>Your bag</h2>'+(notice?'<p class="notice" role="status">'+escapeHtml(notice)+'</p>':'')+
    (rows||'<p>Your bag is empty.</p>')+'<h3>Subtotal: '+escapeHtml(subtotal)+'</h3>'+
    '<p class="muted">Shipping and taxes are calculated at checkout. '+(ENIGMIST_SHOPIFY.checkoutEnabled?
      'Payment is handled by Shopify.':'Checkout is unavailable on this domain.')+'</p>'+checkout,true);
}
window.addEventListener('pageshow', () => {
  if (checkoutBusy) {
    checkoutBusy=false;
    if(modal.open) bag();
  }
});
async function startCheckout() {
  if(checkoutBusy||!cart.length||!ENIGMIST_SHOPIFY.checkoutEnabled) return;
  checkoutBusy=true; bag();
  try {
    const lines=cart.map(x=>({merchandiseId:x.variantId,quantity:x.qty}));
    const url=await createShopifyCheckout(lines);
    location.assign(url);
  } catch (e) {
    checkoutBusy=false;
    bag(e.message||'Checkout is unavailable. Please try again.');
  }
}
if(grid) {
  const b=document.createElement('button');
  b.id='wishlist-toggle';b.className='wishlist-toggle';grid.before(b);
  b.onclick=()=>{savedOnly=!savedOnly;persist();render()};
  search.oninput=render;
  document.querySelectorAll('.filter').forEach(b=>b.onclick=()=>{
    filter=b.dataset.filter;
    document.querySelectorAll('.filter').forEach(x=>{
      x.classList.toggle('active',x===b);x.setAttribute('aria-pressed',String(x===b))
    });render();
  });
}
bagButton.onclick=()=>bag();
document.addEventListener('click',e=>{
  const b=e.target.closest('button'); if(!b||b.disabled) return;
  const d=b.dataset;
  if(d.wish!==undefined) {
    const handle=d.wish;if(!findProduct(handle))return;
    wishlist=wishlist.includes(handle)?wishlist.filter(x=>x!==handle):[...wishlist,handle].slice(0,MAX_ITEMS);
    persist();render();updateWish();document.querySelectorAll('.heart').forEach(h=>{
      const p=findProduct(h.dataset.wish);if(!p)return;
      const saved=wishlist.includes(p.handle);h.textContent=saved?'♥':'♡';h.setAttribute('aria-pressed',String(saved));
      h.setAttribute('aria-label',(saved?'Remove from':'Add to')+' wishlist: '+p.name);
    });
  }
  if(d.variant&&currentProduct){
    const v=currentProduct.variants.find(x=>x.id===d.variant);
    if(v?.available){
      selectedVariant=v.id;
      const i=currentProduct.images.findIndex(x=>x.url===v.image?.url);
      if(i>=0)selectedImage=i;
      renderDetail();
      Array.from(document.querySelectorAll('[data-variant]')).find(el=>el.dataset.variant===selectedVariant)?.focus();
    }
  }
  if(d.gallery!==undefined&&currentProduct){
    const i=Number(d.gallery);if(Number.isInteger(i)&&currentProduct.images[i]){
      selectedImage=i;renderDetail();document.querySelector('[data-gallery="'+i+'"]')?.focus();
    }
  }
  for(const action of ['minus','plus','remove']) if(d[action]!==undefined){
    const i=Number(d[action]);if(!Number.isInteger(i)||i<0||!cart[i]||checkoutBusy)return;
    if(action==='remove')cart.splice(i,1);else if(action==='plus')cart[i].qty=Math.min(MAX_QTY,cart[i].qty+1);
    else if(--cart[i].qty===0)cart.splice(i,1);
    persist();bag();
  }
  if(d.action==='zoom'&&currentProduct)show('<img class="zoom-image" src="'+escapeHtml(imageSrc(currentProduct,selectedImage))+
    '" alt="'+escapeHtml(currentProduct.name)+'">');
  if(d.action==='add'&&currentProduct&&selectedVariant){
    const v=currentProduct.variants.find(x=>x.id===selectedVariant);
    if(!v?.available)return;
    const item=cart.find(x=>x.variantId===v.id);
    if(item)item.qty=Math.min(MAX_QTY,item.qty+1);
    else if(cart.length<MAX_ITEMS)cart.push({variantId:v.id,qty:1});
    persist();bag();
  }
  if(d.action==='close')modal.close();
  if(d.action==='checkout')startCheckout();
  if(d.action==='retry')initialise();
});
async function initialise(){
  catalogueStatus='loading';render();renderDetail();
  try{
    products=await loadShopifyCatalogue();
    wishlist=[...new Set(read(WISH_KEY).filter(handle=>findProduct(handle)))];
    cart=normaliseCart(read(CART_KEY));
    catalogueStatus='ready';render();renderDetail();updateHero();persist();
  }catch(e){
    console.warn('ENIGMIST catalogue unavailable:',e.message);
    catalogueStatus='error';render();renderDetail();
  }
}
initialise();

// VERSION 7 — progressive editorial enhancements
(function editorialExperience(){
 const header=document.querySelector('.site-header');
 const nav=header?.querySelector('nav');
 if(nav){
  nav.id='main-navigation';
  const menu=document.createElement('button');
  menu.type='button';menu.className='menu-toggle';menu.textContent='Menu';
  menu.setAttribute('aria-controls',nav.id);menu.setAttribute('aria-expanded','false');
  header.insertBefore(menu,header.querySelector('#bag'));
  function closeMenu(){nav.classList.remove('menu-open');menu.setAttribute('aria-expanded','false');menu.textContent='Menu'}
  menu.addEventListener('click',()=>{const open=nav.classList.toggle('menu-open');menu.setAttribute('aria-expanded',String(open));menu.textContent=open?'Close':'Menu'});
  nav.addEventListener('click',e=>{if(e.target.closest('a'))closeMenu()});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&nav.classList.contains('menu-open')){closeMenu();menu.focus()}});
 }
 if('IntersectionObserver' in window&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
  const observer=new IntersectionObserver(entries=>{for(const entry of entries){if(entry.isIntersecting){entry.target.classList.add('editorial-visible');observer.unobserve(entry.target)}}},{threshold:.15});
  document.querySelectorAll('.collection-heading,.campaign-copy,.story-content,.manifesto h2').forEach(el=>observer.observe(el));
 }
})();

// VERSION 8 — responsive navigation and image loading
(function mobileOptimisation(){
 const header=document.querySelector('.site-header');
 const menu=header?.querySelector('.menu-toggle');
 const nav=header?.querySelector('nav');
 function closeMenu(){if(menu?.getAttribute('aria-expanded')==='true')menu.click()}
 document.addEventListener('click',e=>{if(header&&!header.contains(e.target))closeMenu()});
 const desktop=matchMedia('(min-width:701px)');
 desktop.addEventListener('change',e=>{if(e.matches)closeMenu()});
 document.querySelector('#bag')?.addEventListener('click',closeMenu);
 const hero=document.querySelector('.hero-visual img');
 if(hero){hero.loading='eager';hero.fetchPriority='high'}
 const mainImage=document.querySelector('#product-detail .product-image');
 if(mainImage){mainImage.loading='eager';mainImage.fetchPriority='high'}
 document.querySelectorAll('img').forEach(img=>{img.decoding='async'});
 modal.addEventListener('click',e=>{if(e.target===modal){const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)modal.close()}});
})();
