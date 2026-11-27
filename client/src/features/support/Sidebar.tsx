import { MessageCircle, Sparkles } from "lucide-react";

export function Sidebar() {
  return (
    <aside className="sidebar">
      <div className="brand-lockup">
        <div className="brand-mark">
          <Sparkles aria-hidden="true" />
        </div>
        <div>
          <div className="brand-name">DEMO TEMU</div>
          <div className="brand-caption">Customer support</div>
        </div>
      </div>

      <div className="sidebar-nav-item sidebar-nav-item--active">
        <MessageCircle aria-hidden="true" />
        <span>Conversations</span>
      </div>
    </aside>
  );
}
