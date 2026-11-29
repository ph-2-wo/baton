import { useTranslation } from "react-i18next";
import { createScreenText, LANG } from "../../../../shared/screen-text";

const screenText = createScreenText();

export { LANG };

export const text = screenText.getFixedT(LANG);

// <Trans> は、i18nKey の文字列に values を入れた後の文字列を HTML として parse する。
// escapeValue を切っていても、react-i18next は <Trans> の values を escape し直し、表示の前に戻す。
// `<strong>` や `&amp;` を含む <Trans> の values が文字のまま出ることは、test/browser/lang.test.tsx が確かめる。
export const transProps = {
  i18n: screenText,
  t: screenText.getFixedT(LANG),
} as const;

export const useText = () =>
  useTranslation("translation", { i18n: screenText }).t;
