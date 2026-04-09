import React, { useState, useEffect, useReducer, useRef, useCallback, useMemo } from "react";
import * as tf from "@tensorflow/tfjs";
import * as blazeface from "@tensorflow-models/blazeface";
import { auth, db } from "./firebase";
import { signInWithEmailAndPassword, createUserWithEmailAndPassword, onAuthStateChanged, signOut } from "firebase/auth";
import { doc, setDoc, getDoc, collection, getDocs, addDoc, updateDoc, deleteDoc } from "firebase/firestore";
import { theme, css, FA } from "./theme";
import { CLASSES, MONSTERS, QUESTS, RAIDS, SHOP_ITEMS, ADMIN_EMAIL, expForLevel } from "./constants";

/* ─── Reducer ─── */
const initialState = {
  screen: "title", user: null, character: null, battle: null, battleLog: [],
  isStudying: false, studyMinutes: 0, totalStudyMinutes: 0, kills: 0, quests: {},
  clanName: "", clanMembers: [], raidState: null, activeTab: "battle", expBoost: false, notifications: [],
};

function gameReducer(state, action) {
  switch (action.type) {
    case "SET_SCREEN": return { ...state, screen: action.payload };
    case "SET_USER": return { ...state, user: action.payload };
    case "CREATE_CHARACTER": {
      const cls = CLASSES.find(c => c.id === action.payload);
      return { ...state, screen: "game", character: {
        class: cls.id, className: cls.name, icon: cls.icon,
        level: 1, exp: 0, maxHp: cls.hp, hp: cls.hp,
        atk: cls.atk, def: cls.def, spd: cls.spd,
        gold: 0, bonusAtk: 0, bonusDef: 0, bonusSpd: 0,
      }};
    }
    case "LOAD_SAVE": return { ...state, ...action.payload, screen: "game" };
    case "START_BATTLE": {
      const lvl = state.character.level;
      const tier = Math.min(Math.ceil(lvl / 5), 5);
      const pool = MONSTERS.filter(m => m.tier <= tier);
      const mon = pool[Math.floor(Math.random() * pool.length)];
      const scale = 1 + (lvl - 1) * 0.15;
      return { ...state, battle: {
        name: mon.name, icon: mon.icon, maxHp: Math.floor(mon.hp * scale), hp: Math.floor(mon.hp * scale),
        atk: Math.floor(mon.atk * scale), exp: Math.floor(mon.exp * scale), gold: Math.floor(mon.gold * scale),
      }, battleLog: [`${mon.name} 출현!`] };
    }
    case "BATTLE_TICK": {
      if (!state.battle || !state.character || state.character.hp <= 0 || state.battle.hp <= 0) return state;
      const c = state.character;
      const tAtk = c.atk + c.bonusAtk, tDef = c.def + c.bonusDef, tSpd = c.spd + c.bonusSpd;
      const crit = Math.random() < tSpd / 100 ? 2 : 1;
      const dmgM = Math.max(1, Math.floor((tAtk * (1 + Math.random() * 0.3)) * crit));
      const newMHp = Math.max(0, state.battle.hp - dmgM);
      let log = [...state.battleLog];
      log.push(`${crit === 2 ? "크리티컬! " : ""}→ ${state.battle.name} ${dmgM} 데미지`);
      if (newMHp <= 0) {
        const gExp = state.expBoost ? state.battle.exp * 2 : state.battle.exp;
        let nC = { ...c, exp: c.exp + gExp, gold: c.gold + state.battle.gold };
        let nots = [...state.notifications, `${state.battle.name} 처치! +${gExp}EXP +${state.battle.gold}G`];
        while (nC.exp >= expForLevel(nC.level)) {
          nC.exp -= expForLevel(nC.level); nC.level++; nC.maxHp += 10; nC.hp = nC.maxHp;
          nC.atk += 2; nC.def += 1; nC.spd += 1;
          nots.push(`레벨 업! Lv.${nC.level}`);
        }
        return { ...state, character: nC, battle: null, battleLog: [], kills: state.kills + 1, expBoost: false, notifications: nots };
      }
      const dmgC = Math.max(1, Math.floor(state.battle.atk * (1 + Math.random() * 0.2) - tDef * 0.5));
      const newCHp = Math.max(0, c.hp - dmgC);
      log.push(`${state.battle.name} → ${dmgC} 데미지`);
      if (newCHp <= 0) return { ...state, character: { ...c, hp: Math.floor(c.maxHp * 0.3) }, battle: null, battleLog: [], notifications: [...state.notifications, "전투 패배... HP 30% 회복"] };
      if (log.length > 6) log = log.slice(-6);
      return { ...state, character: { ...c, hp: newCHp }, battle: { ...state.battle, hp: newMHp }, battleLog: log };
    }
    case "TOGGLE_STUDY": return { ...state, isStudying: !state.isStudying };
    case "SET_STUDYING": if (state.isStudying === action.payload) return state; return { ...state, isStudying: action.payload };
    case "STUDY_TICK": return { ...state, studyMinutes: state.studyMinutes + 1, totalStudyMinutes: state.totalStudyMinutes + 1 };
    case "COMPLETE_QUEST": {
      const q = action.payload, c = state.character;
      return { ...state, character: { ...c, exp: c.exp + q.rewardExp, gold: c.gold + q.rewardGold },
        quests: { ...state.quests, [q.id]: true },
        notifications: [...state.notifications, `퀘스트 완료: ${q.name}! +${q.rewardExp}EXP +${q.rewardGold}G`] };
    }
    case "BUY_ITEM": {
      const item = action.payload, c = state.character;
      if (c.gold < item.cost) return state;
      let nC = { ...c, gold: c.gold - item.cost };
      if (item.effect.hp) nC.hp = Math.min(nC.maxHp, nC.hp + item.effect.hp);
      if (item.effect.atkPerm) nC.bonusAtk += item.effect.atkPerm;
      if (item.effect.defPerm) nC.bonusDef += item.effect.defPerm;
      if (item.effect.spdPerm) nC.bonusSpd += item.effect.spdPerm;
      let nExp = state.expBoost; if (item.effect.expBoost) nExp = true;
      return { ...state, character: nC, expBoost: nExp, notifications: [...state.notifications, `${item.name} 구매 완료!`] };
    }
    case "SET_TAB": return { ...state, activeTab: action.payload };
    case "CREATE_CLAN": return { ...state, clanName: action.payload, clanMembers: ["나"], notifications: [...state.notifications, `클랜 "${action.payload}" 생성!`] };
    case "START_RAID": {
      const r = action.payload;
      return { ...state, raidState: { ...r, currentHp: r.bossHp, log: [`${r.bossName} 레이드 시작!`], phase: "fighting" } };
    }
    case "RAID_TICK": {
      if (!state.raidState || state.raidState.phase !== "fighting") return state;
      const c = state.character, r = state.raidState;
      const tAtk = c.atk + (c.bonusAtk || 0), tDef = c.def + (c.bonusDef || 0);
      const dmg = Math.max(1, Math.floor(tAtk * (1.5 + Math.random())));
      const newBHp = Math.max(0, r.currentHp - dmg);
      let log = [...r.log, `→ 보스 ${dmg} 데미지`];
      if (newBHp <= 0) return { ...state, character: { ...c, exp: c.exp + r.rewardExp, gold: c.gold + r.rewardGold },
        raidState: { ...r, currentHp: 0, phase: "victory", log: [...log, "레이드 승리!"] },
        notifications: [...state.notifications, `${r.bossName} 클리어! +${r.rewardExp}EXP +${r.rewardGold}G`] };
      const bDmg = Math.max(1, Math.floor(r.bossAtk * (0.8 + Math.random() * 0.4) - tDef * 0.3));
      const newHp = Math.max(0, c.hp - bDmg);
      log.push(`보스 → ${bDmg} 데미지`);
      if (newHp <= 0) return { ...state, character: { ...c, hp: Math.floor(c.maxHp * 0.3) },
        raidState: { ...r, phase: "defeat", log: [...log, "레이드 실패..."] }, notifications: [...state.notifications, "레이드 패배..."] };
      if (log.length > 8) log = log.slice(-8);
      return { ...state, character: { ...c, hp: newHp }, raidState: { ...r, currentHp: newBHp, log } };
    }
    case "CLEAR_RAID": return { ...state, raidState: null };
    case "DISMISS_NOTIFICATION": return { ...state, notifications: state.notifications.slice(1) };
    case "HEAL_CHARACTER": return { ...state, character: { ...state.character, hp: state.character.maxHp } };
    default: return state;
  }
}

