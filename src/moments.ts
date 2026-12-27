import {clawTarget, mouth, STEP, type Animal, type World} from './sim.ts'

export type Moment = {frame:number,label:string,description:string,priority:number}

// Read only the tracked animal. A meal can be lost, a step delayed or a
// division interrupted. The time of each cue belongs to this observation.
export function moment(w:World,a:Animal,frame:number,initialPhase:number,wasAlarmed:boolean):Moment|undefined {
  const cue=(label:string,description:string,priority=1)=>({frame,label,description,priority})
  const event=w.events.findLast(e=>e.tick===w.tick && e.actor===a.id && e.kind!=='release')
  if(event?.kind==='interrupted') return cue('脱离','藻细胞随水流脱离',4)
  if(event?.kind==='split') return cue('分离','两个子体分开',4)
  if(a.alarm && !wasAlarmed) {
    switch(a.species) {
      case 'volvox': return cue('翻滚','随水流翻滚',3)
      case 'paramecium': return a.division?cue('暂缓','分裂暂停，避开水流',3):a.dart?cue('前游','尾部受扰，加速前游',3):cue('退避','反向划动',3)
      case 'rotifer': return cue('缩回','收缩轮冠',3)
      case 'daphnia': return cue('跳跃','划动触角避让',3)
      case 'tardigrade': return cue('抓紧','收拢足肢，抓紧藻丝',3)
    }
  }
  const crosses=(value:number,at:number,previous=value-STEP)=>value>=at && previous<at
  switch(a.species) {
    case 'rotifer': {
      if(event?.kind==='contact') return cue('捕获','口部捕获藻细胞',4)
      if(crosses(a.swallowed,1.07)) return cue('挤压','咀嚼器挤压藻细胞',3)
      if(crosses(a.swallowed,2.08)) return cue('输送','沿消化道输送',1)
      if(crosses(a.swallowed,3.09)) return cue('入胃','藻细胞进入胃部',2)
      if(a.prey && !a.swallowed) {
        const now=mouth(a,a.size),before=mouth(a.previous,a.size)
        const radius=74*a.size
        if(Math.hypot(a.prey.x-now.x,a.prey.y-now.y)<=radius &&
          Math.hypot(a.prey.previous.x-before.x,a.prey.previous.y-before.y)>radius)
          return cue('卷入','纤毛将藻细胞卷向口部')
      }
      break
    }
    case 'daphnia':
      if(event?.kind==='strain') return cue('截留','滤毛截住藻细胞',4)
      if(event?.kind==='contact') return cue('吞咽','藻细胞进入食道',3)
      if(event?.kind==='graze') return cue('消化','完成肠道输送',2)
      if(crosses(a.filtering,1)) return cue('引流','胸肢扇动，水流带入绿藻')
      if(crosses(a.filtering,3.6)) return cue('转运','沿腹侧食物沟转运')
      if(crosses(a.swallowed,1.32)) return cue('入肠','藻细胞进入中肠',2)
      break
    case 'paramecium':
      if(crosses(a.division,.06,a.previous.division)) return cue('伸长','胞体伸长，大核拉长',2)
      if(crosses(a.division,.31,a.previous.division)) return cue('口沟','新口沟形成')
      if(crosses(a.division,.56,a.previous.division)) return cue('分核','大核分开',3)
      if(crosses(a.division,.81,a.previous.division)) return cue('缢缩','分裂沟加深，胞质桥收窄',2)
      break
    case 'tardigrade': {
      if(a.alarm || a.contraction>.32) break
      const {phase,stride}=clawTarget(a,a,3,true,a.age)
      const before=clawTarget(a,a.previous,3,true,a.age-STEP).phase
      if(crosses(phase,.75,before)) return cue('探伸',stride<0?'抬起前足，向后探伸':'抬起前足，向前探伸',2)
      if(phase<before) return cue('落爪','前爪落下，钩住藻丝',3)
      if(crosses(phase,.31,before)) return stride<0?cue('后移','爪尖抓牢，身体后移'):cue('前移','爪尖抓牢，身体前移')
      break
    }
    case 'volvox': {
      // The daughter sphere turns by 0.6 radians per radian of colony phase.
      const turns=(phase:number)=>Math.floor((phase-initialPhase)*.6/(Math.PI/6))
      const n=turns(a.phase)
      if(n>turns(a.previous.phase) && n>0) return cue(n*30+'°','子群体转过 '+n*30+'°')
    }
  }
}

// Prioritise contact and separation over adjacent phases on narrow screens.
export function visibleMoments(moments:Moment[],start:number,end:number,width:number) {
  const visible:Moment[]=[]
  const scale=width/(end-start)
  const candidates=moments.filter(m=>m.frame>=start && m.frame<=end)
  for(const m of candidates.sort((a,b)=>b.priority-a.priority)) {
    if(visible.every(p=>Math.abs(m.frame-p.frame)*scale >= (m.label.length>3 || p.label.length>3?42:26)))
      visible.push(m)
  }
  return visible.sort((a,b)=>a.frame-b.frame)
}
