import { useEffect, useRef, useState, type FormEvent } from 'react';
import { BellRing, ChevronDown, Clock, Send, Sparkles } from 'lucide-react';
import { AvatarDot } from '../../src/original/components/AvatarChip';
import { GameStickerArt, HeroSquadIllustration } from '../../src/original/components/GameArtwork';
import ticket from '../../src/original/components/RecommendationCard.module.css';
import type { Candidate, GameTag } from '../../src/original/domain/types';
import { rebookOptions } from '../rebook.mjs';
import {
  GAME_LABELS,
  REPLY_LABELS,
  formatTimestamp,
  memberReply,
  memberEta,
  relativeTime,
  tonightDeadline,
  type ReservationDraft,
  type Invite,
  type Snapshot,
  type WriteFn,
} from '../types';

type HomeViewProps = Readonly<{
  snap: Snapshot;
  active: boolean;
  reconnecting: boolean;
  game: GameTag;
  custom: string;
  busy: boolean;
  busyKey: string | null;
  onGameChange: (g: GameTag) => void;
  onCustomChange: (v: string) => void;
  candidates: Candidate[];
  onRebook: (draft: ReservationDraft) => void;
  write: WriteFn;
  nudgeCooldowns?: Readonly<Record<string, number>>;
  onNudgeSent?: (memberId: string, expiresAtPerf: number) => void;
}>;