/* ─── UI Components ─── */
const Card = ({ children, style, onClick, className = "" }) => {
  const base = { background: theme.card, backdropFilter: "blur(12px)", WebkitBackdropFilter: "blur(12px)",
    border: `1px solid ${theme.cardBorder}`, borderRadius: 14, padding: 16 };
  if (onClick) return <button type="button" onClick={onClick} className={className}
    style={{ display:"block", width:"100%", textAlign:"inherit", color:"inherit", font:"inherit",
      cursor:"pointer", outline:"none", WebkitTapHighlightColor:"transparent", ...base, ...style }}>{children}</button>;
  return <div className={className} style={{ ...base, ...style }}>{children}</div>;
};

const Button = ({ children, onClick, disabled, variant = "primary", style }) => {
  const bgs = { primary: theme.accentGrad, danger: theme.red, success: theme.green, ghost: "transparent" };
  return <button onClick={onClick} disabled={disabled} style={{
    background: disabled ? theme.textDim : bgs[variant], color: "#fff",
    border: variant === "ghost" ? `1px solid ${theme.cardBorder}` : "none",
    borderRadius: 8, padding: "10px 20px", fontSize: 14, fontWeight: 600,
    cursor: disabled ? "not-allowed" : "pointer", transition: "all 0.2s",
    fontFamily: "inherit", opacity: disabled ? 0.5 : 1, ...style }}>{children}</button>;
};

const Bar = ({ value, max, color = theme.accent, height = 8, showText }) => (
  <div style={{ position:"relative", background:"rgba(255,255,255,0.05)", borderRadius: height/2, height, overflow:"hidden" }}>
    <div style={{ width:`${Math.min(100,(value/max)*100)}%`, height:"100%",
      background:`linear-gradient(90deg, ${color}, ${color}cc)`, borderRadius: height/2, transition:"width 0.3s" }} />
    {showText && <span style={{ position:"absolute", top:"50%", left:"50%", transform:"translate(-50%,-50%)", fontSize:10, fontWeight:700 }}>{value}/{max}</span>}
  </div>
);

const Toast = ({ message, onDismiss }) => (
  <div onClick={onDismiss} style={{ position:"fixed", top:20, right:20, background:theme.surface, backdropFilter:"blur(16px)",
    border:`1px solid ${theme.accent}`, borderRadius:12, padding:"12px 20px", maxWidth:320, zIndex:1000,
    animation:"slideIn 0.3s", cursor:"pointer", boxShadow:`0 4px 24px ${theme.accentGlow}` }}>
    <div style={{ fontSize:14, fontWeight:500 }}>{message}</div>
    <div style={{ fontSize:10, color:theme.textDim, marginTop:4 }}>탭하여 닫기</div>
  </div>
);

/* ─── Posture Analyzer ─── */
function analyzeStudyPosture(pred, vw, vh) {
  const lm = pred.landmarks; if (!lm || lm.length < 4) return { posture:"unknown", score:0 };
  const rEye=lm[0], lEye=lm[1], nose=lm[2], mouth=lm[3], rEar=lm[4], lEar=lm[5];
  const eyeMidY=(rEye[1]+lEye[1])/2, eyeToNose=nose[1]-eyeMidY, noseToMouth=mouth[1]-nose[1];
  const pitch=eyeToNose/(noseToMouth+0.01);
  const fTop=pred.topLeft[1], fBot=pred.bottomRight[1], vertPos=(fTop+fBot)/2/vh;
  const fW=pred.bottomRight[0]-pred.topLeft[0], fH=fBot-fTop, fArea=(fW*fH)/(vw*vh);
  let tilt=1;
  if(rEar&&lEar){const d=Math.abs(rEar[1]-lEar[1])/(Math.abs(rEar[0]-lEar[0])+0.01); tilt=d<0.15?1:d<0.3?0.6:0.2;}
  let s=0;
  s += pitch>=0.8&&pitch<=3.0?35:pitch>=0.5&&pitch<=4.0?20:5;
  s += fArea>=0.03&&fArea<=0.35?25:fArea>=0.01?10:0;
  s += vertPos<=0.7?20:vertPos<=0.85?10:0;
  s += Math.floor(tilt*20);
  return { posture: s>=65?"studying":s>=40?"present":"distracted", score:s };
}

