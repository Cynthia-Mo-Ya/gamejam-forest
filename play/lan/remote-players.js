import * as T from '../vendor/three.module.min.js';
import {copySkin} from '../render/actors/copy-skin.js';
import {denimGeometry} from '../render/actors/denim-geometry.js';
import {copyWearer} from '../render/actors/denim.js';
import {meshResources,releaseClone,releaseModel} from '../render/release-view.js';
import {logger,poseImpact,poseDefeat,poseRescue} from '../render/actors/logger.js';
import {createArms,seatRider} from '../render/actors/arms.js';
import {riderBoard,vehicleModel} from '../render/vehicle-models.js';
import {board,deckHeight} from '../../packages/gameplay/fleet.ts';
import {truckBase,truckPitch} from '../../packages/gameplay/tailgate.ts';
import {carryTarget} from '../../packages/gameplay/carry.ts';
import {bindFace} from '../render/actors/portrait.js';
import {normalizeFace} from '../../packages/gameplay/face-config.ts';
import {denimPose,repelSkill} from '../../packages/gameplay/denim-action.js';
import {followCloud} from '../render/actors/denim-effects.js';
import {playerHitEffect} from '../render/actors/hit-effects.js';
import {createPetView} from '../render/actors/stock-view.js';
import {skateTrails} from '../render/actors/skate-trails.js';

const {PI,cos,sin}=Math;

// All remote decks clone the same asset. Keep the original transforms for
// wheel spin, tricks and trails, but submit each rigid part only once.
function boardInstances(scene,capacity){
  const batches=[],parts=new WeakMap();
  let count=0;
  return {
    add(model){
      if(count>=capacity)return; // Overflow uses the ordinary model.
      let meshes=parts.get(model);
      if(!meshes){
        meshes=[];
        model.traverse(o=>{if(o.isMesh)meshes.push(o)});
        parts.set(model,meshes);
        if(!batches.length)for(const part of meshes){
          const batch=new T.InstancedMesh(part.geometry,part.material,capacity);
          batch.castShadow=part.castShadow;
          batch.receiveShadow=part.receiveShadow;
          batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
          batches.push(batch);
          scene.add(batch);
        }
      }
      model.updateMatrixWorld(true);
      for(let i=0;i<meshes.length;i++)batches[i].setMatrixAt(count,meshes[i].matrixWorld);
      model.visible=false;
      count++;
    },
    finish(){
      for(const batch of batches){
        batch.visible=count>0;
        batch.count=count;
        batch.instanceMatrix.needsUpdate=true;
        if(count)batch.computeBoundingSphere();
      }
      count=0;
    },
    dispose(){
      for(const batch of batches)releaseClone(batch);
    }
  };
}

function makeNameTag(name,isHost){
  const canvas=document.createElement('canvas');
  canvas.width=320;canvas.height=80;
  const ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,canvas.width,canvas.height);

  const label=(isHost?'★ ':'')+name;
  ctx.font='700 34px ui-rounded, "Microsoft YaHei", system-ui, sans-serif';
  ctx.textBaseline='middle';
  ctx.textAlign='center';
  ctx.lineJoin='round';
  ctx.strokeStyle='#000';
  ctx.lineWidth=5;
  ctx.strokeText(label,canvas.width/2,canvas.height/2+1,294);
  ctx.fillStyle='#fff';
  ctx.fillText(label,canvas.width/2,canvas.height/2+1,294);

  const tex=new T.CanvasTexture(canvas);
  tex.colorSpace=T.SRGBColorSpace;
  const mat=new T.SpriteMaterial({map:tex,transparent:true,depthTest:false,depthWrite:false});
  const sprite=new T.Sprite(mat);
  sprite.scale.set(2.1,.52,1);
  sprite.renderOrder=10;
  // Three.js sprites share their quad geometry across the entire scene.
  return {sprite,dispose(){
    releaseClone(sprite);
    mat.dispose();
    tex.dispose();
  }};
}

