import * as T from './vendor/three.module.min.js';
import {copySkin} from './copy-skin.js';
import {logger,poseImpact} from './logger.js';
import {createArms} from './arms.js';
import {vehicleModel} from './vehicle-models.js';
import {deckHeight} from './fleet.js';
import {truckBase,truckPitch} from './tailgate.js';
import {carryTarget} from './carry.js';
import {bindFace} from './portrait.js';
import {normalizeFace} from './face-config.js';
import {denimPose,repelSkill} from './denim-action.js';
import {followCloud} from './denim-effects.js';

const {PI,cos,sin}=Math;

function makeNameTag(name,colorHex,isHost){
  const canvas=document.createElement('canvas');
  canvas.width=320;canvas.height=80;
  const ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,canvas.width,canvas.height);

  const label=(isHost?'★ ':'')+name;
  ctx.font='700 30px ui-rounded, "Microsoft YaHei", system-ui, sans-serif';
  const textW=Math.min(250,ctx.measureText(label).width);
  const pillW=textW+56;
  const pillH=46;
  const px=(canvas.width-pillW)/2;
  const py=(canvas.height-pillH)/2;

  ctx.fillStyle='rgba(16, 52, 45, 0.86)';
  ctx.strokeStyle='rgba(255, 224, 150, 0.75)';
  ctx.lineWidth=3;
  ctx.beginPath();
  ctx.roundRect(px,py,pillW,pillH,23);
  ctx.fill();
  ctx.stroke();

  const hex='#'+((colorHex??0x58c4ff)&0xffffff).toString(16).padStart(6,'0');
  ctx.fillStyle=hex;
  ctx.beginPath();
  ctx.arc(px+22,py+pillH/2,8,0,PI*2);
  ctx.fill();

  ctx.fillStyle='#fff6dc';
  ctx.textBaseline='middle';
  ctx.textAlign='left';
  ctx.fillText(label,px+38,py+pillH/2+1,246);

  const tex=new T.CanvasTexture(canvas);
  tex.colorSpace=T.SRGBColorSpace;
  const mat=new T.SpriteMaterial({map:tex,transparent:true,depthTest:false,depthWrite:false});
  const sprite=new T.Sprite(mat);
  sprite.scale.set(2.1,.52,1);
  sprite.renderOrder=10;
  return {sprite,tex,mat};
}