/* ─── Study Detector ─── */
const StudyDetector = ({ isStudying, studyMinutes, dispatch }) => {
  const videoRef=useRef(null), canvasRef=useRef(null), modelRef=useRef(null), loopRef=useRef(null);
  const [camStatus, setCamStatus]=useState("idle");
  const [errorMsg, setErrorMsg]=useState("");
  const [faceDetected, setFaceDetected]=useState(false);
  const [camEnabled, setCamEnabled]=useState(false);
  const [modelReady, setModelReady]=useState(false);
  const [studyScore, setStudyScore]=useState(0);
  const [postureLabel, setPostureLabel]=useState("unknown");
  const noFaceRef=useRef(0), studyFRef=useRef(0), notStudyFRef=useRef(0);
  const posHistRef=useRef([]), stabilityRef=useRef(0);

  useEffect(()=>{let c=false;(async()=>{try{await tf.ready();const m=await blazeface.load();if(!c){modelRef.current=m;setModelReady(true);}}catch(e){}})();return()=>{c=true;};},[]);

  useEffect(()=>{
    const video=videoRef.current;
    if(!camEnabled){if(video&&video.srcObject){video.srcObject.getTracks().forEach(t=>t.stop());video.srcObject=null;}
      cancelAnimationFrame(loopRef.current);setCamStatus("idle");setFaceDetected(false);setErrorMsg("");
      setStudyScore(0);setPostureLabel("unknown");dispatch({type:"SET_STUDYING",payload:false});return;}
    let cancelled=false;
    (async()=>{
      setCamStatus("loading");setErrorMsg("");
      if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){if(!cancelled){setCamStatus("error");setErrorMsg("카메라를 지원하지 않는 브라우저입니다.");}return;}
      try{const stream=await navigator.mediaDevices.getUserMedia({video:true,audio:false});
        if(cancelled){stream.getTracks().forEach(t=>t.stop());return;}
        if(video){video.srcObject=stream;video.setAttribute("playsinline","true");video.muted=true;await video.play();setCamStatus("active");}}
      catch(e){if(cancelled)return;
        if(e.name==="NotAllowedError"){setCamStatus("denied");setErrorMsg("카메라 권한을 허용해주세요. 주소창 자물쇠 → 카메라 → 허용");}
        else if(e.name==="NotFoundError"){setCamStatus("nodevice");setErrorMsg("카메라를 찾을 수 없습니다.");}
        else{setCamStatus("error");setErrorMsg(`카메라 오류: ${e.message||e.name}`);}}
    })();
    return()=>{cancelled=true;if(video&&video.srcObject)video.srcObject.getTracks().forEach(t=>t.stop());cancelAnimationFrame(loopRef.current);};
  },[camEnabled,dispatch]);

  useEffect(()=>{
    if(camStatus!=="active"||!modelRef.current)return;let running=true;
    const detect=async()=>{
      if(!running||!videoRef.current||videoRef.current.readyState<2){if(running)loopRef.current=requestAnimationFrame(detect);return;}
      const vw=videoRef.current.videoWidth||320,vh=videoRef.current.videoHeight||240;
      try{const preds=await modelRef.current.estimateFaces(videoRef.current,false);
        if(canvasRef.current){const ctx=canvasRef.current.getContext("2d");canvasRef.current.width=vw;canvasRef.current.height=vh;ctx.clearRect(0,0,vw,vh);
          if(preds.length>0){const p=preds[0],a=analyzeStudyPosture(p,vw,vh);
            const s=p.topLeft,e=p.bottomRight,col=a.posture==="studying"?"#22c55e":a.posture==="present"?"#eab308":"#ef4444";
            ctx.strokeStyle=col;ctx.lineWidth=2;ctx.strokeRect(s[0],s[1],e[0]-s[0],e[1]-s[1]);
            if(p.landmarks)p.landmarks.forEach((pt,i)=>{ctx.fillStyle=i<2?"#60a5fa":i===2?"#f472b6":"#a78bfa";ctx.beginPath();ctx.arc(pt[0],pt[1],3,0,Math.PI*2);ctx.fill();});
            ctx.fillStyle=col;ctx.font="bold 11px sans-serif";ctx.fillText(`${a.score}점 ${a.posture==="studying"?"공부중":a.posture==="present"?"감지됨":"딴짓"}`,s[0],s[1]-5);
            const cx=(s[0]+e[0])/2,cy=(s[1]+e[1])/2,h=posHistRef.current;h.push({x:cx,y:cy});if(h.length>12)h.shift();
            let stab=100;if(h.length>=4){const ax=h.reduce((s,p)=>s+p.x,0)/h.length,ay=h.reduce((s,p)=>s+p.y,0)/h.length;
              const v=h.reduce((s,p)=>s+Math.pow(p.x-ax,2)+Math.pow(p.y-ay,2),0)/h.length;stab=Math.max(0,Math.min(100,Math.floor(100-Math.sqrt(v)/Math.max(vw,vh)*500)));}
            stabilityRef.current=stab;const fs=Math.floor(a.score*0.7+stab*0.3);setStudyScore(fs);setPostureLabel(a.posture);
            if(fs>=55){studyFRef.current++;notStudyFRef.current=0;if(studyFRef.current>=4){setFaceDetected(true);dispatch({type:"SET_STUDYING",payload:true});}}
            else{notStudyFRef.current++;studyFRef.current=0;if(notStudyFRef.current>=12){setFaceDetected(false);dispatch({type:"SET_STUDYING",payload:false});}}
            noFaceRef.current=0;
          }else{noFaceRef.current++;studyFRef.current=0;posHistRef.current=[];
            if(noFaceRef.current>=8){setFaceDetected(false);setStudyScore(0);setPostureLabel("absent");dispatch({type:"SET_STUDYING",payload:false});}}}
      }catch(e){}
      if(running)setTimeout(()=>{loopRef.current=requestAnimationFrame(detect);},250);
    };detect();return()=>{running=false;cancelAnimationFrame(loopRef.current);};
  },[camStatus,dispatch]);

  const hasErr=camStatus==="denied"||camStatus==="nodevice"||camStatus==="error";
  const scoreCol=studyScore>=55?theme.green:studyScore>=35?theme.gold:theme.red;
  const statusText=useMemo(()=>{
    if(!camEnabled)return "AI 카메라로 공부 자세를 분석합니다";
    if(camStatus==="loading")return "카메라 연결 중...";if(hasErr)return errorMsg;
    if(!modelReady)return "AI 모델 로딩 중...";
    if(postureLabel==="absent")return "카메라 앞에 앉아주세요";
    if(postureLabel==="studying")return `공부 자세 감지! (${studyMinutes}분) · 자동 사냥 활성화됨`;
    if(postureLabel==="present")return "공부 자세를 유지해주세요";
    if(postureLabel==="distracted")return "딴짓 감지! 집중하세요";
    return "감지 대기 중...";
  },[camEnabled,camStatus,hasErr,errorMsg,modelReady,postureLabel,studyMinutes]);

  return (
    <Card className={isStudying?"glow":""} style={{ marginBottom:12, padding:12, textAlign:"center", overflow:"hidden",
      border:isStudying?`1px solid ${theme.green}`:hasErr?`1px solid ${theme.red}`:`1px solid ${theme.cardBorder}` }}>
      <button type="button" onClick={()=>setCamEnabled(!camEnabled)} style={{
        background:camEnabled?(hasErr?theme.red:theme.green):theme.accentGrad, color:"#fff", border:"none",
        borderRadius:8, padding:"8px 16px", fontSize:13, fontWeight:700, cursor:"pointer", fontFamily:"inherit", marginBottom:10 }}>
        <FA icon="fa-solid fa-camera" style={{marginRight:6}} />{camEnabled?"카메라 끄기":"AI 카메라 시작"}
      </button>
      {camEnabled&&(<div className={isStudying?"cam-active":""} style={{
        position:"relative",width:"100%",maxWidth:280,margin:"0 auto 8px",borderRadius:8,overflow:"hidden",background:"#000",
        display:camStatus==="active"||camStatus==="loading"?"block":"none"}}>
        <video ref={videoRef} style={{width:"100%",display:"block",borderRadius:8,transform:"scaleX(-1)"}} muted playsInline autoPlay/>
        <canvas ref={canvasRef} style={{position:"absolute",top:0,left:0,width:"100%",height:"100%",pointerEvents:"none",transform:"scaleX(-1)"}}/>
        <div style={{position:"absolute",top:6,right:6,width:10,height:10,borderRadius:"50%",
          background:isStudying?theme.green:faceDetected?theme.gold:theme.red,boxShadow:`0 0 6px ${isStudying?theme.green:theme.red}`}}/>
      </div>)}
      {camEnabled&&camStatus==="active"&&postureLabel!=="absent"&&(
        <div style={{maxWidth:280,margin:"0 auto 8px"}}>
          <div style={{display:"flex",justifyContent:"space-between",fontSize:10,color:theme.textDim,marginBottom:2}}>
            <span>공부 집중도</span><span style={{color:scoreCol,fontWeight:700}}>{studyScore}점</span></div>
          <Bar value={studyScore} max={100} color={scoreCol} height={6}/>
          <div style={{display:"flex",justifyContent:"space-between",fontSize:9,color:theme.textDim,marginTop:2}}>
            <span>딴짓</span><span>보통</span><span>공부중</span></div>
        </div>)}
      {camEnabled&&hasErr&&(<div style={{margin:"8px 0",padding:12,background:"rgba(239,68,68,0.1)",borderRadius:8}}>
        <div style={{fontSize:12,color:theme.red,fontWeight:600,marginBottom:4}}>{errorMsg}</div>
        <button type="button" onClick={()=>{setCamEnabled(false);setTimeout(()=>setCamEnabled(true),300);}} style={{
          background:theme.accent,color:"#fff",border:"none",borderRadius:6,padding:"6px 14px",fontSize:12,fontWeight:600,cursor:"pointer",fontFamily:"inherit"}}>
          <FA icon="fa-solid fa-rotate-right" style={{marginRight:4}}/>다시 시도</button></div>)}
      <div style={{fontSize:18,marginBottom:4}}>
        <FA icon={isStudying?"fa-solid fa-book-open":postureLabel==="distracted"?"fa-solid fa-face-rolling-eyes":camEnabled&&!hasErr?"fa-solid fa-eye":"fa-solid fa-book"}
          style={{color:isStudying?theme.green:postureLabel==="distracted"?theme.red:theme.textDim}}/></div>
      <div style={{fontWeight:700,fontSize:14,color:isStudying?theme.green:postureLabel==="distracted"?theme.red:theme.text}}>
        {isStudying?`공부 중... (${studyMinutes}분)`:postureLabel==="distracted"?"딴짓 감지!":camEnabled&&!hasErr?"AI 분석 중":"공부 시작하기"}</div>
      <div style={{fontSize:11,color:theme.textDim,marginTop:4}}>{statusText}</div>
      <button type="button" onClick={()=>dispatch({type:"TOGGLE_STUDY"})} style={{
        background:"transparent",border:`1px solid ${theme.cardBorder}`,borderRadius:6,padding:"6px 12px",
        fontSize:11,color:theme.textDim,cursor:"pointer",fontFamily:"inherit",marginTop:8}}>
        <FA icon={isStudying?"fa-solid fa-stop":"fa-solid fa-play"} style={{marginRight:4}}/>{isStudying?"수동 중지":"수동으로 공부 시작"}</button>
    </Card>);
};

