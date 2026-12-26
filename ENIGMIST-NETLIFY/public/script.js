const money = n => new Intl.NumberFormat('en-AU', {style:'currency',currency:'AUD'}).format(n);
const sizes = ['S','M','L','XL','XXL'];
// Preview-only limits; real checkout must enforce its own server-side rules.
const MAX_PREVIEW_QTY = 10;
const MAX_STORAGE_CHARS = 65536;
const MAX_STORED_ITEMS = 250;
const findProduct = id => products.find(p => p.id === id);
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g,
  c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
function imageSrc(p){
  const path = productImages[p.id];
  // Only allow local product image paths in the static catalogue.
  return typeof path === 'string' && /^images\/products\/[a-z0-9_-]+\.(?:png|jpe?g|webp|avif)$/i.test(path)
    ? path : 'images/brand/identity.png';
}
const modal = document.querySelector('#modal');
const grid = document.querySelector('#products');
const search = document.querySelector('#search');
const detailRoot = document.querySelector('#product-detail');
let filter = 'All', selectedSize = '', currentProduct = null, savedOnly = false;
function read(key){
  try {
    const raw = localStorage.getItem(key);
    if (!raw || raw.length > MAX_STORAGE_CHARS) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, MAX_STORED_ITEMS) : [];
  } catch { return []; }
}
function normaliseCart(items){
  const valid = new Map();
  for(const x of items){
    if(!x || typeof x !== 'object' || !findProduct(x.id) ||
       !sizes.includes(x.size) || !Number.isSafeInteger(x.qty) || x.qty < 1) continue;
    const key = x.id + ':' + x.size;
    const prior = valid.get(key)?.qty || 0;
    valid.set(key, {id:x.id, size:x.size, qty:Math.min(MAX_PREVIEW_QTY, prior + Math.min(x.qty, MAX_PREVIEW_QTY))});
  }
  return [...valid.values()];
}
let cart=normaliseCart(read('enigmist-preview-cart-v1'));
let wishlist=[...new Set(read('enigmist-wishlist-v1').filter(id=>findProduct(id)))];
function persist(){try{localStorage.setItem('enigmist-preview-cart-v1',JSON.stringify(cart));localStorage.setItem('enigmist-wishlist-v1',JSON.stringify(wishlist))}catch{}document.querySelector('#bag').textContent=`Bag (${cart.reduce((s,x)=>s+x.qty,0)})`;const b=document.querySelector('#wishlist-toggle');if(b){b.textContent=`${savedOnly?'Show all':'Wishlist'} (${wishlist.length})`;b.setAttribute('aria-pressed',String(savedOnly))}}
const descriptions = {
  11: 'A washed-black oversized hoodie concept with the ENIGMIST cipher emblem as a minimal chest print.',
  12: 'An ivory oversized T-shirt concept featuring our custom serif ENIGMIST wordmark.'
};
function url(p){return `product.html?id=${encodeURIComponent(p.id)}`}
function art(p){return `<div class="art"><img class="product-image" src="${imageSrc(p)}" alt="${escapeHtml(p.name)} ${escapeHtml(p.type)}" loading="lazy"></div>`}
function heart(p){const saved=wishlist.includes(p.id);return `<button class="heart" data-wish="${p.id}" aria-label="${saved?'Remove from':'Add to'} wishlist: ${escapeHtml(p.name)}" aria-pressed="${saved}">${saved?'♥':'♡'}</button>`}
function card(p){return `<article class="product"><a href="${url(p)}">${art(p)}<h3>${escapeHtml(p.name)}</h3><span class="muted">${escapeHtml(p.type)} · ${money(p.price)} AUD · Concept</span></a>${heart(p)}</article>`}
function render(){if(!grid)return;const q=search.value.toLowerCase().trim();grid.innerHTML=products.filter(p=>(filter==='All'||p.type===filter)&&(!savedOnly||wishlist.includes(p.id))&&(p.name+' '+p.theme+' '+p.type).toLowerCase().includes(q)).map(card).join('')||'<p>No matching products.</p>'}
function renderDetail(){if(!detailRoot)return;const id=new URLSearchParams(location.search).get('id');currentProduct=products.find(p=>String(p.id)===id);if(!currentProduct){detailRoot.innerHTML='<h2>Product not found.</h2><p>Return to the collection to explore our designs.</p>';return}const p=currentProduct;document.title=`${p.name} — ENIGMIST`;detailRoot.innerHTML=`<div class="product-layout"><div><button class="zoom-button" data-zoom="${p.id}" aria-label="Enlarge garment image">${art(p)}</button><p class="muted">Click image to enlarge · Concept mockup</p></div><div><span class="eyebrow">Collection 001 / ${escapeHtml(p.type)}</span><h1>${escapeHtml(p.name)}</h1><p>${money(p.price)} AUD <small class="muted">Indicative price</small></p><p>${escapeHtml(descriptions[p.id])}</p><p class="muted">${escapeHtml(p.theme)} · Concept garment</p><strong>Select size</strong><div class="size-options" role="group" aria-label="Size">${sizes.map(s=>`<button data-size="${s}" aria-pressed="false">${s}</button>`).join('')}</div><p id="size-status" role="status" class="muted">Choose a size to continue.</p><button class="primary" data-add="${p.id}" disabled>Add to preview bag</button><button data-wish="${p.id}" id="detail-wish"></button><details><summary>Size guide</summary><p>Sizes S–XXL are proposed. Actual garment measurements and fit will be confirmed after supplier sampling. This is not a final sizing chart.</p></details><details><summary>Garment details</summary><p>Illustrated graphic print concept. Fabric, weight, print method and care instructions are not yet confirmed.</p></details><details><summary>Shipping and returns</summary><p>Pre-launch preview only. No orders or payments are accepted.</p></details></div></div>`;document.querySelector('#related').innerHTML=products.filter(x=>x.id!==p.id).map(card).join('');updateWish()}
function updateWish(){const b=document.querySelector('#detail-wish');if(b&&currentProduct){const saved=wishlist.includes(currentProduct.id);b.textContent=saved?'♥ Saved to wishlist':'♡ Save to wishlist';b.setAttribute('aria-pressed',String(saved))}}
function show(html,drawer=false){modal.classList.toggle('drawer',drawer);modal.innerHTML='<button class="close" data-action="close" aria-label="Close">✕</button>'+html;if(!modal.open)modal.showModal()}
function bag(){const total=cart.reduce((s,x)=>s+products.find(p=>p.id===x.id).price*x.qty,0);show(`<h2>Your preview bag</h2>${cart.map((x,i)=>{const p=products.find(p=>p.id===x.id);return `<div class="cartline"><a href="${url(p)}"><img class="cart-thumb" src="${imageSrc(p)}" alt="${escapeHtml(p.name)}"></a><div class="cart-info"><strong>${escapeHtml(p.name)}</strong><p class="muted">Size ${x.size} · ${money(p.price*x.qty)}</p><button data-remove="${i}">Remove</button></div><div><button data-minus="${i}" aria-label="Decrease quantity">−</button> ${x.qty} <button data-plus="${i}" aria-label="Increase quantity" ${x.qty>=MAX_PREVIEW_QTY?'disabled':''}>+</button></div></div>`}).join('')||'<p>Your bag is empty.</p>'}<h3>Subtotal: ${money(total)} AUD</h3><p class="muted">Concept prices only. Shipping and taxes are not calculated. Preview limit: 10 per product and size. No orders are accepted.</p>${cart.length?'<button class="primary" data-action="checkout">Preview checkout</button>':''}`,true)}
if(grid){const b=document.createElement('button');b.id='wishlist-toggle';b.className='wishlist-toggle';grid.before(b);b.onclick=()=>{savedOnly=!savedOnly;persist();render()};search.oninput=render;document.querySelectorAll('.filter').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;document.querySelectorAll('.filter').forEach(x=>{x.classList.toggle('active',x===b);x.setAttribute('aria-pressed',String(x===b))});render()})}
document.querySelector('#bag').onclick=bag;
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;
if(d.wish){const id=Number(d.wish);if(!findProduct(id))return;wishlist=wishlist.includes(id)?wishlist.filter(x=>x!==id):[...wishlist,id];persist();render();updateWish();document.querySelectorAll('.heart').forEach(h=>{const saved=wishlist.includes(Number(h.dataset.wish));h.textContent=saved?'♥':'♡';h.setAttribute('aria-pressed',String(saved));h.setAttribute('aria-label',`${saved?'Remove from':'Add to'} wishlist: ${products.find(p=>p.id===Number(h.dataset.wish)).name}`)})}
if(d.size){if(!currentProduct||!sizes.includes(d.size))return;selectedSize=d.size;document.querySelectorAll('[data-size]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));document.querySelector('[data-add]').disabled=false;document.querySelector('#size-status').textContent=`Selected size: ${selectedSize}`}
if(d.zoom){const p=findProduct(Number(d.zoom));if(!p)return;show(`<img class="zoom-image" src="${imageSrc(p)}" alt="Enlarged ${escapeHtml(p.name)}">`)}
if(d.add&&sizes.includes(selectedSize)){const id=Number(d.add);if(!currentProduct||currentProduct.id!==id||!findProduct(id))return;const x=cart.find(x=>x.id===id&&x.size===selectedSize);if(x)x.qty=Math.min(MAX_PREVIEW_QTY,x.qty+1);else cart.push({id,size:selectedSize,qty:1});persist();bag()}
for(const action of ['minus','plus','remove']){if(d[action]!==undefined){const i=Number(d[action]);if(!Number.isSafeInteger(i)||i<0||!cart[i])continue;if(action==='remove')cart.splice(i,1);else if(action==='plus')cart[i].qty=Math.min(MAX_PREVIEW_QTY,cart[i].qty+1);else if(--cart[i].qty===0)cart.splice(i,1);persist();bag()}}
if(d.action==='close')modal.close();if(d.action==='checkout')show('<h2>Demo checkout</h2><p class="notice">Demonstration only. No payment, personal information or order will be collected.</p><button data-action="back">Return to bag</button>',true);if(d.action==='back')bag()});
render();renderDetail();persist();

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