export function HomeView({
  snap,
  active,
  reconnecting,
  game,
  custom,
  busy,
  busyKey,
  onGameChange,
  onCustomChange,
  candidates,
  onRebook,
  write,
  nudgeCooldowns,
  onNudgeSent,
}: HomeViewProps) {
  const [, setTick] = useState(0);
  const [availabilityOpen, setAvailabilityOpen] = useState(false);
  const [availabilityRetry, setAvailabilityRetry] = useState<string | null>(null);
  const [rebookOpen, setRebookOpen] = useState<string | null>(null);
  const [moreOptions, setMoreOptions] = useState(false);
  const [waitWarning, setWaitWarning] = useState<{id:string;reply:string} | null>(null);
  const [launchNotice, setLaunchNotice] = useState('');
  const [localNudgeCooldowns, setLocalNudgeCooldowns] = useState<Record<string, number>>({});
  const [cooldownTick, setCooldownTick] = useState(0);
  const [nudgeNotice, setNudgeNotice] = useState<{ inviteId: string; text: string } | null>(null);
  const mountedRef = useRef(true);
  const customRef = useRef(custom);
  customRef.current = custom;
  const isControlledCooldown = nudgeCooldowns !== undefined;
  const activeNudgeCooldowns = nudgeCooldowns ?? localNudgeCooldowns;

  const elapsed = snap.clientClock === undefined ? 0 : Math.max(0, performance.now() - snap.clientClock);
  const now = snap.now + elapsed;
  const minutesSinceSync = Math.floor(elapsed / 60000);
  const getLiveNow = () =>
    snap.clientClock === undefined ? now : snap.now + Math.max(0, performance.now() - snap.clientClock);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  useEffect(() => {
    if (!active || snap.clientClock === undefined) return;
    const origin = snap.clientClock;
    let timer: ReturnType<typeof setTimeout>;
    function schedule() {
      const elapsed = Math.max(0, performance.now() - origin);
      const now = snap.now + elapsed;
      // Sync age changes every minute. Booking slots, midnight and 23:00 fall on half-hour boundaries.
      let delay = Math.min(60000 - elapsed % 60000, 1800000 - now % 1800000);
      function at(time: number | null | undefined) {
        if (time != null && time > now) delay = Math.min(delay, time - now);
      }
      for (const member of snap.members) {
        if (member.last_seen) at(member.last_seen + 90000);
        at(member.available_until);
      }
      for (const invite of snap.invites) {
        at(invite.expires_at);
        at(invite.r1_eta);
        at(invite.r2_eta);
        at(invite.r3_eta);
      }
      timer = setTimeout(() => {
        setTick(tick => tick + 1);
        schedule();
      }, Math.max(1, Math.ceil(delay)));
    }
    schedule();
    return () => clearTimeout(timer);
  }, [active, snap]);
  useEffect(() => {
    if (!launchNotice) return;
    const timer = setTimeout(() => setLaunchNotice(''), 4000);
    return () => clearTimeout(timer);
  }, [launchNotice]);
  useEffect(() => {
    if (!nudgeNotice) return;
    const timer = setTimeout(() => setNudgeNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [nudgeNotice]);
  useEffect(() => {
    const entries = Object.entries(activeNudgeCooldowns);
    if (entries.length === 0) return;
    const current = performance.now();
    let nextDelay = Infinity;
    let hasExpired = false;
    for (const [, expiresAt] of entries) {
      const remaining = expiresAt - current;
      if (remaining <= 0) {
        hasExpired = true;
      } else if (remaining < nextDelay) {
        nextDelay = remaining;
      }
    }
    if (!isControlledCooldown && hasExpired) {
      setLocalNudgeCooldowns((prev) => {
        let changed = false;
        const next: Record<string, number> = {};
        for (const [k, exp] of Object.entries(prev)) {
          if (exp > current) next[k] = exp;
          else changed = true;
        }
        return changed ? next : prev;
      });
      return;
    }
    if (!Number.isFinite(nextDelay)) return;
    const timer = setTimeout(() => {
      const checkNow = performance.now();
      if (isControlledCooldown) {
        setCooldownTick((c) => c + 1);
      } else {
        setLocalNudgeCooldowns((prev) => {
          let changed = false;
          const next: Record<string, number> = {};
          for (const [k, exp] of Object.entries(prev)) {
            if (exp > checkNow) next[k] = exp;
            else changed = true;
          }
          return changed ? next : prev;
        });
      }
    }, Math.ceil(nextDelay) + 25);
    return () => clearTimeout(timer);
  }, [activeNudgeCooldowns, cooldownTick, isControlledCooldown]);
  const invites = snap.invites.map(i => i.expires_at <= now ? {...i, status:'expired' as const} : i);
  const activeInvites = invites.filter(i => i.status !== 'expired');
  const expiredInvites = invites.filter(i => i.status === 'expired');
  const callable = snap.members.filter(m => (m.available_until ?? 0) > now);
  const missing = snap.members.filter(m => (m.available_until ?? 0) <= now);
  const me = snap.members.find(m => m.id === snap.me.id);
  const myUntil = me?.available_until ?? 0;
  const options = rebookOptions(candidates, snap.reservations, now);
  const unanswered = snap.members.filter(m => m.scheduleStatus === 'unanswered' || (!m.scheduleStatus && !m.schedule.length));
  const rebookEnabled = snap.features?.rebook === true;
  async function availability(choice:string) {
    if (busy || !me || me.availability_revision === undefined) return;
    const ok = await write('/api/availability', {choice, revision:me.availability_revision}, true, 'availability-'+choice);
    if (!mountedRef.current) return;
    setAvailabilityRetry(ok ? null : choice);
    if (ok) setAvailabilityOpen(false);
  }
  function book(inv:Invite, from:number|null) {
    onRebook({game:inv.game,title:inv.title,from});
  }
  function toggleRebook(inv:Invite) {
    if (!rebookEnabled) { book(inv,null); return; }
    setRebookOpen(v => v === inv.id ? null : inv.id);
    setMoreOptions(false);
  }
  function renderRebook(inv:Invite) {
    return <div className="stackForm rebookOptions">
      <button type="button" className="btnSecondary btnFull" onClick={() => toggleRebook(inv)}>换个时间约</button>
      {rebookEnabled && rebookOpen === inv.id && <>
        {unanswered.length > 0 ? <p className="helperText">{unanswered.map(m=>m.nickname).join('、')}还没填时间</p> : options.length === 0 ? <p className="helperText">未来七天还没有共同空闲（已避开现有预约）</p> : <>
          {(moreOptions ? options : options.slice(0,1)).map(o => <div key={o.from} className="subCard stackForm">
            <strong>{relativeTime(o.from*1800000,now)} – {relativeTime(o.to*1800000,now)}，三人都有空</strong>
            <button type="button" className="btnPrimary btnFull" onClick={()=>book(inv,o.from)}>用这个时间约 {inv.title}</button>
          </div>)}
          {options.length > 1 && !moreOptions && <button type="button" className="btnGhostSm" onClick={()=>setMoreOptions(true)}>看其他时间</button>}
        </>}
        <button type="button" className="btnGhostSm" onClick={()=>book(inv,null)}>手动选时间</button>
      </>}
    </div>;
  }
  const customEmpty = game === 'custom' && !custom.trim();

  function isNudgeCooling(memberId: string) {
    const expiresAt = activeNudgeCooldowns[memberId];
    return expiresAt !== undefined && performance.now() < expiresAt;
  }

  async function handleLaunch(e: FormEvent) {
    e.preventDefault();
    if (busy || customEmpty) return;
    const submittedGame = game;
    const submittedTitle = custom.trim();
    setLaunchNotice('');
    const ok = await write('/api/invites', { game: submittedGame, title: submittedTitle }, true, 'launch-invite');
    if (!ok || !mountedRef.current) return;
    if (submittedGame === 'custom' && customRef.current.trim() === submittedTitle) {
      onCustomChange('');
    }
    setLaunchNotice('已发车，正在通知队友');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleNudge(inv: Invite, member: Snapshot['members'][number]) {
    if (busy || isNudgeCooling(member.id)) return;
    const key = `nudge-${inv.id}-${member.id}`;
    const ok = await write(`/api/invites/${inv.id}/nudge`, { recipient: member.id }, true, key);
    if (!ok) return;
    const expiresAtPerf = performance.now() + 60000;
    if (onNudgeSent) {
      onNudgeSent(member.id, expiresAtPerf);
    }
    if (mountedRef.current) {
      if (!isControlledCooldown) {
        setLocalNudgeCooldowns((prev) => ({ ...prev, [member.id]: expiresAtPerf }));
      }
      setNudgeNotice({ inviteId: inv.id, text: `已催促 ${member.nickname}` });
    }
  }

  function renderTicket(inv: Invite) {
    const myReply = memberReply(inv, snap.me.id);
    const waiting = ['5','10','30'].includes(myReply);
    const warning = waitWarning?.id === inv.id ? waitWarning : null;
    const nudgeTargets = snap.members.filter(
      (m) => m.id !== snap.me.id && !['ready', 'no'].includes(memberReply(inv, m.id)),
    );

    return (
      <section
        id={`invite-${inv.id}`}
        key={inv.id}
        className={`${ticket.ticket} ${inv.status === 'assembled' ? ticket.ticketReady : ''} ${
          inv.status === 'expired' ? 'ticketExpired' : ''
        }`}
      >
        <div className={ticket.ticketTop}>
          <GameStickerArt game={inv.game} size={64} />
          <div className={ticket.ticketHeadInfo}>
            <div className={ticket.stampRow}>
              <span
                className={
                  inv.status === 'assembled'
                    ? ticket.readyBadge
                    : inv.status === 'pending'
                      ? ticket.amberBadge
                      : ticket.neutralBadge
                }
              >
                {inv.status === 'assembled'
                  ? '集结成功'
                  : inv.status === 'expired'
                    ? '已过期'
                    : '等待队友'}
              </span>
            </div>
            <h2 className={ticket.roomTitle}>{inv.title}</h2>
            <p className={`${ticket.roomMeta} tabular`}>
              {formatTimestamp(inv.created_at)} · 三人发车
            </p>
          </div>
        </div>

        <div className={ticket.perforation}>
          <span className={ticket.notchLeft} />
          <span className={ticket.dashedLine} />
          <span className={ticket.notchRight} />
        </div>

        <div className={ticket.ticketBottom}>
          <div className="replyList">
            {snap.members.map((m) => {
              const r = memberReply(inv, m.id);
              const eta = memberEta(inv, m.id);
              const label = eta !== null && ['5','10','30'].includes(r) ? (eta <= now ? '原预计 '+relativeTime(eta,now)+' 到，待本人确认' : '预计 '+relativeTime(eta,now)+' 到') : REPLY_LABELS[r] || r;
              const isMe = m.id === snap.me.id;
              return (
                <div key={m.id} className="replyMemberRow">
                  <span className="replyMemberMeta">
                    <AvatarDot name={m.nickname} seed={m.id} size="sm" isMe={isMe} />
                    <span className="replyMemberName">{m.nickname}</span>
                    {isMe && <span className="mePill">我</span>}
                  </span>
                  <span className={`replyPill replyPill_${r}`}>{label}</span>
                </div>
              );
            })}
          </div>

          {inv.status === 'pending' && (
            <div className="ticketActionGroup">
              <div className="replyButtons" role="group" aria-label="回复车票状态">
                {(waiting ? ['ready','5','10','30','no'] : Object.keys(REPLY_LABELS).filter(x=>x!=='pending'))
                  .map((r) => {
                    const key = `reply-${inv.id}-${r}`;
                    const isSelected = myReply === r;
                    return (
                      <button
                        key={r}
                        type="button"
                        disabled={busy || (isSelected && (r === 'ready' || r === 'no'))}
                        className={`btnChip ${isSelected ? 'isSelected' : ''} ${
                          r === 'ready' ? 'btnChipReady' : ''
                        }`}
                        onClick={() => {
                          const liveNow = getLiveNow();
                          if (liveNow >= inv.expires_at) {
                            setWaitWarning(null);
                            setTick((tick) => tick + 1);
                            return;
                          }
                          if (['5', '10', '30'].includes(r) && liveNow + Number(r) * 60000 >= inv.expires_at) {
                            setTick((tick) => tick + 1);
                            setWaitWarning({ id: inv.id, reply: r });
                            return;
                          }
                          setWaitWarning(null);
                          void write(`/api/invites/${inv.id}/reply`, { reply: r, revision: inv.revision }, true, key);
                        }}
                      >
                        {busyKey === key ? '提交中…' : waiting && r==='ready' ? '我到了' : waiting && r==='5' ? '再等 5 分钟' : REPLY_LABELS[r]}
                      </button>
                    );
                  })}
              </div>

              {warning && <div className="stackForm">
                <p role="alert" className="fieldError">这张车票会先到期</p>
                <button type="button" className="btnGhostSm" disabled={busy} onClick={()=>{
                  if (getLiveNow() >= inv.expires_at) {
                    setWaitWarning(null);
                    setTick((tick) => tick + 1);
                    return;
                  }
                  setWaitWarning(null);
                  void write(`/api/invites/${inv.id}/reply`,{reply:warning.reply,revision:inv.revision},true,`reply-${inv.id}-${warning.reply}`);
                }}>仍然等待</button>
                {renderRebook(inv)}
                <button type="button" className="btnGhostSm" onClick={()=>setWaitWarning(null)}>取消</button>
              </div>}
              {nudgeTargets.length > 0 && (
                <div className="nudgeRow">
                  {nudgeTargets.map((m) => {
                    const key = `nudge-${inv.id}-${m.id}`;
                    const cooling = isNudgeCooling(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        className="btnGhostSm"
                        disabled={busy || cooling}
                        aria-label={cooling ? `已催促 ${m.nickname}` : undefined}
                        onClick={() => void handleNudge(inv, m)}
                      >
                        <BellRing size={14} aria-hidden="true" />
                        <span>
                          {busyKey === key ? '催促中…' : cooling ? '已催促' : `催促 ${m.nickname}`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
              {nudgeNotice?.inviteId === inv.id && (
                <p role="status" className="inlineNotice">
                  {nudgeNotice.text}
                </p>
              )}
            </div>
          )}

          {!warning && rebookEnabled && (inv.status==='expired' && !snap.members.every(m=>memberReply(inv,m.id)==='ready') || inv.status==='pending' && snap.members.some(m=>memberReply(inv,m.id)==='no')) && renderRebook(inv)}
          <p className="ticketFoot tabular">
            <Clock size={13} aria-hidden="true" />
            <span>有效至 {formatTimestamp(inv.expires_at)}</span>
          </p>
        </div>
      </section>
    );
  }

  return (
    <>
      {launchNotice && (
        <p role="status" className="inlineNotice">
          {launchNotice}
        </p>
      )}

      {activeInvites.length > 0 && (
        <div className="stackGroup" aria-label="进行中的约局车票">
          {activeInvites.map(renderTicket)}
        </div>
      )}

      <section className="paper squadCard">
        <div className="squadTop">
          <div className="squadArt">
            <HeroSquadIllustration />
          </div>
          <div className="squadIntro">
            <h2 className="sectionHeading">开黑小队</h2>
            <p className="sectionSub">
              {reconnecting && '正在重连 · '}{minutesSinceSync ? `${minutesSinceSync} 分钟前同步` : '刚刚同步'}
            </p>
          </div>
        </div>
        <div className="members">
          {snap.members.map((m) => {
            const online = Boolean(m.last_seen && now - m.last_seen < 90000);
            const isMe = m.id === snap.me.id;
            const until = m.available_until ?? 0;
            const available = until > now;
            return (
              <div key={m.id} className="memberItem">
                <AvatarDot name={m.nickname} seed={m.id} isMe={isMe} />
                <div className="memberIdentity">
                  <span className="replyMemberMeta">
                    <strong className="memberName">{m.nickname}</strong>
                    {isMe && <span className="mePill">我</span>}
                  </span>
                  <span className={`onlinePill ${online ? 'isOnline' : ''}`}><span className="statusDot" aria-hidden="true" />{online ? '近期在线' : '未近期活跃'}</span>
                </div>
                <span className={`availabilityStatus ${available ? 'isCallable' : ''}`}>{available ? '可喊到 '+relativeTime(until,now) : '未表态'}</span>
                {isMe && m.availability_revision !== undefined && (
                  <div className="availabilityActions">
                    <button
                      type="button"
                      className="btnGhostSm"
                      aria-expanded={availabilityOpen}
                      disabled={busy}
                      onClick={() => setAvailabilityOpen((v) => !v)}
                    >
                      {available ? '延长' : '我现在可喊'}
                    </button>
                    {available && (
                      <button
                        type="button"
                        className="btnGhostSm"
                        disabled={busy}
                        onClick={() => void availability('end')}
                      >
                        提前结束
                      </button>
                    )}
                  </div>
                )}
                {isMe && m.availability_revision !== undefined && availabilityOpen && (
                  <div className="availabilityPanel">
                    <div className="quickChipRow">
                      <button type="button" className="btnChip" disabled={busy} onClick={() => void availability('1h')}>
                        {myUntil > now ? '延长 1 小时' : '接下来 1 小时'}
                      </button>
                      <button type="button" className="btnChip" disabled={busy} onClick={() => void availability('2h')}>
                        {myUntil > now ? '延长 2 小时' : '接下来 2 小时'}
                      </button>
                      {tonightDeadline(now) > Math.max(now, myUntil) && (
                        <button type="button" className="btnChip" disabled={busy} onClick={() => void availability('tonight')}>
                          到今晚 23:00
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        {availabilityRetry && <div role="alert" className="warning warningRow"><span>状态提交未确认，请重试</span><button type="button" className="btnGhostSm" disabled={busy} onClick={()=>void availability(availabilityRetry)}>重试</button></div>}
      </section>

      <section className="paper">
        <div className="cardHeaderRow">
          <h2 className="sectionHeading">今晚玩什么？</h2>
          <span className="badgeSoft">
            <Sparkles size={13} aria-hidden="true" />
            即时推送
          </span>
        </div>

        <form className="stackForm" onSubmit={(e) => void handleLaunch(e)}>
          <div className="gameGrid" role="group" aria-label="选择游戏">
            {(Object.keys(GAME_LABELS) as GameTag[]).map((g) => (
              <button
                key={g}
                type="button"
                aria-pressed={game === g}
                className={`gameTile ${game === g ? 'isSelected' : ''}`}
                onClick={() => onGameChange(g)}
              >
                <GameStickerArt game={g} size={60} />
                <span className="gameTileLabel">{GAME_LABELS[g]}</span>
              </button>
            ))}
          </div>

          {game === 'custom' && (
            <div className="fieldGroup">
              <label className="fieldLabel" htmlFor="custom-game-name">
                自定义游戏名称
              </label>
              <input
                id="custom-game-name"
                className="fieldInput"
                placeholder="例如：绝地求生、CS2、瓦罗兰特"
                value={custom}
                maxLength={32}
                onChange={(e) => onCustomChange(e.target.value)}
              />
              {customEmpty && <p className="fieldHint">请输入自定义游戏名称后再发车。</p>}
            </div>
          )}

          {callable.length===3 ? <p className="statusBanner">三人现在都可喊，最早到 {relativeTime(Math.min(...callable.map(m=>m.available_until!)),now)}</p> : callable.length>0 ? <p className="helperText">已有 {callable.length} 人可喊，{missing.map(m=>m.id===snap.me.id?'我':m.nickname).join('、')}未表态</p> : null}
          <button
            type="submit"
            className="btnPrimary btnFull"
            disabled={busy || customEmpty}
          >
            <Send size={16} aria-hidden="true" />
            <span>{busyKey === 'launch-invite' ? '正在发车…' : '立即启动'}</span>
          </button>
          <p className="helperText">
            邀请会同步到消息中心，已绑定 WxPusher SPT 的队友会收到推送提醒。
          </p>
        </form>
      </section>

      {expiredInvites.length > 0 && (
        <details className="disclosureCard">
          <summary className="disclosureSummary">
            <span>历史已过期车票（{expiredInvites.length}）</span>
            <ChevronDown size={18} className="disclosureChevron" aria-hidden="true" />
          </summary>
          <div className="disclosureBody">{expiredInvites.map(renderTicket)}</div>
        </details>
      )}
    </>
  );
}
