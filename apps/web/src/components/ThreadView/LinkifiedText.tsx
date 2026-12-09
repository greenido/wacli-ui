import React from 'react';
import { splitLinks } from '../../lib/linkify.ts';
import { isSelfMention, mentionLabel, splitMentions } from '../../lib/mentions.ts';
import type { MessageMention } from '../../types.ts';

/** Plain text with any resolved @mentions shown as names. */
function TextWithMentions({
  text,
  mentions,
  selfUser,
}: {
  text: string;
  mentions?: MessageMention[];
  selfUser?: string | null;
}) {
  return (
    <>
      {splitMentions(text, mentions).map((part, i) => {
        if (part.kind === 'text') return <React.Fragment key={i}>{part.text}</React.Fragment>;
        const self = isSelfMention(part.mention, selfUser ?? null);
        return (
          <span
            key={i}
            title={part.mention.phoneJid ? `+${part.mention.phoneJid.split('@')[0]}` : part.mention.jid}
            className={`font-semibold rounded px-0.5 ${self ? 'bg-mc-live/20 text-mc-live' : 'text-mc-accent'}`}
          >
            {mentionLabel(part.mention)}
          </span>
        );
      })}
    </>
  );
}

/**
 * A message body with its web links clickable.
 *
 * Opened in a new tab with no opener and no referrer: the site learns nothing
 * about the console, and cannot reach back into it. The hover title is the
 * parsed address rather than the text as written, so a lookalike domain shows
 * its real (punycode) name before the click.
 */
export function LinkifiedText({
  text,
  mentions,
  selfUser,
}: {
  text: string;
  /** @mentions the server resolved to people; their digits show as names. */
  mentions?: MessageMention[];
  /** This account's user part, so a mention of it stands out. */
  selfUser?: string | null;
}) {
  const parts = splitLinks(text);
  return (
    <>
      {parts.map((part, i) =>
        part.kind === 'text' ? (
          <TextWithMentions key={i} text={part.text} mentions={mentions} selfUser={selfUser} />
        ) : (
          <a
            key={i}
            href={part.href}
            target="_blank"
            rel="noopener noreferrer"
            title={part.href}
            className="text-mc-accent underline decoration-mc-accent/40 underline-offset-2 hover:decoration-mc-accent break-all"
          >
            {part.text}
          </a>
        )
      )}
    </>
  );
}
