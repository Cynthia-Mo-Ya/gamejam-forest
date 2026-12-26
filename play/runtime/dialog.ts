// A few embedded WebViews can draw the scene but lack the dialog top layer.
// Install the fallback only on our own dialogs, including cloned film nodes.
export function showDialog(node:HTMLDialogElement){
  if(typeof node.showModal==='function')return node.showModal();
  if(node.hasAttribute('open'))return;
  document.documentElement.classList.add('legacy-dialog');
  const previous=document.activeElement;
  node.setAttribute('open','');
  node.open=true;
  node.setAttribute('aria-modal','true');
  node.tabIndex=-1;
  const shade=document.createElement('div');
  shade.className='rg-modal-shade';
  if(node.classList.contains('rg-question'))shade.classList.add('rg-question-shade');
  node.before(shade);
  function escape(event:KeyboardEvent){
    if(event.key!=='Escape'||event.defaultPrevented)return;
    if([...document.querySelectorAll('dialog[open]')].pop()!==node)return;
    event.preventDefault();
    const cancel=new Event('cancel',{cancelable:true});
    if(node.dispatchEvent(cancel)&&!node.oncancel)node.close();
  }
  node.close=()=>{
    if(!node.open)return;
    node.open=false;
    node.removeAttribute('open');
    shade.remove();
    node.removeEventListener('keydown',escape);
    if(previous instanceof HTMLElement)previous.focus({preventScroll:true});
    node.dispatchEvent(new Event('close'));
  };
  node.addEventListener('keydown',escape);
  (node.querySelector<HTMLElement>('[autofocus]')??node).focus({preventScroll:true});
}
