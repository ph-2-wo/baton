import { createElement } from "react";
import { BODY_LANG } from "../../../../shared/body-lang";
import { Pressable } from "./Changed";
import { useText } from "./text";

// before は、比べる相手の文で、比べる相手が無ければ undefined。
export function ComparedText({
  tag,
  className,
  now,
  before,
}: {
  tag: "h2" | "p";
  className: string;
  now: string;
  before: string | undefined;
}) {
  const t = useText();
  return before === undefined || before === now ? (
    createElement(tag, { className, lang: BODY_LANG }, now)
  ) : (
    <Pressable
      tag={tag}
      props={{ className, lang: BODY_LANG }}
      inside={false}
      label={t("changed.previousSentence")}
      panel={before === "" ? null : <p lang={BODY_LANG}>{before}</p>}
    >
      {now}
    </Pressable>
  );
}
