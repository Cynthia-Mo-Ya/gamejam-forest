import {element} from './hud-elements.ts';

export function createSettings(manual:HTMLDialogElement,audio:{enable(active:boolean):void}){
  let enabled = true;
  const settings=element(manual,'.rg-settings');
  const sensitivity=element<HTMLInputElement>(settings,'input[type=range]');
  const menuSound=element<HTMLButtonElement>(settings,'.rg-menu-sound');
  const camera=element(settings,'.rg-menu-camera');
  const firstPerson=element<HTMLInputElement>(camera,'[value=first]'),thirdPerson=element<HTMLInputElement>(camera,'[value=third]');
  let pulseView=false;
  menuSound.onclick=()=>toggleSound();
  camera.onchange=()=>{pulseView=!pulseView};
  function showSensitivity(){
    const progress=(sensitivity.valueAsNumber-Number(sensitivity.min))/(Number(sensitivity.max)-Number(sensitivity.min));
    sensitivity.style.setProperty('--progress',progress*100+'%');
    element<HTMLOutputElement>(settings,'output').textContent=sensitivity.value+'%';
  }
  sensitivity.oninput=showSensitivity;
  showSensitivity();
  const showSound = () => {
    menuSound.textContent=enabled?'开启':'关闭';
    menuSound.setAttribute('aria-pressed',String(enabled));
  };
  showSound();
  const toggleSound = () => {
    enabled = !enabled;
    showSound();
    audio.enable(enabled);
  };
  return {
    toggleSound,
    get sensitivity(){return sensitivity.valueAsNumber/100},
    // A title choice survives the film, face editor and tutorial.
    takeViewChange(){
      if(!pulseView||manual.open)return false;
      pulseView=false;
      return true;
    },
    showView(third:boolean){
      const perspective=third?thirdPerson:firstPerson;
      if(!pulseView&&!perspective.checked)perspective.checked=true;
    }
  };
}