/* ─── Title Screen ─── */
const TitleScreen = ({ dispatch, onLogin, onRegister, error }) => {
  const [email,setEmail]=useState(""), [pw,setPw]=useState(""), [isReg,setIsReg]=useState(false);
  const submit=e=>{e.preventDefault();if(isReg)onRegister(email,pw);else onLogin(email,pw);};
  return (
    <div style={{display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",minHeight:"100vh",padding:20}}>
      <div className="float" style={{fontSize:48,color:theme.accent,marginBottom:16}}><FA icon="fa-solid fa-shield-halved"/></div>
      <h1 className="shimmer-text" style={{fontSize:36,fontWeight:900,marginBottom:8}}>STUDY QUEST</h1>
      <p style={{color:theme.textDim,marginBottom:32,textAlign:"center"}}>공부하면 캐릭터가 성장하는 다크 판타지 RPG</p>
      <Card style={{width:"100%",maxWidth:360}} className="fade-in">
        <form onSubmit={submit}>
          <input type="email" placeholder="이메일" value={email} onChange={e=>setEmail(e.target.value)}
            style={{width:"100%",padding:12,marginBottom:12,background:"rgba(255,255,255,0.04)",border:`1px solid ${theme.cardBorder}`,borderRadius:8,color:theme.text,fontSize:14,fontFamily:"inherit",outline:"none"}}/>
          <input type="password" placeholder="비밀번호 (6자 이상)" value={pw} onChange={e=>setPw(e.target.value)}
            style={{width:"100%",padding:12,marginBottom:16,background:"rgba(255,255,255,0.04)",border:`1px solid ${theme.cardBorder}`,borderRadius:8,color:theme.text,fontSize:14,fontFamily:"inherit",outline:"none"}}/>
          {error&&<p style={{color:theme.red,fontSize:12,marginBottom:12}}>{error}</p>}
          <Button style={{width:"100%"}}>{isReg?"회원가입":"로그인"}</Button>
        </form>
        <button onClick={()=>setIsReg(!isReg)} style={{background:"none",border:"none",color:theme.accent,fontSize:13,cursor:"pointer",width:"100%",textAlign:"center",fontFamily:"inherit",marginTop:12}}>
          {isReg?"이미 계정이 있으신가요? 로그인":"계정이 없으신가요? 회원가입"}</button>
      </Card>
      <button onClick={()=>dispatch({type:"SET_SCREEN",payload:"classSelect"})}
        style={{background:"none",border:"none",color:theme.textDim,fontSize:12,cursor:"pointer",marginTop:16,fontFamily:"inherit"}}>게스트로 플레이</button>
    </div>);
};

/* ─── Class Select ─── */
const ClassSelect = ({ dispatch }) => (
  <div style={{display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",minHeight:"100vh",padding:20}}>
    <h2 style={{fontSize:24,fontWeight:700,marginBottom:8}}>직업 선택</h2>
    <p style={{color:theme.textDim,marginBottom:24}}>당신의 운명을 선택하세요</p>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:12,width:"100%",maxWidth:640}}>
      {CLASSES.map(cls=>(
        <Card key={cls.id} onClick={()=>dispatch({type:"CREATE_CHARACTER",payload:cls.id})} className="fade-in"
          style={{cursor:"pointer",textAlign:"center",transition:"all 0.2s"}}>
          <div style={{fontSize:36,marginBottom:8,color:theme.accent}}><FA icon={cls.icon}/></div>
          <div style={{fontWeight:700,fontSize:16,marginBottom:4}}>{cls.name}</div>
          <div style={{color:theme.textDim,fontSize:12,marginBottom:8}}>{cls.desc}</div>
          <div style={{fontSize:11,color:theme.textDim}}>HP:{cls.hp} ATK:{cls.atk} DEF:{cls.def} SPD:{cls.spd}</div>
        </Card>))}
    </div>
  </div>);

/* ─── Admin Screen ─── */
const AdminScreen = ({ dispatch, user }) => {
  const [tab,setTab]=useState("dashboard");
  const [players,setPlayers]=useState([]);
  const [balance,setBalance]=useState({expMul:1,goldMul:1,monHpMul:1,monAtkMul:1});
  const [announcements,setAnnouncements]=useState([]);
  const [newAnn,setNewAnn]=useState({title:"",content:""});
  const [search,setSearch]=useState("");
  const [loading,setLoading]=useState(true);

  useEffect(()=>{(async()=>{
    setLoading(true);
    try{
      const snap=await getDocs(collection(db,"players"));
      setPlayers(snap.docs.map(d=>({id:d.id,...d.data()})));
      const bSnap=await getDoc(doc(db,"config","gameBalance"));
      if(bSnap.exists())setBalance(bSnap.data());
      const aSnap=await getDocs(collection(db,"announcements"));
      setAnnouncements(aSnap.docs.map(d=>({id:d.id,...d.data()})));
    }catch(e){console.error(e);}
    setLoading(false);
  })();},[]);

  const saveBalance=async()=>{try{await setDoc(doc(db,"config","gameBalance"),balance);alert("저장 완료!");}catch(e){alert("저장 실패");}};
  const addAnnouncement=async()=>{if(!newAnn.title)return;
    try{const ref=await addDoc(collection(db,"announcements"),{...newAnn,active:true,createdAt:new Date().toISOString()});
      setAnnouncements([...announcements,{id:ref.id,...newAnn,active:true,createdAt:new Date().toISOString()}]);setNewAnn({title:"",content:""});}catch(e){}};
  const toggleAnn=async(id,active)=>{try{await updateDoc(doc(db,"announcements",id),{active:!active});
    setAnnouncements(announcements.map(a=>a.id===id?{...a,active:!active}:a));}catch(e){}};
  const deleteAnn=async(id)=>{try{await deleteDoc(doc(db,"announcements",id));setAnnouncements(announcements.filter(a=>a.id!==id));}catch(e){}};
  const resetPlayer=async(id)=>{if(!window.confirm("정말 초기화하시겠습니까?"))return;try{await deleteDoc(doc(db,"players",id));setPlayers(players.filter(p=>p.id!==id));}catch(e){}};
  const adjustPlayer=async(id,field,delta)=>{
    const p=players.find(x=>x.id===id);if(!p||!p.character)return;
    const newChar={...p.character,[field]:Math.max(0,(p.character[field]||0)+delta)};
    try{await setDoc(doc(db,"players",id),{...p,character:newChar},{merge:true});
      setPlayers(players.map(x=>x.id===id?{...x,character:newChar}:x));}catch(e){}};

  const filtered=players.filter(p=>{
    if(!search)return true;const s=search.toLowerCase();
    return p.id?.toLowerCase().includes(s)||(p.character?.className||"").toLowerCase().includes(s);});
  const totalStudy=players.reduce((s,p)=>s+(p.totalStudyMinutes||0),0);
  const avgStudy=players.length?Math.floor(totalStudy/players.length):0;
  const withChar=players.filter(p=>p.character);
  const lvlDist={};withChar.forEach(p=>{const b=Math.floor((p.character.level-1)/5)*5+1;const k=`${b}-${b+4}`;lvlDist[k]=(lvlDist[k]||0)+1;});
  const topPlayers=[...withChar].sort((a,b)=>(b.character.level||0)-(a.character.level||0)).slice(0,5);

  const tabs=[{id:"dashboard",label:"대시보드",icon:"fa-solid fa-chart-line"},{id:"users",label:"유저 관리",icon:"fa-solid fa-users"},
    {id:"balance",label:"밸런스",icon:"fa-solid fa-sliders"},{id:"announce",label:"공지사항",icon:"fa-solid fa-bullhorn"}];
  const inputStyle={padding:10,background:"rgba(255,255,255,0.04)",border:`1px solid ${theme.cardBorder}`,borderRadius:8,color:theme.text,fontSize:14,fontFamily:"inherit",outline:"none",width:"100%"};

  if(loading)return <div style={{display:"flex",alignItems:"center",justifyContent:"center",minHeight:"100vh"}}><FA icon="fa-solid fa-spinner fa-spin" style={{fontSize:32,color:theme.accent}}/></div>;

  return (
    <div style={{maxWidth:800,margin:"0 auto",padding:"16px 20px",minHeight:"100vh"}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:16}}>
        <h2 style={{fontSize:22,fontWeight:800}}><FA icon="fa-solid fa-gear" style={{marginRight:8,color:theme.accent}}/>관리자 패널</h2>
        <button onClick={()=>dispatch({type:"SET_SCREEN",payload:"game"})} style={{background:"none",border:`1px solid ${theme.cardBorder}`,borderRadius:8,padding:"6px 14px",color:theme.textDim,fontSize:12,cursor:"pointer",fontFamily:"inherit"}}>
          <FA icon="fa-solid fa-arrow-left" style={{marginRight:4}}/>게임으로 돌아가기</button>
      </div>
      <div style={{display:"flex",gap:4,marginBottom:16,overflowX:"auto"}}>
        {tabs.map(t=><button key={t.id} onClick={()=>setTab(t.id)} style={{
          background:tab===t.id?theme.accentGrad:"transparent",color:tab===t.id?"#fff":theme.textDim,
          border:`1px solid ${tab===t.id?theme.accent:theme.cardBorder}`,borderRadius:8,padding:"8px 14px",
          fontSize:12,fontWeight:600,cursor:"pointer",whiteSpace:"nowrap",fontFamily:"inherit"}}>
          <FA icon={t.icon} style={{marginRight:6}}/>{t.label}</button>)}
      </div>

      {tab==="dashboard"&&(<div className="fade-in">
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(160px,1fr))",gap:12,marginBottom:16}}>
          {[{label:"총 유저",value:players.length,icon:"fa-solid fa-users",color:theme.accent},
            {label:"활성 유저",value:withChar.length,icon:"fa-solid fa-user-check",color:theme.green},
            {label:"평균 공부",value:`${avgStudy}분`,icon:"fa-solid fa-clock",color:theme.blue},
            {label:"총 공부",value:`${totalStudy}분`,icon:"fa-solid fa-book-open",color:theme.gold}
          ].map((s,i)=><Card key={i} style={{textAlign:"center",padding:16}}>
            <FA icon={s.icon} style={{fontSize:24,color:s.color,marginBottom:8}}/>
            <div style={{fontSize:22,fontWeight:800}}>{s.value}</div>
            <div style={{fontSize:11,color:theme.textDim}}>{s.label}</div>
          </Card>)}
        </div>
        <Card style={{marginBottom:12}}><div style={{fontWeight:700,fontSize:14,marginBottom:12}}><FA icon="fa-solid fa-chart-bar" style={{marginRight:6}}/>레벨 분포</div>
          <div style={{display:"flex",gap:8,alignItems:"flex-end",height:100}}>
            {Object.entries(lvlDist).sort((a,b)=>parseInt(a[0])-parseInt(b[0])).map(([k,v])=>{
              const maxV=Math.max(...Object.values(lvlDist));
              return <div key={k} style={{flex:1,textAlign:"center"}}>
                <div style={{background:theme.accentGrad,borderRadius:4,height:`${(v/maxV)*80}px`,minHeight:4,marginBottom:4}}/>
                <div style={{fontSize:10,color:theme.textDim}}>{k}</div>
                <div style={{fontSize:10,fontWeight:700}}>{v}</div>
              </div>;})}
          </div>
        </Card>
        <Card><div style={{fontWeight:700,fontSize:14,marginBottom:12}}><FA icon="fa-solid fa-trophy" style={{marginRight:6,color:theme.gold}}/>TOP 5 플레이어</div>
          {topPlayers.map((p,i)=><div key={p.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"8px 0",borderBottom:i<4?`1px solid ${theme.border}`:"none"}}>
            <div style={{display:"flex",alignItems:"center",gap:8}}>
              <span style={{fontWeight:800,fontSize:16,color:i===0?theme.gold:i===1?"#c0c0c0":i===2?"#cd7f32":theme.textDim,width:20}}>#{i+1}</span>
              <FA icon={p.character.icon} style={{color:theme.accent}}/>
              <span style={{fontSize:13}}>{p.character.className} <span style={{color:theme.textDim}}>Lv.{p.character.level}</span></span>
            </div>
            <span style={{fontSize:12,color:theme.textDim}}>{p.totalStudyMinutes||0}분</span>
          </div>)}
        </Card>
      </div>)}

      {tab==="users"&&(<div className="fade-in">
        <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="유저 검색..." style={{...inputStyle,marginBottom:12}}/>
        <div style={{display:"flex",flexDirection:"column",gap:8}}>
          {filtered.map(p=>p.character&&(
            <Card key={p.id} style={{padding:12}}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                <div style={{display:"flex",alignItems:"center",gap:8}}>
                  <FA icon={p.character.icon} style={{fontSize:20,color:theme.accent}}/>
                  <div>
                    <div style={{fontWeight:700,fontSize:13}}>{p.character.className} <span style={{color:theme.textDim}}>Lv.{p.character.level}</span></div>
                    <div style={{fontSize:11,color:theme.textDim}}>
                      <FA icon="fa-solid fa-coins" style={{color:theme.gold,marginRight:4}}/>{p.character.gold}G · <FA icon="fa-solid fa-clock" style={{marginRight:4}}/>{p.totalStudyMinutes||0}분 · <FA icon="fa-solid fa-skull" style={{marginRight:4}}/>{p.kills||0}킬</div>
                  </div>
                </div>
                <div style={{display:"flex",gap:4}}>
                  <button onClick={()=>adjustPlayer(p.id,"gold",100)} title="+100G" style={{background:theme.green,color:"#fff",border:"none",borderRadius:6,padding:"4px 8px",fontSize:11,cursor:"pointer"}}>+100G</button>
                  <button onClick={()=>adjustPlayer(p.id,"level",1)} title="+1Lv" style={{background:theme.blue,color:"#fff",border:"none",borderRadius:6,padding:"4px 8px",fontSize:11,cursor:"pointer"}}>+1Lv</button>
                  <button onClick={()=>resetPlayer(p.id)} title="초기화" style={{background:theme.red,color:"#fff",border:"none",borderRadius:6,padding:"4px 8px",fontSize:11,cursor:"pointer"}}>
                    <FA icon="fa-solid fa-trash"/></button>
                </div>
              </div>
            </Card>))}
        </div>
      </div>)}

      {tab==="balance"&&(<div className="fade-in">
        <Card>
          <div style={{fontWeight:700,fontSize:14,marginBottom:16}}><FA icon="fa-solid fa-sliders" style={{marginRight:6}}/>게임 밸런스 설정</div>
          {[{key:"expMul",label:"경험치 배율",icon:"fa-solid fa-star"},{key:"goldMul",label:"골드 배율",icon:"fa-solid fa-coins"},
            {key:"monHpMul",label:"몬스터 HP 배율",icon:"fa-solid fa-heart"},{key:"monAtkMul",label:"몬스터 ATK 배율",icon:"fa-solid fa-burst"}
          ].map(f=><div key={f.key} style={{marginBottom:14}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:6}}>
              <span style={{fontSize:13,fontWeight:600}}><FA icon={f.icon} style={{marginRight:6,color:theme.accent}}/>{f.label}</span>
              <span style={{fontSize:14,fontWeight:800,color:theme.accent}}>x{balance[f.key]?.toFixed(1)||"1.0"}</span>
            </div>
            <input type="range" min="0.1" max="5" step="0.1" value={balance[f.key]||1}
              onChange={e=>setBalance({...balance,[f.key]:parseFloat(e.target.value)})}
              style={{width:"100%",accentColor:theme.accent}}/>
          </div>)}
          <Button onClick={saveBalance} style={{width:"100%",marginTop:8}}>
            <FA icon="fa-solid fa-floppy-disk" style={{marginRight:6}}/>밸런스 저장</Button>
        </Card>
      </div>)}

      {tab==="announce"&&(<div className="fade-in">
        <Card style={{marginBottom:12}}>
          <div style={{fontWeight:700,fontSize:14,marginBottom:12}}><FA icon="fa-solid fa-plus" style={{marginRight:6}}/>새 공지사항</div>
          <input value={newAnn.title} onChange={e=>setNewAnn({...newAnn,title:e.target.value})} placeholder="제목" style={{...inputStyle,marginBottom:8}}/>
          <textarea value={newAnn.content} onChange={e=>setNewAnn({...newAnn,content:e.target.value})} placeholder="내용" rows={3}
            style={{...inputStyle,resize:"vertical"}}/>
          <Button onClick={addAnnouncement} style={{width:"100%",marginTop:8}}>
            <FA icon="fa-solid fa-paper-plane" style={{marginRight:6}}/>공지 등록</Button>
        </Card>
        <div style={{display:"flex",flexDirection:"column",gap:8}}>
          {announcements.map(a=>(
            <Card key={a.id} style={{padding:12,opacity:a.active?1:0.5}}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start"}}>
                <div>
                  <div style={{fontWeight:700,fontSize:14}}>{a.active?<FA icon="fa-solid fa-circle" style={{color:theme.green,fontSize:8,marginRight:6}}/>:
                    <FA icon="fa-regular fa-circle" style={{color:theme.textDim,fontSize:8,marginRight:6}}/>}{a.title}</div>
                  <div style={{fontSize:12,color:theme.textDim,marginTop:4}}>{a.content}</div>
                  <div style={{fontSize:10,color:theme.textMuted,marginTop:4}}>{a.createdAt?.slice(0,10)}</div>
                </div>
                <div style={{display:"flex",gap:4}}>
                  <button onClick={()=>toggleAnn(a.id,a.active)} style={{background:a.active?theme.gold:theme.green,color:"#fff",border:"none",borderRadius:6,padding:"4px 8px",fontSize:11,cursor:"pointer"}}>
                    {a.active?"비활성":"활성"}</button>
                  <button onClick={()=>deleteAnn(a.id)} style={{background:theme.red,color:"#fff",border:"none",borderRadius:6,padding:"4px 8px",fontSize:11,cursor:"pointer"}}>
                    <FA icon="fa-solid fa-trash"/></button>
                </div>
              </div>
            </Card>))}
        </div>
      </div>)}
    </div>);
};

