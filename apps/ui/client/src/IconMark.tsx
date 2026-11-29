// lucide-react/dynamic を使わないのは、全部のアイコンを import() で指していて、ビルドで全部のアイコンが別の chunk になるため。
import {
  Ban,
  Calendar,
  CircleCheck,
  CircleDashed,
  CircleQuestionMark,
  CircleX,
  Clock,
  FileText,
  Flag,
  Folder,
  GitPullRequest,
  Hourglass,
  JapaneseYen,
  Lightbulb,
  Link,
  Lock,
  Scale,
  Star,
  TriangleAlert,
  User,
  type LucideIcon,
} from "lucide-react";
import type { IconName } from "../../../../shared/notation";
import { LANG, useText } from "./text";

const ICON: Record<IconName, LucideIcon> = {
  "triangle-alert": TriangleAlert,
  star: Star,
  "circle-check": CircleCheck,
  "circle-question-mark": CircleQuestionMark,
  "circle-x": CircleX,
  "circle-dashed": CircleDashed,
  hourglass: Hourglass,
  clock: Clock,
  calendar: Calendar,
  "file-text": FileText,
  folder: Folder,
  "git-pull-request": GitPullRequest,
  "japanese-yen": JapaneseYen,
  user: User,
  lock: Lock,
  link: Link,
  lightbulb: Lightbulb,
  flag: Flag,
  scale: Scale,
  ban: Ban,
};

export function IconMark({ name }: { name: IconName }) {
  const Icon = ICON[name];
  const t = useText();
  return (
    <span className="ig" role="img" lang={LANG} aria-label={t(`icon.${name}`)}>
      <Icon strokeWidth={1.8} aria-hidden="true" />
    </span>
  );
}
