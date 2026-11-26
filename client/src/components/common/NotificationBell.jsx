export default function NotificationBell({ count = 0, onClick }) {
  return (
    <button className="icon-button" aria-label={`${count} unread notifications`} onClick={onClick}>
      ♧{count > 0 && <span>{count > 99 ? "99+" : count}</span>}
    </button>
  );
}