/* ─── Game Screen ─── */
const GameScreen = ({ state, dispatch, isAdmin }) => {
  const { character:c, battle, battleLog, isStudying, studyMinutes, totalStudyMinutes, kills, quests, activeTab, raidState, clanName, notifications } = state;
  const [clanInput,setClanInput]=useState("");
  if(!c) return null;
  const tabs=[{id:"battle",label:"전투",icon:"fa-solid fa-shield-halved"},{id:"quest",label:"퀘스트",icon:"fa-solid fa-scroll"},
    {id:"shop",label:"상점",icon:"fa-solid fa-store"},{id:"clan",label:"클랜",icon:"fa-solid fa-chess-rook"},{id:"raid",label:"레이드",icon:"fa-solid fa-dragon"}];

  return (
    <div style={{maxWidth:480,margin:"0 auto",padding:"12px 16px",minHeight:"100vh"}}>
      {notifications.length>0&&<Toast message={notifications[0]} onDismiss={()=>dispatch({type:"DISMISS_NOTIFICATION"})}/>}
      {/* Header */}
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12}}>
        <div style={{display:"flex",alignItems:"center",gap:8}}>
          <FA icon={c.icon} style={{fontSize:26,color:theme.accent}}/>
          <div><div style={{fontWeight:700,fontSize:14}}>{c.className}</div><div style={{fontSize:11,color:theme.textDim}}>Lv.{c.level}</div></div>
        </div>
        <div style={{textAlign:"right",display:"flex",alignItems:"center",gap:12}}>
          {isAdmin&&<button onClick={()=>dispatch({type:"SET_SCREEN",payload:"admin"})} style={{background:theme.accentGrad,color:"#fff",border:"none",borderRadius:6,padding:"4px 10px",fontSize:11,fontWeight:700,cursor:"pointer",fontFamily:"inherit"}}>
            <FA icon="fa-solid fa-gear" style={{marginRight:4}}/>관리자</button>}
          <div><div style={{fontSize:13,color:theme.gold}}><FA icon="fa-solid fa-coins" style={{marginRight:4}}/>{c.gold}G</div>
            <div style={{fontSize:11,color:theme.textDim}}><FA icon="fa-solid fa-book" style={{marginRight:4}}/>{totalStudyMinutes}분</div></div>
        </div>
      </div>
      {/* Stats */}
      <Card style={{marginBottom:12,padding:12}}>
        <div style={{display:"flex",justifyContent:"space-between",fontSize:11,marginBottom:4}}>
          <span><FA icon="fa-solid fa-heart" style={{color:theme.red,marginRight:4}}/>HP</span><span>{c.hp}/{c.maxHp}</span></div>
        <Bar value={c.hp} max={c.maxHp} color={c.hp<c.maxHp*0.3?theme.red:theme.green} height={10}/>
        <div style={{display:"flex",justifyContent:"space-between",fontSize:11,marginTop:8,marginBottom:4}}>
          <span><FA icon="fa-solid fa-star" style={{color:theme.accent,marginRight:4}}/>EXP</span><span>{c.exp}/{expForLevel(c.level)}</span></div>
        <Bar value={c.exp} max={expForLevel(c.level)} color={theme.accent} height={8}/>
        <div style={{display:"flex",gap:16,marginTop:8,fontSize:11,color:theme.textDim}}>
          <span><FA icon="fa-solid fa-khanda" style={{marginRight:4}}/>{c.atk+(c.bonusAtk||0)}</span>
          <span><FA icon="fa-solid fa-shield-halved" style={{marginRight:4}}/>{c.def+(c.bonusDef||0)}</span>
          <span><FA icon="fa-solid fa-wind" style={{marginRight:4}}/>{c.spd+(c.bonusSpd||0)}</span>
        </div>
      </Card>
      {/* Study Detector */}
      <StudyDetector isStudying={isStudying} studyMinutes={studyMinutes} dispatch={dispatch}/>
      {/* Tabs */}
      <div style={{display:"flex",gap:4,marginBottom:12,overflowX:"auto",paddingBottom:4}}>
        {tabs.map(t=><button key={t.id} onClick={()=>dispatch({type:"SET_TAB",payload:t.id})} style={{
          background:activeTab===t.id?theme.accentGrad:"transparent",color:activeTab===t.id?"#fff":theme.textDim,
          border:`1px solid ${activeTab===t.id?theme.accent:theme.cardBorder}`,borderRadius:8,padding:"8px 12px",
          fontSize:12,fontWeight:600,cursor:"pointer",whiteSpace:"nowrap",fontFamily:"inherit",transition:"all 0.2s"}}>
          <FA icon={t.icon} style={{marginRight:4}}/>{t.label}</button>)}
      </div>
      {/* Tab Content */}
      <div className="fade-in">
        {activeTab==="battle"&&(<div>
          {battle?(<Card style={{padding:16}}>
            <div style={{textAlign:"center",marginBottom:12}}>
              <div className={battle.hp<battle.maxHp*0.3?"shake":""} style={{fontSize:44,color:theme.red}}><FA icon={battle.icon}/></div>
              <div style={{fontWeight:700,marginTop:4}}>{battle.name}</div>
              <div style={{marginTop:8}}><Bar value={battle.hp} max={battle.maxHp} color={theme.red} height={10} showText/></div></div>
            <div style={{background:"rgba(0,0,0,0.3)",borderRadius:8,padding:10,maxHeight:120,overflowY:"auto"}}>
              {battleLog.map((l,i)=><div key={i} style={{fontSize:12,color:i===battleLog.length-1?theme.text:theme.textDim,marginBottom:2}}>{l}</div>)}
            </div>
          </Card>):(<Card style={{textAlign:"center",padding:24}}>
            {isStudying?(<><div style={{fontSize:32,color:theme.accent,animation:"pulse 2s infinite"}}><FA icon="fa-solid fa-shield-halved"/></div>
              <div style={{fontWeight:700,marginTop:8}}>자동 사냥 중...</div>
              <div style={{fontSize:12,color:theme.textDim,marginTop:4}}>공부하는 동안 캐릭터가 사냥합니다</div>
              <div style={{fontSize:12,color:theme.textDim,marginTop:8}}>처치: {kills}마리</div></>
            ):(<><div style={{fontSize:32,color:theme.textDim}}><FA icon="fa-solid fa-moon"/></div>
              <div style={{fontWeight:700,marginTop:8}}>대기 중</div>
              <div style={{fontSize:12,color:theme.textDim,marginTop:4}}>공부를 시작하면 자동 사냥이 활성화됩니다</div>
              <Button onClick={()=>dispatch({type:"START_BATTLE"})} style={{marginTop:12}}>수동 전투</Button></>)}
          </Card>)}
          {c.hp<c.maxHp&&<Button variant="success" onClick={()=>dispatch({type:"HEAL_CHARACTER"})} style={{width:"100%",marginTop:8}}>
            <FA icon="fa-solid fa-flask" style={{marginRight:6}}/>HP 회복 (무료)</Button>}
        </div>)}
        {activeTab==="quest"&&(<div style={{display:"flex",flexDirection:"column",gap:8}}>
          {QUESTS.map(q=>{const done=quests[q.id],prog=q.type==="study"?Math.min(totalStudyMinutes,q.target):Math.min(kills,q.target),can=!done&&prog>=q.target;
            return <Card key={q.id} style={{opacity:done?0.5:1}}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                <div><div style={{fontWeight:700,fontSize:14}}>{done?<FA icon="fa-solid fa-circle-check" style={{color:theme.green,marginRight:4}}/>:""}{q.name}</div>
                  <div style={{fontSize:12,color:theme.textDim}}>{q.desc}</div>
                  <div style={{fontSize:11,color:theme.gold,marginTop:4}}>{q.rewardExp}EXP + {q.rewardGold}G</div></div>
                <div style={{textAlign:"right"}}>{!done&&<div style={{fontSize:12,marginBottom:4}}>{prog}/{q.target}</div>}
                  {can&&<Button variant="success" onClick={()=>dispatch({type:"COMPLETE_QUEST",payload:q})} style={{fontSize:12,padding:"6px 12px"}}>완료</Button>}</div>
              </div>{!done&&<Bar value={prog} max={q.target} color={theme.green} height={4}/>}
            </Card>;})}
        </div>)}
        {activeTab==="shop"&&(<div style={{display:"flex",flexDirection:"column",gap:8}}>
          <div style={{fontSize:13,color:theme.gold,marginBottom:4}}><FA icon="fa-solid fa-coins" style={{marginRight:4}}/>보유 골드: {c.gold}G</div>
          {SHOP_ITEMS.map(item=><Card key={item.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
            <div><div style={{fontWeight:700,fontSize:14}}><FA icon={item.icon} style={{color:theme.accent,marginRight:6}}/>{item.name}</div>
              <div style={{fontSize:12,color:theme.textDim}}>{item.desc}</div></div>
            <Button disabled={c.gold<item.cost} onClick={()=>dispatch({type:"BUY_ITEM",payload:item})} style={{fontSize:12,padding:"6px 12px"}}>{item.cost}G</Button>
          </Card>)}
        </div>)}
        {activeTab==="clan"&&(<div>
          {clanName?(<Card style={{textAlign:"center"}}><FA icon="fa-solid fa-chess-rook" style={{fontSize:32,color:theme.accent,marginBottom:8}}/>
            <div style={{fontWeight:700,fontSize:18}}>{clanName}</div>
            <div style={{fontSize:12,color:theme.textDim,marginTop:4}}>클랜원: {state.clanMembers.length}명</div>
            <div style={{marginTop:12,display:"flex",flexWrap:"wrap",gap:8,justifyContent:"center"}}>
              {state.clanMembers.map((m,i)=><span key={i} style={{background:"rgba(255,255,255,0.05)",padding:"4px 12px",borderRadius:16,fontSize:12}}>{m}</span>)}</div>
          </Card>):(<Card style={{textAlign:"center",padding:24}}>
            <FA icon="fa-solid fa-chess-rook" style={{fontSize:32,color:theme.accent,marginBottom:8}}/>
            <div style={{fontWeight:700,marginBottom:12}}>클랜 생성</div>
            <input value={clanInput} onChange={e=>setClanInput(e.target.value)} placeholder="클랜 이름"
              style={{padding:10,background:"rgba(255,255,255,0.04)",border:`1px solid ${theme.cardBorder}`,borderRadius:8,color:theme.text,fontSize:14,fontFamily:"inherit",outline:"none",marginBottom:12,width:"100%"}}/>
            <Button disabled={!clanInput.trim()} onClick={()=>{dispatch({type:"CREATE_CLAN",payload:clanInput.trim()});setClanInput("")}} style={{width:"100%"}}>클랜 생성</Button>
          </Card>)}
        </div>)}
        {activeTab==="raid"&&(<div>
          {raidState?(<Card style={{padding:16}}>
            <div style={{textAlign:"center"}}>
              <div style={{fontSize:12,color:theme.textDim}}><FA icon={raidState.icon} style={{marginRight:4}}/>{raidState.name}</div>
              <div style={{fontSize:24,fontWeight:700,margin:"8px 0"}}>{raidState.bossName}</div>
              <Bar value={Math.max(0,raidState.currentHp)} max={raidState.bossHp} color={theme.red} height={12} showText/></div>
            <div style={{background:"rgba(0,0,0,0.3)",borderRadius:8,padding:10,marginTop:12,maxHeight:140,overflowY:"auto"}}>
              {raidState.log.map((l,i)=><div key={i} style={{fontSize:12,color:i===raidState.log.length-1?theme.text:theme.textDim,marginBottom:2}}>{l}</div>)}</div>
            {raidState.phase!=="fighting"&&<Button onClick={()=>dispatch({type:"CLEAR_RAID"})} style={{width:"100%",marginTop:12}}>돌아가기</Button>}
          </Card>):(<div style={{display:"flex",flexDirection:"column",gap:8}}>
            {RAIDS.map(r=><Card key={r.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",opacity:c.level<r.minLv?0.4:1}}>
              <div><div style={{fontWeight:700}}><FA icon={r.icon} style={{color:theme.accent,marginRight:6}}/>{r.name}</div>
                <div style={{fontSize:12,color:theme.textDim}}>보스: {r.bossName} (HP: {r.bossHp})</div>
                <div style={{fontSize:11,color:theme.gold}}>보상: {r.rewardExp}EXP + {r.rewardGold}G</div>
                <div style={{fontSize:11,color:c.level>=r.minLv?theme.green:theme.red}}>필요 레벨: {r.minLv}</div></div>
              <Button disabled={c.level<r.minLv||!isStudying} onClick={()=>dispatch({type:"START_RAID",payload:r})} style={{fontSize:12,padding:"8px 14px"}}>
                {!isStudying?"공부 필요":"도전"}</Button>
            </Card>)}
          </div>)}
        </div>)}
      </div>
      {state.user&&<div style={{textAlign:"center",marginTop:24,paddingBottom:24}}>
        <button onClick={()=>signOut(auth)} style={{background:"none",border:"none",color:theme.textDim,fontSize:12,cursor:"pointer",fontFamily:"inherit"}}>
          <FA icon="fa-solid fa-right-from-bracket" style={{marginRight:4}}/>로그아웃</button></div>}
    </div>);
};

