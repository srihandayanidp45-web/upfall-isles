import*as THREE from"../../vendor/three.module.min.js";import{MeshBuilder}from"./mesh-builder.js";import{WAYSTONE_SPOTS}from"./worldgen.js";const SPOTS = WAYSTONE_SPOTS;
const CLAIM_RADIUS=11
const BEAM_HEIGHT=64;export class Waystones{constructor(e,t,o,s){this.world=e,this.atlas=t,this.scene=o,this.material=s,this.list=[],this.collectedCount=0,this.time=0,this.group=new THREE.Group,this.group.name="waystones",o.add(this.group),this.altarGeo=this.buildAltarGeometry(),this.relicGeo=this.buildRelicGeometry(),this.beamGeo=new THREE.CylinderGeometry(1.15,2.2,64,12,1,!0),this.beamMaterial=new THREE.MeshBasicMaterial({color:16766720,transparent:!0,opacity:.6,blending:THREE.AdditiveBlending});for(const e of WAYSTONE_SPOTS)this.spawn(e)}get total(){return this.list.length}buildAltarGeometry(){const e=new MeshBuilder(this.atlas);e.addBox(0,.6,0,10.4,1.2,10.4,"stone_brick",{seg:!1,color:15331575}),e.addBox(0,1.7,0,8.8,1,8.8,"stone_brick",{seg:!1}),e.addBox(0,2.55,0,7,.7,7,"brass_trim",{seg:!1}),e.addBox(0,3.2,0,5.2,.6,5.2,"stone_brick",{seg:!1}),e.addBox(0,4.1,0,3,1.2,3,"stone_brick",{seg:!1,color:15923196}),e.addBox(0,5.05,0,3.6,.5,3.6,"brass_trim",{seg:!1});for(const[t,o]of[[3.6,3.6],[-3.6,3.6],[3.6,-3.6],[-3.6,-3.6]])e.addBox(t,4.6,o,.9,6.4,.9,"stone_brick",{seg:!1}),e.addBox(t,8.05,o,1.5,.5,1.5,"brass_trim",{seg:!1});return e.addBox(0,8.3,3.6,7.4,.7,1.1,"stone_brick",{seg:!1}),e.addBox(0,8.3,-3.6,7.4,.7,1.1,"stone_brick",{seg:!1}),e.build()}buildRelicGeometry(){const e=new MeshBuilder(this.atlas);e.addBox(0,0,0,2,3,2,"goldstone",{seg:!1,color:15909198}),e.addBox(.5,0,0,.3,3,.3,"brass_trim",{seg:!1}),e.addBox(-.5,1.5,0,.3,1.5,.3,"brass_trim",{seg:!1}),e.addBox(.5,1.5,0,.3,1.5,.3,"brass_trim",{seg:!1}),e.addBox(-.5,-1.5,0,.3,1.5,.3,"brass_trim",{seg:!1}),e.addBox(.5,-1.5,0,.3,1.5,.3,"brass_trim",{seg:!1}),e.addBox(0,2.5,0,2,.8,2,"glass",{seg:!1,color:16773824}),e.addBox(0,3.3,0,1.5,1,.5,"glass",{seg:!1,color:16777215}),e.build()}build(){const beamGeo = new THREE.CylinderGeometry(1.5, 2.9, 240, 12, 1, true);
const glowGeo = new THREE.CylinderGeometry(3.2, 5.0, 12, 12, 1, true);
const ringGeo = new THREE.TorusGeometry(1.9, 0.08, 6, 26);
const spireGeo = new THREE.OctahedronGeometry(1, 1);
const beamCoreGeo = new THREE.CylinderGeometry(.7, 1.3, 40, 12, 1, true);
this.beamGeo=beamGeo; this.glowGeo=glowGeo; this.ringGeo=ringGeo; this.spireGeo=spireGeo; this.beamCoreGeo=beamCoreGeo}spawn(e){const t=this.world.heightAt(e.x,e.z),o=new THREE.Group;o.position.set(e.x,t,e.z),this.group.add(o);const s=new THREE.Mesh(this.altarGeo,this.material);s.castShadow=!0,s.receiveShadow=!0,o.add(s);
// Central multi-faceted glowing diamond crystal spire
const spire = new THREE.Mesh(new THREE.OctahedronGeometry(1,1),new THREE.MeshBasicMaterial({color:16773824,transparent:!0,opacity:.9}));
spire.position.set(0,8,0);spire.rotation.y=Math.random()*Math.PI*2;o.add(spire);
// Orbiting smaller crystal shards
for(let i=0;i<4;i++){
  const sha = new THREE.Mesh(new THREE.OctahedronGeometry(.4,0,8,8),new THREE.MeshBasicMaterial({color:16773824,transparent:!0,opacity:.7}));
  sha.position.set(Math.cos(i*Math.PI/2)*1.5,6+Math.sin(i*Math.PI/2)*1.2,Math.sin(i*Math.PI/2)*1.5);
  sha.rotation.y=i*Math.PI/2;o.add(sha);
}
// Inner bright core
const core = new THREE.Mesh(this.beamCoreGeo,new THREE.MeshBasicMaterial({color:16766720,transparent:!0,opacity:.8}));
core.position.set(0,20,0);o.add(core);
// Top beacon light
const beacon = new THREE.PointLight(16766720,1.5,150);
beacon.position.set(0,28,0);o.add(beacon);
// Altar base
// Relic crystal
const relicMat = new THREE.MeshLambertMaterial({map:this.atlas.texture,vertexColors:!0,emissive:7032594,transparent:!0,opacity:.96});
const relic = new THREE.Mesh(new THREE.OctahedronGeometry(1,1),relicMat);
relic.position.set(0,6.6,0);relic.castShadow=!1;o.add(relic);
const glow = new THREE.Mesh(new THREE.SphereGeometry(2.4,14,10), new THREE.MeshBasicMaterial({color:16767351,transparent:!0,opacity:.16,depthWrite:!1}));
glow.position.copy(relic.position); o.add(glow);
// Beam halo and foot
const halo = new THREE.Mesh(new THREE.SphereGeometry(1.5,12,8), new THREE.MeshBasicMaterial({color:16767351,transparent:!0,opacity:.12,depthWrite:!1}));
halo.position.set(0,36,0); o.add(halo);
const foot = new THREE.Mesh(new THREE.CylinderGeometry(1.5,1.8,.3,12,1,!0), new THREE.MeshBasicMaterial({color:9139029,transparent:!0,opacity:.6,depthWrite:!1}));
foot.position.set(0,3.2,0); o.add(foot);
// Beam
const beamMat = new THREE.MeshBasicMaterial({color:16766720,transparent:!0,opacity:.6,blending:THREE.AdditiveBlending});
const beam = new THREE.Mesh(this.beamGeo,beamMat);
beam.position.set(0,36,0);o.add(beam);
// Beam core glow
const beamCore = new THREE.Mesh(new THREE.CylinderGeometry(.7,1.3,40,12,1,true),new THREE.MeshBasicMaterial({color:16764764,transparent:!0,opacity:.4,depthWrite:!1}));
beamCore.position.copy(beam.position);o.add(beamCore);
// Light at top
const light = new THREE.PointLight(16766720,.8,200);
light.position.set(0,68,0);o.add(light);
// Entry data
const w={name:e.name,x:e.x,y:t,z:e.z,biome:e.biome,pad:e.pad,collected:!1,group:o,altar:s,relic:relic,beam:beam,beamCore:beamCore,halo:halo,foot:foot,glow:glow,light:light,phase:Math.random()*Math.PI*2};this.list.push(w)}tryCollect(e,t){for(const o of this.list)if(!(o.collected||Math.hypot(e-o.x,t-o.z)>11))return o.collected=!0,this.collectedCount++,o.beam.visible=!1,o.beamCore.visible=!1,o.glow.material.opacity=.05,o.relic.material.emissive.setHex(2109504),o.relic.material.color?.setHex(10466500),{name:o.name,x:o.x,y:o.y,z:o.z};return null}nearest(e,t){let o=null,s=1/0;for(const i of this.list){const a=Math.hypot(e-i.x,t-i.z);a<s&&(s=a,o=i)}return o?{waystone:o,distance:s}:null}update(e){this.time+=e;for(const e of this.list){const t=this.time+e.phase;e.collected?e.relic.rotation.y=.25*t:(e.relic.position.y=6.6+.35*Math.sin(1.4*t),e.relic.rotation.y=.9*t,e.glow.position.y=e.relic.position.y,e.glow.scale.setScalar(1+.08*Math.sin(2.1*t)),e.beam.material.opacity=.16+.05*Math.sin(1.7*t),e.beam.rotation.y=.25*t,e.beamCore.rotation.y=.4*-t)}}}