import { useState } from "react";
import { BODY_LANG } from "../../../../shared/body-lang";
import { FailMark } from "./FailMark";
import { LANG, useText } from "./text";

export function ChoiceButton({
  choice,
  added,
  pressed,
  failed,
  disabled,
  onClick,
}: {
  choice: { label: string; recommended: boolean };
  added: boolean;
  pressed: boolean;
  failed: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  const t = useText();
  const button = (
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
  return added ? <div className="xb">{button}</div> : button;
}

export function GoneChoices({
  choices,
}: {
  choices: readonly { key: string; label: string }[];
}) {
  const t = useText();
  const [open, setOpen] = useState(false);
  if (choices.length === 0) {
    return null;
  }
  return (
    <>
      <button
        type="button"
        className="gonebar"
        lang={LANG}
        aria-expanded={open}
        aria-label={t("versions.goneChoices", { n: choices.length })}
        onClick={() => {
          setOpen(!open);
        }}
      >
        {!open && (
          <span lang={BODY_LANG} aria-hidden="true">
            {choices.map(({ key, label }) => (
              <s key={key}>{label}</s>
            ))}
          </span>
        )}
      </button>
      {open &&
        choices.map(({ key, label }) => (
          <div key={key} className="choice gonech" lang={BODY_LANG}>
            <s>{label}</s>
          </div>
        ))}
    </>
  );
}
