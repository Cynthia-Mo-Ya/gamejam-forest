export const stunHost='stun.cloudflare.com';
export const stunPort=3478;
export const stun='stun:'+stunHost+':'+stunPort;
export const icePath='/api/ice';
export type StunAddresses={ipv4?:string;ipv6?:string};
export const channelLabel='valley-v1';
export const offerLimit=16*1024;
export const leavePath='/api/direct-leave';
export const directPath='/api/direct';

// Both sides send a single SDP after gathering. Keep LAN independent of STUN.
export const gatherMs=(remote:boolean)=>remote?5000:2000;
export const exchangeMs=12000; // Includes waiting for the server's candidates.
export const channelMs=10000;

// Public trial diagnostics use a fresh random identifier per join, never a
// player identifier. Only these stage codes and bounded timings cross HTTP.
export const statusPath='/api/direct-status';
export const joinStages={
  gather:'收集直连地址',exchange:'与开服电脑协商',channel:'建立 WebRTC 数据通道',
  welcome:'等待房间确认',snapshot:'接收初始世界数据'
};
export type JoinStage=keyof typeof joinStages;

export const motionLabel='valley-motion-v1';
export const recoveryMs=15000;
export const disconnectGraceMs=2500;