export function createRemotePlayers(scene,layout,g,playerAsset,vehicles,logFactory,contact,baseBodyMaterial,faceArt,toolModels){
  const views=new Map();

  function createView(peer){
    const root=copySkin(playerAsset.scene);
    const body=root.getObjectByName('DoudouBody');
    if(body&&baseBodyMaterial)body.material=baseBodyMaterial.clone();
    else if(body?.material)body.material=body.material.clone();
    // Each player's cut-out mask changes when that player swaps jeans.
    body.geometry=body.geometry.clone();
    const rig=logger({scene:root,animations:playerAsset.animations});
    const paintFace=body&&faceArt?bindFace(body,document.createElement('canvas')):null;
    rig.color.setHex(peer.color??0x58c4ff);
    scene.add(root);

    const tag=makeNameTag(peer.name,peer.color,peer.isHost);
    scene.add(tag.sprite);

    const shadow=new T.Mesh(
      new T.PlaneGeometry(2,2),
      new T.MeshBasicMaterial({map:contact,color:0x221308,transparent:true,opacity:.55,depthWrite:false})
    );
    shadow.rotation.x=-PI/2;
    shadow.scale.set(.65,.45,1);
    scene.add(shadow);

    const board=vehicleModel(vehicles,1);
    board.visible=false;
    scene.add(board);

    return {
      rig,root,tag,shadow,board,arms:createArms(rig,toolModels),cloud:followCloud(scene,root),paintFace,lastFaceKey:'',
      truckMesh:null,truckRide:0,
      carryMesh:null,carryKind:null,
      lastName:peer.name,lastHost:peer.isHost,lastColor:peer.color,
    };
  }

  function disposeView(v){
    v.root.removeFromParent();
    v.tag.sprite.removeFromParent();
    v.tag.tex.dispose();
    v.tag.mat.dispose();
    v.shadow.removeFromParent();
    v.shadow.geometry.dispose();
    v.shadow.material.dispose();
    v.board.removeFromParent();
    v.cloud.dispose();
    v.root.traverse(o=>{
      if(o.isInstancedMesh)o.dispose();
      if(o.isSkinnedMesh)o.skeleton.dispose();
      if(o.isMesh){o.geometry.dispose();o.material.dispose()}
    });
    if(v.truckMesh)v.truckMesh.removeFromParent();
    if(v.carryMesh)v.carryMesh.removeFromParent();
  }

  function update(peers,dt){
    if(!peers){
      for(const [id,v] of views){disposeView(v);views.delete(id)}
      return;
    }
    for(const [id,v] of [...views.entries()]){
      if(!peers.has(id)){disposeView(v);views.delete(id)}
    }
    for(const [id,peer] of peers){
      let v=views.get(id);
      if(!v){
        v=createView(peer);
        views.set(id,v);
      }
      if(v.lastName!==peer.name||v.lastHost!==peer.isHost||v.lastColor!==peer.color){
        v.tag.sprite.removeFromParent();
        v.tag.tex.dispose();v.tag.mat.dispose();
        v.tag=makeNameTag(peer.name,peer.color,peer.isHost);
        scene.add(v.tag.sprite);
        v.rig.color.setHex(peer.color??0x58c4ff);
        v.lastName=peer.name;v.lastHost=peer.isHost;v.lastColor=peer.color;
      }

      const st=peer.current;
      // 同步队友的表情与肤色
      if(v.paintFace&&faceArt){
        const face=normalizeFace(st.face);
        const key=JSON.stringify(face);
        if(key!==v.lastFaceKey){
          v.lastFaceKey=key;
          v.paintFace(face,faceArt);
        }
      }
      // 载具渲染
      if(st.truck){
        if(v.truckRide!==st.truck.ride){
          if(v.truckMesh)v.truckMesh.removeFromParent();
          v.truckMesh=vehicleModel(vehicles,st.truck.ride);
          v.truckRide=st.truck.ride;
          scene.add(v.truckMesh);
        }
        v.truckMesh.visible=true;
        v.truckMesh.position.set(st.truck.x-96,truckBase(layout,st.truck),st.truck.y-64);
        v.truckMesh.rotation.set(st.truck.lean||0,-st.truck.yaw,truckPitch(layout,st.truck),'YXZ');
        v.truckMesh.userData.update?.(st.truck,dt);
      }else if(v.truckMesh){
        v.truckMesh.visible=false;
      }

      // 滑板渲染
      if(st.skating){
        v.board.visible=true;
        const z=g(st.x,st.y)+(st.air||0);
        v.board.position.set(st.x-96,z,st.y-64);
        v.board.rotation.set(0,-(st.riderYaw??st.yaw),0,'YXZ');
      }else if(st.skateboard&&!st.rideHome){
        v.board.visible=true;
        const sb=st.skateboard;
        v.board.position.set(sb.x-96,g(sb.x,sb.y)-.055,sb.y-64);
        v.board.rotation.set(0,-sb.yaw,0,'YXZ');
      }else{
        v.board.visible=false;
      }

      // 角色位置与姿态
      const z=g(st.x,st.y)+(st.air||0)+(st.skating?deckHeight:0);
      const dx=st.x-96,dz=st.y-64;
      v.root.visible=!st.driving||(v.truckRide>0&&v.truckRide<5);
      v.root.position.set(dx,z-.05,dz);
      v.root.rotation.set(0,PI/2-(st.skating?(st.riderYaw??st.yaw):st.yaw),0,'YXZ');

      if(st.driving&&v.truckMesh){
        const seat=v.truckMesh.userData.seat||[0,.9,0];
        v.root.position.set(...seat);
        v.truckMesh.localToWorld(v.root.position);
        if(v.truckRide!==1)v.root.position.y-=.64;
        v.root.rotation.set(0,PI/2-st.truck.yaw,0,'YXZ');
      }

      if(st.dodge>0){
        const lunge=sin(PI*st.dodge/.32);
        v.root.rotation.z+=.48*sin(st.dodgeYaw-st.yaw)*lunge;
        v.root.rotation.x+=.34*cos(st.dodgeYaw-st.yaw)*lunge;
        v.root.position.y+=.1*lunge;
      }
      const special=st.repelTime>0&&!st.flip&&repelSkill(st)>=2?denimPose(st):null;
      if(special)v.root.rotation.y=PI/2-special.yaw+PI;
      else if(st.repelTime>0&&!st.flip){
        v.root.rotation.y=PI/2-(st.repelYaw??st.yaw)+PI;
        v.root.position.y+=.22*sin(PI*(1-st.repelTime/.72));
      }

      poseImpact(v.root,st.reaction);
      st.thirdPerson=true;
      st.carrying=st.carryingKind?{radius:st.carryingRadius}:null;
      v.arms(dt,st,st.speed||0,0,performance.now()/1000,16/9);
      v.cloud(st,dx,z,dz);

      // 扛木渲染
      if(st.carryingKind){
        if(v.carryKind!==st.carryingKind){
          if(v.carryMesh)v.carryMesh.removeFromParent();
          v.carryMesh=logFactory(st.carryingKind);
          const scale=(st.carryingRadius||.21)/.205;
          v.carryMesh.scale.set(1,scale,scale);
          v.carryKind=st.carryingKind;
          scene.add(v.carryMesh);
        }
        const yaw=st.riderYaw??st.yaw,c=cos(yaw),sn=sin(yaw);
        const {front,right,height}=carryTarget(st.carryingRadius||.21);
        v.carryMesh.visible=true;
        v.carryMesh.position.set(
          st.x+c*front-sn*right-96,
          g(st.x,st.y)+(st.air||0)+height+(st.skating?deckHeight:0),
          st.y+sn*front+c*right-64
        );
        v.carryMesh.rotation.set(0,-yaw,0,'YXZ');
      }else if(v.carryMesh){
        v.carryMesh.visible=false;
      }

      // 贴地阴影
      v.shadow.visible=!st.driving;
      v.shadow.position.set(dx,g(st.x,st.y)+.02,dz);

      // 头顶昵称铭牌
      const tagY=st.driving&&v.truckMesh?v.truckMesh.position.y+(v.truckRide>=5?3.6:2.4):z+2.28;
      v.tag.sprite.position.set(
        st.driving&&st.truck?st.truck.x-96:dx,
        tagY,
        st.driving&&st.truck?st.truck.y-64:dz
      );
    }
  }

  return {update};
}