/* ─── Main App ─── */
export default function App() {
  const [state,dispatch]=useReducer(gameReducer,initialState);
  const [authError,setAuthError]=useState("");
  const [loading,setLoading]=useState(true);
  const battleTimer=useRef(null), studyTimer=useRef(null), raidTimer=useRef(null), autoSaveTimer=useRef(null);

  const isAdmin=state.user?.email===ADMIN_EMAIL;

  useEffect(()=>{const unsub=onAuthStateChanged(auth,async user=>{
    if(user){dispatch({type:"SET_USER",payload:{uid:user.uid,email:user.email}});
      try{const snap=await getDoc(doc(db,"players",user.uid));if(snap.exists())dispatch({type:"LOAD_SAVE",payload:snap.data()});
        else dispatch({type:"SET_SCREEN",payload:"classSelect"});}
      catch(e){dispatch({type:"SET_SCREEN",payload:"classSelect"});}}
    setLoading(false);});return()=>unsub();},[]);

  const saveGame=useCallback(async()=>{if(!state.user||!state.character)return;
    try{await setDoc(doc(db,"players",state.user.uid),{
      character:state.character,kills:state.kills,totalStudyMinutes:state.totalStudyMinutes,
      quests:state.quests,clanName:state.clanName,clanMembers:state.clanMembers,lastSaved:new Date().toISOString()});}
    catch(e){}},[state.user,state.character,state.kills,state.totalStudyMinutes,state.quests,state.clanName,state.clanMembers]);

  useEffect(()=>{autoSaveTimer.current=setInterval(saveGame,30000);return()=>clearInterval(autoSaveTimer.current);},[saveGame]);
  useEffect(()=>{if(state.isStudying&&state.character){battleTimer.current=setInterval(()=>{
    if(!state.battle)dispatch({type:"START_BATTLE"});else dispatch({type:"BATTLE_TICK"});},1200);}
    else clearInterval(battleTimer.current);return()=>clearInterval(battleTimer.current);},[state.isStudying,state.battle,state.character]);
  useEffect(()=>{if(state.isStudying){studyTimer.current=setInterval(()=>dispatch({type:"STUDY_TICK"}),60000);}
    else clearInterval(studyTimer.current);return()=>clearInterval(studyTimer.current);},[state.isStudying]);
  useEffect(()=>{if(state.raidState&&state.raidState.phase==="fighting"&&state.isStudying){
    raidTimer.current=setInterval(()=>dispatch({type:"RAID_TICK"}),1500);}
    else clearInterval(raidTimer.current);return()=>clearInterval(raidTimer.current);},[state.raidState,state.isStudying]);
  useEffect(()=>{if(state.notifications.length>0){const t=setTimeout(()=>dispatch({type:"DISMISS_NOTIFICATION"}),3000);return()=>clearTimeout(t);}},[state.notifications]);

  const handleLogin=async(email,pw)=>{setAuthError("");try{await signInWithEmailAndPassword(auth,email,pw);}
    catch(e){setAuthError(e.code==="auth/invalid-credential"?"이메일 또는 비밀번호가 잘못되었습니다.":e.message);}};
  const handleRegister=async(email,pw)=>{setAuthError("");try{await createUserWithEmailAndPassword(auth,email,pw);}
    catch(e){setAuthError(e.code==="auth/email-already-in-use"?"이미 사용 중인 이메일입니다.":e.code==="auth/weak-password"?"비밀번호가 너무 짧습니다.":e.message);}};

  if(loading)return <div style={{display:"flex",alignItems:"center",justifyContent:"center",minHeight:"100vh"}}><style>{css}</style>
    <FA icon="fa-solid fa-shield-halved fa-beat" style={{fontSize:48,color:theme.accent}}/></div>;

  return (<div><style>{css}</style>
    {state.screen==="title"&&<TitleScreen dispatch={dispatch} onLogin={handleLogin} onRegister={handleRegister} error={authError}/>}
    {state.screen==="classSelect"&&<ClassSelect dispatch={dispatch}/>}
    {state.screen==="game"&&<GameScreen state={state} dispatch={dispatch} isAdmin={isAdmin}/>}
    {state.screen==="admin"&&isAdmin&&<AdminScreen dispatch={dispatch} user={state.user}/>}
  </div>);
}
