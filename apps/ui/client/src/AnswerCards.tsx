import { CircleCheck, CircleX } from "lucide-react";
import { useMemo, useState } from "react";
import type { Choice, RequestChoice } from "../../../../shared/model/actions";
import type {
  ScreenAction,
  ScreenRequest,
  ScreenScope,
} from "../../../../shared/model/responses";
import { CardShell, type CommentButton } from "./CardShell";
import { FailMark } from "./FailMark";
import { useTermPlan } from "./Glossary";
import { Markdown } from "./Markdown";
import { useChoice, useDone } from "./queries";
import type { Row } from "./rows";
import { LANG, useText } from "./text";

const DONE_KEY = "(done-button)";

function ChoiceButton({
  choice,
  pressed,
  failed,
  disabled,
  onClick,
}: {
  choice: { label: string; recommended: boolean };
  pressed: boolean;
  failed: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  const t = useText();
  return (
    <button
      type="button"
      className={`choice${choice.recommended ? " rec" : ""}`}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
    >
      {choice.label}
      {failed && <FailMark label={t("answerCards.sendFailed")} />}
      {choice.recommended && (
        <i
          className="star"
          role="img"
          lang={LANG}
          aria-label={t("answerCards.recommended")}
        />
      )}
    </button>
  );
}

function ChoiceCard({
  sessionId,
  scope,
  action,
  comment,
}: {
  sessionId: string;
  scope: ScreenScope;
  action: ScreenAction;
  comment: CommentButton;
}) {
  const t = useText();
  const choose = useChoice(sessionId, scope, action.seq);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  // isPending の間 pressed を variables で出すのは、mutation の前に始まった refetch が古い action.current を返しうるため。
  const saved =
    action.current?.actor === "user" ? action.current.choice_key : null;
  const pressed = choose.isPending ? (choose.variables?.key ?? null) : saved;
  const sources = useMemo(
    () => [action.on_ok, action.on_ng],
    [action.on_ok, action.on_ng],
  );
  const [okMarks, ngMarks] = useTermPlan(sources);
  // 送っているあいだに押しても送らないのは、2つの書き込みが前後して、画面と保存した値が食い違わないため。
  const press = (ch: Choice) => {
    if (choose.isPending) {
      return;
    }
    setFailedKey(null);
    choose.mutate(pressed === ch.key ? null : ch, {
      onError: () => {
        setFailedKey(ch.key);
      },
    });
  };
  return (
    <CardShell comment={comment} className=" pick">
      <div className="choices">
        {action.choices.map((ch) => (
          <ChoiceButton
            key={ch.key}
            choice={ch}
            pressed={pressed !== null && pressed === ch.key}
            failed={failedKey === ch.key}
            disabled={!action.editable}
            onClick={() => {
              press(ch);
            }}
          />
        ))}
      </div>
      <dl className="ops">
        <dt>
          <CircleCheck
            strokeWidth={1.8}
            role="img"
            lang={LANG}
            aria-label={t("answerCards.ifOk")}
          />
        </dt>
        <dd>
          <Markdown source={action.on_ok} marks={okMarks} />
        </dd>
        <dt>
          <CircleX
            strokeWidth={1.8}
            role="img"
            lang={LANG}
            aria-label={t("answerCards.ifNg")}
          />
        </dt>
        <dd>
          <Markdown source={action.on_ng} marks={ngMarks} />
        </dd>
      </dl>
    </CardShell>
  );
}

function DoneCard({
  sessionId,
  scope,
  request,
  comment,
}: {
  sessionId: string;
  scope: ScreenScope;
  request: ScreenRequest;
  comment: CommentButton;
}) {
  const t = useText();
  const mark = useDone(sessionId, scope, request.seq);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  // isPending の間 variables で出すのは、mutation の前に始まった refetch が古い request.current を返しうるため。
  const savedDone =
    request.current?.actor === "user" && request.current.kind !== null;
  const savedKey = savedDone ? request.current?.choice_key : null;
  const done = mark.isPending ? mark.variables.done : savedDone;
  const pressed = mark.isPending ? mark.variables.choice?.key : savedKey;
  const send = (v: { done: boolean; choice?: RequestChoice }, key: string) => {
    if (mark.isPending) {
      return;
    }
    setFailedKey(null);
    mark.mutate(v, {
      onError: () => {
        setFailedKey(key);
      },
    });
  };
  return (
    <CardShell comment={comment} className=" pick">
      <div className="choices">
        {request.choices.length === 0 ? (
          <button
            type="button"
            className="choice done"
            lang={LANG}
            aria-pressed={done}
            aria-label={t("answerCards.done")}
            disabled={!request.editable}
            onClick={() => {
              send({ done: !done }, DONE_KEY);
            }}
          >
            <CircleCheck strokeWidth={1.8} aria-hidden="true" />
            {failedKey === DONE_KEY && (
              <FailMark label={t("answerCards.sendFailed")} />
            )}
          </button>
        ) : (
          request.choices.map((ch) => (
            <ChoiceButton
              key={ch.key}
              choice={ch}
              pressed={pressed === ch.key}
              failed={failedKey === ch.key}
              disabled={!request.editable}
              onClick={() => {
                send(
                  pressed === ch.key
                    ? { done: false }
                    : { done: true, choice: ch },
                  ch.key,
                );
              }}
            />
          ))
        )}
      </div>
    </CardShell>
  );
}

export function AnswerCard({
  row,
  sessionId,
  scope,
  comment,
}: {
  row: Exclude<Row, { kind: "empty" }>;
  sessionId: string;
  scope: ScreenScope;
  comment: CommentButton;
}) {
  return row.kind === "action" ? (
    <ChoiceCard
      sessionId={sessionId}
      scope={scope}
      action={row.item}
      comment={comment}
    />
  ) : (
    <DoneCard
      sessionId={sessionId}
      scope={scope}
      request={row.item}
      comment={comment}
    />
  );
}
