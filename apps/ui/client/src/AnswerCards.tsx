import { CircleCheck, CircleX } from "lucide-react";
import { useMemo, type ReactNode } from "react";
import type {
  EarlierVersion,
  ScreenAction,
  ScreenRequest,
} from "../../../../shared/model/responses";
import { CardShell, type CommentButton } from "./CardShell";
import { ChoiceButton, GoneChoices } from "./ChoiceButtons";
import { ANSWER_STOP } from "./deckItems";
import { FailMark } from "./FailMark";
import { useTermPlan } from "./Glossary";
import { Markdown } from "./Markdown";
import type { ItemRow } from "./rows";
import { LANG, useText } from "./text";
import { DONE_KEY, type Answer } from "./useAnswer";
import { choiceChanges, isAnswerChanged, isPastVersion } from "./viewedRow";

function Outcomes({
  action,
  base,
}: {
  action: ScreenAction;
  base: EarlierVersion | undefined;
}) {
  const t = useText();
  const sources = useMemo(
    () => [action.on_ok, action.on_ng],
    [action.on_ok, action.on_ng],
  );
  const [okMarks, ngMarks] = useTermPlan(sources);
  const before = base?.item_kind === "action" ? base : undefined;
  return (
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
        <Markdown
          source={action.on_ok}
          marks={okMarks}
          before={before?.on_ok}
        />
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
        <Markdown
          source={action.on_ng}
          marks={ngMarks}
          before={before?.on_ng}
        />
      </dd>
    </dl>
  );
}

// answer は、今のバージョンの item のときだけ渡す。
function ChoiceBody({
  action,
  base,
  answer,
}: {
  action: ScreenAction;
  base: EarlierVersion | undefined;
  answer: Answer | null;
}) {
  const saved =
    action.current?.actor === "user" ? action.current.choice_key : null;
  const pressed = answer?.sending ? answer.sending.key : saved;
  const { added, gone } = choiceChanges(action, base);
  return (
    <>
      <div className="choices">
        {action.choices.map((ch) => (
          <ChoiceButton
            key={ch.key}
            choice={ch}
            added={added.has(ch.key)}
            pressed={pressed !== null && pressed === ch.key}
            failed={answer?.failedKey === ch.key}
            disabled={!action.editable}
            onClick={() => {
              answer?.choose(pressed === ch.key ? null : ch, ch.key);
            }}
          />
        ))}
        <GoneChoices choices={gone} />
      </div>
      <Outcomes action={action} base={base} />
    </>
  );
}

// answer は、今のバージョンの item のときだけ渡す。
function DoneBody({
  request,
  base,
  answer,
}: {
  request: ScreenRequest;
  base: EarlierVersion | undefined;
  answer: Answer | null;
}) {
  const t = useText();
  const { added, gone } = choiceChanges(request, base);
  const savedDone =
    request.current?.actor === "user" && request.current.kind !== null;
  const { done, key: pressed } = answer?.sending ?? {
    done: savedDone,
    key: savedDone ? (request.current?.choice_key ?? null) : null,
  };
  return (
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
            answer?.markDone({ done: !done }, DONE_KEY);
          }}
        >
          <CircleCheck strokeWidth={1.8} aria-hidden="true" />
          {answer?.failedKey === DONE_KEY && (
            <FailMark label={t("answerCards.sendFailed")} />
          )}
        </button>
      ) : (
        request.choices.map((ch) => (
          <ChoiceButton
            key={ch.key}
            choice={ch}
            added={added.has(ch.key)}
            pressed={pressed === ch.key}
            failed={answer?.failedKey === ch.key}
            disabled={!request.editable}
            onClick={() => {
              answer?.markDone(
                pressed === ch.key
                  ? { done: false }
                  : { done: true, choice: ch },
                ch.key,
              );
            }}
          />
        ))
      )}
      <GoneChoices choices={gone} />
    </div>
  );
}

export function AnswerCard({
  row,
  base,
  answer,
  foot,
  comment,
}: {
  row: ItemRow;
  base: EarlierVersion | undefined;
  answer: Answer;
  foot: ReactNode;
  comment: CommentButton;
}) {
  const { item } = row;
  const changed = isAnswerChanged(item, base);
  const past = isPastVersion(item);
  // 中身に seq の key を付けるのは、GoneChoices の開閉を、別のバージョンに引き継がないため。
  return (
    <CardShell
      foot={foot}
      comment={comment}
      stopKey={ANSWER_STOP}
      className={` pick${changed ? " changed" : ""}${past ? " past" : ""}`}
    >
      {row.kind === "action" ? (
        <ChoiceBody
          key={item.seq}
          action={row.item}
          base={base}
          answer={past ? null : answer}
        />
      ) : (
        <DoneBody
          key={item.seq}
          request={row.item}
          base={base}
          answer={past ? null : answer}
        />
      )}
    </CardShell>
  );
}
