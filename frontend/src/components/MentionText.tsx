import React from "react";

interface MentionTextProps {
  text: string;
  handles: Set<string>;
}

export function MentionText({ text, handles }: MentionTextProps) {
  const tokens = text.split(/(@[a-zA-Z0-9._-]+)/g);

  return (
    <>
      {tokens.map((token, index) => {
        if (handles.has(token)) {
          return (
            <span key={`${token}-${index}`} className="mention-highlight">
              {token}
            </span>
          );
        }
        return <React.Fragment key={`text-${index}`}>{token}</React.Fragment>;
      })}
    </>
  );
}
