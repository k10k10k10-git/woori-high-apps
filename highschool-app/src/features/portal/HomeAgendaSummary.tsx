import Link from "next/link";
import type { HomeAction } from "./homeActions";

export default function HomeAgendaSummary({ actions }: { actions: HomeAction[] }) {
  return <div aria-label="다음 공유 사역 일정">
    <div className="panel-head"><h2>다음 공유 일정</h2></div>
    {actions.length === 0 ? <p className="panel-note">예정된 일정이 없습니다.</p> : <ul className="row-list">{actions.map((item) => {
      const content = <><span className="home-action-date">{item.dayLabel}</span><span className="row-text"><strong>{item.title}</strong><small>{item.meta}</small></span></>;
      return <li key={item.id}>{item.href ? <Link href={item.href} prefetch={false} className="row-item">{content}</Link> : <div className="row-item">{content}</div>}</li>;
    })}</ul>}
  </div>;
}
