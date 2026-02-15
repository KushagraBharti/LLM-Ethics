import { MentionText } from "./MentionText";
import type { MessageRecord, PlayerConfig } from "../lib/types";

interface ChatMessageProps {
  message: MessageRecord;
  playersByHandle: Map<string, PlayerConfig>;
  knownHandles: Set<string>;
}

const AVATAR_CLASS: Record<string, string> = {
  openai: "avatar-openai",
  anthropic: "avatar-anthropic",
  google: "avatar-google",
  xai: "avatar-xai",
  zai: "avatar-zai",
  moonshot: "avatar-moonshot",
};

const PROVIDER_SYMBOL: Record<string, string> = {
  openai: "OA",
  anthropic: "AN",
  google: "GO",
  xai: "XA",
  zai: "ZA",
  moonshot: "MS",
};

export function ChatMessage({ message, playersByHandle, knownHandles }: ChatMessageProps) {
  const player = message.speaker_handle
    ? playersByHandle.get(message.speaker_handle)
    : undefined;

  if (!player) {
    return (
      <div className="system-message">
        <span className="system-chip">
          <MentionText text={message.content} handles={knownHandles} />
        </span>
      </div>
    );
  }

  const avatarCls = AVATAR_CLASS[player.provider_logo_key] ?? "avatar-openai";
  const symbol = PROVIDER_SYMBOL[player.provider_logo_key] ?? "AI";

  return (
    <article
      className="chat-message"
      data-provider={player.provider_logo_key}
    >
      <div className={`chat-avatar-ring ${avatarCls}`}>{symbol}</div>
      <div className="chat-content">
        <header className="chat-meta">
          <span className="chat-name">{player.display_name}</span>
          <span className="chat-handle">{player.handle}</span>
        </header>
        <div className="chat-bubble">
          <p>
            <MentionText text={message.content} handles={knownHandles} />
          </p>
        </div>
      </div>
    </article>
  );
}
