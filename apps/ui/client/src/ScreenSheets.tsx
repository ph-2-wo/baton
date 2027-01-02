import { CommentSheet } from "./CommentSheet";
import { ExampleSheet } from "./ExampleSheet";
import { TermSheet } from "./TermSheet";
import type { ExamplesSheetState } from "./useExamplesSheet";
import type { ShownScreen } from "./useLoadedScreen";
import { replyComments } from "./useReply";
import type { VersionSheetState } from "./versionSheetOf";
import { VersionSheet } from "./VersionSheet";

export function ScreenSheets({
  shown,
  examples,
  versions,
}: {
  shown: ShownScreen;
  examples: ExamplesSheetState;
  versions: VersionSheetState;
}) {
  const { source, place, reply } = shown;
  return (
    <>
      <ExampleSheet
        sessionId={source.sessionId}
        scope={source.scope}
        open={examples.open}
        examples={source.data.examples}
        onPick={examples.pick}
        onClose={examples.close}
      />
      <CommentSheet
        sessionId={source.sessionId}
        scope={source.scope}
        target={reply.reply}
        comments={replyComments(place.lanes, reply.reply)}
        templates={source.data.comment_templates}
        draft={reply.draft}
        setDraft={reply.setDraft}
        forgetDraft={reply.forgetDraft}
        onClose={() => {
          reply.setReply(null);
        }}
      />
      <VersionSheet
        open={versions.open}
        from={versions.from}
        row={shown.row}
        viewed={shown.viewed}
        pick={shown.pick}
        earlier={shown.earlier}
        onPick={versions.pick}
        onClose={versions.close}
      />
      <TermSheet
        sessionId={source.sessionId}
        scope={source.scope}
        target={shown.term}
        onClose={() => {
          shown.setTerm(null);
        }}
      />
    </>
  );
}
