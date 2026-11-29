import { useState, useSyncExternalStore, type FormEvent } from 'react';
import { feedbackStatus, getInstallationId, lastSuggestionId, queueFeedback, subscribeFeedback } from '../feedback';

export function FeedbackReceipt({memberId, id}: {memberId: string; id: string}) {
  const status = useSyncExternalStore(subscribeFeedback, () => feedbackStatus(memberId, id));
  return <p className="helperText" role="status">
    {status === '待发送' ? '已存本机，待发送' : status} · 反馈编号 <code>{id}</code>
  </p>;
}

export function SuggestionBox({apiBase, token, member}: {apiBase: string; token: string; member: {id: string; nickname: string}}) {
  const memberId = member.id;
  const [device] = useState(() => {
    try { return getInstallationId().slice(0, 8); } catch { return null; }
  });
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const lastId = useSyncExternalStore(subscribeFeedback, () => lastSuggestionId(memberId));

  function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = message.trim();
    if (!trimmed || trimmed.length > 1000) return;
    const id = queueFeedback(apiBase, token, memberId, {kind: 'suggestion', message: trimmed});
    if (!id) {
      setError('建议暂时无法保存。内容已保留，请稍后再提交。');
      return;
    }
    setMessage('');
    setError('');
  }

  return <section className="paper">
    <h2 className="sectionHeading">建议信箱</h2>
    <form className="stackForm" onSubmit={submit}>
      <label className="fieldLabel" htmlFor="suggestion-message">你的建议</label>
      <textarea id="suggestion-message" className="fieldInput" rows={3} maxLength={1000}
        value={message} onChange={event => { setMessage(event.target.value); setError(''); }}
        placeholder="你希望改进什么？" aria-describedby="suggestion-hint" />
      <p id="suggestion-hint" className="helperText">署名：{member.nickname}{device && ' · 本机 ' + device} · {message.length}/1000</p>
      <div className="actionRow">
        <button type="submit" className="btnSecondary" disabled={!message.trim()}>提交建议</button>
      </div>
      {error && <p className="fieldError" role="alert">{error}</p>}
      {lastId && <FeedbackReceipt memberId={memberId} id={lastId} />}
    </form>
  </section>;
}