export function createRemotePlayers({scene,layout,ground:g,playerAsset,vehicles,logFactory,
  contact,baseBodyMaterial,faceArt,toolModels,camera,feet,roof,pets,cable,reducedMotion}){
  const views=new Map(),baked={};
  let boards;
  const shared=meshResources(vehicles[board.id],meshResources(playerAsset.scene));
  meshResources(scene.getObjectByName('River_Current'),shared);
  for(const part of Object.values(denimGeometry()).flat())shared.add(part);

  function createView(peer){
    const root=copySkin(playerAsset.scene);
    const body=root.getObjectByName('DoudouBody');
    if(body&&baseBodyMaterial)body.material=baseBodyMaterial.clone();
    else if(body?.material)body.material=body.material.clone();
    // Each player's cut-out mask changes when that player swaps jeans.
    body.geometry=copyWearer(body.geometry);
    const rig=logger({scene:root,animations:playerAsset.animations},camera,baked);
    // Register the scene fog before adding the face shader, in the same
    // order as the host. WebGL can then reuse the host's compiled program.
    scene.add(root);
    const paintFace=body&&faceArt?bindFace(body,document.createElement('canvas')):null;
    rig.color.setHex(peer.color??0x58c4ff);

    const tag=makeNameTag(peer.name,peer.isHost);
    scene.add(tag.sprite);

    const shadow=feet.create(.55);
    scene.add(shadow);

    const board=new T.Group();
    const showBoard=riderBoard(board,vehicles,g,contact,roof);
    scene.add(board);

    return {
      rig,root,tag,shadow,board,showBoard,head:root.getObjectByName('Head'),
      arms:createArms(rig,toolModels),cloud:null,paintFace,lastFaceKey:'',
      hit:null,
      partner:createPetView(scene,pets,feet),
      trail:null,cableRide:null,
      truckMesh:null,truckRide:0,
      carryMesh:null,carryKind:null,
      lastName:peer.name,lastHost:peer.isHost,lastColor:peer.color,
    };
  }

  function disposeView(v){
    v.tag.dispose();
    releaseModel(v.shadow);
    releaseModel(v.board,shared);
    v.cloud?.dispose();
    v.hit?.dispose();
    v.partner.dispose();
    v.trail?.dispose();
    v.cableRide?.dispose();
    v.arms.dispose();
    releaseModel(v.root,shared);
    v.paintFace?.dispose();
    if(v.truckMesh)releaseClone(v.truckMesh);
    if(v.carryMesh)releaseClone(v.carryMesh);
  }

  function update(peers,dt,local,localCart,photo=false,boardViewer=null){
    const crowded=peers?.size>=11;
    if(crowded)boards??=boardInstances(scene,128);
    if(boards&&!peers?.size){
      boards.dispose();
      boards=null;
    }
    if(!peers){
      for(const [id,v] of views){disposeView(v);views.delete(id)}
      return;
    }
    for(const [id,v] of views){
      if(!peers.has(id)){disposeView(v);views.delete(id)}
    }
    // Joining a busy room can otherwise build and upload every skinned rig
    // in one frame. Bound setup work even when 31 players arrive together,
    // never queuing stale poses. Keep photos, seats and rescues immediate.
    let remaining=crowded?1:Math.max(2,Math.ceil(peers.size/3));
    let next;
    if(crowded&&!photo&&views.size<peers.size&&Number.isFinite(local?.x)){
      let nearest=Infinity;
      for(const [id,peer] of peers){
        if(peer.lastSeen===null||views.has(id))continue;
        const distance=(peer.current.x-local.x)**2+(peer.current.y-local.y)**2;
        if(distance<nearest){nearest=distance;next=id}
      }
    }
    for(const [id,peer] of peers){
      if(peer.lastSeen===null)continue;
      let v=views.get(id);
      if(!v){
        const st=peer.current;
        if((next!==undefined?id!==next:remaining<=0)&&!photo&&!st.driving&&!st.passenger&&!st.rescue&&!st.defeat&&
           id!==local?.passenger&&id!==local?.rescue?.targetId)continue;
        remaining--;
        v=createView(peer);
        views.set(id,v);
      }
      if(v.lastName!==peer.name||v.lastHost!==peer.isHost){
        v.tag.dispose();
        v.tag=makeNameTag(peer.name,peer.isHost);
        scene.add(v.tag.sprite);
        v.lastName=peer.name;v.lastHost=peer.isHost;
      }
      if(v.lastColor!==peer.color){
        v.rig.color.setHex(peer.color??0x58c4ff);
        v.lastColor=peer.color;
      }

      const st=peer.current;
      v.partner.update(st,st.paused?0:dt,local);
      // 同步队友的表情与肤色
      if(v.paintFace&&faceArt&&v.lastFace!==st.face){
        v.lastFace=st.face;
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
          if(v.truckMesh)releaseClone(v.truckMesh);
          v.truckMesh=vehicleModel(vehicles,st.truck.ride);
          v.truckRide=st.truck.ride;
          scene.add(v.truckMesh);
        }
        v.truckMesh.visible=id!==local?.passenger||local.thirdPerson;
        v.truckMesh.position.set(st.truck.x-96,truckBase(layout,st.truck),st.truck.y-64);
        v.truckMesh.rotation.set(st.truck.lean||0,-st.truck.yaw,truckPitch(layout,st.truck),'YXZ');
        v.truckMesh.userData.update?.(st.truck,dt);
      }else if(v.truckMesh){
        v.truckMesh.visible=false;
      }

      // Match the companion range. A parked board, truck or pet can still
      // be near us even when its owner is across the valley.
      const selectable=boardViewer?.starterBoard&&st.skateboard?.starter;
      const viewer=selectable?boardViewer:null;
      const distant=crowded&&!photo&&local&&!st.driving&&!st.passenger&&!st.rideHome&&
        !v.cableRide&&!st.defeat&&!st.rescue&&id!==local.passenger&&id!==local.rescue?.targetId&&
        (st.x-local.x)**2+(st.y-local.y)**2>80**2;
      if(distant){
        if(v.root.parent){
          v.root.removeFromParent();
          v.root.visible=v.shadow.visible=v.tag.sprite.visible=false;
          if(v.carryMesh)v.carryMesh.visible=false;
          v.trail?.(st,null,0);
          v.cloud?.({gasLeft:0});
        }
        v.showBoard(st,v.root,dt,viewer,boards);
        continue;
      }
      if(!v.root.parent)scene.add(v.root);
      // 角色位置与姿态
      const z=g(st.x,st.y)+(st.air||0)+(st.skating?deckHeight:0);
      const dx=st.x-96,dz=st.y-64;
      // Remote poses are snapshots without the local view preference. The
      // trail renderer still needs the third-person rig while they flip.
      st.thirdPerson=true;
      v.root.visible=true;
      v.root.position.set(dx,z-.05,dz);
      v.root.rotation.set(0,PI/2-(st.skating?(st.riderYaw??st.yaw):st.yaw),0,'YXZ');

      if(st.dodge>0){
        const lunge=sin(PI*st.dodge/.32);
        v.root.rotation.z+=.48*sin(st.dodgeYaw-st.yaw)*lunge;
        v.root.rotation.x+=.34*cos(st.dodgeYaw-st.yaw)*lunge;
        v.root.position.y+=.1*lunge;
      }
      const deck=v.showBoard(st,v.root,dt,viewer,boards);
      if(deck&&st.trick&&!reducedMotion.matches)v.trail??=skateTrails(scene,camera,reducedMotion);
      v.trail?.(st,deck,st.paused?0:dt);
      const special=st.repelTime>0&&!st.flip&&repelSkill(st)>=2?denimPose(st):null;
      if(special)v.root.rotation.y=PI/2-special.yaw+PI;
      else if(st.repelTime>0&&!st.flip){
        v.root.rotation.y=PI/2-(st.repelYaw??st.yaw)+PI;
        v.root.position.y+=.22*sin(PI*(1-st.repelTime/.72));
      }

      poseImpact(v.root,st.reaction);
      const down=st.defeat&&!st.hp;
      if(st.rescue)poseRescue(v.root,st,g);
      v.shadow.visible=!st.driving&&!st.passenger&&!st.rideHome;
      feet.place(v.shadow,st,v.root);
      if(down)poseDefeat(v.root,v.shadow,st,g);
      // Choose the passenger's leg pose from the driver's vehicle.
      st.passengerTruck=st.passenger
        ?(st.passenger===local?.playerId?local.truck:peers.get(st.passenger)?.current.truck)
        :null;
      st.carrying=st.carryingKind?{radius:st.carryingRadius}:null;

      // Keep each remote cabin independent. Its state is a spline progress,
      // so a late join does not need to replay a ten-second ride.
      if(Number.isFinite(st.rideHome?.progress)){
        v.cableRide??=cable?.createRide();
        v.cableRide?.update(st,v.root,st.truck&&v.truckMesh);
      }else if(v.cableRide){
        // Keep the pair through a missing progress sample. Once the ride
        // ends, remove its idle scene nodes and retain only the shared assets.
        if(st.rideHome)v.cableRide.update(st,null,null);
        else{
          v.cableRide.dispose();
          v.cableRide=null;
        }
      }

      // 扛木渲染
      if(st.carryingKind){
        if(v.carryKind!==st.carryingKind){
          if(v.carryMesh)releaseClone(v.carryMesh);
          v.carryMesh=logFactory(st.carryingKind);
          v.carryKind=st.carryingKind;
          scene.add(v.carryMesh);
        }
        const yaw=st.riderYaw??st.yaw,c=cos(yaw),sn=sin(yaw);
        const {front,right,height}=carryTarget(st.carryingRadius||.21);
        const scale=(st.carryingRadius||.21)/.205;
        v.carryMesh.scale.set(1,scale,scale);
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
      const time=Number.isFinite(peer.playAt)?peer.playAt:performance.now();
      v.arms(dt,st,st.speed||0,0,time/1000,16/9,null,v.carryMesh);
      if(st.gasLeft>0)v.cloud??=followCloud(scene,v.root);
      v.cloud?.(st,dx,z,dz);

      // 头顶昵称铭牌
      // The low defeat camera can be right behind a helper's head. A
      // depth-independent nameplate here could fill the entire screen.
      v.tag.sprite.visible=!photo&&id!==local?.rescue?.targetId&&
        !(local?.defeat&&Math.hypot(st.x-local.x,st.y-local.y)<3.5);
      if(down||st.rescue){
        v.head.getWorldPosition(v.tag.sprite.position);
        v.tag.sprite.position.y+=down?.72:1.16;
        continue;
      }
      if(st.rideHome){
        v.tag.sprite.position.copy(v.root.position);
        v.tag.sprite.position.y+=2.28;
      }else v.tag.sprite.position.set(dx,z+2.28,dz);
    }
    boards?.finish();
    // All chassis now have this frame's transform, even if the passenger
    // joined first. Use it for both seats instead of interpolating twice.
    for(const {id,current,lastSeen} of peers.values()){
      if(lastSeen===null||!views.has(id))continue;
      if((current.driving||current.passenger)&&!current.rideHome){
        const v=views.get(id),owner=current.passenger||id;
        const cart=owner===local?.playerId?localCart:views.get(owner)?.truckMesh;
        const shared=owner===local?.playerId||owner===local?.passenger;
        v.root.visible=!!cart?.visible;
        v.tag.sprite.visible=!photo&&v.root.visible&&!shared;
        if(!v.root.visible)continue;
        seatRider(v.root,cart,!!current.passenger);
        const {ride,seat}=cart.userData;
        const roof=ride===6?3.85:ride===5?2.85:2.4;
        cart.localToWorld(v.tag.sprite.position.set(seat[0],roof+(current.passenger?.55:0),0));
      }
      if(!current.rescue)continue;
      const target=views.get(current.rescue.targetId);
      if(target)target.tag.sprite.visible=false;
    }
    return views.get(local?.passenger)?.truckMesh;
  }

  // Resolve billboards after this frame's camera and all rigs have settled.
  function showHits(peers,enabled){
    for(const [id,v] of views){
      const s=peers.get(id)?.current;
      const show=enabled&&v.root.visible;
      if(show&&(s?.reaction||s?.bearRecoil||s?.defeat))v.hit??=playerHitEffect(scene,v.root);
      v.hit?.show(s,camera,show);
    }
  }
  const point=new T.Vector3();
  function projectRescues(targets){
    for(const target of targets){
      target.screen=null;
      const v=views.get(target.id);
      if(!v?.root.visible||!v.tag.sprite.visible)continue;
      // The name tag follows the animated head even while falling. Leave
      // room for the lettering, then let the HUD draw a fixed-size badge.
      point.copy(v.tag.sprite.position);
      point.y+=.16;
      point.project(camera);
      if(point.z>-1&&point.z<1&&Math.abs(point.x)<=1&&Math.abs(point.y)<=1)
        target.screen={x:.5+.5*point.x,y:.5-.5*point.y};
    }
  }
  return {update,showHits,projectRescues};
}
