import type { ReactNode } from "react";
import { Avatar } from "@/components/ui/avatar";

/** One person in a list: avatar, name, @username, actions. Never shows ids. */
export function PersonRow({
  id,
  name,
  username,
  sub,
  children,
}: {
  id: string;
  name: string;
  username?: string;
  sub?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <li className="li">
      <Avatar person={{ id, name }} />
      <div>
        <div className="nm">{name}</div>
        {sub ?? (username ? <div className="sub">@{username}</div> : null)}
      </div>
      <div className="acts">{children}</div>
    </li>
  );
}
