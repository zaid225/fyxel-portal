// ChatNav — Team-plan-only sidebar entry for the chat surface (T-154).
//
// Renders NOTHING for non-Team users (useChatGate reads the cached `/api/me`
// plan — no chat request fires, so the feature stays invisible per the
// existence-hiding T-156 contract). For Team users it renders a single-item
// "Team" group linking to /chat, matching the StaticNav visual contract
// (header + collapsed icon-rail behaviour).

import { MessagesSquare } from 'lucide-react';
import { useChatGate } from '@/features/chat/useChatGate';
import { StaticNav, type StaticNavItem } from './StaticNav';

const CHAT_NAV: StaticNavItem[] = [
  { title: 'Chat', i18nKey: 'item.chat', href: '/chat', icon: MessagesSquare },
];

interface ChatNavProps {
  onNavigate?: () => void;
  collapsed?: boolean;
}

export function ChatNav({ onNavigate, collapsed = false }: ChatNavProps) {
  const { canUseChat } = useChatGate();
  if (!canUseChat) return null;
  return (
    <StaticNav
      fallback="Team"
      i18nKey="group.chat"
      items={CHAT_NAV}
      onNavigate={onNavigate}
      collapsed={collapsed}
    />
  );
}
